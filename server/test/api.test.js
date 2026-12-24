// End-to-end API tests: auth, uploads, access control, list CRUD, reorder, gamification.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelflife-test-'));
process.env.DATA_DIR = dataDir;
const { createApp } = await import('../index.js');
const { db } = await import('../db.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function makePdf(text = 'Hello') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  doc.addPage().drawText(text, { x: 50, y: 700, size: 24, font });
  return Buffer.from(await doc.save());
}

/** Minimal cookie-keeping client. */
function client() {
  let cookie = '';
  async function call(method, url, body, isForm = false) {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (body && !isForm) headers['content-type'] = 'application/json';
    const res = await fetch(base + url, { method, headers, body: isForm ? body : body && JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, data, headers: res.headers };
  }
  return {
    get: (u) => call('GET', u),
    post: (u, b) => call('POST', u, b),
    patch: (u, b) => call('PATCH', u, b),
    del: (u) => call('DELETE', u),
    form: (method, u, fd) => call(method, u, fd, true),
  };
}

function bookForm(fields, pdf) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
  if (pdf) fd.append('pdf', new Blob([pdf], { type: 'application/pdf' }), 'book.pdf');
  return fd;
}

const ada = client();
const ben = client();
const anon = client();
let publicBookId, privateBookId;

test('register, me, login, logout', async () => {
  let r = await ada.post('/api/auth/register', { name: 'Ada', email: 'ada@example.com', password: 'short' });
  assert.equal(r.status, 400);
  r = await ada.post('/api/auth/register', { name: 'Ada', email: 'ada@example.com', password: 'correct horse' });
  assert.equal(r.status, 201);
  r = await ada.post('/api/auth/register', { name: 'Ada2', email: 'ADA@example.com', password: 'correct horse' });
  assert.equal(r.status, 409, 'email is case-insensitive unique');
  r = await ada.get('/api/auth/me');
  assert.equal(r.data.user.name, 'Ada');

  r = await ben.post('/api/auth/register', { name: 'Ben', email: 'ben@example.com', password: 'battery staple' });
  assert.equal(r.status, 201);
  await ben.post('/api/auth/logout');
  r = await ben.get('/api/auth/me');
  assert.equal(r.data.user, null);
  r = await ben.post('/api/auth/login', { email: 'ben@example.com', password: 'wrong password' });
  assert.equal(r.status, 401);
  r = await ben.post('/api/auth/login', { email: 'ben@example.com', password: 'battery staple' });
  assert.equal(r.status, 200);
});

test('uploads are validated and public sharing requires rights', async () => {
  const pdf = await makePdf('Sonnets');
  let r = await anon.form('POST', '/api/books', bookForm({ title: 'X' }, pdf));
  assert.equal(r.status, 401, 'must be signed in');

  r = await ada.form('POST', '/api/books', bookForm({ title: 'Fake' }, Buffer.from('not a pdf at all')));
  assert.equal(r.status, 400);

  r = await ada.form('POST', '/api/books', bookForm({ title: 'Sonnets', visibility: 'public', license: 'none' }, pdf));
  assert.equal(r.status, 400, 'public needs a distributable licence');

  r = await ada.form('POST', '/api/books', bookForm({ title: 'Sonnets', visibility: 'public', license: 'public-domain' }, pdf));
  assert.equal(r.status, 400, 'public needs rights confirmation');

  r = await ada.form('POST', '/api/books', bookForm({
    title: 'Sonnets', author: 'William Shakespeare', genre: 'Poetry', category: 'Classic', year: 1609,
    visibility: 'public', license: 'public-domain', rights_confirmed: 'true',
    cover_url: 'https://covers.openlibrary.org/b/id/8231856-L.jpg',
  }, pdf));
  assert.equal(r.status, 201);
  assert.equal(r.data.xp, 50);
  publicBookId = r.data.book.id;

  r = await ada.form('POST', '/api/books', bookForm({ title: 'My diary draft', genre: 'Essays' }, pdf));
  assert.equal(r.status, 201);
  assert.equal(r.data.book.visibility, 'private');
  privateBookId = r.data.book.id;

  r = await ada.form('POST', '/api/books', bookForm({ title: 'Bad cover', cover_url: 'https://evil.example/x.jpg' }, pdf));
  assert.equal(r.status, 400);
});

