import type { PaymentRecord } from '../../db/types';
import { formatPaise, parsePaise } from '../payroll/money';

export interface WorkerPaymentSummary {
  netPayPaise: bigint;
  totalPaidPaise: bigint;
  pendingBalancePaise: bigint;
  netPay: string;
  totalPaid: string;
  pendingBalance: string;
}

/**
 * Computes exact integer-paise payment totals and pending balance for a worker
 * in a given period [periodStart, periodEnd].
 */
export function summarizeWorkerPayments(
  payments: readonly PaymentRecord[],
  netPay: string,
  periodStart?: string,
  periodEnd?: string
): WorkerPaymentSummary {
  const netPayPaise = parsePaise(netPay || '0.00');
  let totalPaidPaise = 0n;

  for (const row of payments) {
    if (row.deletedAt !== null) continue;
    if (periodStart && periodEnd) {
      if (row.periodStart !== periodStart || row.periodEnd !== periodEnd) continue;
    }
    totalPaidPaise += parsePaise(row.paidAmount || '0.00');
  }

  const pendingBalancePaise = netPayPaise - totalPaidPaise;

  return {
    netPayPaise,
    totalPaidPaise,
    pendingBalancePaise,
    netPay: formatPaise(netPayPaise),
    totalPaid: formatPaise(totalPaidPaise),
    pendingBalance: formatPaise(pendingBalancePaise),
  };
}
