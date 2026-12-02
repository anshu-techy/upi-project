import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { HybridCryptoService } from './server/crypto.ts';
import { MeshPayDatabase } from './server/db.ts';
import { BridgeIngestionService } from './server/services/ingestionService.ts';
import { MeshSimulatorService } from './server/services/meshService.ts';
import { createApiRouter } from './server/routes/api.ts';

dotenv.config();

export function createApp(options?: { dbPath?: string }) {
  const db = new MeshPayDatabase(options?.dbPath);
  const crypto = new HybridCryptoService();
  const ingestion = new BridgeIngestionService(db, crypto);
  const mesh = new MeshSimulatorService(db, crypto, ingestion);

  const app = express();
  app.set('trust proxy', 1);

  // Security headers (iframe-compatible: never set X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(express.json({ limit: '256kb' }));

  app.use('/api', createApiRouter({ db, crypto, ingestion, mesh }));

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(500).json({ error: message });
  });

  return { app, db, crypto, ingestion, mesh };
}

async function startServer() {
  const { app } = createApp();
  const port = Number(process.env.PORT || 3000);
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const distDir = path.resolve(__dirname, 'dist');

  if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MeshPay server listening on http://0.0.0.0:${port}`);
  });
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  startServer().catch((err) => {
    console.error('Failed to start MeshPay server:', err);
    process.exit(1);
  });
}
