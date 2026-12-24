// SQLite persistence via Node's built-in driver (no native build step).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(here, '..', 'data'));
export const PDF_DIR = path.join(DATA_DIR, 'pdfs');
export const COVER_DIR = path.join(DATA_DIR, 'covers');

for (const dir of [DATA_DIR, PDF_DIR, COVER_DIR]) fs.mkdirSync(dir, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'shelflife.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

-- Books given to the room (uploaded PDFs)
CREATE TABLE IF NOT EXISTS books (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  author          TEXT NOT NULL DEFAULT '',
  description     TEXT NOT NULL DEFAULT '',
  genre           TEXT NOT NULL DEFAULT 'Other',
  category        TEXT NOT NULL DEFAULT 'Classic',
  year            INTEGER,
  language        TEXT NOT NULL DEFAULT 'English',
  isbn            TEXT NOT NULL DEFAULT '',
  ol_key          TEXT NOT NULL DEFAULT '',
  cover_url       TEXT NOT NULL DEFAULT '',
  file_name       TEXT NOT NULL,
  file_size       INTEGER NOT NULL DEFAULT 0,
  pages           INTEGER,
  visibility      TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','private')),
  license         TEXT NOT NULL DEFAULT 'none',
  rights_confirmed INTEGER NOT NULL DEFAULT 0,
  take_count      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS books_visibility ON books(visibility, created_at);
CREATE INDEX IF NOT EXISTS books_owner ON books(owner_id);

-- User-made shelves (named lists)
CREATE TABLE IF NOT EXISTS shelves (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  color      TEXT NOT NULL DEFAULT '#FF4D2E',
  position   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- A user's personal library: the managed list items.
-- kind = 'local' (a book given to the room) or 'openlibrary' (a work from Open Library)
CREATE TABLE IF NOT EXISTS library_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('local','openlibrary')),
  book_id     INTEGER REFERENCES books(id) ON DELETE CASCADE,
  ext_key     TEXT NOT NULL DEFAULT '',
  title       TEXT NOT NULL,
  author      TEXT NOT NULL DEFAULT '',
  cover_url   TEXT NOT NULL DEFAULT '',
  year        INTEGER,
  status      TEXT NOT NULL DEFAULT 'want' CHECK (status IN ('want','reading','finished')),
  progress    INTEGER NOT NULL DEFAULT 0,
  total_pages INTEGER,
  note        TEXT NOT NULL DEFAULT '',
  shelf_id    INTEGER REFERENCES shelves(id) ON DELETE SET NULL,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS lib_unique_local ON library_items(user_id, book_id) WHERE kind = 'local';
CREATE UNIQUE INDEX IF NOT EXISTS lib_unique_ol ON library_items(user_id, ext_key) WHERE kind = 'openlibrary';

-- XP ledger for the gamified "library card". (user, kind, ref) is unique so actions can't be farmed.
CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  ref        TEXT NOT NULL,
  xp         INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, kind, ref)
);
`);

/** Run fn inside a transaction. */
export function tx(fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
