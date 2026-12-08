import 'fake-indexeddb/auto';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, type AttendanceDatabase } from '../../db/database';
import { SyncEngine } from '../syncEngine';
import { SyncApiClient } from '../syncApi';
import type { SyncEngineStatus } from '../types';

describe('SyncEngine (T2-03)', () => {
  let testDb: AttendanceDatabase;
  let mockApiClient: SyncApiClient;
  let engine: SyncEngine;

  beforeEach(async () => {
    testDb = createDatabase(`test-sync-engine-${crypto.randomUUID()}`);
    await testDb.open();

    mockApiClient = new SyncApiClient({
      baseUrl: '/api/v1/sync',
      getAccessToken: () => 'test-token',
      fetchFn: vi.fn(),
    });

    // Default mock successful push & pull responses
    vi.spyOn(mockApiClient, 'push').mockResolvedValue({ results: [] });
    vi.spyOn(mockApiClient, 'pull').mockResolvedValue({
      changes: [],
      nextCursor: 0,
      hasMore: false,
    });

    engine = new SyncEngine(testDb, mockApiClient, {
      debounceMs: 2000,
      pollIntervalMs: 60000,
      baseBackoffMs: 2000,
      maxBackoffMs: 300000,
    });
  });

  afterEach(async () => {
    engine?.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
    await testDb?.delete();
  });

  it('debounces mutations: multiple rapid mutations within 2s trigger only one sync call', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const syncSpy = vi.spyOn(engine, 'sync').mockResolvedValue();

    engine.notifyMutation();
    vi.advanceTimersByTime(1000);
    expect(syncSpy).not.toHaveBeenCalled();

    // Second mutation arrives at t = 1000ms
    engine.notifyMutation();
    vi.advanceTimersByTime(1500); // t = 2500ms (1500ms after 2nd mutation)
    expect(syncSpy).not.toHaveBeenCalled();

    // Reaching 2000ms after the second mutation
    vi.advanceTimersByTime(500); // t = 3000ms (2000ms after 2nd mutation)
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });

  it('calculates exponential backoff capped at maxBackoffMs (300,000ms)', () => {
    // 1st failure: 2000 * 2^0 + jitter (0-999) -> [2000, 3000]
    const b1 = engine.calculateBackoffMs(1);
    expect(b1).toBeGreaterThanOrEqual(2000);
    expect(b1).toBeLessThan(3000);

    // 2nd failure: 2000 * 2^1 + jitter -> [4000, 5000]
    const b2 = engine.calculateBackoffMs(2);
    expect(b2).toBeGreaterThanOrEqual(4000);
    expect(b2).toBeLessThan(5000);

    // 3rd failure: 2000 * 2^2 + jitter -> [8000, 9000]
    const b3 = engine.calculateBackoffMs(3);
    expect(b3).toBeGreaterThanOrEqual(8000);
    expect(b3).toBeLessThan(9000);

    // High failure count caps at 300,000 ms (5 min)
    const b10 = engine.calculateBackoffMs(10);
    expect(b10).toBe(300000);
  });

  it('recovers orphaned syncing outbox items on start()', async () => {
    const mutationId = crypto.randomUUID();
    await testDb.outbox.put({
      mutationId,
      entity: 'worker',
      entityId: crypto.randomUUID(),
      op: 'upsert',
      baseVersion: 0,
      payload: {},
      clientTime: '2026-11-30T10:00:00Z',
      status: 'syncing', // Orphaned from crash
      retryCount: 1,
      nextRetryAt: null,
      lastError: null,
      createdAt: '2026-11-30T10:00:00Z',
    });

    vi.spyOn(engine, 'sync').mockResolvedValue();
    await engine.start();

    const recovered = await testDb.outbox.get(mutationId);
    expect(recovered?.status).toBe('pending');
  });

  it('triggers periodic sync every 60 seconds', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const syncSpy = vi.spyOn(engine, 'sync').mockResolvedValue();

    await engine.start();
    syncSpy.mockClear();

    // Advance 60 seconds
    vi.advanceTimersByTime(60000);
    expect(syncSpy).toHaveBeenCalledTimes(1);

    // Advance another 60 seconds
    vi.advanceTimersByTime(60000);
    expect(syncSpy).toHaveBeenCalledTimes(2);
  });

  it('broadcasts sync status to subscribers', async () => {
    const statuses: SyncEngineStatus[] = [];
    const unsubscribe = engine.subscribe((status) => {
      statuses.push({ ...status });
    });

    // Wait for the async getStatus promise to resolve
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(statuses.length).toBeGreaterThan(0);
    expect(statuses[0].isSyncing).toBe(false);

    unsubscribe();
  });

  it('marks items older than 10 minutes as needing attention when online (TRD 11.7)', async () => {
    // Mutation created 11 minutes ago
    const elevenMinutesAgo = new Date(Date.now() - 11 * 60 * 1000).toISOString();
    await testDb.outbox.put({
      mutationId: crypto.randomUUID(),
      entity: 'attendance',
      entityId: crypto.randomUUID(),
      op: 'upsert',
      baseVersion: 1,
      payload: {},
      clientTime: elevenMinutesAgo,
      status: 'pending',
      retryCount: 3,
      nextRetryAt: null,
      lastError: null,
      createdAt: elevenMinutesAgo,
    });

    // Fresh mutation created 1 minute ago
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000).toISOString();
    await testDb.outbox.put({
      mutationId: crypto.randomUUID(),
      entity: 'attendance',
      entityId: crypto.randomUUID(),
      op: 'upsert',
      baseVersion: 1,
      payload: {},
      clientTime: oneMinuteAgo,
      status: 'pending',
      retryCount: 0,
      nextRetryAt: null,
      lastError: null,
      createdAt: oneMinuteAgo,
    });

    const status = await engine.getStatus();
    // Fresh item is counted as pending
    expect(status.pendingCount).toBe(1);
    // Stale item (>10m) is escalated to conflictCount (needs attention)
    expect(status.conflictCount).toBe(1);
  });

  it('requeues failed outbox items back to pending on retryFailedAndSync()', async () => {
    const workerId = crypto.randomUUID();
    const mutationId = crypto.randomUUID();

    await testDb.workers.put({
      id: workerId,
      name: 'Suresh Naik',
      phone: '9876543210',
      skill: 'Mason',
      payType: 'DAILY',
      rate: '600',
      active: true,
      updatedAt: '2026-11-30T10:00:00Z',
      syncStatus: 'conflict',
      serverVersion: 0,
      deletedAt: null,
    });

    await testDb.outbox.put({
      mutationId,
      entity: 'worker',
      entityId: workerId,
      op: 'upsert',
      baseVersion: 0,
      payload: { name: 'Suresh Naik', payType: 'DAILY', rate: '600' },
      clientTime: '2026-11-30T10:00:00Z',
      status: 'failed',
      retryCount: 2,
      nextRetryAt: null,
      lastError: 'VALIDATION_ERROR',
      createdAt: '2026-11-30T10:00:00Z',
    });

    vi.spyOn(mockApiClient, 'push').mockResolvedValue({
      results: [
        {
          mutationId,
          entity: 'worker',
          entityId: workerId,
          status: 'applied',
        },
      ],
    });

    await engine.retryFailedAndSync();

    expect(await testDb.outbox.get(mutationId)).toBeUndefined();
    const worker = await testDb.workers.get(workerId);
    expect(worker?.syncStatus).toBe('synced');
  });
});
