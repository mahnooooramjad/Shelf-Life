import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { useAuth } from '../state/auth';
import { useLibrary } from '../state/library';
import { Stamp } from './bits';
import { pad } from '../lib/util';

const STAMP_COLORS = ['var(--vermilion)', 'var(--cobalt)', '#2F7A4A', 'var(--vermilion)', 'var(--cobalt)', '#8A3FB8'];

function days(n: number) {
  const out: string[] = [];
  const d = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const x = new Date(d);
    x.setUTCDate(d.getUTCDate() - i);
    out.push(x.toISOString().slice(0, 10));
  }
  return out;
}

/** The gamified library card: XP, level, streak calendar and badge stamps. */
export function LibraryCard({ compact }: { compact?: boolean }) {
  const { user } = useAuth();
  const { stats } = useLibrary();

  if (!user) {
    return (
      <div className="lcard lcard-empty">
        <div className="lcard-head"><span>Shelf Life reading room</span><span>Library card</span></div>
        <p className="lcard-pitch">Get a card. Earn stamps for giving, taking and finishing books.</p>
        <Link to="/login" className="i-btn i-btn-ink">Apply for a card →</Link>
      </div>
    );
  }
  if (!stats) return <div className="lcard lcard-loading" />;

  const span = stats.level.next ? stats.level.next.min - stats.level.min : 1;
  const into = stats.xp - stats.level.min;
  const pct = stats.level.next ? Math.min(1, into / span) : 1;
  const read = new Set(stats.readDays);

  return (
    <div className={`lcard ${compact ? 'lcard-compact' : ''}`}>
      <div className="lcard-head">
        <span>Shelf Life reading room</span>
        <span>№ {pad(user.id, 4)}</span>
      </div>
      <div className="lcard-name">
        <strong>{user.name}</strong>
        <span className="lcard-level">Lv.{stats.level.index} · {stats.level.name}</span>
      </div>
      <div className="lcard-xp" aria-label={`${stats.xp} experience points`}>
        <div className="lcard-xp-bar"><motion.span initial={{ scaleX: 0 }} animate={{ scaleX: pct }} transition={{ type: 'spring', stiffness: 60, damping: 16 }} /></div>
        <span className="lcard-xp-txt">
          {stats.xp} XP{stats.level.next ? ` · ${stats.level.next.min - stats.xp} to ${stats.level.next.name}` : ' · max level'}
        </span>
      </div>
      {!compact && (
        <>
          <div className="lcard-row">
            <span className="lcard-label">Streak</span>
            <span className="lcard-streak">{stats.streak} day{stats.streak === 1 ? '' : 's'}</span>
            <span className="lcard-days" aria-label="Reading days, last two weeks">
              {days(14).map((d) => <i key={d} className={read.has(d) ? 'on' : ''} title={d} />)}
            </span>
          </div>
          <div className="lcard-counts">
            <span><b>{stats.counts.given}</b> given</span>
            <span><b>{stats.counts.taken}</b> taken</span>
            <span><b>{stats.counts.reading}</b> reading</span>
            <span><b>{stats.counts.finished}</b> finished</span>
          </div>
          <div className="lcard-stamps">
            {stats.badges.map((b, i) => (
              <div key={b.id} className="lcard-stamp" title={b.earned ? b.name : `Locked — ${b.hint}`}>
                <Stamp earned={b.earned} color={STAMP_COLORS[i]} rotate={((i * 37) % 24) - 12}>{b.name}</Stamp>
                <small>{b.earned ? 'stamped' : b.hint}</small>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
