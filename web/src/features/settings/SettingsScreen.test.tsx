import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n/config';
import { SettingsScreen } from './SettingsScreen';
import { ReportRecipientsApiClient } from './reportRecipientsApi';
import * as useAuthModule from '../auth/useAuth';

describe('SettingsScreen (T4-02)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('allows owner to view, add, toggle, and save report recipients', async () => {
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

    const getRecipients = vi.fn().mockResolvedValue([
      {
        id: 'r-1',
        email: 'accountant@company.com',
        name: 'Accountant',
        active: true,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
    ]);
    const updateRecipients = vi.fn().mockImplementation(async (items) =>
      items.map((item: { email: string; name: string | null; active: boolean }, idx: number) => ({
        id: `r-${idx + 1}`,
        email: item.email,
        name: item.name,
        active: item.active,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      }))
    );

    const mockApi = {
      getRecipients,
      updateRecipients,
    } as unknown as ReportRecipientsApiClient;

    render(<SettingsScreen apiClient={mockApi} />);

    expect(await screen.findByText('accountant@company.com')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Recipient Email'), {
      target: { value: 'ca@firm.in' },
    });
    fireEvent.change(screen.getByLabelText('Recipient Name'), {
      target: { value: 'External CA' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(screen.getByText('ca@firm.in')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save Recipients' }));

    await waitFor(() => {
      expect(updateRecipients).toHaveBeenCalledWith([
        { email: 'accountant@company.com', name: 'Accountant', active: true },
        { email: 'ca@firm.in', name: 'External CA', active: true },
      ]);
    });

    expect(await screen.findByText('Report recipients saved.')).toBeInTheDocument();
  });

  it('blocks supervisors from managing report recipients', () => {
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

    const getRecipients = vi.fn();
    const mockApi = { getRecipients } as unknown as ReportRecipientsApiClient;

    render(<SettingsScreen apiClient={mockApi} />);

    expect(screen.getByText('Owner Access Only')).toBeInTheDocument();
    expect(getRecipients).not.toHaveBeenCalled();
  });

  it('shows friendly message instead of raw JSON on 401 unauthorized', async () => {
    vi.spyOn(useAuthModule, 'useAuth').mockReturnValue({
      user: {
        id: 'u-1',
        email: 'owner@company.com',
        name: 'Owner',
        role: 'OWNER',
        organizationId: 'org-1',
      },
      accessToken: 'expired-or-dev-token',
      isAuthenticated: true,
      isLoading: false,
      loginWithGoogle: vi.fn(),
      devLogin: vi.fn(),
      logout: vi.fn(),
    });

    const client = new ReportRecipientsApiClient({
      getAccessToken: () => 'expired-or-dev-token',
      fetchFn: vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            type: 'about:blank',
            title: 'Unauthorized',
            status: 401,
            detail: 'Full authentication is required to access this resource',
          }),
          { status: 401, headers: { 'Content-Type': 'application/problem+json' } }
        )
      ),
    });

    render(<SettingsScreen apiClient={client} />);

    expect(
      await screen.findByText('Sign in online to load and save report recipients.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/about:blank/)).not.toBeInTheDocument();
  });
});
