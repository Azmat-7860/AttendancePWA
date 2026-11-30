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
  getAccessToken?: () => string | null;
  fetchFn?: typeof fetch;
}

export class SyncApiClient {
  private baseUrl: string;
  private getAccessToken: () => string | null;
  private fetchFn: typeof fetch;

  constructor(options: SyncApiOptions = {}) {
    this.baseUrl = options.baseUrl ?? '/api/v1/sync';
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

  async push(request: SyncPushRequestDto): Promise<SyncPushResponseDto> {
    const res = await this.fetchFn(`${this.baseUrl}/push`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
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
    const res = await this.fetchFn(url, {
      method: 'GET',
      headers: this.getAuthHeaders(),
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      throw new Error(`Sync pull failed (${res.status}): ${errorText}`);
    }

    return (await res.json()) as SyncPullResponseDto;
  }
}

export const syncApiClient = new SyncApiClient();
