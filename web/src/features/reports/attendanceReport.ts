import type { AttendanceRecord, SiteRecord, WorkerRecord } from '../../db/types';

export type ReportPeriodType = 'daily' | 'weekly' | 'monthly';

export interface WorkerAttendanceSummary {
  workerId: string;
  workerName: string;
  skill: string;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  leaveDays: number;
  payableDays: number;
  otHours: number;
}

export interface SiteAttendanceSummary {
  siteId: string;
  siteName: string;
  workerCount: number;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  leaveDays: number;
  payableDays: number;
  otHours: number;
}

export interface AttendanceReportTotals {
  presentDays: number;
  halfDays: number;
  absentDays: number;
  leaveDays: number;
  payableDays: number;
  otHours: number;
}

export interface AttendanceReport {
  from: string;
  to: string;
  siteId: string | null;
  workerId: string | null;
  byWorker: WorkerAttendanceSummary[];
  bySite: SiteAttendanceSummary[];
  totals: AttendanceReportTotals;
}

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseUtcDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function getPeriodRange(
  periodType: ReportPeriodType,
  anchorDate: string
): { from: string; to: string } {
  const d = parseUtcDate(anchorDate);
  if (periodType === 'daily') {
    const iso = formatUtcDate(d);
    return { from: iso, to: iso };
  }
  if (periodType === 'weekly') {
    // ISO week: Monday (1) to Sunday (7)
    const dayOfWeek = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
    const monday = new Date(d);
    monday.setUTCDate(d.getUTCDate() - (dayOfWeek - 1));
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return { from: formatUtcDate(monday), to: formatUtcDate(sunday) };
  }
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const first = new Date(Date.UTC(y, m, 1));
  const last = new Date(Date.UTC(y, m + 1, 0));
  return { from: formatUtcDate(first), to: formatUtcDate(last) };
}

export function shiftPeriodAnchor(
  periodType: ReportPeriodType,
  anchorDate: string,
  delta: number
): string {
  const d = parseUtcDate(anchorDate);
  if (periodType === 'daily') {
    d.setUTCDate(d.getUTCDate() + delta);
  } else if (periodType === 'weekly') {
    d.setUTCDate(d.getUTCDate() + delta * 7);
  } else {
    d.setUTCMonth(d.getUTCMonth() + delta, 1);
  }
  return formatUtcDate(d);
}

export interface BuildAttendanceReportInput {
  workers: readonly WorkerRecord[];
  sites: readonly SiteRecord[];
  attendance: readonly AttendanceRecord[];
  from: string;
  to: string;
  siteId?: string | null;
  workerId?: string | null;
}

export function buildAttendanceReport({
  workers,
  sites,
  attendance,
  from,
  to,
  siteId = null,
  workerId = null,
}: BuildAttendanceReportInput): AttendanceReport {
  const filtered = attendance.filter(
    (a) =>
      a.deletedAt === null &&
      a.workDate >= from &&
      a.workDate <= to &&
      (!siteId || a.siteId === siteId) &&
      (!workerId || a.workerId === workerId)
  );

  const workerMap = new Map<string, WorkerRecord>();
  for (const w of workers) {
    if (w.deletedAt === null) workerMap.set(w.id, w);
  }

  const siteMap = new Map<string, SiteRecord>();
  for (const s of sites) {
    if (s.deletedAt === null) siteMap.set(s.id, s);
  }

  const workerAcc = new Map<string, WorkerAttendanceSummary>();
  const siteAcc = new Map<string, { summary: SiteAttendanceSummary; workers: Set<string> }>();

  for (const w of workerMap.values()) {
    if (!w.active) continue;
    if (workerId && w.id !== workerId) continue;
    workerAcc.set(w.id, {
      workerId: w.id,
      workerName: w.name,
      skill: w.skill,
      presentDays: 0,
      halfDays: 0,
      absentDays: 0,
      leaveDays: 0,
      payableDays: 0,
      otHours: 0,
    });
  }

  const totals: AttendanceReportTotals = {
    presentDays: 0,
    halfDays: 0,
    absentDays: 0,
    leaveDays: 0,
    payableDays: 0,
    otHours: 0,
  };

  for (const att of filtered) {
    const w = workerMap.get(att.workerId);
    const s = siteMap.get(att.siteId);

    let wEntry = workerAcc.get(att.workerId);
    if (!wEntry) {
      wEntry = {
        workerId: att.workerId,
        workerName: w?.name ?? att.workerId,
        skill: w?.skill ?? '',
        presentDays: 0,
        halfDays: 0,
        absentDays: 0,
        leaveDays: 0,
        payableDays: 0,
        otHours: 0,
      };
      workerAcc.set(att.workerId, wEntry);
    }

    let sBucket = siteAcc.get(att.siteId);
    if (!sBucket) {
      sBucket = {
        summary: {
          siteId: att.siteId,
          siteName: s?.name ?? att.siteId,
          workerCount: 0,
          presentDays: 0,
          halfDays: 0,
          absentDays: 0,
          leaveDays: 0,
          payableDays: 0,
          otHours: 0,
        },
        workers: new Set<string>(),
      };
      siteAcc.set(att.siteId, sBucket);
    }
    sBucket.workers.add(att.workerId);

    const ot = Math.max(0, att.otHours);
    if (att.status === 'PRESENT') {
      wEntry.presentDays++;
      wEntry.payableDays += 1;
      sBucket.summary.presentDays++;
      sBucket.summary.payableDays += 1;
      totals.presentDays++;
      totals.payableDays += 1;
    } else if (att.status === 'HALF_DAY') {
      wEntry.halfDays++;
      wEntry.payableDays += 0.5;
      sBucket.summary.halfDays++;
      sBucket.summary.payableDays += 0.5;
      totals.halfDays++;
      totals.payableDays += 0.5;
    } else if (att.status === 'ABSENT') {
      wEntry.absentDays++;
      sBucket.summary.absentDays++;
      totals.absentDays++;
    } else if (att.status === 'LEAVE') {
      wEntry.leaveDays++;
      sBucket.summary.leaveDays++;
      totals.leaveDays++;
    }

    wEntry.otHours += ot;
    sBucket.summary.otHours += ot;
    totals.otHours += ot;
  }

  const byWorker = Array.from(workerAcc.values()).sort((a, b) =>
    a.workerName.localeCompare(b.workerName)
  );

  const bySite = Array.from(siteAcc.values())
    .map(({ summary, workers: wSet }) => ({
      ...summary,
      workerCount: wSet.size,
    }))
    .sort((a, b) => a.siteName.localeCompare(b.siteName));

  return {
    from,
    to,
    siteId,
    workerId,
    byWorker,
    bySite,
    totals,
  };
}
