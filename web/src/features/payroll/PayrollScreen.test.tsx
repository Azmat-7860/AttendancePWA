import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n/config';
import { db } from '../../db/database';
import {
  addAdvanceOffline,
  markAttendanceOffline,
  saveSiteOffline,
  saveWorkerOffline,
} from '../../db/repositories';
import { payrollPeriodApiClient } from './payrollPeriodApi';
import { PayrollScreen } from './PayrollScreen';

let mockRole: 'OWNER' | 'SUPERVISOR' = 'OWNER';

vi.mock('../auth/useAuth', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      email: 'owner@example.com',
      name: 'Owner User',
      role: mockRole,
      organizationId: 'org-1',
    },
    isAuthenticated: true,
    isLoading: false,
    logout: vi.fn(),
  }),
}));

describe('PayrollScreen (T3-04)', () => {
  beforeEach(async () => {
    mockRole = 'OWNER';
    vi.restoreAllMocks();
    vi.spyOn(payrollPeriodApiClient, 'listPeriods').mockResolvedValue([]);
    await db.sites.clear();
    await db.workers.clear();
    await db.attendance.clear();
    await db.advances.clear();
    await db.payments.clear();
    await db.outbox.clear();
  });

  it('displays per-worker days, overtime, gross, advances recovered, net, and totals for a selected period', async () => {
    const site = await saveSiteOffline({ name: 'Metro Site', location: 'Cuttack' }, db);
    const ramesh = await saveWorkerOffline(
      {
        name: 'Ramesh',
        phone: '9999999999',
        skill: 'Mason',
        payType: 'DAILY',
        rate: '600.00',
        siteId: site.id,
      },
      db
    );
    const sita = await saveWorkerOffline(
      {
        name: 'Sita',
        phone: '8888888888',
        skill: 'Helper',
        payType: 'DAILY',
        rate: '500.00',
        siteId: site.id,
      },
      db
    );

    const today = new Date().toISOString().slice(0, 10);
    await markAttendanceOffline(
      {
        workerId: ramesh.id,
        siteId: site.id,
        workDate: today,
        status: 'PRESENT',
        otHours: 2,
      },
      db
    );
    await markAttendanceOffline(
      {
        workerId: sita.id,
        siteId: site.id,
        workDate: today,
        status: 'HALF_DAY',
        otHours: 0,
      },
      db
    );
    await addAdvanceOffline(
      {
        workerId: ramesh.id,
        amount: '500.00',
        recoveredAmount: '0.00',
        advanceDate: today,
        note: 'Advance given',
      },
      db
    );
    await addAdvanceOffline(
      {
        workerId: ramesh.id,
        amount: '0.00',
        recoveredAmount: '200.00',
        advanceDate: today,
        note: 'Recovery',
      },
      db
    );

    render(
      <MemoryRouter>
        <PayrollScreen />
      </MemoryRouter>
    );

    // Ramesh: 600 + 2*75*1.5 (225) = 825.00 gross; advance 500 - cash recovery 200 = 300.00 deducted; 525.00 net
    // Sita: 250.00 gross, 0.00 deducted, 250.00 net
    // Totals: 1075.00 gross, 300.00 deducted, 775.00 net
    await waitFor(() => {
      expect(screen.getByText('Ramesh')).toBeInTheDocument();
      expect(screen.getByText('Sita')).toBeInTheDocument();
      expect(screen.getByText('₹1075.00')).toBeInTheDocument();
      expect(screen.getByText('₹775.00')).toBeInTheDocument();
      expect(screen.getByText('₹525.00')).toBeInTheDocument();
      expect(screen.getByText('₹825.00')).toBeInTheDocument();
      expect(screen.getByText('Outstanding Advance: ₹300.00')).toBeInTheDocument();
    });

    // Changing period to a past empty month clears activity
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-01-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2025-01-31' } });

    await waitFor(() => {
      expect(screen.getAllByText('₹0.00').length).toBeGreaterThanOrEqual(3);
    });
  });

  it('allows owner to lock and unlock a payroll period', async () => {
    const createSpy = vi.spyOn(payrollPeriodApiClient, 'createPeriod').mockResolvedValue({
      id: 'period-1',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      status: 'OPEN',
      lockedBy: null,
      createdAt: '2026-12-09T10:00:00Z',
      updatedAt: '2026-12-09T10:00:00Z',
    });
    const lockSpy = vi.spyOn(payrollPeriodApiClient, 'lockPeriod').mockResolvedValue({
      id: 'period-1',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      status: 'LOCKED',
      lockedBy: 'user-1',
      createdAt: '2026-12-09T10:00:00Z',
      updatedAt: '2026-12-09T10:01:00Z',
    });
    const unlockSpy = vi.spyOn(payrollPeriodApiClient, 'unlockPeriod').mockResolvedValue({
      id: 'period-1',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      status: 'OPEN',
      lockedBy: null,
      createdAt: '2026-12-09T10:00:00Z',
      updatedAt: '2026-12-09T10:02:00Z',
    });

    render(
      <MemoryRouter>
        <PayrollScreen />
      </MemoryRouter>
    );

    expect(await screen.findByText('Period Open')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Lock Period'));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(lockSpy).toHaveBeenCalledWith('period-1');
      expect(screen.getByText('Period Locked')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Unlock Period'));
    await waitFor(() => {
      expect(unlockSpy).toHaveBeenCalledWith('period-1');
      expect(screen.getByText('Period Open')).toBeInTheDocument();
    });
  });
});
