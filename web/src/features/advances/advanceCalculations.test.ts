import { describe, expect, it } from 'vitest';
import type { AdvanceRecord } from '../../db/types';
import {
  classifyAdvanceEntry,
  getReversedAdvanceIds,
  summarizeWorkerAdvances,
} from './advanceCalculations';

function makeAdvance(overrides: Partial<AdvanceRecord>): AdvanceRecord {
  return {
    id: 'adv-1',
    workerId: 'w-1',
    amount: '1000.00',
    advanceDate: '2026-11-01',
    note: null,
    recoveredAmount: '0.00',
    reversesId: null,
    updatedAt: '2026-11-01T10:00:00Z',
    syncStatus: 'synced',
    serverVersion: 1,
    deletedAt: null,
    ...overrides,
  };
}

describe('advanceCalculations', () => {
  it('sums advances, recoveries, and reversals using exact integer paise', () => {
    const records: AdvanceRecord[] = [
      makeAdvance({ id: 'a1', amount: '1500.50', recoveredAmount: '0.00' }),
      makeAdvance({ id: 'a2', amount: '500.25', recoveredAmount: '0.00' }),
      makeAdvance({ id: 'a3', amount: '0.00', recoveredAmount: '750.25' }),
      makeAdvance({ id: 'a4', amount: '-500.25', recoveredAmount: '0.00', reversesId: 'a2' }),
    ];

    const summary = summarizeWorkerAdvances(records);
    expect(summary.totalAdvanced).toBe('1500.50');
    expect(summary.totalRecovered).toBe('750.25');
    expect(summary.outstandingBalance).toBe('750.25');
  });

  it('ignores soft-deleted records and identifies reversed IDs', () => {
    const records: AdvanceRecord[] = [
      makeAdvance({ id: 'a1', amount: '1000.00' }),
      makeAdvance({ id: 'a2', amount: '-1000.00', reversesId: 'a1' }),
      makeAdvance({ id: 'a3', amount: '500.00', deletedAt: '2026-11-02T00:00:00Z' }),
    ];

    const summary = summarizeWorkerAdvances(records);
    expect(summary.totalAdvanced).toBe('0.00');
    expect(summary.outstandingBalance).toBe('0.00');

    const reversed = getReversedAdvanceIds(records);
    expect(reversed.has('a1')).toBe(true);
    expect(reversed.has('a2')).toBe(false);
  });

  it('classifies advance, recovery, and reversal entries accurately', () => {
    expect(classifyAdvanceEntry(makeAdvance({ amount: '500.00', recoveredAmount: '0.00' }))).toBe(
      'advance'
    );
    expect(classifyAdvanceEntry(makeAdvance({ amount: '0.00', recoveredAmount: '200.00' }))).toBe(
      'recovery'
    );
    expect(
      classifyAdvanceEntry(makeAdvance({ amount: '-500.00', reversesId: 'a1' }))
    ).toBe('reversal');
  });
});
