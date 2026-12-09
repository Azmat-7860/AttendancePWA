import { describe, expect, it } from 'vitest';
import type { PaymentRecord } from '../../db/types';
import { summarizeWorkerPayments } from './paymentCalculations';

function makePayment(overrides: Partial<PaymentRecord>): PaymentRecord {
  return {
    id: 'pay-1',
    workerId: 'w-1',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    gross: '5000.00',
    deductions: '0.00',
    net: '5000.00',
    paidAmount: '2000.00',
    paidOn: '2026-11-15T10:00:00Z',
    mode: 'CASH',
    updatedAt: '2026-11-15T10:00:00Z',
    syncStatus: 'synced',
    serverVersion: 1,
    deletedAt: null,
    ...overrides,
  };
}

describe('paymentCalculations (T3-05)', () => {
  it('sums partial payments and calculates pending balance for a period', () => {
    const payments: PaymentRecord[] = [
      makePayment({ id: 'p1', paidAmount: '2000.00' }),
      makePayment({ id: 'p2', paidAmount: '1250.50' }),
      makePayment({
        id: 'p-other-period',
        periodStart: '2026-10-01',
        periodEnd: '2026-10-31',
        paidAmount: '4000.00',
      }),
      makePayment({ id: 'p-deleted', paidAmount: '500.00', deletedAt: '2026-11-16T00:00:00Z' }),
    ];

    const summary = summarizeWorkerPayments(payments, '5000.00', '2026-11-01', '2026-11-30');
    expect(summary.totalPaid).toBe('3250.50');
    expect(summary.pendingBalance).toBe('1749.50');
  });
});
