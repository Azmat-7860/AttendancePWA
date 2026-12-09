import { db, nowIso, type AttendanceDatabase } from '../db/database';
import type {
  AdvanceRecord,
  AttendanceRecord,
  AttendanceStatus,
  PayType,
  PaymentRecord,
  SiteRecord,
  WorkerRecord,
} from '../db/types';
import { SyncApiClient, syncApiClient } from './syncApi';
import type { SyncRecordDto } from './types';
import { logger } from '../lib/logger';

export const SYNC_CURSOR_KEY = 'sync_cursor';

export interface PullResult {
  changesApplied: number;
  lastCursor: number;
}

export async function getLocalSyncCursor(database: AttendanceDatabase = db): Promise<number> {
  const meta = await database.syncMeta.get(SYNC_CURSOR_KEY);
  if (!meta || !meta.value) return 0;
  const parsed = parseInt(meta.value, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export async function setLocalSyncCursor(
  cursor: number,
  database: AttendanceDatabase = db
): Promise<void> {
  await database.syncMeta.put({
    key: SYNC_CURSOR_KEY,
    value: String(cursor),
    updatedAt: nowIso(),
  });
}

/**
 * Applies a single server record into IndexedDB tables.
 * If local uncommitted outbox changes exist for this record, we preserve the local dirty state.
 */
async function applyServerRecord(
  database: AttendanceDatabase,
  change: SyncRecordDto
): Promise<boolean> {
  const { entity, id, serverVersion, updatedAt, deletedAt, data } = change;

  // Check if we have pending un-synced outbox mutations for this entity
  const pendingOutboxCount = await database.outbox
    .where('entityId')
    .equals(id)
    .filter((o) => o.status === 'pending' || o.status === 'syncing')
    .count();

  // If local changes are pending, do not overwrite local state from pull; push will resolve or conflict
  if (pendingOutboxCount > 0) {
    logger.debug(`Skipping pull overwrite for entity ${entity}:${id} due to pending local mutations`);
    return false;
  }

  switch (entity) {
    case 'site': {
      const existing = await database.sites.get(id);
      const record: SiteRecord = {
        id,
        name: (data?.name as string) ?? existing?.name ?? '',
        location:
          (data?.address as string) ??
          (data?.location as string) ??
          existing?.location ??
          '',
        active: (data?.active as boolean) ?? existing?.active ?? true,
        updatedAt,
        syncStatus: 'synced',
        serverVersion,
        deletedAt,
      };
      await database.sites.put(record);
      return true;
    }

    case 'worker': {
      const existing = await database.workers.get(id);
      const record: WorkerRecord = {
        id,
        name: (data?.name as string) ?? existing?.name ?? '',
        phone: (data?.phone as string) ?? existing?.phone ?? '',
        skill: (data?.skill as string) ?? existing?.skill ?? 'HELPER',
        payType: ((data?.payType as string) ?? existing?.payType ?? 'DAILY') as PayType,
        rate: String(data?.rate ?? existing?.rate ?? '0'),
        active: (data?.active as boolean) ?? existing?.active ?? true,
        siteId: (data?.siteId as string) ?? existing?.siteId ?? null,
        updatedAt,
        syncStatus: 'synced',
        serverVersion,
        deletedAt,
      };
      await database.workers.put(record);
      return true;
    }

    case 'worker_site': {
      const workerId = data?.workerId as string;
      const siteId = data?.siteId as string;
      if (workerId) {
        const worker = await database.workers.get(workerId);
        if (worker && !deletedAt) {
          await database.workers.update(workerId, {
            siteId: siteId ?? null,
            updatedAt,
          });
        }
      }
      return true;
    }

    case 'attendance': {
      const existing = await database.attendance.get(id);
      // Support otMinutes or otHours from server
      let otHours = 0;
      if (typeof data?.otHours === 'number') {
        otHours = data.otHours;
      } else if (typeof data?.otMinutes === 'number') {
        otHours = data.otMinutes / 60;
      } else if (existing?.otHours) {
        otHours = existing.otHours;
      }

      const record: AttendanceRecord = {
        id,
        workerId: (data?.workerId as string) ?? existing?.workerId ?? '',
        siteId: (data?.siteId as string) ?? existing?.siteId ?? '',
        workDate: (data?.workDate as string) ?? existing?.workDate ?? '',
        status: ((data?.status as string) ?? existing?.status ?? 'PRESENT') as AttendanceStatus,
        otHours,
        note: (data?.note as string) ?? existing?.note ?? null,
        updatedAt,
        syncStatus: 'synced',
        serverVersion,
        deletedAt,
      };
      await database.attendance.put(record);
      return true;
    }

    case 'advance': {
      const existing = await database.advances.get(id);
      const record: AdvanceRecord = {
        id,
        workerId: (data?.workerId as string) ?? existing?.workerId ?? '',
        amount: String(data?.amount ?? existing?.amount ?? '0.00'),
        advanceDate:
          (data?.advanceDate as string) ??
          existing?.advanceDate ??
          updatedAt.slice(0, 10),
        note: (data?.note as string) ?? existing?.note ?? null,
        recoveredAmount: String(data?.recoveredAmount ?? existing?.recoveredAmount ?? '0.00'),
        reversesId: (data?.reversesId as string) ?? existing?.reversesId ?? null,
        updatedAt,
        syncStatus: 'synced',
        serverVersion,
        deletedAt,
      };
      await database.advances.put(record);
      return true;
    }

    case 'payment': {
      const existing = await database.payments.get(id);
      const record: PaymentRecord = {
        id,
        workerId: (data?.workerId as string) ?? existing?.workerId ?? '',
        periodStart: (data?.periodStart as string) ?? existing?.periodStart ?? '',
        periodEnd: (data?.periodEnd as string) ?? existing?.periodEnd ?? '',
        gross: String(data?.gross ?? existing?.gross ?? '0.00'),
        deductions: String(data?.deductions ?? existing?.deductions ?? '0.00'),
        net: String(data?.net ?? existing?.net ?? '0.00'),
        paidAmount: String(data?.paidAmount ?? existing?.paidAmount ?? '0.00'),
        paidOn: (data?.paidOn as string) ?? existing?.paidOn ?? updatedAt,
        mode: (data?.mode as string) ?? existing?.mode ?? 'CASH',
        updatedAt,
        syncStatus: 'synced',
        serverVersion,
        deletedAt,
      };
      await database.payments.put(record);
      return true;
    }

    default:
      logger.debug(`Ignoring unknown entity type from pull: ${entity}`);
      return false;
  }
}

export async function pullServerChanges(
  database: AttendanceDatabase = db,
  api: SyncApiClient = syncApiClient,
  pageSize = 100
): Promise<PullResult> {
  let cursor = await getLocalSyncCursor(database);
  let hasMore = true;
  let totalChanges = 0;

  while (hasMore) {
    logger.debug(`Pulling changes from server starting at cursor ${cursor}...`);
    const response = await api.pull(cursor, pageSize);

    if (response.changes && response.changes.length > 0) {
      await database.transaction(
        'rw',
        [
          database.sites,
          database.workers,
          database.attendance,
          database.advances,
          database.payments,
          database.outbox,
          database.syncMeta,
        ],
        async () => {
          for (const change of response.changes) {
            const applied = await applyServerRecord(database, change);
            if (applied) totalChanges++;
          }
          await setLocalSyncCursor(response.nextCursor, database);
        }
      );
    } else if (response.nextCursor !== cursor) {
      await setLocalSyncCursor(response.nextCursor, database);
    }

    cursor = response.nextCursor;
    hasMore = response.hasMore;
  }

  return {
    changesApplied: totalChanges,
    lastCursor: cursor,
  };
}
