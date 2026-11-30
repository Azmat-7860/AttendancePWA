import 'fake-indexeddb/auto';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n/config';
import { createDatabase, type AttendanceDatabase } from '../../db/database';
import { InitialLoadGate, INITIAL_LOAD_KEY } from './InitialLoadGate';
import * as syncModule from '../../sync';

describe('InitialLoadGate (T2-04 Initial load)', () => {
  let testDb: AttendanceDatabase;

  beforeEach(async () => {
    testDb = createDatabase(`test-initial-load-${crypto.randomUUID()}`);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
    vi.restoreAllMocks();
  });

  function renderGate(ui: React.ReactNode = <div>App Content Ready</div>) {
    return render(
      <I18nextProvider i18n={i18n}>
        <InitialLoadGate database={testDb}>{ui}</InitialLoadGate>
      </I18nextProvider>
    );
  }

  it('renders children immediately when local sites already exist', async () => {
    await testDb.sites.put({
      id: crypto.randomUUID(),
      name: 'Existing Site',
      location: 'Plot 10',
      active: true,
      updatedAt: '2026-11-30T10:00:00Z',
      syncStatus: 'synced',
      serverVersion: 1,
      deletedAt: null,
    });

    const pullSpy = vi.spyOn(syncModule, 'pullServerChanges');

    renderGate();

    expect(await screen.findByText('App Content Ready')).toBeInTheDocument();
    expect(pullSpy).not.toHaveBeenCalled();
  });

  it('pulls initial data when database is empty, then renders children', async () => {
    const pullSpy = vi
      .spyOn(syncModule, 'pullServerChanges')
      .mockImplementation(async (targetDb = testDb) => {
        // Simulate seeding sites and workers
        await targetDb.sites.put({
          id: crypto.randomUUID(),
          name: 'Downloaded Site',
          location: 'Sector 4',
          active: true,
          updatedAt: '2026-11-30T10:00:00Z',
          syncStatus: 'synced',
          serverVersion: 1,
          deletedAt: null,
        });
        return { changesApplied: 1, lastCursor: 1 };
      });

    renderGate();

    // Verify children appear once pull finishes
    expect(await screen.findByText('App Content Ready')).toBeInTheDocument();
    expect(pullSpy).toHaveBeenCalledTimes(1);

    // Verify initial load flag is stored in syncMeta
    const meta = await testDb.syncMeta.get(INITIAL_LOAD_KEY);
    expect(meta?.value).toBe('true');
  });

  it('shows error state and allows retry when initial pull fails', async () => {
    const pullSpy = vi
      .spyOn(syncModule, 'pullServerChanges')
      .mockRejectedValueOnce(new Error('Network connection dropped'));

    renderGate();

    expect(await screen.findByText('Network connection dropped')).toBeInTheDocument();
    expect(screen.queryByText('App Content Ready')).not.toBeInTheDocument();

    // Mock successful retry
    pullSpy.mockResolvedValueOnce({ changesApplied: 2, lastCursor: 2 });

    const retryBtn = screen.getByRole('button', { name: /retry/i });
    fireEvent.click(retryBtn);

    expect(await screen.findByText('App Content Ready')).toBeInTheDocument();
  });

  it('allows user to continue offline if initial download fails', async () => {
    vi.spyOn(syncModule, 'pullServerChanges').mockRejectedValueOnce(
      new Error('Server unavailable')
    );

    renderGate();

    expect(await screen.findByText('Server unavailable')).toBeInTheDocument();

    const continueBtn = screen.getByRole('button', { name: /continue offline/i });
    fireEvent.click(continueBtn);

    expect(await screen.findByText('App Content Ready')).toBeInTheDocument();
  });
});
