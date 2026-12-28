import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { type AuthedRequest, requireAuth } from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/security.ts';
import { sanitizeText } from '../utils/validation.ts';

export function createNotificationsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const userId = authed.user!.id;

      const rows = db
        .prepare(
          `SELECT id, title, message, target_screen as targetScreen, entity_id as entityId,
                  read, created_at as createdAt
           FROM notifications
           WHERE user_id = ?
           ORDER BY created_at DESC
           LIMIT 50`
        )
        .all(userId) as Record<string, unknown>[];

      const notifications = rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        message: String(r.message),
        targetScreen: r.targetScreen ? String(r.targetScreen) : undefined,
        entityId: r.entityId ? String(r.entityId) : undefined,
        read: Boolean(r.read),
        time: new Date(String(r.createdAt)).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }),
      }));

      res.status(200).json({
        notifications,
        unreadCount: notifications.filter((n) => !n.read).length,
      });
    })
  );

  router.patch(
    '/read-all',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(authed.user!.id);
      res.status(200).json({ ok: true });
    })
  );

  router.patch(
    '/:id/read',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const id = sanitizeText(req.params.id, 100);
      db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(
        id,
        authed.user!.id
      );
      res.status(200).json({ ok: true });
    })
  );

  return router;
}
