import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n/config';
import { AttendanceScreen } from './AttendanceScreen';
import { db } from '../../db/database';

function renderScreen() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <AttendanceScreen />
      </MemoryRouter>
    </I18nextProvider>
  );
}

describe('AttendanceScreen', () => {
  beforeEach(async () => {
    // Clear all tables before each test and seed fresh data
    await db.sites.clear();
    await db.workers.clear();
    await db.attendance.clear();
    await db.outbox.clear();
    await db.advances.clear();
    await db.payments.clear();
    await db.syncMeta.clear();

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
    ]);

    // Seed test workers
    await db.workers.bulkAdd([
      {
        id: 'worker-1',
        name: 'Suresh Naik',
        phone: '+91 98765 43210',
        skill: 'Mason',
        payType: 'DAILY',
        rate: '600',
        active: true,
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
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
      {
        id: 'worker-3',
        name: 'Pooja Behera',
        phone: '+91 98765 43212',
        skill: 'Helper',
        payType: 'DAILY',
        rate: '500',
        active: true,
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
    await db.attendance.clear();
    await db.outbox.clear();
    await db.advances.clear();
    await db.payments.clear();
    await db.syncMeta.clear();
  });

  it('renders the date and site selector', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Today')).toBeInTheDocument();
    });

    await waitFor(() => {
      const select = screen.getByLabelText('Select site') as HTMLSelectElement;
      expect(select).toBeInTheDocument();
      expect(select.value).toBe('site-1');
    });
  });

  it('renders worker names from IndexedDB', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
      expect(screen.getByText('Ramesh Rout')).toBeInTheDocument();
      expect(screen.getByText('Pooja Behera')).toBeInTheDocument();
    });
  });

  it('shows all four attendance status buttons per worker', async () => {
    renderScreen();

    await waitFor(() => {
      // Each worker has P, A, ½, L buttons
      const pButtons = screen.getAllByRole('button', { name: 'P' });
      const aButtons = screen.getAllByRole('button', { name: 'A' });
      const halfButtons = screen.getAllByRole('button', { name: '½' });
      const lButtons = screen.getAllByRole('button', { name: 'L' });
      expect(pButtons).toHaveLength(3);
      expect(aButtons).toHaveLength(3);
      expect(halfButtons).toHaveLength(3);
      expect(lButtons).toHaveLength(3);
    });
  });

  it('marks a worker present on status button tap', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    // Workers are sorted alphabetically: Pooja, Ramesh, Suresh
    // Click the first "P" button (Pooja Behera's Present)
    const pButtons = screen.getAllByLabelText('P');
    fireEvent.click(pButtons[0]);

    // Check that attendance was written to IndexedDB
    await waitFor(async () => {
      const records = await db.attendance.toArray();
      expect(records.length).toBeGreaterThanOrEqual(1);
      const poojaRecord = records.find((r) => r.workerId === 'worker-3');
      expect(poojaRecord).toBeDefined();
      expect(poojaRecord?.status).toBe('PRESENT');
      expect(poojaRecord?.syncStatus).toBe('pending');
    });

    // Check outbox was populated
    await waitFor(async () => {
      const outbox = await db.outbox.toArray();
      expect(outbox.length).toBeGreaterThanOrEqual(1);
      expect(outbox[0].entity).toBe('attendance');
    });
  });

  it('marks all present and writes to IndexedDB', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    // Click "Mark All Present"
    const markAllBtn = screen.getByLabelText('Mark All Present');
    fireEvent.click(markAllBtn);

    // All 3 workers should have attendance records
    await waitFor(async () => {
      const records = await db.attendance.toArray();
      expect(records).toHaveLength(3);
      expect(records.every((r) => r.status === 'PRESENT')).toBe(true);
    });
  });

  it('shows the Mark All Present button with correct roster count', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Active Roster: 3 Workers')).toBeInTheDocument();
    });
  });

  it('shows pending sync badge and dashed border for unsynced records', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    // Mark one worker present
    const pButtons = screen.getAllByLabelText('P');
    fireEvent.click(pButtons[0]);

    // After marking, the row should have a sync badge with icon + text label
    await waitFor(() => {
      const pendingBadge = screen.getByTitle('Not synced');
      expect(pendingBadge).toBeInTheDocument();
      expect(screen.getByText('Not synced')).toBeInTheDocument();
    });
  });

  it('filters workers by search query and status filter', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    // Mark Pooja Behera present (sorted first alphabetically)
    const pButtons = screen.getAllByLabelText('P');
    fireEvent.click(pButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('Present: 1')).toBeInTheDocument();
    });

    // Filter to Unmarked: Pooja should disappear, Suresh & Ramesh remain
    fireEvent.click(screen.getByRole('button', { name: 'Unmarked' }));
    expect(screen.queryByText('Pooja Behera')).not.toBeInTheDocument();
    expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    expect(screen.getByText('Ramesh Rout')).toBeInTheDocument();

    // Reset filter and search by trade
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    const searchInput = screen.getByPlaceholderText('Search worker or trade...');
    fireEvent.change(searchInput, { target: { value: 'Mason' } });
    expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    expect(screen.queryByText('Ramesh Rout')).not.toBeInTheDocument();
  });

  it('opens overtime/note modal and applies quick OT preset', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    // Click the OT button for the first worker
    const otButtons = screen.getAllByLabelText('Overtime & Note');
    fireEvent.click(otButtons[0]);

    // Modal should appear
    await waitFor(() => {
      expect(screen.getByLabelText('Overtime Hours')).toBeInTheDocument();
      expect(screen.getByLabelText('Note')).toBeInTheDocument();
    });

    // Tap +2h preset and save
    fireEvent.click(screen.getByRole('button', { name: '+2h' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByText('+2h OT')).toBeInTheDocument();
    });
  });

  it('shows no workers message when site has no workers', async () => {
    // Clear workers
    await db.workers.clear();

    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('No Workers Assigned')).toBeInTheDocument();
    });
  });

  it('navigates to previous and next day and jumps back to today', async () => {
    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Today')).toBeInTheDocument();
    });

    // Click next day
    const nextBtn = screen.getByLabelText('Next day');
    fireEvent.click(nextBtn);

    // "Today" badge should disappear and "Go to Today" button should appear
    await waitFor(() => {
      expect(screen.queryByText('Today')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Go to Today' })).toBeInTheDocument();
    });

    // Click "Go to Today" to jump back
    fireEvent.click(screen.getByRole('button', { name: 'Go to Today' }));

    // Now we're back to today
    await waitFor(() => {
      expect(screen.getByText('Today')).toBeInTheDocument();
    });
  });
});
