/**
 * MarketTickerBanner — Live active produce prices from the backend catalog.
 * Displays real listing prices without fabricated trend arrows.
 */
import React, { useMemo } from 'react';
import { ProduceListing } from '../types';

interface MarketTickerBannerProps {
  listings: ProduceListing[];
}

export const MarketTickerBanner: React.FC<MarketTickerBannerProps> = ({ listings }) => {
  const tickerItems = useMemo(
    () =>
      listings
        .filter((l) => l.status === 'active')
        .slice(0, 12)
        .map((l) => ({
          id: l.id,
          name: l.nameEn,
          price: l.price,
          unit: l.priceUnit,
          district: l.district,
          grade: l.grade,
        })),
    [listings]
  );

  if (tickerItems.length === 0) return null;

  return (
    <div
      className="bg-primary text-on-primary overflow-hidden"
      aria-label="Active mandi produce prices"
      role="region"
    >
      <div className="flex items-center gap-2 px-4 py-2">
        <div className="shrink-0 flex items-center gap-1 text-xs font-bold border-r border-on-primary/30 pr-3 mr-1">
          <span className="material-symbols-outlined text-[14px]">storefront</span>
          <span>RATES</span>
        </div>
        <div className="overflow-hidden flex-1">
          <div
            className="flex gap-8 whitespace-nowrap"
            style={{
              animation: 'ticker 42s linear infinite',
            }}
          >
            {[...tickerItems, ...tickerItems].map((item, idx) => (
              <span
                key={`${item.id}-${idx}`}
                className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0"
              >
                <span className="font-bold">{item.name}</span>
                <span className="opacity-80">({item.district})</span>
                <span className="font-extrabold tabular-nums">
                  ₹{item.price.toLocaleString('en-IN')}/{item.unit}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <style>{`
        @keyframes ticker {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        @media (prefers-reduced-motion: reduce) {
          div[style*="ticker"] { animation: none; }
        }
      `}</style>
    </div>
  );
};
