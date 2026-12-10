import { getStoredAccessToken } from '../../sync/syncApi';
import { refreshStoredSession, toApiHttpError } from '../../lib/apiClientHelper';

export type PayrollPeriodStatus = 'OPEN' | 'LOCKED';

export interface PayrollPeriodDto {
  id: string;
  startDate: string;
  endDate: string;
  status: PayrollPeriodStatus;
  lockedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollPeriodApiOptions {
  baseUrl?: string;
  authBaseUrl?: string;
  getAccessToken?: () => string | null;
  fetchFn?: typeof fetch;
}

export class PayrollPeriodApiClient {
  private baseUrl: string;
  private authBaseUrl: string;
  private getAccessToken: () => string | null;
  private fetchFn: typeof fetch;

  constructor(options: PayrollPeriodApiOptions = {}) {
    this.baseUrl = options.baseUrl ?? '/api/v1/payroll/periods';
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

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    let res = await this.fetchFn(`${this.baseUrl}${path}`, {
      ...init,
      headers: this.getHeaders(),
      credentials: 'include',
    });

    if (res.status === 401) {
      const refreshed = await refreshStoredSession(this.authBaseUrl, this.fetchFn);
      if (refreshed) {
        res = await this.fetchFn(`${this.baseUrl}${path}`, {
          ...init,
          headers: this.getHeaders(),
          credentials: 'include',
        });
      }
    }

    if (!res.ok) {
      throw await toApiHttpError(res);
    }
    return res.json() as Promise<T>;
  }

  async listPeriods(): Promise<PayrollPeriodDto[]> {
    return this.request<PayrollPeriodDto[]>('', { method: 'GET' });
  }

  async createPeriod(startDate: string, endDate: string): Promise<PayrollPeriodDto> {
    return this.request<PayrollPeriodDto>('', {
      method: 'POST',
      body: JSON.stringify({ startDate, endDate }),
    });
  }

  async lockPeriod(id: string): Promise<PayrollPeriodDto> {
    return this.request<PayrollPeriodDto>(`/${id}/lock`, { method: 'POST' });
  }

  async unlockPeriod(id: string): Promise<PayrollPeriodDto> {
    return this.request<PayrollPeriodDto>(`/${id}/unlock`, { method: 'POST' });
  }
}

export const payrollPeriodApiClient = new PayrollPeriodApiClient();
