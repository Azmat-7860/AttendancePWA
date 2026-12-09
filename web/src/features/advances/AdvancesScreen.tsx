import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowDownCircle,
  CheckCircle2,
  Plus,
  RotateCcw,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import { useAllWorkers, useWorkerAdvances } from '../../db/hooks';
import { addAdvanceOffline, reverseAdvanceOffline } from '../../db/repositories';
import { SyncBadge } from '../../components/common/SyncBadge';
import type { AdvanceRecord } from '../../db/types';
import { formatPaise, parsePaise } from '../payroll/money';
import {
  classifyAdvanceEntry,
  getReversedAdvanceIds,
  summarizeWorkerAdvances,
} from './advanceCalculations';

type EntryModalMode = 'advance' | 'recovery' | null;

const AMOUNT_REGEX = /^\d+(?:\.\d{1,2})?$/;

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export const AdvancesScreen: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { workerId: routeWorkerId } = useParams<{ workerId?: string }>();
  const isOwner = user?.role === 'OWNER';

  const workers = useAllWorkers();
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>(routeWorkerId ?? '');

  useEffect(() => {
    if (routeWorkerId) {
      setSelectedWorkerId(routeWorkerId);
    } else if (!selectedWorkerId && workers.length > 0) {
      setSelectedWorkerId(workers[0].id);
    }
  }, [routeWorkerId, workers, selectedWorkerId]);

  const advances = useWorkerAdvances(selectedWorkerId || null);

  const summary = useMemo(() => summarizeWorkerAdvances(advances), [advances]);
  const reversedIds = useMemo(() => getReversedAdvanceIds(advances), [advances]);

  // Add / Recovery Modal state
  const [modalMode, setModalMode] = useState<EntryModalMode>(null);
  const [amountInput, setAmountInput] = useState('');
  const [dateInput, setDateInput] = useState(todayIsoDate);
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Reverse Confirmation Modal state
  const [reversingEntry, setReversingEntry] = useState<AdvanceRecord | null>(null);
  const [reverseNote, setReverseNote] = useState('');
  const [reverseError, setReverseError] = useState<string | null>(null);

  const handleWorkerChange = (nextWorkerId: string) => {
    setSelectedWorkerId(nextWorkerId);
    if (nextWorkerId) {
      navigate(`/advances/${nextWorkerId}`, { replace: true });
    }
  };

  const openModal = (mode: 'advance' | 'recovery') => {
    setModalMode(mode);
    setAmountInput('');
    setDateInput(todayIsoDate());
    setNoteInput('');
    setFormError(null);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkerId || !modalMode) return;

    const trimmedAmount = amountInput.trim();
    if (!AMOUNT_REGEX.test(trimmedAmount)) {
      setFormError(t('advances.invalidAmount'));
      return;
    }

    const paise = parsePaise(trimmedAmount);
    if (paise <= 0n) {
      setFormError(t('advances.invalidAmount'));
      return;
    }

    if (!dateInput) {
      setFormError(t('advances.invalidDate'));
      return;
    }

    const formatted = formatPaise(paise);
    const trimmedNote = noteInput.trim() || null;

    if (modalMode === 'advance') {
      await addAdvanceOffline({
        workerId: selectedWorkerId,
        amount: formatted,
        recoveredAmount: '0.00',
        advanceDate: dateInput,
        note: trimmedNote,
      });
    } else {
      await addAdvanceOffline({
        workerId: selectedWorkerId,
        amount: '0.00',
        recoveredAmount: formatted,
        advanceDate: dateInput,
        note: trimmedNote,
      });
    }

    setModalMode(null);
  };

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingEntry) return;
    setReverseError(null);
    try {
      await reverseAdvanceOffline(
        reversingEntry.id,
        reverseNote.trim() || null,
        todayIsoDate()
      );
      setReversingEntry(null);
      setReverseNote('');
    } catch (err) {
      setReverseError(err instanceof Error ? err.message : t('common.error'));
    }
  };

  const selectedWorker = workers.find((w) => w.id === selectedWorkerId);

  return (
    <div className="space-y-4 pb-8">
      {/* Header */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <Link
            to="/workers"
            className="inline-flex items-center text-xs font-semibold text-slate-600 hover:text-steel-900 min-h-[48px] px-2 -ml-2 rounded-xl"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            <span>{t('advances.backToWorkers')}</span>
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-steel-900 tracking-wide uppercase flex items-center">
              <Wallet className="w-6 h-6 mr-2 text-brand-600" />
              {t('advances.title')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('advances.subtitle')}</p>
          </div>

          {isOwner && selectedWorkerId && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openModal('recovery')}
                className="inline-flex items-center justify-center px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-steel-900 text-xs font-bold rounded-xl min-h-[48px] transition-colors"
              >
                <ArrowDownCircle className="w-4 h-4 mr-1.5 text-emerald-700" />
                <span>{t('advances.recordRecoveryButton')}</span>
              </button>
              <button
                type="button"
                onClick={() => openModal('advance')}
                className="inline-flex items-center justify-center px-4 py-2.5 bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white text-xs font-bold rounded-xl shadow-sm min-h-[48px] transition-colors"
              >
                <Plus className="w-4 h-4 mr-1.5" />
                <span>{t('advances.addAdvanceButton')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Worker Selector */}
        <div className="mt-4">
          <label
            htmlFor="advanceWorkerSelect"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            {t('advances.selectWorker')}
          </label>
          <select
            id="advanceWorkerSelect"
            value={selectedWorkerId}
            onChange={(e) => handleWorkerChange(e.target.value)}
            className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
          >
            <option value="">{t('advances.noWorkerSelected')}</option>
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
          <span>{t('advances.supervisorNotice')}</span>
        </div>
      )}

      {selectedWorker && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                {t('advances.totalAdvanced')}
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-steel-900 tabular-nums mt-1">
                ₹{summary.totalAdvanced}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                {t('advances.totalRecovered')}
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums mt-1">
                ₹{summary.totalRecovered}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                {t('advances.outstandingBalance')}
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-brand-700 tabular-nums mt-1">
                ₹{summary.outstandingBalance}
              </div>
            </div>
          </div>

          {/* Ledger */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider px-1">
              {t('advances.ledgerTitle')}
            </h3>

            {advances.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 text-slate-500 text-sm">
                <Wallet className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                {t('advances.noAdvances')}
              </div>
            ) : (
              advances.map((entry) => {
                const kind = classifyAdvanceEntry(entry);
                const isReversed = reversedIds.has(entry.id);
                const isPending = entry.syncStatus === 'pending';
                const displayAmount =
                  kind === 'recovery' ? entry.recoveredAmount : entry.amount;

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
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full uppercase ${
                              kind === 'advance'
                                ? 'bg-slate-100 text-steel-900'
                                : kind === 'recovery'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-800 border border-rose-200'
                            }`}
                          >
                            {kind === 'advance'
                              ? t('advances.kindAdvance')
                              : kind === 'recovery'
                                ? t('advances.kindRecovery')
                                : t('advances.kindReversal')}
                          </span>

                          {isReversed && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                              {t('advances.reversedTag')}
                            </span>
                          )}

                          <SyncBadge syncStatus={entry.syncStatus} />
                        </div>

                        <div className="text-xs text-slate-500 mt-1.5">
                          {entry.advanceDate}
                          {entry.note ? ` — ${entry.note}` : ''}
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0">
                        <div
                          className={`text-base font-extrabold tabular-nums ${
                            kind === 'recovery'
                              ? 'text-emerald-700'
                              : kind === 'reversal'
                                ? 'text-rose-700'
                                : 'text-steel-900'
                          }`}
                        >
                          ₹{displayAmount}
                        </div>
                      </div>
                    </div>

                    {isOwner && kind !== 'reversal' && !isReversed && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setReversingEntry(entry);
                            setReverseNote('');
                            setReverseError(null);
                          }}
                          className="inline-flex items-center text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl px-3 py-2 min-h-[48px]"
                        >
                          <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                          <span>{t('advances.reverseButton')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Add Advance / Record Recovery Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">
                {modalMode === 'advance'
                  ? t('advances.addModalTitle')
                  : t('advances.recoveryModalTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label={t('advances.cancel')}
                className="text-slate-400 hover:text-slate-600 p-2 rounded-lg min-h-[48px] min-w-[48px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="mt-4 space-y-4">
              {formError && (
                <div className="p-2.5 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs">
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="advanceAmount"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('advances.amountLabel')} *
                </label>
                <input
                  id="advanceAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder={t('advances.amountPlaceholder')}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
                />
              </div>

              <div>
                <label
                  htmlFor="advanceDate"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('advances.dateLabel')} *
                </label>
                <input
                  id="advanceDate"
                  type="date"
                  required
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
                />
              </div>

              <div>
                <label
                  htmlFor="advanceNote"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('advances.noteLabel')}
                </label>
                <input
                  id="advanceNote"
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={t('advances.notePlaceholder')}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl min-h-[48px]"
                >
                  {t('advances.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white rounded-xl shadow min-h-[48px] flex items-center space-x-1"
                >
                  <CheckCircle2 className="w-4 h-4 mr-1" />
                  <span>
                    {modalMode === 'advance'
                      ? t('advances.saveAdvance')
                      : t('advances.saveRecovery')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reverse Entry Confirmation Modal */}
      {reversingEntry && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">
                {t('advances.reverseConfirmTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setReversingEntry(null)}
                aria-label={t('advances.cancel')}
                className="text-slate-400 hover:text-slate-600 p-2 rounded-lg min-h-[48px] min-w-[48px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReverse} className="mt-4 space-y-4">
              <p className="text-xs text-slate-600">{t('advances.reverseConfirmDesc')}</p>

              {reverseError && (
                <div className="p-2.5 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs">
                  {reverseError}
                </div>
              )}

              <div>
                <label
                  htmlFor="reverseNote"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t('advances.noteLabel')}
                </label>
                <input
                  id="reverseNote"
                  type="text"
                  value={reverseNote}
                  onChange={(e) => setReverseNote(e.target.value)}
                  placeholder={t('advances.reverseNotePlaceholder')}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[48px]"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setReversingEntry(null)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl min-h-[48px]"
                >
                  {t('advances.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow min-h-[48px] flex items-center space-x-1"
                >
                  <RotateCcw className="w-4 h-4 mr-1" />
                  <span>{t('advances.confirmReverse')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
