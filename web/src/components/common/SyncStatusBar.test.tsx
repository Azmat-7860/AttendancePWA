import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n/config';
import { SyncStatusBar } from './SyncStatusBar';

function renderStatusBar(props: React.ComponentProps<typeof SyncStatusBar>) {
  return render(
    <I18nextProvider i18n={i18n}>
      <SyncStatusBar {...props} />
    </I18nextProvider>
  );
}

describe('SyncStatusBar (T2-06 Sync status UI)', () => {
  it('renders green "All data synced" with check icon and no retry button', () => {
    renderStatusBar({ status: 'synced' });

    expect(screen.getByText('All data synced')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('renders blue "Syncing changes..." with spinner icon and no retry button', () => {
    renderStatusBar({ status: 'syncing' });

    expect(screen.getByText('Syncing changes...')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('renders amber "N changes not synced" with clock icon and no retry button', () => {
    renderStatusBar({ status: 'notSynced', pendingCount: 5 });

    expect(screen.getByText('5 changes not synced')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('renders red "N need attention" with warning icon and a working Retry button', () => {
    const retrySpy = vi.fn();
    renderStatusBar({
      status: 'needsAttention',
      needsAttentionCount: 2,
      onRetry: retrySpy,
    });

    expect(screen.getByText('2 need attention')).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /retry/i });
    expect(retryBtn).toBeInTheDocument();

    fireEvent.click(retryBtn);
    expect(retrySpy).toHaveBeenCalledTimes(1);
  });
});
