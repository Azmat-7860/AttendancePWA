import Dexie, { type EntityTable } from 'dexie';
import type {
  AdvanceRecord,
  AttendanceRecord,
  OutboxRecord,
  PaymentRecord,
  SiteRecord,
  SyncMetaRecord,
  WorkerRecord,
} from './types';

export class AttendanceDatabase extends Dexie {
  workers!: EntityTable<WorkerRecord, 'id'>;
  sites!: EntityTable<SiteRecord, 'id'>;
  attendance!: EntityTable<AttendanceRecord, 'id'>;
  advances!: EntityTable<AdvanceRecord, 'id'>;
  payments!: EntityTable<PaymentRecord, 'id'>;
  outbox!: EntityTable<OutboxRecord, 'mutationId'>;
  syncMeta!: EntityTable<SyncMetaRecord, 'key'>;

  constructor(name = 'attendance-pwa-db') {
    super(name);
    this.version(1).stores({
      workers: 'id, name, active, syncStatus, updatedAt, deletedAt',
      sites: 'id, name, active, syncStatus, updatedAt, deletedAt',
      attendance:
        'id, [workerId+siteId+workDate], [siteId+workDate], workerId, siteId, workDate, syncStatus, updatedAt, deletedAt',
      advances: 'id, workerId, recordedAt, syncStatus, updatedAt, deletedAt',
      payments: 'id, workerId, paidAt, syncStatus, updatedAt, deletedAt',
      outbox: 'mutationId, entity, entityId, status, createdAt, nextRetryAt',
      syncMeta: 'key, updatedAt',
    });
    this.version(2).stores({
      workers: 'id, name, active, siteId, syncStatus, updatedAt, deletedAt',
    });
    this.version(3).stores({
      advances: 'id, workerId, advanceDate, reversesId, syncStatus, updatedAt, deletedAt',
    });
    this.version(4).stores({
      payments: 'id, workerId, paidOn, periodStart, periodEnd, syncStatus, updatedAt, deletedAt',
    });
  }
}

export function createDatabase(name?: string): AttendanceDatabase {
  return new AttendanceDatabase(name);
}

export const db = createDatabase();

export function generateUuid(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  // Fallback for environments without crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function nowIso(): string {
  return new Date().toISOString();
}
