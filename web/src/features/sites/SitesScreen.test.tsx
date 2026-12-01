import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n/config';
import { SitesScreen } from './SitesScreen';
import { db } from '../../db/database';
import { AuthContext, type AuthContextType } from '../auth/authContextDef';

const mockOwnerAuth: AuthContextType = {
  user: {
    id: 'user-1',
    email: 'owner@example.com',
    name: 'Owner Alice',
    role: 'OWNER',
    organizationId: 'org-1',
  },
  accessToken: 'token-123',
  isAuthenticated: true,
  isLoading: false,
  loginWithGoogle: vi.fn(),
  devLogin: vi.fn(),
  logout: vi.fn(),
};

const mockSupervisorAuth: AuthContextType = {
  user: {
    id: 'user-2',
    email: 'supervisor@example.com',
    name: 'Supervisor Bob',
    role: 'SUPERVISOR',
    organizationId: 'org-1',
  },
  accessToken: 'token-456',
  isAuthenticated: true,
  isLoading: false,
  loginWithGoogle: vi.fn(),
  devLogin: vi.fn(),
  logout: vi.fn(),
};

function renderSitesScreen(authContext: AuthContextType = mockOwnerAuth) {
  return render(
    <AuthContext.Provider value={authContext}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <SitesScreen />
        </MemoryRouter>
      </I18nextProvider>
    </AuthContext.Provider>
  );
}

