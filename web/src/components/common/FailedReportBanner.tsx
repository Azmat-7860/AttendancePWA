import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '../../features/auth/useAuth';
import {
  monthlyReportsApi,
  MonthlyReportsApiClient,
  type FailedMonthlyReportDto,
} from '../../features/reports/monthlyReportsApi';

export interface FailedReportBannerProps {
  apiClient?: MonthlyReportsApiClient;
}

export const FailedReportBanner: React.FC<FailedReportBannerProps> = ({
  apiClient = monthlyReportsApi,
}) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isOwner = user?.role === 'OWNER';
  const [failedReports, setFailedReports] = useState<FailedMonthlyReportDto[]>([]);

  useEffect(() => {
    if (!isOwner) {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }

    let cancelled = false;
    apiClient
      .getFailedReports()
      .then((list) => {
        if (!cancelled) {
          setFailedReports(list);
        }
      })
      .catch(() => {
        // Silently ignore background check errors (e.g. offline/dev token)
      });

    return () => {
      cancelled = true;
    };
  }, [apiClient, isOwner]);

  if (!isOwner || failedReports.length === 0) {
    return null;
  }

  const latest = failedReports[0];

  return (
    <div
      role="alert"
      className="bg-red-50 border-b border-red-200 px-4 py-2.5 text-red-900"
    >
      <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
          <span className="font-semibold">
            {t('reports.failedBanner', {
              month: latest.periodMonth,
              version: latest.version,
            })}
          </span>
        </div>
        <Link
          to="/settings"
          className="inline-flex items-center min-h-[36px] px-3 rounded-md bg-red-600 text-white font-bold text-xs hover:bg-red-700 transition-colors"
        >
          {t('reports.checkRecipients')}
        </Link>
      </div>
    </div>
  );
};
