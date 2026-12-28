/**
 * CatalogScreen — Module 1: Produce Catalog with Photos
 * Backed by real GET /api/listings and GET /api/taxonomy APIs.
 */
import React, { useMemo, useState, useCallback } from 'react';
import { TopBar } from '../components/TopBar';
import { SafeImage } from '../components/SafeImage';
import { MarketTickerBanner } from '../components/MarketTickerBanner';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ListingDetailModal } from '../components/ListingDetailModal';
import { useApp } from '../context/AppContext';
import { ProduceCategory, ProduceListing } from '../types';
import { gradeStyle, postedAgoMr } from '../utils/formatting';

const CATEGORIES: { id: ProduceCategory; label: string; labelMr: string; icon: string }[] = [
  { id: 'All', label: 'All', labelMr: 'सर्व', icon: 'apps' },
  { id: 'Vegetables', label: 'Vegetables', labelMr: 'भाज्या', icon: 'nutrition' },
  { id: 'Fruits', label: 'Fruits', labelMr: 'फळे', icon: 'eco' },
  { id: 'Grains', label: 'Grains', labelMr: 'धान्य', icon: 'grain' },
  { id: 'Spices & Cash Crops', label: 'Spices & Cash', labelMr: 'मसाले व नगदी', icon: 'spa' },
  { id: 'Organic', label: 'Organic', labelMr: 'ऑरगॅनिक', icon: 'nest_eco_leaf' },
];

