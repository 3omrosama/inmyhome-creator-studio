import crypto from 'node:crypto';

const EPHEMERAL_MASTER_KEY = crypto.randomBytes(32);
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32);

function getMasterKey(): { key: Buffer; configuredExternally: boolean } {
  const raw = process.env.ENCRYPTION_MASTER_KEY?.trim();
  if (raw && raw.length >= 32) {
    const key = /^[0-9a-fA-F]{64}$/.test(raw)
      ? Buffer.from(raw, 'hex')
      : crypto.createHash('sha256').update(raw).digest();
    return { key, configuredExternally: true };
  }
  return { key: EPHEMERAL_MASTER_KEY, configuredExternally: false };
}

function getSessionSecret(): Buffer {
  const raw = process.env.ENCRYPTION_MASTER_KEY?.trim();
  if (raw && raw.length >= 32) {
    return crypto.createHash('sha256').update(`session:${raw}`).digest();
  }
  return EPHEMERAL_SESSION_SECRET;
}

export function isEncryptionKeyConfigured(): boolean {
  return getMasterKey().configuredExternally;
}

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

/**
 * AES-256-GCM authenticated encryption for OAuth tokens and sensitive credentials at rest.
 */
export function encryptSecret(plaintext: string): EncryptedPayload {
  const { key } = getMasterKey();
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

export function decryptSecret(payload: EncryptedPayload): string {
  const { key } = getMasterKey();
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
 * Deterministic SHA-256 digest over canonicalized JSON (used for approval-hash invalidation).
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
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');
}

/**
 * Server-side password hashing via scrypt with per-password random salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

export function timingSafeCompareSecret(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export interface SessionClaims {
  sub: string;
  email: string;
  displayName: string;
  role: string;
  workspaceId: string;
  iat: number;
  exp: number;
  jti: string;
}

const revokedTokenIds = new Set<string>();

export function issueSessionToken(claims: Omit<SessionClaims, 'iat' | 'exp' | 'jti'>): {
  token: string;
  expiresAt: string;
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = 60 * 60 * 12; // 12 hours
  const payload: SessionClaims = {
    ...claims,
    iat: nowSec,
    exp: nowSec + ttlSec,
    jti: crypto.randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date((nowSec + ttlSec) * 1000).toISOString(),
  };
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionClaims;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp <= nowSec || revokedTokenIds.has(parsed.jti)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function revokeSessionToken(jti: string): void {
  revokedTokenIds.add(jti);
}
