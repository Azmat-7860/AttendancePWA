import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Plus,
  Phone,
  Users,
  ShieldAlert,
  CheckCircle2,
  X,
  Briefcase,
  Search,
  Building2,
  Edit3,
  Calendar,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import { useAllSites, useAllWorkers } from '../../db/hooks';
import {
  assignWorkerOffline,
  saveWorkerOffline,
  toggleWorkerActiveOffline,
} from '../../db/repositories';
import { SyncBadge } from '../../components/common/SyncBadge';
import type { PayType, WorkerRecord } from '../../db/types';

export const WorkersScreen: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isOwner = user?.role === 'OWNER';

  // Live data from Dexie
  const workers = useAllWorkers();
  const sites = useAllSites();

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [selectedSiteFilter, setSelectedSiteFilter] = useState<string>('ALL');

  // Add / Edit Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<WorkerRecord | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [skill, setSkill] = useState('');
  const [payType, setPayType] = useState<PayType>('DAILY');
  const [rate, setRate] = useState('');
  const [assignedSiteId, setAssignedSiteId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  // Quick Assign Modal state
  const [assigningWorker, setAssigningWorker] = useState<WorkerRecord | null>(null);
  const [quickSiteId, setQuickSiteId] = useState<string>('');

  // Map site IDs to site names
  const siteMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sites) {
      map.set(s.id, s.name);
    }
    return map;
  }, [sites]);

  // Filtered workers list
  const filteredWorkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workers.filter((w) => {
      // Search
      const matchesSearch =
        !q ||
        w.name.toLowerCase().includes(q) ||
        (w.skill && w.skill.toLowerCase().includes(q)) ||
        (w.phone && w.phone.toLowerCase().includes(q));

      // Status
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && w.active) ||
        (statusFilter === 'INACTIVE' && !w.active);

      // Site filter
      const matchesSite =
        selectedSiteFilter === 'ALL' ||
        (selectedSiteFilter === 'UNASSIGNED' && !w.siteId) ||
        w.siteId === selectedSiteFilter;

      return matchesSearch && matchesStatus && matchesSite;
    });
  }, [workers, searchQuery, statusFilter, selectedSiteFilter]);

  const openCreateModal = () => {
    setEditingWorker(null);
    setName('');
    setPhone('');
    setSkill('');
    setPayType('DAILY');
    setRate('');
    setAssignedSiteId('');
    setError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (worker: WorkerRecord) => {
    setEditingWorker(worker);
    setName(worker.name);
    setPhone(worker.phone || '');
    setSkill(worker.skill || '');
    setPayType(worker.payType);
    setRate(worker.rate);
    setAssignedSiteId(worker.siteId || '');
    setError(null);
    setIsModalOpen(true);
  };

  const handleSaveWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t('workers.nameLabel') + ' is required');
      return;
    }
    const parsedRate = parseFloat(rate);
    if (isNaN(parsedRate) || parsedRate < 0) {
      setError('Please enter a valid wage rate');
      return;
    }

    try {
      if (editingWorker) {
        await saveWorkerOffline({
          id: editingWorker.id,
          name: trimmedName,
          phone: phone.trim(),
          skill: skill.trim(),
          payType,
          rate: parsedRate.toFixed(2),
          active: editingWorker.active,
          siteId: assignedSiteId ? assignedSiteId : null,
        });
      } else {
        await saveWorkerOffline({
          name: trimmedName,
          phone: phone.trim(),
          skill: skill.trim(),
          payType,
          rate: parsedRate.toFixed(2),
          active: true,
          siteId: assignedSiteId ? assignedSiteId : null,
        });
      }

      setIsModalOpen(false);
      setEditingWorker(null);
      setError(null);
    } catch (err) {
      setError((err as Error).message || 'Failed to save worker');
    }
  };

  const handleToggleWorkerStatus = async (worker: WorkerRecord) => {
    if (!isOwner) return;
    try {
      await toggleWorkerActiveOffline(worker.id, !worker.active);
    } catch (err) {
      console.error('Failed to toggle worker active status:', err);
    }
  };

  const openQuickAssign = (worker: WorkerRecord) => {
    setAssigningWorker(worker);
    setQuickSiteId(worker.siteId || '');
  };

  const handleSaveQuickAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningWorker) return;
    try {
      await assignWorkerOffline(
        assigningWorker.id,
        quickSiteId ? quickSiteId : null
      );
      setAssigningWorker(null);
    } catch (err) {
      console.error('Failed to assign worker to site:', err);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between bg-white p-4 rounded-2xl border border-slate-200 shadow-sm gap-3">
        <div>
          <h2 className="text-xl font-bold text-steel-900 flex items-center space-x-2">
            <Users className="w-5 h-5 text-brand-600" />
            <span>{t('workers.title')}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">{t('workers.subtitle')}</p>
        </div>

        {isOwner && (
          <button
            onClick={openCreateModal}
            className="bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white font-bold text-xs px-4 py-3 rounded-xl shadow min-h-[48px] flex items-center justify-center space-x-1.5 transition-all w-full sm:w-auto"
          >
            <Plus className="w-4 h-4" />
            <span>{t('workers.addWorkerButton')}</span>
          </button>
        )}
      </div>

      {/* Supervisor View Notice */}
      {!isOwner && (
        <div className="flex items-start space-x-3 bg-amber-50 border border-amber-200 text-amber-900 p-3.5 rounded-xl text-xs">
          <ShieldAlert className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <span className="font-semibold">{t('workers.supervisorNotice')}</span>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('workers.searchPlaceholder')}
            className="w-full text-xs pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500 min-h-[44px]"
          />
        </div>

        {/* Site Filter Dropdown */}
        <div className="w-full md:w-48">
          <select
            aria-label={t('workers.filterSite')}
            value={selectedSiteFilter}
            onChange={(e) => setSelectedSiteFilter(e.target.value)}
            className="w-full text-xs px-3 py-2.5 rounded-xl border border-slate-200 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500 min-h-[44px]"
          >
            <option value="ALL">{t('workers.allSites')}</option>
            <option value="UNASSIGNED">{t('workers.noSiteOption')}</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start md:self-auto">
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
                ? t('workers.filterAll')
                : filter === 'ACTIVE'
                  ? t('workers.filterActive')
                  : t('workers.filterInactive')}
            </button>
          ))}
        </div>
      </div>

      {/* Workers Grid */}
      {filteredWorkers.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 p-6">
          <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">
            {workers.length === 0 ? t('workers.noWorkers') : t('workers.noWorkersFound')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredWorkers.map((w) => {
            const cardBorder =
              w.syncStatus === 'pending'
                ? 'border-amber-400 border-dashed border-2'
                : w.syncStatus === 'conflict'
                  ? 'border-rose-500 border-2'
                  : 'border-slate-200';

            const assignedSiteName = w.siteId ? siteMap.get(w.siteId) : null;

            return (
              <div
                key={w.id}
                className={`bg-white p-4 rounded-xl border shadow-sm transition-all ${
                  w.active ? cardBorder : 'border-slate-200 bg-slate-50 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{w.name}</h3>
                      {w.syncStatus && <SyncBadge syncStatus={w.syncStatus} />}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      {w.skill && (
                        <span className="inline-flex items-center text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                          <Briefcase className="w-3 h-3 mr-1 text-slate-400" />
                          {w.skill}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded ${
                          assignedSiteName
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-slate-50 text-slate-500 border border-slate-200'
                        }`}
                      >
                        <Building2 className="w-3 h-3 mr-1 text-slate-400" />
                        {assignedSiteName || t('workers.noAssignedSite')}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-extrabold text-steel-900 tabular-nums block">
                      ₹{w.rate}
                    </span>
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">
                      {w.payType}
                    </span>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                  <div className="flex items-center text-slate-500">
                    {w.phone ? (
                      <>
                        <Phone className="w-3.5 h-3.5 mr-1 text-slate-400" />
                        <span>{w.phone}</span>
                      </>
                    ) : (
                      <span className="text-slate-400 text-[11px]">
                        {t('workers.noPhone')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Link
                      to={`/attendance/history?workerId=${w.id}`}
                      className="text-[11px] font-semibold min-h-[48px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1"
                      title={t('workers.historyButton')}
                    >
                      <Calendar className="w-3 h-3 text-brand-600" />
                      <span>{t('workers.historyButton')}</span>
                    </Link>

                    <Link
                      to={`/advances/${w.id}`}
                      className="text-[11px] font-semibold min-h-[48px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1"
                      title={t('workers.advancesButton')}
                    >
                      <Wallet className="w-3 h-3 text-brand-600" />
                      <span>{t('workers.advancesButton')}</span>
                    </Link>

                    {isOwner && (
                      <>
                        <button
                          onClick={() => openQuickAssign(w)}
                          className="text-[11px] font-semibold min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1"
                          title={t('workers.assignSiteButton')}
                        >
                          <Building2 className="w-3 h-3 text-slate-500" />
                          <span>{t('workers.assignSiteButton')}</span>
                        </button>
                        <button
                          onClick={() => openEditModal(w)}
                          className="text-[11px] font-semibold min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1"
                          title={t('workers.editWorkerButton')}
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>{t('workers.editWorkerButton')}</span>
                        </button>
                        <button
                          onClick={() => handleToggleWorkerStatus(w)}
                          className={`text-[11px] font-semibold min-h-[44px] px-3 py-1.5 rounded-lg border transition-colors ${
                            w.active
                              ? 'text-rose-700 bg-rose-50 border-rose-200 hover:bg-rose-100'
                              : 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          {w.active ? t('workers.deactivate') : t('workers.reactivate')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Worker Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">
                {editingWorker
                  ? t('workers.editModalTitle')
                  : t('workers.createModalTitle')}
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

            <form onSubmit={handleSaveWorker} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="workerName" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('workers.nameLabel')} *
                </label>
                <input
                  id="workerName"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('workers.namePlaceholder')}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[44px]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="workerSkill" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('workers.skillLabel')}
                  </label>
                  <input
                    id="workerSkill"
                    type="text"
                    value={skill}
                    onChange={(e) => setSkill(e.target.value)}
                    placeholder={t('workers.skillPlaceholder')}
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[44px]"
                  />
                </div>

                <div>
                  <label htmlFor="workerPhone" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('workers.phoneLabel')}
                  </label>
                  <input
                    id="workerPhone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t('workers.phonePlaceholder')}
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[44px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="workerPayType" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('workers.payTypeLabel')}
                  </label>
                  <select
                    id="workerPayType"
                    value={payType}
                    onChange={(e) =>
                      setPayType(e.target.value as 'DAILY' | 'HOURLY' | 'MONTHLY')
                    }
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white min-h-[44px]"
                  >
                    <option value="DAILY">{t('workers.payTypeDaily')}</option>
                    <option value="HOURLY">{t('workers.payTypeHourly')}</option>
                    <option value="MONTHLY">{t('workers.payTypeMonthly')}</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="workerRate" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('workers.rateLabel')} *
                  </label>
                  <input
                    id="workerRate"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                    placeholder={t('workers.ratePlaceholder')}
                    className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 min-h-[44px]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="workerAssignedSite" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('workers.assignedSite')}
                </label>
                <select
                  id="workerAssignedSite"
                  value={assignedSiteId}
                  onChange={(e) => setAssignedSiteId(e.target.value)}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white min-h-[44px]"
                >
                  <option value="">{t('workers.noSiteOption')}</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl min-h-[48px]"
                >
                  {t('workers.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white rounded-xl shadow min-h-[48px] flex items-center space-x-1"
                >
                  <CheckCircle2 className="w-4 h-4 mr-1" />
                  <span>{t('workers.saveWorker')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Assign Site Modal */}
      {assigningWorker && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">
                {t('workers.assignSiteModalTitle')}
              </h3>
              <button
                onClick={() => setAssigningWorker(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500 mt-2">
              {assigningWorker.name}
            </p>

            <form onSubmit={handleSaveQuickAssign} className="mt-4 space-y-4">
              <div>
                <label htmlFor="quickAssignSite" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('workers.selectSite')}
                </label>
                <select
                  id="quickAssignSite"
                  value={quickSiteId}
                  onChange={(e) => setQuickSiteId(e.target.value)}
                  className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600 bg-white min-h-[44px]"
                >
                  <option value="">{t('workers.noSiteOption')}</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAssigningWorker(null)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl min-h-[48px]"
                >
                  {t('workers.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white rounded-xl shadow min-h-[48px] flex items-center space-x-1"
                >
                  <CheckCircle2 className="w-4 h-4 mr-1" />
                  <span>{t('workers.saveWorker')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
