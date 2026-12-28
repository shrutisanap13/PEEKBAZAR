import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';
import type { AuthedRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { asyncHandler, HttpError } from '../middleware/security.ts';
import { detectImageMagicType, sanitizeText } from '../utils/validation.ts';

export function createUploadsRouter(db: DatabaseSync): Router {
  const router = Router();

  if (!fs.existsSync(config.uploadDir)) {
    fs.mkdirSync(config.uploadDir, { recursive: true });
  }

  const uploadLimiter = createRateLimiter({
    namespace: 'upload_image',
    maxRequests: 20,
    windowMs: 60 * 1000,
    keyFn: (req) => (req as AuthedRequest).user?.id || 'guest',
  });

  // Accepts JSON { dataUrl: "data:image/jpeg;base64,...", fileName?: string }
  router.post(
    '/image',
    uploadLimiter,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const rawDataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      const originalName = sanitizeText(req.body?.fileName || 'produce-photo', 120);

      const match = rawDataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        throw new HttpError(
          400,
          'INVALID_IMAGE_FORMAT',
          'Only JPG, PNG, and WebP images are supported.'
        );
      }

      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0) {
        throw new HttpError(400, 'EMPTY_IMAGE', 'Uploaded image file is empty.');
      }
      if (buffer.length > config.maxUploadBytes) {
        throw new HttpError(
          413,
          'IMAGE_TOO_LARGE',
          'Image must be smaller than 5 MB.'
        );
      }

      const detected = detectImageMagicType(buffer);
      if (!detected) {
        throw new HttpError(
          400,
          'INVALID_IMAGE_SIGNATURE',
          'File contents do not match a valid JPG, PNG, or WebP image.'
        );
      }

      const id = `img-${crypto.randomUUID()}`;
      const filename = `${id}${detected.ext}`;
      const targetPath = path.join(config.uploadDir, filename);

      fs.writeFileSync(targetPath, buffer);

      db.prepare(
        `INSERT INTO listing_images (id, uploader_id, filename, original_name, mime_type, size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        authed.user?.id || null,
        filename,
        originalName,
        detected.mime,
        buffer.length,
        new Date().toISOString()
      );

      res.status(201).json({
        id,
        filename,
        url: `/api/uploads/${filename}`,
        mimeType: detected.mime,
        sizeBytes: buffer.length,
      });
    })
  );

  router.get(
    '/:filename',
    asyncHandler((req, res) => {
      const filename = String(req.params.filename || '');
      if (!/^img-[a-f0-9-]+\.(jpg|png|webp)$/.test(filename)) {
        throw new HttpError(404, 'IMAGE_NOT_FOUND', 'Image not found.');
      }
      const resolved = path.resolve(config.uploadDir, filename);
      const baseDir = path.resolve(config.uploadDir);
      if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
        throw new HttpError(404, 'IMAGE_NOT_FOUND', 'Image not found.');
      }

      const ext = path.extname(filename).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(resolved);
    })
  );

  return router;
}
