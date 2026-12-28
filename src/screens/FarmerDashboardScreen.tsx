/**
 * FarmerDashboardScreen — Module 1: Farmer / Seller Dashboard
 * Backed by authenticated GET /api/listings/mine, PATCH /api/listings/:id,
 * PATCH /api/listings/:id/status, and DELETE /api/listings/:id.
 */
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { TopBar } from '../components/TopBar';
import { SafeImage } from '../components/SafeImage';
import { PriceIntelligenceCard } from '../components/PriceIntelligenceCard';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useApp } from '../context/AppContext';
import { api, type MyListingsResponse } from '../services/api';
import { IMAGES } from '../data/seed';
import { ProduceListing } from '../types';
import { validatePrice, validateQuantity } from '../utils/validation';
import { getPriceIntelligence, type PriceIntelligence } from '../services/gemini';

type ListingTab = 'active' | 'sold' | 'inactive';

export const FarmerDashboardScreen: React.FC = () => {
  const {
    isAuthenticated,
    authLoading,
    user,
    updateListing,
    updateListingStatus,
    deleteListing,
    navigate,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<ListingTab>('active');
  const [data, setData] = useState<MyListingsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState<ProduceListing | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editErrors, setEditErrors] = useState<{ price?: string; quantity?: string }>({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [editPriceIntel, setEditPriceIntel] = useState<PriceIntelligence | null>(null);
  const [loadingEditIntel, setLoadingEditIntel] = useState(false);

  const loadMine = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getMyListings();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your listings');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      void loadMine();
    }
  }, [isAuthenticated, loadMine]);

  const myListings = data?.items || [];
  const activeItems = useMemo(() => myListings.filter((l) => l.status === 'active'), [myListings]);
  const soldItems = useMemo(() => myListings.filter((l) => l.status === 'sold'), [myListings]);
  const inactiveItems = useMemo(
    () => myListings.filter((l) => l.status === 'expired' || l.status === 'inactive'),
    [myListings]
  );

  const visibleItems = tab === 'active' ? activeItems : tab === 'sold' ? soldItems : inactiveItems;

  const openEditModal = useCallback(async (item: ProduceListing) => {
    setEditing(item);
    setEditPrice(String(item.price));
    setEditQty(String(item.quantity));
    setEditErrors({});
    setEditPriceIntel(null);
    setLoadingEditIntel(true);
    try {
      const intel = await getPriceIntelligence(item.nameEn, item.district, item.priceUnit, item.price);
      setEditPriceIntel(intel);
    } finally {
      setLoadingEditIntel(false);
    }
  }, []);

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || savingEdit) return;

    const priceValidation = validatePrice(editPrice, editing.priceUnit);
    const qtyValidation = validateQuantity(editQty, editing.unit);
    const newErrors: typeof editErrors = {};
    if (!priceValidation.valid) newErrors.price = priceValidation.error;
    if (!qtyValidation.valid) newErrors.quantity = qtyValidation.error;
    if (Object.keys(newErrors).length > 0) {
      setEditErrors(newErrors);
      return;
    }

    setSavingEdit(true);
    try {
      await updateListing(editing.id, {
        price: Number(editPrice),
        quantity: Number(editQty),
      });
      showToast(`Updated ${editing.nameEn} — ₹${Number(editPrice).toLocaleString('en-IN')}`);
      setEditing(null);
      await loadMine();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update listing', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStatusChange = async (
    item: ProduceListing,
    next: 'active' | 'sold' | 'inactive'
  ) => {
    try {
      await updateListingStatus(item.id, next);
      showToast(
        next === 'sold'
          ? `${item.nameEn} marked as Sold`
          : next === 'inactive'
          ? `${item.nameEn} deactivated`
          : `${item.nameEn} reactivated`
      );
      await loadMine();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status', 'error');
    }
  };

  const handleDelete = async (item: ProduceListing) => {
    if (!window.confirm(`Remove "${item.nameEn}" permanently from the marketplace?`)) return;
    try {
      await deleteListing(item.id);
      showToast(`${item.nameEn} removed`, 'info');
      await loadMine();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove listing', 'error');
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner label="Checking session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar
          title="Peekbazar"
          subtitle="Farmer Seller Dashboard / शेतकरी डॅशबोर्ड"
          showBrandLogo
        />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <div className="w-16 h-16 mx-auto rounded-full bg-primary-container/20 text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-4xl">lock</span>
            </div>
            <h2 className="text-xl font-bold text-on-surface">
              Sign in to manage your listings
            </h2>
            <p className="text-sm text-on-surface-variant">
              To protect farmer listings from unauthorized edits, OTP sign-in is required to view and manage your dashboard.
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => navigate('login')}
                className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold hover:bg-primary-container"
              >
                Login with OTP / ओटीपी लॉगिन
              </button>
              <button
                type="button"
                onClick={() => navigate('publish')}
                className="w-full h-11 rounded-xl border border-outline-variant text-on-surface text-sm font-semibold hover:bg-surface-container"
              >
                Or publish as guest →
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const stats = data?.stats || {
    activeCount: activeItems.length,
    soldCount: soldItems.length,
    inactiveCount: inactiveItems.length,
    totalViews: 0,
    totalCalls: 0,
    estimatedValue: 0,
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar
        title="Peekbazar"
        subtitle="Farmer Seller Dashboard / शेतकरी डॅशबोर्ड"
        showBrandLogo
        rightSlot={
          <button
            type="button"
            onClick={() => void loadMine()}
            aria-label="Refresh dashboard"
            className="w-10 h-10 rounded-full hover:bg-surface-container text-primary flex items-center justify-center"
          >
            <span className="material-symbols-outlined text-[20px]">refresh</span>
          </button>
        }
      />

      <main className="max-w-5xl mx-auto px-4 lg:px-8 py-5 space-y-5">
        {/* Welcome Banner */}
        <section className="bg-surface-container-low rounded-xl p-5 border border-outline-variant flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1 text-xs font-bold text-primary mb-1">
              <span className="material-symbols-outlined filled text-[16px]">verified</span>
              <span>Verified {user.role === 'admin' ? 'Admin' : 'Producer'}</span>
            </div>
            <h2 className="text-xl lg:text-2xl font-bold text-on-surface">
              Namaskar, {user.name.split(' ')[0]}!
            </h2>
            <p className="text-xs lg:text-sm text-on-surface-variant mt-0.5">
              Manage your active produce, update prices, and track buyer calls.
            </p>
          </div>
          <div className="w-16 h-16 rounded-full bg-surface-variant overflow-hidden border-2 border-primary shrink-0">
            <SafeImage
              src={user.avatarUrl || IMAGES.farmerKisanrao}
              alt={user.name}
              className="w-full h-full object-cover"
              fallbackIcon="person"
            />
          </div>
        </section>

        {/* Server-Computed Stats */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant text-center shadow-sm">
            <span className="text-2xl font-extrabold text-primary tabular-nums block">
              {stats.activeCount}
            </span>
            <span className="text-xs text-on-surface-variant">Active / सक्रिय</span>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant text-center shadow-sm">
            <span className="text-2xl font-extrabold text-primary tabular-nums block">
              {stats.totalCalls}
            </span>
            <span className="text-xs text-on-surface-variant">Call Clicks / एकूण कॉल</span>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant text-center shadow-sm">
            <span className="text-2xl font-extrabold text-primary tabular-nums block">
              {stats.totalViews}
            </span>
            <span className="text-xs text-on-surface-variant">Views / एकूण व्ह्यूज</span>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant text-center shadow-sm">
            <span className="text-lg font-extrabold text-primary tabular-nums block">
              {stats.estimatedValue > 0
                ? `₹${(stats.estimatedValue / 1000).toFixed(0)}K`
                : '₹0'}
            </span>
            <span className="text-xs text-on-surface-variant">Est. Value / अंदाजे मूल्य</span>
          </div>
        </section>

        {/* Actions */}
        <section className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => navigate('publish')}
            className="flex-1 min-h-[48px] bg-primary text-on-primary rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-sm hover:bg-primary-container"
          >
            <span className="material-symbols-outlined">add_circle</span>
            <span>Publish New Produce / नवीन शेतमाल नोंदवा</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('catalog')}
            className="min-h-[48px] px-5 bg-surface-container-lowest border border-outline-variant hover:border-primary text-on-surface rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
          >
            <span className="material-symbols-outlined text-secondary">storefront</span>
            <span>View Catalog</span>
          </button>
        </section>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-outline-variant pb-2.5 overflow-x-auto no-scrollbar" role="tablist">
          {(
            [
              { id: 'active' as ListingTab, label: 'Active / सुरू', count: activeItems.length, icon: 'check_circle' },
              { id: 'sold' as ListingTab, label: 'Sold / विकले', count: soldItems.length, icon: 'paid' },
              { id: 'inactive' as ListingTab, label: 'Paused / बंद', count: inactiveItems.length, icon: 'block' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-4 h-10 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-primary-container text-on-primary-container'
                  : 'bg-surface-container text-on-surface-variant hover:bg-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">{t.icon}</span>
              <span>
                {t.label} ({t.count})
              </span>
            </button>
          ))}
        </div>

        {/* Content */}
        {loading ? (
          <div className="py-12 flex justify-center">
            <LoadingSpinner label="Loading your listings..." />
          </div>
        ) : error ? (
          <div className="bg-surface-container-lowest border border-error/40 rounded-xl p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-error">{error}</p>
            <button
              type="button"
              onClick={() => void loadMine()}
              className="px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-semibold"
            >
              Retry
            </button>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-8 text-center space-y-3">
            <span className="material-symbols-outlined text-4xl text-outline">inventory_2</span>
            <p className="text-base font-semibold text-on-surface">
              No {tab} listings found
            </p>
            {tab === 'active' && (
              <button
                type="button"
                onClick={() => navigate('publish')}
                className="px-5 py-2.5 bg-primary text-on-primary rounded-xl text-sm font-semibold"
              >
                Publish Your First Listing →
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleItems.map((item) => (
              <article
                key={item.id}
                className="bg-surface-container-lowest rounded-xl border border-outline-variant p-4 space-y-3 shadow-sm"
              >
                <div className="flex gap-3">
                  <div className="w-20 h-20 rounded-lg overflow-hidden bg-surface-container shrink-0">
                    <SafeImage
                      src={item.imageUrl}
                      alt={item.nameEn}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold text-on-surface leading-snug truncate">
                        {item.nameEn}
                      </h3>
                      <span
                        className={`text-[11px] font-bold shrink-0 px-2 py-0.5 rounded-full ${
                          item.status === 'active'
                            ? 'bg-secondary-container text-on-secondary-container'
                            : item.status === 'sold'
                            ? 'bg-primary-container text-on-primary-container'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                      {item.quantity} {item.unit} · {item.village}, {item.district}
                    </p>
                    <p className="text-base font-extrabold text-primary tabular-nums mt-1">
                      ₹{item.price.toLocaleString('en-IN')} / {item.priceUnit}
                    </p>
                  </div>
                </div>

                <div className="flex justify-between items-center text-xs text-on-surface-variant border-t border-outline-variant/60 pt-2">
                  <span>Published: {item.publishedDate}</span>
                  <div className="flex gap-3 tabular-nums">
                    <span>{item.views} views</span>
                    <span>{item.calls} calls</span>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => void openEditModal(item)}
                    className="min-h-[40px] border border-outline-variant text-on-surface rounded-lg text-xs font-semibold flex items-center justify-center gap-1 hover:bg-surface-container"
                  >
                    <span className="material-symbols-outlined text-[15px]">edit</span>
                    Edit
                  </button>
                  {item.status === 'active' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(item, 'sold')}
                        className="min-h-[40px] border border-secondary/60 text-secondary rounded-lg text-xs font-semibold flex items-center justify-center gap-1 hover:bg-secondary-container/30"
                      >
                        Sold
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(item, 'inactive')}
                        className="min-h-[40px] border border-outline-variant text-on-surface-variant rounded-lg text-xs font-semibold flex items-center justify-center hover:bg-surface-container"
                      >
                        Pause
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleStatusChange(item, 'active')}
                      className="col-span-2 min-h-[40px] bg-primary text-on-primary rounded-lg text-xs font-semibold flex items-center justify-center gap-1"
                    >
                      Reactivate
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    aria-label={`Delete ${item.nameEn}`}
                    className="min-h-[40px] border border-error/50 text-error rounded-lg text-xs font-semibold flex items-center justify-center hover:bg-error-container/30"
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {/* Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditing(null)}
        >
          <form
            onSubmit={(e) => void saveEdit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-2xl p-6 shadow-xl space-y-4 animate-fade-in"
          >
            <div>
              <h3 className="text-lg font-bold text-on-surface">Edit Listing / संपादित करा</h3>
              <p className="text-xs text-on-surface-variant">
                {editing.nameEn} · {editing.village}, {editing.district}
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="edit-qty" className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Quantity ({editing.unit})
                </label>
                <input
                  id="edit-qty"
                  type="number"
                  min="1"
                  value={editQty}
                  onChange={(e) => {
                    setEditQty(e.target.value);
                    setEditErrors((prev) => ({ ...prev, quantity: undefined }));
                  }}
                  className="w-full h-11 px-3 rounded-lg border border-outline-variant bg-surface text-sm tabular-nums"
                />
                {editErrors.quantity && <p className="text-xs text-error mt-0.5">{editErrors.quantity}</p>}
              </div>
              <div>
                <label htmlFor="edit-price" className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Asking Price (₹ / {editing.priceUnit})
                </label>
                <input
                  id="edit-price"
                  type="number"
                  min="1"
                  value={editPrice}
                  onChange={(e) => {
                    setEditPrice(e.target.value);
                    setEditErrors((prev) => ({ ...prev, price: undefined }));
                  }}
                  className="w-full h-11 px-3 rounded-lg border border-outline-variant bg-surface text-sm tabular-nums"
                />
                {editErrors.price && <p className="text-xs text-error mt-0.5">{editErrors.price}</p>}
              </div>
            </div>
            {loadingEditIntel ? (
              <div className="flex items-center gap-2 p-3 bg-surface-container rounded-lg">
                <LoadingSpinner size="sm" />
                <span className="text-xs text-on-surface-variant">Loading market rates...</span>
              </div>
            ) : editPriceIntel ? (
              <PriceIntelligenceCard
                data={editPriceIntel}
                cropName={editing.nameEn}
                unit={editing.priceUnit}
                compact
              />
            ) : null}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="flex-1 h-11 rounded-xl border border-outline-variant text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="flex-1 h-11 rounded-xl bg-primary text-on-primary text-sm font-semibold disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
