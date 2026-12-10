import { getStoredAccessToken } from '../../sync/syncApi';
import {
  ApiHttpError,
  refreshStoredSession,
  toApiHttpError,
} from '../../lib/apiClientHelper';

export interface ReportRecipientDto {
  id: string;
  email: string;
  name: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReportRecipientInput {
  email: string;
  name: string | null;
  active: boolean;
}

export interface ReportRecipientsApiOptions {
  baseUrl?: string;
  authBaseUrl?: string;
  getAccessToken?: () => string | null;
  fetchFn?: typeof fetch;
}

export class ReportRecipientsApiClient {
  private baseUrl: string;
  private authBaseUrl: string;
  private getAccessToken: () => string | null;
  private fetchFn: typeof fetch;

  constructor(options: ReportRecipientsApiOptions = {}) {
    this.baseUrl = options.baseUrl ?? '/api/v1/settings/report-recipients';
    this.authBaseUrl = options.authBaseUrl ?? '/api/v1/auth';
    this.getAccessToken = options.getAccessToken ?? getStoredAccessToken;
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
  }

  private getHeaders(): Record<string, string> {
    const token = this.getAccessToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  private async request<T>(init: RequestInit): Promise<T> {
    let res = await this.fetchFn(this.baseUrl, {
      ...init,
      headers: this.getHeaders(),
      credentials: 'include',
    });

    if (res.status === 401) {
      const refreshed = await refreshStoredSession(this.authBaseUrl, this.fetchFn);
      if (refreshed) {
        res = await this.fetchFn(this.baseUrl, {
          ...init,
          headers: this.getHeaders(),
          credentials: 'include',
        });
      }
    }

    if (!res.ok) {
      throw await toApiHttpError(res);
    }

    return (await res.json()) as T;
  }

  async getRecipients(): Promise<ReportRecipientDto[]> {
    return this.request<ReportRecipientDto[]>({ method: 'GET' });
  }

  async updateRecipients(recipients: ReportRecipientInput[]): Promise<ReportRecipientDto[]> {
    return this.request<ReportRecipientDto[]>({
      method: 'PUT',
      body: JSON.stringify({ recipients }),
    });
  }
}

export { ApiHttpError };
export const reportRecipientsApi = new ReportRecipientsApiClient();
