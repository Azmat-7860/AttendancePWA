import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Share2,
  Users,
} from 'lucide-react';
import {
  useAllSites,
  useAllWorkers,
  useAttendanceInRange,
} from '../../db/hooks';
import {
  buildAttendanceReport,
  getPeriodRange,
  shiftPeriodAnchor,
  type ReportPeriodType,
} from './attendanceReport';
import {
  buildAttendanceCsv,
  buildAttendancePdfBlob,
  shareOrDownloadFile,
  type ReportViewMode,
} from './reportExport';
import { MonthlyReportsPanel } from './MonthlyReportsPanel';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export const ReportsScreen: React.FC = () => {
  const { t } = useTranslation();

  const [periodType, setPeriodType] = useState<ReportPeriodType>('monthly');
  const [anchorDate, setAnchorDate] = useState<string>(todayIso);
  const [viewMode, setViewMode] = useState<ReportViewMode>('worker');
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const range = useMemo(
    () => getPeriodRange(periodType, anchorDate),
    [periodType, anchorDate]
  );

  const workers = useAllWorkers();
  const sites = useAllSites();
  const attendance = useAttendanceInRange(range.from, range.to);

  const report = useMemo(
    () =>
      buildAttendanceReport({
        workers,
        sites,
        attendance,
        from: range.from,
        to: range.to,
        siteId: selectedSiteId || null,
        workerId: selectedWorkerId || null,
      }),
    [workers, sites, attendance, range.from, range.to, selectedSiteId, selectedWorkerId]
  );

  const handleExportCsv = async () => {
    const csv = buildAttendanceCsv(report, viewMode);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const outcome = await shareOrDownloadFile({
      blob,
      filename: `attendance-${viewMode}-${range.from}-to-${range.to}.csv`,
      title: t('reports.shareTitle', { from: range.from, to: range.to }),
      text: t('reports.shareText', { from: range.from, to: range.to }),
    });
    setActionMessage(
      outcome === 'shared' ? t('reports.sharedNotice') : t('reports.downloadedNotice')
    );
  };

  const handleExportPdf = async () => {
    const blob = buildAttendancePdfBlob(report, viewMode);
    const outcome = await shareOrDownloadFile({
      blob,
      filename: `attendance-${viewMode}-${range.from}-to-${range.to}.pdf`,
      title: t('reports.shareTitle', { from: range.from, to: range.to }),
      text: t('reports.shareText', { from: range.from, to: range.to }),
    });
    setActionMessage(
      outcome === 'shared' ? t('reports.sharedNotice') : t('reports.downloadedNotice')
    );
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-steel-900 tracking-wide uppercase flex items-center">
              <FileText className="w-6 h-6 mr-2 text-brand-600" />
              {t('reports.title')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('reports.subtitle')}</p>
          </div>

          {/* Export / Share Actions */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-steel-900 text-xs font-bold min-h-[48px]"
            >
              <FileSpreadsheet className="w-4 h-4 mr-1.5 text-emerald-700" />
              <span>{t('reports.exportCsv')}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-sm min-h-[48px]"
            >
              <Download className="w-4 h-4 mr-1.5" />
              <span>{t('reports.exportPdf')}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              aria-label={t('reports.shareReport')}
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-steel-800 hover:bg-steel-900 text-white text-xs font-bold min-h-[48px]"
            >
              <Share2 className="w-4 h-4 mr-1.5" />
              <span>{t('reports.shareReport')}</span>
            </button>
          </div>
        </div>

        {actionMessage && (
          <div className="p-2.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold">
            {actionMessage}
          </div>
        )}

        {/* Period Type Tabs */}
        <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
          {(['daily', 'weekly', 'monthly'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setPeriodType(type)}
              className={`min-h-[48px] rounded-lg text-xs font-bold transition-colors ${
                periodType === type
                  ? 'bg-white text-brand-600 shadow-sm'
                  : 'text-slate-600 hover:text-steel-900'
              }`}
            >
              {t(`reports.${type}`)}
            </button>
          ))}
        </div>

        {/* Period Stepper */}
        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-1.5">
          <button
            type="button"
            onClick={() => setAnchorDate((d) => shiftPeriodAnchor(periodType, d, -1))}
            aria-label={t('reports.previousPeriod')}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-lg hover:bg-white text-slate-700"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-sm font-bold text-steel-900 tabular-nums">
            {range.from === range.to ? range.from : `${range.from} – ${range.to}`}
          </span>
          <button
            type="button"
            onClick={() => setAnchorDate((d) => shiftPeriodAnchor(periodType, d, 1))}
            aria-label={t('reports.nextPeriod')}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-lg hover:bg-white text-slate-700"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* View Mode + Site & Worker Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('worker')}
              className={`min-h-[48px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${
                viewMode === 'worker'
                  ? 'bg-white text-steel-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>{t('reports.byWorker')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('site')}
              className={`min-h-[48px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${
                viewMode === 'site'
                  ? 'bg-white text-steel-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>{t('reports.bySite')}</span>
            </button>
          </div>

          <div className="relative">
            <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              aria-label={t('reports.siteFilter')}
              value={selectedSiteId}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="w-full text-sm pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
            >
              <option value="">{t('reports.allSites')}</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Users className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              aria-label={t('reports.workerFilter')}
              value={selectedWorkerId}
              onChange={(e) => setSelectedWorkerId(e.target.value)}
              className="w-full text-sm pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
            >
              <option value="">{t('reports.allWorkers')}</option>
              {workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Totals Strip */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        <div className="bg-white rounded-xl border border-slate-200 p-3 text-center">
          <div className="text-[10px] font-bold text-slate-400 uppercase">{t('reports.present')}</div>
          <div className="text-lg font-extrabold text-emerald-700 tabular-nums">{report.totals.presentDays}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 text-center">
          <div className="text-[10px] font-bold text-slate-400 uppercase">{t('reports.halfDay')}</div>
          <div className="text-lg font-extrabold text-amber-700 tabular-nums">{report.totals.halfDays}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 text-center">
          <div className="text-[10px] font-bold text-slate-400 uppercase">{t('reports.absent')}</div>
          <div className="text-lg font-extrabold text-rose-700 tabular-nums">{report.totals.absentDays}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 text-center">
          <div className="text-[10px] font-bold text-slate-400 uppercase">{t('reports.leave')}</div>
          <div className="text-lg font-extrabold text-sky-700 tabular-nums">{report.totals.leaveDays}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 text-center">
          <div className="text-[10px] font-bold text-slate-400 uppercase">{t('reports.payableDays')}</div>
          <div className="text-lg font-extrabold text-steel-900 tabular-nums">{report.totals.payableDays}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3 text-center">
          <div className="text-[10px] font-bold text-slate-400 uppercase">{t('reports.otHours')}</div>
          <div className="text-lg font-extrabold text-steel-900 tabular-nums">{report.totals.otHours}h</div>
        </div>
      </div>

      {/* Breakdown List */}
      {viewMode === 'worker' ? (
        report.byWorker.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 text-slate-500 text-sm">
            {t('reports.noData')}
          </div>
        ) : (
          <div className="space-y-2.5">
            {report.byWorker.map((row) => (
              <div
                key={row.workerId}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center justify-between gap-3"
              >
                <div>
                  <h3 className="font-bold text-steel-900 text-sm">{row.workerName}</h3>
                  <p className="text-xs text-slate-500">{row.skill}</p>
                </div>
                <div className="text-right text-xs tabular-nums">
                  <div className="font-bold text-steel-900">
                    {row.presentDays}P · {row.halfDays}½ · {row.absentDays}A · {row.leaveDays}L
                  </div>
                  <div className="text-slate-500">
                    {t('reports.payableDays')}: {row.payableDays} · {row.otHours}h {t('reports.otHours')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : report.bySite.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 text-slate-500 text-sm">
          {t('reports.noData')}
        </div>
      ) : (
        <div className="space-y-2.5">
          {report.bySite.map((row) => (
            <div
              key={row.siteId}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center justify-between gap-3"
            >
              <div>
                <h3 className="font-bold text-steel-900 text-sm">{row.siteName}</h3>
                <p className="text-xs text-slate-500">
                  {t('reports.workersCount', { count: row.workerCount })}
                </p>
              </div>
              <div className="text-right text-xs tabular-nums">
                <div className="font-bold text-steel-900">
                  {row.presentDays}P · {row.halfDays}½ · {row.absentDays}A · {row.leaveDays}L
                </div>
                <div className="text-slate-500">
                  {t('reports.payableDays')}: {row.payableDays} · {row.otHours}h {t('reports.otHours')}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <MonthlyReportsPanel />
    </div>
  );
};
