import crypto from 'node:crypto';
import { YouTubeAccountStatus, YouTubeChannelConnectionStatus } from '@prisma/client';
import { getRuntimeConfig } from '../config/env.ts';
import {
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  sha256Hex,
  timingSafeCompareSecret,
} from '../crypto.ts';
import {
  acquireDistributedLock,
  consumeSingleUseJson,
  releaseDistributedLock,
  setSingleUseJson,
  type StateStoreOptions,
} from '../redis/client.ts';
import { auditRepository, type AuditRepository } from '../repositories/audit.repository.ts';
import {
  youtubeRepository,
  type YouTubeChannelDto,
  type YouTubeRepository,
} from '../repositories/youtube.repository.ts';
import {
  GOOGLE_OAUTH_ENDPOINTS,
  resolveYouTubeOAuthScopes,
  YOUTUBE_API_BASES,
  YOUTUBE_MONETARY_SCOPE,
  YOUTUBE_OAUTH_STATE_TTL_SECONDS,
  YOUTUBE_TOKEN_REFRESH_BUFFER_MS,
  YOUTUBE_TOKEN_REFRESH_LOCK_TTL_MS,
} from './config.ts';
import {
  YouTubeConfigError,
  YouTubeOAuthError,
  YouTubeTokenRevokedError,
} from './errors.ts';

interface StoredOAuthStatePayload {
  workspaceId: string;
  userId: string;
  userEmail: string;
  codeVerifier: string;
  browserNonceHash: string;
  includeMonetaryScope: boolean;
  createdAtIso: string;
}

export interface YouTubeOAuthServiceDeps {
  youtubeRepo?: YouTubeRepository;
  auditRepo?: AuditRepository;
  fetchFn?: typeof fetch;
  stateStoreOptions?: StateStoreOptions;
  nowFn?: () => number;
  sleepFn?: (ms: number) => Promise<void>;
}

