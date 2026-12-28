/**
 * PriceIntelligenceCard — Displays AI-powered market price guidance.
 * Used in PublishProduceScreen and CatalogScreen.
 */
import React from 'react';
import type { PriceIntelligence } from '../services/gemini';
import { getTrendDisplay } from '../utils/formatting';

interface PriceIntelligenceCardProps {
  data: PriceIntelligence;
  cropName: string;
  unit: string;
  compact?: boolean;
}

export const PriceIntelligenceCard: React.FC<PriceIntelligenceCardProps> = ({
  data,
  cropName,
  unit,
  compact = false,
}) => {
  const trend = getTrendDisplay(data.marketTrend);

  if (compact) {
    return (
      <div className="flex items-center gap-2 p-2.5 bg-surface-container-low rounded-lg border border-outline-variant/60 text-xs">
        <span className={`material-symbols-outlined text-[16px] ${trend.colorClass}`}>
          {trend.icon}
        </span>
        <span className="text-on-surface-variant flex-1 min-w-0 truncate">{data.insight}</span>
        <span className={`font-bold shrink-0 tabular-nums ${trend.colorClass}`}>
          {data.marketTrend === 'rising' ? '+' : data.marketTrend === 'falling' ? '' : ''}
          {data.trendPercent > 0 ? '+' : ''}{data.trendPercent}%
        </span>
      </div>
    );
  }

  return (
    <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 space-y-3 animate-fade-in">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[18px]">insights</span>
          </div>
          <div>
            <h4 className="text-xs font-bold text-on-surface">AI Price Intelligence</h4>
            <p className="text-[11px] text-on-surface-variant">AI बाजार किंमत माहिती</p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className={`material-symbols-outlined text-[18px] ${trend.colorClass}`}>
            {trend.icon}
          </span>
          <span className={`text-xs font-bold ${trend.colorClass}`}>
            {trend.labelEn} / {trend.labelMr}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-surface-container-lowest rounded-lg p-2.5 text-center border border-outline-variant/40">
          <div className="text-[11px] text-on-surface-variant">Market Min / किमान</div>
          <div className="text-sm font-extrabold text-primary tabular-nums">
            ₹{data.suggestedMinPrice.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-on-surface-variant">per {unit}</div>
        </div>
        <div className="bg-surface-container-lowest rounded-lg p-2.5 text-center border border-outline-variant/40">
          <div className="text-[11px] text-on-surface-variant">Market Max / कमाल</div>
          <div className="text-sm font-extrabold text-primary tabular-nums">
            ₹{data.suggestedMaxPrice.toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-on-surface-variant">per {unit}</div>
        </div>
      </div>

      <div className="border-t border-outline-variant/60 pt-2.5 space-y-0.5">
        <p className="text-xs text-on-surface">{data.insight}</p>
        <p className="text-xs text-on-surface-variant">{data.insightMr}</p>
      </div>

      <div className="flex items-center justify-between text-[10px] text-on-surface-variant">
        <span className="flex items-center gap-1">
          <span className="material-symbols-outlined text-[13px]">psychology</span>
          Powered by Gemini AI
        </span>
        <span className={`font-semibold capitalize ${
          data.confidence === 'high' ? 'text-secondary' :
          data.confidence === 'medium' ? 'text-primary' : 'text-outline'
        }`}>
          {data.confidence} confidence
        </span>
      </div>
    </div>
  );
};