test('private books are invisible to others; files are access-controlled', async () => {
  let r = await ben.get('/api/books');
  assert.deepEqual(r.data.books.map((b) => b.id), [publicBookId]);
  r = await ben.get(`/api/books/${privateBookId}`);
  assert.equal(r.status, 404);
  r = await ben.get(`/api/books/${privateBookId}/file`);
  assert.equal(r.status, 404);
  r = await anon.get(`/api/books/${publicBookId}/file`);
  assert.equal(r.status, 401, 'reading requires an account');
  r = await ben.get(`/api/books/${publicBookId}/file`);
  assert.equal(r.status, 200);
  assert.equal(Buffer.from(r.data).subarray(0, 5).toString(), '%PDF-');
  r = await ada.get(`/api/books/${privateBookId}/file`);
  assert.equal(r.status, 200, 'owner can read private book');
  r = await ada.get('/api/books?scope=mine');
  assert.equal(r.data.books.length, 2);
  for (const probe of ['/media/../data/shelflife.db', '/media/covers/..%2F..%2Fshelflife.db', '/media/pdfs/x.pdf']) {
    r = await anon.get(probe);
    const body = Buffer.from(r.data instanceof ArrayBuffer ? r.data : JSON.stringify(r.data));
    assert.ok(!body.subarray(0, 15).toString().startsWith('SQLite format'), `${probe} must not leak the database`);
    assert.ok(!body.subarray(0, 5).toString().startsWith('%PDF-'), `${probe} must not serve PDFs statically`);
  }
});

test('search and filters', async () => {
  let r = await anon.get('/api/books?q=shakes');
  assert.equal(r.data.books.length, 1);
  r = await anon.get('/api/books?q=nothing-matches');
  assert.equal(r.data.books.length, 0);
  r = await anon.get('/api/books?genre=Poetry');
  assert.equal(r.data.books.length, 1);
  r = await anon.get('/api/books?genre=Fiction');
  assert.equal(r.data.books.length, 0);
  r = await anon.get('/api/books?q=%25');
  assert.equal(r.data.books.length, 0, 'LIKE wildcards are escaped');
});

test('only owners can edit or delete', async () => {
  let r = await ben.form('PATCH', `/api/books/${publicBookId}`, bookForm({ title: 'Hijacked' }));
  assert.equal(r.status, 403);
  r = await ben.del(`/api/books/${publicBookId}`);
  assert.equal(r.status, 403);
  r = await ada.form('PATCH', `/api/books/${publicBookId}`, bookForm({ title: 'The Sonnets', description: 'All 154.' }));
  assert.equal(r.status, 200);
  assert.equal(r.data.book.title, 'The Sonnets');
  r = await ada.form('PATCH', `/api/books/${publicBookId}`, bookForm({ title: '' }));
  assert.equal(r.status, 400);
});

