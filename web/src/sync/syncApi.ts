import type {
  SyncPushRequestDto,
  SyncPushResponseDto,
  SyncPullResponseDto,
} from './types';

const STORAGE_KEY = 'attendance_session';

export function getStoredAccessToken(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.accessToken ?? null;
  } catch {
    return null;
  }
}

export interface SyncApiOptions {
  baseUrl?: string;
  authBaseUrl?: string;
  getAccessToken?: () => string | null;
  fetchFn?: typeof fetch;
}

export class SyncApiClient {
  private baseUrl: string;
  private authBaseUrl: string;
  private getAccessToken: () => string | null;
  private fetchFn: typeof fetch;
  private refreshPromise: Promise<boolean> | null = null;

  constructor(options: SyncApiOptions = {}) {
    this.baseUrl = options.baseUrl ?? '/api/v1/sync';
    this.authBaseUrl = options.authBaseUrl ?? '/api/v1/auth';
    this.getAccessToken = options.getAccessToken ?? getStoredAccessToken;
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
  }

  private getAuthHeaders(): Record<string, string> {
    const token = this.getAccessToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  private async refreshSession(): Promise<boolean> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      try {
        const res = await this.fetchFn(`${this.authBaseUrl}/refresh`, {
          method: 'POST',
        });
        if (!res.ok) {
          return false;
        }
        const data = (await res.json()) as { user?: unknown; accessToken?: string };
        if (!data?.accessToken || !data?.user) {
          return false;
        }

        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ user: data.user, accessToken: data.accessToken })
          );
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('attendance-session-updated', {
              detail: { user: data.user, accessToken: data.accessToken },
            })
          );
        }
        return true;
      } catch {
        return false;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  private async fetchWithAuthRetry(url: string, init: RequestInit): Promise<Response> {
    const res = await this.fetchFn(url, {
      ...init,
      headers: this.getAuthHeaders(),
    });

    if (res.status === 401) {
      const refreshed = await this.refreshSession();
      if (refreshed) {
        return this.fetchFn(url, {
          ...init,
          headers: this.getAuthHeaders(),
        });
      }
    }

    return res;
  }

  async push(request: SyncPushRequestDto): Promise<SyncPushResponseDto> {
    const res = await this.fetchWithAuthRetry(`${this.baseUrl}/push`, {
      method: 'POST',
      body: JSON.stringify(request),
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      throw new Error(`Sync push failed (${res.status}): ${errorText}`);
    }

    return (await res.json()) as SyncPushResponseDto;
  }

  async pull(cursor = 0, limit = 100): Promise<SyncPullResponseDto> {
    const url = `${this.baseUrl}/pull?cursor=${encodeURIComponent(cursor)}&limit=${encodeURIComponent(limit)}`;
    const res = await this.fetchWithAuthRetry(url, {
      method: 'GET',
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      throw new Error(`Sync pull failed (${res.status}): ${errorText}`);
    }

    return (await res.json()) as SyncPullResponseDto;
  }
}

export const syncApiClient = new SyncApiClient();
