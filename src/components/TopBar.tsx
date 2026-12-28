import React from 'react';
import { useApp } from '../context/AppContext';

interface TopBarProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  showBrandLogo?: boolean;
  rightSlot?: React.ReactNode;
}

export const TopBar: React.FC<TopBarProps> = ({
  title,
  subtitle,
  showBack = false,
  onBack,
  showBrandLogo = false,
  rightSlot,
}) => {
  const { goBack, unreadCount, notificationsOpen, setNotificationsOpen, navigate } = useApp();

  return (
    <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-md border-b border-outline-variant/50">
      <div className="max-w-6xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {showBack && (
            <button
              type="button"
              onClick={onBack || goBack}
              aria-label="Go back"
              className="w-10 h-10 -ml-1 flex items-center justify-center rounded-full hover:bg-surface-container text-on-surface transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[22px]">arrow_back</span>
            </button>
          )}
          {showBrandLogo && (
            <button
              type="button"
              onClick={() => navigate('catalog')}
              className="flex items-center shrink-0 lg:hidden"
              aria-label="Peekbazar Home"
            >
              <img
                src="/peekbazar-logo.png"
                alt="Peekbazar"
                className="w-8 h-8 object-contain rounded-md"
              />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg lg:text-xl font-extrabold text-primary tracking-tight truncate leading-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs font-medium text-on-surface-variant truncate leading-tight mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {rightSlot}
          <button
            type="button"
            onClick={() => setNotificationsOpen(!notificationsOpen)}
            aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
            aria-expanded={notificationsOpen}
            className="relative w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container text-on-surface transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span
              className={`material-symbols-outlined text-[22px] ${unreadCount > 0 ? 'filled text-primary' : ''}`}
            >
              notifications
            </span>
            {unreadCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-error text-on-error text-[10px] font-bold flex items-center justify-center leading-none"
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