describe('SitesScreen (T2-08 Worker and site screens)', () => {
  beforeEach(async () => {
    await db.sites.clear();
    await db.workers.clear();
    await db.outbox.clear();

    // Seed test sites
    await db.sites.bulkAdd([
      {
        id: 'site-1',
        name: 'Downtown Metro Station',
        location: 'Sector 5, Outer Ring Road',
        active: true,
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
      {
        id: 'site-2',
        name: 'Harbor Bridge Extension',
        location: 'Pier 7, Coastal Highway',
        active: false,
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
        serverVersion: 1,
        deletedAt: null,
      },
    ]);

    // Seed test workers assigned to site-1
    await db.workers.bulkAdd([
      {
        id: 'worker-1',
        name: 'Suresh Naik',
        phone: '+91 98765 43210',
        skill: 'Mason',
        payType: 'DAILY',
        rate: '600',
        active: true,
        siteId: 'site-1',
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
      {
        id: 'worker-2',
        name: 'Ramesh Rout',
        phone: '+91 98765 43211',
        skill: 'Carpenter',
        payType: 'DAILY',
        rate: '650',
        active: true,
        siteId: 'site-1',
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
    ]);
  });

  afterEach(async () => {
    await db.sites.clear();
    await db.workers.clear();
    await db.outbox.clear();
  });

  it('renders sites list with name, location, and live crew count', async () => {
    renderSitesScreen();

    await waitFor(() => {
      expect(screen.getByText('Downtown Metro Station')).toBeInTheDocument();
      expect(screen.getByText('Harbor Bridge Extension')).toBeInTheDocument();
    });

    expect(screen.getByText('Sector 5, Outer Ring Road')).toBeInTheDocument();
    // 2 active workers assigned to site-1
    expect(screen.getByText('Crew: 2 Workers')).toBeInTheDocument();
    // site-2 has 0 workers
    expect(screen.getByText('Crew: 0 Workers')).toBeInTheDocument();
  });

  it('filters sites by search query', async () => {
    renderSitesScreen();

    await waitFor(() => {
      expect(screen.getByText('Downtown Metro Station')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(/search sites/i);
    fireEvent.change(searchInput, { target: { value: 'Harbor' } });

    await waitFor(() => {
      expect(screen.getByText('Harbor Bridge Extension')).toBeInTheDocument();
      expect(screen.queryByText('Downtown Metro Station')).not.toBeInTheDocument();
    });
  });

  it('filters sites by active/inactive tabs', async () => {
    renderSitesScreen();

    await waitFor(() => {
      expect(screen.getByText('Downtown Metro Station')).toBeInTheDocument();
      expect(screen.getByText('Harbor Bridge Extension')).toBeInTheDocument();
    });

    // Tap "Active" filter
    const activeTab = screen.getByRole('button', { name: /^active$/i });
    fireEvent.click(activeTab);

    await waitFor(() => {
      expect(screen.getByText('Downtown Metro Station')).toBeInTheDocument();
      expect(screen.queryByText('Harbor Bridge Extension')).not.toBeInTheDocument();
    });

    // Tap "Inactive" filter
    const inactiveTab = screen.getByRole('button', { name: /^inactive$/i });
    fireEvent.click(inactiveTab);

    await waitFor(() => {
      expect(screen.queryByText('Downtown Metro Station')).not.toBeInTheDocument();
      expect(screen.getByText('Harbor Bridge Extension')).toBeInTheDocument();
    });
  });

  it('allows Owner to create a new site offline and records outbox mutation', async () => {
    renderSitesScreen();

    const newSiteButton = screen.getByRole('button', { name: /new site/i });
    fireEvent.click(newSiteButton);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /create job site/i })).toBeInTheDocument();
    });

    const nameInput = screen.getByPlaceholderText(/downtown metro station/i);
    const addressInput = screen.getByPlaceholderText(/sector 5/i);

    fireEvent.change(nameInput, { target: { value: 'Highway Bypass Project' } });
    fireEvent.change(addressInput, { target: { value: 'KM 14, National Highway 16' } });

    const saveButton = screen.getByRole('button', { name: /save site/i });
    fireEvent.click(saveButton);

    await waitFor(async () => {
      const site = await db.sites.where('name').equals('Highway Bypass Project').first();
      expect(site).toBeDefined();
      expect(site?.location).toBe('KM 14, National Highway 16');
      expect(site?.syncStatus).toBe('pending');
    });

    // Outbox record verified
    const outbox = await db.outbox.where('entity').equals('site').toArray();
    expect(outbox.length).toBeGreaterThan(0);
    const addedOutbox = outbox.find((o) => (o.payload as { name: string }).name === 'Highway Bypass Project');
    expect(addedOutbox).toBeDefined();
    expect(addedOutbox?.op).toBe('upsert');
  });

  it('allows Owner to edit an existing site', async () => {
    renderSitesScreen();

    await waitFor(() => {
      expect(screen.getByText('Downtown Metro Station')).toBeInTheDocument();
    });

    const editButtons = screen.getAllByRole('button', { name: /edit/i });
    fireEvent.click(editButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /edit job site/i })).toBeInTheDocument();
    });

    const nameInput = screen.getByDisplayValue('Downtown Metro Station');
    fireEvent.change(nameInput, { target: { value: 'Central Metro Hub' } });

    const saveButton = screen.getByRole('button', { name: /save site/i });
    fireEvent.click(saveButton);

    await waitFor(async () => {
      const updated = await db.sites.get('site-1');
      expect(updated?.name).toBe('Central Metro Hub');
      expect(updated?.syncStatus).toBe('pending');
    });
  });

  it('allows Owner to toggle site active/inactive status', async () => {
    renderSitesScreen();

    await waitFor(() => {
      expect(screen.getByText('Downtown Metro Station')).toBeInTheDocument();
    });

    // Deactivate site-1
    const deactivateBtn = screen.getByRole('button', { name: /deactivate/i });
    fireEvent.click(deactivateBtn);

    await waitFor(async () => {
      const updated = await db.sites.get('site-1');
      expect(updated?.active).toBe(false);
      expect(updated?.syncStatus).toBe('pending');
    });

    // Outbox mutation created
    const outboxEntries = await db.outbox.where('entityId').equals('site-1').toArray();
    expect(outboxEntries.length).toBeGreaterThan(0);
    expect((outboxEntries[outboxEntries.length - 1].payload as { active: boolean }).active).toBe(false);
  });

  it('shows supervisor view-only notice and hides modify actions for non-owners', async () => {
    renderSitesScreen(mockSupervisorAuth);

    await waitFor(() => {
      expect(screen.getByText('Downtown Metro Station')).toBeInTheDocument();
    });

    // Supervisor notice is visible
    expect(screen.getByText(/supervisors have view-only access to sites/i)).toBeInTheDocument();

    // New Site, Edit, and Deactivate buttons must not be rendered
    expect(screen.queryByRole('button', { name: /new site/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /deactivate/i })).not.toBeInTheDocument();
  });
});
