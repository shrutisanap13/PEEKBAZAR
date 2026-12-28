/**
 * ChatNegotiationScreen — Module 2: Real Direct Chat & Price Negotiation
 * Backed by /api/chats, /api/chats/:threadId, /messages, /offers, /accept, /reject.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { SafeImage } from '../components/SafeImage';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useApp } from '../context/AppContext';
import {
  api,
  type ChatThreadDetailResponse,
  type ChatThreadSummary,
} from '../services/api';
import { IMAGES } from '../data/seed';

export const ChatNegotiationScreen: React.FC = () => {
  const {
    isAuthenticated,
    activeChatThreadId,
    setActiveChatThreadId,
    openOrder,
    refreshOrders,
    goBack,
    navigate,
    recordCall,
    showToast,
  } = useApp();

  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [detail, setDetail] = useState<ChatThreadDetailResponse | null>(null);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState('');

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [counterOpen, setCounterOpen] = useState(false);
  const [counterPrice, setCounterPrice] = useState('');
  const [actingOffer, setActingOffer] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadThreads = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingThreads(true);
    setError('');
    try {
      const res = await api.getChats();
      setThreads(res.threads);
      if (!activeChatThreadId && res.threads.length > 0) {
        setActiveChatThreadId(res.threads[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversations');
    } finally {
      setLoadingThreads(false);
    }
  }, [isAuthenticated, activeChatThreadId, setActiveChatThreadId]);

  const loadDetail = useCallback(async (threadId: string) => {
    setLoadingDetail(true);
    setError('');
    try {
      const res = await api.getChatThread(threadId);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) void loadThreads();
  }, [isAuthenticated, loadThreads]);

  useEffect(() => {
    if (isAuthenticated && activeChatThreadId) {
      void loadDetail(activeChatThreadId);
    }
  }, [isAuthenticated, activeChatThreadId, loadDetail]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [detail?.messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !activeChatThreadId || sending) return;
    setSending(true);
    try {
      await api.sendChatMessage(activeChatThreadId, draft.trim());
      setDraft('');
      await loadDetail(activeChatThreadId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send message', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleCounterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChatThreadId || actingOffer) return;
    const priceNum = Number(counterPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      showToast('Enter a valid price greater than zero', 'error');
      return;
    }
    setActingOffer(true);
    try {
      await api.submitCounterOffer(activeChatThreadId, { pricePerUnit: priceNum });
      setCounterOpen(false);
      showToast(`Counter offer of ₹${priceNum.toLocaleString('en-IN')} sent!`);
      await loadDetail(activeChatThreadId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send offer', 'error');
    } finally {
      setActingOffer(false);
    }
  };

  const handleAcceptOffer = async () => {
    if (!activeChatThreadId || !detail?.activeOffer || actingOffer) return;
    setActingOffer(true);
    try {
      const res = await api.acceptOffer(activeChatThreadId, detail.activeOffer.id);
      showToast(`Offer accepted! Order #${res.orderId} created.`);
      await refreshOrders();
      openOrder(res.orderId, 'upi-payment');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to accept offer', 'error');
    } finally {
      setActingOffer(false);
    }
  };

  const handleRejectOffer = async () => {
    if (!activeChatThreadId || !detail?.activeOffer || actingOffer) return;
    setActingOffer(true);
    try {
      await api.rejectOffer(activeChatThreadId, detail.activeOffer.id);
      showToast('Offer declined', 'info');
      await loadDetail(activeChatThreadId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to decline offer', 'error');
    } finally {
      setActingOffer(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar title="Price Negotiation / भाव चर्चा" showBack />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <span className="material-symbols-outlined text-5xl text-primary">forum</span>
            <h2 className="text-xl font-bold text-on-surface">Sign in to negotiate directly</h2>
            <p className="text-sm text-on-surface-variant">
              Direct buyer–farmer chats and price offers are secured with OTP authentication.
            </p>
            <button
              type="button"
              onClick={() => navigate('login')}
              className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold"
            >
              Login with OTP / ओटीपी लॉगिन
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (loadingThreads && !detail) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner label="Loading conversations..." />
      </div>
    );
  }

  if (!activeChatThreadId && threads.length === 0) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar title="Price Negotiation / भाव चर्चा" showBack />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <span className="material-symbols-outlined text-5xl text-outline">chat_bubble_outline</span>
            <h2 className="text-xl font-bold text-on-surface">No conversations yet</h2>
            <p className="text-sm text-on-surface-variant">
              Open any listing in the catalog and tap Chat to start direct price negotiation with a farmer.
            </p>
            <button
              type="button"
              onClick={() => navigate('catalog')}
              className="px-5 h-11 rounded-xl bg-primary text-on-primary text-sm font-bold"
            >
              Browse Produce Catalog
            </button>
          </div>
        </main>
      </div>
    );
  }

  const listing = detail?.listing;
  const activeOffer = detail?.activeOffer;
  const canActOnOffer =
    activeOffer && ['pending', 'countered'].includes(activeOffer.status);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Chat Header */}
      <header className="sticky top-0 z-30 bg-surface-container-lowest border-b border-outline-variant/60">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={goBack}
              aria-label="Go back"
              className="w-10 h-10 -ml-1 flex items-center justify-center rounded-full hover:bg-surface-container shrink-0"
            >
              <span className="material-symbols-outlined">arrow_back</span>
            </button>
            <div className="w-10 h-10 rounded-full bg-surface-container-high overflow-hidden border border-outline-variant shrink-0">
              <SafeImage
                src={listing?.sellerAvatar || IMAGES.farmerRamesh}
                alt={listing?.sellerName || 'Seller'}
                className="w-full h-full object-cover"
                fallbackIcon="person"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-primary truncate leading-tight">
                {listing?.sellerName || 'Negotiation'}
              </h1>
              <p className="text-xs text-on-surface-variant truncate">
                {listing ? `${listing.nameEn} · ${listing.village}, ${listing.district}` : 'Loading...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => activeChatThreadId && void loadDetail(activeChatThreadId)}
              aria-label="Refresh messages"
              className="w-10 h-10 rounded-full hover:bg-surface-container text-on-surface-variant flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[20px]">refresh</span>
            </button>
            {listing?.sellerPhone && (
              <a
                href={`tel:${listing.sellerPhone}`}
                onClick={() => recordCall(listing.id)}
                aria-label="Call producer"
                className="w-10 h-10 rounded-full bg-surface-container-low hover:bg-secondary-container text-primary flex items-center justify-center"
              >
                <span className="material-symbols-outlined">call</span>
              </a>
            )}
          </div>
        </div>

        {/* Thread Switcher */}
        {threads.length > 1 && (
          <div className="max-w-4xl mx-auto px-4 pb-2 flex gap-2 overflow-x-auto no-scrollbar">
            {threads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveChatThreadId(t.id)}
                className={`px-3 h-8 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 ${
                  t.id === activeChatThreadId
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container border border-outline-variant text-on-surface-variant'
                }`}
              >
                {t.listingNameEn}
              </button>
            ))}
          </div>
        )}

        {/* Product Banner */}
        {listing && (
          <div className="bg-surface-container-low border-t border-outline-variant/40">
            <div className="max-w-4xl mx-auto px-4 py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-outline-variant bg-surface-container">
                  <SafeImage src={listing.imageUrl} alt={listing.nameEn} className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-on-surface truncate">{listing.nameEn}</div>
                  <div className="text-xs text-primary font-bold tabular-nums">
                    ₹{listing.price.toLocaleString('en-IN')} / {listing.priceUnit}
                    <span className="text-on-surface-variant font-normal ml-1.5">
                      ({listing.quantity} {listing.unit})
                    </span>
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold text-secondary shrink-0 capitalize">
                {detail?.thread.myRole}
              </span>
            </div>
          </div>
        )}
      </header>

      {/* Message Thread */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 py-5 space-y-4 pb-56 lg:pb-44">
        {error && (
          <div className="p-3 bg-error-container/40 border border-error/40 rounded-xl text-xs text-error">
            {error}
          </div>
        )}

        {loadingDetail && !detail ? (
          <div className="py-12 flex justify-center">
            <LoadingSpinner label="Loading messages..." />
          </div>
        ) : (
          detail?.messages.map((msg) => {
            if (msg.sender === 'system') {
              return (
                <div key={msg.id} className="flex justify-center">
                  <div className="max-w-md text-center bg-secondary-container/60 text-on-secondary-container border border-secondary/20 px-4 py-2.5 rounded-xl text-xs font-semibold">
                    <p>{msg.textEn}</p>
                    {msg.textMr && <p className="opacity-85 mt-0.5">{msg.textMr}</p>}
                  </div>
                </div>
              );
            }

            const isBuyer = msg.sender === 'buyer';
            return (
              <div key={msg.id} className={`flex flex-col ${isBuyer ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 shadow-sm space-y-1 ${
                    isBuyer
                      ? 'bg-primary-container text-on-primary-container rounded-tr-none'
                      : 'bg-surface-container-high text-on-surface border border-outline-variant/40 rounded-tl-none'
                  }`}
                >
                  <p className="text-sm">{msg.textEn}</p>
                  {msg.textMr && (
                    <p className="text-sm opacity-90">{msg.textMr}</p>
                  )}
                  <div className="text-[10px] mt-1 opacity-75">{msg.time}</div>
                </div>
              </div>
            );
          })
        )}

        {/* Active Offer Card */}
        {activeOffer && (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-semibold text-on-surface-variant">
                Latest Offer ({activeOffer.proposedByRole})
              </span>
              <span
                className={`text-xs font-bold capitalize ${
                  activeOffer.status === 'accepted'
                    ? 'text-primary'
                    : activeOffer.status === 'rejected'
                    ? 'text-error'
                    : 'text-secondary'
                }`}
              >
                {activeOffer.status}
              </span>
            </div>
            <div className="flex justify-between items-center py-3 border-y border-outline-variant/40 gap-3">
              <div>
                <div className="text-xl font-extrabold text-primary tabular-nums">
                  ₹{activeOffer.pricePerUnit.toLocaleString('en-IN')}{' '}
                  <span className="text-xs font-medium text-on-surface-variant">
                    / {activeOffer.unit}
                  </span>
                </div>
                <div className="text-xs text-on-surface-variant tabular-nums">
                  Quantity: {activeOffer.quantity} {listing?.unit || activeOffer.unit}
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-on-surface tabular-nums">
                  Total: ₹{activeOffer.totalAmount.toLocaleString('en-IN')}
                </div>
                <div className="text-xs text-secondary font-medium">{activeOffer.deliveryNote}</div>
              </div>
            </div>
          </div>
        )}

        {counterOpen && (
          <form
            onSubmit={(e) => void handleCounterSubmit(e)}
            className="bg-surface-container-lowest border border-primary rounded-xl p-4 shadow-sm space-y-3 animate-fade-in"
          >
            <div className="flex items-center justify-between">
              <label htmlFor="counter-price-input" className="text-sm font-bold text-on-surface">
                Enter Your Offer (₹ / {listing?.priceUnit || 'unit'})
              </label>
              <button
                type="button"
                onClick={() => setCounterOpen(false)}
                className="text-xs text-outline hover:text-on-surface"
              >
                Cancel
              </button>
            </div>
            <div className="flex gap-2">
              <input
                id="counter-price-input"
                type="number"
                min="1"
                step="1"
                required
                value={counterPrice}
                onChange={(e) => setCounterPrice(e.target.value)}
                className="flex-1 h-11 px-3 rounded-lg border border-outline-variant bg-surface text-sm font-bold tabular-nums"
              />
              <button
                type="submit"
                disabled={actingOffer}
                className="px-5 h-11 rounded-lg bg-primary text-on-primary text-sm font-semibold disabled:opacity-60"
              >
                Send Offer
              </button>
            </div>
          </form>
        )}

        <div ref={endRef} />
      </main>

      {/* Bottom Sticky Controls */}
      <div className="fixed bottom-[64px] lg:bottom-0 left-0 lg:left-64 right-0 bg-surface/95 backdrop-blur-md border-t border-outline-variant/60 z-30">
        <div className="max-w-4xl mx-auto px-4 py-2.5 space-y-2.5">
          {activeOffer && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar">
              {canActOnOffer && (
                <>
                  <button
                    type="button"
                    disabled={actingOffer}
                    onClick={() => void handleAcceptOffer()}
                    className="bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold px-4 h-10 rounded-full shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-[16px]">check_circle</span>
                    <span>
                      Accept ₹{activeOffer.pricePerUnit.toLocaleString('en-IN')} / स्वीकारा
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={actingOffer}
                    onClick={() => void handleRejectOffer()}
                    className="bg-error-container text-on-error-container text-xs font-semibold px-4 h-10 rounded-full whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    Decline
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setCounterPrice(String(Math.max(1, Math.round(activeOffer.pricePerUnit * 0.95))));
                  setCounterOpen(true);
                }}
                className="bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold px-4 h-10 rounded-full border border-outline-variant flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]">edit</span>
                <span>Counter Offer / नवीन भाव</span>
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => void handleSend(e)}
            className="bg-surface-container-lowest border border-outline-variant rounded-full shadow-sm flex items-center px-2 py-1"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Type a message... / संदेश लिहा..."
              className="flex-1 bg-transparent border-none focus:outline-none text-sm text-on-background px-3 h-10"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send message"
              className="w-10 h-10 bg-primary text-on-primary rounded-full hover:bg-primary-container flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]">send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
