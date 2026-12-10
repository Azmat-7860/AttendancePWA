import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n/config';
import { FailedReportBanner } from './FailedReportBanner';
import { MonthlyReportsApiClient } from '../../features/reports/monthlyReportsApi';
import * as useAuthModule from '../../features/auth/useAuth';

describe('FailedReportBanner (T4-03)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows alert banner for owner when a monthly report failed', async () => {
    vi.spyOn(useAuthModule, 'useAuth').mockReturnValue({
      user: {
        id: 'u-1',
        email: 'owner@company.com',
        name: 'Owner',
        role: 'OWNER',
        organizationId: 'org-1',
      },
      accessToken: 'token-1',
      isAuthenticated: true,
      isLoading: false,
      loginWithGoogle: vi.fn(),
      devLogin: vi.fn(),
      logout: vi.fn(),
    });

    const mockApi = {
      getFailedReports: vi.fn().mockResolvedValue([
        {
          id: 'rep-1',
          periodMonth: '2026-11',
          version: 1,
          attempts: 4,
          lastError: 'HTTP 502',
          updatedAt: '2026-12-01T06:05:00Z',
        },
      ]),
    } as unknown as MonthlyReportsApiClient;

    render(
      <MemoryRouter>
        <FailedReportBanner apiClient={mockApi} />
      </MemoryRouter>
    );

    expect(
      await screen.findByText('Monthly report email failed for 2026-11 (v1). Please check recipients.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Check Recipients' })).toHaveAttribute('href', '/settings');
  });

  it('does not fetch or render for supervisors', () => {
    vi.spyOn(useAuthModule, 'useAuth').mockReturnValue({
      user: {
        id: 'u-2',
        email: 'sup@company.com',
        name: 'Supervisor',
        role: 'SUPERVISOR',
        organizationId: 'org-1',
      },
      accessToken: 'token-2',
      isAuthenticated: true,
      isLoading: false,
      loginWithGoogle: vi.fn(),
      devLogin: vi.fn(),
      logout: vi.fn(),
    });

    const getFailedReports = vi.fn();
    const mockApi = { getFailedReports } as unknown as MonthlyReportsApiClient;

    const { container } = render(
      <MemoryRouter>
        <FailedReportBanner apiClient={mockApi} />
      </MemoryRouter>
    );

    expect(container.firstChild).toBeNull();
    expect(getFailedReports).not.toHaveBeenCalled();
  });
});
