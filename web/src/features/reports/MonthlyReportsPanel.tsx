import React, { useCallback, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  RefreshCw,
  Send,
} from 'lucide-react';
import { AuthContext } from '../auth/authContextDef';
import {
  ApiHttpError,
  monthlyReportsApi,
  MonthlyReportsApiClient,
  type MonthlyReportSummaryDto,
} from './monthlyReportsApi';

function previousMonthStr(): string {
  const now = new Date();
  now.setMonth(now.getMonth() - 1);
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export interface MonthlyReportsPanelProps {
  apiClient?: MonthlyReportsApiClient;
}

export const MonthlyReportsPanel: React.FC<MonthlyReportsPanelProps> = ({
  apiClient = monthlyReportsApi,
}) => {
  const { t } = useTranslation();
  const auth = useContext(AuthContext);
  const isOwner = auth?.user?.role === 'OWNER';

  const [reports, setReports] = useState<MonthlyReportSummaryDto[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string>(previousMonthStr);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!isOwner) return;
    setLoading(true);
    setError(null);
    try {
      const list = await apiClient.listReports();
      setReports(list);
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) {
        setError(t('reports.monthlyAuthRequired'));
      } else {
        setError(err instanceof Error ? err.message : t('reports.monthlyLoadError'));
      }
    } finally {
      setLoading(false);
    }
  }, [apiClient, isOwner, t]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  if (!isOwner) {
    return null;
  }

  const handleDownload = async (periodMonth: string, version: number) => {
    const key = `dl-${periodMonth}-${version}`;
    setBusyKey(key);
    setError(null);
    try {
      const blob = await apiClient.downloadPdfBlob(periodMonth, version);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance-report-${periodMonth}-v${version}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('reports.monthlyDownloadError'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleSend = async (periodMonth: string) => {
    if (!periodMonth) return;
    const key = `send-${periodMonth}`;
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const created = await apiClient.regenerateAndSend(periodMonth, false);
      setNotice(
        t('reports.monthlySentNotice', {
          month: created.periodMonth,
          version: created.version,
          status: created.status,
        })
      );
      await loadReports();
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) {
        setError(t('reports.monthlyAuthRequired'));
      } else {
        setError(err instanceof Error ? err.message : t('reports.monthlySendError'));
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-2">
          <FileText className="w-5 h-5 text-brand-600" />
          <div>
            <h2 className="text-base font-extrabold text-steel-900">
              {t('reports.monthlyTitle')}
            </h2>
            <p className="text-xs text-slate-600">{t('reports.monthlySubtitle')}</p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label={t('reports.selectMonth')}
            className="min-h-[48px] rounded-lg border border-slate-300 px-3 text-sm text-steel-900"
          />
          <button
            type="button"
            disabled={busyKey !== null || !selectedMonth}
            onClick={() => void handleSend(selectedMonth)}
            className="min-h-[48px] inline-flex items-center space-x-1.5 rounded-lg bg-brand-600 text-white font-bold text-xs sm:text-sm px-4 hover:bg-brand-700 disabled:opacity-50 transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>{t('reports.generateAndSend')}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center space-x-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-sm text-red-800"
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center space-x-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-sm text-emerald-800"
        >
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 py-3">{t('common.loading')}</p>
      ) : reports.length === 0 ? (
        <p className="text-sm text-slate-500 py-4 border border-dashed border-slate-200 rounded-lg text-center">
          {t('reports.monthlyEmpty')}
        </p>
      ) : (
        <ul className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
          {reports.map((rep) => {
            const statusStyle =
              rep.status === 'SENT'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : rep.status === 'FAILED'
                  ? 'bg-red-50 text-red-800 border-red-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200';

            return (
              <li
                key={rep.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3 py-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-sm text-steel-900">
                      {rep.periodMonth}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      v{rep.version}
                    </span>
                    <span
                      className={`inline-flex items-center space-x-1 text-[11px] font-bold px-2 py-0.5 rounded border ${statusStyle}`}
                    >
                      {rep.status === 'SENT' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : rep.status === 'FAILED' ? (
                        <AlertCircle className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      <span>{rep.status}</span>
                    </span>
                  </div>
                  {rep.lastError && (
                    <p className="text-xs text-red-700">{rep.lastError}</p>
                  )}
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleDownload(rep.periodMonth, rep.version)}
                    className="min-h-[48px] inline-flex items-center space-x-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-steel-900 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>{t('reports.downloadPdf')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleSend(rep.periodMonth)}
                    className="min-h-[48px] inline-flex items-center space-x-1.5 rounded-lg bg-steel-800 px-3 text-xs font-bold text-white hover:bg-steel-900 disabled:opacity-50"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{t('reports.regenerateResend')}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
