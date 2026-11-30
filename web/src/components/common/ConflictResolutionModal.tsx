import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Smartphone,
  Cloud,
  Check,
  X,
  Loader2,
  Calendar,
  Clock,
} from 'lucide-react';
import type { AttendanceConflictItem, ResolutionChoice } from '../../sync/conflictResolver';

export interface ConflictResolutionModalProps {
  conflict: AttendanceConflictItem;
  onResolve: (choice: ResolutionChoice) => Promise<void> | void;
  onClose: () => void;
}

export const ConflictResolutionModal: React.FC<ConflictResolutionModalProps> = ({
  conflict,
  onResolve,
  onClose,
}) => {
  const { t } = useTranslation();
  const [isResolving, setIsResolving] = useState<boolean>(false);
  const [activeChoice, setActiveChoice] = useState<ResolutionChoice | null>(null);

  const handleChoice = async (choice: ResolutionChoice) => {
    setIsResolving(true);
    setActiveChoice(choice);
    try {
      await onResolve(choice);
    } finally {
      setIsResolving(false);
      setActiveChoice(null);
    }
  };

  const statusColors = (status: string) => {
    switch (status) {
      case 'PRESENT':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'ABSENT':
        return 'bg-rose-100 text-rose-800 border-rose-300';
      case 'HALF_DAY':
        return 'bg-amber-100 text-amber-800 border-amber-300';
      case 'LEAVE':
        return 'bg-violet-100 text-violet-800 border-violet-300';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-300';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-dialog-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="bg-rose-50 border-b border-rose-200 p-4 sm:p-5 flex items-start justify-between">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 id="conflict-dialog-title" className="text-base font-bold text-rose-950">
                {t('conflict.modalTitle')}
              </h3>
              <p className="text-xs text-rose-800 font-semibold mt-0.5">
                {conflict.workerName} • {conflict.workDate}
              </p>
              <p className="text-[11px] text-rose-600 mt-0.5">{conflict.reason}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isResolving}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white/60 transition-colors"
            aria-label={t('common.close') || 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Comparison */}
        <div className="p-4 sm:p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            {t('conflict.modalSubtitle')}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 1. Device Version */}
            <div className="rounded-2xl border-2 border-brand-200 bg-brand-50/30 p-3.5 flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-1.5 text-xs font-bold text-brand-900 pb-2 mb-2 border-b border-brand-200/60">
                  <Smartphone className="w-4 h-4 text-brand-600" />
                  <span>{t('conflict.deviceVersion')}</span>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      {t('conflict.statusLabel')}
                    </span>
                    <span
                      className={`inline-block px-2 py-0.5 mt-0.5 rounded-md text-xs font-bold border ${statusColors(
                        conflict.local.status
                      )}`}
                    >
                      {conflict.local.status}
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      {t('conflict.otLabel')}
                    </span>
                    <span className="font-semibold text-slate-800 flex items-center space-x-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>
                        {conflict.local.otHours > 0
                          ? `+${conflict.local.otHours}h`
                          : t('conflict.none')}
                      </span>
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      {t('conflict.noteLabel')}
                    </span>
                    <span className="text-slate-700 italic block truncate">
                      {conflict.local.note || t('conflict.none')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 pt-2 border-t border-brand-100 text-[10px] text-slate-400 flex items-center space-x-1">
                <Calendar className="w-3 h-3 text-slate-400" />
                <span>
                  {new Date(conflict.local.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>

            {/* 2. Server Version */}
            <div className="rounded-2xl border-2 border-slate-200 bg-slate-50/60 p-3.5 flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-800 pb-2 mb-2 border-b border-slate-200">
                  <Cloud className="w-4 h-4 text-slate-600" />
                  <span>{t('conflict.serverVersion')}</span>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      {t('conflict.statusLabel')}
                    </span>
                    <span
                      className={`inline-block px-2 py-0.5 mt-0.5 rounded-md text-xs font-bold border ${statusColors(
                        conflict.server.status
                      )}`}
                    >
                      {conflict.server.status}
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      {t('conflict.otLabel')}
                    </span>
                    <span className="font-semibold text-slate-800 flex items-center space-x-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>
                        {conflict.server.otHours > 0
                          ? `+${conflict.server.otHours}h`
                          : t('conflict.none')}
                      </span>
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      {t('conflict.noteLabel')}
                    </span>
                    <span className="text-slate-700 italic block truncate">
                      {conflict.server.note || t('conflict.none')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 pt-2 border-t border-slate-200 text-[10px] text-slate-400 flex items-center justify-between">
                <span>
                  {new Date(conflict.server.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                {conflict.server.serverVersion && (
                  <span className="font-mono text-[9px] bg-slate-200 px-1 py-0.2 rounded text-slate-600">
                    v{conflict.server.serverVersion}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Resolution Buttons */}
          <div className="flex flex-col gap-2.5 pt-3">
            <button
              type="button"
              disabled={isResolving}
              onClick={() => handleChoice('keepLocal')}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white font-bold text-xs shadow-md flex items-center justify-between transition-all focus:outline-none focus:ring-4 focus:ring-brand-500/30 disabled:opacity-50"
            >
              <div className="text-left">
                <div className="font-bold">{t('conflict.keepDeviceVersion')}</div>
                <div className="text-[10px] text-brand-100 font-normal">
                  {t('conflict.keepDeviceDesc')}
                </div>
              </div>
              {isResolving && activeChoice === 'keepLocal' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4 text-brand-200" />
              )}
            </button>

            <button
              type="button"
              disabled={isResolving}
              onClick={() => handleChoice('acceptServer')}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-900 active:bg-black text-white font-bold text-xs shadow flex items-center justify-between transition-all focus:outline-none focus:ring-4 focus:ring-slate-700/30 disabled:opacity-50"
            >
              <div className="text-left">
                <div className="font-bold">{t('conflict.acceptServerVersion')}</div>
                <div className="text-[10px] text-slate-300 font-normal">
                  {t('conflict.acceptServerDesc')}
                </div>
              </div>
              {isResolving && activeChoice === 'acceptServer' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4 text-slate-400" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
