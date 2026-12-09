import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n/config';
import { db } from '../../db/database';
import { saveWorkerOffline } from '../../db/repositories';
import { AdvancesScreen } from './AdvancesScreen';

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

function renderAdvances(workerId: string) {
  return render(
    <MemoryRouter initialEntries={[`/advances/${workerId}`]}>
      <Routes>
        <Route path="/advances/:workerId" element={<AdvancesScreen />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('AdvancesScreen (T3-03)', () => {
  beforeEach(async () => {
    mockRole = 'OWNER';
    await db.workers.clear();
    await db.advances.clear();
    await db.outbox.clear();
  });

  it('allows owner to add an advance, record recovery, and reverse an entry append-only', async () => {
    const worker = await saveWorkerOffline(
      { name: 'Ramesh Kumar', phone: '9876543210', skill: 'Mason', payType: 'DAILY', rate: '600.00' },
      db
    );
    await db.outbox.clear();

    renderAdvances(worker.id);

    // Add Advance of 1000.00
    fireEvent.click(await screen.findByText('Add Advance'));
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText(/Note/i), { target: { value: 'Travel advance' } });
    fireEvent.click(screen.getByText('Save Advance'));

    await waitFor(() => {
      expect(screen.getAllByText('₹1000.00').length).toBeGreaterThanOrEqual(2);
    });

    // Record Recovery of 400.00
    fireEvent.click(screen.getByText('Record Recovery'));
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '400' } });
    fireEvent.change(screen.getByLabelText(/Note/i), { target: { value: 'Cash recovery' } });
    fireEvent.click(screen.getByText('Save Recovery'));

    await waitFor(() => {
      expect(screen.getByText('₹600.00')).toBeInTheDocument();
    });

    // Reverse the original advance (append-only: original remains + reversal row added)
    const reverseButtons = screen.getAllByText('Reverse');
    expect(reverseButtons).toHaveLength(2);
    // Click Reverse on the Advance entry (newest first: recovery is index 0, advance is index 1)
    fireEvent.click(reverseButtons[1]);
    fireEvent.change(screen.getByPlaceholderText(/Reason for reversal/i), {
      target: { value: 'Entered twice' },
    });
    fireEvent.click(screen.getByText('Confirm Reversal'));

    await waitFor(async () => {
      const rows = await db.advances.toArray();
      expect(rows).toHaveLength(3);
      expect(screen.getByText('Reversed')).toBeInTheDocument();
      expect(screen.getByText('₹-400.00')).toBeInTheDocument();
    });
  });

  it('shows read-only view for Supervisor without add, recovery, or reverse buttons', async () => {
    mockRole = 'SUPERVISOR';
    const worker = await saveWorkerOffline(
      { name: 'Sita Devi', phone: '9876543211', skill: 'Helper', payType: 'DAILY', rate: '450.00' },
      db
    );

    renderAdvances(worker.id);

    expect(
      await screen.findByText(/Supervisors have view-only access to advances/i)
    ).toBeInTheDocument();
    expect(screen.queryByText('Add Advance')).not.toBeInTheDocument();
    expect(screen.queryByText('Record Recovery')).not.toBeInTheDocument();
    expect(screen.queryByText('Reverse')).not.toBeInTheDocument();
  });
});
