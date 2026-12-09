import { describe, expect, it } from 'vitest';
import type { AdvanceRecord, AttendanceRecord, WorkerRecord } from '../../db/types';
import { buildPayrollReport } from './payrollReport';

const baseMeta = {
  updatedAt: '2026-11-01T10:00:00Z',
  syncStatus: 'synced' as const,
  serverVersion: 1,
  deletedAt: null,
};

describe('payrollReport (T3-04)', () => {
  it('computes per-worker days, OT, gross, advances recovered, net, and totals matching server', () => {
    const workers: WorkerRecord[] = [
      {
        ...baseMeta,
        id: 'w-1',
        name: 'Ramesh',
        phone: '9999999999',
        skill: 'Mason',
        payType: 'DAILY',
        rate: '600.00',
        active: true,
      },
      {
        ...baseMeta,
        id: 'w-2',
        name: 'Sita',
        phone: '8888888888',
        skill: 'Helper',
        payType: 'DAILY',
        rate: '500.00',
        active: true,
      },
    ];

    const attendance: AttendanceRecord[] = [
      {
        ...baseMeta,
        id: 'att-1',
        workerId: 'w-1',
        siteId: 's-1',
        workDate: '2026-11-02',
        status: 'PRESENT',
        otHours: 2,
        note: null,
      },
      {
        ...baseMeta,
        id: 'att-2',
        workerId: 'w-1',
        siteId: 's-1',
        workDate: '2026-11-03',
        status: 'HALF_DAY',
        otHours: 0,
        note: null,
      },
      {
        ...baseMeta,
        id: 'att-3',
        workerId: 'w-2',
        siteId: 's-2',
        workDate: '2026-11-02',
        status: 'PRESENT',
        otHours: 0,
        note: null,
      },
      {
        ...baseMeta,
        id: 'att-outside',
        workerId: 'w-2',
        siteId: 's-2',
        workDate: '2026-10-31',
        status: 'PRESENT',
        otHours: 0,
        note: null,
      },
    ];

    const advances: AdvanceRecord[] = [
      {
        ...baseMeta,
        id: 'adv-1',
        workerId: 'w-1',
        amount: '0.00',
        recoveredAmount: '200.00',
        advanceDate: '2026-11-10',
        note: 'Cash recovery',
        reversesId: null,
      },
    ];

    const report = buildPayrollReport({
      workers,
      attendance,
      advances,
      from: '2026-11-01',
      to: '2026-11-30',
    });

    expect(report.workers).toHaveLength(2);
    expect(report.workers[0]).toMatchObject({
      workerName: 'Ramesh',
      presentDays: 1,
      halfDays: 1,
      otHours: 2,
      gross: '1125.00',
      advancesRecovered: '200.00',
      net: '925.00',
    });
    expect(report.workers[1]).toMatchObject({
      workerName: 'Sita',
      presentDays: 1,
      gross: '500.00',
      advancesRecovered: '0.00',
      net: '500.00',
    });
    expect(report.totals).toEqual({
      presentDays: 2,
      halfDays: 1,
      otHours: 2,
      gross: '1625.00',
      advancesRecovered: '200.00',
      net: '1425.00',
      outstandingAdvances: '-200.00',
    });
  });

  it('filters attendance by siteId and handles MONTHLY worker proration', () => {
    const workers: WorkerRecord[] = [
      {
        ...baseMeta,
        id: 'w-m',
        name: 'Mohan',
        phone: '7777777777',
        skill: 'Supervisor',
        payType: 'MONTHLY',
        rate: '15000.00',
        active: true,
      },
    ];

    const attendance: AttendanceRecord[] = [
      {
        ...baseMeta,
        id: 'a-1',
        workerId: 'w-m',
        siteId: 'site-a',
        workDate: '2026-11-01',
        status: 'PRESENT',
        otHours: 0,
        note: null,
      },
      {
        ...baseMeta,
        id: 'a-2',
        workerId: 'w-m',
        siteId: 'site-b',
        workDate: '2026-11-02',
        status: 'PRESENT',
        otHours: 0,
        note: null,
      },
    ];

    const report = buildPayrollReport({
      workers,
      attendance,
      advances: [],
      from: '2026-11-01',
      to: '2026-11-30',
      siteId: 'site-a',
    });

    // November has 30 days: 15000 / 30 * 1 = 500.00
    expect(report.workers[0].presentDays).toBe(1);
    expect(report.workers[0].gross).toBe('500.00');
  });

  it('deducts advances given in the period from net pay (net of cash recoveries)', () => {
    const workers: WorkerRecord[] = [
      {
        ...baseMeta,
        id: 'w-1',
        name: 'Ramesh',
        phone: '9999999999',
        skill: 'Mason',
        payType: 'DAILY',
        rate: '600.00',
        active: true,
      },
    ];
    const attendance: AttendanceRecord[] = [
      {
        ...baseMeta,
        id: 'a-1',
        workerId: 'w-1',
        siteId: 's-1',
        workDate: '2026-11-05',
        status: 'PRESENT',
        otHours: 0,
        note: null,
      },
    ];
    const advances: AdvanceRecord[] = [
      {
        ...baseMeta,
        id: 'adv-1',
        workerId: 'w-1',
        amount: '250.00',
        recoveredAmount: '0.00',
        advanceDate: '2026-11-05',
        note: 'Cash advance',
        reversesId: null,
      },
    ];

    const report = buildPayrollReport({
      workers,
      attendance,
      advances,
      from: '2026-11-01',
      to: '2026-11-30',
    });

    expect(report.workers[0].gross).toBe('600.00');
    expect(report.workers[0].advancesRecovered).toBe('250.00');
    expect(report.workers[0].net).toBe('350.00');
    expect(report.workers[0].outstandingAdvance).toBe('250.00');
  });
});
