// In-memory CSRF & optional bearer token fallback — never persisted to localStorage or sessionStorage.
let activeSessionToken: string | null = null;
let activeCsrfToken: string | null = null;

export function setSessionToken(token: string | null, csrfToken?: string | null): void {
  activeSessionToken = token;
  if (csrfToken !== undefined) {
    activeCsrfToken = csrfToken;
  } else if (token === null) {
    activeCsrfToken = null;
  }
}

export function getSessionToken(): string | null {
  return activeSessionToken;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`).exec(document.cookie);
  return match ? decodeURIComponent(match[1]) : null;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    skipAuth?: boolean;
  } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (!options.skipAuth && activeSessionToken) {
    headers['Authorization'] = `Bearer ${activeSessionToken}`;
  }

  // Attach CSRF double-submit token on state-changing requests
  if (method !== 'GET') {
    const csrf = readCookie('nds_csrf') || activeCsrfToken;
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  const response = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    data?: T;
    error?: { code?: string; message?: string };
  };

  if (!response.ok) {
    throw new ApiError(
      payload.error?.message || `Request failed with HTTP ${response.status}`,
      response.status,
      payload.error?.code || 'REQUEST_FAILED',
    );
  }

  return payload.data as T;
}
