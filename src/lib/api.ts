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
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  if (options.body !== undefined && !isFormData) {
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
    body:
      options.body === undefined
        ? undefined
        : isFormData
          ? (options.body as FormData)
          : JSON.stringify(options.body),
  });

  if (response.status === 204) {
    return undefined as T;
  }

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

/**
 * Streams a multipart file upload using XMLHttpRequest so the UI displays real byte-upload progress.
 * Sends credentials cookies, CSRF header, and in-memory Bearer token identically to apiRequest.
 */
export function uploadFileWithProgress<T>(
  url: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;

    if (activeSessionToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${activeSessionToken}`);
    }
    const csrf = readCookie('nds_csrf') || activeCsrfToken;
    if (csrf) {
      xhr.setRequestHeader('X-CSRF-Token', csrf);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress?.(pct);
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('Network error during file upload.', 0, 'UPLOAD_NETWORK_ERROR'));
    };

    xhr.onabort = () => {
      reject(new ApiError('Upload was cancelled.', 0, 'UPLOAD_ABORTED'));
    };

    xhr.onload = () => {
      let parsed: { data?: T; error?: { code?: string; message?: string } } = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}') as {
          data?: T;
          error?: { code?: string; message?: string };
        };
      } catch {
        // Non-JSON response
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(parsed.data as T);
      } else {
        reject(
          new ApiError(
            parsed.error?.message || `Upload failed with HTTP ${xhr.status}`,
            xhr.status,
            parsed.error?.code || 'UPLOAD_FAILED',
          ),
        );
      }
    };

    xhr.send(formData);
  });
}

