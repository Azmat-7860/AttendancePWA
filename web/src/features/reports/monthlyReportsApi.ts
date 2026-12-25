import { getStoredAccessToken } from '../../sync/syncApi';
import {
  ApiHttpError,
  refreshStoredSession,
  toApiHttpError,
} from '../../lib/apiClientHelper';

export type MonthlyReportStatus = 'PENDING' | 'SENT' | 'FAILED';

export interface MonthlyReportSummaryDto {
  id: string;
  periodMonth: string;
  version: number;
  status: MonthlyReportStatus;
  checksum: string | null;
  generatedAt: string | null;
  sentAt: string | null;
  attempts: number;
  lastError: string | null;
}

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

  private getHeaders(contentType?: string): Record<string, string> {
    const token = this.getAccessToken();
    const headers: Record<string, string> = {};
    if (contentType) {
      headers['Content-Type'] = contentType;
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  private async fetchWithRetry(path: string, init: RequestInit): Promise<Response> {
    let res = await this.fetchFn(`${this.baseUrl}${path}`, {
      ...init,
      credentials: 'include',
    });

    if (res.status === 401) {
      const refreshed = await refreshStoredSession(this.authBaseUrl, this.fetchFn);
      if (refreshed) {
        res = await this.fetchFn(`${this.baseUrl}${path}`, {
          ...init,
          headers: this.getHeaders(
            (init.headers as Record<string, string> | undefined)?.['Content-Type']
          ),
          credentials: 'include',
        });
      }
    }

    if (!res.ok) {
      throw await toApiHttpError(res);
    }

    return res;
  }

  async listReports(): Promise<MonthlyReportSummaryDto[]> {
    const res = await this.fetchWithRetry('', {
      method: 'GET',
      headers: this.getHeaders('application/json'),
    });
    return (await res.json()) as MonthlyReportSummaryDto[];
  }

  async downloadPdfBlob(periodMonth: string, version?: number): Promise<Blob> {
    const query = version != null ? `?version=${version}` : '';
    const res = await this.fetchWithRetry(`/${encodeURIComponent(periodMonth)}/pdf${query}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return res.blob();
  }

  async regenerateAndSend(
    periodMonth: string,
    includeWageSummary = false
  ): Promise<MonthlyReportSummaryDto> {
    const res = await this.fetchWithRetry(
      `/${encodeURIComponent(periodMonth)}/send?includeWageSummary=${includeWageSummary}`,
      {
        method: 'POST',
        headers: this.getHeaders('application/json'),
      }
    );
    return (await res.json()) as MonthlyReportSummaryDto;
  }

  async getFailedReports(): Promise<FailedMonthlyReportDto[]> {
    const res = await this.fetchWithRetry('/failed', {
      method: 'GET',
      headers: this.getHeaders('application/json'),
    });
    return (await res.json()) as FailedMonthlyReportDto[];
  }
}

export { ApiHttpError };
export const monthlyReportsApi = new MonthlyReportsApiClient();
