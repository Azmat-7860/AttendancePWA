import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, RefreshCw, AlertCircle, ArrowRight } from 'lucide-react';
import { db, type AttendanceDatabase } from '../../db/database';
import { pullServerChanges, getLocalSyncCursor } from '../../sync';
import { JmeLogo } from '../common/JmeLogo';
import { logger } from '../../lib/logger';

export const INITIAL_LOAD_KEY = 'initial_load_completed';

interface InitialLoadGateProps {
  children: React.ReactNode;
  database?: AttendanceDatabase;
}

export const InitialLoadGate: React.FC<InitialLoadGateProps> = ({
  children,
  database = db,
}) => {
  const { t } = useTranslation();
  const [isReady, setIsReady] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const checkAndRunInitialLoad = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      // 1. Check if we already have local data or have previously loaded
      const [siteCount, workerCount, metaFlag, cursor] = await Promise.all([
        database.sites.count(),
        database.workers.count(),
        database.syncMeta.get(INITIAL_LOAD_KEY),
        getLocalSyncCursor(database),
      ]);

      const hasLocalData = siteCount > 0 || workerCount > 0 || metaFlag?.value === 'true' || cursor > 0;

      if (hasLocalData) {
        logger.debug('InitialLoadGate: Local data exists, ready for offline use');
        setIsReady(true);
        setIsLoading(false);
        return;
      }

      // 2. If empty and offline, allow user to enter (they will see empty state / offline notice)
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        logger.debug('InitialLoadGate: Empty database and offline, proceeding in offline mode');
        setIsReady(true);
        setIsLoading(false);
        return;
      }

      // 3. First time online: pull initial organization data (sites, workers, assignments)
      logger.info('InitialLoadGate: First sign-in detected with empty database. Pulling initial data...');
      await pullServerChanges(database);

      // 4. Mark initial load completed
      await database.syncMeta.put({
        key: INITIAL_LOAD_KEY,
        value: 'true',
        updatedAt: new Date().toISOString(),
      });

      setIsReady(true);
    } catch (err) {
      logger.error('InitialLoadGate: Failed to download initial organization data:', err);
      setError(err instanceof Error ? err.message : t('sync.initialLoadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [database, t]);

  useEffect(() => {
    checkAndRunInitialLoad();
  }, [checkAndRunInitialLoad]);

  if (isReady) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-steel-900 flex flex-col items-center justify-center p-4 text-white">
      <div className="w-full max-w-sm rounded-3xl bg-slate-800/80 border border-white/10 p-6 shadow-2xl flex flex-col items-center text-center">
        <JmeLogo className="w-16 h-16 rounded-2xl shadow-lg mb-4" />

        <h2 className="text-lg font-bold text-slate-100 mb-1">
          {t('sync.initialLoading')}
        </h2>
        <p className="text-xs text-slate-400 mb-6 max-w-xs">
          {t('sync.initialLoadingSubtitle')}
        </p>

        {isLoading && (
          <div className="flex flex-col items-center justify-center py-4 space-y-3">
            <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
            <span className="text-xs text-brand-300 font-semibold tracking-wide">
              {t('sync.syncing')}
            </span>
          </div>
        )}

        {error && (
          <div className="w-full space-y-4">
            <div className="p-3.5 rounded-xl bg-rose-500/20 border border-rose-500/30 text-rose-200 text-xs flex items-start space-x-2 text-left">
              <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{error}</div>
            </div>

            <div className="flex flex-col space-y-2 w-full pt-2">
              <button
                onClick={() => checkAndRunInitialLoad()}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold shadow-md flex items-center justify-center space-x-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{t('sync.retryInitialLoad')}</span>
              </button>

              <button
                onClick={() => setIsReady(true)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium flex items-center justify-center space-x-1.5 transition-colors"
              >
                <span>Continue offline</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
