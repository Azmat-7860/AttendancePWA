import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Mail,
  Plus,
  Save,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Building2,
  Calendar,
  FileText,
  ShieldCheck,
  ChevronRight,
  Activity,
} from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import {
  ApiHttpError,
  reportRecipientsApi,
  ReportRecipientsApiClient,
  type ReportRecipientInput,
} from './reportRecipientsApi';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface EditableRecipient {
  key: string;
  email: string;
  name: string;
  active: boolean;
}

export interface SettingsScreenProps {
  apiClient?: ReportRecipientsApiClient;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  apiClient = reportRecipientsApi,
}) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isOwner = user?.role === 'OWNER';

  const [recipients, setRecipients] = useState<EditableRecipient[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const loadRecipients = useCallback(async () => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await apiClient.getRecipients();
      setRecipients(
        list.map((r) => ({
          key: r.id,
          email: r.email,
          name: r.name ?? '',
          active: r.active,
        }))
      );
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) {
        setError(t('settings.authRequired'));
      } else {
        setError(err instanceof Error ? err.message : t('settings.loadError'));
      }
    } finally {
      setLoading(false);
    }
  }, [apiClient, isOwner, t]);

  useEffect(() => {
    void loadRecipients();
  }, [loadRecipients]);

  const handleAddRecipient = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);

    const trimmedEmail = newEmail.trim();
    if (!EMAIL_REGEX.test(trimmedEmail) || trimmedEmail.length > 255) {
      setError(t('settings.invalidEmail'));
      return;
    }

    const normalizedEmail = trimmedEmail.toLowerCase();
    if (recipients.some((r) => r.email.toLowerCase() === normalizedEmail)) {
      setError(t('settings.duplicateEmail'));
      return;
    }

    setRecipients((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${normalizedEmail}`,
        email: normalizedEmail,
        name: newName.trim().slice(0, 255),
        active: true,
      },
    ]);
    setNewEmail('');
    setNewName('');
  };

  const handleToggleActive = (key: string) => {
    setSavedNotice(false);
    setRecipients((prev) =>
      prev.map((r) => (r.key === key ? { ...r, active: !r.active } : r))
    );
  };

  const handleRemove = (key: string) => {
    setSavedNotice(false);
    setRecipients((prev) => prev.filter((r) => r.key !== key));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const payload: ReportRecipientInput[] = recipients.map((r) => ({
        email: r.email.trim().toLowerCase(),
        name: r.name.trim() ? r.name.trim() : null,
        active: r.active,
      }));
      const saved = await apiClient.updateRecipients(payload);
      setRecipients(
        saved.map((r) => ({
          key: r.id,
          email: r.email,
          name: r.name ?? '',
          active: r.active,
        }))
      );
      setSavedNotice(true);
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) {
        setError(t('settings.authRequired'));
      } else {
        setError(err instanceof Error ? err.message : t('settings.saveError'));
      }
    } finally {
      setSaving(false);
    }
  };

  const navLinks = [
    {
      to: '/sites',
      title: t('nav.sites'),
      description: t('settings.sitesDesc'),
      icon: Building2,
    },
    {
      to: '/attendance/history',
      title: t('nav.history'),
      description: t('settings.historyDesc'),
      icon: Calendar,
    },
    {
      to: '/reports',
      title: t('nav.reports'),
      description: t('settings.reportsDesc'),
      icon: FileText,
    },
    {
      to: '/diagnostics',
      title: t('diagnostics.navTitle'),
      description: t('settings.diagnosticsDesc'),
      icon: Activity,
    },
    ...(isOwner
      ? [
          {
            to: '/team',
            title: t('nav.team'),
            description: t('settings.teamDesc'),
            icon: ShieldCheck,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      {/* Quick Navigation Links */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-sm">
        <h2 className="text-lg font-extrabold text-steel-900 mb-3">
          {t('settings.manageTitle')}
        </h2>
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="flex items-center justify-between gap-3 px-4 py-3 min-h-[56px] bg-white hover:bg-slate-50 active:bg-slate-100 transition-colors"
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-steel-800 flex items-center justify-center flex-shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-steel-900 truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {item.description}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 flex-shrink-0" />
              </Link>
            );
          })}
        </div>
      </div>

      {/* Owner-only Monthly Report Recipients */}
      {isOwner && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-sm">
          <div className="flex items-center space-x-2.5 mb-1">
            <Mail className="w-5 h-5 text-brand-600" />
            <h2 className="text-lg font-extrabold text-steel-900">
              {t('settings.recipientsTitle')}
            </h2>
          </div>
          <p className="text-sm text-slate-600 mb-4">
            {t('settings.recipientsSubtitle')}
          </p>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-center space-x-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {savedNotice && (
            <div
              role="status"
              className="mb-4 flex items-center space-x-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-sm text-emerald-800"
            >
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{t('settings.savedSuccess')}</span>
            </div>
          )}

          <form onSubmit={handleAddRecipient} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-5">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder={t('settings.emailPlaceholder')}
              aria-label={t('settings.emailLabel')}
              className="min-h-[48px] rounded-lg border border-slate-300 px-3 text-sm text-steel-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
              required
            />
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('settings.namePlaceholder')}
              aria-label={t('settings.nameLabel')}
              className="min-h-[48px] rounded-lg border border-slate-300 px-3 text-sm text-steel-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            <button
              type="submit"
              className="min-h-[48px] inline-flex items-center justify-center space-x-1.5 rounded-lg bg-steel-800 text-white font-semibold text-sm px-4 hover:bg-steel-900 active:bg-slate-950 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t('settings.addRecipient')}</span>
            </button>
          </form>

          {loading ? (
            <p className="text-sm text-slate-500 py-4">{t('common.loading')}</p>
          ) : recipients.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 border border-dashed border-slate-200 rounded-lg text-center">
              {t('settings.emptyRecipients')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 border border-slate-200 rounded-lg mb-5">
              {recipients.map((r) => (
                <li
                  key={r.key}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 bg-white"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-steel-900 truncate">
                      {r.email}
                    </div>
                    {r.name && (
                      <div className="text-xs text-slate-500 truncate">{r.name}</div>
                    )}
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(r.key)}
                      className={`min-h-[48px] px-3 rounded-lg text-xs font-bold border transition-colors ${
                        r.active
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-slate-100 text-slate-600 border-slate-300'
                      }`}
                    >
                      {r.active ? t('settings.active') : t('settings.paused')}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemove(r.key)}
                      aria-label={t('settings.removeRecipient')}
                      className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void handleSave()}
              className="min-h-[48px] inline-flex items-center justify-center space-x-2 rounded-lg bg-brand-600 text-white font-bold text-sm px-5 hover:bg-brand-700 disabled:opacity-50 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? t('settings.saving') : t('settings.saveRecipients')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
