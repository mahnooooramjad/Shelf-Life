import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, PDF_DIR, COVER_DIR, tx } from './db.js';
import { GENRES, CATEGORIES, LICENSES } from './meta.js';
import { requireUser } from './auth.js';
import { award } from './stats.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 60 * 1024 * 1024, files: 2 },
});
const fields = upload.fields([{ name: 'pdf', maxCount: 1 }, { name: 'cover', maxCount: 1 }]);

const isPdf = (buf) => buf && buf.length > 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-';
function imageExt(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
const rid = () => crypto.randomBytes(12).toString('hex');

function saveCover(file) {
  const ext = imageExt(file.buffer);
  if (!ext) throw httpError(400, 'Cover must be a JPG, PNG or WebP image.');
  if (file.size > 6 * 1024 * 1024) throw httpError(400, 'Cover image is too large (max 6 MB).');
  const name = `${rid()}.${ext}`;
  fs.writeFileSync(path.join(COVER_DIR, name), file.buffer);
  return `/media/covers/${name}`;
}

function removeCoverFile(url) {
  if (url?.startsWith('/media/covers/')) {
    fs.rm(path.join(COVER_DIR, path.basename(url)), { force: true }, () => {});
  }
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function cleanCoverUrl(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (/^https:\/\/covers\.openlibrary\.org\/[\w/.\-]+$/.test(s)) return s;
  if (/^\/media\/covers\/[a-f0-9]+\.(jpg|png|webp)$/.test(s)) return s;
  throw httpError(400, 'Cover URL must come from Open Library or an upload.');
}

/** Validate & normalise metadata from a form body. `partial` allows missing fields (PATCH). */
function readMeta(body, partial = false) {
  const out = {};
  const str = (k, max) => {
    if (body[k] === undefined) return;
    out[k] = String(body[k]).trim().slice(0, max);
  };
  str('title', 200); str('author', 160); str('description', 4000);
  str('language', 40); str('isbn', 20); str('ol_key', 60);
  if (body.genre !== undefined) {
    if (!GENRES.includes(body.genre)) throw httpError(400, 'Unknown genre.');
    out.genre = body.genre;
  }
  if (body.category !== undefined) {
    if (!CATEGORIES.includes(body.category)) throw httpError(400, 'Unknown category.');
    out.category = body.category;
  }
  if (body.year !== undefined) {
    const y = body.year === '' || body.year === null ? null : Number(body.year);
    if (y !== null && (!Number.isInteger(y) || y < -3000 || y > 2100)) throw httpError(400, 'Year looks wrong.');
    out.year = y;
  }
  if (body.pages !== undefined && body.pages !== '') {
    const p = Number(body.pages);
    if (Number.isInteger(p) && p > 0 && p < 100000) out.pages = p;
  }
  if (body.license !== undefined) {
    if (!(body.license in LICENSES)) throw httpError(400, 'Unknown licence.');
    out.license = body.license;
  }
  if (body.visibility !== undefined) {
    if (!['public', 'private'].includes(body.visibility)) throw httpError(400, 'Visibility must be public or private.');
    out.visibility = body.visibility;
  }
  if (body.rights_confirmed !== undefined) {
    out.rights_confirmed = ['1', 'true', 'on', true, 1].includes(body.rights_confirmed) ? 1 : 0;
  }
  if (body.cover_url !== undefined) out.cover_url = cleanCoverUrl(body.cover_url);
  if (!partial && !out.title) throw httpError(400, 'A title is required.');
  if (partial && out.title === '') throw httpError(400, 'A title is required.');
  return out;
}

/** Public sharing needs a distributable licence and an explicit rights confirmation. */
function assertShareable(b) {
  if (b.visibility !== 'public') return;
  if (!b.license || b.license === 'none') {
    throw httpError(400, 'To share publicly, choose a licence that allows distribution.');
  }
  if (!b.rights_confirmed) {
    throw httpError(400, 'Confirm you have the right to share this book publicly.');
  }
}

const SELECT_BOOK = `
  SELECT b.*, u.name AS owner_name,
    (SELECT li.id FROM library_items li WHERE li.kind = 'local' AND li.book_id = b.id AND li.user_id = @viewer) AS library_item_id
  FROM books b JOIN users u ON u.id = b.owner_id`;

export function serializeBook(b, viewerId) {
  return {
    id: b.id,
    title: b.title,
    author: b.author,
    description: b.description,
    genre: b.genre,
    category: b.category,
    year: b.year,
    language: b.language,
    isbn: b.isbn,
    olKey: b.ol_key,
    coverUrl: b.cover_url,
    fileSize: b.file_size,
    pages: b.pages,
    visibility: b.visibility,
    license: b.license,
    takeCount: b.take_count,
    owner: { id: b.owner_id, name: b.owner_name },
    isOwner: viewerId === b.owner_id,
    libraryItemId: b.library_item_id ?? null,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  };
}

/** Fetch a book the viewer is allowed to see, or throw 404 (never reveal private books). */
function visibleBook(id, viewerId) {
  const b = db.prepare(`${SELECT_BOOK} WHERE b.id = @id`).get({ id: Number(id) || 0, viewer: viewerId ?? 0 });
  if (!b || (b.visibility !== 'public' && b.owner_id !== viewerId)) throw httpError(404, 'Book not found.');
  return b;
}

export const booksRouter = Router();

// List: community (public) or mine (all my uploads), with search + filters.
booksRouter.get('/', (req, res) => {
  const viewer = req.user?.id ?? 0;
  const scope = req.query.scope === 'mine' ? 'mine' : 'community';
  if (scope === 'mine' && !req.user) return res.status(401).json({ error: 'Please sign in first.' });

  const where = [];
  const params = { viewer };
  if (scope === 'mine') where.push('b.owner_id = @viewer');
  else where.push(`b.visibility = 'public'`);
  const q = String(req.query.q || '').trim();
  if (q) {
    where.push(`(b.title LIKE @q ESCAPE '\\' OR b.author LIKE @q ESCAPE '\\' OR b.description LIKE @q ESCAPE '\\')`);
    params.q = `%${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
  }
  if (req.query.genre && GENRES.includes(req.query.genre)) { where.push('b.genre = @genre'); params.genre = req.query.genre; }
  if (req.query.category && CATEGORIES.includes(req.query.category)) { where.push('b.category = @category'); params.category = req.query.category; }

  const sorts = {
    recent: 'b.created_at DESC, b.id DESC',
    title: 'b.title COLLATE NOCASE ASC',
    author: 'b.author COLLATE NOCASE ASC',
    popular: 'b.take_count DESC, b.created_at DESC',
  };
  const order = sorts[req.query.sort] || sorts.recent;
  const limit = Math.min(Number(req.query.limit) || 60, 200);
  const rows = db.prepare(`${SELECT_BOOK} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${limit}`).all(params);
  res.json({ books: rows.map((b) => serializeBook(b, viewer)) });
});

booksRouter.get('/:id', (req, res) => {
  res.json({ book: serializeBook(visibleBook(req.params.id, req.user?.id), req.user?.id) });
});

// Give a book: upload PDF + metadata.
booksRouter.post('/', requireUser, fields, (req, res) => {
  const pdf = req.files?.pdf?.[0];
  if (!pdf) throw httpError(400, 'Attach a PDF file.');
  if (!isPdf(pdf.buffer)) throw httpError(400, 'That file is not a valid PDF.');
  const meta = readMeta(req.body);
  meta.visibility ||= 'private';
  meta.license ||= 'none';
  meta.rights_confirmed ||= 0;
  assertShareable(meta);

  const fileName = `${rid()}.pdf`;
  fs.writeFileSync(path.join(PDF_DIR, fileName), pdf.buffer);
  let coverUrl = meta.cover_url || '';
  const coverFile = req.files?.cover?.[0];
  try {
    if (coverFile) coverUrl = saveCover(coverFile);
  } catch (e) {
    fs.rmSync(path.join(PDF_DIR, fileName), { force: true });
    throw e;
  }

  const row = {
    owner_id: req.user.id, title: meta.title, author: meta.author || '', description: meta.description || '',
    genre: meta.genre || 'Other', category: meta.category || 'Classic', year: meta.year ?? null,
    language: meta.language || 'English', isbn: meta.isbn || '', ol_key: meta.ol_key || '',
    cover_url: coverUrl, file_name: fileName, file_size: pdf.size, pages: meta.pages ?? null,
    visibility: meta.visibility, license: meta.license, rights_confirmed: meta.rights_confirmed,
  };
  const { lastInsertRowid } = db.prepare(`INSERT INTO books
    (owner_id, title, author, description, genre, category, year, language, isbn, ol_key, cover_url,
     file_name, file_size, pages, visibility, license, rights_confirmed)
    VALUES (@owner_id, @title, @author, @description, @genre, @category, @year, @language, @isbn, @ol_key,
     @cover_url, @file_name, @file_size, @pages, @visibility, @license, @rights_confirmed)`).run(row);
  const id = Number(lastInsertRowid);
  const xp = row.visibility === 'public' ? award(req.user.id, 'give', id) : 0;
  res.status(201).json({ book: serializeBook(visibleBook(id, req.user.id), req.user.id), xp });
});

// Edit metadata / cover / visibility (owner only).
booksRouter.patch('/:id', requireUser, fields, (req, res) => {
  const existing = visibleBook(req.params.id, req.user.id);
  if (existing.owner_id !== req.user.id) throw httpError(403, 'Only the person who gave this book can edit it.');
  const meta = readMeta(req.body, true);
  const merged = { ...existing, ...meta };
  assertShareable(merged);

  const coverFile = req.files?.cover?.[0];
  if (coverFile) meta.cover_url = saveCover(coverFile);
  if (meta.cover_url !== undefined && meta.cover_url !== existing.cover_url) removeCoverFile(existing.cover_url);

  const pdf = req.files?.pdf?.[0];
  if (pdf) {
    if (!isPdf(pdf.buffer)) throw httpError(400, 'That file is not a valid PDF.');
    const fileName = `${rid()}.pdf`;
    fs.writeFileSync(path.join(PDF_DIR, fileName), pdf.buffer);
    fs.rmSync(path.join(PDF_DIR, existing.file_name), { force: true });
    meta.file_name = fileName;
    meta.file_size = pdf.size;
  }

  const keys = Object.keys(meta);
  if (keys.length) {
    db.prepare(`UPDATE books SET ${keys.map((k) => `${k} = @${k}`).join(', ')}, updated_at = datetime('now') WHERE id = @id`)
      .run({ ...meta, id: existing.id });
  }
  // If a book goes private, other readers lose access: drop it from their libraries.
  if (meta.visibility === 'private' && existing.visibility === 'public') {
    db.prepare(`DELETE FROM library_items WHERE kind = 'local' AND book_id = ? AND user_id != ?`).run(existing.id, req.user.id);
  }
  const xp = merged.visibility === 'public' ? award(req.user.id, 'give', existing.id) : 0;
  res.json({ book: serializeBook(visibleBook(existing.id, req.user.id), req.user.id), xp });
});

booksRouter.delete('/:id', requireUser, (req, res) => {
  const b = visibleBook(req.params.id, req.user.id);
  if (b.owner_id !== req.user.id) throw httpError(403, 'Only the person who gave this book can remove it.');
  db.prepare('DELETE FROM books WHERE id = ?').run(b.id); // library items cascade
  fs.rmSync(path.join(PDF_DIR, b.file_name), { force: true });
  removeCoverFile(b.cover_url);
  res.json({ ok: true });
});

// Stream the PDF (access-controlled). ?download=1 for an attachment.
booksRouter.get('/:id/file', requireUser, (req, res) => {
  const b = visibleBook(req.params.id, req.user.id);
  const file = path.join(PDF_DIR, b.file_name);
  if (!fs.existsSync(file)) throw httpError(404, 'The file for this book is missing.');
  const safe = b.title.replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'book';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'private, max-age=0');
  res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${safe}.pdf"`);
  res.sendFile(file);
});

// Take a book: put someone's shared book on your own shelf.
booksRouter.post('/:id/take', requireUser, (req, res) => {
  const b = visibleBook(req.params.id, req.user.id);
  const result = tx(() => {
    const existing = db.prepare(`SELECT id FROM library_items WHERE user_id = ? AND kind = 'local' AND book_id = ?`)
      .get(req.user.id, b.id);
    if (existing) return { itemId: existing.id, xp: 0 };
    const pos = db.prepare('SELECT COALESCE(MIN(position), 0) - 1 AS p FROM library_items WHERE user_id = ?').get(req.user.id).p;
    const { lastInsertRowid } = db.prepare(`INSERT INTO library_items
      (user_id, kind, book_id, title, author, cover_url, year, total_pages, position, status)
      VALUES (?, 'local', ?, ?, ?, ?, ?, ?, ?, 'want')`)
      .run(req.user.id, b.id, b.title, b.author, b.cover_url, b.year, b.pages, pos);
    let xp = 0;
    if (b.owner_id !== req.user.id) {
      db.prepare('UPDATE books SET take_count = take_count + 1 WHERE id = ?').run(b.id);
      xp = award(req.user.id, 'take', b.id);
    }
    return { itemId: Number(lastInsertRowid), xp };
  });
  res.status(201).json(result);
});

export { httpError };
