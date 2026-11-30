import 'fake-indexeddb/auto';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createDatabase, type AttendanceDatabase } from '../../db/database';
import {
  listAttendanceConflicts,
  resolveAttendanceConflict,
} from '../conflictResolver';

describe('conflictResolver (T2-07 Conflict resolution)', () => {
  let testDb: AttendanceDatabase;

  beforeEach(async () => {
    testDb = createDatabase(`test-conflict-resolver-${crypto.randomUUID()}`);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
    vi.restoreAllMocks();
  });

  it('lists active attendance conflicts with paired local and server details', async () => {
    const workerId = crypto.randomUUID();
    const attendanceId = crypto.randomUUID();
    const mutationId = crypto.randomUUID();

    // Seed worker
    await testDb.workers.put({
      id: workerId,
      name: 'Pooja Behera',
      phone: '9876543210',
      skill: 'Helper',
      payType: 'DAILY',
      rate: '500',
      active: true,
      updatedAt: '2026-11-30T10:00:00Z',
      syncStatus: 'synced',
      serverVersion: 1,
      deletedAt: null,
    });

    // Seed conflicted outbox row
    await testDb.outbox.put({
      mutationId,
      entity: 'attendance',
      entityId: attendanceId,
      op: 'upsert',
      baseVersion: 5,
      payload: {
        workerId,
        siteId: 'site-1',
        workDate: '2026-11-30',
        status: 'PRESENT',
        otHours: 2,
        note: 'Local overtime note',
      },
      serverPayload: {
        workerId,
        siteId: 'site-1',
        workDate: '2026-11-30',
        status: 'HALF_DAY',
        otMinutes: 0,
        note: 'Supervisor adjusted to half-day',
        updatedAt: '2026-11-30T11:00:00Z',
      },
      serverVersion: 10,
      clientTime: '2026-11-30T10:30:00Z',
      status: 'conflict',
      retryCount: 1,
      nextRetryAt: null,
      lastError: 'Stale baseVersion 5 < current serverVersion 10',
      createdAt: '2026-11-30T10:30:00Z',
    });

    const conflicts = await listAttendanceConflicts(testDb);

    expect(conflicts).toHaveLength(1);
    const item = conflicts[0];
    expect(item.workerName).toBe('Pooja Behera');
    expect(item.local.status).toBe('PRESENT');
    expect(item.local.otHours).toBe(2);
    expect(item.local.note).toBe('Local overtime note');

    expect(item.server.status).toBe('HALF_DAY');
    expect(item.server.otHours).toBe(0);
    expect(item.server.note).toBe('Supervisor adjusted to half-day');
    expect(item.server.serverVersion).toBe(10);
  });

  it('resolves conflict with "keepLocal": queues new mutation with bumped baseVersion', async () => {
    const attendanceId = crypto.randomUUID();
    const mutationId = crypto.randomUUID();

    await testDb.attendance.put({
      id: attendanceId,
      workerId: 'w-1',
      siteId: 's-1',
      workDate: '2026-11-30',
      status: 'PRESENT',
      otHours: 1,
      note: 'My note',
      updatedAt: '2026-11-30T10:00:00Z',
      syncStatus: 'conflict',
      serverVersion: 5,
      deletedAt: null,
    });

    await testDb.outbox.put({
      mutationId,
      entity: 'attendance',
      entityId: attendanceId,
      op: 'upsert',
      baseVersion: 5,
      payload: {
        workerId: 'w-1',
        siteId: 's-1',
        workDate: '2026-11-30',
        status: 'PRESENT',
        otHours: 1,
        note: 'My note',
      },
      serverPayload: {
        status: 'ABSENT',
      },
      serverVersion: 10,
      clientTime: '2026-11-30T10:00:00Z',
      status: 'conflict',
      retryCount: 0,
      nextRetryAt: null,
      lastError: 'Stale version',
      createdAt: '2026-11-30T10:00:00Z',
    });

    await resolveAttendanceConflict(mutationId, 'keepLocal', testDb);

    // Old conflicted row must be deleted
    const oldRow = await testDb.outbox.get(mutationId);
    expect(oldRow).toBeUndefined();

    // A fresh pending mutation must be queued with serverVersion 10
    const outboxRows = await testDb.outbox.toArray();
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0].status).toBe('pending');
    expect(outboxRows[0].baseVersion).toBe(10);

    // Local attendance record remains PRESENT and set to pending
    const att = await testDb.attendance.get(attendanceId);
    expect(att?.status).toBe('PRESENT');
    expect(att?.syncStatus).toBe('pending');
    expect(att?.serverVersion).toBe(10);
  });

  it('resolves conflict with "acceptServer": overwrites local attendance with server version', async () => {
    const attendanceId = crypto.randomUUID();
    const mutationId = crypto.randomUUID();

    await testDb.attendance.put({
      id: attendanceId,
      workerId: 'w-1',
      siteId: 's-1',
      workDate: '2026-11-30',
      status: 'PRESENT',
      otHours: 2,
      note: 'Local note',
      updatedAt: '2026-11-30T10:00:00Z',
      syncStatus: 'conflict',
      serverVersion: 5,
      deletedAt: null,
    });

    await testDb.outbox.put({
      mutationId,
      entity: 'attendance',
      entityId: attendanceId,
      op: 'upsert',
      baseVersion: 5,
      payload: {
        workerId: 'w-1',
        siteId: 's-1',
        workDate: '2026-11-30',
        status: 'PRESENT',
        otHours: 2,
        note: 'Local note',
      },
      serverPayload: {
        status: 'HALF_DAY',
        otMinutes: 0,
        note: 'Accepted server note',
        updatedAt: '2026-11-30T11:00:00Z',
      },
      serverVersion: 10,
      clientTime: '2026-11-30T10:00:00Z',
      status: 'conflict',
      retryCount: 0,
      nextRetryAt: null,
      lastError: 'Conflict',
      createdAt: '2026-11-30T10:00:00Z',
    });

    await resolveAttendanceConflict(mutationId, 'acceptServer', testDb);

    // Conflicted row should be deleted with no new pending outbox items
    const outboxRows = await testDb.outbox.toArray();
    expect(outboxRows).toHaveLength(0);

    // Local attendance is updated to HALF_DAY and marked synced
    const att = await testDb.attendance.get(attendanceId);
    expect(att?.status).toBe('HALF_DAY');
    expect(att?.otHours).toBe(0);
    expect(att?.note).toBe('Accepted server note');
    expect(att?.syncStatus).toBe('synced');
    expect(att?.serverVersion).toBe(10);
  });
});
