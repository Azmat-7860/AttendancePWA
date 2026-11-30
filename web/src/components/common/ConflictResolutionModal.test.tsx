import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n/config';
import {
  ConflictResolutionModal,
  type ConflictResolutionModalProps,
} from './ConflictResolutionModal';
import type { AttendanceConflictItem } from '../../sync/conflictResolver';

const mockConflict: AttendanceConflictItem = {
  mutationId: 'm-1',
  attendanceId: 'att-1',
  workerId: 'w-1',
  workerName: 'Ramesh Rout',
  siteId: 'site-1',
  workDate: '2026-11-30',
  reason: 'Stale version on server',
  local: {
    status: 'PRESENT',
    otHours: 2,
    note: 'Worked late',
    timestamp: '2026-11-30T10:00:00Z',
  },
  server: {
    status: 'HALF_DAY',
    otHours: 0,
    note: 'Supervisor cut half day',
    timestamp: '2026-11-30T10:15:00Z',
    serverVersion: 8,
  },
};

function renderModal(props: Partial<ConflictResolutionModalProps> = {}) {
  const defaultProps: ConflictResolutionModalProps = {
    conflict: mockConflict,
    onResolve: vi.fn(),
    onClose: vi.fn(),
    ...props,
  };

  return render(
    <I18nextProvider i18n={i18n}>
      <ConflictResolutionModal {...defaultProps} />
    </I18nextProvider>
  );
}

describe('ConflictResolutionModal (T2-07)', () => {
  it('renders worker name, work date, and both versions side-by-side', () => {
    renderModal();

    expect(screen.getByText(/Ramesh Rout/)).toBeInTheDocument();
    expect(screen.getByText(/2026-11-30/)).toBeInTheDocument();

    // Local version
    expect(screen.getByText('This Device (Local)')).toBeInTheDocument();
    expect(screen.getByText('PRESENT')).toBeInTheDocument();
    expect(screen.getByText('+2h')).toBeInTheDocument();
    expect(screen.getByText('Worked late')).toBeInTheDocument();

    // Server version
    expect(screen.getByText('Server Version')).toBeInTheDocument();
    expect(screen.getByText('HALF_DAY')).toBeInTheDocument();
    expect(screen.getByText('Supervisor cut half day')).toBeInTheDocument();
    expect(screen.getByText('v8')).toBeInTheDocument();
  });

  it('calls onResolve("keepLocal") when Keep Device Version button is tapped', () => {
    const onResolve = vi.fn();
    renderModal({ onResolve });

    const keepBtn = screen.getByRole('button', { name: /keep device version/i });
    fireEvent.click(keepBtn);

    expect(onResolve).toHaveBeenCalledWith('keepLocal');
  });

  it('calls onResolve("acceptServer") when Accept Server Version button is tapped', () => {
    const onResolve = vi.fn();
    renderModal({ onResolve });

    const acceptBtn = screen.getByRole('button', { name: /accept server version/i });
    fireEvent.click(acceptBtn);

    expect(onResolve).toHaveBeenCalledWith('acceptServer');
  });

  it('calls onClose when close icon is tapped', () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    const closeBtn = screen.getByRole('button', { name: /close/i });
    fireEvent.click(closeBtn);

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
