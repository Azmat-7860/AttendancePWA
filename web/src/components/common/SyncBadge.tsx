import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, RefreshCw, Clock, AlertTriangle } from 'lucide-react';
import type { SyncStatus } from '../../db/types';

export interface SyncBadgeProps {
  syncStatus: SyncStatus;
  className?: string;
}

/**
 * Universal SyncBadge component conforming strictly to AGENTS.md & TRD 11.7:
 * - Green + CheckCircle2: Synced
 * - Blue + RefreshCw: Syncing
 * - Amber + Clock: Not synced
 * - Red + AlertTriangle: Needs attention
 * Always renders both an icon and an explicit text label.
 */
export const SyncBadge: React.FC<SyncBadgeProps> = ({ syncStatus, className = '' }) => {
  const { t } = useTranslation();

  switch (syncStatus) {
    case 'synced':
      return (
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-700 flex-shrink-0 ${className}`}
          title={t('sync.badgeSynced')}
          aria-label={t('sync.badgeSynced')}
        >
          <CheckCircle2 className="w-3 h-3 text-emerald-600 flex-shrink-0" />
          <span>{t('sync.badgeSynced')}</span>
        </span>
      );

    case 'syncing':
      return (
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[10px] font-semibold text-blue-700 flex-shrink-0 ${className}`}
          title={t('sync.badgeSyncing')}
          aria-label={t('sync.badgeSyncing')}
        >
          <RefreshCw className="w-3 h-3 text-blue-600 animate-spin flex-shrink-0" />
          <span>{t('sync.badgeSyncing')}</span>
        </span>
      );

    case 'pending':
      return (
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-300 border-dashed text-[10px] font-semibold text-amber-800 flex-shrink-0 ${className}`}
          title={t('sync.badgeNotSynced')}
          aria-label={t('sync.badgeNotSynced')}
        >
          <Clock className="w-3 h-3 text-amber-600 flex-shrink-0" />
          <span>{t('sync.badgeNotSynced')}</span>
        </span>
      );

    case 'conflict':
      return (
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-50 border border-rose-300 text-[10px] font-semibold text-rose-700 flex-shrink-0 ${className}`}
          title={t('sync.badgeNeedsAttention')}
          aria-label={t('sync.badgeNeedsAttention')}
        >
          <AlertTriangle className="w-3 h-3 text-rose-600 flex-shrink-0" />
          <span>{t('sync.badgeNeedsAttention')}</span>
        </span>
      );

    default:
      return null;
  }
};
