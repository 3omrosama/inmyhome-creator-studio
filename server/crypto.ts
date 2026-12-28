import crypto from 'node:crypto';
import { ConfigurationError, isEncryptionKeyStrong } from './config/env.ts';

// Strictly non-production fallback (never used when NODE_ENV === 'production')
let devEphemeralMasterKey: Buffer | null = null;

// OWASP-aligned scrypt parameters (N=32768, r=8, p=1, dkLen=64)
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

export function isEncryptionKeyConfigured(): boolean {
  return isEncryptionKeyStrong(process.env.ENCRYPTION_MASTER_KEY);
}

function resolveMasterKey(overrideRawKey?: string): { key: Buffer; configuredExternally: boolean } {
  const candidate = overrideRawKey !== undefined ? overrideRawKey : process.env.ENCRYPTION_MASTER_KEY;
  const trimmed = candidate?.trim();

  if (trimmed && isEncryptionKeyStrong(trimmed)) {
    const key = /^[0-9a-fA-F]{64}$/.test(trimmed)
      ? Buffer.from(trimmed, 'hex')
      : crypto.createHash('sha256').update(trimmed, 'utf8').digest();
    return { key, configuredExternally: true };
  }

  if (process.env.NODE_ENV === 'production') {
    throw new ConfigurationError(
      'ENCRYPTION_MASTER_KEY is required in production and must be at least 32 bytes (or 64 hex characters). Refusing to generate an ephemeral key.',
    );
  }

  if (!devEphemeralMasterKey) {
    devEphemeralMasterKey = crypto.randomBytes(32);
  }
  return { key: devEphemeralMasterKey, configuredExternally: false };
}

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

/**
 * AES-256-GCM authenticated encryption for OAuth tokens and stored secrets at rest.
 */
export function encryptSecret(plaintext: string, overrideMasterKey?: string): EncryptedPayload {
  const { key } = resolveMasterKey(overrideMasterKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion: 1,
  };
}

export function decryptSecret(payload: EncryptedPayload, overrideMasterKey?: string): string {
  const { key } = resolveMasterKey(overrideMasterKey);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

/**
 * Deterministic SHA-256 digest over canonicalized JSON (approval hashes & audit chains).
 */
export function computeCanonicalDigest(value: unknown): string {
  const canonicalize = (input: unknown): unknown => {
    if (Array.isArray(input)) {
      return input.map(canonicalize);
    }
    if (input !== null && typeof input === 'object') {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(input as Record<string, unknown>).sort()) {
        sorted[key] = canonicalize((input as Record<string, unknown>)[key]);
      }
      return sorted;
    }
    return input;
  };
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalize(value)), 'utf8')
    .digest('hex');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Modern scrypt password hashing with N=32768, r=8, p=1 and 16-byte random salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .scryptSync(password, salt, SCRYPT_KEYLEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAXMEM,
    })
    .toString('hex');
  return `scrypt$N=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts[0] !== 'scrypt') {
    return false;
  }

  // Modern parameterized format: scrypt$N=32768,r=8,p=1$<salt>$<derivedHex>
  if (parts.length === 4) {
    const [, paramSpec, salt, expectedHex] = parts;
    const match = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(paramSpec);
    if (!match) return false;
    const N = Number(match[1]);
    const r = Number(match[2]);
    const p = Number(match[3]);
    const expected = Buffer.from(expectedHex, 'hex');
    const derived = crypto.scryptSync(password, salt, expected.length, {
      N,
      r,
      p,
      maxmem: Math.max(SCRYPT_MAXMEM, 128 * N * r * 2),
    });
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  // Backward compatibility with legacy format: scrypt$<salt>$<derivedHex>
  if (parts.length === 3) {
    const [, salt, expectedHex] = parts;
    const expected = Buffer.from(expectedHex, 'hex');
    const derived = crypto.scryptSync(password, salt, expected.length);
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  return false;
}

export function timingSafeCompareSecret(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export interface AuditHashInput {
  previousHash: string;
  workspaceId: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: string;
  metadataJson: unknown;
  createdAtIso: string;
}

export const AUDIT_GENESIS_HASH = 'GENESIS';

export function computeAuditEntryHash(input: AuditHashInput): string {
  return computeCanonicalDigest({
    previousHash: input.previousHash,
    workspaceId: input.workspaceId,
    actorEmail: input.actorEmail,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    outcome: input.outcome,
    metadataJson: input.metadataJson,
    createdAtIso: input.createdAtIso,
  });
}

export function verifyAuditChain(
  entriesAscending: Array<AuditHashInput & { entryHash: string }>,
): { valid: boolean; brokenAtIndex?: number; reason?: string } {
  let expectedPrev = AUDIT_GENESIS_HASH;
  for (let i = 0; i < entriesAscending.length; i += 1) {
    const entry = entriesAscending[i];
    if (i === 0 && entry.previousHash !== AUDIT_GENESIS_HASH) {
      // Allow verifying a suffix slice only if caller expects full chain; full chain starts at GENESIS
      return { valid: false, brokenAtIndex: 0, reason: 'First audit record does not link to GENESIS.' };
    }
    if (i > 0 && entry.previousHash !== expectedPrev) {
      return {
        valid: false,
        brokenAtIndex: i,
        reason: `Broken previousHash link at index ${i}.`,
      };
    }
    const recomputed = computeAuditEntryHash(entry);
    if (recomputed !== entry.entryHash) {
      return {
        valid: false,
        brokenAtIndex: i,
        reason: `Tampered entryHash detected at index ${i}.`,
      };
    }
    expectedPrev = entry.entryHash;
  }
  return { valid: true };
}

const SENSITIVE_KEY_PATTERN = /(password|passcode|secret|token|apikey|api_key|authorization|cookie|privatekey|private_key)/i;

/**
 * Recursively strips/redacts sensitive fields so secrets never leak into audit logs.
 */
export function sanitizeAuditMetadata(
  input: Record<string, unknown>,
): Record<string, string | number | boolean | null> {
  const sanitized: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
      continue;
    }
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      sanitized[key] = typeof value === 'string' && value.length > 500 ? `${value.slice(0, 500)}…` : value;
    } else {
      sanitized[key] = '[OMITTED_OBJECT]';
    }
  }
  return sanitized;
}
