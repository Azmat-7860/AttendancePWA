import { db, generateUuid, nowIso, type AttendanceDatabase } from '../db/database';
import type { AttendanceStatus, OutboxRecord } from '../db/types';
import { syncEngine } from './syncEngine';
import { logger } from '../lib/logger';

export type ResolutionChoice = 'keepLocal' | 'acceptServer';

export interface ConflictVersionData {
  status: AttendanceStatus;
  otHours: number;
  note: string | null;
  timestamp: string;
  serverVersion?: number;
}

export interface AttendanceConflictItem {
  mutationId: string;
  attendanceId: string;
  workerId: string;
  workerName: string;
  siteId: string;
  workDate: string;
  reason: string;
  local: ConflictVersionData;
  server: ConflictVersionData;
}

/**
 * Lists all active attendance conflicts with paired local and server state.
 */
export async function listAttendanceConflicts(
  database: AttendanceDatabase = db
): Promise<AttendanceConflictItem[]> {
  const conflictOutboxRows: OutboxRecord[] = await database.outbox
    .where('status')
    .equals('conflict')
    .filter((o) => o.entity === 'attendance')
    .toArray();

  const items: AttendanceConflictItem[] = [];

  for (const row of conflictOutboxRows) {
    const workerId = (row.payload?.workerId as string) ?? '';
    const worker = workerId ? await database.workers.get(workerId) : undefined;
    const workerName = worker?.name ?? 'Unknown Worker';

    const serverData = row.serverPayload ?? {};
    let serverOtHours = 0;
    if (typeof serverData.otHours === 'number') {
      serverOtHours = serverData.otHours;
    } else if (typeof serverData.otMinutes === 'number') {
      serverOtHours = serverData.otMinutes / 60;
    }

    items.push({
      mutationId: row.mutationId,
      attendanceId: row.entityId,
      workerId,
      workerName,
      siteId: (row.payload?.siteId as string) ?? '',
      workDate: (row.payload?.workDate as string) ?? '',
      reason: row.lastError ?? 'Version conflict detected',
      local: {
        status: (row.payload?.status as AttendanceStatus) ?? 'PRESENT',
        otHours: Number(row.payload?.otHours ?? 0),
        note: (row.payload?.note as string) ?? null,
        timestamp: row.clientTime,
      },
      server: {
        status: ((serverData.status as string) ?? 'PRESENT') as AttendanceStatus,
        otHours: serverOtHours,
        note: (serverData.note as string) ?? null,
        timestamp: (serverData.updatedAt as string) ?? row.createdAt,
        serverVersion: row.serverVersion ?? undefined,
      },
    });
  }

  return items;
}

/**
 * Resolves an attendance conflict per the supervisor's choice.
 * - 'keepLocal': Queues a fresh mutation overriding the server with bumped baseVersion.
 * - 'acceptServer': Overwrites local Dexie entity to match the server version, removes conflict outbox row.
 */
export async function resolveAttendanceConflict(
  mutationId: string,
  choice: ResolutionChoice,
  database: AttendanceDatabase = db
): Promise<void> {
  const row = await database.outbox.get(mutationId);
  if (!row) {
    throw new Error(`Outbox mutation ${mutationId} not found`);
  }

  const timestamp = nowIso();

  await database.transaction('rw', [database.attendance, database.outbox], async () => {
    if (choice === 'keepLocal') {
      // 1. Keep Local: Override server with fresh mutation on top of serverVersion
      const newBaseVersion = row.serverVersion ?? row.baseVersion;
      const newMutationId = generateUuid();

      await database.outbox.add({
        mutationId: newMutationId,
        entity: 'attendance',
        entityId: row.entityId,
        op: 'upsert',
        baseVersion: newBaseVersion,
        payload: row.payload,
        clientTime: timestamp,
        status: 'pending',
        retryCount: 0,
        nextRetryAt: null,
        lastError: null,
        createdAt: timestamp,
      });

      // Update local record to pending with new baseVersion
      await database.attendance.update(row.entityId, {
        syncStatus: 'pending',
        serverVersion: newBaseVersion,
        updatedAt: timestamp,
      });

      // Delete the old conflicted outbox row
      await database.outbox.delete(mutationId);
      logger.info(`Resolved conflict for attendance ${row.entityId} by keeping local changes.`);
    } else {
      // 2. Accept Server: Apply server payload to local database
      const serverData = row.serverPayload ?? {};
      let serverOtHours = 0;
      if (typeof serverData.otHours === 'number') {
        serverOtHours = serverData.otHours;
      } else if (typeof serverData.otMinutes === 'number') {
        serverOtHours = serverData.otMinutes / 60;
      }

      await database.attendance.update(row.entityId, {
        status: ((serverData.status as string) ?? 'PRESENT') as AttendanceStatus,
        otHours: serverOtHours,
        note: (serverData.note as string) ?? null,
        serverVersion: row.serverVersion ?? row.baseVersion,
        syncStatus: 'synced',
        updatedAt: (serverData.updatedAt as string) ?? timestamp,
      });

      // Delete the conflicted outbox row
      await database.outbox.delete(mutationId);
      logger.info(`Resolved conflict for attendance ${row.entityId} by accepting server version.`);
    }
  });

  if (choice === 'keepLocal' && database === db) {
    syncEngine.notifyMutation();
  }
}
