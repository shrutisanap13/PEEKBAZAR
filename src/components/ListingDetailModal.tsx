/**
 * ListingDetailModal — Module 1: Listing Details, Click-to-Call & Report Flow
 * Covers PRD FR-DETAIL-01..05, FR-SAFE-01, and unavailable/expired listing handling.
 */
import React, { useEffect, useState } from 'react';
import { SafeImage } from './SafeImage';
import { LoadingSpinner } from './LoadingSpinner';
import { api, ApiError } from '../services/api';
import { ProduceListing } from '../types';
import { gradeStyle } from '../utils/formatting';
import { useApp } from '../context/AppContext';

const REPORT_REASONS = [
  { value: 'fake_listing', label: 'Fake or misleading listing / खोटी जाहिरात' },
  { value: 'wrong_price', label: 'Incorrect or unrealistic price / चुकीची किंमत' },
  { value: 'wrong_contact', label: 'Wrong phone number / चुकीचा मोबाईल नंबर' },
  { value: 'already_sold', label: 'Already sold or stale / माल विकला गेला आहे' },
  { value: 'spam', label: 'Spam or duplicate / स्पॅम किंवा दुबार' },
  { value: 'offensive', label: 'Inappropriate content / अयोग्य मजकूर' },
  { value: 'other', label: 'Other / इतर' },
];

interface ListingDetailModalProps {
  listingId: string | null;
  initialListing?: ProduceListing | null;
  onClose: () => void;
  onCall: (id: string) => void;
  onChat: (id: string) => void;
  onOrder: (id: string) => void;
  onToggleSaved: (id: string) => void;
  isSaved: boolean;
}

