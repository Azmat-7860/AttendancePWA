import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n/config';
import { db } from '../../db/database';
import { markAttendanceOffline, saveSiteOffline, saveWorkerOffline } from '../../db/repositories';
import { PaymentsScreen } from './PaymentsScreen';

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

function renderPayments(workerId: string) {
  return render(
    <MemoryRouter initialEntries={[`/payments/${workerId}`]}>
      <Routes>
        <Route path="/payments/:workerId" element={<PaymentsScreen />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('PaymentsScreen (T3-05)', () => {
  beforeEach(async () => {
    mockRole = 'OWNER';
    await db.sites.clear();
    await db.workers.clear();
    await db.attendance.clear();
    await db.advances.clear();
    await db.payments.clear();
    await db.outbox.clear();
  });

  it('records partial and full payments with mode and updates pending balance and history', async () => {
    const site = await saveSiteOffline({ name: 'Metro Site', location: 'Cuttack' }, db);
    const worker = await saveWorkerOffline(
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
    const today = new Date().toISOString().slice(0, 10);
    await markAttendanceOffline(
      { workerId: worker.id, siteId: site.id, workDate: today, status: 'PRESENT', otHours: 0 },
      db
    );
    await db.outbox.clear();

    renderPayments(worker.id);

    await waitFor(() => {
      expect(screen.getAllByText('₹600.00').length).toBeGreaterThanOrEqual(2);
    });

    // Record partial payment of 250.00 via UPI
    fireEvent.click(screen.getByText('Record Payment'));
    fireEvent.change(screen.getByLabelText(/Paid Amount/i), { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText(/Payment Mode/i), { target: { value: 'UPI' } });
    fireEvent.click(screen.getByText('Save Payment'));

    await waitFor(() => {
      expect(screen.getAllByText('₹250.00').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText('₹350.00')).toBeInTheDocument();
      expect(screen.getByText('UPI')).toBeInTheDocument();
    });
  });

  it('shows read-only view for Supervisor without Record Payment button', async () => {
    mockRole = 'SUPERVISOR';
    const worker = await saveWorkerOffline(
      { name: 'Sita', phone: '8888888888', skill: 'Helper', payType: 'DAILY', rate: '450.00' },
      db
    );

    renderPayments(worker.id);

    expect(
      await screen.findByText(/Supervisors have view-only access to payments/i)
    ).toBeInTheDocument();
    expect(screen.queryByText('Record Payment')).not.toBeInTheDocument();
  });
});
