import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { aiRouter } from './routes/aiRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import { projectRouter } from './routes/projectRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  const corsOrigins = process.env.CORS_ORIGIN?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use(
    cors(
      corsOrigins && corsOrigins.length > 0
        ? { origin: corsOrigins, credentials: true }
        : undefined
    )
  );
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'draftspace-api' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/projects', projectRouter);
  app.use('/api/ai', aiRouter);

  const clientDistDir = path.resolve(__dirname, '..', '..', 'client', 'dist');
  const clientIndexPath = path.join(clientDistDir, 'index.html');
  if (process.env.NODE_ENV !== 'test' && fs.existsSync(clientIndexPath)) {
    app.use(express.static(clientDistDir));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.sendFile(clientIndexPath);
        return;
      }
      next();
    });
  }

  return app;
}

const port = Number(process.env.PORT ?? 3001);
if (process.env.NODE_ENV !== 'test') {
  const app = createApp();
  app.listen(port, () => {
    console.log(`DraftSpace API listening on http://localhost:${port}`);
  });
}
