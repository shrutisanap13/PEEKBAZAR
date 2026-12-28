/**
 * BuyerProfileScreen — Module 2: Real Authenticated Profile & Order History
 */
import React, { useEffect, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';

export const BuyerProfileScreen: React.FC = () => {
  const {
    isAuthenticated,
    user,
    updateUser,
    orders,
    refreshOrders,
    openOrder,
    createOrderFromListing,
    savedIds,
    listings,
    navigate,
    logout,
    showToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'orders' | 'preferences'>('orders');
  const [threadCount, setThreadCount] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(user.name);
  const [editLocation, setEditLocation] = useState(user.location);
  const [editAddress, setEditAddress] = useState(user.deliveryAddress);

  useEffect(() => {
    if (!isAuthenticated) return;
    void refreshOrders();
    api
      .getChats()
      .then((res) => setThreadCount(res.threads.length))
      .catch(() => {});
  }, [isAuthenticated, refreshOrders]);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar title="Peekbazar" subtitle="Profile & Order History / खाते" showBrandLogo />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <span className="material-symbols-outlined text-5xl text-primary">person</span>
            <h2 className="text-xl font-bold text-on-surface">Sign in to your account</h2>
            <p className="text-sm text-on-surface-variant">
              View your orders, active price negotiations, saved watchlist, and profile settings.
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

  const savedListings = listings.filter((l) => savedIds.includes(l.id));

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateUser({
      name: editName.trim() || user.name,
      location: editLocation.trim() || user.location,
      deliveryAddress: editAddress.trim() || user.deliveryAddress,
    });
    setEditOpen(false);
    showToast('Profile updated / प्रोफाईल अद्ययावत झाले');
  };

  const toggleLanguage = () => {
    const next = user.language === 'bilingual' ? 'mr' : user.language === 'mr' ? 'en' : 'bilingual';
    updateUser({ language: next });
    showToast(`Language set to ${next === 'mr' ? 'मराठी' : next === 'en' ? 'English' : 'EN / मराठी'}`, 'info');
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar title="Peekbazar" subtitle="Profile & Order History / खाते व ऑर्डर इतिहास" showBrandLogo />

      <main className="max-w-5xl mx-auto px-4 lg:px-8 py-6 space-y-6">
        <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-6 shadow-sm flex flex-col md:flex-row items-center md:items-start gap-6">
          <div className="relative shrink-0">
            <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-primary bg-surface-container">
              <SafeImage src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" fallbackIcon="person" />
            </div>
            {user.verified && (
              <div className="absolute bottom-0 right-0 bg-primary text-on-primary p-1 rounded-full shadow">
                <span className="material-symbols-outlined filled text-[16px]">verified</span>
              </div>
            )}
          </div>

          <div className="flex-1 text-center md:text-left space-y-1.5 min-w-0">
            <div className="flex flex-col md:flex-row md:items-center gap-2">
              <h2 className="text-2xl font-bold text-on-surface">
                {user.name} {user.nameMr ? `/ ${user.nameMr}` : ''}
              </h2>
              <span className="text-xs font-semibold text-primary capitalize">
                Verified {user.role}
              </span>
            </div>
            <p className="text-sm text-on-surface-variant flex items-center justify-center md:justify-start gap-1.5 tabular-nums">
              <span className="material-symbols-outlined text-[16px]">call</span>
              <span>{user.phone}</span>
            </p>
            <p className="text-xs text-outline">{user.location}</p>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditName(user.name);
              setEditLocation(user.location);
              setEditAddress(user.deliveryAddress);
              setEditOpen(true);
            }}
            className="px-4 h-10 border border-primary text-primary text-sm font-semibold rounded-lg hover:bg-primary hover:text-on-primary shrink-0"
          >
            Edit Profile
          </button>
        </section>

        {/* Real DB Metrics */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-surface-container-lowest border border-outline-variant p-5 rounded-xl flex items-center gap-4 shadow-sm">
            <div className="p-3 bg-primary-container text-on-primary-container rounded-xl">
              <span className="material-symbols-outlined filled text-2xl">receipt_long</span>
            </div>
            <div>
              <p className="text-xs text-on-surface-variant">Total Orders / एकूण ऑर्डर</p>
              <h3 className="text-xl font-bold text-on-surface tabular-nums">{orders.length}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('saved')}
            className="text-left bg-surface-container-lowest border border-outline-variant hover:border-primary p-5 rounded-xl flex items-center gap-4 shadow-sm"
          >
            <div className="p-3 bg-primary-container text-on-primary-container rounded-xl">
              <span className="material-symbols-outlined filled text-2xl">bookmark</span>
            </div>
            <div>
              <p className="text-xs text-on-surface-variant">Saved Listings / जतन केलेले</p>
              <h3 className="text-xl font-bold text-on-surface tabular-nums">{savedIds.length}</h3>
            </div>
          </button>
          <button
            type="button"
            onClick={() => navigate('chat')}
            className="text-left bg-surface-container-lowest border border-outline-variant hover:border-primary p-5 rounded-xl flex items-center gap-4 shadow-sm"
          >
            <div className="p-3 bg-primary-container text-on-primary-container rounded-xl">
              <span className="material-symbols-outlined filled text-2xl">forum</span>
            </div>
            <div>
              <p className="text-xs text-on-surface-variant">Active Chats / सक्रिय चर्चा</p>
              <h3 className="text-xl font-bold text-on-surface tabular-nums">{threadCount}</h3>
            </div>
          </button>
        </section>

        {/* Tabs */}
        <section className="space-y-4">
          <div className="flex border-b border-outline-variant gap-6 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`pb-3 border-b-2 text-sm font-bold flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'orders' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">receipt_long</span>
              <span>Order History ({orders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('preferences')}
              className={`pb-3 border-b-2 text-sm font-bold flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'preferences' ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">favorite</span>
              <span>Saved Watchlist ({savedListings.length})</span>
            </button>
          </div>

          {activeTab === 'orders' ? (
            orders.length === 0 ? (
              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-on-surface">No orders placed yet</p>
                <button
                  type="button"
                  onClick={() => navigate('catalog')}
                  className="px-4 h-10 bg-primary text-on-primary rounded-lg text-xs font-semibold"
                >
                  Browse Catalog
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((order) => (
                  <article key={order.id} className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 shadow-sm space-y-4">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                      <div>
                        <span className="text-xs text-outline tabular-nums">Order #{order.id} · {order.date}</span>
                        <h4 className="text-base font-bold text-on-surface mt-0.5">
                          {order.productNameEn} — {order.quantity} {order.unit}
                        </h4>
                      </div>
                      <span className="text-xs font-bold text-primary">
                        {order.status} / {order.statusMr}
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-outline-variant/60 pt-3">
                      <div>
                        <p className="text-sm font-bold text-on-surface tabular-nums">
                          Total: ₹{order.total.toLocaleString('en-IN')}
                        </p>
                        <p className="text-xs text-outline">Producer: {order.producerName}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openOrder(order.id, 'order-details')}
                          className="px-3.5 h-10 border border-outline-variant rounded-lg text-xs font-semibold"
                        >
                          View Details
                        </button>
                        {!order.paid && (
                          <button
                            type="button"
                            onClick={() => openOrder(order.id, 'upi-payment')}
                            className="px-3.5 h-10 bg-primary text-on-primary rounded-lg text-xs font-semibold"
                          >
                            Pay via UPI
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {savedListings.map((item) => (
                <div key={item.id} className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center gap-3">
                  <div className="w-16 h-16 rounded-lg overflow-hidden shrink-0 bg-surface-container">
                    <SafeImage src={item.imageUrl} alt={item.nameEn} className="w-full h-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold truncate">{item.nameEn}</div>
                    <div className="text-xs text-on-surface-variant truncate">{item.village}, {item.district}</div>
                    <div className="text-sm font-bold text-primary tabular-nums mt-0.5">
                      ₹{item.price.toLocaleString('en-IN')} / {item.priceUnit}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => createOrderFromListing(item.id)}
                    className="px-3 h-9 rounded-lg bg-primary text-on-primary text-xs font-semibold shrink-0"
                  >
                    Order
                  </button>
                </div>
              ))}
              {savedListings.length === 0 && (
                <p className="text-sm text-on-surface-variant">No saved listings yet.</p>
              )}
            </div>
          )}
        </section>

        {/* Settings */}
        <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 shadow-sm divide-y divide-outline-variant/50">
          <button type="button" onClick={toggleLanguage} className="w-full py-3.5 flex items-center justify-between text-left">
            <span className="text-sm font-medium">Language Preference / भाषा</span>
            <span className="text-xs font-bold text-primary">
              {user.language === 'mr' ? 'मराठी' : user.language === 'en' ? 'English' : 'EN / मराठी'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              updateUser({ notificationsEnabled: !user.notificationsEnabled });
              showToast(user.notificationsEnabled ? 'Notifications muted' : 'Notifications enabled', 'info');
            }}
            className="w-full py-3.5 flex items-center justify-between text-left"
          >
            <span className="text-sm font-medium">Notifications / सूचना</span>
            <span className="text-xs font-bold">{user.notificationsEnabled ? 'On' : 'Off'}</span>
          </button>
          {user.role === 'admin' && (
            <button type="button" onClick={() => navigate('admin')} className="w-full py-3.5 flex items-center justify-between text-left">
              <span className="text-sm font-medium">Admin Moderation Dashboard</span>
              <span className="material-symbols-outlined text-outline">chevron_right</span>
            </button>
          )}
          <button type="button" onClick={() => void logout()} className="w-full py-3.5 flex items-center justify-between text-left text-error font-semibold">
            <span className="text-sm">Logout / Switch Account</span>
            <span className="material-symbols-outlined text-error">logout</span>
          </button>
        </section>
      </main>

      {editOpen && (
        <div className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={() => setEditOpen(false)}>
          <form onSubmit={saveProfile} onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-2xl p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold">Edit Profile & Address</h3>
            <input type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Full Name" className="w-full h-11 px-3 rounded-lg border border-outline-variant bg-surface text-sm" />
            <input type="text" required value={editLocation} onChange={(e) => setEditLocation(e.target.value)} placeholder="Location" className="w-full h-11 px-3 rounded-lg border border-outline-variant bg-surface text-sm" />
            <textarea rows={3} required value={editAddress} onChange={(e) => setEditAddress(e.target.value)} placeholder="Delivery Address" className="w-full p-3 rounded-lg border border-outline-variant bg-surface text-sm" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditOpen(false)} className="flex-1 h-11 rounded-xl border border-outline-variant text-sm font-semibold">Cancel</button>
              <button type="submit" className="flex-1 h-11 rounded-xl bg-primary text-on-primary text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
