import { YouTubeAccountStatus, YouTubeChannelConnectionStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptSecret } from '../server/crypto.ts';
import { resetLocalYouTubeRedisFallbacks } from '../server/redis/client.ts';
import { GOOGLE_OAUTH_ENDPOINTS } from '../server/youtube/config.ts';
import { YouTubeOAuthError, YouTubeTokenRevokedError } from '../server/youtube/errors.ts';
import { YouTubeOAuthService } from '../server/youtube/oauth.service.ts';
import { createInMemoryYouTubeHarness } from './helpers/in-memory-youtube-repo.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 2 Module A: YouTube OAuth 2.0 PKCE, Token Vault, Refresh Locking & Soft Disconnect', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.ENCRYPTION_MASTER_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.YOUTUBE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    process.env.YOUTUBE_CLIENT_SECRET = 'test-client-secret-value';
    process.env.YOUTUBE_REDIRECT_URI = 'http://localhost:3000/api/v1/youtube/oauth/callback';
    process.env.YOUTUBE_ENABLE_MONETARY_SCOPE = 'false';
    resetLocalYouTubeRedisFallbacks();
  });

  it('starts PKCE S256 OAuth flow, exchanges code, encrypts access & refresh tokens with independent IVs, and never leaks plaintext tokens', async () => {
    const harness = createInMemoryYouTubeHarness();
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url === GOOGLE_OAUTH_ENDPOINTS.TOKEN) {
        return jsonResponse({
          access_token: 'ya29.super-secret-access-token',
          refresh_token: '1//super-secret-refresh-token',
          expires_in: 3600,
          scope:
            'openid email https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly',
        });
      }
      if (url === GOOGLE_OAUTH_ENDPOINTS.USERINFO) {
        return jsonResponse({ sub: 'google-sub-123', email: 'creator@example.com' });
      }
      if (url.includes('/youtube/v3/channels')) {
        return jsonResponse({
          items: [
            {
              id: 'UC_TEST_001',
              etag: '"etag-ch-1"',
              snippet: {
                title: 'NDS Tech Arabic',
                description: 'Self-hosted engineering channel',
                customUrl: '@ndstech',
                publishedAt: '2022-01-15T10:00:00Z',
                country: 'EG',
                thumbnails: { high: { url: 'https://yt3.ggpht.com/ch1.jpg' } },
              },
              contentDetails: { relatedPlaylists: { uploads: 'UU_TEST_001' } },
              statistics: {
                subscriberCount: '125000',
                hiddenSubscriberCount: false,
                videoCount: '48',
                viewCount: '9876543210',
              },
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: mockFetch,
    });

    // 1. Start OAuth flow
    const started = await oauth.startAuthorizationFlow({
      workspaceId: 'ws_1',
      userId: 'usr_1',
      userEmail: 'admin@nds.local',
    });

    const authUrl = new URL(started.authorizationUrl);
    expect(authUrl.origin + authUrl.pathname).toBe(GOOGLE_OAUTH_ENDPOINTS.AUTHORIZATION);
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authUrl.searchParams.get('code_challenge')).toBeTruthy();
    expect(authUrl.searchParams.get('access_type')).toBe('offline');
    expect(authUrl.searchParams.get('scope')).not.toContain('youtube.upload');
    expect(authUrl.searchParams.get('scope')).not.toContain('youtube.force-ssl');

    // 2. Complete valid callback
    const res = await oauth.handleCallback({
      state: started.state,
      code: 'google-auth-code-abc',
      browserNonceCookie: started.browserNonce,
      ipAddress: '127.0.0.1',
    });

    expect(res.channels).toHaveLength(1);
    expect(res.channels[0].youtubeChannelId).toBe('UC_TEST_001');
    expect(res.channels[0].uploadsPlaylistId).toBe('UU_TEST_001');
    expect(res.channels[0].viewCountExact).toBe('9876543210');

    // 3. Verify encrypted token vault uses STRICTLY INDEPENDENT IVs & AuthTags for access vs refresh
    const storedAccount = harness.stores.accounts.get(res.accountId)!;
    expect(storedAccount.accessTokenEnc).toBeTruthy();
    expect(storedAccount.refreshTokenEnc).toBeTruthy();
    expect(storedAccount.accessTokenEnc).not.toContain('ya29.super-secret-access-token');
    expect(storedAccount.refreshTokenEnc).not.toContain('1//super-secret-refresh-token');
    expect(storedAccount.encryptionIv).toBeTruthy();
    expect(storedAccount.refreshTokenIv).toBeTruthy();
    expect(storedAccount.encryptionIv).not.toBe(storedAccount.refreshTokenIv);
    expect(storedAccount.encryptionAuthTag).not.toBe(storedAccount.refreshTokenAuthTag);

    // Decrypting with independent IVs recovers exact tokens
    expect(
      decryptSecret({
        ciphertext: storedAccount.accessTokenEnc!,
        iv: storedAccount.encryptionIv!,
        authTag: storedAccount.encryptionAuthTag!,
        keyVersion: storedAccount.encryptionKeyVersion,
      }),
    ).toBe('ya29.super-secret-access-token');
    expect(
      decryptSecret({
        ciphertext: storedAccount.refreshTokenEnc!,
        iv: storedAccount.refreshTokenIv!,
        authTag: storedAccount.refreshTokenAuthTag!,
        keyVersion: storedAccount.encryptionKeyVersion,
      }),
    ).toBe('1//super-secret-refresh-token');

    // 4. Audit logs and DTOs contain zero plaintext tokens
    const serialized = JSON.stringify({ res, audits: harness.stores.auditEvents });
    expect(serialized).not.toContain('ya29.super-secret-access-token');
    expect(serialized).not.toContain('1//super-secret-refresh-token');

    // 5. Replaying the exact same single-use OAuth state MUST fail
    await expect(
      oauth.handleCallback({
        state: started.state,
        code: 'google-auth-code-abc',
        browserNonceCookie: started.browserNonce,
        ipAddress: '127.0.0.1',
      }),
    ).rejects.toThrow(YouTubeOAuthError);
  });

  it('rejects invalid state, CSRF browser nonce mismatch, and user access_denied callbacks', async () => {
    const harness = createInMemoryYouTubeHarness();
    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: vi.fn(),
    });

    // access_denied
    await expect(
      oauth.handleCallback({
        errorParam: 'access_denied',
        ipAddress: '127.0.0.1',
      }),
    ).rejects.toMatchObject({ code: 'OAUTH_ACCESS_DENIED', category: 'oauth_denied' });

    // Unknown state
    await expect(
      oauth.handleCallback({
        state: 'forged-state',
        code: 'abc',
        browserNonceCookie: 'nonce',
        ipAddress: '127.0.0.1',
      }),
    ).rejects.toMatchObject({ code: 'OAUTH_STATE_INVALID' });

    // Valid state but wrong CSRF cookie nonce
    const started = await oauth.startAuthorizationFlow({
      workspaceId: 'ws_1',
      userId: 'usr_1',
      userEmail: 'admin@nds.local',
    });

    await expect(
      oauth.handleCallback({
        state: started.state,
        code: 'abc',
        browserNonceCookie: 'wrong-browser-nonce',
        ipAddress: '127.0.0.1',
      }),
    ).rejects.toMatchObject({ code: 'OAUTH_CSRF_MISMATCH', httpStatus: 403 });
  });

  it('coalesces concurrent token refreshes via distributed lock and handles refresh token rotation', async () => {
    const harness = createInMemoryYouTubeHarness();
    let nowMs = 1_700_000_000_000;
    let refreshCallCount = 0;

    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === GOOGLE_OAUTH_ENDPOINTS.TOKEN) {
        const body = String(init?.body || '');
        if (body.includes('grant_type=authorization_code')) {
          return jsonResponse({
            access_token: 'ya29.initial-token',
            refresh_token: '1//initial-refresh-token',
            expires_in: 60, // Expires quickly
          });
        }
        if (body.includes('grant_type=refresh_token')) {
          refreshCallCount += 1;
          await new Promise((r) => setTimeout(r, 25));
          return jsonResponse({
            access_token: 'ya29.rotated-access-token',
            refresh_token: '1//rotated-refresh-token',
            expires_in: 3600,
          });
        }
      }
      if (url === GOOGLE_OAUTH_ENDPOINTS.USERINFO) {
        return jsonResponse({ sub: 'sub-lock-1', email: 'lock@example.com' });
      }
      if (url.includes('/youtube/v3/channels')) {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({}, 404);
    });

    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: mockFetch,
      nowFn: () => nowMs,
      sleepFn: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 15))),
    });

    const started = await oauth.startAuthorizationFlow({
      workspaceId: 'ws_1',
      userId: 'usr_1',
      userEmail: 'admin@nds.local',
    });
    const cb = await oauth.handleCallback({
      state: started.state,
      code: 'code-1',
      browserNonceCookie: started.browserNonce,
      ipAddress: '127.0.0.1',
    });

    // Advance clock past expiry so all 5 concurrent callers trigger refresh simultaneously
    nowMs += 120_000;

    const results = await Promise.all([
      oauth.getValidAccessToken('ws_1', cb.accountId),
      oauth.getValidAccessToken('ws_1', cb.accountId),
      oauth.getValidAccessToken('ws_1', cb.accountId),
      oauth.getValidAccessToken('ws_1', cb.accountId),
      oauth.getValidAccessToken('ws_1', cb.accountId),
    ]);

    expect(refreshCallCount).toBe(1);
    for (const r of results) {
      expect(r.accessToken).toBe('ya29.rotated-access-token');
    }

    // Verify rotated refresh token was encrypted with a fresh IV
    const updatedVault = harness.stores.accounts.get(cb.accountId)!;
    expect(
      decryptSecret({
        ciphertext: updatedVault.refreshTokenEnc!,
        iv: updatedVault.refreshTokenIv!,
        authTag: updatedVault.refreshTokenAuthTag!,
        keyVersion: updatedVault.encryptionKeyVersion,
      }),
    ).toBe('1//rotated-refresh-token');
    expect(updatedVault.encryptionIv).not.toBe(updatedVault.refreshTokenIv);
  });

  it('marks account REVOKED and wipes tokens on Google invalid_grant error', async () => {
    const harness = createInMemoryYouTubeHarness();
    let nowMs = 1_700_000_000_000;

    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === GOOGLE_OAUTH_ENDPOINTS.TOKEN) {
        const body = String(init?.body || '');
        if (body.includes('grant_type=authorization_code')) {
          return jsonResponse({
            access_token: 'ya29.token-1',
            refresh_token: '1//revoked-refresh-token',
            expires_in: 60,
          });
        }
        return jsonResponse({ error: 'invalid_grant' }, 400);
      }
      if (url === GOOGLE_OAUTH_ENDPOINTS.USERINFO) {
        return jsonResponse({ sub: 'sub-rev-1', email: 'rev@example.com' });
      }
      if (url.includes('/youtube/v3/channels')) {
        return jsonResponse({
          items: [{ id: 'UC_REV_1', snippet: { title: 'Revoked Test' }, statistics: {} }],
        });
      }
      return jsonResponse({}, 404);
    });

    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: mockFetch,
      nowFn: () => nowMs,
    });

    const started = await oauth.startAuthorizationFlow({
      workspaceId: 'ws_1',
      userId: 'usr_1',
      userEmail: 'admin@nds.local',
    });
    const cb = await oauth.handleCallback({
      state: started.state,
      code: 'code-rev',
      browserNonceCookie: started.browserNonce,
      ipAddress: '127.0.0.1',
    });

    nowMs += 120_000;
    await expect(oauth.getValidAccessToken('ws_1', cb.accountId)).rejects.toThrow(
      YouTubeTokenRevokedError,
    );

    const acct = harness.stores.accounts.get(cb.accountId)!;
    expect(acct.status).toBe(YouTubeAccountStatus.REVOKED);
    expect(acct.accessTokenEnc).toBeNull();
    expect(acct.refreshTokenEnc).toBeNull();
    expect(acct.encryptionIv).toBeNull();
    expect(acct.refreshTokenIv).toBeNull();
    expect(harness.stores.channels.get(cb.channels[0].id)!.connectionStatus).toBe(
      YouTubeChannelConnectionStatus.REVOKED,
    );
  });

  it('performs soft disconnect: revokes remotely, wipes tokens, marks channel DISCONNECTED, and preserves historical data', async () => {
    const harness = createInMemoryYouTubeHarness();
    let revokedTokenSent: string | null = null;

    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === GOOGLE_OAUTH_ENDPOINTS.TOKEN) {
        return jsonResponse({
          access_token: 'ya29.active-access',
          refresh_token: '1//active-refresh',
          expires_in: 3600,
        });
      }
      if (url === GOOGLE_OAUTH_ENDPOINTS.USERINFO) {
        return jsonResponse({ sub: 'sub-disc-1', email: 'disc@example.com' });
      }
      if (url.includes('/youtube/v3/channels')) {
        return jsonResponse({
          items: [{ id: 'UC_DISC_1', snippet: { title: 'History Channel' }, statistics: {} }],
        });
      }
      if (url === GOOGLE_OAUTH_ENDPOINTS.REVOKE) {
        revokedTokenSent = String(init?.body || '');
        return jsonResponse({}, 200);
      }
      return jsonResponse({}, 404);
    });

    const oauth = new YouTubeOAuthService({
      youtubeRepo: harness.youtubeRepo,
      auditRepo: harness.auditRepo,
      fetchFn: mockFetch,
    });

    const started = await oauth.startAuthorizationFlow({
      workspaceId: 'ws_1',
      userId: 'usr_1',
      userEmail: 'admin@nds.local',
    });
    const cb = await oauth.handleCallback({
      state: started.state,
      code: 'code-disc',
      browserNonceCookie: started.browserNonce,
      ipAddress: '127.0.0.1',
    });

    const channelId = cb.channels[0].id;
    // Seed a synced video to verify history is preserved on disconnect
    await harness.youtubeRepo.upsertVideos('ws_1', channelId, [
      {
        youtubeVideoId: 'vid_hist_1',
        title: 'Historical Video',
        description: 'Must remain intact after disconnect',
        availabilityStatus: 'AVAILABLE',
      },
    ]);

    const discResult = await oauth.disconnectChannel({
      workspaceId: 'ws_1',
      channelId,
      actorUserId: 'usr_1',
      actorEmail: 'admin@nds.local',
      ipAddress: '127.0.0.1',
    });

    expect(discResult.disconnected).toBe(true);
    expect(discResult.remoteRevoked).toBe(true);
    expect(revokedTokenSent).toContain('token=');

    // Tokens completely wiped
    const acct = harness.stores.accounts.get(cb.accountId)!;
    expect(acct.status).toBe(YouTubeAccountStatus.REVOKED);
    expect(acct.accessTokenEnc).toBeNull();
    expect(acct.refreshTokenEnc).toBeNull();
    expect(acct.encryptionIv).toBeNull();
    expect(acct.refreshTokenIv).toBeNull();

    // Channel marked DISCONNECTED, historical channel & video preserved!
    const ch = harness.stores.channels.get(channelId)!;
    expect(ch.connectionStatus).toBe(YouTubeChannelConnectionStatus.DISCONNECTED);
    const savedVideos = await harness.youtubeRepo.listVideos({ workspaceId: 'ws_1', channelId });
    expect(savedVideos.total).toBe(1);
    expect(savedVideos.videos[0].youtubeVideoId).toBe('vid_hist_1');
  });
});
