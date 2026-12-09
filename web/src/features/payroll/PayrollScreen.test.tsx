import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import '../../i18n/config';
import { db } from '../../db/database';
import {
  addAdvanceOffline,
  markAttendanceOffline,
  saveSiteOffline,
  saveWorkerOffline,
} from '../../db/repositories';
import { PayrollScreen } from './PayrollScreen';

describe('PayrollScreen (T3-04)', () => {
  beforeEach(async () => {
    await db.sites.clear();
    await db.workers.clear();
    await db.attendance.clear();
    await db.advances.clear();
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
});
