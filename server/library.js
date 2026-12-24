import { Router } from 'express';
import { db, tx } from './db.js';
import { requireUser } from './auth.js';
import { award, today } from './stats.js';
import { httpError } from './books.js';

const STATUSES = ['want', 'reading', 'finished'];

export function serializeItem(r) {
  return {
    id: r.id,
    kind: r.kind,
    bookId: r.book_id,
    extKey: r.ext_key,
    title: r.title,
    author: r.author,
    coverUrl: r.cover_url,
    year: r.year,
    status: r.status,
    progress: r.progress,
    totalPages: r.total_pages,
    note: r.note,
    shelfId: r.shelf_id,
    position: r.position,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    // For local books we expose whether the PDF is readable in-app.
    readable: r.kind === 'local',
    genre: r.genre ?? null,
  };
}

const serializeShelf = (s) => ({ id: s.id, name: s.name, color: s.color, position: s.position, count: s.count ?? 0 });

function ownItem(id, userId) {
  const r = db.prepare('SELECT * FROM library_items WHERE id = ? AND user_id = ?').get(Number(id) || 0, userId);
  if (!r) throw httpError(404, 'That item is not in your library.');
  return r;
}
function ownShelf(id, userId) {
  const s = db.prepare('SELECT * FROM shelves WHERE id = ? AND user_id = ?').get(Number(id) || 0, userId);
  if (!s) throw httpError(404, 'Shelf not found.');
  return s;
}

function readItem(userId, id) {
  return serializeItem(db.prepare(`SELECT li.*, b.genre FROM library_items li
    LEFT JOIN books b ON b.id = li.book_id WHERE li.id = ? AND li.user_id = ?`).get(id, userId));
}

export const libraryRouter = Router();
libraryRouter.use(requireUser);

// Whole library: items + shelves (lists are small per user; client filters/searches instantly).
libraryRouter.get('/', (req, res) => {
  const items = db.prepare(`SELECT li.*, b.genre FROM library_items li
    LEFT JOIN books b ON b.id = li.book_id
    WHERE li.user_id = ? ORDER BY li.position ASC, li.id DESC`).all(req.user.id);
  const shelves = db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM library_items li WHERE li.shelf_id = s.id) AS count
    FROM shelves s WHERE s.user_id = ? ORDER BY s.position ASC, s.id ASC`).all(req.user.id);
  res.json({ items: items.map(serializeItem), shelves: shelves.map(serializeShelf) });
});

// Add an Open Library work (local books are added via POST /api/books/:id/take).
libraryRouter.post('/items', (req, res) => {
  const b = req.body || {};
  const extKey = String(b.extKey || '').trim();
  if (!/^\/works\/OL\d+W$/.test(extKey)) throw httpError(400, 'Expected an Open Library work key like /works/OL45804W.');
  const title = String(b.title || '').trim().slice(0, 200);
  if (!title) throw httpError(400, 'A title is required.');
  const cover = String(b.coverUrl || '');
  if (cover && !/^https:\/\/covers\.openlibrary\.org\//.test(cover)) throw httpError(400, 'Bad cover URL.');
  const status = STATUSES.includes(b.status) ? b.status : 'want';
  const shelfId = b.shelfId ? ownShelf(b.shelfId, req.user.id).id : null;

  const existing = db.prepare(`SELECT id FROM library_items WHERE user_id = ? AND kind = 'openlibrary' AND ext_key = ?`)
    .get(req.user.id, extKey);
  if (existing) return res.json({ item: readItem(req.user.id, existing.id), xp: 0 });

  const pos = db.prepare('SELECT COALESCE(MIN(position), 0) - 1 AS p FROM library_items WHERE user_id = ?').get(req.user.id).p;
  const { lastInsertRowid } = db.prepare(`INSERT INTO library_items
    (user_id, kind, ext_key, title, author, cover_url, year, total_pages, status, shelf_id, position)
    VALUES (?, 'openlibrary', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(req.user.id, extKey, title, String(b.author || '').slice(0, 160), cover,
      Number.isInteger(b.year) ? b.year : null, Number.isInteger(b.totalPages) ? b.totalPages : null,
      status, shelfId, pos);
  const id = Number(lastInsertRowid);
  const xp = award(req.user.id, 'save', extKey);
  res.status(201).json({ item: readItem(req.user.id, id), xp });
});

