import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams, useParams, Link } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Briefcase,
  Building2,
  FileText,
  X,
  Phone,
  HardHat,
} from 'lucide-react';
import { useAllSites, useAllWorkers, useWorkerAttendance } from '../../db/hooks';
import { calculateMonthlySummary } from '../../db/repositories';
import { SyncBadge } from '../../components/common/SyncBadge';
import type { AttendanceRecord, AttendanceStatus, WorkerRecord } from '../../db/types';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

function padZero(num: number): string {
  return num < 10 ? `0${num}` : `${num}`;
}

export const AttendanceHistoryScreen: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const routeParams = useParams<{ workerId?: string }>();

  // Live queries from Dexie
  const workers = useAllWorkers();
  const sites = useAllSites();

  // Selected worker resolution (from route params, query string, or default first worker)
  const paramWorkerId = routeParams.workerId || searchParams.get('workerId');
  const selectedWorkerId = useMemo(() => {
    if (paramWorkerId && workers.some((w) => w.id === paramWorkerId)) {
      return paramWorkerId;
    }
    return workers.length > 0 ? workers[0].id : null;
  }, [paramWorkerId, workers]);

  const selectedWorker: WorkerRecord | undefined = useMemo(() => {
    return workers.find((w) => w.id === selectedWorkerId);
  }, [workers, selectedWorkerId]);

  // Map site IDs to names
  const siteMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sites) {
      map.set(s.id, s.name);
    }
    return map;
  }, [sites]);

  // Month navigation state (default: current year & month)
  const [currentDate, setCurrentDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed
  const monthKey = `${year}-${padZero(month + 1)}`;

  // Live query for worker's attendance
  const allWorkerAttendance = useWorkerAttendance(selectedWorkerId);

  // Filter attendance for the selected month
  const monthlyRecords = useMemo(() => {
    return allWorkerAttendance.filter((r) => r.workDate.startsWith(monthKey));
  }, [allWorkerAttendance, monthKey]);

  // Lookup map: workDate string (YYYY-MM-DD) -> AttendanceRecord
  const attendanceByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of monthlyRecords) {
      map.set(r.workDate, r);
    }
    return map;
  }, [monthlyRecords]);

  // Calculate monthly summary
  const summary = useMemo(() => {
    return calculateMonthlySummary(monthlyRecords);
  }, [monthlyRecords]);

  // Day detail modal state
  const [selectedDayRecord, setSelectedDayRecord] = useState<{
    dateStr: string;
    dayNum: number;
    record?: AttendanceRecord;
    isSunday: boolean;
  } | null>(null);

  // Month navigators
  const handlePrevMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const handleJumpToCurrentMonth = () => {
    const now = new Date();
    setCurrentDate(new Date(now.getFullYear(), now.getMonth(), 1));
  };

  const handleSelectWorker = (workerId: string) => {
    setSearchParams({ workerId });
  };

  // Calendar grid math
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0 = Sun, 1 = Mon ...

  // Month display label using Intl
  const monthLabel = useMemo(() => {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
    }).format(currentDate);
  }, [currentDate]);

  // Status badge styling helper
  const getStatusBadge = (status: AttendanceStatus) => {
    switch (status) {
      case 'PRESENT':
        return {
          label: 'P',
          badgeClass: 'bg-emerald-600 text-white font-bold',
          cellClass: 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-semibold',
          textClass: 'text-emerald-700',
        };
      case 'HALF_DAY':
        return {
          label: '½',
          badgeClass: 'bg-amber-500 text-white font-bold',
          cellClass: 'bg-amber-50/80 border-amber-300 text-amber-950 font-semibold',
          textClass: 'text-amber-700',
        };
      case 'ABSENT':
        return {
          label: 'A',
          badgeClass: 'bg-rose-600 text-white font-bold',
          cellClass: 'bg-rose-50/80 border-rose-300 text-rose-950 font-semibold',
          textClass: 'text-rose-700',
        };
      case 'LEAVE':
        return {
          label: 'L',
          badgeClass: 'bg-violet-600 text-white font-bold',
          cellClass: 'bg-violet-50/80 border-violet-300 text-violet-950 font-semibold',
          textClass: 'text-violet-700',
        };
    }
  };

  return (
    <div className="space-y-4">
      {/* ── Top Header & Worker Picker ── */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-steel-900 flex items-center space-x-2">
            <CalendarIcon className="w-5 h-5 text-brand-600" />
            <span>{t('history.title')}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">{t('history.subtitle')}</p>
        </div>

        {/* Worker Selector Dropdown */}
        <div className="w-full sm:w-64">
          <label htmlFor="workerPicker" className="sr-only">
            {t('history.selectWorker')}
          </label>
          <select
            id="workerPicker"
            value={selectedWorkerId || ''}
            onChange={(e) => handleSelectWorker(e.target.value)}
            className="w-full text-xs font-semibold px-3 py-2.5 rounded-xl border border-slate-300 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500 min-h-[44px]"
          >
            {workers.length === 0 && <option value="">{t('history.noWorkerSelected')}</option>}
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} {w.skill ? `(${w.skill})` : ''} {!w.active ? '• Inactive' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Selected Worker Card ── */}
      {selectedWorker ? (
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-steel-700 to-steel-900 text-white flex items-center justify-center font-bold text-lg shadow-sm">
              {selectedWorker.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-steel-900">{selectedWorker.name}</h3>
                {!selectedWorker.active && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-300">
                    Inactive
                  </span>
                )}
                {selectedWorker.syncStatus && (
                  <SyncBadge syncStatus={selectedWorker.syncStatus} />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                {selectedWorker.skill && (
                  <span className="inline-flex items-center text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                    <Briefcase className="w-3 h-3 mr-1 text-slate-400" />
                    {selectedWorker.skill}
                  </span>
                )}
                {selectedWorker.phone && (
                  <span className="inline-flex items-center text-[11px] text-slate-500">
                    <Phone className="w-3 h-3 mr-1 text-slate-400" />
                    {selectedWorker.phone}
                  </span>
                )}
                {selectedWorker.siteId && siteMap.has(selectedWorker.siteId) && (
                  <span className="inline-flex items-center text-[11px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    <Building2 className="w-3 h-3 mr-1 text-blue-500" />
                    {siteMap.get(selectedWorker.siteId)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="text-right">
            <span className="text-base font-extrabold text-steel-900 tabular-nums">
              ₹{selectedWorker.rate}
            </span>
            <span className="text-[10px] text-slate-400 block uppercase font-semibold">
              {selectedWorker.payType}
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center py-10">
          <HardHat className="w-12 h-12 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-600">{t('history.noWorkerSelected')}</p>
          <Link
            to="/workers"
            className="inline-block mt-3 text-xs font-bold text-brand-600 hover:text-brand-700"
          >
            Go to Workers Roster &rarr;
          </Link>
        </div>
      )}

      {/* ── Month Navigation Bar ── */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
        <button
          onClick={handlePrevMonth}
          className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 active:bg-slate-200 text-slate-700 transition-colors"
          aria-label={t('history.previousMonth')}
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center space-x-2">
          <span className="text-base font-bold text-steel-900 tracking-wide">
            {monthLabel}
          </span>
          <button
            onClick={handleJumpToCurrentMonth}
            className="text-[11px] font-bold text-brand-600 hover:text-brand-700 hover:bg-brand-50 px-2.5 py-1 rounded-lg border border-brand-200 transition-colors min-h-[32px]"
          >
            {t('history.currentMonth')}
          </button>
        </div>

        <button
          onClick={handleNextMonth}
          className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 active:bg-slate-200 text-slate-700 transition-colors"
          aria-label={t('history.nextMonth')}
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* ── Monthly Summary KPI Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center shadow-sm">
          <span className="text-[11px] font-bold text-emerald-800 uppercase block">
            {t('history.presentDays')}
          </span>
          <span className="text-xl font-extrabold text-emerald-900 tabular-nums">
            {summary.presentCount}
          </span>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-center shadow-sm">
          <span className="text-[11px] font-bold text-amber-800 uppercase block">
            {t('history.halfDays')}
          </span>
          <span className="text-xl font-extrabold text-amber-900 tabular-nums">
            {summary.halfDayCount}
          </span>
        </div>

        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-center shadow-sm">
          <span className="text-[11px] font-bold text-rose-800 uppercase block">
            {t('history.absentDays')}
          </span>
          <span className="text-xl font-extrabold text-rose-900 tabular-nums">
            {summary.absentCount}
          </span>
        </div>

        <div className="bg-violet-50 border border-violet-200 rounded-xl p-3 text-center shadow-sm">
          <span className="text-[11px] font-bold text-violet-800 uppercase block">
            {t('history.leaveDays')}
          </span>
          <span className="text-xl font-extrabold text-violet-900 tabular-nums">
            {summary.leaveCount}
          </span>
        </div>

        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-center shadow-sm">
          <span className="text-[11px] font-bold text-sky-800 uppercase block">
            {t('history.otHours')}
          </span>
          <span className="text-xl font-extrabold text-sky-900 tabular-nums">
            {summary.totalOtHours}h
          </span>
        </div>

        <div className="bg-steel-800 text-white rounded-xl p-3 text-center shadow-sm">
          <span className="text-[11px] font-bold text-slate-300 uppercase block">
            {t('history.payableDays')}
          </span>
          <span className="text-xl font-extrabold text-white tabular-nums">
            {summary.payableDays}
          </span>
        </div>
      </div>

      {/* ── Monthly Calendar Grid ── */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        {/* Days of week header */}
        <div className="grid grid-cols-7 gap-1 text-center font-bold text-xs text-slate-500 pb-2 border-b border-slate-100">
          {WEEKDAYS.map((dayKey, idx) => (
            <div
              key={dayKey}
              className={`py-1 ${idx === 0 ? 'text-rose-600 font-extrabold' : ''}`}
            >
              {t(`history.${dayKey}`)}
            </div>
          ))}
        </div>

        {/* Calendar days grid */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {/* Leading empty spaces before 1st day of month */}
          {Array.from({ length: firstDayOfWeek }).map((_, i) => (
            <div key={`empty-${i}`} className="min-h-[56px] sm:min-h-[72px] bg-slate-50/50 rounded-xl border border-transparent" />
          ))}

          {/* Days of the month */}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const dayNum = i + 1;
            const dateStr = `${monthKey}-${padZero(dayNum)}`;
            const record = attendanceByDate.get(dateStr);
            const dayOfWeek = (firstDayOfWeek + i) % 7;
            const isSunday = dayOfWeek === 0;

            const badge = record ? getStatusBadge(record.status) : null;

            return (
              <button
                key={dateStr}
                onClick={() =>
                  setSelectedDayRecord({
                    dateStr,
                    dayNum,
                    record,
                    isSunday,
                  })
                }
                aria-label={`${dateStr}: ${record?.status || (isSunday ? 'Weekly Off' : 'Unmarked')}`}
                className={`min-h-[56px] sm:min-h-[72px] p-1.5 rounded-xl border flex flex-col justify-between text-left transition-all active:scale-95 min-w-[40px] ${
                  badge
                    ? badge.cellClass
                    : isSunday
                      ? 'bg-slate-50/80 border-slate-200 text-slate-400'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className={`text-xs font-bold ${isSunday && !record ? 'text-rose-500' : ''}`}>
                    {dayNum}
                  </span>
                  {badge && (
                    <span className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center ${badge.badgeClass}`}>
                      {badge.label}
                    </span>
                  )}
                </div>

                {/* Overtime & Note Indicators */}
                <div className="flex items-center justify-between w-full mt-1">
                  {record && record.otHours > 0 ? (
                    <span className="text-[9px] font-bold px-1 py-0.2 bg-sky-100 text-sky-800 rounded">
                      +{record.otHours}h
                    </span>
                  ) : isSunday && !record ? (
                    <span className="text-[9px] text-slate-400 font-medium">Off</span>
                  ) : (
                    <span />
                  )}

                  {record?.note && (
                    <FileText className="w-3 h-3 text-slate-400 flex-shrink-0" />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* ── Legend ── */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-xs text-slate-600">
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded-full bg-emerald-600 flex-shrink-0" />
            <span>{t('history.legendPresent')}</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded-full bg-amber-500 flex-shrink-0" />
            <span>{t('history.legendHalfDay')}</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded-full bg-rose-600 flex-shrink-0" />
            <span>{t('history.legendAbsent')}</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded-full bg-violet-600 flex-shrink-0" />
            <span>{t('history.legendLeave')}</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-3 h-3 rounded-full bg-slate-300 flex-shrink-0" />
            <span>{t('history.legendWeeklyOff')}</span>
          </div>
        </div>
      </div>

      {/* ── Day Details Modal ── */}
      {selectedDayRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-steel-900 text-base">
                  {selectedDayRecord.dateStr}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedWorker?.name}
                </p>
              </div>
              <button
                onClick={() => setSelectedDayRecord(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100">
                <span className="text-slate-500 font-semibold">{t('history.statusLabel')}:</span>
                {selectedDayRecord.record ? (
                  <span
                    className={`font-bold px-2 py-0.5 rounded-md text-xs ${
                      getStatusBadge(selectedDayRecord.record.status).badgeClass
                    }`}
                  >
                    {t(`attendance.summary.${selectedDayRecord.record.status}`)}
                  </span>
                ) : (
                  <span className="font-semibold text-slate-400">
                    {selectedDayRecord.isSunday ? t('history.legendWeeklyOff') : t('history.legendUnmarked')}
                  </span>
                )}
              </div>

              {selectedDayRecord.record?.otHours ? (
                <div className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100">
                  <span className="text-slate-500 font-semibold flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t('history.otHours')}:</span>
                  </span>
                  <span className="font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded">
                    {selectedDayRecord.record.otHours} hrs
                  </span>
                </div>
              ) : null}

              {selectedDayRecord.record?.siteId && (
                <div className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100">
                  <span className="text-slate-500 font-semibold flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t('history.siteLabel')}:</span>
                  </span>
                  <span className="font-semibold text-steel-900">
                    {siteMap.get(selectedDayRecord.record.siteId) || selectedDayRecord.record.siteId}
                  </span>
                </div>
              )}

              {selectedDayRecord.record?.syncStatus && (
                <div className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100">
                  <span className="text-slate-500 font-semibold">Sync:</span>
                  <SyncBadge syncStatus={selectedDayRecord.record.syncStatus} />
                </div>
              )}

              <div className="pt-1">
                <span className="text-xs text-slate-500 font-semibold block mb-1">
                  {t('history.noteLabel')}:
                </span>
                <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-200 min-h-[48px]">
                  {selectedDayRecord.record?.note || t('history.emptyNote')}
                </p>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setSelectedDayRecord(null)}
                className="px-4 py-2 text-xs font-bold bg-steel-800 text-white rounded-xl shadow min-h-[44px]"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
