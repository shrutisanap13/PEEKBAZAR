import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { asyncHandler } from '../middleware/security.ts';

const startedAt = Date.now();

export function createHealthRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((_req, res) => {
      const activeListings = (
        db.prepare("SELECT COUNT(*) as c FROM listings WHERE status = 'active'").get() as { c: number }
      ).c;
      const activeOrders = (
        db.prepare("SELECT COUNT(*) as c FROM orders WHERE status IN ('Pending', 'Confirmed', 'In Transit')").get() as {
          c: number;
        }
      ).c;
      const activeSchemes = (
        db.prepare('SELECT COUNT(*) as c FROM schemes WHERE active = 1').get() as { c: number }
      ).c;
      res.status(200).json({
        status: 'ok',
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
        database: 'connected',
        modules: {
          activeListings,
          activeOrders,
          activeSchemes,
        },
        activeListings,
        timestamp: new Date().toISOString(),
      });
    })
  );

  return router;
}
