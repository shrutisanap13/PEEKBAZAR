/**
 * OrderDetailsScreen — Module 2: Order Details & Live Transport Tracking
 * Backed by GET /api/orders, PATCH /api/orders/:id/status, PATCH /api/orders/:id/tracking,
 * and GET /api/orders/:id/invoice.
 */
import React, { useEffect, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { SafeImage } from '../components/SafeImage';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useApp } from '../context/AppContext';
import { api, getAuthToken, type ServerOrderRecord } from '../services/api';

interface OrderDetailsScreenProps {
  showLiveTransport?: boolean;
}

export const OrderDetailsScreen: React.FC<OrderDetailsScreenProps> = ({
  showLiveTransport = false,
}) => {
  const {
    isAuthenticated,
    user,
    orders,
    activeOrderId,
    refreshOrders,
    openOrder,
    createOrderFromListing,
    openChatFor,
    navigate,
    showToast,
  } = useApp();

  const order = (orders.find((o) => o.id === activeOrderId) || orders[0]) as
    | ServerOrderRecord
    | undefined;

  const [truckProgress, setTruckProgress] = useState(order?.routeProgress ?? 0);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (order) {
      setTruckProgress(order.routeProgress ?? (order.status === 'Completed' ? 100 : 0));
    }
  }, [order?.id, order?.routeProgress, order?.status]);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar
          title={showLiveTransport ? 'Live Transport / लाईव्ह ट्रान्सपोर्ट' : 'Order Details / ऑर्डर तपशील'}
          showBack
        />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <span className="material-symbols-outlined text-5xl text-primary">lock</span>
            <h2 className="text-xl font-bold text-on-surface">Sign in to view orders</h2>
            <p className="text-sm text-on-surface-variant">
              Orders and live delivery details are private to the buyer and seller.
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

  if (!order) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar
          title={showLiveTransport ? 'Live Transport / लाईव्ह ट्रान्सपोर्ट' : 'Order Details / ऑर्डर तपशील'}
          showBack
        />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <span className="material-symbols-outlined text-5xl text-outline">receipt_long</span>
            <h2 className="text-xl font-bold text-on-surface">No orders yet</h2>
            <p className="text-sm text-on-surface-variant">
              Accept a negotiated offer or place a direct order from any produce listing to track it here.
            </p>
            <button
              type="button"
              onClick={() => navigate('catalog')}
              className="px-5 h-11 rounded-xl bg-primary text-on-primary text-sm font-bold"
            >
              Explore Catalog
            </button>
          </div>
        </main>
      </div>
    );
  }

  const canManageFulfillment =
    user.role === 'admin' || (Boolean(order.sellerId) && order.sellerId === user.id);

  const etaMins =
    order.etaMinutes ?? Math.max(5, Math.round(((100 - truckProgress) / 100) * 90));
  const distKm =
    order.distanceKm ?? Math.max(1, Math.round(((100 - truckProgress) / 100) * 28));

  const downloadInvoice = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/invoice`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error('Unable to download invoice');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Peekbazar-Invoice-${order.id}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Downloaded invoice for #${order.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invoice download failed', 'error');
    }
  };

  const handleStatusUpdate = async (next: 'In Transit' | 'Completed' | 'Cancelled') => {
    setUpdating(true);
    try {
      await api.updateOrderStatus(order.id, next);
      await refreshOrders();
      showToast(`Order #${order.id} updated to ${next}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update order status', 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleSaveTracking = async (progress: number) => {
    setTruckProgress(progress);
    if (!canManageFulfillment) return;
    try {
      await api.updateOrderTracking(order.id, {
        routeProgress: progress,
        etaMinutes: Math.max(5, Math.round(((100 - progress) / 100) * 90)),
        distanceKm: Math.max(1, Math.round(((100 - progress) / 100) * 28)),
      });
      await refreshOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save tracking update', 'error');
    }
  };

  // Truck position along quadratic curve M 20 85 Q 160 15, 340 90
  const t = Math.max(0.02, Math.min(0.98, truckProgress / 100));
  const x = (1 - t) * (1 - t) * 20 + 2 * (1 - t) * t * 160 + t * t * 340;
  const y = (1 - t) * (1 - t) * 85 + 2 * (1 - t) * t * 15 + t * t * 90;

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar
        title={showLiveTransport ? 'Live Transport / लाईव्ह ट्रान्सपोर्ट' : 'Order Details / ऑर्डर तपशील'}
        subtitle={`Order #${order.id}`}
        showBack
      />

      <main className="max-w-4xl mx-auto px-4 lg:px-8 py-5 space-y-5">
        {orders.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
            {orders.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => openOrder(o.id, showLiveTransport ? 'live-tracking' : 'order-details')}
                className={`px-3.5 h-9 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${
                  o.id === order.id
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container border border-outline-variant text-on-surface-variant'
                }`}
              >
                #{o.id} · {o.productNameEn.split(' ')[0]}
              </button>
            ))}
          </div>
        )}

        <section className="bg-surface-container-low border border-outline-variant rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap justify-between items-start gap-2">
            <div>
              <span className="text-xs font-medium text-on-surface-variant">Order ID / ऑर्डर आयडी</span>
              <h2 className="text-2xl font-extrabold text-on-surface tabular-nums">#{order.id}</h2>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary-container text-on-primary-container rounded-full text-xs font-bold">
              <span className="material-symbols-outlined filled text-[16px]">
                {order.status === 'Completed' ? 'check_circle' : 'local_shipping'}
              </span>
              <span>
                {order.status} / {order.statusMr}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-on-surface-variant border-t border-outline-variant/60 pt-3">
            <span>
              Date: <strong className="text-on-surface">{order.date}</strong>
            </span>
            <span>
              Payment: <strong className="text-on-surface">{order.paymentMethod}</strong>
            </span>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Timeline */}
          <section className="lg:col-span-7 bg-surface-container-lowest border border-outline-variant rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-on-surface">Order Tracking / ऑर्डर ट्रॅकिंग</h3>
              {!showLiveTransport && (
                <button
                  type="button"
                  onClick={() => navigate('live-tracking')}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Open Live Map →
                </button>
              )}
            </div>

            <div className="relative pl-7 space-y-6 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-primary-container">
              {order.timeline.map((step, idx) => (
                <div key={step.step} className="relative">
                  <span
                    className={`absolute -left-7 top-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                      step.completed
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-highest text-on-surface-variant'
                    }`}
                  >
                    {step.completed ? '✓' : idx + 1}
                  </span>
                  <div>
                    <h4 className="text-sm font-bold text-on-surface">
                      {step.step} / {step.stepMr}
                    </h4>
                    <p className="text-xs text-on-surface-variant mt-0.5">{step.time}</p>

                    {idx === 2 && showLiveTransport && (
                      <div className="mt-3 bg-surface-container-low p-3.5 rounded-xl border border-outline-variant space-y-3">
                        <div className="flex justify-between items-center gap-2">
                          <span className="text-xs font-bold text-primary">
                            Transport Route / वाहतूक मार्ग
                          </span>
                          <span className="text-xs font-bold text-on-surface tabular-nums">
                            {truckProgress >= 100 ? 'Arrived' : `ETA: ${etaMins} mins`}
                          </span>
                        </div>
                        <div className="h-36 w-full bg-surface-container rounded-lg relative overflow-hidden border border-outline-variant">
                          <div className="absolute inset-0 opacity-25 bg-[radial-gradient(#2e7d32_1px,transparent_1px)] [background-size:14px_14px]" />
                          <svg viewBox="0 0 360 110" className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
                            <path d="M 20 85 Q 160 15, 340 90" fill="none" stroke="#90d792" strokeWidth="4" opacity="0.6" />
                            <path d="M 20 85 Q 160 15, 340 90" fill="none" stroke="#0d631b" strokeDasharray="8 6" strokeWidth="3" className="animate-route-dash" />
                            <circle cx="20" cy="85" r="5" fill="#0d631b" />
                            <circle cx="340" cy="90" r="6" fill="#2e7d32" stroke="#ffffff" strokeWidth="2" />
                          </svg>
                          <div
                            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-all duration-300"
                            style={{ left: `${(x / 360) * 100}%`, top: `${(y / 110) * 100}%` }}
                          >
                            <span className="material-symbols-outlined text-primary text-xl bg-primary-fixed p-1 rounded-full shadow-md">
                              local_shipping
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] text-on-surface-variant">
                            <span>
                              {canManageFulfillment ? 'Update Route Progress (Seller/Admin)' : 'Route Progress'}
                            </span>
                            <span className="font-semibold tabular-nums">{truckProgress}% · {distKm} km left</span>
                          </div>
                          {canManageFulfillment && (
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={truckProgress}
                              onChange={(e) => setTruckProgress(Number(e.target.value))}
                              onMouseUp={(e) => void handleSaveTracking(Number((e.target as HTMLInputElement).value))}
                              onTouchEnd={(e) => void handleSaveTracking(Number((e.target as HTMLInputElement).value))}
                              className="w-full accent-primary cursor-pointer"
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {canManageFulfillment && order.status !== 'Completed' && (
              <div className="pt-3 border-t border-outline-variant/60 flex flex-wrap gap-2">
                {order.status !== 'In Transit' && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleStatusUpdate('In Transit')}
                    className="px-4 h-10 rounded-lg bg-primary text-on-primary text-xs font-bold disabled:opacity-60"
                  >
                    Mark Dispatched / रवाना करा
                  </button>
                )}
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void handleStatusUpdate('Completed')}
                  className="px-4 h-10 rounded-lg bg-secondary text-on-secondary text-xs font-bold disabled:opacity-60"
                >
                  Mark Delivered / वितरण पूर्ण
                </button>
              </div>
            )}
          </section>

          {/* Right column */}
          <div className="lg:col-span-5 space-y-5">
            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 space-y-4 shadow-sm">
              <h3 className="text-base font-bold text-on-surface">Produce Details / मालाचा तपशील</h3>
              <div className="flex gap-3.5 items-center">
                <div className="w-20 h-20 rounded-lg overflow-hidden bg-surface-container shrink-0">
                  <SafeImage src={order.imageUrl} alt={order.productNameEn} className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-on-surface">
                    {order.productNameEn} / {order.productNameMr}
                  </h4>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {order.quantity} {order.unit} ({order.grade})
                  </p>
                  <p className="text-xs font-bold text-primary mt-1 tabular-nums">
                    ₹{order.ratePerUnit.toLocaleString('en-IN')} / {order.unit.replace(/s$/, '')}
                  </p>
                </div>
              </div>
              <div className="border-t border-outline-variant/60 pt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Subtotal:</span>
                  <span className="font-semibold tabular-nums">₹{order.subtotal.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Transport:</span>
                  <span className="font-semibold tabular-nums">₹{order.transportFee.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-outline-variant/60 text-base font-extrabold text-primary">
                  <span>Grand Total:</span>
                  <span className="tabular-nums">₹{order.total.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </section>

            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 space-y-3 shadow-sm">
              <div>
                <span className="text-xs text-on-surface-variant">Producer / उत्पादक</span>
                <h3 className="text-base font-bold text-on-surface">{order.producerName}</h3>
                <p className="text-xs text-on-surface-variant">{order.producerLocation}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`tel:${order.producerPhone}`}
                  className="bg-primary text-on-primary h-10 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">call</span>
                  Call
                </a>
                <button
                  type="button"
                  onClick={() => openChatFor(order.listingId)}
                  className="bg-surface border border-outline text-on-surface h-10 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">chat</span>
                  Chat
                </button>
              </div>
            </section>
          </div>
        </div>

        {/* Footer Actions */}
        <section className="space-y-3">
          {!order.paid && order.status === 'Pending' && (
            <button
              type="button"
              onClick={() => openOrder(order.id, 'upi-payment')}
              className="w-full bg-secondary text-on-secondary h-12 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-sm"
            >
              <span className="material-symbols-outlined">account_balance_wallet</span>
              <span>Complete UPI Payment (₹{order.total.toLocaleString('en-IN')})</span>
            </button>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => void downloadInvoice()}
              className="bg-primary text-on-primary h-12 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-[20px]">download</span>
              <span>Download Invoice</span>
            </button>
            {!order.paid && order.status === 'Pending' && (
              <button
                type="button"
                disabled={updating}
                onClick={() => void handleStatusUpdate('Cancelled')}
                className="border border-error text-error h-12 px-4 rounded-xl text-sm font-semibold"
              >
                Cancel Order
              </button>
            )}
            <button
              type="button"
              onClick={() => createOrderFromListing(order.listingId, order.quantity)}
              className="bg-surface-container-lowest border border-outline text-on-surface h-12 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[20px]">replay</span>
              <span>Reorder</span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