export const ListingDetailModal: React.FC<ListingDetailModalProps> = ({
  listingId,
  initialListing,
  onClose,
  onCall,
  onChat,
  onOrder,
  onToggleSaved,
  isSaved,
}) => {
  const { showToast } = useApp();
  const [listing, setListing] = useState<ProduceListing | null>(initialListing || null);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [copiedPhone, setCopiedPhone] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('fake_listing');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportDone, setReportDone] = useState(false);

  useEffect(() => {
    if (!listingId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    setUnavailable(false);
    setReportOpen(false);
    setReportDone(false);
    setCopiedPhone(false);
    if (initialListing) setListing(initialListing);

    api
      .getListingById(listingId)
      .then((res) => {
        if (!cancelled) {
          setListing(res.item);
          setUnavailable(res.unavailable);
          void api.trackEvent('listing_detail_viewed', {
            listingId,
            properties: { unavailable: res.unavailable },
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          if (err instanceof ApiError && err.status === 404) {
            setUnavailable(true);
          } else {
            setLoadError(err instanceof Error ? err.message : 'Unable to load listing details');
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [listingId, initialListing]);

  useEffect(() => {
    if (!listingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listingId, onClose]);

  if (!listingId) return null;

  const handleCopyPhone = async () => {
    if (!listing?.sellerPhone) return;
    try {
      await navigator.clipboard.writeText(listing.sellerPhone);
      setCopiedPhone(true);
      showToast('Phone number copied / नंबर कॉपी झाला', 'info');
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      showToast(`Phone: ${listing.sellerPhone}`, 'info');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listing) return;
    setSubmittingReport(true);
    try {
      await api.reportListing(listing.id, reportReason, reportDetails);
      setReportDone(true);
      setReportDetails('');
      showToast('Report submitted for review / तक्रार नोंदवली गेली', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit report', 'error');
    } finally {
      setSubmittingReport(false);
    }
  };

  const grade = listing ? gradeStyle(listing.grade) : null;

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={listing ? `${listing.nameEn} details` : 'Listing details'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-surface-container-lowest border border-outline-variant rounded-t-2xl sm:rounded-2xl shadow-2xl animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-surface-container-lowest/95 backdrop-blur border-b border-outline-variant/60">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-on-surface truncate">
              Produce Details / शेतमाल तपशील
            </h2>
            {listing && (
              <p className="text-[11px] text-on-surface-variant">
                Published: {listing.publishedDate} · {listing.views} views
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {listing && !unavailable && (
              <button
                type="button"
                onClick={() => onToggleSaved(listing.id)}
                aria-label={isSaved ? 'Remove from watchlist' : 'Save to watchlist'}
                className="w-9 h-9 rounded-full hover:bg-surface-container text-primary flex items-center justify-center"
              >
                <span className={`material-symbols-outlined text-[21px] ${isSaved ? 'filled' : ''}`}>
                  favorite
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close listing details"
              className="w-9 h-9 rounded-full hover:bg-surface-container text-on-surface flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[21px]">close</span>
            </button>
          </div>
        </div>

        {/* Body */}
        {loading && !listing ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner label="Loading listing..." labelMr="तपशील लोड होत आहेत..." />
          </div>
        ) : loadError ? (
          <div className="p-8 text-center space-y-3">
            <span className="material-symbols-outlined text-4xl text-error">error</span>
            <p className="text-sm font-semibold text-on-surface">{loadError}</p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-primary text-on-primary text-sm font-semibold"
            >
              Close
            </button>
          </div>
        ) : unavailable && (!listing || listing.status !== 'active') ? (
          <div className="p-8 text-center space-y-3">
            <span className="material-symbols-outlined text-5xl text-outline">inventory_2</span>
            <h3 className="text-lg font-bold text-on-surface">
              Listing Unavailable / ही जाहिरात उपलब्ध नाही
            </h3>
            <p className="text-sm text-on-surface-variant">
              This produce listing has expired, been sold, or removed by the seller. Contact details are hidden.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold"
            >
              Back to Listings
            </button>
          </div>
        ) : listing ? (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="relative h-56 sm:h-64 rounded-xl overflow-hidden bg-surface-container">
              <SafeImage
                src={listing.imageUrl}
                alt={`${listing.nameEn} - ${listing.nameMr}`}
                className="w-full h-full object-cover"
                fallbackLabel={listing.nameEn}
              />
              <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                {listing.verified && (
                  <span className="bg-primary text-on-primary text-xs font-semibold px-2.5 py-1 rounded-md shadow flex items-center gap-1">
                    <span className="material-symbols-outlined filled text-[14px]">verified</span>
                    Seller Info
                  </span>
                )}
                {listing.isOrganic && (
                  <span className="bg-secondary-container text-on-secondary-container text-xs font-semibold px-2.5 py-1 rounded-md shadow flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">nest_eco_leaf</span>
                    Organic (Seller-reported)
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-extrabold text-on-surface">
                  {listing.nameEn}
                </h3>
                {grade && (
                  <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${grade.bg} ${grade.text}`}>
                    {listing.grade}
                  </span>
                )}
              </div>
              <p className="text-sm font-medium text-on-surface-variant">{listing.nameMr}</p>
              <p className="text-xs text-on-surface-variant flex items-center gap-1 pt-0.5">
                <span className="material-symbols-outlined text-[16px] text-primary">location_on</span>
                {listing.village}, {listing.district}, Maharashtra
              </p>
            </div>

            {/* Key Specs */}
            <div className="grid grid-cols-2 gap-3 bg-surface-container-low rounded-xl p-4 border border-outline-variant/60">
              <div>
                <div className="text-xs text-on-surface-variant">Available Quantity / उपलब्ध साठा</div>
                <div className="text-base font-extrabold text-on-surface tabular-nums mt-0.5">
                  {listing.quantity.toLocaleString('en-IN')} {listing.unit}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-on-surface-variant">Asking Price / अपेक्षित किंमत</div>
                <div className="text-xl font-extrabold text-primary tabular-nums mt-0.5">
                  ₹{listing.price.toLocaleString('en-IN')}
                  <span className="text-xs font-medium text-on-surface-variant ml-1">
                    / {listing.priceUnit}
                  </span>
                </div>
              </div>
            </div>

            {listing.description && (
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-on-surface-variant uppercase tracking-wide">
                  Description / अधिक माहिती
                </h4>
                <p className="text-sm text-on-surface leading-relaxed bg-surface p-3 rounded-lg border border-outline-variant/50">
                  {listing.description}
                </p>
              </div>
            )}

            {/* Seller Contact Info */}
            <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/60 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {listing.sellerAvatar ? (
                    <img
                      src={listing.sellerAvatar}
                      alt={listing.sellerName}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-outline-variant shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined">person</span>
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-on-surface truncate">
                      {listing.sellerName}
                    </div>
                    <div className="text-xs text-on-surface-variant tabular-nums">
                      {listing.sellerPhone || 'Contact hidden'}
                    </div>
                  </div>
                </div>
                {listing.sellerPhone && (
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="px-3 h-9 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-semibold text-on-surface hover:border-primary flex items-center gap-1 shrink-0"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      {copiedPhone ? 'check' : 'content_copy'}
                    </span>
                    <span>{copiedPhone ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {listing.sellerPhone && (
                  <a
                    href={`tel:${listing.sellerPhone}`}
                    onClick={() => onCall(listing.id)}
                    className="col-span-2 min-h-[44px] flex items-center justify-center gap-1.5 bg-primary hover:bg-primary-container text-on-primary px-3 rounded-xl text-xs font-bold transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]">call</span>
                    <span>Call Seller / फोन करा</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onChat(listing.id);
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-1 bg-surface-container-lowest border border-outline-variant hover:border-primary text-on-surface px-2.5 rounded-xl text-xs font-semibold transition-colors"
                >
                  <span className="material-symbols-outlined text-[17px] text-primary">chat</span>
                  <span>Chat</span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOrder(listing.id);
                  }}
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[15px]">account_balance_wallet</span>
                  Quick Buy via UPI →
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen((o) => !o)}
                  className="text-xs font-semibold text-error hover:underline flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[15px]">flag</span>
                  Report / तक्रार
                </button>
              </div>
            </div>

            {/* Privacy Disclaimer (PRD Appendix A) */}
            <p className="text-[11px] text-on-surface-variant leading-relaxed">
              Disclaimer: Price, stock, and quality details are seller-provided. Verify produce before completing any transaction. Phone number is shown solely for direct buyer-farmer contact.
            </p>

            {/* Report Form (FR-SAFE-01) */}
            {reportOpen && (
              <div className="bg-error-container/30 border border-error/30 rounded-xl p-4 space-y-3 animate-fade-in">
                {reportDone ? (
                  <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                    <span className="material-symbols-outlined filled">check_circle</span>
                    <span>Thank you! Your report has been queued for moderation review.</span>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitReport} className="space-y-3">
                    <h4 className="text-sm font-bold text-on-surface">
                      Report this listing / या जाहिरातीची तक्रार करा
                    </h4>
                    <select
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      aria-label="Report reason"
                      className="w-full h-10 px-3 bg-surface-container-lowest border border-outline-variant rounded-lg text-xs"
                    >
                      {REPORT_REASONS.map((r) => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      placeholder="Optional details / अधिक माहिती (पर्यायी)"
                      maxLength={400}
                      className="w-full p-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg text-xs resize-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setReportOpen(false)}
                        className="px-3 h-9 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface bg-surface-container-lowest"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submittingReport}
                        className="px-4 h-9 rounded-lg bg-error text-on-error text-xs font-bold disabled:opacity-60"
                      >
                        {submittingReport ? 'Submitting...' : 'Submit Report / तक्रार पाठवा'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
