import { db, type AttendanceDatabase } from '../db/database';
import type { OutboxRecord, SyncEntityType, SyncStatus } from '../db/types';
import { SyncApiClient, syncApiClient } from './syncApi';
import type {
  SyncMutationRequestDto,
} from './types';
import { logger } from '../lib/logger';

export interface PushResult {
  total: number;
  applied: number;
  conflicts: number;
  rejected: number;
}

/**
 * Updates an entity's sync status, ensuring we don't set 'synced' if newer mutations remain queued.
 */
async function updateEntityStatus(
  database: AttendanceDatabase,
  entity: SyncEntityType,
  entityId: string,
  newStatus: SyncStatus,
  serverVersion?: number,
  updatedAt?: string
): Promise<void> {
  if (entity === 'worker_site') {
    return;
  }

  const tableName =
    entity === 'worker'
      ? 'workers'
      : entity === 'site'
        ? 'sites'
        : entity === 'attendance'
          ? 'attendance'
          : entity === 'advance'
            ? 'advances'
            : 'payments';

  const table = database[tableName];
  if (!table) return;

  const existing = await table.get(entityId);
  if (!existing) return;

  // Check if there are remaining pending mutations for this entity
  const remainingPending = await database.outbox
    .where('entityId')
    .equals(entityId)
    .filter((o) => o.status === 'pending')
    .count();

  const finalStatus: SyncStatus =
    newStatus === 'synced' && remainingPending > 0 ? 'pending' : newStatus;

  const updates: Record<string, unknown> = { syncStatus: finalStatus };
  if (serverVersion !== undefined && serverVersion > (existing.serverVersion ?? 0)) {
    updates.serverVersion = serverVersion;
  }
  if (updatedAt) {
    updates.updatedAt = updatedAt;
  }

  await table.update(entityId, updates);
}

export async function pushPendingMutations(
  database: AttendanceDatabase = db,
  api: SyncApiClient = syncApiClient,
  batchSize = 50
): Promise<PushResult> {
  // 1. Fetch pending outbox records ordered by creation
  const pendingRecords: OutboxRecord[] = await database.outbox
    .where('status')
    .equals('pending')
    .limit(batchSize)
    .sortBy('createdAt');

  if (pendingRecords.length === 0) {
    return { total: 0, applied: 0, conflicts: 0, rejected: 0 };
  }

  logger.debug(`Pushing ${pendingRecords.length} pending mutations to server...`);

  // 2. Mark records as 'syncing'
  await database.transaction('rw', database.outbox, async () => {
    for (const record of pendingRecords) {
      await database.outbox.update(record.mutationId, { status: 'syncing' });
    }
  });

  // 3. Prepare payload for API
  const mutations: SyncMutationRequestDto[] = pendingRecords.map((r) => ({
    mutationId: r.mutationId,
    entity: r.entity,
    entityId: r.entityId,
    op: r.op,
    baseVersion: r.baseVersion > 0 ? r.baseVersion : null,
    payload: r.payload,
    clientTime: r.clientTime,
  }));

  try {
    const response = await api.push({ mutations });

    let appliedCount = 0;
    let conflictCount = 0;
    let rejectedCount = 0;

    // 4. Process each result within transaction
    await database.transaction(
      'rw',
      [
        database.outbox,
        database.workers,
        database.sites,
        database.attendance,
        database.advances,
        database.payments,
      ],
      async () => {
        for (const res of response.results) {
          if (res.status === 'applied') {
            appliedCount++;
            await database.outbox.delete(res.mutationId);
            await updateEntityStatus(
              database,
              res.entity,
              res.entityId,
              'synced',
              res.serverRecord?.serverVersion,
              res.serverRecord?.updatedAt
            );
          } else if (res.status === 'conflict') {
            conflictCount++;
            await database.outbox.update(res.mutationId, {
              status: 'conflict',
              lastError: res.reason ?? 'Conflict detected',
              serverPayload: res.serverRecord?.data ?? null,
              serverVersion: res.serverRecord?.serverVersion ?? null,
            });
            await updateEntityStatus(
              database,
              res.entity,
              res.entityId,
              'conflict',
              res.serverRecord?.serverVersion
            );
          } else if (res.status === 'rejected') {
            rejectedCount++;
            await database.outbox.update(res.mutationId, {
              status: 'failed',
              lastError: res.reason ?? 'Mutation rejected by server',
            });
            await updateEntityStatus(database, res.entity, res.entityId, 'conflict');
          }
        }
      }
    );

    return {
      total: pendingRecords.length,
      applied: appliedCount,
      conflicts: conflictCount,
      rejected: rejectedCount,
    };
  } catch (error) {
    logger.error('Failed to push mutations to server:', error);
    // On failure, revert syncing records back to pending with retryCount incremented
    await database.transaction('rw', database.outbox, async () => {
      for (const record of pendingRecords) {
        const current = await database.outbox.get(record.mutationId);
        if (current && current.status === 'syncing') {
          await database.outbox.update(record.mutationId, {
            status: 'pending',
            retryCount: (current.retryCount ?? 0) + 1,
            lastError: error instanceof Error ? error.message : 'Network error',
          });
        }
      }
    });
    throw error;
  }
}

/**
 * Resets 'failed' outbox rows back to 'pending' so an explicit Retry or fresh login can re-send them.
 */
export async function requeueFailedMutations(
  database: AttendanceDatabase = db
): Promise<number> {
  const failedRecords = await database.outbox.where('status').equals('failed').toArray();
  if (failedRecords.length === 0) {
    return 0;
  }

  await database.transaction(
    'rw',
    [
      database.outbox,
      database.workers,
      database.sites,
      database.attendance,
      database.advances,
      database.payments,
    ],
    async () => {
      for (const record of failedRecords) {
        await database.outbox.update(record.mutationId, {
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
        });
        await updateEntityStatus(database, record.entity, record.entityId, 'pending');
      }
    }
  );

  return failedRecords.length;
}
