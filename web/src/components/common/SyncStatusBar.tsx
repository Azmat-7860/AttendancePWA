import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, RefreshCw, Clock, AlertTriangle } from 'lucide-react';

export type SyncState = 'synced' | 'syncing' | 'notSynced' | 'needsAttention';

export interface SyncStatusBarProps {
  status?: SyncState;
  pendingCount?: number;
  needsAttentionCount?: number;
  onRetry?: () => void;
}

export const SyncStatusBar: React.FC<SyncStatusBarProps> = ({
  status = 'synced',
  pendingCount = 0,
  needsAttentionCount = 0,
  onRetry,
}) => {
  const { t } = useTranslation();

  const config = {
    synced: {
      bg: 'bg-emerald-50 border-emerald-200 text-emerald-800',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" aria-hidden="true" />,
      label: t('sync.allSynced'),
    },
    syncing: {
      bg: 'bg-blue-50 border-blue-200 text-blue-800',
      icon: <RefreshCw className="w-4 h-4 text-blue-600 animate-spin flex-shrink-0" aria-hidden="true" />,
      label: t('sync.syncing'),
    },
    notSynced: {
      bg: 'bg-amber-50 border-amber-300 text-amber-900 border-dashed',
      icon: <Clock className="w-4 h-4 text-amber-600 flex-shrink-0" aria-hidden="true" />,
      label: t('sync.changesNotSynced', { count: pendingCount }),
    },
    needsAttention: {
      bg: 'bg-rose-50 border-rose-300 text-rose-900',
      icon: <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" aria-hidden="true" />,
      label: t('sync.needAttention', { count: needsAttentionCount || 1 }),
    },
  }[status];

  return (
    <div
      role="status"
      className={`w-full px-3 py-1.5 border-b text-xs font-medium flex items-center justify-between transition-colors ${config.bg}`}
    >
      <div className="flex items-center space-x-2">
        {config.icon}
        <span className="font-semibold">{config.label}</span>
      </div>

      <div>
        {status === 'needsAttention' && onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-bold text-[11px] shadow-sm flex items-center space-x-1 transition-colors min-h-[28px] focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-1"
            aria-label={t('sync.retry')}
          >
            <RefreshCw className="w-3 h-3" />
            <span>{t('sync.retry')}</span>
          </button>
        ) : (
          <span className="text-[10px] text-gray-500 uppercase tracking-wider font-semibold">
            Offline-Ready
          </span>
        )}
      </div>
    </div>
  );
};
