import React, { useMemo, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';

type SavedFilter = 'all' | 'onion' | 'verified';

export const SavedListingsScreen: React.FC = () => {
  const {
    isAuthenticated,
    listings,
    savedIds,
    toggleSaved,
    recordCall,
    openChatFor,
    createOrderFromListing,
    navigate,
  } = useApp();

  const [filter, setFilter] = useState<SavedFilter>('all');

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar title="Saved Listings" subtitle="जतन केलेले शेतमाल" showBack />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <span className="material-symbols-outlined text-5xl text-primary">favorite</span>
            <h2 className="text-xl font-bold text-on-surface">Sign in to sync your watchlist</h2>
            <p className="text-sm text-on-surface-variant">
              Save favorite produce listings across devices with your OTP-verified account.
            </p>
            <button
              type="button"
              onClick={() => navigate('login')}
              className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold"
            >
              Login with OTP
            </button>
          </div>
        </main>
      </div>
    );
  }

  const savedItems = useMemo(
    () => listings.filter((l) => savedIds.includes(l.id)),
    [listings, savedIds]
  );

  const visibleItems = useMemo(() => {
    if (filter === 'onion') {
      return savedItems.filter((i) => i.nameEn.toLowerCase().includes('onion'));
    }
    if (filter === 'verified') {
      return savedItems.filter((i) => i.verified);
    }
    return savedItems;
  }, [savedItems, filter]);

  const onionCount = savedItems.filter((i) => i.nameEn.toLowerCase().includes('onion')).length;

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar title="Saved Listings" subtitle="जतन केलेले शेतमाल" showBack />

      <main className="max-w-5xl mx-auto px-4 lg:px-8 py-5 space-y-5">
        {/* Heading Row */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xl lg:text-2xl font-bold text-on-background">Watchlist</h2>
            <p className="text-xs text-on-surface-variant">
              जतन केलेले शेतमाल · {savedItems.length} saved items
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('catalog')}
            className="text-xs font-semibold text-primary hover:underline whitespace-nowrap"
          >
            + Browse More
          </button>
        </div>

        {/* Filter Controls */}
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-4 h-10 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              filter === 'all'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'bg-surface-container text-on-surface-variant border border-outline-variant hover:border-primary'
            }`}
          >
            All Saved ({savedItems.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('onion')}
            className={`px-4 h-10 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              filter === 'onion'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'bg-surface-container text-on-surface-variant border border-outline-variant hover:border-primary'
            }`}
          >
            Onions ({onionCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('verified')}
            className={`px-4 h-10 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              filter === 'verified'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'bg-surface-container text-on-surface-variant border border-outline-variant hover:border-primary'
            }`}
          >
            Verified Only
          </button>
        </div>

        {/* Saved Cards */}
        {visibleItems.length === 0 ? (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-10 text-center space-y-3">
            <span className="material-symbols-outlined text-4xl text-outline">favorite_border</span>
            <p className="text-base font-bold text-on-surface">No saved listings in this view</p>
            <p className="text-sm text-on-surface-variant">
              Tap the heart icon on any produce lot to save it to your watchlist.
            </p>
            <button
              type="button"
              onClick={() => navigate('catalog')}
              className="px-5 py-2.5 bg-primary text-on-primary rounded-xl text-sm font-semibold hover:bg-primary-container"
            >
              Explore Catalog
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleItems.map((item) => (
              <article
                key={item.id}
                className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 shadow-sm flex flex-col gap-3"
              >
                <div className="flex gap-3">
                  <div className="w-20 h-20 rounded-lg overflow-hidden shrink-0 bg-surface-container relative">
                    <SafeImage
                      src={item.imageUrl}
                      alt={item.nameEn}
                      className="w-full h-full object-cover"
                    />
                    {item.verified && (
                      <div className="absolute top-1 left-1 bg-primary text-on-primary px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-0.5">
                        <span className="material-symbols-outlined filled text-[11px]">verified</span>
                        <span>Verified</span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <span className="text-xs text-primary font-bold block truncate">
                          {item.nameEn}
                        </span>
                        <h3 className="text-base font-bold text-on-background truncate">
                          {item.nameMr}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleSaved(item.id)}
                        aria-label="Remove from saved"
                        className="text-primary hover:scale-110 transition-transform p-1 shrink-0"
                      >
                        <span className="material-symbols-outlined filled text-[24px]">favorite</span>
                      </button>
                    </div>
                    <div className="flex items-center text-on-surface-variant text-xs gap-1 mt-1">
                      <span className="material-symbols-outlined text-[15px]">location_on</span>
                      <span className="truncate">
                        {item.village}, {item.district}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-surface-container-low rounded-lg p-3 flex justify-between items-center">
                  <div>
                    <span className="text-[11px] text-on-surface-variant block">Available Qty</span>
                    <span className="text-sm font-bold text-on-background tabular-nums">
                      {item.quantity} {item.unit}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-on-surface-variant block">Asking Price</span>
                    <span className="text-lg font-extrabold text-primary tabular-nums">
                      ₹{item.price.toLocaleString('en-IN')}{' '}
                      <span className="text-xs font-normal text-on-surface-variant">
                        / {item.priceUnit}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <a
                    href={`tel:${item.sellerPhone}`}
                    onClick={() => recordCall(item.id)}
                    className="col-span-2 bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold h-11 rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]">call</span>
                    <span>Call Seller / फोन करा</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => openChatFor(item.id)}
                    className="bg-surface-container-low border border-outline-variant hover:border-primary text-on-surface text-xs font-semibold h-11 rounded-lg flex items-center justify-center gap-1 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[17px] text-primary">chat</span>
                    <span>Chat</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => createOrderFromListing(item.id)}
                  className="text-xs font-semibold text-primary hover:underline text-left w-fit"
                >
                  Place Direct Order via UPI →
                </button>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
