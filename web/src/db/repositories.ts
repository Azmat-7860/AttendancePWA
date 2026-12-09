import { db, generateUuid, nowIso, type AttendanceDatabase } from './database';
import { formatPaise, parsePaise } from '../features/payroll/money';
import { syncEngine } from '../sync/syncEngine';
import type {
  AdvanceRecord,
  AttendanceRecord,
  AttendanceStatus,
  OutboxOp,
  OutboxRecord,
  PayType,
  PaymentRecord,
  SiteRecord,
  SyncEntityType,
  WorkerRecord,
} from './types';

function createOutboxEntry(
  entity: SyncEntityType,
  entityId: string,
  op: OutboxOp,
  baseVersion: number,
  payload: Record<string, unknown>,
  timestamp: string
): OutboxRecord {
  return {
    mutationId: generateUuid(),
    entity,
    entityId,
    op,
    baseVersion,
    payload,
    clientTime: timestamp,
    status: 'pending',
    retryCount: 0,
    nextRetryAt: null,
    lastError: null,
    createdAt: timestamp,
  };
}

function notifySync(database: AttendanceDatabase): void {
  if (database === db) {
    syncEngine.notifyMutation();
  }
}

export async function listActiveSites(database: AttendanceDatabase = db): Promise<SiteRecord[]> {
  const all = await database.sites.toArray();
  return all.filter((s) => s.active && s.deletedAt === null).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listAllSites(database: AttendanceDatabase = db): Promise<SiteRecord[]> {
  const all = await database.sites.toArray();
  return all.filter((s) => s.deletedAt === null).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getSiteById(
  id: string,
  database: AttendanceDatabase = db
): Promise<SiteRecord | undefined> {
  const site = await database.sites.get(id);
  return site && site.deletedAt === null ? site : undefined;
}

export interface SaveSiteInput {
  id?: string;
  name: string;
  location: string;
  active?: boolean;
}

export async function saveSiteOffline(
  input: SaveSiteInput,
  database: AttendanceDatabase = db
): Promise<SiteRecord> {
  const timestamp = nowIso();
  const result = await database.transaction('rw', database.sites, database.outbox, async () => {
    const existing = input.id ? await database.sites.get(input.id) : undefined;
    const id = existing?.id ?? input.id ?? generateUuid();
    const baseVersion = existing?.serverVersion ?? 0;

    const record: SiteRecord = {
      id,
      name: input.name,
      location: input.location,
      active: input.active ?? existing?.active ?? true,
      updatedAt: timestamp,
      syncStatus: 'pending',
      serverVersion: baseVersion,
      deletedAt: null,
    };

    await database.sites.put(record);
    await database.outbox.add(
      createOutboxEntry(
        'site',
        id,
        'upsert',
        baseVersion,
        { name: record.name, address: record.location, location: record.location, active: record.active },
        timestamp
      )
    );
    return record;
  });
  notifySync(database);
  return result;
}

export async function toggleSiteActiveOffline(
  siteId: string,
  active: boolean,
  database: AttendanceDatabase = db
): Promise<SiteRecord | undefined> {
  const timestamp = nowIso();
  const result = await database.transaction('rw', database.sites, database.outbox, async () => {
    const existing = await database.sites.get(siteId);
    if (!existing || existing.deletedAt !== null) {
      return undefined;
    }
    const updated: SiteRecord = {
      ...existing,
      active,
      updatedAt: timestamp,
      syncStatus: 'pending',
    };
    await database.sites.put(updated);
    await database.outbox.add(
      createOutboxEntry(
        'site',
        siteId,
        'upsert',
        existing.serverVersion,
        { name: updated.name, address: updated.location, location: updated.location, active: updated.active },
        timestamp
      )
    );
    return updated;
  });
  notifySync(database);
  return result;
}

export async function listActiveWorkers(database: AttendanceDatabase = db): Promise<WorkerRecord[]> {
  const all = await database.workers.toArray();
  return all.filter((w) => w.active && w.deletedAt === null).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listAllWorkers(database: AttendanceDatabase = db): Promise<WorkerRecord[]> {
  const all = await database.workers.toArray();
  return all.filter((w) => w.deletedAt === null).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getWorkerById(
  id: string,
  database: AttendanceDatabase = db
): Promise<WorkerRecord | undefined> {
  const worker = await database.workers.get(id);
  return worker && worker.deletedAt === null ? worker : undefined;
}

export interface SaveWorkerInput {
  id?: string;
  name: string;
  phone: string;
  skill: string;
  payType: PayType;
  rate: string;
  active?: boolean;
  siteId?: string | null;
}

export async function saveWorkerOffline(
  input: SaveWorkerInput,
  database: AttendanceDatabase = db
): Promise<WorkerRecord> {
  const timestamp = nowIso();
  const result = await database.transaction('rw', database.workers, database.outbox, async () => {
    const existing = input.id ? await database.workers.get(input.id) : undefined;
    const id = existing?.id ?? input.id ?? generateUuid();
    const baseVersion = existing?.serverVersion ?? 0;
    const siteId = input.siteId !== undefined ? input.siteId : (existing?.siteId ?? null);

    const record: WorkerRecord = {
      id,
      name: input.name,
      phone: input.phone,
      skill: input.skill,
      payType: input.payType,
      rate: input.rate,
      active: input.active ?? existing?.active ?? true,
      siteId,
      updatedAt: timestamp,
      syncStatus: 'pending',
      serverVersion: baseVersion,
      deletedAt: null,
    };

    await database.workers.put(record);
    await database.outbox.add(
      createOutboxEntry(
        'worker',
        id,
        'upsert',
        baseVersion,
        {
          name: record.name,
          phone: record.phone,
          skill: record.skill,
          payType: record.payType,
          rate: record.rate,
          active: record.active,
        },
        timestamp
      )
    );

    if (siteId && siteId !== existing?.siteId) {
      await database.outbox.add(
        createOutboxEntry(
          'worker_site',
          generateUuid(),
          'upsert',
          0,
          {
            workerId: id,
            siteId,
            fromDate: timestamp.slice(0, 10),
            toDate: null,
          },
          timestamp
        )
      );
    }

    return record;
  });
  notifySync(database);
  return result;
}

export async function toggleWorkerActiveOffline(
  workerId: string,
  active: boolean,
  database: AttendanceDatabase = db
): Promise<WorkerRecord | undefined> {
  const timestamp = nowIso();
  const result = await database.transaction('rw', database.workers, database.outbox, async () => {
    const existing = await database.workers.get(workerId);
    if (!existing || existing.deletedAt !== null) {
      return undefined;
    }
    const updated: WorkerRecord = {
      ...existing,
      active,
      updatedAt: timestamp,
      syncStatus: 'pending',
    };
    await database.workers.put(updated);
    await database.outbox.add(
      createOutboxEntry(
        'worker',
        workerId,
        'upsert',
        existing.serverVersion,
        {
          name: updated.name,
          phone: updated.phone,
          skill: updated.skill,
          payType: updated.payType,
          rate: updated.rate,
          active: updated.active,
        },
        timestamp
      )
    );
    return updated;
  });
  notifySync(database);
  return result;
}

export async function assignWorkerOffline(
  workerId: string,
  siteId: string | null,
  fromDate?: string,
  database: AttendanceDatabase = db
): Promise<WorkerRecord | undefined> {
  const timestamp = nowIso();
  const result = await database.transaction('rw', database.workers, database.outbox, async () => {
    const existing = await database.workers.get(workerId);
    if (!existing || existing.deletedAt !== null) {
      return undefined;
    }
    const updated: WorkerRecord = {
      ...existing,
      siteId,
      updatedAt: timestamp,
      syncStatus: 'pending',
    };
    await database.workers.put(updated);
    await database.outbox.add(
      createOutboxEntry(
        'worker',
        workerId,
        'upsert',
        existing.serverVersion,
        {
          name: updated.name,
          phone: updated.phone,
          skill: updated.skill,
          payType: updated.payType,
          rate: updated.rate,
          active: updated.active,
        },
        timestamp
      )
    );
    if (siteId) {
      await database.outbox.add(
        createOutboxEntry(
          'worker_site',
          generateUuid(),
          'upsert',
          0,
          {
            workerId,
            siteId,
            fromDate: fromDate ?? timestamp.slice(0, 10),
            toDate: null,
          },
          timestamp
        )
      );
    }
    return updated;
  });
  notifySync(database);
  return result;
}

export async function softDeleteWorkerOffline(
  workerId: string,
  database: AttendanceDatabase = db
): Promise<void> {
  const timestamp = nowIso();
  await database.transaction('rw', database.workers, database.outbox, async () => {
    const existing = await database.workers.get(workerId);
    if (!existing) {
      return;
    }
    const updated: WorkerRecord = {
      ...existing,
      active: false,
      deletedAt: timestamp,
      updatedAt: timestamp,
      syncStatus: 'pending',
    };
    await database.workers.put(updated);
    await database.outbox.add(
      createOutboxEntry('worker', workerId, 'delete', existing.serverVersion, {}, timestamp)
    );
  });
  notifySync(database);
}

export async function listAttendanceBySiteAndDate(
  siteId: string,
  workDate: string,
  database: AttendanceDatabase = db
): Promise<AttendanceRecord[]> {
  const rows = await database.attendance.where('[siteId+workDate]').equals([siteId, workDate]).toArray();
  return rows.filter((r) => r.deletedAt === null);
}

export async function listAttendanceByWorker(
  workerId: string,
  database: AttendanceDatabase = db
): Promise<AttendanceRecord[]> {
  const rows = await database.attendance.where('workerId').equals(workerId).toArray();
  return rows.filter((r) => r.deletedAt === null).sort((a, b) => a.workDate.localeCompare(b.workDate));
}

export async function listAttendanceByWorkerAndMonth(
  workerId: string,
  monthKey: string,
  database: AttendanceDatabase = db
): Promise<AttendanceRecord[]> {
  const all = await database.attendance.where('workerId').equals(workerId).toArray();
  return all
    .filter((r) => r.deletedAt === null && r.workDate.startsWith(monthKey))
    .sort((a, b) => a.workDate.localeCompare(b.workDate));
}

export interface AttendanceMonthlySummary {
  presentCount: number;
  halfDayCount: number;
  absentCount: number;
  leaveCount: number;
  totalOtHours: number;
  payableDays: number;
}

export function calculateMonthlySummary(records: AttendanceRecord[]): AttendanceMonthlySummary {
  let presentCount = 0;
  let halfDayCount = 0;
  let absentCount = 0;
  let leaveCount = 0;
  let totalOtHours = 0;

  for (const r of records) {
    if (r.status === 'PRESENT') presentCount++;
    else if (r.status === 'HALF_DAY') halfDayCount++;
    else if (r.status === 'ABSENT') absentCount++;
    else if (r.status === 'LEAVE') leaveCount++;

    if (r.otHours && r.otHours > 0) {
      totalOtHours += r.otHours;
    }
  }

  const payableDays = presentCount + halfDayCount * 0.5;
  return {
    presentCount,
    halfDayCount,
    absentCount,
    leaveCount,
    totalOtHours,
    payableDays,
  };
}

export async function listAttendanceInRange(
  from: string,
  to: string,
  database: AttendanceDatabase = db
): Promise<AttendanceRecord[]> {
  if (!from || !to || to < from) return [];
  const rows = await database.attendance
    .where('workDate')
    .between(from, to, true, true)
    .toArray();
  return rows.filter((r) => r.deletedAt === null);
}

export interface MarkAttendanceInput {
  workerId: string;
  siteId: string;
  workDate: string;
  status: AttendanceStatus;
  otHours?: number;
  note?: string | null;
}

export async function markAttendanceOffline(
  input: MarkAttendanceInput,
  database: AttendanceDatabase = db
): Promise<AttendanceRecord> {
  const timestamp = nowIso();
  const result = await database.transaction('rw', database.attendance, database.outbox, async () => {
    const existing = await database.attendance
      .where('[workerId+siteId+workDate]')
      .equals([input.workerId, input.siteId, input.workDate])
      .first();

    const id = existing?.id ?? generateUuid();
    const baseVersion = existing?.serverVersion ?? 0;

    const record: AttendanceRecord = {
      id,
      workerId: input.workerId,
      siteId: input.siteId,
      workDate: input.workDate,
      status: input.status,
      otHours: input.otHours ?? existing?.otHours ?? 0,
      note: input.note !== undefined ? input.note : (existing?.note ?? null),
      updatedAt: timestamp,
      syncStatus: 'pending',
      serverVersion: baseVersion,
      deletedAt: null,
    };

    await database.attendance.put(record);
    await database.outbox.add(
      createOutboxEntry(
        'attendance',
        id,
        'upsert',
        baseVersion,
        {
          workerId: record.workerId,
          siteId: record.siteId,
          workDate: record.workDate,
          status: record.status,
          otHours: record.otHours,
          note: record.note,
        },
        timestamp
      )
    );
    return record;
  });
  notifySync(database);
  return result;
}

export async function markAllPresentOffline(
  siteId: string,
  workDate: string,
  workerIds: string[],
  database: AttendanceDatabase = db
): Promise<AttendanceRecord[]> {
  const timestamp = nowIso();
  const results = await database.transaction('rw', database.attendance, database.outbox, async () => {
    const results: AttendanceRecord[] = [];
    for (const workerId of workerIds) {
      const existing = await database.attendance
        .where('[workerId+siteId+workDate]')
        .equals([workerId, siteId, workDate])
        .first();

      const id = existing?.id ?? generateUuid();
      const baseVersion = existing?.serverVersion ?? 0;

      const record: AttendanceRecord = {
        id,
        workerId,
        siteId,
        workDate,
        status: 'PRESENT',
        otHours: existing?.otHours ?? 0,
        note: existing?.note ?? null,
        updatedAt: timestamp,
        syncStatus: 'pending',
        serverVersion: baseVersion,
        deletedAt: null,
      };

      await database.attendance.put(record);
      await database.outbox.add(
        createOutboxEntry(
          'attendance',
          id,
          'upsert',
          baseVersion,
          {
            workerId: record.workerId,
            siteId: record.siteId,
            workDate: record.workDate,
            status: record.status,
            otHours: record.otHours,
            note: record.note,
          },
          timestamp
        )
      );
      results.push(record);
    }
    return results;
  });
  notifySync(database);
  return results;
}

export async function listAllAdvances(
  database: AttendanceDatabase = db
): Promise<AdvanceRecord[]> {
  const rows = await database.advances.toArray();
  return rows
    .filter((r) => r.deletedAt === null)
    .sort((a, b) => b.advanceDate.localeCompare(a.advanceDate) || b.updatedAt.localeCompare(a.updatedAt));
}

export async function listAdvancesByWorker(
  workerId: string,
  database: AttendanceDatabase = db
): Promise<AdvanceRecord[]> {
  const rows = await database.advances.where('workerId').equals(workerId).toArray();
  return rows
    .filter((r) => r.deletedAt === null)
    .sort((a, b) => b.advanceDate.localeCompare(a.advanceDate) || b.updatedAt.localeCompare(a.updatedAt));
}

export interface AddAdvanceInput {
  workerId: string;
  amount: string;
  advanceDate: string;
  note?: string | null;
  recoveredAmount?: string;
  reversesId?: string | null;
}

export async function addAdvanceOffline(
  input: AddAdvanceInput,
  database: AttendanceDatabase = db
): Promise<AdvanceRecord> {
  const timestamp = nowIso();
  const id = generateUuid();
  const record: AdvanceRecord = {
    id,
    workerId: input.workerId,
    amount: input.amount,
    advanceDate: input.advanceDate,
    note: input.note ?? null,
    recoveredAmount: input.recoveredAmount ?? '0.00',
    reversesId: input.reversesId ?? null,
    updatedAt: timestamp,
    syncStatus: 'pending',
    serverVersion: 0,
    deletedAt: null,
  };

  await database.transaction('rw', database.advances, database.outbox, async () => {
    await database.advances.add(record);
    await database.outbox.add(
      createOutboxEntry(
        'advance',
        id,
        'upsert',
        0,
        {
          workerId: record.workerId,
          amount: record.amount,
          advanceDate: record.advanceDate,
          note: record.note,
          recoveredAmount: record.recoveredAmount,
          reversesId: record.reversesId,
        },
        timestamp
      )
    );
  });
  notifySync(database);
  return record;
}

export async function reverseAdvanceOffline(
  advanceId: string,
  note?: string | null,
  advanceDate?: string,
  database: AttendanceDatabase = db
): Promise<AdvanceRecord> {
  const existing = await database.advances.get(advanceId);
  if (!existing || existing.deletedAt !== null) {
    throw new Error('Advance entry not found');
  }
  if (existing.reversesId !== null) {
    throw new Error('Cannot reverse a reversing entry');
  }
  const existingReversal = await database.advances
    .where('reversesId')
    .equals(advanceId)
    .filter((r) => r.deletedAt === null)
    .first();
  if (existingReversal) {
    throw new Error('Advance entry has already been reversed');
  }

  const negatedAmount = formatPaise(-parsePaise(existing.amount));
  const negatedRecovered = formatPaise(-parsePaise(existing.recoveredAmount));

  return addAdvanceOffline(
    {
      workerId: existing.workerId,
      amount: negatedAmount,
      advanceDate: advanceDate ?? nowIso().slice(0, 10),
      note: note ?? existing.note ?? null,
      recoveredAmount: negatedRecovered,
      reversesId: advanceId,
    },
    database
  );
}

export async function listAllPayments(
  database: AttendanceDatabase = db
): Promise<PaymentRecord[]> {
  const rows = await database.payments.toArray();
  return rows
    .filter((r) => r.deletedAt === null)
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.updatedAt.localeCompare(a.updatedAt));
}

export async function listPaymentsByWorker(
  workerId: string,
  database: AttendanceDatabase = db
): Promise<PaymentRecord[]> {
  const rows = await database.payments.where('workerId').equals(workerId).toArray();
  return rows
    .filter((r) => r.deletedAt === null)
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.updatedAt.localeCompare(a.updatedAt));
}

export interface AddPaymentInput {
  workerId: string;
  periodStart: string;
  periodEnd: string;
  gross?: string;
  deductions?: string;
  net?: string;
  paidAmount: string;
  paidOn?: string;
  mode: string;
}

export async function addPaymentOffline(
  input: AddPaymentInput,
  database: AttendanceDatabase = db
): Promise<PaymentRecord> {
  const timestamp = nowIso();
  const id = generateUuid();
  const record: PaymentRecord = {
    id,
    workerId: input.workerId,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    gross: input.gross ?? '0.00',
    deductions: input.deductions ?? '0.00',
    net: input.net ?? '0.00',
    paidAmount: input.paidAmount,
    paidOn: input.paidOn ?? timestamp,
    mode: input.mode,
    updatedAt: timestamp,
    syncStatus: 'pending',
    serverVersion: 0,
    deletedAt: null,
  };

  await database.transaction('rw', database.payments, database.outbox, async () => {
    await database.payments.add(record);
    await database.outbox.add(
      createOutboxEntry(
        'payment',
        id,
        'upsert',
        0,
        {
          workerId: record.workerId,
          periodStart: record.periodStart,
          periodEnd: record.periodEnd,
          gross: record.gross,
          deductions: record.deductions,
          net: record.net,
          paidAmount: record.paidAmount,
          paidOn: record.paidOn,
          mode: record.mode,
        },
        timestamp
      )
    );
  });
  notifySync(database);
  return record;
}

export async function getPendingOutboxMutations(
  limit = 50,
  database: AttendanceDatabase = db
): Promise<OutboxRecord[]> {
  const pending = await database.outbox.where('status').equals('pending').sortBy('createdAt');
  return pending.slice(0, limit);
}

export async function countUnsyncedChanges(database: AttendanceDatabase = db): Promise<number> {
  return database.outbox.where('status').anyOf(['pending', 'syncing', 'failed', 'conflict']).count();
}

export async function getSyncMeta(
  key: string,
  database: AttendanceDatabase = db
): Promise<string | undefined> {
  const entry = await database.syncMeta.get(key);
  return entry?.value;
}

export async function setSyncMeta(
  key: string,
  value: string,
  database: AttendanceDatabase = db
): Promise<void> {
  await database.syncMeta.put({ key, value, updatedAt: nowIso() });
}
