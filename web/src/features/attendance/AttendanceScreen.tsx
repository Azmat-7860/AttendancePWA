import React, { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Calendar,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  X,
  HardHat,
  UserCheck,
  Pencil,
  Plus,
  Search,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import {
  useActiveSites,
  useActiveWorkers,
  useSiteAttendance,
  useAttendanceConflicts,
} from '../../db/hooks';
import {
  markAttendanceOffline,
  markAllPresentOffline,
} from '../../db/repositories';
import type { AttendanceStatus, WorkerRecord } from '../../db/types';
import { SyncBadge } from '../../components/common/SyncBadge';
import {
  ConflictResolutionModal,
} from '../../components/common/ConflictResolutionModal';
import {
  resolveAttendanceConflict,
  type AttendanceConflictItem,
  type ResolutionChoice,
} from '../../sync/conflictResolver';
import { logger } from '../../lib/logger';

type RosterFilter = 'ALL' | 'UNMARKED' | 'PRESENT' | 'ABSENT';

const STATUS_ORDER: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE'];
const OT_PRESETS = [1, 2, 4] as const;

/** Format a Date to YYYY-MM-DD for workDate indexing */
function toWorkDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Format a Date for display */
function formatDisplayDate(d: Date, locale: string): string {
  return d.toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function statusStyles(status: AttendanceStatus, isActive: boolean): string {
  const base =
    'transition-all duration-150 select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ';
  if (!isActive) {
    switch (status) {
      case 'PRESENT':
        return base + 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 active:scale-[0.98]';
      case 'ABSENT':
        return base + 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 active:scale-[0.98]';
      case 'HALF_DAY':
        return base + 'bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 active:scale-[0.98]';
      case 'LEAVE':
        return base + 'bg-violet-50 text-violet-700 border border-violet-200 hover:bg-violet-100 active:scale-[0.98]';
    }
  }
  switch (status) {
    case 'PRESENT':
      return base + 'bg-emerald-600 text-white border border-emerald-700 shadow-sm ring-2 ring-emerald-400 ring-offset-1';
    case 'ABSENT':
      return base + 'bg-rose-600 text-white border border-rose-700 shadow-sm ring-2 ring-rose-400 ring-offset-1';
    case 'HALF_DAY':
      return base + 'bg-amber-500 text-white border border-amber-600 shadow-sm ring-2 ring-amber-400 ring-offset-1';
    case 'LEAVE':
      return base + 'bg-violet-600 text-white border border-violet-700 shadow-sm ring-2 ring-violet-400 ring-offset-1';
  }
}

interface OvertimeNoteModalProps {
  worker: WorkerRecord;
  rateLabel: string;
  currentOtHours: number;
  currentNote: string | null;
  onSave: (otHours: number, note: string | null) => void;
  onClose: () => void;
}

const OvertimeNoteModal: React.FC<OvertimeNoteModalProps> = ({
  worker,
  rateLabel,
  currentOtHours,
  currentNote,
  onSave,
  onClose,
}) => {
  const { t } = useTranslation();
  const [otHours, setOtHours] = useState(String(currentOtHours));
  const [note, setNote] = useState(currentNote ?? '');

  const handleSave = () => {
    const parsed = parseFloat(otHours);
    onSave(isNaN(parsed) ? 0 : Math.max(0, parsed), note.trim() || null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('attendance.overtimeNote')}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-sm p-5 space-y-4 shadow-2xl border border-slate-200 anim-card-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-brand-100 flex items-center justify-center">
              <Pencil className="w-4 h-4 text-brand-600" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-steel-900">{worker.name}</h3>
              <p className="text-[11px] text-slate-500">
                {worker.skill} · {rateLabel}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-10 h-10 min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl hover:bg-steel-100 transition-colors"
            aria-label={t('common.close')}
          >
            <X className="w-4 h-4 text-steel-600" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-semibold text-steel-700 mb-1.5" htmlFor="ot-input">
            {t('attendance.overtimeHours')}
          </label>
          <input
            id="ot-input"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.25"
            value={otHours}
            onChange={(e) => setOtHours(e.target.value)}
            className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
          />
          {/* Quick one-handed OT preset buttons */}
          <div className="flex items-center gap-2 mt-2">
            {OT_PRESETS.map((hrs) => (
              <button
                key={hrs}
                type="button"
                onClick={() => setOtHours(String(hrs))}
                className={`flex-1 min-h-[40px] rounded-lg text-xs font-bold border transition-colors ${
                  otHours === String(hrs)
                    ? 'bg-brand-50 border-brand-400 text-brand-700'
                    : 'bg-steel-50 border-slate-200 text-steel-700 hover:bg-steel-100'
                }`}
              >
                {t('attendance.otQuickPreset', { hours: hrs })}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOtHours('0')}
              className="min-h-[40px] px-3 rounded-lg text-xs font-semibold bg-steel-50 border border-slate-200 text-steel-600 hover:bg-steel-100 transition-colors"
            >
              {t('attendance.otQuickClear')}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-steel-700 mb-1.5" htmlFor="note-input">
            {t('attendance.note')}
          </label>
          <textarea
            id="note-input"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('attendance.notePlaceholder')}
            className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
          />
        </div>

        <div className="flex gap-2 pt-1">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 text-sm font-semibold text-steel-700 bg-steel-50 hover:bg-steel-100 rounded-xl min-h-[48px] transition-colors"
          >
            {t('common.close')}
          </button>
          <button
            onClick={handleSave}
            className="flex-1 py-2.5 text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 active:bg-brand-800 rounded-xl min-h-[48px] shadow-sm transition-all"
          >
            {t('attendance.save')}
          </button>
        </div>
      </div>
    </div>
  );
};

/** Empty state illustration for no sites */
const EmptySitesIllustration: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="w-24 h-24 mb-5 relative">
        <div className="absolute inset-0 rounded-full bg-gradient-to-br from-brand-100 via-brand-50 to-steel-100 shadow-inner" />
        <svg viewBox="0 0 96 96" className="w-full h-full relative z-10" aria-hidden="true">
          <rect x="30" y="38" width="36" height="34" rx="3" fill="#E5E7EB" stroke="#D1D5DB" strokeWidth="1.5" />
          <rect x="38" y="44" width="6" height="6" rx="1" fill="#F4F5F6" stroke="#D1D5DB" strokeWidth="0.8" />
          <rect x="52" y="44" width="6" height="6" rx="1" fill="#F4F5F6" stroke="#D1D5DB" strokeWidth="0.8" />
          <rect x="38" y="56" width="6" height="6" rx="1" fill="#F4F5F6" stroke="#D1D5DB" strokeWidth="0.8" />
          <rect x="52" y="56" width="6" height="6" rx="1" fill="#F4F5F6" stroke="#D1D5DB" strokeWidth="0.8" />
          <rect x="44" y="62" width="8" height="10" rx="1.5" fill="#D1D5DB" />
          <path d="M34 38 C34 26, 62 26, 62 38 Z" fill="#E83E18" opacity="0.85" />
          <path d="M30 38 L66 38" stroke="#C93210" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="72" cy="24" r="12" fill="#E83E18" />
          <path d="M72 18 L72 30 M66 24 L78 24" stroke="white" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </div>
      <h3 className="text-base font-bold text-steel-900 mb-1.5">
        {t('attendance.emptyTitle')}
      </h3>
      <p className="text-sm text-slate-500 max-w-xs leading-relaxed mb-5">
        {t('attendance.emptyDescription')}
      </p>
      <Link
        to="/sites"
        className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white font-bold text-sm px-6 py-3 rounded-xl shadow-md shadow-brand-200 min-h-[48px] transition-all"
      >
        <Plus className="w-4 h-4" />
        {t('attendance.goToSites')}
      </Link>
    </div>
  );
};

/** Empty state when site has no workers */
const EmptyWorkersIllustration: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
      <div className="w-20 h-20 mb-4 rounded-full bg-gradient-to-br from-steel-100 to-steel-50 flex items-center justify-center shadow-inner">
        <HardHat className="w-10 h-10 text-steel-200" />
      </div>
      <h3 className="text-sm font-bold text-steel-800 mb-1">
        {t('attendance.noWorkersTitle')}
      </h3>
      <p className="text-xs text-slate-500 max-w-[260px] leading-relaxed mb-4">
        {t('attendance.noWorkersDescription')}
      </p>
      <Link
        to="/workers"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:text-brand-700 min-h-[48px] px-3 transition-colors"
      >
        <Plus className="w-4 h-4" />
        {t('attendance.goToWorkers')}
      </Link>
    </div>
  );
};

