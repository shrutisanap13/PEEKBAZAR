/**
 * UpiPaymentScreen — Module 2: Server-Verified UPI Payment Flow
 * Calls POST /api/orders/:id/pay (idempotency-key protected, server-computed amount).
 * Clearly notes sandbox settlement when no live NPCI/Razorpay gateway is configured.
 */
import React, { useRef, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';

const UPI_APPS = [
  { id: 'gpay', name: 'Google Pay', sub: 'Instant / त्वरित', badge: 'G', badgeBg: 'bg-primary-container text-on-primary-container' },
  { id: 'phonepe', name: 'PhonePe', sub: 'Instant / त्वरित', badge: 'P', badgeBg: 'bg-secondary-container text-on-secondary-container' },
  { id: 'paytm', name: 'Paytm UPI', sub: 'Instant / त्वरित', badge: 'Pt', badgeBg: 'bg-surface-container-high text-primary' },
  { id: 'bhim', name: 'BHIM UPI', sub: 'Govt / शासकीय', badge: 'B', badgeBg: 'bg-primary text-on-primary' },
];

export const UpiPaymentScreen: React.FC = () => {
  const { isAuthenticated, orders, activeOrderId, refreshOrders, openOrder, navigate, showToast } =
    useApp();
  const order = orders.find((o) => o.id === activeOrderId) || orders[0];

  const [selectedApp, setSelectedApp] = useState('gpay');
  const [vpa, setVpa] = useState('');
  const [vpaError, setVpaError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [receipt, setReceipt] = useState<{
    referenceNo: string;
    amount: number;
    method: string;
    settlementMode: string;
  } | null>(null);
  const idemKeyRef = useRef(`pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar title="UPI Payment / युपीआय पेमेंट" showBack />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4">
            <span className="material-symbols-outlined text-5xl text-primary">lock</span>
            <h2 className="text-xl font-bold text-on-surface">Sign in to complete payment</h2>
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

  if (!order) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar title="UPI Payment / युपीआय पेमेंट" showBack />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4">
            <span className="material-symbols-outlined text-5xl text-outline">account_balance_wallet</span>
            <h2 className="text-xl font-bold text-on-surface">No pending order selected</h2>
            <button
              type="button"
              onClick={() => navigate('catalog')}
              className="px-5 h-11 rounded-xl bg-primary text-on-primary text-sm font-bold"
            >
              Browse Produce
            </button>
          </div>
        </main>
      </div>
    );
  }

  const handlePay = async () => {
    if (processing) return;
    setVpaError('');
    if (vpa.trim() && !/^[\w.\-]{2,}@[\w]{2,}$/i.test(vpa.trim())) {
      setVpaError('Enter a valid UPI ID (e.g. 9876543210@upi)');
      return;
    }

    setProcessing(true);
    const chosen = UPI_APPS.find((a) => a.id === selectedApp);
    try {
      const res = await api.payOrder(order.id, {
        method: chosen?.name || 'UPI',
        vpa: vpa.trim() || undefined,
        idempotencyKey: idemKeyRef.current,
      });
      setReceipt(res.payment);
      await refreshOrders();
      showToast(`Payment recorded (Ref ${res.payment.referenceNo})!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Payment failed', 'error');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar title="UPI Payment / युपीआय पेमेंट" showBack />

      <main className="max-w-xl mx-auto px-4 py-6 space-y-6">
        {receipt || order.paid ? (
          <section className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant shadow-sm text-center space-y-4 animate-fade-in">
            <div className="w-16 h-16 mx-auto rounded-full bg-primary-container text-on-primary-container flex items-center justify-center">
              <span className="material-symbols-outlined filled text-4xl">check_circle</span>
            </div>
            <div>
              <h2 className="text-2xl font-extrabold text-primary">Payment Confirmed!</h2>
              <p className="text-sm text-on-surface-variant mt-1">
                Order #{order.id} is confirmed and persisted.
              </p>
            </div>
            <div className="bg-surface-container-low rounded-xl p-4 text-sm space-y-1.5 text-left border border-outline-variant/60">
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Amount:</span>
                <strong className="text-primary tabular-nums">
                  ₹{(receipt?.amount ?? order.total).toLocaleString('en-IN')}
                </strong>
              </div>
              {receipt && (
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Reference:</span>
                  <strong className="tabular-nums">{receipt.referenceNo}</strong>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Method:</span>
                <strong>{receipt?.method ?? order.paymentMethod}</strong>
              </div>
              {receipt?.settlementMode === 'sandbox' && (
                <p className="text-[11px] text-on-surface-variant pt-1">
                  Mode: Sandbox settlement (no live payment gateway configured).
                </p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => openOrder(order.id, 'live-tracking')}
                className="flex-1 h-12 rounded-xl bg-primary text-on-primary text-sm font-bold"
              >
                Track Delivery
              </button>
              <button
                type="button"
                onClick={() => openOrder(order.id, 'order-details')}
                className="flex-1 h-12 rounded-xl border border-outline text-on-surface text-sm font-semibold"
              >
                Order Details
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant shadow-sm space-y-3">
              <div className="flex justify-between items-center border-b border-outline-variant/60 pb-3.5 gap-3">
                <div>
                  <span className="text-xs text-on-surface-variant block">Order ID</span>
                  <span className="text-base font-bold text-on-surface tabular-nums">#{order.id}</span>
                  <span className="block text-xs text-on-surface-variant mt-0.5">
                    {order.productNameEn} ({order.quantity} {order.unit})
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs text-on-surface-variant block">Total (Server-verified)</span>
                  <span className="text-2xl font-extrabold text-primary tabular-nums">
                    ₹{order.total.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                <span className="material-symbols-outlined text-[16px] text-primary">info</span>
                <span>Sandbox UPI settlement mode — no real bank debit occurs.</span>
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-bold text-on-surface">Choose UPI App</h2>
              <div className="grid grid-cols-2 gap-3">
                {UPI_APPS.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setSelectedApp(app.id)}
                    className={`flex items-center gap-3 p-4 rounded-xl bg-surface-container-lowest border text-left ${
                      selectedApp === app.id
                        ? 'border-primary ring-2 ring-primary/20'
                        : 'border-outline-variant hover:border-primary/60'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${app.badgeBg}`}>
                      {app.badge}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-on-surface truncate">{app.name}</div>
                      <div className="text-xs text-on-surface-variant">{app.sub}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2 bg-surface-container-lowest p-5 rounded-xl border border-outline-variant shadow-sm">
              <label htmlFor="upi-vpa-input" className="text-sm font-bold text-on-surface block">
                UPI ID / VPA (Optional)
              </label>
              <input
                id="upi-vpa-input"
                type="text"
                value={vpa}
                onChange={(e) => {
                  setVpa(e.target.value);
                  setVpaError('');
                }}
                placeholder="e.g. 9876543210@upi"
                className="w-full h-12 rounded-xl border border-outline-variant bg-surface px-4 text-sm"
              />
              {vpaError && <p className="text-xs text-error">{vpaError}</p>}
            </section>

            <button
              type="button"
              disabled={processing}
              onClick={() => void handlePay()}
              className="w-full h-14 rounded-xl bg-primary text-on-primary text-base font-bold shadow-md hover:bg-primary-container disabled:opacity-70 flex items-center justify-center gap-2"
            >
              {processing ? (
                <>
                  <span className="material-symbols-outlined animate-spin">progress_activity</span>
                  <span>Confirming Payment...</span>
                </>
              ) : (
                <>
                  <span className="tabular-nums">Pay ₹{order.total.toLocaleString('en-IN')}</span>
                  <span className="material-symbols-outlined">arrow_forward</span>
                </>
              )}
            </button>
          </>
        )}
      </main>
    </div>
  );
};
