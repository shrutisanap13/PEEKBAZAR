/**
 * AI Market Intelligence client for Peekbazar Module 1.
 * Calls server-side /api/ai/* endpoints so GEMINI_API_KEY is never exposed in the browser.
 */

import { api } from './api';

export interface PriceIntelligence {
  suggestedMinPrice: number;
  suggestedMaxPrice: number;
  marketTrend: 'rising' | 'stable' | 'falling';
  trendPercent: number;
  insight: string;
  insightMr: string;
  confidence: 'high' | 'medium' | 'low';
  source?: 'gemini' | 'marketplace_db';
}

export interface SearchSuggestion {
  suggestions: string[];
  relatedCrops: string[];
  priceAlert?: string;
  source?: 'gemini' | 'marketplace_db';
}

export async function getPriceIntelligence(
  cropName: string,
  district: string,
  unit: string,
  currentPrice?: number
): Promise<PriceIntelligence | null> {
  if (!cropName.trim()) return null;
  try {
    return await api.getPriceIntelligence({ cropName, district, unit, currentPrice });
  } catch {
    return null;
  }
}

export async function getSearchSuggestions(
  query: string,
  district: string
): Promise<SearchSuggestion | null> {
  if (!query.trim() || query.trim().length < 2) return null;
  try {
    return await api.getSearchSuggestions(query, district);
  } catch {
    return null;
  }
}