// Edit an item: status, progress, note, shelf, title/author (for corrections).
libraryRouter.patch('/items/:id', (req, res) => {
  const item = ownItem(req.params.id, req.user.id);
  const b = req.body || {};
  const set = {};
  if (b.status !== undefined) {
    if (!STATUSES.includes(b.status)) throw httpError(400, 'Status must be want, reading or finished.');
    set.status = b.status;
  }
  if (b.progress !== undefined) {
    const p = Number(b.progress);
    if (!Number.isInteger(p) || p < 0 || p > 100000) throw httpError(400, 'Progress must be a page number.');
    set.progress = p;
  }
  if (b.totalPages !== undefined && b.totalPages !== null) {
    const t = Number(b.totalPages);
    if (Number.isInteger(t) && t > 0 && t < 100000) set.total_pages = t;
  }
  if (b.note !== undefined) set.note = String(b.note).slice(0, 2000);
  if (b.title !== undefined) {
    const t = String(b.title).trim().slice(0, 200);
    if (!t) throw httpError(400, 'A title is required.');
    set.title = t;
  }
  if (b.author !== undefined) set.author = String(b.author).trim().slice(0, 160);
  if (b.shelfId !== undefined) set.shelf_id = b.shelfId === null ? null : ownShelf(b.shelfId, req.user.id).id;

  const keys = Object.keys(set);
  if (!keys.length) throw httpError(400, 'Nothing to change.');
  db.prepare(`UPDATE library_items SET ${keys.map((k) => `${k} = @${k}`).join(', ')}, updated_at = datetime('now')
    WHERE id = @id`).run({ ...set, id: item.id });

  let xp = 0;
  if (set.progress !== undefined || set.status === 'reading') xp += award(req.user.id, 'read_day', today());
  if (set.status === 'finished') xp += award(req.user.id, 'finish', item.id);
  res.json({ item: readItem(req.user.id, item.id), xp });
});

libraryRouter.delete('/items/:id', (req, res) => {
  const item = ownItem(req.params.id, req.user.id);
  db.prepare('DELETE FROM library_items WHERE id = ?').run(item.id);
  res.json({ ok: true });
});

// Reorder: client sends the ids of a (possibly filtered) view in their new order.
// We reuse the position slots those items already occupied, so other items keep their places.
libraryRouter.post('/reorder', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : [];
  if (!ids.length || new Set(ids).size !== ids.length) throw httpError(400, 'Send a list of item ids.');
  tx(() => {
    const rows = ids.map((id) => ownItem(id, req.user.id));
    const slots = rows.map((r) => r.position).sort((a, b) => a - b);
    // Positions may collide (e.g. all 0); spread them out deterministically.
    for (let i = 1; i < slots.length; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1;
    const upd = db.prepare('UPDATE library_items SET position = ? WHERE id = ?');
    ids.forEach((id, i) => upd.run(slots[i], id));
  });
  res.json({ ok: true });
});

// ---- Shelves ----
export const shelvesRouter = Router();
shelvesRouter.use(requireUser);

const COLOR = /^#[0-9a-fA-F]{6}$/;

shelvesRouter.post('/', (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  if (!name) throw httpError(400, 'Give the shelf a name.');
  const color = COLOR.test(req.body?.color) ? req.body.color : '#3D4BFF';
  const count = db.prepare('SELECT COUNT(*) AS n FROM shelves WHERE user_id = ?').get(req.user.id).n;
  if (count >= 40) throw httpError(400, 'That is a lot of shelves. Remove one first.');
  const pos = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM shelves WHERE user_id = ?').get(req.user.id).p;
  const { lastInsertRowid } = db.prepare('INSERT INTO shelves (user_id, name, color, position) VALUES (?, ?, ?, ?)')
    .run(req.user.id, name, color, pos);
  const id = Number(lastInsertRowid);
  const xp = award(req.user.id, 'shelf', id);
  res.status(201).json({ shelf: serializeShelf(ownShelf(id, req.user.id)), xp });
});

shelvesRouter.patch('/:id', (req, res) => {
  const s = ownShelf(req.params.id, req.user.id);
  const set = {};
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim().slice(0, 60);
    if (!name) throw httpError(400, 'Give the shelf a name.');
    set.name = name;
  }
  if (req.body?.color !== undefined) {
    if (!COLOR.test(req.body.color)) throw httpError(400, 'Colour must be a hex value.');
    set.color = req.body.color;
  }
  if (!Object.keys(set).length) throw httpError(400, 'Nothing to change.');
  db.prepare(`UPDATE shelves SET ${Object.keys(set).map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`)
    .run({ ...set, id: s.id });
  const updated = db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM library_items li WHERE li.shelf_id = s.id) AS count
    FROM shelves s WHERE s.id = ?`).get(s.id);
  res.json({ shelf: serializeShelf(updated) });
});

shelvesRouter.delete('/:id', (req, res) => {
  const s = ownShelf(req.params.id, req.user.id);
  db.prepare('DELETE FROM shelves WHERE id = ?').run(s.id); // items fall back to "unshelved"
  res.json({ ok: true });
});

shelvesRouter.post('/reorder', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : [];
  tx(() => {
    ids.forEach((id) => ownShelf(id, req.user.id));
    const upd = db.prepare('UPDATE shelves SET position = ? WHERE id = ?');
    ids.forEach((id, i) => upd.run(i, id));
  });
  res.json({ ok: true });
});
