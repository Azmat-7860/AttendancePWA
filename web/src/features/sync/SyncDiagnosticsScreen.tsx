import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  HardDrive,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { db, type AttendanceDatabase } from '../../db/database';
import { useLiveQuery } from '../../db/hooks';
import type { OutboxRecord } from '../../db/types';
import { syncEngine, useSyncStatus, type SyncEngine } from '../../sync';
import type { SyncEngineStatus } from '../../sync/types';

export interface SyncDiagnosticsScreenProps {
  database?: AttendanceDatabase;
  engine?: Pick<SyncEngine, 'retryFailedAndSync'>;
  statusOverride?: SyncEngineStatus;
}

interface StorageDiag {
  persisted: boolean | null;
  usageMb: string | null;
  quotaMb: string | null;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

function isItemAttention(item: OutboxRecord, isOnline: boolean): boolean {
  if (item.status === 'failed' || item.status === 'conflict') {
    return true;
  }
  if (item.status === 'pending' && isOnline) {
    const createdMs = Date.parse(item.createdAt);
    return Number.isFinite(createdMs) && Date.now() - createdMs >= TEN_MINUTES_MS;
  }
  return false;
}

export const SyncDiagnosticsScreen: React.FC<SyncDiagnosticsScreenProps> = ({
  database = db,
  engine = syncEngine,
  statusOverride,
}) => {
  const { t } = useTranslation();
  const liveStatus = useSyncStatus();
  const syncStatus = statusOverride ?? liveStatus;

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [retrying, setRetrying] = useState(false);
  const [storageDiag, setStorageDiag] = useState<StorageDiag>({
    persisted: null,
    usageMb: null,
    quotaMb: null,
  });

  const outboxItems = useLiveQuery<OutboxRecord[]>(
    () => database.outbox.orderBy('createdAt').reverse().toArray(),
    [database],
    []
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadStorage = async () => {
      if (typeof navigator === 'undefined' || !navigator.storage) {
        return;
      }
      try {
        const persisted = navigator.storage.persisted
          ? await navigator.storage.persisted()
          : null;
        let usageMb: string | null = null;
        let quotaMb: string | null = null;
        if (navigator.storage.estimate) {
          const est = await navigator.storage.estimate();
          if (typeof est.usage === 'number') {
            usageMb = (est.usage / (1024 * 1024)).toFixed(2);
          }
          if (typeof est.quota === 'number') {
            quotaMb = (est.quota / (1024 * 1024)).toFixed(0);
          }
        }
        if (active) {
          setStorageDiag({ persisted, usageMb, quotaMb });
        }
      } catch {
        // Storage API optional on older browsers
      }
    };
    void loadStorage();
    return () => {
      active = false;
    };
  }, []);

  const attentionCount = Math.max(
    syncStatus.conflictCount,
    outboxItems.filter((item) => isItemAttention(item, isOnline)).length
  );

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await engine.retryFailedAndSync();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/settings"
          className="inline-flex items-center space-x-1.5 text-sm font-semibold text-steel-700 hover:text-steel-900 min-h-[48px] px-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('diagnostics.backToSettings')}</span>
        </Link>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <Activity className="w-5 h-5 text-brand-600 flex-shrink-0" />
            <div>
              <h2 className="text-lg font-extrabold text-steel-900">
                {t('diagnostics.title')}
              </h2>
              <p className="text-sm text-slate-600">{t('diagnostics.subtitle')}</p>
            </div>
          </div>

          {attentionCount > 0 && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => void handleRetry()}
              className="min-h-[48px] px-4 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center space-x-1.5 flex-shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
              <span>{t('sync.retry')}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-lg border border-slate-200 p-3 bg-slate-50">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              {t('diagnostics.networkLabel')}
            </div>
            <div className="mt-1 flex items-center space-x-2 text-sm font-bold text-steel-900">
              {isOnline ? (
                <>
                  <Wifi className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                  <span>{t('diagnostics.online')}</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-4 h-4 text-amber-600" aria-hidden="true" />
                  <span>{t('diagnostics.offline')}</span>
                </>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3 bg-slate-50">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              {t('diagnostics.lastSyncedLabel')}
            </div>
            <div className="mt-1 text-sm font-bold text-steel-900">
              {syncStatus.lastSyncedAt
                ? syncStatus.lastSyncedAt.toLocaleString()
                : t('diagnostics.neverSynced')}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3 bg-slate-50">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              {t('diagnostics.pendingLabel')}
            </div>
            <div className="mt-1 text-xl font-extrabold text-steel-900">
              {syncStatus.pendingCount}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3 bg-slate-50">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              {t('diagnostics.attentionLabel')}
            </div>
            <div className="mt-1 text-xl font-extrabold text-steel-900">
              {attentionCount}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-3 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <HardDrive className="w-4 h-4 text-slate-600 flex-shrink-0" aria-hidden="true" />
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                {t('diagnostics.storageLabel')}
              </div>
              <div className="text-sm font-semibold text-steel-900">
                {storageDiag.persisted === true
                  ? t('diagnostics.storagePersisted')
                  : storageDiag.persisted === false
                    ? t('diagnostics.storageTemporary')
                    : t('diagnostics.storageUnknown')}
              </div>
            </div>
          </div>
          {storageDiag.usageMb && storageDiag.quotaMb && (
            <div className="text-xs font-medium text-slate-600">
              {t('diagnostics.storageUsage', {
                used: storageDiag.usageMb,
                quota: storageDiag.quotaMb,
              })}
            </div>
          )}
        </div>

        {syncStatus.lastError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 flex items-start space-x-2"
          >
            <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-bold">{t('diagnostics.lastErrorLabel')}</div>
              <div className="text-xs mt-0.5 break-all">{syncStatus.lastError}</div>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-sm">
        <h3 className="text-base font-extrabold text-steel-900 mb-3">
          {t('diagnostics.outboxTitle')}
        </h3>

        {outboxItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 flex flex-col items-center space-y-1.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            <span>{t('diagnostics.outboxEmpty')}</span>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {outboxItems.map((item) => {
              const attention = isItemAttention(item, isOnline);
              const badge = attention
                ? {
                    cls: 'bg-rose-50 border-rose-300 text-rose-900',
                    icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />,
                    label: t('attendance.syncLabel.conflict'),
                  }
                : item.status === 'syncing'
                  ? {
                      cls: 'bg-blue-50 border-blue-200 text-blue-800',
                      icon: <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin" aria-hidden="true" />,
                      label: t('attendance.syncLabel.syncing'),
                    }
                  : {
                      cls: 'bg-amber-50 border-amber-300 text-amber-900 border-dashed',
                      icon: <Clock className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />,
                      label: t('attendance.syncLabel.pending'),
                    };

              return (
                <li
                  key={item.mutationId}
                  className={`rounded-lg border p-3 ${
                    attention ? 'border-rose-300' : 'border-amber-300 border-dashed'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-steel-900">
                      {item.entity} · {item.op}
                    </div>
                    <span
                      className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full border text-xs font-semibold ${badge.cls}`}
                    >
                      {badge.icon}
                      <span>{badge.label}</span>
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {t('diagnostics.retryCount', { count: item.retryCount })}
                  </div>
                  {item.lastError && (
                    <div className="mt-1 text-xs text-rose-700 break-all">
                      {item.lastError}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
