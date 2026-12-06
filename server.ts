import express from 'express';
import path from 'node:path';
import { createApiApp } from './server/createApiApp.ts';

const PORT = 3000;

async function startServer() {
  const app = createApiApp();

  // ===========================================================================
  // VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD)
  // ===========================================================================
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mawjood server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
