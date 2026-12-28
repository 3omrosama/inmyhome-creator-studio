import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigurationError, validateProductionEnvironment } from '../server/config/env.ts';
import {
  AUDIT_GENESIS_HASH,
  computeAuditEntryHash,
  decryptSecret,
  encryptSecret,
  hashPassword,
  sanitizeAuditMetadata,
  verifyAuditChain,
  verifyPassword,
} from '../server/crypto.ts';

describe('Encryption, Secrets, and Production Config Guardrails', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('encrypts and decrypts AES-256-GCM payloads deterministically across process restarts with a configured master key', () => {
    const persistentMasterKey = crypto.randomBytes(32).toString('hex');
    process.env.NODE_ENV = 'production';
    process.env.ENCRYPTION_MASTER_KEY = persistentMasterKey;

    const secret = 'oauth_refresh_token_sensitive_value_9941';
    const encrypted = encryptSecret(secret);

    expect(encrypted.ciphertext).not.toContain(secret);
    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.authTag).toBeTruthy();

    // Simulate process restart with the same external master key
    const decrypted = decryptSecret(encrypted, persistentMasterKey);
    expect(decrypted).toBe(secret);
  });

  it('rejects tampered ciphertext or wrong master key during AES-256-GCM decryption', () => {
    const keyA = crypto.randomBytes(32).toString('hex');
    const keyB = crypto.randomBytes(32).toString('hex');

    const encrypted = encryptSecret('top-secret-token', keyA);
    expect(() => decryptSecret(encrypted, keyB)).toThrow();

    const tampered = {
      ...encrypted,
      ciphertext: Buffer.from('corrupted-payload').toString('base64'),
    };
    expect(() => decryptSecret(tampered, keyA)).toThrow();
  });

  it('fails fast in production when ENCRYPTION_MASTER_KEY is missing (never generates ephemeral key)', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.ENCRYPTION_MASTER_KEY;

    expect(() => encryptSecret('cannot-use-ephemeral-in-prod')).toThrow(ConfigurationError);
  });

  it('validates mandatory production environment variables and aborts when incomplete', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.DATABASE_URL;
    delete process.env.REDIS_URL;
    delete process.env.ENCRYPTION_MASTER_KEY;

    expect(() => validateProductionEnvironment()).toThrow(ConfigurationError);

    process.env.DATABASE_URL = 'postgresql://nds_app:secret@postgres:5432/nds_creator_studio';
    process.env.REDIS_URL = 'redis://redis:6379';
    process.env.ENCRYPTION_MASTER_KEY = crypto.randomBytes(32).toString('hex');

    expect(() => validateProductionEnvironment()).not.toThrow();
  });

  it('hashes passwords with hardened scrypt parameters and verifies accurately', () => {
    const hash = hashPassword('StrongPassphrase!2026');
    expect(hash.startsWith('scrypt$N=32768,r=8,p=1$')).toBe(true);
    expect(verifyPassword('StrongPassphrase!2026', hash)).toBe(true);
    expect(verifyPassword('WrongPassphrase', hash)).toBe(false);
  });
});

describe('Tamper-Evident Audit Hash Chaining & Secret Redaction', () => {
  it('verifies an intact audit hash chain and detects single-field tampering', () => {
    const e1Base = {
      previousHash: AUDIT_GENESIS_HASH,
      workspaceId: 'ws_1',
      actorEmail: 'owner@nds.local',
      action: 'auth.admin_bootstrapped',
      resourceType: 'user',
      resourceId: 'usr_1',
      outcome: 'success',
      metadataJson: { role: 'OWNER' },
      createdAtIso: '2026-12-28T00:00:00.000Z',
    };
    const e1 = { ...e1Base, entryHash: computeAuditEntryHash(e1Base) };

    const e2Base = {
      previousHash: e1.entryHash,
      workspaceId: 'ws_1',
      actorEmail: 'owner@nds.local',
      action: 'settings.workspace_updated',
      resourceType: 'workspace_settings',
      resourceId: 'ws_1',
      outcome: 'success',
      metadataJson: { workspaceName: 'Studio Pro' },
      createdAtIso: '2026-12-28T00:01:00.000Z',
    };
    const e2 = { ...e2Base, entryHash: computeAuditEntryHash(e2Base) };

    expect(verifyAuditChain([e1, e2])).toEqual({ valid: true });

    // Tamper with entry 1 outcome after creation
    const tampered = [{ ...e1, outcome: 'denied' }, e2];
    const check = verifyAuditChain(tampered);
    expect(check.valid).toBe(false);
    expect(check.brokenAtIndex).toBe(0);
  });

  it('redacts sensitive credential keys before audit persistence', () => {
    const cleaned = sanitizeAuditMetadata({
      workspaceName: 'NDS Studio',
      password: 'plaintext-password',
      apiKey: 'sk-12345',
      refreshToken: 'ya29.secret',
      authorization: 'Bearer xyz',
      quotaPct: 85,
    });

    expect(cleaned.workspaceName).toBe('NDS Studio');
    expect(cleaned.quotaPct).toBe(85);
    expect(cleaned.password).toBe('[REDACTED]');
    expect(cleaned.apiKey).toBe('[REDACTED]');
    expect(cleaned.refreshToken).toBe('[REDACTED]');
    expect(cleaned.authorization).toBe('[REDACTED]');
  });
});
