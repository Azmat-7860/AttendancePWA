import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n/config';
import { AttendanceHistoryScreen } from './AttendanceHistoryScreen';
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

function renderHistoryScreen(initialEntries: string[] = ['/attendance/history?workerId=worker-1']) {
  return render(
    <AuthContext.Provider value={mockOwnerAuth}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={initialEntries}>
          <Routes>
            <Route path="/attendance/history" element={<AttendanceHistoryScreen />} />
            <Route path="/attendance/history/:workerId" element={<AttendanceHistoryScreen />} />
          </Routes>
        </MemoryRouter>
      </I18nextProvider>
    </AuthContext.Provider>
  );
}

describe('AttendanceHistoryScreen (T2-09 Attendance history)', () => {
  beforeEach(async () => {
    await db.sites.clear();
    await db.workers.clear();
    await db.attendance.clear();
    await db.outbox.clear();

    // Seed test site
    await db.sites.add({
      id: 'site-1',
      name: 'Downtown Metro Station',
      location: 'Sector 5',
      active: true,
      updatedAt: new Date().toISOString(),
      syncStatus: 'synced',
      serverVersion: 1,
      deletedAt: null,
    });

    // Seed workers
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
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
    ]);

    // Current month prefix (YYYY-MM)
    const now = new Date();
    const y = now.getFullYear();
    const m = (now.getMonth() + 1).toString().padStart(2, '0');
    const monthKey = `${y}-${m}`;

    // Seed attendance for worker-1 in current month
    await db.attendance.bulkAdd([
      {
        id: 'att-1',
        workerId: 'worker-1',
        siteId: 'site-1',
        workDate: `${monthKey}-01`,
        status: 'PRESENT',
        otHours: 2,
        note: 'Concrete casting overtime',
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
      {
        id: 'att-2',
        workerId: 'worker-1',
        siteId: 'site-1',
        workDate: `${monthKey}-02`,
        status: 'HALF_DAY',
        otHours: 0,
        note: null,
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
      {
        id: 'att-3',
        workerId: 'worker-1',
        siteId: 'site-1',
        workDate: `${monthKey}-03`,
        status: 'ABSENT',
        otHours: 0,
        note: 'Informed sick leave',
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
      {
        id: 'att-4',
        workerId: 'worker-1',
        siteId: 'site-1',
        workDate: `${monthKey}-04`,
        status: 'LEAVE',
        otHours: 0,
        note: 'Approved festival leave',
        updatedAt: new Date().toISOString(),
        syncStatus: 'synced',
        serverVersion: 1,
        deletedAt: null,
      },
      {
        id: 'att-5',
        workerId: 'worker-1',
        siteId: 'site-1',
        workDate: `${monthKey}-05`,
        status: 'PRESENT',
        otHours: 1.5,
        note: null,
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
  });

  it('renders worker card with name, skill, rate, and assigned site', async () => {
    renderHistoryScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
      expect(screen.getByText('Mason')).toBeInTheDocument();
      expect(screen.getByText('₹600.00')).toBeInTheDocument();
      expect(screen.getByText('Downtown Metro Station')).toBeInTheDocument();
    });
  });

  it('calculates monthly summary counts correctly', async () => {
    renderHistoryScreen();

    // Expected summary based on seeded records:
    // PRESENT: 2 (day 01, 05)
    // HALF_DAY: 1 (day 02)
    // ABSENT: 1 (day 03)
    // LEAVE: 1 (day 04)
    // OT: 2 + 1.5 = 3.5h
    // Payable days: 2 + 0.5 = 2.5

    await waitFor(() => {
      expect(screen.getByText('2.5')).toBeInTheDocument(); // Payable days
    });

    // Check individual summary numbers
    expect(screen.getByText('3.5h')).toBeInTheDocument(); // OT Hours
    expect(screen.getAllByText('2').length).toBeGreaterThan(0); // Present days
    expect(screen.getAllByText('1').length).toBeGreaterThanOrEqual(3); // Half-day, Absent, Leave
  });

  it('renders color-coded calendar day cells and badges', async () => {
    renderHistoryScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
      // Day 1 has +2h OT
      expect(screen.getByText('+2h')).toBeInTheDocument();
    });

    // Day 5 has +1.5h OT
    expect(screen.getByText('+1.5h')).toBeInTheDocument();

    // Check weekday column headers
    expect(screen.getByText('Sun')).toBeInTheDocument();
    expect(screen.getByText('Mon')).toBeInTheDocument();
    expect(screen.getByText('Fri')).toBeInTheDocument();
  });

  it('opens day details modal on calendar day tap and shows site, status, OT, and note', async () => {
    renderHistoryScreen();

    await waitFor(
      () => {
        expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
        expect(screen.getByLabelText(/-01: PRESENT/i)).toBeInTheDocument();
      },
      { timeout: 4000 }
    );

    // Day 01 button
    const day1Button = screen.getByLabelText(/-01: PRESENT/i);
    fireEvent.click(day1Button);

    await waitFor(
      () => {
        // Day Details Modal should appear
        expect(screen.getByText('Concrete casting overtime')).toBeInTheDocument();
        expect(screen.getByText('2 hrs')).toBeInTheDocument();
        expect(screen.getAllByText('Downtown Metro Station').length).toBeGreaterThanOrEqual(2);
      },
      { timeout: 4000 }
    );

    // Close modal
    const closeBtn = screen.getAllByRole('button', { name: /close/i })[0];
    fireEvent.click(closeBtn);

    await waitFor(
      () => {
        expect(screen.queryByText('Concrete casting overtime')).not.toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  });

  it('switches workers using the worker picker dropdown', async () => {
    renderHistoryScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    const select = screen.getByLabelText(/select worker/i);
    fireEvent.change(select, { target: { value: 'worker-2' } });

    await waitFor(() => {
      expect(screen.getByText('Ramesh Rout')).toBeInTheDocument();
      expect(screen.getByText('Carpenter')).toBeInTheDocument();
      expect(screen.getByText('₹650.00')).toBeInTheDocument();
    });

    // Ramesh Rout has 0 attendance records, so summary should show 0
    expect(screen.getByText('0h')).toBeInTheDocument();
    expect(screen.getAllByText('0').length).toBeGreaterThanOrEqual(4);
  });

  it('preselects worker based on URL query parameter ?workerId=...', async () => {
    renderHistoryScreen(['/attendance/history?workerId=worker-2']);

    await waitFor(() => {
      expect(screen.getByText('Ramesh Rout')).toBeInTheDocument();
      expect(screen.getByText('Carpenter')).toBeInTheDocument();
    });
  });

  it('navigates to previous and next month and returns to current month', async () => {
    renderHistoryScreen();

    await waitFor(() => {
      expect(screen.getByText('Suresh Naik')).toBeInTheDocument();
    });

    // Current month is displayed
    const now = new Date();
    const currentMonthName = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(now);
    expect(screen.getByText(currentMonthName)).toBeInTheDocument();

    // Click Previous Month
    const prevBtn = screen.getByRole('button', { name: /previous month/i });
    fireEvent.click(prevBtn);

    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonthName = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(prevDate);
    await waitFor(() => {
      expect(screen.getByText(prevMonthName)).toBeInTheDocument();
    });

    // In previous month, summary is 0
    expect(screen.getByText('0h')).toBeInTheDocument();

    // Click "Current Month" button to return
    const currentMonthBtn = screen.getByRole('button', { name: /current month/i });
    fireEvent.click(currentMonthBtn);

    await waitFor(() => {
      expect(screen.getByText(currentMonthName)).toBeInTheDocument();
      expect(screen.getByText('3.5h')).toBeInTheDocument(); // Restores current month OT
    });
  });
});
