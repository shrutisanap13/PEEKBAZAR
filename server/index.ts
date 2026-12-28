import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { config } from './config.ts';
import { closeDb, getDb } from './db.ts';
import { createAuthMiddleware } from './middleware/auth.ts';
import {
  correlationMiddleware,
  errorHandler,
  requestLogger,
  securityHeaders,
} from './middleware/security.ts';
import { createAdminRouter } from './routes/admin.ts';
import { createAiRouter } from './routes/ai.ts';
import { createAnalyticsRouter } from './routes/analytics.ts';
import { createAuthRouter } from './routes/auth.ts';
import { createChatsRouter } from './routes/chats.ts';
import { createHealthRouter } from './routes/health.ts';
import { createListingsRouter } from './routes/listings.ts';
import { createNotificationsRouter } from './routes/notifications.ts';
import { createOrdersRouter } from './routes/orders.ts';
import { createSchemesRouter } from './routes/schemes.ts';
import { createTaxonomyRouter } from './routes/taxonomy.ts';
import { createUploadsRouter } from './routes/uploads.ts';
import { seedDatabase } from './seed.ts';
import { runDatabaseMaintenance } from './services/maintenance.ts';

export function createApp(db: DatabaseSync): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(correlationMiddleware);
  app.use(securityHeaders);
  app.use(express.json({ limit: '8mb' })); // Accommodates 5MB base64 image upload JSON
  app.use(createAuthMiddleware(db));
  app.use(requestLogger);

  // Strict CORS allowlist when cross-origin
  app.use((req, res, next) => {
    const origin = req.header('origin');
    if (origin && config.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Correlation-Id, X-Session-Id'
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Mount Module 1 & Module 2 API routers
  app.use('/api/health', createHealthRouter(db));
  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/taxonomy', createTaxonomyRouter(db));
  app.use('/api/listings', createListingsRouter(db));
  app.use('/api/uploads', createUploadsRouter(db));
  app.use('/api/ai', createAiRouter(db));
  app.use('/api/analytics', createAnalyticsRouter(db));
  app.use('/api/chats', createChatsRouter(db));
  app.use('/api/orders', createOrdersRouter(db));
  app.use('/api/admin', createAdminRouter(db));
  app.use('/api/notifications', createNotificationsRouter(db));
  app.use('/api/schemes', createSchemesRouter(db));

  // Unknown API routes -> JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found',
      },
    });
  });

  // Serve built frontend in production when dist/ exists
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}

// Start server only when executed directly (works across relative/absolute paths on Windows & Linux)
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve(process.cwd(), 'server', 'index.ts').toLowerCase();

if (isDirectRun) {
  const db = getDb();
  seedDatabase(db);
  runDatabaseMaintenance(db);
  const maintenanceTimer = setInterval(() => {
    try {
      runDatabaseMaintenance(db);
    } catch {
      // keep server running if periodic cleanup encounters a transient lock
    }
  }, 60 * 60 * 1000);
  maintenanceTimer.unref?.();

  const app = createApp(db);

  const server = app.listen(config.port, () => {
    console.log(
      `Peekbazar API server listening on http://127.0.0.1:${config.port} (env=${config.env}, devOtp=${config.exposeDevOtp})`
    );
  });

  const shutdown = () => {
    clearInterval(maintenanceTimer);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
