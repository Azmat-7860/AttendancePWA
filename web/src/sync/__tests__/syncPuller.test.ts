import 'fake-indexeddb/auto';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, type AttendanceDatabase } from '../../db/database';
import {
  getLocalSyncCursor,
  pullServerChanges,
} from '../syncPuller';
import { SyncApiClient } from '../syncApi';
import type { SyncPullResponseDto } from '../types';

describe('syncPuller (T2-03)', () => {
  let testDb: AttendanceDatabase;
  let mockApiClient: SyncApiClient;

  beforeEach(async () => {
    testDb = createDatabase(`test-sync-puller-${crypto.randomUUID()}`);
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

  it('pulls changes and applies sites, workers, and attendance into Dexie', async () => {
    const siteId = crypto.randomUUID();
    const workerId = crypto.randomUUID();
    const attendanceId = crypto.randomUUID();

    const mockResponse: SyncPullResponseDto = {
      changes: [
        {
          entity: 'site',
          id: siteId,
          organizationId: crypto.randomUUID(),
          serverVersion: 10,
          createdAt: '2026-11-30T09:00:00Z',
          updatedAt: '2026-11-30T09:00:00Z',
          deletedAt: null,
          data: {
            name: 'Metro Line 3',
            address: 'Station Plaza',
            active: true,
          },
        },
        {
          entity: 'worker',
          id: workerId,
          organizationId: crypto.randomUUID(),
          serverVersion: 11,
          createdAt: '2026-11-30T09:00:00Z',
          updatedAt: '2026-11-30T09:00:00Z',
          deletedAt: null,
          data: {
            name: 'Sunil Jena',
            phone: '9123456789',
            skill: 'CARPENTER',
            payType: 'DAILY',
            rate: 650.0,
            active: true,
          },
        },
        {
          entity: 'attendance',
          id: attendanceId,
          organizationId: crypto.randomUUID(),
          serverVersion: 12,
          createdAt: '2026-11-30T09:00:00Z',
          updatedAt: '2026-11-30T09:00:00Z',
          deletedAt: null,
          data: {
            workerId,
            siteId,
            workDate: '2026-11-30',
            status: 'PRESENT',
            otHours: 1.5,
            note: 'Overtime on shuttering',
          },
        },
      ],
      nextCursor: 12,
      hasMore: false,
    };

    vi.spyOn(mockApiClient, 'pull').mockResolvedValue(mockResponse);

    const result = await pullServerChanges(testDb, mockApiClient);

    expect(result.changesApplied).toBe(3);
    expect(result.lastCursor).toBe(12);

    // Verify stored cursor in syncMeta
    const cursor = await getLocalSyncCursor(testDb);
    expect(cursor).toBe(12);

    // Verify site was created
    const site = await testDb.sites.get(siteId);
    expect(site?.name).toBe('Metro Line 3');
    expect(site?.location).toBe('Station Plaza');
    expect(site?.syncStatus).toBe('synced');
    expect(site?.serverVersion).toBe(10);

    // Verify worker was created
    const worker = await testDb.workers.get(workerId);
    expect(worker?.name).toBe('Sunil Jena');
    expect(worker?.skill).toBe('CARPENTER');
    expect(worker?.syncStatus).toBe('synced');

    // Verify attendance was created
    const att = await testDb.attendance.get(attendanceId);
    expect(att?.workerId).toBe(workerId);
    expect(att?.status).toBe('PRESENT');
    expect(att?.otHours).toBe(1.5);
    expect(att?.note).toBe('Overtime on shuttering');
    expect(att?.syncStatus).toBe('synced');
  });

  it('handles tombstones by soft-deleting local records', async () => {
    const siteId = crypto.randomUUID();

    // Existing local active site
    await testDb.sites.put({
      id: siteId,
      name: 'Old Site',
      location: 'Downtown',
      active: true,
      updatedAt: '2026-11-30T08:00:00Z',
      syncStatus: 'synced',
      serverVersion: 5,
      deletedAt: null,
    });

    const mockResponse: SyncPullResponseDto = {
      changes: [
        {
          entity: 'site',
          id: siteId,
          organizationId: crypto.randomUUID(),
          serverVersion: 20,
          createdAt: '2026-11-30T08:00:00Z',
          updatedAt: '2026-11-30T10:00:00Z',
          deletedAt: '2026-11-30T10:00:00Z',
          data: { name: 'Old Site', active: false },
        },
      ],
      nextCursor: 20,
      hasMore: false,
    };

    vi.spyOn(mockApiClient, 'pull').mockResolvedValue(mockResponse);

    await pullServerChanges(testDb, mockApiClient);

    const site = await testDb.sites.get(siteId);
    expect(site?.deletedAt).toBe('2026-11-30T10:00:00Z');
    expect(site?.serverVersion).toBe(20);
  });

  it('does not overwrite records that have pending local outbox mutations', async () => {
    const workerId = crypto.randomUUID();

    // Local record with unpushed edit
    await testDb.workers.put({
      id: workerId,
      name: 'Locally Edited Name',
      phone: '9999999999',
      skill: 'HELPER',
      payType: 'DAILY',
      rate: '500',
      active: true,
      updatedAt: '2026-11-30T11:00:00Z',
      syncStatus: 'pending',
      serverVersion: 3,
      deletedAt: null,
    });

    // Pending outbox entry
    await testDb.outbox.put({
      mutationId: crypto.randomUUID(),
      entity: 'worker',
      entityId: workerId,
      op: 'upsert',
      baseVersion: 3,
      payload: { name: 'Locally Edited Name' },
      clientTime: '2026-11-30T11:00:00Z',
      status: 'pending',
      retryCount: 0,
      nextRetryAt: null,
      lastError: null,
      createdAt: '2026-11-30T11:00:00Z',
    });

    const mockResponse: SyncPullResponseDto = {
      changes: [
        {
          entity: 'worker',
          id: workerId,
          organizationId: crypto.randomUUID(),
          serverVersion: 8,
          createdAt: '2026-11-30T08:00:00Z',
          updatedAt: '2026-11-30T10:30:00Z',
          deletedAt: null,
          data: { name: 'Stale Server Name', phone: '1111111111' },
        },
      ],
      nextCursor: 8,
      hasMore: false,
    };

    vi.spyOn(mockApiClient, 'pull').mockResolvedValue(mockResponse);

    const result = await pullServerChanges(testDb, mockApiClient);

    expect(result.changesApplied).toBe(0);

    const localWorker = await testDb.workers.get(workerId);
    expect(localWorker?.name).toBe('Locally Edited Name');
    expect(localWorker?.syncStatus).toBe('pending');
  });
});
