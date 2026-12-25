import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n/config';
import { createDatabase, type AttendanceDatabase } from '../../db';
import { scrubSentryEvent } from '../../lib/sentry';
import { SyncDiagnosticsScreen } from './SyncDiagnosticsScreen';

describe('SyncDiagnosticsScreen & Sentry scrubbing (T4-08)', () => {
  let testDb: AttendanceDatabase;

  beforeEach(async () => {
    testDb = createDatabase(`diag-db-${crypto.randomUUID()}`);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('shows empty outbox and hides Retry button when all changes are synced', async () => {
    const retryFailedAndSync = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <SyncDiagnosticsScreen
          database={testDb}
          engine={{ retryFailedAndSync }}
          statusOverride={{
            isSyncing: false,
            pendingCount: 0,
            conflictCount: 0,
            lastSyncedAt: new Date('2026-12-25T10:00:00Z'),
            lastError: null,
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Sync Diagnostics')).toBeInTheDocument();
    expect(await screen.findByText('All changes are synced. Outbox is empty.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('renders pending and failed outbox items and triggers retry on Retry click', async () => {
    const retryFailedAndSync = vi.fn().mockResolvedValue(undefined);
    const now = new Date().toISOString();

    await testDb.outbox.bulkAdd([
      {
        mutationId: 'm-1',
        entity: 'attendance',
        entityId: 'a-1',
        op: 'upsert',
        baseVersion: 1,
        payload: { status: 'PRESENT' },
        clientTime: now,
        status: 'failed',
        retryCount: 3,
        nextRetryAt: null,
        lastError: 'Server returned 503',
        createdAt: now,
      },
      {
        mutationId: 'm-2',
        entity: 'worker',
        entityId: 'w-1',
        op: 'upsert',
        baseVersion: 0,
        payload: { name: 'Ramesh' },
        clientTime: now,
        status: 'pending',
        retryCount: 0,
        nextRetryAt: null,
        lastError: null,
        createdAt: now,
      },
    ]);

    render(
      <MemoryRouter>
        <SyncDiagnosticsScreen
          database={testDb}
          engine={{ retryFailedAndSync }}
          statusOverride={{
            isSyncing: false,
            pendingCount: 1,
            conflictCount: 1,
            lastSyncedAt: null,
            lastError: 'Network timeout',
          }}
        />
      </MemoryRouter>
    );

    expect(await screen.findByText('attendance · upsert')).toBeInTheDocument();
    expect(screen.getByText('worker · upsert')).toBeInTheDocument();
    expect(screen.getByText('Server returned 503')).toBeInTheDocument();
    expect(screen.getByText('Network timeout')).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: 'Retry' });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(retryFailedAndSync).toHaveBeenCalledTimes(1);
    });
  });

  it('scrubs PII and auth headers from Sentry events', () => {
    const scrubbed = scrubSentryEvent({
      user: {
        id: 'u-1',
        email: 'owner@example.com',
        username: 'Owner',
        ip_address: '203.0.113.10',
      },
      request: {
        cookies: { refreshToken: 'secret' },
        headers: {
          Authorization: 'Bearer jwt',
          Cookie: 'refreshToken=secret',
          'X-Request-Id': 'req-99',
        },
      },
    });

    expect(scrubbed.user?.id).toBe('u-1');
    expect(scrubbed.user?.email).toBeUndefined();
    expect(scrubbed.user?.username).toBeUndefined();
    expect(scrubbed.user?.ip_address).toBeUndefined();
    expect(scrubbed.request?.cookies).toBeUndefined();
    expect(scrubbed.request?.headers).toEqual({ 'X-Request-Id': 'req-99' });
  });
});
