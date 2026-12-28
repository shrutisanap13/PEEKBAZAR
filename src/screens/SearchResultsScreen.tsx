/**
 * SearchResultsScreen — Module 1: Buyer Search Results
 * Backed by real server-side GET /api/listings with filters, sorting, and pagination.
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { TopBar } from '../components/TopBar';
import { SafeImage } from '../components/SafeImage';
import { LoadingSpinner, CardSkeleton } from '../components/LoadingSpinner';
import { ListingDetailModal } from '../components/ListingDetailModal';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { ProduceListing } from '../types';
import { gradeStyle } from '../utils/formatting';
import { getSearchSuggestions, type SearchSuggestion } from '../services/gemini';

type SortMode = 'newest' | 'price-asc' | 'price-desc' | 'views-desc';

const GRADE_OPTIONS = [
  { value: '', label: 'All Grades / सर्व प्रत' },
  { value: 'Grade A', label: 'Grade A' },
  { value: 'A-1', label: 'A-1 Premium' },
  { value: 'Organic', label: 'Organic / ऑरगॅनिक' },
  { value: 'Export', label: 'Export Quality / निर्यात दर्जा' },
  { value: 'GI Certified', label: 'GI Certified' },
];

export const SearchResultsScreen: React.FC = () => {
  const {
    districts,
    searchQuery,
    setSearchQuery,
    selectedDistrict,
    setSelectedDistrict,
    selectedGradeFilter,
    setSelectedGradeFilter,
    savedIds,
    toggleSaved,
    recordCall,
    openChatFor,
    createOrderFromListing,
  } = useApp();

  const defaultDistrict = districts[0];
  const effectiveDistrict = selectedDistrict !== defaultDistrict ? selectedDistrict : null;

  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [results, setResults] = useState<ProduceListing[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isSearching, setIsSearching] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [detailListing, setDetailListing] = useState<ProduceListing | null>(null);

  const [aiSuggestions, setAiSuggestions] = useState<SearchSuggestion | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);

  const debounceRef = useRef<number>(0);
  const aiDebounceRef = useRef<number>(0);

  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  const fetchResults = useCallback(
    async (targetPage: number, append: boolean, signal?: AbortSignal) => {
      if (!append) setIsSearching(true);
      setSearchError(null);
      const startedAt = Date.now();

      try {
        const res = await api.getListings(
          {
            q: searchQuery.trim() || undefined,
            district: effectiveDistrict || undefined,
            grade: selectedGradeFilter || undefined,
            sort: sortMode,
            page: targetPage,
            limit: 12,
          },
          signal
        );

        setResults((prev) => (append ? [...prev, ...res.items] : res.items));
        setTotal(res.pagination.total);
        setPage(res.pagination.page);
        setHasMore(res.pagination.hasMore);

        if (!append) {
          void api.trackEvent('search_results_viewed', {
            properties: {
              resultCount: res.pagination.total,
              durationMs: Date.now() - startedAt,
            },
          });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setSearchError(err instanceof Error ? err.message : 'Failed to search listings');
      } finally {
        setIsSearching(false);
      }
    },
    [searchQuery, effectiveDistrict, selectedGradeFilter, sortMode]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchResults(1, false, controller.signal);
    return () => controller.abort();
  }, [fetchResults]);

  const handleLocalQueryChange = useCallback(
    (val: string) => {
      setLocalQuery(val);
      window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        setSearchQuery(val);
        if (val.trim()) {
          void api.trackEvent('search_submitted', {
            properties: {
              hasQuery: true,
              districtFilter: effectiveDistrict || 'all',
            },
          });
        }
      }, 280);

      window.clearTimeout(aiDebounceRef.current);
      if (val.length >= 2) {
        setIsLoadingSuggestions(true);
        aiDebounceRef.current = window.setTimeout(async () => {
          try {
            const result = await getSearchSuggestions(val, effectiveDistrict || '');
            setAiSuggestions(result);
          } finally {
            setIsLoadingSuggestions(false);
          }
        }, 450);
      } else {
        setAiSuggestions(null);
        setIsLoadingSuggestions(false);
      }
    },
    [setSearchQuery, effectiveDistrict]
  );

  const applySuggestion = useCallback(
    (suggestion: string) => {
      setLocalQuery(suggestion);
      setSearchQuery(suggestion);
      setShowSuggestions(false);
    },
    [setSearchQuery]
  );

  const clearAll = () => {
    setLocalQuery('');
    setSearchQuery('');
    setSelectedDistrict(defaultDistrict);
    setSelectedGradeFilter(null);
    setAiSuggestions(null);
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar
        title="Peekbazar"
        subtitle="Buyer Search Results / खरेदीदार शोध निकाल"
        showBack
      />

      {/* Sticky Search Header */}
      <div className="sticky top-16 z-20 bg-surface/95 backdrop-blur-md border-b border-outline-variant/50">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 py-3 space-y-2">
          <div className="flex items-center justify-between gap-3 bg-surface-container-low rounded-xl p-2 border border-outline-variant">
            <div className="flex items-center gap-2.5 flex-1 min-w-0 pl-2 relative">
              <span className="material-symbols-outlined text-primary text-xl shrink-0" aria-hidden="true">
                search
              </span>
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="search-results-input"
                  className="block text-[11px] font-medium text-on-surface-variant"
                >
                  Active Search / सक्रिय शोध
                </label>
                <input
                  id="search-results-input"
                  type="search"
                  value={localQuery}
                  onChange={(e) => handleLocalQueryChange(e.target.value)}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => window.setTimeout(() => setShowSuggestions(false), 200)}
                  placeholder="Onion, Wheat, Mango... / कांदा, गहू, आंबा..."
                  className="w-full bg-transparent text-sm lg:text-base font-bold text-on-surface focus:outline-none placeholder:font-normal placeholder:text-outline"
                />
              </div>
              {localQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalQuery('');
                    setSearchQuery('');
                    setAiSuggestions(null);
                  }}
                  aria-label="Clear search"
                  className="shrink-0 p-1 text-outline hover:text-on-surface"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              )}
              {isLoadingSuggestions && <LoadingSpinner size="sm" />}
            </div>
            <button
              type="button"
              onClick={() => setFiltersOpen((o) => !o)}
              aria-expanded={filtersOpen}
              className="flex items-center gap-1.5 bg-primary text-on-primary px-3.5 h-10 rounded-lg text-sm font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">tune</span>
              <span>Filters</span>
              {(effectiveDistrict || selectedGradeFilter) && (
                <span className="bg-on-primary text-primary rounded-full w-4 h-4 text-[10px] font-bold flex items-center justify-center">
                  {[effectiveDistrict, selectedGradeFilter].filter(Boolean).length}
                </span>
              )}
            </button>
          </div>

          {/* DB / AI Suggestions Dropdown */}
          {showSuggestions && aiSuggestions && localQuery.length >= 2 && (
            aiSuggestions.suggestions.length > 0 || aiSuggestions.relatedCrops.length > 0
          ) && (
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-lg p-3 space-y-2 animate-fade-in">
              {aiSuggestions.priceAlert && (
                <div className="flex items-center gap-2 p-2 bg-secondary-container/40 rounded-lg text-xs text-on-surface border border-secondary/20">
                  <span className="material-symbols-outlined text-[14px] text-secondary">trending_up</span>
                  <span>{aiSuggestions.priceAlert}</span>
                </div>
              )}
              {aiSuggestions.suggestions.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-on-surface-variant mb-1.5">Suggestions:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {aiSuggestions.suggestions.map((s, i) => (
                      <button
                        key={i}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applySuggestion(s);
                        }}
                        className="px-3 h-8 rounded-full bg-surface-container text-on-surface text-xs font-medium hover:bg-primary hover:text-on-primary transition-colors border border-outline-variant"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {aiSuggestions.relatedCrops.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-on-surface-variant mb-1.5">Related crops:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {aiSuggestions.relatedCrops.map((c, i) => (
                      <button
                        key={i}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applySuggestion(c);
                        }}
                        className="px-3 h-7 rounded-full bg-secondary-container/50 text-on-secondary-container text-xs font-medium hover:bg-secondary hover:text-on-secondary transition-colors"
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Filter Panel */}
          {filtersOpen && (
            <div className="p-4 bg-surface-container-lowest border border-outline-variant rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-3 animate-fade-in">
              <div>
                <label htmlFor="district-filter" className="block text-xs font-semibold text-on-surface-variant mb-1">
                  District / जिल्हा
                </label>
                <select
                  id="district-filter"
                  value={selectedDistrict}
                  onChange={(e) => setSelectedDistrict(e.target.value)}
                  className="w-full h-10 px-3 bg-surface-container-low border border-outline-variant rounded-lg text-sm"
                >
                  {districts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="grade-filter" className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Quality Grade / प्रत
                </label>
                <select
                  id="grade-filter"
                  value={selectedGradeFilter || ''}
                  onChange={(e) => setSelectedGradeFilter(e.target.value || null)}
                  className="w-full h-10 px-3 bg-surface-container-low border border-outline-variant rounded-lg text-sm"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sort-filter" className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Sort By / क्रम
                </label>
                <select
                  id="sort-filter"
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="w-full h-10 px-3 bg-surface-container-low border border-outline-variant rounded-lg text-sm"
                >
                  <option value="newest">Newest First / नवीन प्रथम</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                  <option value="views-desc">Most Viewed / जास्त पाहिलेले</option>
                </select>
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  className="flex-1 h-10 bg-primary text-on-primary rounded-lg text-sm font-semibold hover:bg-primary-container"
                >
                  Done
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  className="h-10 px-3 border border-outline-variant text-on-surface-variant rounded-lg text-sm hover:bg-surface-container"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <main className="max-w-6xl mx-auto px-4 lg:px-8 py-5 space-y-4">
        {/* Active Filter Chips */}
        {(effectiveDistrict || selectedGradeFilter) && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {effectiveDistrict && (
              <div className="inline-flex items-center gap-1.5 bg-primary text-on-primary px-3.5 h-9 rounded-full text-xs font-semibold shrink-0">
                <span className="material-symbols-outlined text-[14px]">location_on</span>
                <span>{effectiveDistrict}</span>
                <button
                  type="button"
                  onClick={() => setSelectedDistrict(defaultDistrict)}
                  aria-label="Remove district filter"
                  className="hover:opacity-70 ml-0.5"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              </div>
            )}
            {selectedGradeFilter && (
              <div className="inline-flex items-center gap-1.5 bg-primary text-on-primary px-3.5 h-9 rounded-full text-xs font-semibold shrink-0">
                <span className="material-symbols-outlined text-[14px]">star</span>
                <span>{selectedGradeFilter}</span>
                <button
                  type="button"
                  onClick={() => setSelectedGradeFilter(null)}
                  aria-label="Remove grade filter"
                  className="hover:opacity-70 ml-0.5"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={clearAll}
              className="inline-flex items-center gap-1 border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary px-3.5 h-9 rounded-full text-xs font-semibold shrink-0"
            >
              <span className="material-symbols-outlined text-[15px]">refresh</span>
              Clear All / सर्व काढा
            </button>
          </div>
        )}

        {/* Summary + Sort Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-medium text-on-surface-variant tabular-nums">
            {isSearching
              ? 'Searching marketplace...'
              : `${total} result${total !== 1 ? 's' : ''} found / ${total} निकाल सापडले`}
          </div>
          <div className="flex items-center gap-2 bg-surface-container-low border border-outline-variant rounded-lg px-3 h-9 text-xs text-on-surface">
            <span className="text-on-surface-variant">Sort / क्रम:</span>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort results"
              className="bg-transparent font-bold focus:outline-none pr-1"
            >
              <option value="newest">Newest First</option>
              <option value="price-asc">Price: Low → High</option>
              <option value="price-desc">Price: High → Low</option>
              <option value="views-desc">Most Viewed</option>
            </select>
          </div>
        </div>

        {/* Content States */}
        {isSearching ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : searchError ? (
          <div className="bg-surface-container-lowest border border-error/40 rounded-xl p-10 text-center space-y-3">
            <span className="material-symbols-outlined text-4xl text-error">cloud_off</span>
            <h3 className="text-lg font-bold text-on-surface">Search failed</h3>
            <p className="text-sm text-on-surface-variant">{searchError}</p>
            <button
              type="button"
              onClick={() => void fetchResults(1, false)}
              className="px-5 py-2.5 bg-primary text-on-primary rounded-xl text-sm font-semibold"
            >
              Retry Search
            </button>
          </div>
        ) : results.length === 0 ? (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-10 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-surface-container flex items-center justify-center">
              <span className="material-symbols-outlined text-4xl text-outline">inventory_2</span>
            </div>
            <div>
              <h3 className="text-lg font-bold text-on-surface">No produce matched your filters</h3>
              <p className="text-sm text-on-surface-variant mt-1">
                {localQuery
                  ? `No results for "${localQuery}". Try different keywords or clear filters.`
                  : 'Clear active filters to browse all active farm listings.'}
              </p>
            </div>
            <button
              type="button"
              onClick={clearAll}
              className="px-4 py-2.5 bg-primary text-on-primary rounded-xl text-sm font-semibold"
            >
              Clear All Filters / सर्व काढा
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4" role="list">
              {results.map((item) => {
                const isSaved = savedIds.includes(item.id);
                const grade = gradeStyle(item.grade);
                return (
                  <article
                    key={item.id}
                    role="listitem"
                    className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between hover:border-primary transition-colors shadow-sm"
                  >
                    <div>
                      <div className="flex justify-between items-start gap-3">
                        <button
                          type="button"
                          onClick={() => setDetailListing(item)}
                          className="w-20 h-20 rounded-lg overflow-hidden shrink-0 bg-surface-container focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <SafeImage
                            src={item.imageUrl}
                            alt={item.nameEn}
                            className="w-full h-full object-cover"
                          />
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-col gap-0.5 min-w-0">
                              {item.verified && (
                                <div className="flex items-center gap-1 text-secondary text-xs font-semibold">
                                  <span className="material-symbols-outlined filled text-[14px]">verified</span>
                                  <span>Verified Producer</span>
                                </div>
                              )}
                              {item.isOrganic && (
                                <div className="flex items-center gap-1 text-xs font-semibold text-on-secondary-container">
                                  <span className="material-symbols-outlined text-[14px]">nest_eco_leaf</span>
                                  <span>Organic</span>
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleSaved(item.id)}
                              aria-label={isSaved ? `Remove ${item.nameEn} from saved` : `Save ${item.nameEn}`}
                              aria-pressed={isSaved}
                              className="p-1 text-primary hover:scale-110 transition-transform"
                            >
                              <span className={`material-symbols-outlined text-[20px] ${isSaved ? 'filled' : ''}`}>
                                favorite
                              </span>
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDetailListing(item)}
                            className="text-left max-w-full"
                          >
                            <h2 className="text-base font-bold text-on-surface truncate mt-1 hover:text-primary">
                              {item.nameEn}
                              <span className="text-on-surface-variant font-normal"> / {item.nameMr}</span>
                            </h2>
                          </button>
                          <div className="flex items-center text-xs text-on-surface-variant mt-0.5 gap-1">
                            <span className="material-symbols-outlined text-[14px] shrink-0">location_on</span>
                            <span className="truncate">
                              {item.village}, {item.district}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-3 bg-surface-container-low p-3 rounded-lg border border-outline-variant/40">
                        <div>
                          <div className="text-xs text-on-surface-variant">Available / उपलब्ध</div>
                          <div className="text-sm font-bold text-on-surface tabular-nums mt-0.5">
                            {item.quantity.toLocaleString('en-IN')} {item.unit}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-on-surface-variant">Price / किंमत</div>
                          <div className="text-sm font-extrabold text-primary tabular-nums mt-0.5">
                            ₹{item.price.toLocaleString('en-IN')} / {item.priceUnit}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-outline-variant/40 flex flex-wrap items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${grade.bg} ${grade.text}`}>
                        <span className="material-symbols-outlined text-[11px]">star</span>
                        {item.grade}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openChatFor(item.id)}
                          className="px-3 h-10 rounded-xl border border-outline-variant hover:border-primary text-xs font-semibold text-on-surface flex items-center gap-1"
                        >
                          <span className="material-symbols-outlined text-[16px] text-primary">chat</span>
                          <span>Chat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailListing(item)}
                          className="px-3 h-10 rounded-xl bg-secondary-container text-on-secondary-container text-xs font-semibold"
                        >
                          Details
                        </button>
                        <a
                          href={`tel:${item.sellerPhone}`}
                          onClick={() => recordCall(item.id)}
                          className="flex items-center gap-1.5 bg-primary text-on-primary px-3.5 h-10 rounded-xl text-xs font-semibold hover:bg-primary-container whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-[17px]">call</span>
                          <span>Call</span>
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {hasMore && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => void fetchResults(page + 1, true)}
                  className="px-6 h-11 rounded-xl border border-primary text-primary text-sm font-semibold hover:bg-primary-container/20"
                >
                  Load More Listings ({results.length} of {total})
                </button>
              </div>
            )}
          </>
        )}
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
