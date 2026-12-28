import React from 'react';
import { useApp } from '../context/AppContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[80] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-md pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const bgClass =
          toast.type === 'error'
            ? 'bg-error text-on-error'
            : toast.type === 'info'
            ? 'bg-inverse-surface text-inverse-on-surface'
            : 'bg-primary text-on-primary';
        const iconName =
          toast.type === 'error'
            ? 'error'
            : toast.type === 'info'
            ? 'info'
            : 'check_circle';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto animate-fade-in flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg text-sm font-medium ${bgClass}`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="material-symbols-outlined filled text-lg shrink-0">{iconName}</span>
              <span className="truncate">{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 rounded-full hover:bg-white/15 shrink-0"
            >
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          </div>
        );
      })}
    </div>
  );
};
