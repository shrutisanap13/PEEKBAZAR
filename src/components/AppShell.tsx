import React from 'react';
import { useApp } from '../context/AppContext';
import { ScreenId } from '../types';

interface NavTab {
  id: ScreenId;
  label: string;
  labelMr: string;
  icon: string;
  matches: ScreenId[];
}

const PRIMARY_TABS: NavTab[] = [
  { id: 'catalog', label: 'Home', labelMr: 'मुख्यपृष्ठ', icon: 'home', matches: ['catalog'] },
  { id: 'search', label: 'Search', labelMr: 'शोध', icon: 'search', matches: ['search'] },
  { id: 'publish', label: 'Sell', labelMr: 'विक्री', icon: 'add_circle', matches: ['publish'] },
  {
    id: 'seller',
    label: 'Listings',
    labelMr: 'यादी',
    icon: 'list_alt',
    matches: ['seller', 'saved', 'chat', 'order-details', 'live-tracking'],
  },
  {
    id: 'profile',
    label: 'Profile',
    labelMr: 'खाते',
    icon: 'person',
    matches: ['profile', 'upi-payment', 'admin', 'login', 'scheme-checker', 'scheme-apply', 'scheme-success'],
  },
];

const DESKTOP_MODULES: { id: ScreenId; label: string; icon: string; badge?: 'saved' | 'admin' | 'orders' }[] = [
  { id: 'catalog', label: 'Produce Catalog', icon: 'storefront' },
  { id: 'search', label: 'Buyer Search', icon: 'search' },
  { id: 'publish', label: 'Publish Produce', icon: 'add_circle' },
  { id: 'seller', label: 'Farmer Dashboard', icon: 'agriculture' },
  { id: 'saved', label: 'Saved Watchlist', icon: 'favorite', badge: 'saved' },
  { id: 'chat', label: 'Price Negotiation', icon: 'forum' },
  { id: 'order-details', label: 'Order Tracking', icon: 'receipt_long', badge: 'orders' },
  { id: 'live-tracking', label: 'Live Transport', icon: 'local_shipping' },
  { id: 'upi-payment', label: 'UPI Payment', icon: 'account_balance_wallet' },
  { id: 'scheme-checker', label: 'Gov. Schemes', icon: 'verified' },
  { id: 'admin', label: 'Admin Dashboard', icon: 'admin_panel_settings', badge: 'admin' },
  { id: 'profile', label: 'Buyer Profile', icon: 'person' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    screen,
    navigate,
    savedIds,
    adminPendingCount,
    orders,
    user,
    isAuthenticated,
    notifications,
    unreadCount,
    notificationsOpen,
    setNotificationsOpen,
    markAllNotificationsRead,
    markNotificationRead,
    setActiveChatThreadId,
    setActiveOrderId,
    setActiveSchemeRef,
  } = useApp();

  return (
    <div className="min-h-screen bg-background text-on-background flex">
      {/* Desktop Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-surface-container-lowest border-r border-outline-variant/60 z-40">
        <button
          type="button"
          onClick={() => navigate('catalog')}
          className="flex items-center gap-3 px-5 py-5 border-b border-outline-variant/40 text-left hover:bg-surface-container-low/50 transition-colors"
        >
          <img
            src="/peekbazar-logo.png"
            alt="Peekbazar Logo"
            className="w-10 h-10 object-contain rounded-lg bg-surface-container-low p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-lg font-extrabold text-primary tracking-tight leading-tight">
              Peekbazar
            </div>
            <div className="text-[11px] font-medium text-on-surface-variant truncate">
              शेतकरी ते खरेदीदार बाजारपेठ
            </div>
          </div>
        </button>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          <div className="px-3 pb-1.5 text-[11px] font-semibold text-outline tracking-wide">
            Marketplace & Portals
          </div>
          {DESKTOP_MODULES.map((item) => {
            const active =
              screen === item.id ||
              (item.id === 'scheme-checker' && (screen === 'scheme-apply' || screen === 'scheme-success'));
            const badgeCount =
              item.badge === 'saved'
                ? savedIds.length
                : item.badge === 'admin'
                ? adminPendingCount
                : item.badge === 'orders'
                ? orders.length
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-primary-container text-on-primary-container font-semibold'
                    : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className={`material-symbols-outlined text-[20px] shrink-0 ${active ? 'filled' : ''}`}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    className={`text-xs font-semibold tabular-nums shrink-0 ${
                      active ? 'text-on-primary-container' : 'text-primary'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-outline-variant/40">
          <button
            type="button"
            onClick={() => navigate('login')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors text-left ${
              screen === 'login'
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
            }`}
          >
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-primary/40 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold truncate">{user.name}</div>
              <div className="text-[11px] opacity-80 truncate capitalize">
                {isAuthenticated ? `${user.role} · Switch Account` : 'Guest · Login with OTP'}
              </div>
            </div>
            <span className="material-symbols-outlined text-lg shrink-0">swap_horiz</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {children}
      </div>

      {/* Notifications Popover */}
      {notificationsOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/25 backdrop-blur-[1px] flex items-start justify-end p-4 pt-16"
          onClick={() => setNotificationsOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-xl overflow-hidden animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant/60">
              <div>
                <h3 className="text-sm font-bold text-on-surface">Notifications / सूचना</h3>
                <p className="text-xs text-on-surface-variant">{unreadCount} unread updates</p>
              </div>
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="text-xs font-semibold text-primary hover:underline px-2 py-1"
              >
                Mark all read
              </button>
            </div>
            <div className="divide-y divide-outline-variant/40 max-h-80 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-on-surface-variant">
                  {isAuthenticated
                    ? 'No notifications yet / अद्याप कोणतीही सूचना नाही'
                    : 'Sign in with OTP to receive live notifications.'}
                </div>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.read) markNotificationRead(n.id);
                      if (n.entityId && n.targetScreen === 'chat') {
                        setActiveChatThreadId(n.entityId);
                      } else if (
                        n.entityId &&
                        (n.targetScreen === 'order-details' ||
                          n.targetScreen === 'live-tracking' ||
                          n.targetScreen === 'upi-payment')
                      ) {
                        setActiveOrderId(n.entityId);
                      } else if (n.entityId && n.targetScreen === 'scheme-success') {
                        setActiveSchemeRef(n.entityId);
                      }
                      if (n.targetScreen) navigate(n.targetScreen);
                      else setNotificationsOpen(false);
                    }}
                    className={`w-full text-left px-4 py-3 hover:bg-surface-container-low transition-colors ${
                      !n.read ? 'bg-surface-container-low/60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-on-surface">{n.title}</span>
                      <span className="text-[11px] text-outline shrink-0">{n.time}</span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">{n.message}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Persistent Bottom Navigation Bar */}
      <nav
        aria-label="Primary mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-surface-container-lowest/95 backdrop-blur-md border-t border-outline-variant/70 px-2 py-1.5 flex justify-around items-center shadow-[0_-4px_20px_rgba(18,28,42,0.06)]"
      >
        {PRIMARY_TABS.map((tab) => {
          const isActive = tab.matches.includes(screen);
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.id)}
              className={`min-h-[44px] min-w-[56px] flex flex-col items-center justify-center rounded-2xl px-3 py-1 transition-all duration-150 ${
                isActive
                  ? 'bg-primary-container text-on-primary-container'
                  : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
              }`}
            >
              <span className={`material-symbols-outlined text-[21px] ${isActive ? 'filled' : ''}`}>
                {tab.icon}
              </span>
              <span className={`text-[11px] mt-0.5 leading-none whitespace-nowrap ${isActive ? 'font-bold' : 'font-medium'}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
