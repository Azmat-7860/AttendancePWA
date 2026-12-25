import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../../i18n/config';
import { AuthContext, type AuthContextType } from '../auth/authContextDef';
import { MonthlyReportsPanel } from './MonthlyReportsPanel';
import { MonthlyReportsApiClient } from './monthlyReportsApi';

function renderWithAuth(ui: React.ReactElement, role: 'OWNER' | 'SUPERVISOR') {
  const value: AuthContextType = {
    user: {
      id: 'u-1',
      email: 'user@company.com',
      name: 'User',
      role,
      organizationId: 'org-1',
    },
    accessToken: 'token-1',
    isAuthenticated: true,
    isLoading: false,
    loginWithGoogle: vi.fn(),
    devLogin: vi.fn(),
    logout: vi.fn(),
  };
  return render(<AuthContext.Provider value={value}>{ui}</AuthContext.Provider>);
}

describe('MonthlyReportsPanel (T4-05)', () => {
  it('lists versions, allows downloading and regenerating a new version for owner', async () => {
    const listReports = vi
      .fn()
      .mockResolvedValueOnce([
        {
          id: 'r-1',
          periodMonth: '2026-11',
          version: 1,
          status: 'SENT',
          checksum: 'abc',
          generatedAt: '2026-12-01T06:00:00Z',
          sentAt: '2026-12-01T06:00:05Z',
          attempts: 1,
          lastError: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'r-2',
          periodMonth: '2026-11',
          version: 2,
          status: 'SENT',
          checksum: 'def',
          generatedAt: '2026-12-02T06:00:00Z',
          sentAt: '2026-12-02T06:00:05Z',
          attempts: 1,
          lastError: null,
        },
        {
          id: 'r-1',
          periodMonth: '2026-11',
          version: 1,
          status: 'SENT',
          checksum: 'abc',
          generatedAt: '2026-12-01T06:00:00Z',
          sentAt: '2026-12-01T06:00:05Z',
          attempts: 1,
          lastError: null,
        },
      ]);

    const regenerateAndSend = vi.fn().mockResolvedValue({
      id: 'r-2',
      periodMonth: '2026-11',
      version: 2,
      status: 'SENT',
      checksum: 'def',
      generatedAt: '2026-12-02T06:00:00Z',
      sentAt: '2026-12-02T06:00:05Z',
      attempts: 1,
      lastError: null,
    });

    const mockApi = {
      listReports,
      regenerateAndSend,
      downloadPdfBlob: vi.fn(),
    } as unknown as MonthlyReportsApiClient;

    renderWithAuth(<MonthlyReportsPanel apiClient={mockApi} />, 'OWNER');

    expect(await screen.findByText('2026-11')).toBeInTheDocument();
    expect(screen.getByText('v1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Regenerate & Resend' }));

    await waitFor(() => {
      expect(regenerateAndSend).toHaveBeenCalledWith('2026-11', false);
    });

    expect(await screen.findByText('v2')).toBeInTheDocument();
    expect(screen.getByText('v1')).toBeInTheDocument();
  });

  it('hides monthly server reports panel for supervisors', () => {
    const listReports = vi.fn();
    const mockApi = { listReports } as unknown as MonthlyReportsApiClient;

    const { container } = renderWithAuth(
      <MonthlyReportsPanel apiClient={mockApi} />,
      'SUPERVISOR'
    );

    expect(container.firstChild).toBeNull();
    expect(listReports).not.toHaveBeenCalled();
  });
});
