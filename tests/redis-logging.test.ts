import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attachSafeRedisErrorHandler,
  classifyRedisError,
  logSafeRedisConnectionError,
} from '../server/redis/client.ts';

describe('Redis Connection Error Logging Security (Phase 1.2 Task A)', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    vi.restoreAllMocks();
  });

  it('never logs password-bearing Redis URLs or internal hostnames', () => {
    const logged: string[] = [];
    const secretPassword = 'PassWord!Redis#9921';
    const host = 'redis-prod-internal.corp.local';
    const err = Object.assign(
      new Error(`connect ECONNREFUSED redis://:${secretPassword}@${host}:6379/0`),
      { code: 'ECONNREFUSED', address: host },
    );

    logSafeRedisConnectionError(err, { logger: (msg) => logged.push(msg) });

    expect(logged).toEqual(['[Redis] connection error (category=connection_refused)']);
    expect(logged[0]).not.toContain(secretPassword);
    expect(logged[0]).not.toContain(host);
    expect(logged[0]).not.toContain('redis://');
    expect(logged[0]).not.toContain('6379');
  });

  it('never logs username and password credentials embedded in rediss:// URLs', () => {
    const logged: string[] = [];
    const username = 'nds_cache_admin';
    const password = 'UltraSecretToken$2026';
    const host = 'cache-eu-west.internal';
    const err = new Error(
      `WRONGPASS invalid username-password pair for rediss://${username}:${password}@${host}:6380/1`,
    );

    logSafeRedisConnectionError(err, { logger: (msg) => logged.push(msg) });

    expect(logged).toEqual(['[Redis] connection error (category=auth_failed)']);
    expect(logged[0]).not.toContain(username);
    expect(logged[0]).not.toContain(password);
    expect(logged[0]).not.toContain(host);
    expect(logged[0]).not.toContain('rediss://');
    expect(logged[0]).not.toContain('WRONGPASS');
  });

  it('logs only a controlled generic category for generic and unknown connection failures', () => {
    const logged: string[] = [];
    const genericTimeout = Object.assign(
      new Error('Connection timed out reaching 10.44.0.12:6379 after 5000ms'),
      { code: 'ETIMEDOUT' },
    );
    const unknownErr = new Error('Unexpected socket state from redis.internal.secret');

    logSafeRedisConnectionError(genericTimeout, { logger: (msg) => logged.push(msg) });
    logSafeRedisConnectionError(unknownErr, { logger: (msg) => logged.push(msg) });

    expect(logged).toEqual([
      '[Redis] connection error (category=timeout)',
      '[Redis] connection error (category=unknown)',
    ]);
    expect(logged.join('\n')).not.toContain('10.44.0.12');
    expect(logged.join('\n')).not.toContain('redis.internal.secret');
    expect(logged.join('\n')).not.toContain('Unexpected socket state');
  });

  it('logs no raw error details or exception objects in production via attached Redis error handler', () => {
    process.env.NODE_ENV = 'production';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const fakeRedisEmitter = new EventEmitter();
    attachSafeRedisErrorHandler(fakeRedisEmitter, { suppressInTest: true });

    const sensitiveErr = new Error(
      'getaddrinfo ENOTFOUND redis://prod_user:ProdSecret99@private-redis.vpc.internal:6379',
    );
    fakeRedisEmitter.emit('error', sensitiveErr);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    // Must pass exactly ONE safe string argument — never the raw error object
    expect(errorSpy.mock.calls[0]).toHaveLength(1);
    const loggedLine = errorSpy.mock.calls[0][0];
    expect(typeof loggedLine).toBe('string');
    expect(loggedLine).toBe('[Redis] connection error (category=dns_lookup_failed)');
    expect(loggedLine).not.toContain('prod_user');
    expect(loggedLine).not.toContain('ProdSecret99');
    expect(loggedLine).not.toContain('private-redis.vpc.internal');
    expect(loggedLine).not.toContain('redis://');
    expect(loggedLine).not.toContain('getaddrinfo');
  });

  it('classifies controlled Redis error categories accurately without exposing error text', () => {
    expect(classifyRedisError({ code: 'ECONNRESET', message: 'secret' })).toBe('connection_reset');
    expect(classifyRedisError({ code: 'ERR_TLS_CERT_ALTNAME_INVALID', message: 'secret' })).toBe(
      'tls_error',
    );
    expect(classifyRedisError(new Error('Connection is closed.'))).toBe('connection_closed');
    expect(classifyRedisError({ name: 'ReplyError', message: 'ERR sensitive detail' })).toBe(
      'command_error',
    );
    expect(classifyRedisError('raw string error with secret')).toBe('unknown');
  });
});
