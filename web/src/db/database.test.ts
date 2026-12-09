import 'fake-indexeddb/auto';
import { liveQuery } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addAdvanceOffline,
  addPaymentOffline,
  countUnsyncedChanges,
  createDatabase,
  getPendingOutboxMutations,
  getSyncMeta,
  listActiveSites,
  listActiveWorkers,
  listAdvancesByWorker,
  listAttendanceBySiteAndDate,
  listPaymentsByWorker,
  markAllPresentOffline,
  markAttendanceOffline,
  reverseAdvanceOffline,
  saveSiteOffline,
  saveWorkerOffline,
  setSyncMeta,
  softDeleteWorkerOffline,
  type AttendanceDatabase,
} from './index';

describe('Local Dexie database layer (T2-01)', () => {
  let testDb: AttendanceDatabase;

  beforeEach(async () => {
    testDb = createDatabase(`test-db-${crypto.randomUUID()}`);
    await testDb.open();
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('defines all 7 required object stores', () => {
    const storeNames = testDb.tables.map((t) => t.name).sort();
    expect(storeNames).toEqual([
      'advances',
      'attendance',
      'outbox',
      'payments',
      'sites',
      'syncMeta',
      'workers',
    ]);
  });

  it('saves sites and workers with client UUID, updatedAt, pending syncStatus, and outbox entries', async () => {
    const site = await saveSiteOffline({ name: 'Metro Phase 2', location: 'Bhubaneswar' }, testDb);
    const worker = await saveWorkerOffline(
      {
        name: 'Ramesh Kumar',
        phone: '9876543210',
        skill: 'Mason',
        payType: 'DAILY',
        rate: '600.00',
      },
      testDb
    );

    expect(site.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(site.syncStatus).toBe('pending');
    expect(site.updatedAt).toBeTruthy();
    expect(worker.syncStatus).toBe('pending');

    const sites = await listActiveSites(testDb);
    const workers = await listActiveWorkers(testDb);
    expect(sites).toHaveLength(1);
    expect(workers).toHaveLength(1);

    const outbox = await getPendingOutboxMutations(50, testDb);
    expect(outbox).toHaveLength(2);
    expect(outbox.map((m) => m.entity)).toEqual(['site', 'worker']);
  });

  it('soft-deletes workers without removing history and emits delete outbox mutation', async () => {
    const worker = await saveWorkerOffline(
      {
        name: 'Suresh Das',
        phone: '9000000001',
        skill: 'Helper',
        payType: 'DAILY',
        rate: '500.00',
      },
      testDb
    );

    await softDeleteWorkerOffline(worker.id, testDb);

    expect(await listActiveWorkers(testDb)).toHaveLength(0);
    const stored = await testDb.workers.get(worker.id);
    expect(stored?.deletedAt).not.toBeNull();
    expect(stored?.active).toBe(false);

    const outbox = await getPendingOutboxMutations(50, testDb);
    expect(outbox.some((m) => m.op === 'delete' && m.entityId === worker.id)).toBe(true);
  });

  it('marks attendance uniquely per (workerId, siteId, workDate) and supports markAllPresent', async () => {
    const site = await saveSiteOffline({ name: 'Site A', location: 'Cuttack' }, testDb);
    const w1 = await saveWorkerOffline(
      { name: 'Worker 1', phone: '9000000011', skill: 'Mason', payType: 'DAILY', rate: '600.00' },
      testDb
    );
    const w2 = await saveWorkerOffline(
      { name: 'Worker 2', phone: '9000000012', skill: 'Helper', payType: 'DAILY', rate: '450.00' },
      testDb
    );

    await markAllPresentOffline(site.id, '2026-11-28', [w1.id, w2.id], testDb);
    const initial = await listAttendanceBySiteAndDate(site.id, '2026-11-28', testDb);
    expect(initial).toHaveLength(2);
    expect(initial.every((a) => a.status === 'PRESENT')).toBe(true);

    const updated = await markAttendanceOffline(
      {
        workerId: w2.id,
        siteId: site.id,
        workDate: '2026-11-28',
        status: 'HALF_DAY',
        otHours: 1.5,
        note: 'Left early',
      },
      testDb
    );

    const afterUpdate = await listAttendanceBySiteAndDate(site.id, '2026-11-28', testDb);
    expect(afterUpdate).toHaveLength(2);
    const w2Row = afterUpdate.find((a) => a.workerId === w2.id);
    expect(w2Row?.id).toBe(updated.id);
    expect(w2Row?.status).toBe('HALF_DAY');
    expect(w2Row?.otHours).toBe(1.5);
  });

  it('stores append-only advances, payments, syncMeta, and counts unsynced changes', async () => {
    const worker = await saveWorkerOffline(
      { name: 'Anita', phone: '9000000022', skill: 'Fitter', payType: 'DAILY', rate: '650.00' },
      testDb
    );

    const adv = await addAdvanceOffline(
      { workerId: worker.id, amount: '1000.00', advanceDate: '2026-11-28', note: 'Travel' },
      testDb
    );
    await addAdvanceOffline(
      { workerId: worker.id, amount: '0.00', recoveredAmount: '400.00', advanceDate: '2026-11-29', note: 'Cash' },
      testDb
    );
    await reverseAdvanceOffline(adv.id, 'Mistake', '2026-11-30', testDb);
    await expect(reverseAdvanceOffline(adv.id, 'Again', '2026-11-30', testDb)).rejects.toThrow(
      'Advance entry has already been reversed'
    );

    await addPaymentOffline(
      {
        workerId: worker.id,
        paidAmount: '5000.00',
        gross: '5000.00',
        deductions: '0.00',
        net: '5000.00',
        mode: 'CASH',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
      },
      testDb
    );

    expect(await listAdvancesByWorker(worker.id, testDb)).toHaveLength(3);
    expect(await listPaymentsByWorker(worker.id, testDb)).toHaveLength(1);
    expect(await countUnsyncedChanges(testDb)).toBe(5);

    await setSyncMeta('lastCursor', '42', testDb);
    expect(await getSyncMeta('lastCursor', testDb)).toBe('42');
  });

  it('notifies subscribers via liveQuery when records change', async () => {
    const observedCounts: number[] = [];
    const sub = liveQuery(() => listActiveSites(testDb)).subscribe((sites) => {
      observedCounts.push(sites.length);
    });

    await saveSiteOffline({ name: 'Live Site', location: 'Puri' }, testDb);
    await new Promise((resolve) => setTimeout(resolve, 30));

    sub.unsubscribe();
    expect(observedCounts).toContain(1);
  });
});
