import { describe, expect, it } from 'vitest';
import type { AttendanceRecord, SiteRecord, WorkerRecord } from '../../db/types';
import { buildAttendanceReport, getPeriodRange, shiftPeriodAnchor } from './attendanceReport';

const meta = {
  updatedAt: '2026-11-10T10:00:00Z',
  syncStatus: 'synced' as const,
  serverVersion: 1,
  deletedAt: null,
};

describe('attendanceReport (T3-07)', () => {
  it('computes daily, weekly, and monthly period ranges and shifts accurately', () => {
    expect(getPeriodRange('daily', '2026-11-18')).toEqual({
      from: '2026-11-18',
      to: '2026-11-18',
    });
    // 2026-11-18 is Wednesday -> Mon 2026-11-16 to Sun 2026-11-22
    expect(getPeriodRange('weekly', '2026-11-18')).toEqual({
      from: '2026-11-16',
      to: '2026-11-22',
    });
    expect(getPeriodRange('monthly', '2026-11-18')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });

    expect(shiftPeriodAnchor('daily', '2026-11-18', -1)).toBe('2026-11-17');
    expect(shiftPeriodAnchor('weekly', '2026-11-18', 1)).toBe('2026-11-25');
    expect(shiftPeriodAnchor('monthly', '2026-11-18', 1)).toBe('2026-12-01');
  });

  it('aggregates per-worker, per-site, and overall attendance summaries offline', () => {
    const sites: SiteRecord[] = [
      { ...meta, id: 's-1', name: 'Metro Site', location: 'Cuttack', active: true },
      { ...meta, id: 's-2', name: 'Bridge Site', location: 'Puri', active: true },
    ];
    const workers: WorkerRecord[] = [
      {
        ...meta,
        id: 'w-1',
        name: 'Ramesh',
        phone: '9999999999',
        skill: 'Mason',
        payType: 'DAILY',
        rate: '600.00',
        active: true,
      },
      {
        ...meta,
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
      { ...meta, id: 'a-1', workerId: 'w-1', siteId: 's-1', workDate: '2026-11-16', status: 'PRESENT', otHours: 2, note: null },
      { ...meta, id: 'a-2', workerId: 'w-1', siteId: 's-1', workDate: '2026-11-17', status: 'HALF_DAY', otHours: 0, note: null },
      { ...meta, id: 'a-3', workerId: 'w-2', siteId: 's-2', workDate: '2026-11-16', status: 'ABSENT', otHours: 0, note: null },
      { ...meta, id: 'a-4', workerId: 'w-2', siteId: 's-2', workDate: '2026-11-17', status: 'LEAVE', otHours: 0, note: null },
    ];

    const report = buildAttendanceReport({
      workers,
      sites,
      attendance,
      from: '2026-11-16',
      to: '2026-11-22',
    });

    expect(report.byWorker).toHaveLength(2);
    expect(report.byWorker[0]).toMatchObject({
      workerName: 'Ramesh',
      presentDays: 1,
      halfDays: 1,
      payableDays: 1.5,
      otHours: 2,
    });
    expect(report.byWorker[1]).toMatchObject({
      workerName: 'Sita',
      absentDays: 1,
      leaveDays: 1,
      payableDays: 0,
    });

    expect(report.bySite).toHaveLength(2);
    expect(report.bySite[0]).toMatchObject({
      siteName: 'Bridge Site',
      workerCount: 1,
      absentDays: 1,
      leaveDays: 1,
    });
    expect(report.bySite[1]).toMatchObject({
      siteName: 'Metro Site',
      workerCount: 1,
      presentDays: 1,
      halfDays: 1,
      otHours: 2,
    });

    expect(report.totals).toEqual({
      presentDays: 1,
      halfDays: 1,
      absentDays: 1,
      leaveDays: 1,
      payableDays: 1.5,
      otHours: 2,
    });
  });
});
