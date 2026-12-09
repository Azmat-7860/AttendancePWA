import type { AdvanceRecord, AttendanceRecord, WorkerRecord } from '../../db/types';
import { formatPaise, parsePaise } from './money';
import { calculatePayroll, type PayrollInput } from './payroll';

export interface WorkerPayrollLine {
  workerId: string;
  workerName: string;
  skill: string;
  payType: WorkerRecord['payType'];
  rate: string;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  leaveDays: number;
  otHours: number;
  gross: string;
  advancesRecovered: string;
  net: string;
  outstandingAdvance: string;
}

export interface PayrollTotals {
  presentDays: number;
  halfDays: number;
  otHours: number;
  gross: string;
  advancesRecovered: string;
  net: string;
  outstandingAdvances: string;
}

export interface PayrollReport {
  from: string;
  to: string;
  siteId: string | null;
  workers: WorkerPayrollLine[];
  totals: PayrollTotals;
}

export interface BuildPayrollReportInput {
  workers: readonly WorkerRecord[];
  attendance: readonly AttendanceRecord[];
  advances: readonly AdvanceRecord[];
  from: string;
  to: string;
  siteId?: string | null;
  standardHours?: number;
  otMultiplier?: number;
}

function resolveCalendarDaysInMonth(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  if (fy === ty && fm === tm) {
    return new Date(fy, fm, 0).getDate();
  }
  const start = Date.UTC(fy, fm - 1, fd);
  const end = Date.UTC(ty, tm - 1, td);
  return Math.max(1, Math.floor((end - start) / 86_400_000) + 1);
}

/**
 * Aggregates attendance and advance recoveries from IndexedDB over [from, to]
 * and calculates per-worker and total payroll matching the backend report endpoint.
 */
export function buildPayrollReport({
  workers,
  attendance,
  advances,
  from,
  to,
  siteId = null,
  standardHours = 8,
  otMultiplier = 1.5,
}: BuildPayrollReportInput): PayrollReport {
  if (!from || !to || to < from) {
    return {
      from,
      to,
      siteId,
      workers: [],
      totals: {
        presentDays: 0,
        halfDays: 0,
        otHours: 0,
        gross: '0.00',
        advancesRecovered: '0.00',
        net: '0.00',
        outstandingAdvances: '0.00',
      },
    };
  }

  const attendanceByWorker = new Map<string, AttendanceRecord[]>();
  for (const att of attendance) {
    if (att.deletedAt !== null) continue;
    if (att.workDate < from || att.workDate > to) continue;
    if (siteId && att.siteId !== siteId) continue;
    const list = attendanceByWorker.get(att.workerId);
    if (list) {
      list.push(att);
    } else {
      attendanceByWorker.set(att.workerId, [att]);
    }
  }

  const advancedPaiseByWorker = new Map<string, bigint>();
  const recoveredPaiseByWorker = new Map<string, bigint>();
  const outstandingPaiseByWorker = new Map<string, bigint>();
  for (const adv of advances) {
    if (adv.deletedAt !== null) continue;
    const amt = parsePaise(adv.amount || '0.00');
    const rec = parsePaise(adv.recoveredAmount || '0.00');
    outstandingPaiseByWorker.set(
      adv.workerId,
      (outstandingPaiseByWorker.get(adv.workerId) ?? 0n) + (amt - rec)
    );
    if (adv.advanceDate < from || adv.advanceDate > to) continue;
    advancedPaiseByWorker.set(
      adv.workerId,
      (advancedPaiseByWorker.get(adv.workerId) ?? 0n) + amt
    );
    recoveredPaiseByWorker.set(
      adv.workerId,
      (recoveredPaiseByWorker.get(adv.workerId) ?? 0n) + rec
    );
  }

  const calendarDays = resolveCalendarDaysInMonth(from, to);
  const sortedWorkers = [...workers]
    .filter((w) => w.deletedAt === null)
    .sort((a, b) => a.name.localeCompare(b.name));

  const lines: WorkerPayrollLine[] = [];
  let totalPresent = 0;
  let totalHalf = 0;
  let totalOtHours = 0;
  let totalGrossPaise = 0n;
  let totalRecoveredPaise = 0n;
  let totalNetPaise = 0n;
  let totalOutstandingPaise = 0n;

  for (const worker of sortedWorkers) {
    const workerAtt = attendanceByWorker.get(worker.id) ?? [];
    const periodAdvancedPaise = advancedPaiseByWorker.get(worker.id) ?? 0n;
    const periodRecoveredPaise = recoveredPaiseByWorker.get(worker.id) ?? 0n;
    const rawDeductedPaise =
      periodAdvancedPaise > 0n
        ? periodAdvancedPaise > periodRecoveredPaise
          ? periodAdvancedPaise - periodRecoveredPaise
          : 0n
        : periodRecoveredPaise;
    const workerOutstandingPaise = outstandingPaiseByWorker.get(worker.id) ?? 0n;

    if (
      !worker.active &&
      workerAtt.length === 0 &&
      rawDeductedPaise === 0n &&
      workerOutstandingPaise === 0n
    ) {
      continue;
    }

    let presentDays = 0;
    let halfDays = 0;
    let absentDays = 0;
    let leaveDays = 0;
    let otHours = 0;

    for (const att of workerAtt) {
      if (att.status === 'PRESENT') presentDays++;
      else if (att.status === 'HALF_DAY') halfDays++;
      else if (att.status === 'ABSENT') absentDays++;
      else if (att.status === 'LEAVE') leaveDays++;
      otHours += Math.max(0, att.otHours);
    }

    const clampedRecoveredPaise = rawDeductedPaise > 0n ? rawDeductedPaise : 0n;
    const advancesRecovered = formatPaise(clampedRecoveredPaise);

    const input: PayrollInput = {
      payType: worker.payType,
      dailyWage: worker.payType === 'DAILY' ? worker.rate : undefined,
      hourlyRate: worker.payType === 'HOURLY' ? worker.rate : undefined,
      monthlySalary: worker.payType === 'MONTHLY' ? worker.rate : undefined,
      calendarDaysInMonth: worker.payType === 'MONTHLY' ? calendarDays : undefined,
      standardHours,
      otMultiplier,
      presentDays,
      halfDays,
      absentDays,
      leaveDays,
      otHours,
      advancesRecovered,
    };

    const result = calculatePayroll(input);

    lines.push({
      workerId: worker.id,
      workerName: worker.name,
      skill: worker.skill,
      payType: worker.payType,
      rate: worker.rate,
      presentDays,
      halfDays,
      absentDays,
      leaveDays,
      otHours: result.otHours,
      gross: result.gross,
      advancesRecovered: result.advancesRecovered,
      net: result.net,
      outstandingAdvance: formatPaise(workerOutstandingPaise),
    });

    totalPresent += presentDays;
    totalHalf += halfDays;
    totalOtHours += result.otHours;
    totalGrossPaise += result.grossPaise;
    totalRecoveredPaise += result.advancesRecoveredPaise;
    totalNetPaise += result.netPaise;
    totalOutstandingPaise += workerOutstandingPaise;
  }

  return {
    from,
    to,
    siteId,
    workers: lines,
    totals: {
      presentDays: totalPresent,
      halfDays: totalHalf,
      otHours: Number(totalOtHours.toFixed(2)),
      gross: formatPaise(totalGrossPaise),
      advancesRecovered: formatPaise(totalRecoveredPaise),
      net: formatPaise(totalNetPaise),
      outstandingAdvances: formatPaise(totalOutstandingPaise),
    },
  };
}