function ProduceCard({
  item,
  isSaved,
  onOpenDetail,
  onToggleSaved,
  onCall,
  onChat,
  onOrder,
}: {
  item: ProduceListing;
  isSaved: boolean;
  onOpenDetail: () => void;
  onToggleSaved: () => void;
  onCall: () => void;
  onChat: () => void;
  onOrder: () => void;
}) {
  const grade = gradeStyle(item.grade);

  return (
    <article
      className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden shadow-sm hover:border-primary/70 hover:shadow-md transition-all flex flex-col sm:flex-row group"
      aria-label={`${item.nameEn} listing from ${item.sellerName}`}
    >
      {/* Image Column */}
      <button
        type="button"
        onClick={onOpenDetail}
        className="relative w-full sm:w-44 h-48 sm:h-auto bg-surface-container shrink-0 overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={`View details for ${item.nameEn}`}
      >
        <SafeImage
          src={item.imageUrl}
          alt={`${item.nameEn} - ${item.nameMr}`}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          fallbackLabel={item.nameEn}
        />

        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1.5">
          {item.verified && (
            <div className="bg-primary text-on-primary text-[11px] font-semibold px-2 py-1 rounded-md shadow flex items-center gap-1">
              <span className="material-symbols-outlined filled text-[13px]">verified</span>
              <span>Verified</span>
            </div>
          )}
          {item.isOrganic && (
            <div className="bg-secondary-container text-on-secondary-container text-[11px] font-semibold px-2 py-1 rounded-md shadow flex items-center gap-1">
              <span className="material-symbols-outlined text-[13px]">nest_eco_leaf</span>
              <span>Organic</span>
            </div>
          )}
        </div>

        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/50 to-transparent px-2.5 py-2 sm:hidden">
          <span className="text-white/90 text-[11px] font-medium">{item.postedAgo}</span>
        </div>
      </button>

      {/* Content Column */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-3 min-w-0 relative">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSaved();
          }}
          aria-label={isSaved ? `Remove ${item.nameEn} from watchlist` : `Save ${item.nameEn} to watchlist`}
          aria-pressed={isSaved}
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-surface-container-low hover:bg-surface-container text-primary flex items-center justify-center transition-transform active:scale-90"
        >
          <span className={`material-symbols-outlined text-[19px] ${isSaved ? 'filled' : ''}`}>
            favorite
          </span>
        </button>

        <div className="pr-8">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <button
                type="button"
                onClick={onOpenDetail}
                className="text-left focus:outline-none focus-visible:underline"
              >
                <h3 className="text-base font-bold text-on-surface leading-snug truncate hover:text-primary transition-colors">
                  {item.nameEn}
                  <span className="text-on-surface-variant font-normal"> / {item.nameMr}</span>
                </h3>
              </button>
              <p className="text-xs text-on-surface-variant flex items-center gap-1 mt-1">
                <span className="material-symbols-outlined text-[15px] text-primary shrink-0">
                  location_on
                </span>
                <span className="truncate">
                  {item.village}, {item.district}, Maharashtra
                </span>
              </p>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${grade.bg} ${grade.text}`}>
              <span className="material-symbols-outlined text-[12px]">star</span>
              {item.grade}
            </span>
            <span className="text-[11px] text-outline whitespace-nowrap">
              {item.postedAgo} / {postedAgoMr(item.postedAgo)}
            </span>
          </div>
        </div>

        <div className="flex items-end justify-between border-t border-outline-variant/60 pt-3 gap-2">
          <div>
            <span className="text-[11px] text-on-surface-variant block">
              Quantity / उपलब्ध साठा
            </span>
            <span className="text-sm font-bold text-on-surface tabular-nums">
              {item.quantity.toLocaleString('en-IN')} {item.unit}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[11px] text-on-surface-variant block">
              Asking Price / अपेक्षित किंमत
            </span>
            <span className="text-lg font-extrabold text-primary tabular-nums">
              ₹{item.price.toLocaleString('en-IN')}
              <span className="text-xs font-medium text-on-surface-variant ml-0.5">
                / {item.priceUnit}
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
          {item.sellerAvatar && (
            <img
              src={item.sellerAvatar}
              alt={item.sellerName}
              className="w-5 h-5 rounded-full object-cover border border-outline-variant"
              referrerPolicy="no-referrer"
            />
          )}
          <span className="truncate">{item.sellerName}</span>
          <span className="text-outline">·</span>
          <span className="tabular-nums">{item.views} views</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <a
            href={`tel:${item.sellerPhone}`}
            onClick={onCall}
            aria-label={`Call ${item.sellerName} about ${item.nameEn}`}
            className="col-span-2 min-h-[42px] flex items-center justify-center gap-1.5 bg-primary hover:bg-primary-container text-on-primary px-3 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]">call</span>
            <span>Call Seller / फोन करा</span>
          </a>
          <button
            type="button"
            onClick={onChat}
            aria-label={`Chat with ${item.sellerName}`}
            className="min-h-[42px] flex items-center justify-center gap-1 bg-surface-container-low border border-outline-variant hover:border-primary text-on-surface px-2.5 rounded-xl text-xs font-semibold transition-colors"
          >
            <span className="material-symbols-outlined text-[17px] text-primary">chat</span>
            <span>Chat</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOrder}
            className="text-xs font-semibold text-primary hover:underline text-left flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[14px]">account_balance_wallet</span>
            <span>Quick Buy via UPI →</span>
          </button>
          <button
            type="button"
            onClick={onOpenDetail}
            className="text-xs font-semibold text-on-surface-variant hover:text-primary"
          >
            View Details
          </button>
        </div>
      </div>
    </article>
  );
}

export const CatalogScreen: React.FC = () => {
  const {
    listings,
    activeTotal,
    isLoadingListings,
    listingsError,
    refreshListings,
    districts,
    villages,
    searchQuery,
    setSearchQuery,
    selectedDistrict,
    setSelectedDistrict,
    selectedVillage,
    setSelectedVillage,
    selectedCategory,
    setSelectedCategory,
    savedIds,
    toggleSaved,
    recordCall,
    openChatFor,
    openSearchWith,
    createOrderFromListing,
    navigate,
  } = useApp();

  const [detailListing, setDetailListing] = useState<ProduceListing | null>(null);

  const defaultDistrict = districts[0];
  const defaultVillage = villages[0];

  const hasActiveFilters =
    Boolean(searchQuery) ||
    selectedDistrict !== defaultDistrict ||
    selectedVillage !== defaultVillage ||
    selectedCategory !== 'All';

  const filtered = useMemo(() => {
    return listings.filter((item) => {
      if (item.status !== 'active') return false;
      const q = searchQuery.trim().toLowerCase();
      if (
        q &&
        !`${item.nameEn} ${item.nameMr} ${item.district} ${item.village} ${item.category} ${item.grade}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      if (
        selectedDistrict !== defaultDistrict &&
        item.district.toLowerCase() !== selectedDistrict.toLowerCase()
      ) {
        return false;
      }
      if (
        selectedVillage !== defaultVillage &&
        item.village.toLowerCase() !== selectedVillage.toLowerCase()
      ) {
        return false;
      }
      if (selectedCategory !== 'All') {
        if (selectedCategory === 'Organic') {
          if (!item.isOrganic && item.category !== 'Organic') return false;
        } else if (item.category !== selectedCategory) {
          return false;
        }
      }
      return true;
    });
  }, [listings, searchQuery, selectedDistrict, selectedVillage, selectedCategory, defaultDistrict, defaultVillage]);

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedDistrict(defaultDistrict);
    setSelectedVillage(defaultVillage);
    setSelectedCategory('All');
  }, [setSearchQuery, setSelectedDistrict, setSelectedVillage, setSelectedCategory, defaultDistrict, defaultVillage]);

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar
        title="Peekbazar"
        subtitle="शेतकरी ते खरेदीदार बाजारपेठ"
        showBrandLogo
        rightSlot={
          <button
            type="button"
            onClick={() => navigate('saved')}
            aria-label={`Watchlist: ${savedIds.length} saved items`}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 h-10 rounded-full hover:bg-surface-container text-sm font-semibold text-primary transition-colors whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[20px]">favorite</span>
            <span>Watchlist ({savedIds.length})</span>
          </button>
        }
      />

      <MarketTickerBanner listings={listings} />

      <main className="max-w-6xl mx-auto px-4 lg:px-8 py-5 space-y-6">
        {/* Search + Filter Row */}
        <section aria-label="Search and filter produce">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <form
              className="relative md:col-span-6"
              onSubmit={(e) => {
                e.preventDefault();
                openSearchWith(
                  searchQuery,
                  selectedDistrict === defaultDistrict ? undefined : selectedDistrict,
                  null
                );
              }}
              role="search"
              aria-label="Search produce catalog"
            >
              <span
                className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-on-surface-variant"
                aria-hidden="true"
              >
                <span className="material-symbols-outlined text-xl">search</span>
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search crops (Onion, Wheat, Mango...) / पिके शोधा..."
                aria-label="Search produce"
                className="w-full h-12 pl-11 pr-24 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface placeholder-on-surface-variant focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 text-sm transition-shadow"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-20 inset-y-0 my-auto h-8 w-8 flex items-center justify-center rounded-full text-outline hover:text-on-surface"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              )}
              <button
                type="submit"
                className="absolute right-1.5 inset-y-1.5 px-3.5 bg-primary text-on-primary rounded-lg text-xs font-semibold hover:bg-primary-container transition-colors whitespace-nowrap"
              >
                Search
              </button>
            </form>

            <div className="grid grid-cols-2 md:col-span-6 gap-2.5">
              <select
                value={selectedDistrict}
                onChange={(e) => setSelectedDistrict(e.target.value)}
                aria-label="Filter by district"
                className="w-full h-12 px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface text-sm font-medium focus:outline-none focus:border-primary transition-colors"
              >
                {districts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                value={selectedVillage}
                onChange={(e) => setSelectedVillage(e.target.value)}
                aria-label="Filter by village"
                className="w-full h-12 px-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface text-sm font-medium focus:outline-none focus:border-primary transition-colors"
              >
                {villages.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Category Pills */}
        <section aria-label="Browse by category">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-base font-semibold text-on-surface">Categories / वर्ग</h2>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <button
                type="button"
                onClick={() => navigate('scheme-checker')}
                className="text-primary hover:underline whitespace-nowrap"
              >
                Gov. Schemes →
              </button>
              <button
                type="button"
                onClick={() => navigate('seller')}
                className="hidden sm:inline text-secondary hover:underline whitespace-nowrap"
              >
                Farmer Portal →
              </button>
            </div>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="list">
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="listitem"
                  onClick={() => setSelectedCategory(cat.id)}
                  aria-pressed={active}
                  className={`flex items-center gap-1.5 px-4 h-11 rounded-full text-sm font-medium shrink-0 transition-all whitespace-nowrap ${
                    active
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'bg-surface-container border border-outline-variant text-on-surface hover:bg-surface-container-high'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {cat.icon}
                  </span>
                  <span>
                    {cat.label} / {cat.labelMr}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Listings Section */}
        <section aria-label="Produce listings">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-xl font-bold text-on-surface">
                {hasActiveFilters
                  ? 'Filtered Listings / शोध निकाल'
                  : 'Catalog Listings / सर्व शेतमाल सूची'}
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                {hasActiveFilters
                  ? `Showing ${filtered.length} of ${activeTotal || listings.length} active lots`
                  : `${activeTotal || filtered.length} active farmer lots · Direct farm-gate pricing across Maharashtra`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-semibold text-primary hover:underline whitespace-nowrap shrink-0 flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[14px]">refresh</span>
                  Reset Filters
                </button>
              )}
              <button
                type="button"
                onClick={() => void refreshListings()}
                aria-label="Refresh listings"
                className="w-9 h-9 rounded-full border border-outline-variant hover:border-primary flex items-center justify-center text-on-surface-variant hover:text-primary"
              >
                <span className="material-symbols-outlined text-[18px]">refresh</span>
              </button>
            </div>
          </div>

          {isLoadingListings ? (
            <div className="flex items-center justify-center py-20">
              <LoadingSpinner
                size="lg"
                label="Loading produce catalog..."
                labelMr="शेतमाल सूची लोड होत आहे..."
              />
            </div>
          ) : listingsError ? (
            <div className="bg-surface-container-lowest border border-error/40 rounded-xl p-8 text-center space-y-3">
              <span className="material-symbols-outlined text-4xl text-error">cloud_off</span>
              <p className="text-base font-bold text-on-surface">
                Could not load live listings
              </p>
              <p className="text-sm text-on-surface-variant">{listingsError}</p>
              <button
                type="button"
                onClick={() => void refreshListings()}
                className="px-5 py-2.5 bg-primary text-on-primary rounded-xl text-sm font-semibold hover:bg-primary-container"
              >
                Retry / पुन्हा प्रयत्न करा
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-10 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-surface-container flex items-center justify-center">
                <span className="material-symbols-outlined text-4xl text-outline">search_off</span>
              </div>
              <div>
                <p className="text-base font-semibold text-on-surface">
                  No matching produce found / कोणताही जुळणारा शेतमाल सापडला नाही
                </p>
                <p className="text-sm text-on-surface-variant mt-1">
                  Try clearing filters or selecting another Maharashtra district.
                </p>
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="px-5 py-2.5 bg-primary text-on-primary rounded-xl text-sm font-semibold hover:bg-primary-container"
              >
                Show All Listings / सर्व सूची दाखवा
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {filtered.map((item) => (
                <ProduceCard
                  key={item.id}
                  item={item}
                  isSaved={savedIds.includes(item.id)}
                  onOpenDetail={() => setDetailListing(item)}
                  onToggleSaved={() => toggleSaved(item.id)}
                  onCall={() => recordCall(item.id)}
                  onChat={() => openChatFor(item.id)}
                  onOrder={() => createOrderFromListing(item.id)}
                />
              ))}
            </div>
          )}

          {/* Footer CTA Banner */}
          {!isLoadingListings && (
            <div className="mt-6 p-5 bg-surface-container-low border border-dashed border-outline-variant rounded-xl text-center space-y-3">
              <p className="text-sm font-semibold text-on-surface">
                Have fresh produce ready to sell? Reach buyers across Maharashtra directly.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('publish')}
                  className="px-4 py-2.5 bg-primary text-on-primary rounded-lg text-xs font-semibold hover:bg-primary-container transition-colors flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">add_circle</span>
                  <span>Publish Your Produce / शेतमाल नोंदवा</span>
                </button>
                <button
                  type="button"
                  onClick={() => openSearchWith('', undefined, null)}
                  className="px-4 py-2.5 bg-surface-container-lowest border border-outline-variant text-on-surface rounded-lg text-xs font-semibold hover:border-primary transition-colors flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px] text-secondary">search</span>
                  <span>Advanced Search / प्रगत शोध</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

      <ListingDetailModal
        listingId={detailListing?.id || null}
        initialListing={detailListing}
        isSaved={detailListing ? savedIds.includes(detailListing.id) : false}
        onClose={() => setDetailListing(null)}
        onCall={(id) => recordCall(id)}
        onChat={(id) => openChatFor(id)}
        onOrder={(id) => createOrderFromListing(id)}
        onToggleSaved={(id) => toggleSaved(id)}
      />
    </div>
  );
};
