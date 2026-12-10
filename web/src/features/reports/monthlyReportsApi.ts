import { getStoredAccessToken } from '../../sync/syncApi';
import { refreshStoredSession, toApiHttpError } from '../../lib/apiClientHelper';

export interface FailedMonthlyReportDto {
  id: string;
  periodMonth: string;
  version: number;
  attempts: number;
  lastError: string | null;
  updatedAt: string;
}

export interface MonthlyReportsApiOptions {
  baseUrl?: string;
  authBaseUrl?: string;
  getAccessToken?: () => string | null;
  fetchFn?: typeof fetch;
}

export class MonthlyReportsApiClient {
  private baseUrl: string;
  private authBaseUrl: string;
  private getAccessToken: () => string | null;
  private fetchFn: typeof fetch;

  constructor(options: MonthlyReportsApiOptions = {}) {
    this.baseUrl = options.baseUrl ?? '/api/v1/reports/monthly';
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

  async getFailedReports(): Promise<FailedMonthlyReportDto[]> {
    let res = await this.fetchFn(`${this.baseUrl}/failed`, {
      method: 'GET',
      headers: this.getHeaders(),
      credentials: 'include',
    });

    if (res.status === 401) {
      const refreshed = await refreshStoredSession(this.authBaseUrl, this.fetchFn);
      if (refreshed) {
        res = await this.fetchFn(`${this.baseUrl}/failed`, {
          method: 'GET',
          headers: this.getHeaders(),
          credentials: 'include',
        });
      }
    }

    if (!res.ok) {
      throw await toApiHttpError(res);
    }

    return (await res.json()) as FailedMonthlyReportDto[];
  }
}

export const monthlyReportsApi = new MonthlyReportsApiClient();
