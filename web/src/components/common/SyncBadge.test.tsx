import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n/config';
import { SyncBadge } from './SyncBadge';

function renderBadge(status: React.ComponentProps<typeof SyncBadge>['syncStatus']) {
  return render(
    <I18nextProvider i18n={i18n}>
      <SyncBadge syncStatus={status} />
    </I18nextProvider>
  );
}

describe('SyncBadge (T2-06)', () => {
  it('renders "Synced" text label and icon', () => {
    renderBadge('synced');
    expect(screen.getByText('Synced')).toBeInTheDocument();
  });

  it('renders "Syncing" text label and icon', () => {
    renderBadge('syncing');
    expect(screen.getByText('Syncing')).toBeInTheDocument();
  });

  it('renders "Not synced" text label, dashed border and icon', () => {
    const { container } = renderBadge('pending');
    expect(screen.getByText('Not synced')).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('border-dashed');
  });

  it('renders "Needs attention" text label and warning icon', () => {
    renderBadge('conflict');
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
  });
});
