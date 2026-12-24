import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COVER_DIR } from './db.js';
import { authRouter, loadUser } from './auth.js';
import { booksRouter } from './books.js';
import { libraryRouter, shelvesRouter } from './library.js';
import { statsRouter } from './stats.js';
import { GENRES, CATEGORIES, LICENSES } from './meta.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', 'dist');

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(loadUser);

  // Basic CSRF protection: state-changing API calls must come from our own origin.
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin && new URL(origin).host !== req.get('host')) {
      return res.status(403).json({ error: 'Cross-site request blocked.' });
    }
    next();
  });

  app.get('/api/meta', (_req, res) => res.json({ genres: GENRES, categories: CATEGORIES, licenses: LICENSES }));
  app.use('/api/auth', authRouter);
  app.use('/api/books', booksRouter);
  app.use('/api/library', libraryRouter);
  app.use('/api/shelves', shelvesRouter);
  app.use('/api/stats', statsRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  // Covers have unguessable names and are fine to serve statically. PDFs are NOT static:
  // they only go out through /api/books/:id/file, which checks access.
  app.use('/media/covers', express.static(COVER_DIR, { maxAge: '30d', immutable: true }));

  if (fs.existsSync(DIST)) {
    app.use(express.static(DIST, { index: false, maxAge: '1h' }));
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 60 MB).' : err.message;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side.' : message });
  });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3001;
  if (process.env.SEED !== '0') {
    const { seed } = await import('./seed.js');
    await seed({ quiet: true }).catch((e) => console.warn('Seed skipped:', e.message));
  }
  createApp().listen(port, () => console.log(`Shelf Life API listening on http://localhost:${port}`));
}
