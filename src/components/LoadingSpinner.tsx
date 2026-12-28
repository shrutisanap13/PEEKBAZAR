/**
 * LoadingSpinner — Reusable loading state indicator.
 */
import React from 'react';

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  labelMr?: string;
  className?: string;
}

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  size = 'md',
  label,
  labelMr,
  className = '',
}) => {
  const sizeClass = size === 'sm' ? 'text-[18px]' : size === 'lg' ? 'text-[32px]' : 'text-[24px]';

  return (
    <div className={`flex flex-col items-center justify-center gap-2 ${className}`} role="status">
      <span
        className={`material-symbols-outlined animate-spin text-primary ${sizeClass}`}
        aria-hidden="true"
      >
        progress_activity
      </span>
      {label && (
        <div className="text-center">
          <p className="text-sm font-medium text-on-surface-variant">{label}</p>
          {labelMr && <p className="text-xs text-on-surface-variant">{labelMr}</p>}
        </div>
      )}
      <span className="sr-only">{label || 'Loading...'}</span>
    </div>
  );
};

/** Inline skeleton placeholder for cards. */
export const CardSkeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`animate-pulse bg-surface-container-lowest border border-outline-variant rounded-xl p-4 ${className}`}>
    <div className="flex gap-3">
      <div className="w-20 h-20 rounded-lg bg-surface-container shrink-0" />
      <div className="flex-1 space-y-2.5 pt-1">
        <div className="h-4 bg-surface-container rounded w-3/4" />
        <div className="h-3 bg-surface-container rounded w-1/2" />
        <div className="h-3 bg-surface-container rounded w-1/3" />
      </div>
    </div>
    <div className="mt-3 flex gap-2">
      <div className="h-10 bg-surface-container rounded-lg flex-1" />
      <div className="h-10 bg-surface-container rounded-lg w-16" />
    </div>
  </div>
);
