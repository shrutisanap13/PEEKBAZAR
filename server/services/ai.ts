import { GoogleGenAI } from '@google/genai';
import type { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';

export interface PriceIntelligence {
  suggestedMinPrice: number;
  suggestedMaxPrice: number;
  marketTrend: 'rising' | 'stable' | 'falling';
  trendPercent: number;
  insight: string;
  insightMr: string;
  confidence: 'high' | 'medium' | 'low';
  source: 'gemini' | 'marketplace_db';
}

export interface SearchSuggestion {
  suggestions: string[];
  relatedCrops: string[];
  priceAlert?: string;
  source: 'gemini' | 'marketplace_db';
}

let _client: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const key = config.geminiApiKey;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.length < 10) return null;
  if (!_client) {
    _client = new GoogleGenAI({ apiKey: key });
  }
  return _client;
}

/**
 * Compute grounded price intelligence directly from active SQLite marketplace listings.
 */
function computeDbPriceIntelligence(
  db: DatabaseSync,
  cropName: string,
  district: string,
  unit: string,
  currentPrice?: number
): PriceIntelligence {
  const likeTerm = `%${cropName.toLowerCase()}%`;
  const districtRows = db
    .prepare(
      `SELECT price, price_unit FROM listings
       WHERE status = 'active' AND LOWER(name_en) LIKE ? AND LOWER(district) = LOWER(?)`
    )
    .all(likeTerm, district) as { price: number; price_unit: string }[];

  const rows =
    districtRows.length >= 2
      ? districtRows
      : (db
          .prepare(
            `SELECT price, price_unit FROM listings
             WHERE status = 'active' AND LOWER(name_en) LIKE ?`
          )
          .all(likeTerm) as { price: number; price_unit: string }[]);

  if (rows.length > 0) {
    const prices = rows.map((r) => r.price).sort((a, b) => a - b);
    const min = Math.round(prices[0] * 0.92);
    const max = Math.round(prices[prices.length - 1] * 1.08);
    const avg = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
    const diffPct =
      currentPrice && avg > 0 ? Math.round(((currentPrice - avg) / avg) * 100) : 0;
    const isFair = !currentPrice || (currentPrice >= min && currentPrice <= max);
    const marketTrend: 'rising' | 'stable' | 'falling' =
      diffPct > 10 ? 'rising' : diffPct < -10 ? 'falling' : 'stable';

    return {
      suggestedMinPrice: min,
      suggestedMaxPrice: max,
      marketTrend,
      trendPercent: diffPct,
      insight: isFair
        ? `Based on ${rows.length} active ${cropName} lot(s): ₹${min.toLocaleString('en-IN')}–₹${max.toLocaleString('en-IN')} / ${rows[0].price_unit}`
        : `Active ${cropName} average is ₹${avg.toLocaleString('en-IN')} / ${rows[0].price_unit} (${rows.length} lots)`,
      insightMr: isFair
        ? `${rows.length} सक्रिय लॉटनुसार दर: ₹${min.toLocaleString('en-IN')}–₹${max.toLocaleString('en-IN')} / ${rows[0].price_unit}`
        : `सध्याचा सरासरी दर ₹${avg.toLocaleString('en-IN')} / ${rows[0].price_unit} (${rows.length} लॉट)`,
      confidence: rows.length >= 3 ? 'high' : 'medium',
      source: 'marketplace_db',
    };
  }

  // Fallback across the active market when no direct crop matches exist yet
  const market = db
    .prepare(
      `SELECT MIN(price) as min_p, MAX(price) as max_p, AVG(price) as avg_p, COUNT(*) as cnt
       FROM listings WHERE status = 'active' AND LOWER(price_unit) = LOWER(?)`
    )
    .get(unit) as { min_p: number | null; max_p: number | null; avg_p: number | null; cnt: number };

  const min = Math.round(market.min_p ?? 1000);
  const max = Math.round(market.max_p ?? 4500);
  return {
    suggestedMinPrice: min,
    suggestedMaxPrice: max,
    marketTrend: 'stable',
    trendPercent: 0,
    insight: `No active ${cropName} lots in ${district || 'Maharashtra'} yet. Active ${unit} range: ₹${min.toLocaleString('en-IN')}–₹${max.toLocaleString('en-IN')}`,
    insightMr: `${district || 'महाराष्ट्रात'} अद्याप ${cropName} साठा नाही. इतर सक्रिय दर: ₹${min.toLocaleString('en-IN')}–₹${max.toLocaleString('en-IN')}`,
    confidence: 'low',
    source: 'marketplace_db',
  };
}

