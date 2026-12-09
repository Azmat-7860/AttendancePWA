import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileText,
  IndianRupee,
  Lock,
  LockOpen,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import {
  useAllAdvances,
  useAllPayments,
  useAllSites,
  useAllWorkers,
  useAttendanceInRange,
} from '../../db/hooks';
import { summarizeWorkerPayments } from '../payments/paymentCalculations';
import { payrollPeriodApiClient, type PayrollPeriodDto } from './payrollPeriodApi';
import { buildPayrollReport } from './payrollReport';

function getMonthRange(year: number, monthIndex: number): { from: string; to: string } {
  const m = String(monthIndex + 1).padStart(2, '0');
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return {
    from: `${year}-${m}-01`,
    to: `${year}-${m}-${String(lastDay).padStart(2, '0')}`,
  };
}

function shiftMonthRange(from: string, delta: number): { from: string; to: string } {
  const [y, m] = from.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return getMonthRange(d.getFullYear(), d.getMonth());
}

export const PayrollScreen: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isOwner = user?.role === 'OWNER';

  const initialRange = useMemo(() => {
    const now = new Date();
    return getMonthRange(now.getFullYear(), now.getMonth());
  }, []);

  const [fromDate, setFromDate] = useState(initialRange.from);
  const [toDate, setToDate] = useState(initialRange.to);
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [periods, setPeriods] = useState<PayrollPeriodDto[]>([]);
  const [isTogglingLock, setIsTogglingLock] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    payrollPeriodApiClient
      .listPeriods()
      .then((list) => {
        if (!cancelled) setPeriods(list);
      })
      .catch(() => {
        // Offline or unauthenticated in local preview: leave periods empty
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const matchingPeriod = useMemo(() => {
    const exact = periods.find(
      (p) => p.startDate === fromDate && p.endDate === toDate
    );
    if (exact) return exact;
    return periods.find(
      (p) => p.status === 'LOCKED' && p.startDate <= toDate && p.endDate >= fromDate
    );
  }, [periods, fromDate, toDate]);

  const isPeriodLocked = matchingPeriod?.status === 'LOCKED';

  const handleTogglePeriodLock = async () => {
    if (!isOwner || isTogglingLock) return;
    setIsTogglingLock(true);
    setLockError(null);
    try {
      let updated: PayrollPeriodDto;
      if (isPeriodLocked && matchingPeriod) {
        updated = await payrollPeriodApiClient.unlockPeriod(matchingPeriod.id);
      } else if (matchingPeriod) {
        updated = await payrollPeriodApiClient.lockPeriod(matchingPeriod.id);
      } else {
        const created = await payrollPeriodApiClient.createPeriod(fromDate, toDate);
        updated = await payrollPeriodApiClient.lockPeriod(created.id);
      }
      setPeriods((prev) => {
        const idx = prev.findIndex((p) => p.id === updated.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = updated;
          return next;
        }
        return [updated, ...prev];
      });
    } catch {
      setLockError(t('payroll.lockError'));
    } finally {
      setIsTogglingLock(false);
    }
  };

  const workers = useAllWorkers();
  const sites = useAllSites();
  const advances = useAllAdvances();
  const payments = useAllPayments();
  const attendance = useAttendanceInRange(fromDate, toDate);

  const report = useMemo(
    () =>
      buildPayrollReport({
        workers,
        attendance,
        advances,
        from: fromDate,
        to: toDate,
        siteId: selectedSiteId || null,
      }),
    [workers, attendance, advances, fromDate, toDate, selectedSiteId]
  );

  const monthLabel = useMemo(() => {
    const [y, m] = fromDate.split('-').map(Number);
    if (!y || !m) return `${fromDate} – ${toDate}`;
    return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(
      new Date(y, m - 1, 1)
    );
  }, [fromDate, toDate]);

  const handleShiftMonth = (delta: number) => {
    const next = shiftMonthRange(fromDate, delta);
    setFromDate(next.from);
    setToDate(next.to);
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Header & Period Picker */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-steel-900 tracking-wide uppercase flex items-center">
              <IndianRupee className="w-6 h-6 mr-2 text-brand-600" />
              {t('payroll.title')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('payroll.subtitle')}</p>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <span
              className={`inline-flex items-center text-xs font-bold px-2.5 py-1 rounded-full border ${
                isPeriodLocked
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {isPeriodLocked ? (
                <Lock className="w-3.5 h-3.5 mr-1" />
              ) : (
                <LockOpen className="w-3.5 h-3.5 mr-1" />
              )}
              {isPeriodLocked ? t('payroll.periodLocked') : t('payroll.periodOpen')}
            </span>

            {isOwner && (
              <button
                type="button"
                onClick={handleTogglePeriodLock}
                disabled={isTogglingLock}
                className={`inline-flex items-center justify-center px-3.5 py-2 text-xs font-bold rounded-xl min-h-[48px] transition-colors ${
                  isPeriodLocked
                    ? 'bg-slate-100 hover:bg-slate-200 text-steel-900 border border-slate-300'
                    : 'bg-steel-800 hover:bg-steel-900 text-white'
                }`}
              >
                {isPeriodLocked ? (
                  <LockOpen className="w-4 h-4 mr-1.5" />
                ) : (
                  <Lock className="w-4 h-4 mr-1.5" />
                )}
                <span>
                  {isTogglingLock
                    ? t('payroll.locking')
                    : isPeriodLocked
                      ? t('payroll.unlockPeriod')
                      : t('payroll.lockPeriod')}
                </span>
              </button>
            )}

            <Link
              to="/reports"
              className="inline-flex items-center justify-center px-3.5 py-2 text-xs font-bold rounded-xl min-h-[48px] bg-white border border-slate-200 hover:bg-slate-50 text-steel-900"
            >
              <FileText className="w-4 h-4 mr-1.5 text-brand-600" />
              <span>{t('nav.reports')}</span>
            </Link>
          </div>
        </div>
        <div className="text-[11px] text-slate-500">{t('payroll.offlineNote')}</div>
        {lockError && (
          <div className="p-2.5 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs">
            {lockError}
          </div>
        )}

        {/* Month Stepper */}
        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-1.5">
          <button
            type="button"
            onClick={() => handleShiftMonth(-1)}
            aria-label={t('payroll.previousMonth')}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-lg hover:bg-white text-slate-700"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-sm font-bold text-steel-900">{monthLabel}</span>
          <button
            type="button"
            onClick={() => handleShiftMonth(1)}
            aria-label={t('payroll.nextMonth')}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-lg hover:bg-white text-slate-700"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Date Range & Site Filter */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="payrollFromDate"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {t('payroll.fromDate')}
            </label>
            <input
              id="payrollFromDate"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
            />
          </div>

          <div>
            <label
              htmlFor="payrollToDate"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {t('payroll.toDate')}
            </label>
            <input
              id="payrollToDate"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
            />
          </div>

          <div>
            <label
              htmlFor="payrollSiteFilter"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {t('payroll.siteFilter')}
            </label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="payrollSiteFilter"
                value={selectedSiteId}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="w-full text-sm pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
              >
                <option value="">{t('payroll.allSites')}</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Period Totals */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            {t('payroll.totalDaysOt')}
          </div>
          <div className="text-base sm:text-lg font-extrabold text-steel-900 tabular-nums mt-1">
            {t('payroll.daysShort', {
              present: report.totals.presentDays,
              half: report.totals.halfDays,
            })}
          </div>
          <div className="text-xs font-semibold text-slate-500 tabular-nums">
            {t('payroll.otShort', { hours: report.totals.otHours })}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            {t('payroll.totalGross')}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-steel-900 tabular-nums mt-1">
            ₹{report.totals.gross}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            {t('payroll.totalRecovered')}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-amber-700 tabular-nums mt-1">
            ₹{report.totals.advancesRecovered}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            {t('payroll.totalNet')}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-brand-700 tabular-nums mt-1">
            ₹{report.totals.net}
          </div>
        </div>
      </div>

      {/* Per-Worker Breakdown */}
      {report.workers.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 text-slate-500 text-sm">
          <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
          {t('payroll.noWorkers')}
        </div>
      ) : (
        <div className="space-y-3">
          {report.workers.map((line) => {
            const workerPayments = payments.filter((p) => p.workerId === line.workerId);
            const paymentSummary = summarizeWorkerPayments(
              workerPayments,
              line.net,
              fromDate,
              toDate
            );

            return (
              <div
                key={line.workerId}
                className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4"
              >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-steel-900 text-base">{line.workerName}</h3>
                  <p className="text-xs text-slate-500">
                    {line.skill} · ₹{line.rate} ({line.payType})
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase">
                    {t('payroll.netPay')}
                  </div>
                  <div className="text-lg font-extrabold text-brand-700 tabular-nums">
                    ₹{line.net}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 mt-3 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                    {t('payroll.presentDays')} / {t('payroll.halfDays')}
                  </span>
                  <span className="font-bold text-steel-900 tabular-nums">
                    {t('payroll.daysShort', {
                      present: line.presentDays,
                      half: line.halfDays,
                    })}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                    {t('payroll.overtime')}
                  </span>
                  <span className="font-bold text-steel-900 tabular-nums">
                    {line.otHours}h
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                    {t('payroll.gross')}
                  </span>
                  <span className="font-bold text-steel-900 tabular-nums">
                    ₹{line.gross}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                    {t('payroll.recovered')}
                  </span>
                  <span className="font-bold text-amber-700 tabular-nums">
                    ₹{line.advancesRecovered}
                  </span>
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center flex-wrap gap-1.5">
                  {line.outstandingAdvance !== '0.00' && (
                    <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                      {t('payroll.outstandingAdvance', { amount: line.outstandingAdvance })}
                    </span>
                  )}
                  <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-steel-900 tabular-nums">
                    {t('payroll.paidAndBalance', {
                      paid: paymentSummary.totalPaid,
                      balance: paymentSummary.pendingBalance,
                    })}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    to={`/attendance/history?workerId=${line.workerId}`}
                    className="text-[11px] font-semibold min-h-[48px] px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1"
                  >
                    <Calendar className="w-3.5 h-3.5 text-brand-600" />
                    <span>{t('workers.historyButton')}</span>
                  </Link>
                  <Link
                    to={`/advances/${line.workerId}`}
                    className="text-[11px] font-semibold min-h-[48px] px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1"
                  >
                    <Wallet className="w-3.5 h-3.5 text-brand-600" />
                    <span>{t('workers.advancesButton')}</span>
                  </Link>
                  <Link
                    to={`/payments/${line.workerId}?from=${fromDate}&to=${toDate}`}
                    className="text-[11px] font-semibold min-h-[48px] px-3 py-1.5 rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 flex items-center gap-1"
                  >
                    <IndianRupee className="w-3.5 h-3.5" />
                    <span>{t('payroll.paymentsButton')}</span>
                  </Link>
                </div>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
