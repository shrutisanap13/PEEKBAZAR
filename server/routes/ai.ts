import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { asyncHandler, HttpError } from '../middleware/security.ts';
import { getServerPriceIntelligence, getServerSearchSuggestions } from '../services/ai.ts';
import { sanitizeText } from '../utils/validation.ts';

export function createAiRouter(db: DatabaseSync): Router {
  const router = Router();

  router.post(
    '/price-intelligence',
    asyncHandler(async (req, res) => {
      const cropName = sanitizeText(req.body?.cropName, 80);
      const district = sanitizeText(req.body?.district, 80);
      const unit = sanitizeText(req.body?.unit, 20) || 'Quintal';
      const currentPrice =
        req.body?.currentPrice !== undefined && Number.isFinite(Number(req.body.currentPrice))
          ? Number(req.body.currentPrice)
          : undefined;

      if (!cropName) {
        throw new HttpError(400, 'CROP_REQUIRED', 'cropName is required');
      }

      const data = await getServerPriceIntelligence(db, cropName, district, unit, currentPrice);
      res.status(200).json(data);
    })
  );

  router.post(
    '/search-suggestions',
    asyncHandler(async (req, res) => {
      const query = sanitizeText(req.body?.query, 80);
      const district = sanitizeText(req.body?.district, 80);
      const data = await getServerSearchSuggestions(db, query, district);
      res.status(200).json(data);
    })
  );

  return router;
}