export async function getServerPriceIntelligence(
  db: DatabaseSync,
  cropName: string,
  district: string,
  unit: string,
  currentPrice?: number
): Promise<PriceIntelligence> {
  const client = getGeminiClient();
  if (!client) {
    return computeDbPriceIntelligence(db, cropName, district, unit, currentPrice);
  }

  try {
    const prompt = `You are an agricultural market analyst for Maharashtra, India. Provide current market price intelligence for:
Crop: ${cropName}
District: ${district}, Maharashtra
Unit: ${unit}
${currentPrice ? `Farmer's asking price: INR ${currentPrice} per ${unit}` : ''}

Respond ONLY with valid JSON in this exact format (no markdown, no code blocks):
{"suggestedMinPrice": number, "suggestedMaxPrice": number, "marketTrend": "rising"|"stable"|"falling", "trendPercent": number, "insight": "English insight (max 20 words)", "insightMr": "Marathi insight (max 20 words)", "confidence": "high"|"medium"|"low"}`;

    const response = await client.models.generateContent({
      model: 'gemini-2.0-flash',
      contents: prompt,
    });

    const cleaned = (response.text || '')
      .replace(/```json\n?/g, '')
      .replace(/```\n?/g, '')
      .trim();
    const parsed = JSON.parse(cleaned) as Omit<PriceIntelligence, 'source'>;

    if (
      typeof parsed.suggestedMinPrice === 'number' &&
      typeof parsed.suggestedMaxPrice === 'number' &&
      parsed.suggestedMinPrice > 0 &&
      parsed.suggestedMaxPrice >= parsed.suggestedMinPrice &&
      ['rising', 'stable', 'falling'].includes(parsed.marketTrend)
    ) {
      return { ...parsed, source: 'gemini' };
    }
  } catch {
    // Fall back to real DB-backed market statistics
  }

  return computeDbPriceIntelligence(db, cropName, district, unit, currentPrice);
}

export async function getServerSearchSuggestions(
  db: DatabaseSync,
  query: string,
  district: string
): Promise<SearchSuggestion> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) {
    return { suggestions: [], relatedCrops: [], source: 'marketplace_db' };
  }

  // Real DB-driven suggestions matching crops, aliases, districts, and active listings
  const like = `%${q}%`;
  const cropMatches = db
    .prepare(
      `SELECT DISTINCT name_en, name_mr, category FROM crops
       WHERE LOWER(name_en) LIKE ? OR LOWER(slug) LIKE ? OR LOWER(aliases) LIKE ? OR name_mr LIKE ?
       LIMIT 6`
    )
    .all(like, like, like, like) as { name_en: string; name_mr: string; category: string }[];

  const listingMatches = db
    .prepare(
      `SELECT DISTINCT name_en, district, price, price_unit FROM listings
       WHERE status = 'active'
         AND (LOWER(name_en) LIKE ? OR name_mr LIKE ? OR LOWER(district) LIKE ? OR LOWER(village) LIKE ?)
       ${district ? 'AND LOWER(district) = LOWER(?)' : ''}
       ORDER BY published_at DESC
       LIMIT 5`
    )
    .all(...(district ? [like, like, like, like, district] : [like, like, like, like])) as {
    name_en: string;
    district: string;
    price: number;
    price_unit: string;
  }[];

  const suggestions = Array.from(
    new Set([
      ...listingMatches.map((l) => l.name_en),
      ...cropMatches.map((c) => c.name_en),
    ])
  ).slice(0, 5);

  const categories = Array.from(new Set(cropMatches.map((c) => c.category)));
  const relatedCrops =
    categories.length > 0
      ? (
          db
            .prepare(
              `SELECT DISTINCT name_en FROM crops WHERE category = ? LIMIT 4`
            )
            .all(categories[0]) as { name_en: string }[]
        )
          .map((r) => r.name_en)
          .filter((name) => !suggestions.includes(name))
      : [];

  let priceAlert: string | undefined;
  if (listingMatches.length > 0) {
    const prices = listingMatches.map((l) => l.price);
    const min = Math.min(...prices);
    priceAlert = `${listingMatches.length} active lot(s) starting from ₹${min.toLocaleString('en-IN')} / ${listingMatches[0].price_unit}`;
  }

  return {
    suggestions,
    relatedCrops,
    ...(priceAlert ? { priceAlert } : {}),
    source: 'marketplace_db',
  };
}
