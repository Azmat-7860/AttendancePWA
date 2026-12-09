import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  IndianRupee,
  Plus,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import {
  useAllAdvances,
  useAllWorkers,
  useAttendanceInRange,
  useWorkerPayments,
} from '../../db/hooks';
import { addPaymentOffline } from '../../db/repositories';
import { SyncBadge } from '../../components/common/SyncBadge';
import { formatPaise, parsePaise } from '../payroll/money';
import { buildPayrollReport } from '../payroll/payrollReport';
import { summarizeWorkerPayments } from './paymentCalculations';

const AMOUNT_REGEX = /^\d+(?:\.\d{1,2})?$/;

function currentMonthRange(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const mm = String(m + 1).padStart(2, '0');
  const lastDay = new Date(y, m + 1, 0).getDate();
  return {
    from: `${y}-${mm}-01`,
    to: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export const PaymentsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { workerId: routeWorkerId } = useParams<{ workerId?: string }>();
  const [searchParams] = useSearchParams();
  const isOwner = user?.role === 'OWNER';

  const defaultRange = useMemo(() => currentMonthRange(), []);
  const periodStart = searchParams.get('from') || defaultRange.from;
  const periodEnd = searchParams.get('to') || defaultRange.to;

  const workers = useAllWorkers();
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>(routeWorkerId ?? '');

  useEffect(() => {
    if (routeWorkerId) {
      setSelectedWorkerId(routeWorkerId);
    } else if (!selectedWorkerId && workers.length > 0) {
      setSelectedWorkerId(workers[0].id);
    }
  }, [routeWorkerId, workers, selectedWorkerId]);

  const attendance = useAttendanceInRange(periodStart, periodEnd);
  const advances = useAllAdvances();
  const payments = useWorkerPayments(selectedWorkerId || null);

  const workerPayrollLine = useMemo(() => {
    if (!selectedWorkerId) return undefined;
    const worker = workers.find((w) => w.id === selectedWorkerId);
    if (!worker) return undefined;
    const report = buildPayrollReport({
      workers: [worker],
      attendance,
      advances,
      from: periodStart,
      to: periodEnd,
    });
    return report.workers[0];
  }, [selectedWorkerId, workers, attendance, advances, periodStart, periodEnd]);

  const paymentSummary = useMemo(
    () =>
      summarizeWorkerPayments(
        payments,
        workerPayrollLine?.net ?? '0.00',
        periodStart,
        periodEnd
      ),
    [payments, workerPayrollLine?.net, periodStart, periodEnd]
  );

  // Record Payment Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [dateInput, setDateInput] = useState(todayIsoDate);
  const [modeInput, setModeInput] = useState('CASH');
  const [formError, setFormError] = useState<string | null>(null);

  const handleWorkerChange = (nextWorkerId: string) => {
    setSelectedWorkerId(nextWorkerId);
    if (nextWorkerId) {
      navigate(`/payments/${nextWorkerId}?from=${periodStart}&to=${periodEnd}`, {
        replace: true,
      });
    }
  };

  const openModal = () => {
    const suggested =
      paymentSummary.pendingBalancePaise > 0n ? paymentSummary.pendingBalance : '';
    setAmountInput(suggested);
    setDateInput(todayIsoDate());
    setModeInput('CASH');
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkerId) return;

    const trimmedAmount = amountInput.trim();
    if (!AMOUNT_REGEX.test(trimmedAmount)) {
      setFormError(t('payments.invalidAmount'));
      return;
    }

    const paise = parsePaise(trimmedAmount);
    if (paise <= 0n) {
      setFormError(t('payments.invalidAmount'));
      return;
    }

    if (!dateInput) {
      setFormError(t('payments.invalidDate'));
      return;
    }

    await addPaymentOffline({
      workerId: selectedWorkerId,
      periodStart,
      periodEnd,
      gross: workerPayrollLine?.gross ?? '0.00',
      deductions: workerPayrollLine?.advancesRecovered ?? '0.00',
      net: workerPayrollLine?.net ?? '0.00',
      paidAmount: formatPaise(paise),
      paidOn: `${dateInput}T12:00:00.000Z`,
      mode: modeInput,
    });

    setIsModalOpen(false);
  };

  const selectedWorker = workers.find((w) => w.id === selectedWorkerId);

  return (
    <div className="space-y-4 pb-8">
      {/* Header */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <Link
            to="/payroll"
            className="inline-flex items-center text-xs font-semibold text-slate-600 hover:text-steel-900 min-h-[48px] px-2 -ml-2 rounded-xl"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            <span>{t('payments.backToPayroll')}</span>
          </Link>
          <span className="text-xs font-semibold text-slate-500">
            {t('payments.periodLabel', { from: periodStart, to: periodEnd })}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-steel-900 tracking-wide uppercase flex items-center">
              <IndianRupee className="w-6 h-6 mr-2 text-brand-600" />
              {t('payments.title')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('payments.subtitle')}</p>
          </div>

          {isOwner && selectedWorkerId && (
            <button
              type="button"
              onClick={openModal}
              className="inline-flex items-center justify-center px-4 py-2.5 bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white text-xs font-bold rounded-xl shadow-sm min-h-[48px] transition-colors"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              <span>{t('payments.recordPaymentButton')}</span>
            </button>
          )}
        </div>

        {/* Worker Selector */}
        <div className="mt-4">
          <label
            htmlFor="paymentWorkerSelect"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            {t('payments.selectWorker')}
          </label>
          <select
            id="paymentWorkerSelect"
            value={selectedWorkerId}
            onChange={(e) => handleWorkerChange(e.target.value)}
            className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
          >
            <option value="">{t('payments.noWorkerSelected')}</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.skill})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Supervisor read-only notice */}
      {!isOwner && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center text-xs text-amber-800">
          <ShieldAlert className="w-4 h-4 mr-2 text-amber-600 flex-shrink-0" />
          <span>{t('payments.supervisorNotice')}</span>
        </div>
      )}

      {selectedWorker && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                {t('payments.netPay')}
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-steel-900 tabular-nums mt-1">
                ₹{paymentSummary.netPay}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                {t('payments.totalPaid')}
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums mt-1">
                ₹{paymentSummary.totalPaid}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                {t('payments.pendingBalance')}
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-brand-700 tabular-nums mt-1">
                ₹{paymentSummary.pendingBalance}
              </div>
            </div>
          </div>

          {/* Payment History */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider px-1">
              {t('payments.historyTitle')}
            </h3>

            {payments.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 text-slate-500 text-sm">
                <Banknote className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                {t('payments.noPayments')}
              </div>
            ) : (
              payments.map((entry) => {
                const isPending = entry.syncStatus === 'pending';
                const paidDate = entry.paidOn ? entry.paidOn.slice(0, 10) : '';

                return (
                  <div
                    key={entry.id}
                    className={`bg-white rounded-2xl shadow-sm p-4 border-2 transition-colors ${
                      isPending
                        ? 'border-dashed border-amber-500'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full uppercase bg-slate-100 text-steel-900">
                            {entry.mode}
                          </span>
                          <SyncBadge syncStatus={entry.syncStatus} />
                        </div>

                        <div className="text-xs text-slate-500 mt-1.5">
                          {paidDate} · {t('payments.periodLabel', {
                            from: entry.periodStart,
                            to: entry.periodEnd,
                          })}
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0">
                        <div className="text-base font-extrabold text-emerald-700 tabular-nums">
                          ₹{entry.paidAmount}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Record Payment Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">
                {t('payments.modalTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label={t('payments.cancel')}
                className="text-slate-400 hover:text-slate-600 p-2 rounded-lg min-h-[48px] min-w-[48px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="mt-4 space-y-4">
              {formError && (
                <div className="p-2.5 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs">
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="paymentAmount"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('payments.amountLabel')} *
                </label>
                <input
                  id="paymentAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder={t('payments.amountPlaceholder')}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
                />
              </div>

              <div>
                <label
                  htmlFor="paymentDate"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('payments.dateLabel')} *
                </label>
                <input
                  id="paymentDate"
                  type="date"
                  required
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
                />
              </div>

              <div>
                <label
                  htmlFor="paymentMode"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('payments.modeLabel')} *
                </label>
                <select
                  id="paymentMode"
                  value={modeInput}
                  onChange={(e) => setModeInput(e.target.value)}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
                >
                  <option value="CASH">{t('payments.modeCash')}</option>
                  <option value="UPI">{t('payments.modeUpi')}</option>
                  <option value="BANK_TRANSFER">{t('payments.modeBank')}</option>
                </select>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl min-h-[48px]"
                >
                  {t('payments.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white rounded-xl shadow min-h-[48px] flex items-center space-x-1"
                >
                  <CheckCircle2 className="w-4 h-4 mr-1" />
                  <span>{t('payments.savePayment')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
