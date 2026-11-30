import { useEffect, useState } from 'react';
import { syncEngine } from './syncEngine';
import type { SyncEngineStatus } from './types';

export function useSyncStatus(): SyncEngineStatus {
  const [status, setStatus] = useState<SyncEngineStatus>({
    isSyncing: false,
    pendingCount: 0,
    conflictCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });

  useEffect(() => {
    const unsubscribe = syncEngine.subscribe((newStatus) => {
      setStatus(newStatus);
    });
    return unsubscribe;
  }, []);

  return status;
}