test('take a book, manage list items, reorder, shelves', async () => {
  let r = await ben.post(`/api/books/${publicBookId}/take`);
  assert.equal(r.status, 201);
  assert.equal(r.data.xp, 10);
  const takenId = r.data.itemId;
  r = await ben.post(`/api/books/${publicBookId}/take`);
  assert.equal(r.data.itemId, takenId, 'taking twice is idempotent');
  assert.equal(r.data.xp, 0);
  r = await anon.get(`/api/books/${publicBookId}`);
  assert.equal(r.data.book.takeCount, 1);

  r = await ben.post('/api/library/items', { extKey: '/works/OL45804W', title: 'Fantastic Mr Fox', author: 'Roald Dahl' });
  assert.equal(r.status, 201);
  const olId = r.data.item.id;
  r = await ben.post('/api/library/items', { extKey: '/works/OL1W', title: 'Another' });
  const otherId = r.data.item.id;
  r = await ben.post('/api/library/items', { extKey: 'javascript:alert(1)', title: 'x' });
  assert.equal(r.status, 400);

  r = await ben.get('/api/library');
  assert.equal(r.data.items.length, 3);
  assert.equal(r.data.items[0].id, otherId, 'newest first');

  // edit
  r = await ben.patch(`/api/library/items/${olId}`, { status: 'reading', progress: 12, note: 'Chapter 3 is great' });
  assert.equal(r.status, 200);
  assert.equal(r.data.item.note, 'Chapter 3 is great');
  r = await ben.patch(`/api/library/items/${olId}`, { status: 'finished' });
  assert.equal(r.data.xp, 40);
  r = await ben.patch(`/api/library/items/${olId}`, { status: 'lost' });
  assert.equal(r.status, 400);
  r = await ada.patch(`/api/library/items/${olId}`, { note: 'not mine' });
  assert.equal(r.status, 404, 'cannot edit another reader’s items');

  // reorder
  r = await ben.post('/api/library/reorder', { ids: [takenId, olId, otherId] });
  assert.equal(r.status, 200);
  r = await ben.get('/api/library');
  assert.deepEqual(r.data.items.map((i) => i.id), [takenId, olId, otherId]);

  // shelves
  r = await ben.post('/api/shelves', { name: 'Summer', color: '#3D4BFF' });
  assert.equal(r.status, 201);
  const shelfId = r.data.shelf.id;
  r = await ben.patch(`/api/library/items/${olId}`, { shelfId });
  assert.equal(r.data.item.shelfId, shelfId);
  r = await ben.patch(`/api/shelves/${shelfId}`, { name: 'Summer reads' });
  assert.equal(r.data.shelf.name, 'Summer reads');
  assert.equal(r.data.shelf.count, 1);
  r = await ada.del(`/api/shelves/${shelfId}`);
  assert.equal(r.status, 404);
  r = await ben.del(`/api/shelves/${shelfId}`);
  assert.equal(r.status, 200);
  r = await ben.get('/api/library');
  assert.equal(r.data.items.find((i) => i.id === olId).shelfId, null, 'items survive shelf deletion');

  // delete
  r = await ben.del(`/api/library/items/${otherId}`);
  assert.equal(r.status, 200);
  r = await ben.get('/api/library');
  assert.equal(r.data.items.length, 2);
});

test('stats & badges', async () => {
  const r = await ben.get('/api/stats');
  assert.equal(r.status, 200);
  assert.ok(r.data.xp >= 10 + 5 + 5 + 40 + 5 + 15);
  assert.equal(r.data.streak, 1);
  assert.ok(r.data.badges.find((b) => b.id === 'finisher').earned);
  const a = await ada.get('/api/stats');
  assert.ok(a.data.badges.find((b) => b.id === 'passed-on').earned);
});

test('making a book private removes it from other libraries; delete cascades', async () => {
  let r = await ada.form('PATCH', `/api/books/${publicBookId}`, bookForm({ visibility: 'private' }));
  assert.equal(r.status, 200);
  r = await ben.get('/api/library');
  assert.equal(r.data.items.filter((i) => i.kind === 'local').length, 0);
  r = await ada.del(`/api/books/${privateBookId}`);
  assert.equal(r.status, 200);
  r = await ada.get(`/api/books/${privateBookId}`);
  assert.equal(r.status, 404);
});

test('cross-site writes are blocked', async () => {
  const res = await fetch(base + '/api/auth/logout', { method: 'POST', headers: { origin: 'https://evil.example' } });
  assert.equal(res.status, 403);
});
