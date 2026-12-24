import { Router } from 'express';
import { db } from './db.js';
import { XP, LEVELS } from './meta.js';
import { requireUser } from './auth.js';

/** Award XP once per (user, kind, ref). Returns xp gained (0 if already awarded). */
export function award(userId, kind, ref) {
  const xp = XP[kind] ?? 0;
  const r = db.prepare('INSERT OR IGNORE INTO events (user_id, kind, ref, xp) VALUES (?, ?, ?, ?)')
    .run(userId, kind, String(ref), xp);
  return r.changes ? xp : 0;
}

export const today = () => new Date().toISOString().slice(0, 10);

function streakFrom(days) {
  // days: sorted desc list of YYYY-MM-DD
  const set = new Set(days);
  let streak = 0;
  const d = new Date();
  // a streak survives if you read yesterday but not yet today
  if (!set.has(d.toISOString().slice(0, 10))) d.setUTCDate(d.getUTCDate() - 1);
  while (set.has(d.toISOString().slice(0, 10))) {
    streak++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return streak;
}

export function statsFor(userId) {
  const xp = db.prepare('SELECT COALESCE(SUM(xp),0) AS xp FROM events WHERE user_id = ?').get(userId).xp;
  const idx = LEVELS.findLastIndex((l) => xp >= l.min);
  const level = LEVELS[idx];
  const next = LEVELS[idx + 1] || null;

  const c = db.prepare(`SELECT
      COUNT(*) AS saved,
      SUM(status = 'reading') AS reading,
      SUM(status = 'finished') AS finished,
      SUM(kind = 'local') AS taken
    FROM library_items WHERE user_id = ?`).get(userId);
  const given = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(take_count),0) AS takes
    FROM books WHERE owner_id = ? AND visibility = 'public'`).get(userId);
  const uploads = db.prepare('SELECT COUNT(*) AS n FROM books WHERE owner_id = ?').get(userId).n;
  const shelves = db.prepare('SELECT COUNT(*) AS n FROM shelves WHERE user_id = ?').get(userId).n;
  const days = db.prepare(`SELECT ref FROM events WHERE user_id = ? AND kind = 'read_day' ORDER BY ref DESC`)
    .all(userId).map((r) => r.ref);
  const streak = streakFrom(days);

  const badges = [
    { id: 'first-gift', name: 'First gift', hint: 'Give a public book', earned: given.n >= 1 },
    { id: 'passed-on', name: 'Passed on', hint: 'Someone took a book you gave', earned: given.takes >= 1 },
    { id: 'collector', name: 'Collector', hint: 'Save 5 books', earned: (c.saved || 0) >= 5 },
    { id: 'finisher', name: 'The end.', hint: 'Finish a book', earned: (c.finished || 0) >= 1 },
    { id: 'curator', name: 'Curator', hint: 'Make 3 shelves', earned: shelves >= 3 },
    { id: 'streak-3', name: 'Night owl', hint: 'Read 3 days in a row', earned: streak >= 3 },
  ];

  return {
    xp,
    level: { index: idx + 1, name: level.name, min: level.min, next: next && { name: next.name, min: next.min } },
    streak,
    readDays: days.slice(0, 28),
    counts: {
      saved: c.saved || 0, reading: c.reading || 0, finished: c.finished || 0,
      taken: c.taken || 0, given: given.n, takesOfMine: given.takes, uploads, shelves,
    },
    badges,
  };
}

export const statsRouter = Router();
statsRouter.get('/', requireUser, (req, res) => res.json(statsFor(req.user.id)));