function base64UrlSha256(input: string): string {
  return crypto
    .createHash('sha256')
    .update(input, 'utf8')
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function generatePkceVerifier(): string {
  return crypto
    .randomBytes(32)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function parseBigIntSafe(raw: unknown): bigint {
  if (typeof raw === 'bigint') return raw;
  if (typeof raw === 'number' && Number.isFinite(raw)) return BigInt(Math.trunc(raw));
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) return BigInt(raw.trim());
  return 0n;
}

function parseIntSafe(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0;
}

export class YouTubeOAuthService {
  private readonly youtubeRepo: YouTubeRepository;
  private readonly auditRepo: AuditRepository;
  private readonly fetchFn: typeof fetch;
  private readonly stateStoreOptions: StateStoreOptions;
  private readonly nowFn: () => number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(deps: YouTubeOAuthServiceDeps = {}) {
    this.youtubeRepo = deps.youtubeRepo ?? youtubeRepository;
    this.auditRepo = deps.auditRepo ?? auditRepository;
    this.fetchFn = deps.fetchFn ?? fetch;
    this.stateStoreOptions = deps.stateStoreOptions ?? {};
    this.nowFn = deps.nowFn ?? (() => Date.now());
    this.sleepFn =
      deps.sleepFn ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  getPublicConfig() {
    const cfg = getRuntimeConfig();
    const clientIdPresent = Boolean(cfg.youtubeClientId);
    const clientSecretPresent = Boolean(cfg.youtubeClientSecret);
    const redirectUriPresent = Boolean(cfg.youtubeRedirectUri);
    const scopes = resolveYouTubeOAuthScopes(cfg.youtubeEnableMonetaryScope);

    return {
      configured: clientIdPresent && clientSecretPresent && redirectUriPresent,
      clientIdPresent,
      clientSecretPresent,
      redirectUriPresent,
      redirectUri: cfg.youtubeRedirectUri,
      monetaryScopeEnabled: cfg.youtubeEnableMonetaryScope,
      scopes,
      dailyQuotaLimit: cfg.youtubeDailyQuotaLimit,
      readOnlyMode: true,
    };
  }

  private requireOAuthEnv() {
    const cfg = getRuntimeConfig();
    if (!cfg.youtubeClientId || !cfg.youtubeClientSecret || !cfg.youtubeRedirectUri) {
      throw new YouTubeConfigError(
        'YouTube OAuth requires YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REDIRECT_URI on the server.',
      );
    }
    return {
      clientId: cfg.youtubeClientId,
      clientSecret: cfg.youtubeClientSecret,
      redirectUri: cfg.youtubeRedirectUri,
      defaultMonetary: cfg.youtubeEnableMonetaryScope,
    };
  }

  /**
   * Starts Google OAuth 2.0 Authorization Code + PKCE flow.
   * Persists single-use state + code_verifier + browser nonce hash in Redis (TTL 10m).
   */
  async startAuthorizationFlow(params: {
    workspaceId: string;
    userId: string;
    userEmail: string;
    includeMonetaryScope?: boolean;
  }): Promise<{
    authorizationUrl: string;
    browserNonce: string;
    state: string;
    expiresInSeconds: number;
  }> {
    const oauthCfg = this.requireOAuthEnv();
    const includeMonetaryScope =
      params.includeMonetaryScope !== undefined
        ? params.includeMonetaryScope
        : oauthCfg.defaultMonetary;

    const state = generateOpaqueToken(32);
    const codeVerifier = generatePkceVerifier();
    const codeChallenge = base64UrlSha256(codeVerifier);
    const browserNonce = generateOpaqueToken(24);
    const scopes = resolveYouTubeOAuthScopes(includeMonetaryScope);

    const payload: StoredOAuthStatePayload = {
      workspaceId: params.workspaceId,
      userId: params.userId,
      userEmail: params.userEmail,
      codeVerifier,
      browserNonceHash: sha256Hex(browserNonce),
      includeMonetaryScope,
      createdAtIso: new Date(this.nowFn()).toISOString(),
    };

    await setSingleUseJson(
      `yt:oauth:state:${sha256Hex(state)}`,
      payload,
      YOUTUBE_OAUTH_STATE_TTL_SECONDS,
      this.stateStoreOptions,
    );

    const url = new URL(GOOGLE_OAUTH_ENDPOINTS.AUTHORIZATION);
    url.searchParams.set('client_id', oauthCfg.clientId);
    url.searchParams.set('redirect_uri', oauthCfg.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', scopes.join(' '));
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set('include_granted_scopes', 'true');
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('state', state);

    return {
      authorizationUrl: url.toString(),
      browserNonce,
      state,
      expiresInSeconds: YOUTUBE_OAUTH_STATE_TTL_SECONDS,
    };
  }

  /**
   * Handles Google OAuth 2.0 callback securely:
   * - Single-use Redis state validation (GETDEL)
   * - Timing-safe CSRF browser nonce cookie verification
   * - PKCE authorization code exchange
   * - Independent AES-256-GCM encryption for access token & refresh token
   * - Connected channel discovery & workspace-scoped upsert
   */
  async handleCallback(params: {
    state?: string;
    code?: string;
    errorParam?: string;
    browserNonceCookie?: string;
    ipAddress: string;
  }): Promise<{
    workspaceId: string;
    accountId: string;
    channels: YouTubeChannelDto[];
  }> {
    if (params.errorParam) {
      const safeReason =
        params.errorParam === 'access_denied' ? 'oauth_access_denied' : 'oauth_provider_error';
      throw new YouTubeOAuthError(
        safeReason.toUpperCase(),
        params.errorParam === 'access_denied'
          ? 'Google authorization was cancelled by the user.'
          : 'Google OAuth authorization returned an error.',
        'oauth_denied',
        400,
      );
    }

    if (!params.state || !params.code) {
      throw new YouTubeOAuthError(
        'OAUTH_INVALID_CALLBACK',
        'Missing required OAuth state or authorization code.',
        'oauth_invalid_state',
        400,
      );
    }

    const stored = await consumeSingleUseJson<StoredOAuthStatePayload>(
      `yt:oauth:state:${sha256Hex(params.state)}`,
      this.stateStoreOptions,
    );

    if (!stored) {
      throw new YouTubeOAuthError(
        'OAUTH_STATE_INVALID',
        'OAuth state is invalid, expired, or already used.',
        'oauth_invalid_state',
        400,
      );
    }

    if (
      !params.browserNonceCookie ||
      !timingSafeCompareSecret(sha256Hex(params.browserNonceCookie), stored.browserNonceHash)
    ) {
      await this.auditRepo.append({
        workspaceId: stored.workspaceId,
        actorUserId: stored.userId,
        actorEmail: stored.userEmail,
        action: 'youtube.oauth_callback',
        resourceType: 'youtube_account',
        resourceId: 'oauth_state',
        ipAddress: params.ipAddress,
        outcome: 'denied',
        details: { reason: 'csrf_nonce_mismatch' },
      });
      throw new YouTubeOAuthError(
        'OAUTH_CSRF_MISMATCH',
        'OAuth callback browser verification failed.',
        'oauth_invalid_state',
        403,
      );
    }

    const oauthCfg = this.requireOAuthEnv();

    // 1. Exchange authorization code + PKCE verifier for tokens
    const tokenBody = new URLSearchParams({
      code: params.code,
      client_id: oauthCfg.clientId,
      client_secret: oauthCfg.clientSecret,
      redirect_uri: oauthCfg.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: stored.codeVerifier,
    });

    const tokenRes = await this.fetchFn(GOOGLE_OAUTH_ENDPOINTS.TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
    });

    if (!tokenRes.ok) {
      await this.auditRepo.append({
        workspaceId: stored.workspaceId,
        actorUserId: stored.userId,
        actorEmail: stored.userEmail,
        action: 'youtube.oauth_callback',
        resourceType: 'youtube_account',
        resourceId: 'token_exchange',
        ipAddress: params.ipAddress,
        outcome: 'error',
        details: { httpStatus: tokenRes.status, reason: 'token_exchange_failed' },
      });
      throw new YouTubeOAuthError(
        'OAUTH_TOKEN_EXCHANGE_FAILED',
        'Failed to exchange Google authorization code for tokens.',
        'oauth_exchange_failed',
        502,
      );
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };

    if (!tokenJson.access_token) {
      throw new YouTubeOAuthError(
        'OAUTH_MISSING_ACCESS_TOKEN',
        'Google OAuth response did not include an access token.',
        'oauth_exchange_failed',
        502,
      );
    }

    const expiresInSec =
      typeof tokenJson.expires_in === 'number' && tokenJson.expires_in > 0
        ? tokenJson.expires_in
        : 3600;
    const tokenExpiresAt = new Date(this.nowFn() + expiresInSec * 1000);
    const grantedScopes =
      typeof tokenJson.scope === 'string' && tokenJson.scope.trim().length > 0
        ? tokenJson.scope.trim().split(/\s+/)
        : resolveYouTubeOAuthScopes(stored.includeMonetaryScope);

    // 2. Identify Google account subject & email via OpenID Connect userinfo
    const userInfoRes = await this.fetchFn(GOOGLE_OAUTH_ENDPOINTS.USERINFO, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });

    let googleSubjectId = '';
    let accountEmail = stored.userEmail;
    if (userInfoRes.ok) {
      const ui = (await userInfoRes.json()) as { sub?: string; email?: string };
      if (ui.sub) googleSubjectId = ui.sub;
      if (ui.email) accountEmail = ui.email.toLowerCase();
    }

    // 3. Discover authorized channels via YouTube Data API v3 channels.list?mine=true
    const channelsUrl = new URL(`${YOUTUBE_API_BASES.DATA_V3}/channels`);
    channelsUrl.searchParams.set('part', 'snippet,contentDetails,statistics');
    channelsUrl.searchParams.set('mine', 'true');
    channelsUrl.searchParams.set('maxResults', '50');

    const channelsRes = await this.fetchFn(channelsUrl.toString(), {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });

    if (!channelsRes.ok) {
      throw new YouTubeOAuthError(
        'YOUTUBE_CHANNEL_DISCOVERY_FAILED',
        'Connected Google account succeeded, but YouTube channel discovery failed.',
        'oauth_exchange_failed',
        502,
      );
    }

    const channelsJson = (await channelsRes.json()) as {
      items?: Array<{
        id: string;
        etag?: string;
        snippet?: {
          title?: string;
          description?: string;
          customUrl?: string;
          publishedAt?: string;
          country?: string;
          thumbnails?: {
            high?: { url?: string };
            medium?: { url?: string };
            default?: { url?: string };
          };
        };
        contentDetails?: {
          relatedPlaylists?: {
            uploads?: string;
          };
        };
        statistics?: {
          subscriberCount?: string;
          hiddenSubscriberCount?: boolean;
          videoCount?: string;
          viewCount?: string;
        };
      }>;
    };

    const items = channelsJson.items ?? [];
    if (!googleSubjectId) {
      googleSubjectId = items[0]?.id ? `yt-ch:${items[0].id}` : `yt-acct:${sha256Hex(accountEmail)}`;
    }

    // 4. Encrypt access token and refresh token with STRICTLY INDEPENDENT AES-256-GCM IVs & AuthTags
    const encAccess = encryptSecret(tokenJson.access_token);
    const encRefresh = tokenJson.refresh_token ? encryptSecret(tokenJson.refresh_token) : null;

    const account = await this.youtubeRepo.upsertAccountTokens({
      workspaceId: stored.workspaceId,
      googleSubjectId,
      email: accountEmail,
      accessTokenEnc: encAccess.ciphertext,
      encryptionIv: encAccess.iv,
      encryptionAuthTag: encAccess.authTag,
      refreshTokenEnc: encRefresh ? encRefresh.ciphertext : null,
      refreshTokenIv: encRefresh ? encRefresh.iv : null,
      refreshTokenAuthTag: encRefresh ? encRefresh.authTag : null,
      encryptionKeyVersion: encAccess.keyVersion,
      tokenExpiresAt,
      scopes: grantedScopes,
    });

    // 5. Upsert discovered channels (duplicate-safe via @@unique([workspaceId, youtubeChannelId]))
    const registeredChannels: YouTubeChannelDto[] = [];
    for (const ch of items) {
      const thumb =
        ch.snippet?.thumbnails?.high?.url ||
        ch.snippet?.thumbnails?.medium?.url ||
        ch.snippet?.thumbnails?.default?.url ||
        null;
      const customUrl = ch.snippet?.customUrl ?? null;

      const saved = await this.youtubeRepo.upsertChannel({
        workspaceId: stored.workspaceId,
        accountId: account.id,
        youtubeChannelId: ch.id,
        title: ch.snippet?.title || 'Untitled Channel',
        description: ch.snippet?.description ?? null,
        handle: customUrl && customUrl.startsWith('@') ? customUrl : customUrl,
        customUrl,
        thumbnailUrl: thumb,
        publishedAt: ch.snippet?.publishedAt ? new Date(ch.snippet.publishedAt) : null,
        country: ch.snippet?.country ?? null,
        uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads ?? null,
        subscriberCount: parseBigIntSafe(ch.statistics?.subscriberCount),
        hiddenSubscriberCount: Boolean(ch.statistics?.hiddenSubscriberCount),
        videoCount: parseIntSafe(ch.statistics?.videoCount),
        viewCount: parseBigIntSafe(ch.statistics?.viewCount),
        etag: ch.etag ?? null,
        markSynced: true,
      });
      registeredChannels.push(saved);
    }

    await this.auditRepo.append({
      workspaceId: stored.workspaceId,
      actorUserId: stored.userId,
      actorEmail: stored.userEmail,
      action: 'youtube.account_connected',
      resourceType: 'youtube_account',
      resourceId: account.id,
      ipAddress: params.ipAddress,
      outcome: 'success',
      details: {
        channelsDiscovered: registeredChannels.length,
        hasRefreshToken: account.hasRefreshToken,
        monetaryScopeGranted: grantedScopes.includes(YOUTUBE_MONETARY_SCOPE),
      },
    });

    return {
      workspaceId: stored.workspaceId,
      accountId: account.id,
      channels: registeredChannels,
    };
  }

  /**
   * Returns a valid, decrypted access token for an account.
   * Automatically refreshes expiring tokens under a distributed Redis lock so concurrent
   * callers coalesce into a single upstream refresh request and safely handle token rotation.
   */
  async getValidAccessToken(
    workspaceId: string,
    accountId: string,
    options: { forceRefresh?: boolean } = {},
  ): Promise<{ accessToken: string; grantedScopes: string[] }> {
    const vault = await this.youtubeRepo.getAccountVaultById(workspaceId, accountId);
    if (!vault) {
      throw new YouTubeTokenRevokedError(accountId, 'Connected YouTube account was not found.');
    }

    if (
      vault.status === YouTubeAccountStatus.REVOKED ||
      vault.status === YouTubeAccountStatus.DISCONNECTED
    ) {
      throw new YouTubeTokenRevokedError(accountId);
    }

    const isFresh =
      !options.forceRefresh &&
      vault.accessTokenEnc &&
      vault.encryptionIv &&
      vault.encryptionAuthTag &&
      vault.tokenExpiresAt &&
      vault.tokenExpiresAt.getTime() > this.nowFn() + YOUTUBE_TOKEN_REFRESH_BUFFER_MS;

    if (isFresh) {
      const accessToken = decryptSecret({
        ciphertext: vault.accessTokenEnc!,
        iv: vault.encryptionIv!,
        authTag: vault.encryptionAuthTag!,
        keyVersion: vault.encryptionKeyVersion,
      });
      return { accessToken, grantedScopes: vault.scopes };
    }

    // Acquire distributed Redis lock to prevent concurrent refresh races
    const lockKey = `yt:token_refresh:${accountId}`;
    const lockOwner = generateOpaqueToken(16);

    for (let waitAttempt = 0; waitAttempt < 25; waitAttempt += 1) {
      const acquired = await acquireDistributedLock(
        lockKey,
        lockOwner,
        YOUTUBE_TOKEN_REFRESH_LOCK_TTL_MS,
        this.stateStoreOptions,
      );

      if (acquired) {
        try {
          // Double-check after acquiring lock in case another worker just refreshed
          const reloaded = await this.youtubeRepo.getAccountVaultById(workspaceId, accountId);
          if (!reloaded) {
            throw new YouTubeTokenRevokedError(accountId);
          }
          if (
            reloaded.status === YouTubeAccountStatus.REVOKED ||
            reloaded.status === YouTubeAccountStatus.DISCONNECTED
          ) {
            throw new YouTubeTokenRevokedError(accountId);
          }

          const reloadedFresh =
            !options.forceRefresh &&
            reloaded.accessTokenEnc &&
            reloaded.encryptionIv &&
            reloaded.encryptionAuthTag &&
            reloaded.tokenExpiresAt &&
            reloaded.tokenExpiresAt.getTime() > this.nowFn() + YOUTUBE_TOKEN_REFRESH_BUFFER_MS;

          if (reloadedFresh) {
            const accessToken = decryptSecret({
              ciphertext: reloaded.accessTokenEnc!,
              iv: reloaded.encryptionIv!,
              authTag: reloaded.encryptionAuthTag!,
              keyVersion: reloaded.encryptionKeyVersion,
            });
            return { accessToken, grantedScopes: reloaded.scopes };
          }

          return await this.performRefreshUnderLock(reloaded);
        } finally {
          await releaseDistributedLock(lockKey, lockOwner, this.stateStoreOptions);
        }
      }

      // Another worker holds the refresh lock — wait briefly and re-read vault
      await this.sleepFn(100);
      const refreshed = await this.youtubeRepo.getAccountVaultById(workspaceId, accountId);
      if (
        refreshed &&
        refreshed.status === YouTubeAccountStatus.ACTIVE &&
        refreshed.accessTokenEnc &&
        refreshed.encryptionIv &&
        refreshed.encryptionAuthTag &&
        refreshed.tokenExpiresAt &&
        refreshed.tokenExpiresAt.getTime() > this.nowFn() + YOUTUBE_TOKEN_REFRESH_BUFFER_MS
      ) {
        const accessToken = decryptSecret({
          ciphertext: refreshed.accessTokenEnc,
          iv: refreshed.encryptionIv,
          authTag: refreshed.encryptionAuthTag,
          keyVersion: refreshed.encryptionKeyVersion,
        });
        return { accessToken, grantedScopes: refreshed.scopes };
      }
      if (
        refreshed &&
        (refreshed.status === YouTubeAccountStatus.REVOKED ||
          refreshed.status === YouTubeAccountStatus.DISCONNECTED)
      ) {
        throw new YouTubeTokenRevokedError(accountId);
      }
    }

    throw new YouTubeOAuthError(
      'TOKEN_REFRESH_LOCK_TIMEOUT',
      'Timed out waiting for concurrent YouTube token refresh.',
      'token_refresh_failed',
      503,
    );
  }

  private async performRefreshUnderLock(vault: {
    id: string;
    workspaceId: string;
    email: string;
    refreshTokenEnc: string | null;
    refreshTokenIv: string | null;
    refreshTokenAuthTag: string | null;
    encryptionKeyVersion: number;
    scopes: string[];
  }): Promise<{ accessToken: string; grantedScopes: string[] }> {
    if (!vault.refreshTokenEnc || !vault.refreshTokenIv || !vault.refreshTokenAuthTag) {
      await this.youtubeRepo.markAccountRevokedOrDisconnected({
        workspaceId: vault.workspaceId,
        accountId: vault.id,
        accountStatus: YouTubeAccountStatus.EXPIRED,
        channelStatus: YouTubeChannelConnectionStatus.TOKEN_EXPIRED,
        wipeTokens: false,
        errorCode: 'MISSING_REFRESH_TOKEN',
        errorCategory: 'token_revoked',
      });
      throw new YouTubeTokenRevokedError(
        vault.id,
        'No refresh token is available for this YouTube account. Reconnect the channel.',
      );
    }

    const oauthCfg = this.requireOAuthEnv();
    const refreshToken = decryptSecret({
      ciphertext: vault.refreshTokenEnc,
      iv: vault.refreshTokenIv,
      authTag: vault.refreshTokenAuthTag,
      keyVersion: vault.encryptionKeyVersion,
    });

    const body = new URLSearchParams({
      client_id: oauthCfg.clientId,
      client_secret: oauthCfg.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });

    const res = await this.fetchFn(GOOGLE_OAUTH_ENDPOINTS.TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      if (errBody.error === 'invalid_grant' || res.status === 400 || res.status === 401) {
        await this.youtubeRepo.markAccountRevokedOrDisconnected({
          workspaceId: vault.workspaceId,
          accountId: vault.id,
          accountStatus: YouTubeAccountStatus.REVOKED,
          channelStatus: YouTubeChannelConnectionStatus.REVOKED,
          wipeTokens: true,
          errorCode: 'OAUTH_INVALID_GRANT',
          errorCategory: 'token_revoked',
        });
        await this.auditRepo.append({
          workspaceId: vault.workspaceId,
          actorUserId: null,
          actorEmail: 'system',
          action: 'youtube.token_revoked',
          resourceType: 'youtube_account',
          resourceId: vault.id,
          ipAddress: 'internal',
          outcome: 'denied',
          details: { reason: 'invalid_grant' },
        });
        throw new YouTubeTokenRevokedError(vault.id);
      }

      throw new YouTubeOAuthError(
        'TOKEN_REFRESH_FAILED',
        `Google token refresh failed with HTTP ${res.status}.`,
        'token_refresh_failed',
        502,
      );
    }

    const json = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };

    if (!json.access_token) {
      throw new YouTubeOAuthError(
        'TOKEN_REFRESH_EMPTY',
        'Google token refresh did not return an access token.',
        'token_refresh_failed',
        502,
      );
    }

    const expiresInSec =
      typeof json.expires_in === 'number' && json.expires_in > 0 ? json.expires_in : 3600;
    const tokenExpiresAt = new Date(this.nowFn() + expiresInSec * 1000);
    const encAccess = encryptSecret(json.access_token);
    const encRotatedRefresh = json.refresh_token ? encryptSecret(json.refresh_token) : null;
    const updatedScopes =
      typeof json.scope === 'string' && json.scope.trim().length > 0
        ? json.scope.trim().split(/\s+/)
        : vault.scopes;

    await this.youtubeRepo.updateRefreshedAccountTokens({
      workspaceId: vault.workspaceId,
      accountId: vault.id,
      accessTokenEnc: encAccess.ciphertext,
      encryptionIv: encAccess.iv,
      encryptionAuthTag: encAccess.authTag,
      refreshTokenEnc: encRotatedRefresh?.ciphertext ?? null,
      refreshTokenIv: encRotatedRefresh?.iv ?? null,
      refreshTokenAuthTag: encRotatedRefresh?.authTag ?? null,
      encryptionKeyVersion: encAccess.keyVersion,
      tokenExpiresAt,
      scopes: updatedScopes,
    });

    await this.auditRepo.append({
      workspaceId: vault.workspaceId,
      actorUserId: null,
      actorEmail: 'system',
      action: 'youtube.token_refreshed',
      resourceType: 'youtube_account',
      resourceId: vault.id,
      ipAddress: 'internal',
      outcome: 'success',
      details: { refreshTokenRotated: Boolean(encRotatedRefresh) },
    });

    return { accessToken: json.access_token, grantedScopes: updatedScopes };
  }

  /**
   * Soft-disconnects a YouTube channel and its linked OAuth account:
   * - Best-effort remote token revocation at Google
   * - Wipes all encrypted OAuth tokens in PostgreSQL
   * - Marks account REVOKED and linked channels DISCONNECTED (preserving historical data)
   * - Cancels pending/deferred sync jobs for the channel
   */
  async disconnectChannel(params: {
    workspaceId: string;
    channelId: string;
    actorUserId: string;
    actorEmail: string;
    ipAddress: string;
  }): Promise<{ disconnected: true; remoteRevoked: boolean; cancelledJobs: number }> {
    const channel = await this.youtubeRepo.getChannelById(params.workspaceId, params.channelId);
    if (!channel) {
      throw new YouTubeOAuthError(
        'CHANNEL_NOT_FOUND',
        'YouTube channel was not found in this workspace.',
        'not_found',
        404,
      );
    }

    const vault = await this.youtubeRepo.getAccountVaultById(params.workspaceId, channel.accountId);
    let remoteRevoked = false;

    if (vault) {
      // Best-effort revoke refresh token (or access token) at Google
      let tokenToRevoke: string | null = null;
      try {
        if (vault.refreshTokenEnc && vault.refreshTokenIv && vault.refreshTokenAuthTag) {
          tokenToRevoke = decryptSecret({
            ciphertext: vault.refreshTokenEnc,
            iv: vault.refreshTokenIv,
            authTag: vault.refreshTokenAuthTag,
            keyVersion: vault.encryptionKeyVersion,
          });
        } else if (vault.accessTokenEnc && vault.encryptionIv && vault.encryptionAuthTag) {
          tokenToRevoke = decryptSecret({
            ciphertext: vault.accessTokenEnc,
            iv: vault.encryptionIv,
            authTag: vault.encryptionAuthTag,
            keyVersion: vault.encryptionKeyVersion,
          });
        }
      } catch {
        tokenToRevoke = null;
      }

      if (tokenToRevoke) {
        try {
          const revokeRes = await this.fetchFn(GOOGLE_OAUTH_ENDPOINTS.REVOKE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token: tokenToRevoke }).toString(),
          });
          remoteRevoked = revokeRes.ok;
        } catch {
          remoteRevoked = false;
        }
      }

      await this.youtubeRepo.markAccountRevokedOrDisconnected({
        workspaceId: params.workspaceId,
        accountId: vault.id,
        accountStatus: YouTubeAccountStatus.REVOKED,
        channelStatus: YouTubeChannelConnectionStatus.DISCONNECTED,
        wipeTokens: true,
        errorCode: null,
        errorCategory: null,
      });
    }

    const cancelledJobs = await this.youtubeRepo.cancelActiveJobsForChannel(
      params.workspaceId,
      channel.id,
    );

    await this.auditRepo.append({
      workspaceId: params.workspaceId,
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      action: 'youtube.channel_disconnected',
      resourceType: 'youtube_channel',
      resourceId: channel.id,
      ipAddress: params.ipAddress,
      outcome: 'success',
      details: {
        youtubeChannelId: channel.youtubeChannelId,
        remoteRevoked,
        cancelledJobs,
        historyPreserved: true,
      },
    });

    return { disconnected: true, remoteRevoked, cancelledJobs };
  }
}

export const youtubeOAuthService = new YouTubeOAuthService();
