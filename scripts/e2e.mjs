// End-to-end UI test. Usage: npm run build && node scripts/e2e.mjs
// Starts its own server on a throwaway data dir, then drives the UI with Playwright (installed Edge/Chrome).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const PORT = 3099;
const BASE = `http://localhost:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelflife-e2e-'));
const browserPath = process.env.BROWSER_PATH || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => fs.existsSync(p));

const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, DATA_DIR: dataDir, SEED: '0' }, stdio: 'pipe' });
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes('listening') && res());
  server.on('exit', () => rej(new Error('server exited')));
});

// A two-page PDF to give
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.TimesRoman);
for (const t of ['Page one of the e2e zine', 'Page two']) doc.addPage([400, 600]).drawText(t, { x: 40, y: 500, size: 20, font });
const pdfPath = path.join(dataDir, 'e2e-zine.pdf');
fs.writeFileSync(pdfPath, await doc.save());

const browser = await chromium.launch({ executablePath: browserPath });
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const step = (s) => console.log('  ✓', s);

try {
  await page.addInitScript(() => { localStorage.setItem('shelflife:mode', localStorage.getItem('shelflife:mode') || 'minimal'); });

  // Register
  await page.goto(`${BASE}/login`);
  await page.getByRole('tab', { name: 'Join' }).click();
  await page.getByLabel('Name').fill('Edie Tester');
  await page.getByLabel('Email').fill('edie@example.com');
  await page.getByLabel('Password').fill('a long password');
  await page.getByRole('button', { name: 'Get my card' }).click();
  await page.waitForURL('**/library');
  step('registered and landed in library');

  // Give a public book
  await page.goto(`${BASE}/give`);
  await page.locator('input[type=file][accept*=pdf]').setInputFiles(pdfPath);
  await page.getByText('2 pages').waitFor();
  await page.getByLabel('Title *').fill('E2E Zine of Small Things');
  await page.getByLabel('Author').fill('Edie Tester');
  await page.getByText('Public stacks').click();
  await page.getByLabel('Why may this be shared?').selectOption('own-work');
  await page.getByText('I confirm I have the right').click();
  await page.getByRole('button', { name: 'Give to the room' }).click();
  await page.waitForURL(/\/book\/\d+$/);
  const bookId = Number(page.url().split('/').pop());
  await page.getByRole('heading', { name: 'E2E Zine of Small Things' }).waitFor();
  step(`gave a public book (#${bookId}) with first-page cover`);

  // Add own book to library
  await page.getByRole('button', { name: 'Add to my library' }).click();
  await page.getByText(/On your shelf/).waitFor();
  step('added to library');

  // Search finds it
  await page.goto(`${BASE}/?source=room`);
  await page.getByLabel('Search books').fill('small things');
  await page.locator('.m-card', { hasText: 'E2E Zine' }).waitFor();
  await page.getByLabel('Search books').fill('zzzz-no-match');
  await page.getByText('No books match these filters.').waitFor();
  step('search & empty state');

  // Library: edit item, shelves
  await page.goto(`${BASE}/library`);
  await page.getByRole('button', { name: /E2E Zine/ }).click();
  await page.getByRole('radio', { name: 'Reading' }).click();
  await page.getByLabel('Private note').fill('Lovely margins');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Saved.').waitFor();
  await page.getByRole('button', { name: 'New shelf' }).click();
  await page.getByLabel('Shelf name').fill('Train books');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('heading', { name: 'Train books' }).waitFor();
  await page.getByRole('button', { name: /All books/ }).click();
  await page.getByRole('button', { name: /E2E Zine/ }).click();
  await page.locator('.editor label', { hasText: 'Shelf' }).locator('select').selectOption({ label: 'Train books' });
  await page.getByRole('button', { name: /Train books.*1/ }).waitFor();
  step('status, note, new shelf, moved to shelf');

  // Persisted?
  const lib = await page.evaluate(() => fetch('/api/library').then((r) => r.json()));
  const it = lib.items.find((i) => i.bookId === bookId);
  assert.equal(it.status, 'reading');
  assert.equal(it.note, 'Lovely margins');
  assert.equal(lib.shelves.find((s) => s.id === it.shelfId).name, 'Train books');
  step('changes persisted on the server');

  // Reader
  await page.goto(`${BASE}/read/${bookId}`);
  await page.waitForFunction(() => !!document.querySelector('.reader-page canvas')?.style.width);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.reader-pageno input')?.value === '2');
  await page.getByRole('button', { name: 'Mark as finished' }).click();
  await page.getByText('Finished ✓').waitFor();
  step('PDF rendered, page turned, marked finished');

  // Switch to immersive; same data
  await page.goto(`${BASE}/library`);
  await page.getByRole('radio', { name: 'Immersive mode' }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'immersive');
  await page.locator('.spine', { hasText: 'E2E Zine' }).waitFor();
  await page.locator('.spine-btn').first().click();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('dialog').getByRole('radio', { name: 'Want to read' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  step('immersive mode shows the same list; edited via index card');

  // Edit then delete the book
  await page.goto(`${BASE}/book/${bookId}/edit`);
  await page.getByLabel('Title *').fill('E2E Zine, Revised');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('heading', { name: 'E2E Zine, Revised' }).waitFor();
  await page.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await page.waitForURL('**/library?view=uploads');
  const after = await page.evaluate((id) => fetch(`/api/books/${id}`).then((r) => r.status), bookId);
  assert.equal(after, 404);
  step('edited and removed the book');

  assert.deepEqual(errors, [], 'no page errors');
  console.log('\nE2E passed.');
} catch (e) {
  await page.screenshot({ path: path.join(os.tmpdir(), 'shelflife-e2e-failure.png') });
  console.error('\nE2E FAILED:', e.message, '\nscreenshot:', path.join(os.tmpdir(), 'shelflife-e2e-failure.png'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
