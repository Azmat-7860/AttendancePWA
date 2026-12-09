import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db, type AttendanceDatabase } from './database';
import {
  countUnsyncedChanges,
  listActiveSites,
  listActiveWorkers,
  listAdvancesByWorker,
  listAllAdvances,
  listAllPayments,
  listAllSites,
  listAllWorkers,
  listAttendanceBySiteAndDate,
  listAttendanceByWorker,
  listAttendanceByWorkerAndMonth,
  listAttendanceInRange,
  listPaymentsByWorker,
} from './repositories';
import { listAttendanceConflicts, type AttendanceConflictItem } from '../sync/conflictResolver';
import type { AdvanceRecord, AttendanceRecord, PaymentRecord, SiteRecord, WorkerRecord } from './types';

export function useLiveQuery<T>(
  querier: () => Promise<T> | T,
  deps: readonly unknown[],
  defaultValue: T
): T {
  const [value, setValue] = useState<T>(defaultValue);

  useEffect(() => {
    let cancelled = false;
    const subscription = liveQuery(querier).subscribe({
      next: (result) => {
        if (!cancelled) {
          setValue(result);
        }
      },
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return value;
}

export function useActiveSites(database: AttendanceDatabase = db): SiteRecord[] {
  return useLiveQuery(() => listActiveSites(database), [database], []);
}

export function useAllSites(database: AttendanceDatabase = db): SiteRecord[] {
  return useLiveQuery(() => listAllSites(database), [database], []);
}

export function useActiveWorkers(database: AttendanceDatabase = db): WorkerRecord[] {
  return useLiveQuery(() => listActiveWorkers(database), [database], []);
}

export function useAllWorkers(database: AttendanceDatabase = db): WorkerRecord[] {
  return useLiveQuery(() => listAllWorkers(database), [database], []);
}

export function useSiteAttendance(
  siteId: string | null,
  workDate: string,
  database: AttendanceDatabase = db
): AttendanceRecord[] {
  return useLiveQuery(
    () => (siteId ? listAttendanceBySiteAndDate(siteId, workDate, database) : []),
    [siteId, workDate, database],
    []
  );
}

export function useWorkerAttendance(
  workerId: string | null,
  database: AttendanceDatabase = db
): AttendanceRecord[] {
  return useLiveQuery(
    () => (workerId ? listAttendanceByWorker(workerId, database) : []),
    [workerId, database],
    []
  );
}

export function useWorkerMonthlyAttendance(
  workerId: string | null,
  monthKey: string,
  database: AttendanceDatabase = db
): AttendanceRecord[] {
  return useLiveQuery(
    () => (workerId && monthKey ? listAttendanceByWorkerAndMonth(workerId, monthKey, database) : []),
    [workerId, monthKey, database],
    []
  );
}

export function useUnsyncedCount(database: AttendanceDatabase = db): number {
  return useLiveQuery(() => countUnsyncedChanges(database), [database], 0);
}

export function useAttendanceConflicts(database: AttendanceDatabase = db): AttendanceConflictItem[] {
  return useLiveQuery(() => listAttendanceConflicts(database), [database], []);
}

export function useAllAdvances(database: AttendanceDatabase = db): AdvanceRecord[] {
  return useLiveQuery(() => listAllAdvances(database), [database], []);
}

export function useWorkerAdvances(
  workerId: string | null,
  database: AttendanceDatabase = db
): AdvanceRecord[] {
  return useLiveQuery(
    () => (workerId ? listAdvancesByWorker(workerId, database) : []),
    [workerId, database],
    []
  );
}

export function useAttendanceInRange(
  from: string,
  to: string,
  database: AttendanceDatabase = db
): AttendanceRecord[] {
  return useLiveQuery(
    () => listAttendanceInRange(from, to, database),
    [from, to, database],
    []
  );
}

export function useAllPayments(database: AttendanceDatabase = db): PaymentRecord[] {
  return useLiveQuery(() => listAllPayments(database), [database], []);
}

export function useWorkerPayments(
  workerId: string | null,
  database: AttendanceDatabase = db
): PaymentRecord[] {
  return useLiveQuery(
    () => (workerId ? listPaymentsByWorker(workerId, database) : []),
    [workerId, database],
    []
  );
}
