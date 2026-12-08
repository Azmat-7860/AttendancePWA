import 'fake-indexeddb/auto';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, type AttendanceDatabase } from '../../db/database';
import { pushPendingMutations } from '../syncPusher';
import { SyncApiClient } from '../syncApi';
import type { SyncPushResponseDto } from '../types';

describe('syncPusher (T2-03)', () => {
  let testDb: AttendanceDatabase;
  let mockApiClient: SyncApiClient;

  beforeEach(async () => {
    testDb = createDatabase(`test-sync-pusher-${crypto.randomUUID()}`);
    await testDb.open();
    mockApiClient = new SyncApiClient({
      baseUrl: '/api/v1/sync',
      getAccessToken: () => 'test-token',
      fetchFn: vi.fn(),
    });
  });

  afterEach(async () => {
    await testDb.delete();
    vi.restoreAllMocks();
  });

  it('returns zero counts when outbox is empty', async () => {
    const pushSpy = vi.spyOn(mockApiClient, 'push');
    const result = await pushPendingMutations(testDb, mockApiClient);
    expect(result.total).toBe(0);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('pushes pending mutations, deletes applied outbox rows, and updates entity status', async () => {
    // 1. Seed a site and an outbox entry
    const siteId = crypto.randomUUID();
    const mutationId = crypto.randomUUID();

    await testDb.sites.put({
      id: siteId,
      name: 'North Site',
      location: 'Sector 5',
      active: true,
      updatedAt: '2026-11-30T10:00:00Z',
      syncStatus: 'pending',
      serverVersion: 0,
      deletedAt: null,
    });

    await testDb.outbox.put({
      mutationId,
      entity: 'site',
      entityId: siteId,
      op: 'upsert',
      baseVersion: 0,
      payload: { name: 'North Site', location: 'Sector 5', active: true },
      clientTime: '2026-11-30T10:00:00Z',
      status: 'pending',
      retryCount: 0,
      nextRetryAt: null,
      lastError: null,
      createdAt: '2026-11-30T10:00:00Z',
    });

    const mockResponse: SyncPushResponseDto = {
      results: [
        {
          mutationId,
          entity: 'site',
          entityId: siteId,
          status: 'applied',
          serverRecord: {
            entity: 'site',
            id: siteId,
            organizationId: crypto.randomUUID(),
            serverVersion: 15,
            createdAt: '2026-11-30T10:00:00Z',
            updatedAt: '2026-11-30T10:00:01Z',
            deletedAt: null,
            data: { name: 'North Site' },
          },
        },
      ],
    };

    vi.spyOn(mockApiClient, 'push').mockResolvedValue(mockResponse);

    const result = await pushPendingMutations(testDb, mockApiClient);

    expect(result.total).toBe(1);
    expect(result.applied).toBe(1);
    expect(result.conflicts).toBe(0);

    // Outbox item should be deleted
    const remainingOutbox = await testDb.outbox.get(mutationId);
    expect(remainingOutbox).toBeUndefined();

    // Site entity should be marked synced with updated serverVersion
    const updatedSite = await testDb.sites.get(siteId);
    expect(updatedSite?.syncStatus).toBe('synced');
    expect(updatedSite?.serverVersion).toBe(15);
  });

  it('marks conflict on outbox and entity when server reports conflict', async () => {
    const workerId = crypto.randomUUID();
    const mutationId = crypto.randomUUID();

    await testDb.workers.put({
      id: workerId,
      name: 'Ramesh Kumar',
      phone: '9876543210',
      skill: 'MASON',
      payType: 'DAILY',
      rate: '700.00',
      active: true,
      updatedAt: '2026-11-30T10:00:00Z',
      syncStatus: 'pending',
      serverVersion: 5,
      deletedAt: null,
    });

    await testDb.outbox.put({
      mutationId,
      entity: 'worker',
      entityId: workerId,
      op: 'upsert',
      baseVersion: 5,
      payload: { name: 'Ramesh Kumar' },
      clientTime: '2026-11-30T10:00:00Z',
      status: 'pending',
      retryCount: 0,
      nextRetryAt: null,
      lastError: null,
      createdAt: '2026-11-30T10:00:00Z',
    });

    const mockResponse: SyncPushResponseDto = {
      results: [
        {
          mutationId,
          entity: 'worker',
          entityId: workerId,
          status: 'conflict',
          reason: 'Stale baseVersion 5 < current serverVersion 10',
        },
      ],
    };

    vi.spyOn(mockApiClient, 'push').mockResolvedValue(mockResponse);

    const result = await pushPendingMutations(testDb, mockApiClient);

    expect(result.conflicts).toBe(1);

    // Outbox row stays in 'conflict' status
    const outboxRow = await testDb.outbox.get(mutationId);
    expect(outboxRow?.status).toBe('conflict');
    expect(outboxRow?.lastError).toContain('Stale baseVersion');

    // Worker syncStatus becomes 'conflict'
    const worker = await testDb.workers.get(workerId);
    expect(worker?.syncStatus).toBe('conflict');
  });

  it('reverts syncing items back to pending with incremented retry count on network failure', async () => {
    const mutationId = crypto.randomUUID();
    const siteId = crypto.randomUUID();

    await testDb.outbox.put({
      mutationId,
      entity: 'site',
      entityId: siteId,
      op: 'upsert',
      baseVersion: 0,
      payload: { name: 'Faulty Site' },
      clientTime: '2026-11-30T10:00:00Z',
      status: 'pending',
      retryCount: 0,
      nextRetryAt: null,
      lastError: null,
      createdAt: '2026-11-30T10:00:00Z',
    });

    vi.spyOn(mockApiClient, 'push').mockRejectedValue(new Error('Connection timed out'));

    await expect(pushPendingMutations(testDb, mockApiClient)).rejects.toThrow('Connection timed out');

    const outboxRow = await testDb.outbox.get(mutationId);
    expect(outboxRow?.status).toBe('pending');
    expect(outboxRow?.retryCount).toBe(1);
    expect(outboxRow?.lastError).toBe('Connection timed out');
  });

  it('skips entity table lookup for worker_site mutations and handles rejected mutations', async () => {
    const workerId = crypto.randomUUID();
    const mutationId = crypto.randomUUID();

    await testDb.workers.put({
      id: workerId,
      name: 'Ramesh',
      phone: '9999999999',
      skill: 'Mason',
      payType: 'DAILY',
      rate: '600',
      active: true,
      updatedAt: '2026-11-30T10:00:00Z',
      syncStatus: 'pending',
      serverVersion: 0,
      deletedAt: null,
    });

    await testDb.outbox.put({
      mutationId,
      entity: 'worker',
      entityId: workerId,
      op: 'upsert',
      baseVersion: 0,
      payload: { name: 'Ramesh', payType: 'DAILY', rate: '600' },
      clientTime: '2026-11-30T10:00:00Z',
      status: 'pending',
      retryCount: 0,
      nextRetryAt: null,
      lastError: null,
      createdAt: '2026-11-30T10:00:00Z',
    });

    const wsMutationId = crypto.randomUUID();
    const wsId = crypto.randomUUID();
    await testDb.outbox.put({
      mutationId: wsMutationId,
      entity: 'worker_site',
      entityId: wsId,
      op: 'upsert',
      baseVersion: 0,
      payload: { workerId, siteId: crypto.randomUUID(), fromDate: '2026-11-30' },
      clientTime: '2026-11-30T10:00:00Z',
      status: 'pending',
      retryCount: 0,
      nextRetryAt: null,
      lastError: null,
      createdAt: '2026-11-30T10:00:01Z',
    });

    vi.spyOn(mockApiClient, 'push').mockResolvedValue({
      results: [
        { mutationId, entity: 'worker', entityId: workerId, status: 'rejected', reason: 'VALIDATION_ERROR' },
        { mutationId: wsMutationId, entity: 'worker_site', entityId: wsId, status: 'applied' },
      ],
    });

    const result = await pushPendingMutations(testDb, mockApiClient);
    expect(result.rejected).toBe(1);
    expect(result.applied).toBe(1);

    const failedRow = await testDb.outbox.get(mutationId);
    expect(failedRow?.status).toBe('failed');
    const worker = await testDb.workers.get(workerId);
    expect(worker?.syncStatus).toBe('conflict');
  });
});