export const AttendanceScreen: React.FC = () => {
  const { t, i18n } = useTranslation();

  // --- Date State ---
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const workDate = useMemo(() => toWorkDate(selectedDate), [selectedDate]);
  const isToday = workDate === toWorkDate(new Date());
  const displayDate = useMemo(
    () => formatDisplayDate(selectedDate, i18n.language === 'en' ? 'en-IN' : i18n.language),
    [selectedDate, i18n.language]
  );

  // --- Site State ---
  const sites = useActiveSites();
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const activeSiteId = selectedSiteId ?? sites[0]?.id ?? null;

  // --- Search & Filter State ---
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<RosterFilter>('ALL');

  // --- Workers & Attendance from IndexedDB ---
  const workers = useActiveWorkers();
  const attendanceRecords = useSiteAttendance(activeSiteId, workDate);

  // Build a lookup: workerId → attendance record
  const attendanceMap = useMemo(() => {
    const map = new Map<string, (typeof attendanceRecords)[number]>();
    for (const rec of attendanceRecords) {
      map.set(rec.workerId, rec);
    }
    return map;
  }, [attendanceRecords]);

  // --- Live status counts ---
  const statusCounts = useMemo(() => {
    const counts: Record<AttendanceStatus, number> = {
      PRESENT: 0,
      ABSENT: 0,
      HALF_DAY: 0,
      LEAVE: 0,
    };
    for (const w of workers) {
      const rec = attendanceMap.get(w.id);
      if (rec) {
        counts[rec.status] += 1;
      }
    }
    return counts;
  }, [workers, attendanceMap]);

  // --- Filtered workers list ---
  const filteredWorkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workers.filter((w) => {
      const rec = attendanceMap.get(w.id);
      if (activeFilter === 'UNMARKED' && rec) return false;
      if (activeFilter === 'PRESENT' && rec?.status !== 'PRESENT') return false;
      if (activeFilter === 'ABSENT' && rec?.status !== 'ABSENT') return false;
      if (q) {
        return (
          w.name.toLowerCase().includes(q) ||
          w.skill.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [workers, attendanceMap, activeFilter, searchQuery]);

  // --- Overtime/Note Modal ---
  const [modalWorker, setModalWorker] = useState<WorkerRecord | null>(null);

  // --- Active Conflicts ---
  const conflicts = useAttendanceConflicts();
  const [activeConflict, setActiveConflict] = useState<AttendanceConflictItem | null>(null);

  // --- Marking attendance ---
  const handleStatusTap = useCallback(
    async (worker: WorkerRecord, status: AttendanceStatus) => {
      if (!activeSiteId) return;
      try {
        await markAttendanceOffline({
          workerId: worker.id,
          siteId: activeSiteId,
          workDate,
          status,
        });
      } catch (err) {
        logger.error('Failed to mark attendance', err);
      }
    },
    [activeSiteId, workDate]
  );

  const handleMarkAllPresent = useCallback(async () => {
    if (!activeSiteId || workers.length === 0) return;
    try {
      const ids = workers.map((w) => w.id);
      await markAllPresentOffline(activeSiteId, workDate, ids);
    } catch (err) {
      logger.error('Failed to mark all present', err);
    }
  }, [activeSiteId, workDate, workers]);

  const handleOvertimeNoteSave = useCallback(
    async (otHours: number, note: string | null) => {
      if (!activeSiteId || !modalWorker) return;
      const existing = attendanceMap.get(modalWorker.id);
      try {
        await markAttendanceOffline({
          workerId: modalWorker.id,
          siteId: activeSiteId,
          workDate,
          status: existing?.status ?? 'PRESENT',
          otHours,
          note,
        });
      } catch (err) {
        logger.error('Failed to save overtime/note', err);
      }
      setModalWorker(null);
    },
    [activeSiteId, workDate, modalWorker, attendanceMap]
  );

  const handleResolveConflict = useCallback(
    async (choice: ResolutionChoice) => {
      if (!activeConflict) return;
      try {
        await resolveAttendanceConflict(activeConflict.mutationId, choice);
      } catch (err) {
        logger.error('Failed to resolve conflict', err);
      } finally {
        setActiveConflict(null);
      }
    },
    [activeConflict]
  );

  // --- Date navigation ---
  const goDay = useCallback((delta: number) => {
    setSelectedDate((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + delta);
      return d;
    });
  }, []);

  const jumpToToday = useCallback(() => {
    setSelectedDate(new Date());
  }, []);

  // Progress metrics
  const totalWorkers = workers.length;
  const markedCount =
    statusCounts.PRESENT +
    statusCounts.ABSENT +
    statusCounts.HALF_DAY +
    statusCounts.LEAVE;
  const unmarkedCount = Math.max(0, totalWorkers - markedCount);
  const progressPct = totalWorkers > 0 ? Math.round((markedCount / totalWorkers) * 100) : 0;

  // Format rate display
  const formatRate = useCallback(
    (w: WorkerRecord): string => {
      const suffix =
        w.payType === 'DAILY'
          ? t('attendance.perDay')
          : w.payType === 'HOURLY'
            ? t('attendance.perHour')
            : t('attendance.perMonth');
      return `₹${w.rate}${suffix}`;
    },
    [t]
  );

  // --- No sites: show guided empty state ---
  if (sites.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-brand-600 flex items-center justify-center shadow-sm">
            <Calendar className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-display font-bold text-steel-900 uppercase tracking-wide">
              {t('attendance.title')}
            </h2>
            <p className="text-[11px] text-slate-500">{t('attendance.subtitle')}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <EmptySitesIllustration />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* ── Page Header ── */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-brand-600 flex items-center justify-center shadow-sm">
            <Calendar className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-display font-bold text-steel-900 uppercase tracking-wide leading-tight">
              {t('attendance.title')}
            </h2>
            <p className="text-[11px] text-slate-500">{t('attendance.subtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/reports"
            className="min-h-[48px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-steel-900 text-xs font-bold hover:bg-slate-50 flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4 text-brand-600" />
            <span>{t('nav.reports')}</span>
          </Link>
          {!isToday && (
            <button
              type="button"
              onClick={jumpToToday}
              className="min-h-[48px] px-3 py-1.5 rounded-xl bg-brand-50 border border-brand-200 text-brand-700 text-xs font-bold hover:bg-brand-100 transition-colors"
            >
              {t('attendance.jumpToToday')}
            </button>
          )}
        </div>
      </div>

      {/* ── Unified Date & Site Control Card ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100">
          <button
            type="button"
            onClick={() => goDay(-1)}
            className="w-12 h-12 min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl hover:bg-steel-100 active:bg-steel-200 transition-colors"
            aria-label={t('attendance.previousDay')}
          >
            <ChevronLeft className="w-5 h-5 text-steel-700" />
          </button>

          <div className="flex flex-col items-center gap-0.5 text-center">
            <span className="text-sm font-bold text-steel-900">{displayDate}</span>
            {isToday && (
              <span className="text-[10px] font-extrabold text-brand-600 uppercase tracking-widest">
                {t('attendance.today')}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => goDay(1)}
            className="w-12 h-12 min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl hover:bg-steel-100 active:bg-steel-200 transition-colors"
            aria-label={t('attendance.nextDay')}
          >
            <ChevronRight className="w-5 h-5 text-steel-700" />
          </button>
        </div>

        <div className="flex items-center gap-2.5 px-3 py-2 bg-steel-50/60">
          <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center flex-shrink-0 shadow-2xs">
            <Building2 className="w-4 h-4 text-steel-700" />
          </div>
          <select
            value={activeSiteId ?? ''}
            onChange={(e) => setSelectedSiteId(e.target.value || null)}
            className="flex-1 min-h-[44px] text-sm font-semibold bg-transparent text-steel-900 focus:outline-none border-none py-1 cursor-pointer"
            aria-label={t('attendance.selectSite')}
          >
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Active Conflicts Warning Banner ── */}
      {conflicts.length > 0 && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-rose-950">
                {t('conflict.bannerTitle')}
              </h4>
              <p className="text-[11px] text-rose-800">
                {t('conflict.bannerSubtitle', { count: conflicts.length })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveConflict(conflicts[0])}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white text-xs font-bold shadow min-h-[40px] flex items-center space-x-1.5 transition-colors flex-shrink-0"
          >
            <span>{t('conflict.reviewButton')}</span>
          </button>
        </div>
      )}

      {/* ── Roster Summary & Mark All Present Banner ── */}
      <div className="bg-steel-800 rounded-2xl p-4 shadow-md border border-steel-700 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(135deg, transparent, transparent 10px, white 10px, white 11px)',
          }}
          aria-hidden="true"
        />
        <div className="relative z-10 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-brand-400" />
                {t('attendance.activeRoster', { count: totalWorkers })}
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {t('attendance.markedCount', { marked: markedCount, total: totalWorkers })}
              </p>
            </div>
            <button
              type="button"
              onClick={handleMarkAllPresent}
              disabled={totalWorkers === 0 || !activeSiteId}
              className="bg-brand-600 hover:bg-brand-500 active:bg-brand-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-lg shadow-brand-900/30 min-h-[48px] flex items-center gap-1.5 transition-all flex-shrink-0"
              aria-label={t('attendance.markAllPresent')}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{t('attendance.markAllPresent')}</span>
            </button>
          </div>

          {/* Progress bar */}
          <div className="w-full h-2 bg-steel-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-brand-500 to-emerald-400 rounded-full transition-all duration-300 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Live status breakdown chips */}
          {totalWorkers > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold tabular-nums">
                {t('attendance.summary.PRESENT')}: {statusCounts.PRESENT}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 text-[11px] font-semibold tabular-nums">
                {t('attendance.summary.ABSENT')}: {statusCounts.ABSENT}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[11px] font-semibold tabular-nums">
                {t('attendance.summary.HALF_DAY')}: {statusCounts.HALF_DAY}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-300 text-[11px] font-semibold tabular-nums">
                {t('attendance.summary.LEAVE')}: {statusCounts.LEAVE}
              </span>
              {unmarkedCount > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-steel-700 text-slate-300 text-[11px] font-semibold tabular-nums ml-auto">
                  {t('attendance.unmarkedCount', { count: unmarkedCount })}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Search & Quick Filter Bar ── */}
      {totalWorkers > 0 && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('attendance.searchPlaceholder')}
              aria-label={t('attendance.searchPlaceholder')}
              className="w-full min-h-[44px] bg-white border border-slate-200 rounded-xl pl-10 pr-10 py-2 text-sm text-steel-900 placeholder:text-slate-400 shadow-2xs focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('attendance.clearSearch')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-steel-700 hover:bg-steel-100"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(['ALL', 'UNMARKED', 'PRESENT', 'ABSENT'] as const).map((filterKey) => {
              const isSelected = activeFilter === filterKey;
              const labelKey =
                filterKey === 'ALL'
                  ? 'attendance.filters.all'
                  : filterKey === 'UNMARKED'
                    ? 'attendance.filters.unmarked'
                    : `attendance.filters.${filterKey}`;
              return (
                <button
                  key={filterKey}
                  type="button"
                  onClick={() => setActiveFilter(filterKey)}
                  aria-pressed={isSelected}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                    isSelected
                      ? 'bg-steel-800 text-white shadow-xs'
                      : 'bg-white text-steel-700 border border-slate-200 hover:bg-steel-50'
                  }`}
                >
                  {t(labelKey)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Worker Cards ── */}
      {activeSiteId && workers.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <EmptyWorkersIllustration />
        </div>
      )}

      {workers.length > 0 && filteredWorkers.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-steel-700">
            {t('attendance.noMatchingWorkers')}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveFilter('ALL');
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-steel-100 hover:bg-steel-200 text-steel-800 text-xs font-bold transition-colors"
          >
            {t('attendance.resetFilter')}
          </button>
        </div>
      )}

      <div className="space-y-2.5">
        {filteredWorkers.map((worker) => {
          const rec = attendanceMap.get(worker.id);
          const currentStatus = rec?.status ?? null;
          const syncStatus = rec?.syncStatus ?? null;
          const otHours = rec?.otHours ?? 0;
          const note = rec?.note ?? null;

          // Sync colors live only in the badge and card outline
          const cardBorder =
            syncStatus === 'pending'
              ? 'border-amber-400 border-dashed border-2'
              : syncStatus === 'conflict'
                ? 'border-rose-500 border-2'
                : 'border-slate-200';

          return (
            <div
              key={worker.id}
              className={`bg-white p-3.5 rounded-2xl border shadow-sm transition-all ${cardBorder}`}
            >
              {/* Worker info row */}
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-xl bg-steel-100 border border-slate-200 flex items-center justify-center flex-shrink-0 text-sm font-bold text-steel-700">
                    {worker.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center flex-wrap gap-1.5">
                      <span className="text-sm font-bold text-steel-900 truncate">
                        {worker.name}
                      </span>
                      {syncStatus === 'conflict' ? (
                        <button
                          type="button"
                          onClick={() => {
                            const match = conflicts.find((c) => c.workerId === worker.id);
                            if (match) setActiveConflict(match);
                          }}
                          className="focus:outline-none focus:ring-2 focus:ring-rose-500 rounded-md"
                          aria-label="Review conflict"
                        >
                          <SyncBadge syncStatus="conflict" />
                        </button>
                      ) : (
                        syncStatus && <SyncBadge syncStatus={syncStatus} />
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                      <span className="font-medium text-steel-700">{worker.skill}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold tabular-nums text-steel-800">
                        {formatRate(worker)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* OT badge + note indicator + edit button */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  {otHours > 0 && (
                    <span className="text-[11px] font-bold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-lg tabular-nums">
                      {t('attendance.otBadge', { hours: otHours })}
                    </span>
                  )}
                  {note && (
                    <span
                      title={note}
                      className="w-7 h-7 rounded-lg bg-steel-50 flex items-center justify-center text-steel-600"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setModalWorker(worker)}
                    className="w-12 h-12 min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl hover:bg-steel-100 active:bg-steel-200 transition-colors"
                    aria-label={t('attendance.overtimeNote')}
                  >
                    <Pencil className="w-4 h-4 text-steel-600" />
                  </button>
                </div>
              </div>

              {/* One-tap 4-way status buttons */}
              <div className="grid grid-cols-4 gap-2">
                {STATUS_ORDER.map((status) => {
                  const isActive = currentStatus === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => handleStatusTap(worker, status)}
                      disabled={!activeSiteId}
                      className={`py-2.5 rounded-xl text-sm font-bold min-h-[48px] ${statusStyles(status, isActive)}`}
                      aria-label={t(`attendance.status.${status}`)}
                      aria-pressed={isActive}
                    >
                      {t(`attendance.status.${status}`)}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Overtime/Note Modal ── */}
      {modalWorker && (
        <OvertimeNoteModal
          worker={modalWorker}
          rateLabel={formatRate(modalWorker)}
          currentOtHours={attendanceMap.get(modalWorker.id)?.otHours ?? 0}
          currentNote={attendanceMap.get(modalWorker.id)?.note ?? null}
          onSave={handleOvertimeNoteSave}
          onClose={() => setModalWorker(null)}
        />
      )}

      {/* ── Conflict Resolution Modal ── */}
      {activeConflict && (
        <ConflictResolutionModal
          conflict={activeConflict}
          onResolve={handleResolveConflict}
          onClose={() => setActiveConflict(null)}
        />
      )}
    </div>
  );
};
