import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, MapPin, Building2, ShieldAlert, CheckCircle2, X, Search, Edit3 } from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import { useAllSites, useAllWorkers } from '../../db/hooks';
import { saveSiteOffline, toggleSiteActiveOffline } from '../../db/repositories';
import { SyncBadge } from '../../components/common/SyncBadge';
import type { SiteRecord } from '../../db/types';

export const SitesScreen: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isOwner = user?.role === 'OWNER';

  // Live queries from Dexie
  const sites = useAllSites();
  const workers = useAllWorkers();

  // Search and filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Modal state (for add and edit)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<SiteRecord | null>(null);
  const [siteName, setSiteName] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Compute crew count per site
  const crewCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of workers) {
      if (w.active && w.siteId) {
        counts.set(w.siteId, (counts.get(w.siteId) ?? 0) + 1);
      }
    }
    return counts;
  }, [workers]);

  // Filtered sites
  const filteredSites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sites.filter((site) => {
      // Search filter
      const matchesSearch =
        !q ||
        site.name.toLowerCase().includes(q) ||
        site.location.toLowerCase().includes(q);

      // Status filter
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && site.active) ||
        (statusFilter === 'INACTIVE' && !site.active);

      return matchesSearch && matchesStatus;
    });
  }, [sites, searchQuery, statusFilter]);

  const openCreateModal = () => {
    setEditingSite(null);
    setSiteName('');
    setSiteAddress('');
    setError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (site: SiteRecord) => {
    setEditingSite(site);
    setSiteName(site.name);
    setSiteAddress(site.location);
    setError(null);
    setIsModalOpen(true);
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = siteName.trim();
    if (!trimmedName) {
      setError(t('sites.nameLabel') + ' is required');
      return;
    }

    const duplicate = sites.some(
      (s) =>
        s.id !== editingSite?.id &&
        s.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      setError('A site with this name already exists');
      return;
    }

    try {
      if (editingSite) {
        await saveSiteOffline({
          id: editingSite.id,
          name: trimmedName,
          location: siteAddress.trim(),
          active: editingSite.active,
        });
      } else {
        await saveSiteOffline({
          name: trimmedName,
          location: siteAddress.trim(),
          active: true,
        });
      }

      setIsModalOpen(false);
      setEditingSite(null);
      setSiteName('');
      setSiteAddress('');
      setError(null);
    } catch (err) {
      setError((err as Error).message || 'Failed to save site');
    }
  };

  const handleToggleStatus = async (site: SiteRecord) => {
    if (!isOwner) return;
    try {
      await toggleSiteActiveOffline(site.id, !site.active);
    } catch (err) {
      // Error handling
      console.error('Failed to toggle site status:', err);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between bg-white p-4 rounded-2xl border border-slate-200 shadow-sm gap-3">
        <div>
          <h2 className="text-xl font-bold text-steel-900 flex items-center space-x-2">
            <Building2 className="w-5 h-5 text-brand-600" />
            <span>{t('sites.title')}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">{t('sites.subtitle')}</p>
        </div>

        {isOwner && (
          <button
            onClick={openCreateModal}
            className="bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white font-bold text-xs px-4 py-3 rounded-xl shadow min-h-[48px] flex items-center justify-center space-x-1.5 transition-all w-full sm:w-auto"
          >
            <Plus className="w-4 h-4" />
            <span>{t('sites.newSiteButton')}</span>
          </button>
        )}
      </div>

      {/* Supervisor Read-Only Banner */}
      {!isOwner && (
        <div className="flex items-start space-x-3 bg-amber-50 border border-amber-200 text-amber-900 p-3.5 rounded-xl text-xs">
          <ShieldAlert className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">{t('sites.supervisorNotice')}</span>
          </div>
        </div>
      )}

      {/* Search and Filters Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('sites.searchPlaceholder')}
            className="w-full text-xs pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500 min-h-[44px]"
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
          {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((filter) => (
            <button
              key={filter}
              onClick={() => setStatusFilter(filter)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] transition-colors ${
                statusFilter === filter
                  ? 'bg-white text-steel-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {filter === 'ALL'
                ? t('sites.filterAll')
                : filter === 'ACTIVE'
                  ? t('sites.filterActive')
                  : t('sites.filterInactive')}
            </button>
          ))}
        </div>
      </div>

      {/* Sites Grid */}
      {filteredSites.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 p-6">
          <Building2 className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">
            {sites.length === 0 ? t('sites.noSites') : t('sites.noSitesFound')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredSites.map((site) => {
            const crew = crewCountMap.get(site.id) ?? 0;
            const cardBorder =
              site.syncStatus === 'pending'
                ? 'border-amber-400 border-dashed border-2'
                : site.syncStatus === 'conflict'
                  ? 'border-rose-500 border-2'
                  : 'border-slate-200';

            return (
              <div
                key={site.id}
                className={`bg-white p-4 rounded-xl border shadow-sm transition-all ${
                  site.active ? cardBorder : 'border-slate-200 bg-slate-50 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{site.name}</h3>
                      {site.syncStatus && <SyncBadge syncStatus={site.syncStatus} />}
                    </div>
                    {site.location && (
                      <div className="flex items-center text-xs text-slate-500 mt-1">
                        <MapPin className="w-3.5 h-3.5 mr-1 text-slate-400 flex-shrink-0" />
                        <span>{site.location}</span>
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      site.active
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border-slate-300'
                    }`}
                  >
                    {site.active ? t('sites.statusActive') : t('sites.statusInactive')}
                  </span>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    {t('sites.crewCount', { count: crew })}
                  </span>

                  {isOwner && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => openEditModal(site)}
                        className="text-[11px] font-semibold min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1"
                        title={t('sites.editSiteButton')}
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>{t('sites.editSiteButton')}</span>
                      </button>
                      <button
                        onClick={() => handleToggleStatus(site)}
                        className={`text-[11px] font-semibold min-h-[44px] px-3 py-1.5 rounded-lg border transition-colors ${
                          site.active
                            ? 'text-rose-700 bg-rose-50 border-rose-200 hover:bg-rose-100'
                            : 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        {site.active ? t('sites.deactivate') : t('sites.reactivate')}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Site Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">
                {editingSite ? t('sites.editModalTitle') : t('sites.createModalTitle')}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="mt-3 p-2.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-lg">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveSite} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('sites.nameLabel')} *
                </label>
                <input
                  type="text"
                  required
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  placeholder={t('sites.namePlaceholder')}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-transparent min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('sites.addressLabel')}
                </label>
                <input
                  type="text"
                  value={siteAddress}
                  onChange={(e) => setSiteAddress(e.target.value)}
                  placeholder={t('sites.addressPlaceholder')}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-transparent min-h-[44px]"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl min-h-[48px]"
                >
                  {t('sites.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white rounded-xl shadow min-h-[48px] flex items-center space-x-1"
                >
                  <CheckCircle2 className="w-4 h-4 mr-1" />
                  <span>{t('sites.saveSite')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
