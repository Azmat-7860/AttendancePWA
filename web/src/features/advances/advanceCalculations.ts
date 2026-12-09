import { formatPaise, parsePaise } from '../payroll/money';
import type { AdvanceRecord } from '../../db/types';

export type AdvanceEntryKind = 'advance' | 'recovery' | 'reversal';

export interface WorkerAdvanceSummary {
  totalAdvancedPaise: bigint;
  totalRecoveredPaise: bigint;
  outstandingPaise: bigint;
  totalAdvanced: string;
  totalRecovered: string;
  outstandingBalance: string;
}

/**
 * Computes exact integer-paise totals for a worker's append-only advance ledger.
 */
export function summarizeWorkerAdvances(advances: readonly AdvanceRecord[]): WorkerAdvanceSummary {
  let totalAdvancedPaise = 0n;
  let totalRecoveredPaise = 0n;

  for (const row of advances) {
    if (row.deletedAt !== null) continue;
    totalAdvancedPaise += parsePaise(row.amount);
    totalRecoveredPaise += parsePaise(row.recoveredAmount);
  }

  const outstandingPaise = totalAdvancedPaise - totalRecoveredPaise;

  return {
    totalAdvancedPaise,
    totalRecoveredPaise,
    outstandingPaise,
    totalAdvanced: formatPaise(totalAdvancedPaise),
    totalRecovered: formatPaise(totalRecoveredPaise),
    outstandingBalance: formatPaise(outstandingPaise),
  };
}

/**
 * Returns the set of advance IDs that already have an active reversing entry.
 */
export function getReversedAdvanceIds(advances: readonly AdvanceRecord[]): Set<string> {
  const reversed = new Set<string>();
  for (const row of advances) {
    if (row.deletedAt === null && row.reversesId) {
      reversed.add(row.reversesId);
    }
  }
  return reversed;
}

/**
 * Classifies an advance ledger entry for display.
 */
export function classifyAdvanceEntry(record: AdvanceRecord): AdvanceEntryKind {
  if (record.reversesId !== null) {
    return 'reversal';
  }
  if (parsePaise(record.amount) === 0n && parsePaise(record.recoveredAmount) > 0n) {
    return 'recovery';
  }
  return 'advance';
}
