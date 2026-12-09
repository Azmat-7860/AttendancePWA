import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n/config';
import { db } from '../../db/database';
import {
  markAttendanceOffline,
  saveSiteOffline,
  saveWorkerOffline,
} from '../../db/repositories';
import { ReportsScreen } from './ReportsScreen';

describe('ReportsScreen (T3-07)', () => {
  beforeEach(async () => {
    await db.sites.clear();
    await db.workers.clear();
    await db.attendance.clear();
    await db.outbox.clear();
  });

  it('renders offline worker and site summaries across daily/weekly/monthly periods and exports CSV/PDF', async () => {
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
      { workerId: worker.id, siteId: site.id, workDate: today, status: 'PRESENT', otHours: 2 },
      db
    );

    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    vi.stubGlobal('navigator', { share: shareMock, canShare: canShareMock });

    render(
      <MemoryRouter>
        <ReportsScreen />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Ramesh' })).toBeInTheDocument();
      expect(screen.getByText('1P · 0½ · 0A · 0L')).toBeInTheDocument();
    });

    // Filter to a single worker
    fireEvent.change(screen.getByLabelText('Worker'), { target: { value: worker.id } });
    expect(screen.getByRole('heading', { name: 'Ramesh' })).toBeInTheDocument();

    // Switch to By Site view
    fireEvent.click(screen.getByText('By Site'));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Metro Site' })).toBeInTheDocument();
    });

    // Switch period tabs (Daily, Weekly)
    fireEvent.click(screen.getByText('Daily'));
    expect(screen.getByRole('heading', { name: 'Metro Site' })).toBeInTheDocument();

    // Export CSV and PDF via Share Sheet
    fireEvent.click(screen.getByText('Export CSV'));
    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByText('Export PDF'));
    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(2));

    vi.unstubAllGlobals();
  });
});
