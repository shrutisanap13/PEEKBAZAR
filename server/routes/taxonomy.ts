import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { asyncHandler } from '../middleware/security.ts';

export function createTaxonomyRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((_req, res) => {
      const crops = db
        .prepare(
          `SELECT id, slug, name_en as nameEn, name_mr as nameMr, category,
                  default_unit as defaultUnit, default_price_unit as defaultPriceUnit,
                  default_image as defaultImage, aliases
           FROM crops ORDER BY name_en ASC`
        )
        .all();

      const locations = db
        .prepare(
          `SELECT id, district, village, state FROM locations ORDER BY district ASC, village ASC`
        )
        .all() as { id: string; district: string; village: string; state: string }[];

      const districts = Array.from(new Set(locations.map((l) => l.district))).sort();
      const villages = Array.from(new Set(locations.map((l) => l.village))).sort();

      const villagesByDistrict: Record<string, string[]> = {};
      for (const loc of locations) {
        if (!villagesByDistrict[loc.district]) villagesByDistrict[loc.district] = [];
        villagesByDistrict[loc.district].push(loc.village);
      }

      res.status(200).json({
        crops,
        districts,
        villages,
        villagesByDistrict,
      });
    })
  );

  return router;
}
