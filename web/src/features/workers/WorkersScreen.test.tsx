import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n/config';
import { WorkersScreen } from './WorkersScreen';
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

function renderWorkersScreen(authContext: AuthContextType = mockOwnerAuth) {
  return render(
    <AuthContext.Provider value={authContext}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <WorkersScreen />
        </MemoryRouter>
      </I18nextProvider>
    </AuthContext.Provider>
  );
}

describe('WorkersScreen (T2-08 Worker and site screens)', () => {
  beforeEach(async () => {
    await db.sites.clear();
    await db.workers.clear();
    await db.outbox.clear();

    // Seed test sites
    await db.sites.bulkAdd([
      {
        id: 'site-1',
        name: 'Downtown Metro Station',
        location: 'Sector 5',
        active: true,
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
      {
        id: 'site-2',
        name: 'Harbor Bridge Extension',
        location: 'Pier 7',
        active: true,
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
    ]);

    // Seed test workers
    await db.workers.bulkAdd([
      {
        id: 'worker-1',
        name: 'Suresh Naik',
        phone: '+91 98765 43210',
        skill: 'Mason',
        payType: 'DAILY',
        rate: '600.00',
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
        rate: '650.00',
        active: true,
        siteId: null,
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
        serverVersion: 1,
        deletedAt: null,
      },
      {
        id: 'worker-3',
        name: 'Dinesh Sethi',
        phone: '+91 98765 43212',
        skill: 'Electrician',
        payType: 'DAILY',
        rate: '700.00',
        active: false,
        siteId: 'site-2',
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

  it('renders worker cards with name, rate, skill, assigned site, and sync status', async () => {
    renderWorkersScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
      expect(screen.getByText('Ramesh Rout')).toBeInTheDocument();
      expect(screen.getByText('Dinesh Sethi')).toBeInTheDocument();
      expect(screen.getAllByText('Downtown Metro Station').length).toBeGreaterThan(0);
    });

    expect(screen.getByText('Mason')).toBeInTheDocument();
    expect(screen.getByText('₹600.00')).toBeInTheDocument();
    expect(screen.getByText('No site assigned')).toBeInTheDocument();
  });

  it('searches workers by name and skill', async () => {
    renderWorkersScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(/search by name or skill/i);

    // Search by name
    fireEvent.change(searchInput, { target: { value: 'Ramesh' } });
    await waitFor(() => {
      expect(screen.getByText('Ramesh Rout')).toBeInTheDocument();
      expect(screen.queryByText('Suresh Naik')).not.toBeInTheDocument();
    });

    // Search by skill
    fireEvent.change(searchInput, { target: { value: 'Electrician' } });
    await waitFor(() => {
      expect(screen.getByText('Dinesh Sethi')).toBeInTheDocument();
      expect(screen.queryByText('Ramesh Rout')).not.toBeInTheDocument();
    });
  });

  it('filters workers by active/inactive status tabs', async () => {
    renderWorkersScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
      expect(screen.getByText('Dinesh Sethi')).toBeInTheDocument();
    });

    // Click Active filter
    const activeTab = screen.getByRole('button', { name: /^active$/i });
    fireEvent.click(activeTab);

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
      expect(screen.queryByText('Dinesh Sethi')).not.toBeInTheDocument();
    });

    // Click Inactive filter
    const inactiveTab = screen.getByRole('button', { name: /^inactive$/i });
    fireEvent.click(inactiveTab);

    await waitFor(() => {
      expect(screen.queryByText('Suresh Naik')).not.toBeInTheDocument();
      expect(screen.getByText('Dinesh Sethi')).toBeInTheDocument();
    });
  });

  it('filters workers by site dropdown', async () => {
    renderWorkersScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
      expect(screen.getByText('Ramesh Rout')).toBeInTheDocument();
    });

    const siteFilterSelect = screen.getByLabelText(/^site$/i);
    fireEvent.change(siteFilterSelect, { target: { value: 'site-1' } });

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
      expect(screen.queryByText('Ramesh Rout')).not.toBeInTheDocument();
    });
  });

  it('allows Owner to add a new worker offline with outbox mutation', async () => {
    renderWorkersScreen();

    const addWorkerButton = screen.getByRole('button', { name: /add worker/i });
    fireEvent.click(addWorkerButton);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /add new worker/i })).toBeInTheDocument();
    });

    const nameInput = screen.getByPlaceholderText(/ramesh kumar/i);
    const phoneInput = screen.getByPlaceholderText(/\+91 98765 43210/i);
    const skillInput = screen.getByPlaceholderText(/mason, carpenter/i);
    const rateInput = screen.getByPlaceholderText(/600\.00/i);

    fireEvent.change(nameInput, { target: { value: 'Pooja Behera' } });
    fireEvent.change(phoneInput, { target: { value: '+91 99999 88888' } });
    fireEvent.change(skillInput, { target: { value: 'Helper' } });
    fireEvent.change(rateInput, { target: { value: '550' } });

    const saveButton = screen.getByRole('button', { name: /save worker/i });
    fireEvent.click(saveButton);

    await waitFor(async () => {
      const created = await db.workers.where('name').equals('Pooja Behera').first();
      expect(created).toBeDefined();
      expect(created?.phone).toBe('+91 99999 88888');
      expect(created?.skill).toBe('Helper');
      expect(created?.rate).toBe('550.00');
      expect(created?.syncStatus).toBe('pending');
    });

    const outbox = await db.outbox.where('entity').equals('worker').toArray();
    const matchingOutbox = outbox.find((o) => (o.payload as { name: string }).name === 'Pooja Behera');
    expect(matchingOutbox).toBeDefined();
    expect(matchingOutbox?.op).toBe('upsert');
  });

  it('allows Owner to edit a worker offline', async () => {
    renderWorkersScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    const sureshCard = screen.getByText('Suresh Naik').closest('div[class*="rounded-xl"]') as HTMLElement;
    const editButton = within(sureshCard).getByRole('button', { name: /edit/i });
    fireEvent.click(editButton);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /edit worker/i })).toBeInTheDocument();
    });

    const rateInput = screen.getByDisplayValue('600.00');
    fireEvent.change(rateInput, { target: { value: '680.00' } });

    const saveButton = screen.getByRole('button', { name: /save worker/i });
    fireEvent.click(saveButton);

    await waitFor(async () => {
      const updated = await db.workers.get('worker-1');
      expect(updated?.rate).toBe('680.00');
      expect(updated?.syncStatus).toBe('pending');
    });
  });

  it('allows Owner to toggle worker active/inactive status', async () => {
    renderWorkersScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    const sureshCard = screen.getByText('Suresh Naik').closest('div[class*="rounded-xl"]') as HTMLElement;
    const deactivateBtn = within(sureshCard).getByRole('button', { name: /deactivate/i });
    fireEvent.click(deactivateBtn);

    await waitFor(async () => {
      const updated = await db.workers.get('worker-1');
      expect(updated?.active).toBe(false);
      expect(updated?.syncStatus).toBe('pending');
    });
  });

  it('allows Owner to assign a worker to a site via Quick Assign', async () => {
    renderWorkersScreen();

    await waitFor(() => {
      expect(screen.getByText('Ramesh Rout')).toBeInTheDocument();
    });

    // Ramesh Rout has no site currently
    const rameshCard = screen.getByText('Ramesh Rout').closest('div[class*="rounded-xl"]') as HTMLElement;
    const assignBtn = within(rameshCard).getByRole('button', { name: /assign site/i });
    fireEvent.click(assignBtn);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /assign worker to site/i })).toBeInTheDocument();
    });

    // Select site-2 (Harbor Bridge Extension)
    const select = screen.getByLabelText(/select site/i);
    fireEvent.change(select, { target: { value: 'site-2' } });

    const saveButton = screen.getByRole('button', { name: /save worker/i });
    fireEvent.click(saveButton);

    await waitFor(async () => {
      const updated = await db.workers.get('worker-2');
      expect(updated?.siteId).toBe('site-2');
      expect(updated?.syncStatus).toBe('pending');
    });

    // Check worker_site mutation in outbox
    const workerSiteMutations = await db.outbox.where('entity').equals('worker_site').toArray();
    expect(workerSiteMutations.length).toBeGreaterThan(0);
    const assignment = workerSiteMutations.find(
      (m) => (m.payload as { workerId: string }).workerId === 'worker-2'
    );
    expect(assignment).toBeDefined();
    expect((assignment?.payload as { siteId: string }).siteId).toBe('site-2');
  });

  it('shows supervisor view-only notice and hides modify actions for non-owners', async () => {
    renderWorkersScreen(mockSupervisorAuth);

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    expect(screen.getByText(/supervisors can view worker details/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add worker/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /assign site/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /deactivate/i })).not.toBeInTheDocument();
  });
});
