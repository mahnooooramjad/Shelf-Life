import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  motion, useAnimationFrame, useMotionValue, useScroll, useSpring, useTransform, useVelocity, AnimatePresence,
} from 'motion/react';
import { Cover } from '../components/Cover';
import { I } from '../components/Icons';
import { useAuth } from '../state/auth';
import { useLibrary } from '../state/library';
import { coverUrl, GENRE_SUBJECT, subjectWorks } from '../lib/openlibrary';
import { SORTS, type DiscoverState } from '../pages/useDiscover';
import { workPath } from '../minimal/Discover';
import { FloatingWindow, Folder, SectionHead, StickyNote, TiltCover } from './bits';
import { LibraryCard } from './LibraryCard';
import { useDesk } from './Shell';
import { rng, shuffled, hash } from '../lib/util';
import { api } from '../lib/api';
import type { Book, Work } from '../lib/types';

/* ---------------------------------------------------------------- Hero pile */

interface PileItem { key: string; to: string; src?: string; title: string; author?: string }

function layoutFor(n: number, mode: 'pile' | 'tidy', seed: number, w: number, h: number) {
  const r = rng(seed);
  const cw = Math.min(170, w * 0.34);
  return Array.from({ length: n }, (_, i) => {
    if (mode === 'tidy') {
      const cols = Math.min(n, w < 500 ? 4 : 5);
      const row = Math.floor(i / cols);
      const col = i % cols;
      const gap = (w - cw) / Math.max(1, cols - 1);
      return { x: col * gap, y: 40 + row * 46, rotate: 0, z: i };
    }
    return {
      x: r() * (w - cw),
      y: r() * Math.max(10, h - cw * 1.5 - 20),
      rotate: (r() - 0.5) * 34,
      z: Math.floor(r() * 20),
    };
  });
}

function CoverPile({ items }: { items: PileItem[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'pile' | 'tidy'>('pile');
  const [seed, setSeed] = useState(7);
  const [size, setSize] = useState({ w: 520, h: 520 });
  const [order, setOrder] = useState(items);
  const dragged = useRef(false);
  const nav = useNavigate();

  useEffect(() => setOrder(items), [items]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pos = useMemo(() => layoutFor(order.length, mode, seed, size.w, size.h), [order.length, mode, seed, size]);
  const cw = Math.min(170, size.w * 0.34);

  return (
    <div className="pile-wrap">
      <div className="pile" ref={ref}>
        {order.map((it, i) => (
          <motion.div
            key={it.key}
            className="pile-cover"
            style={{ width: cw, zIndex: pos[i]?.z }}
            drag
            dragConstraints={ref}
            dragElastic={0.15}
            onDragStart={() => { dragged.current = true; }}
            onPointerDown={() => { dragged.current = false; }}
            onClick={() => !dragged.current && nav(it.to)}
            initial={{ x: (pos[i]?.x ?? 0), y: -700 - i * 120, rotate: (i % 2 ? 1 : -1) * 40, opacity: 0 }}
            animate={{ x: pos[i]?.x, y: pos[i]?.y, rotate: pos[i]?.rotate, opacity: 1 }}
            whileHover={{ scale: 1.05, rotate: 0, zIndex: 50, transition: { duration: 0.2 } }}
            whileDrag={{ scale: 1.08, zIndex: 60, cursor: 'grabbing' }}
            transition={{ type: 'spring', stiffness: 70, damping: 13, mass: 1.1, delay: 0.25 + i * 0.09 }}
            role="link"
            tabIndex={0}
            aria-label={`${it.title}${it.author ? ` by ${it.author}` : ''}`}
            onKeyDown={(e) => e.key === 'Enter' && nav(it.to)}
          >
            <Cover src={it.src} title={it.title} author={it.author} size="M" eager />
          </motion.div>
        ))}
      </div>
      <div className="pile-controls">
        <button className="i-pill" onClick={() => { setMode('pile'); setSeed((s) => s + 1); setOrder((o) => shuffled(o)); }}>
          <I.Shuffle width={14} height={14} /> shuffle
        </button>
        <button className={`i-pill ${mode === 'tidy' ? 'i-pill-on' : ''}`} onClick={() => setMode((m) => (m === 'tidy' ? 'pile' : 'tidy'))}>
          {mode === 'tidy' ? 'make a mess' : 'tidy up'}
        </button>
      </div>
    </div>
  );
}

function GridToggle() {
  const { grid, setGrid } = useDesk();
  return (
    <button className="i-toggle" role="switch" aria-checked={grid} onClick={() => setGrid(!grid)}>
      <span className="i-toggle-track"><motion.span layout className="i-toggle-knob" /></span> grid
    </button>
  );
}

function Hero({ d, books, picks }: { d: DiscoverState; books: Book[]; picks: Work[] }) {
  const bounds = useRef<HTMLElement>(null);
  const { user } = useAuth();
  const { items, shelves } = useLibrary();
  const nav = useNavigate();
  const reading = items.find((i) => i.status === 'reading');

  const pile = useMemo<PileItem[]>(() => {
    const local = books.slice(0, 5).map((b) => ({ key: `b${b.id}`, to: `/book/${b.id}`, src: b.coverUrl, title: b.title, author: b.author }));
    const ol = picks.filter((w) => w.coverId).slice(0, 8 - local.length)
      .map((w) => ({ key: w.key, to: workPath(w.key), src: coverUrl(w.coverId, 'M'), title: w.title, author: w.authors[0] }));
    return [...local, ...ol];
  }, [books, picks]);

  const pick = reading
    ? { to: reading.kind === 'local' ? `/read/${reading.bookId}` : workPath(reading.extKey), src: reading.coverUrl, title: reading.title, author: reading.author, label: 'now reading' }
    : pile[2] && { ...pile[2], label: 'today’s pick' };

  return (
    <section className="hero" ref={bounds}>
      <div className="hero-folders">
        <Folder label="stacks" to="/#stacks" color="#FF4D2E" papers={3} count={books.length} />
        <Folder label="drafts" to="/library?view=uploads" color="#8C8273" papers={1} />
        <Folder label="shelves" to="/library" color="#4255FF" papers={2} count={user ? shelves.length : undefined} />
        <Folder label="give" to="/give" color="#C8F560" papers={0} />
      </div>

      {pick && (
        <motion.div
          className="polaroid"
          initial={{ opacity: 0, y: -60, rotate: -14 }}
          animate={{ opacity: 1, y: 0, rotate: -5 }}
          whileHover={{ rotate: 0, scale: 1.03 }}
          transition={{ type: 'spring', stiffness: 120, damping: 12, delay: 0.5 }}
        >
          <span className="polaroid-pin" aria-hidden />
          <Link to={pick.to}>
            <Cover src={pick.src} title={pick.title} author={pick.author} size="M" eager />
            <span className="polaroid-cap">{pick.label}</span>
          </Link>
        </motion.div>
      )}

      <div className="hero-copy">
        <span className="hero-kicker"><i /> Independent reading room · est. 2026</span>
        <h1 className="hero-title">
          <motion.span className="hero-l1" initial={{ y: '110%' }} animate={{ y: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}>
            Books, passed
          </motion.span>
          <motion.em className="hero-l2" initial={{ y: '110%', rotate: 3 }} animate={{ y: 0, rotate: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.25 }}>
            hand to hand.
          </motion.em>
        </h1>
        <p className="hero-sub">
          <span className="hero-dots" aria-hidden>•••</span> Give a PDF you’re allowed to share. Take one someone left. Keep the shelves you love<span className="caret" aria-hidden />
        </p>
      </div>

      <CoverPile items={pile} />

      <FloatingWindow title="card_catalogue.txt" meta="search" className="hero-search" bounds={bounds} rotate={-1.5} delay={0.6}>
        <form onSubmit={(e) => { e.preventDefault(); document.getElementById('stacks')?.scrollIntoView({ behavior: 'smooth' }); }}>
          <label className="cat-label" htmlFor="hero-q">Title, author, subject —</label>
          <div className="cat-input">
            <input id="hero-q" value={d.input} onChange={(e) => d.setInput(e.target.value)} placeholder="e.g. Dickinson" autoComplete="off" />
            <button aria-label="Search"><I.Arrow width={16} height={16} /></button>
          </div>
          <div className="cat-chips">
            {['Poetry', 'Philosophy', 'Science', "Children's"].map((g) => (
              <button type="button" key={g} className={d.genre === g ? 'on' : ''}
                onClick={() => { d.set({ genre: d.genre === g ? '' : g, subject: '' }); document.getElementById('stacks')?.scrollIntoView({ behavior: 'smooth' }); }}>
                {g}
              </button>
            ))}
          </div>
        </form>
      </FloatingWindow>

      <div className="hero-toggles">
        <GridToggle />
        <span className="i-bubble">psst — drag anything</span>
      </div>

      <FloatingWindow title={user ? 'library_card.png' : 'apply.txt'} meta={user ? 'you' : 'new'} className="hero-card" bounds={bounds} rotate={2} delay={0.8} tone="ink">
        <LibraryCard compact />
        {user && <button className="i-link" onClick={() => nav('/library')}>open your archive →</button>}
      </FloatingWindow>

      <StickyNote storageKey="shelflife:sticky" initial="Read slowly. Lend freely." className="hero-sticky" />

      <button className="hero-scroll" onClick={() => document.getElementById('stacks')?.scrollIntoView({ behavior: 'smooth' })}>
        scroll to browse <I.Down width={12} height={12} />
      </button>
    </section>
  );
}

/* ---------------------------------------------------------------- Stacks */

function Stacks({ d }: { d: DiscoverState }) {
  const { meta } = useAuth();
  const genres = ['', ...(meta?.genres || [])];
  return (
    <section id="stacks" className="i-section stacks">
      <SectionHead no="01" kicker="The stacks" title={<>Given by readers, <em>free to take.</em></>}>
        <p className="i-sec-lede">
          Every book here was given by someone allowed to share it — public domain, open licence, or their own work.
          {d.books && <> <b>{d.books.length}</b> on the shelves{d.active ? ' matching your search' : ''}.</>}
        </p>
      </SectionHead>

      <div className="tabs" role="tablist" aria-label="Genre">
        {genres.map((g, i) => (
          <button key={g || 'all'} role="tab" aria-selected={d.genre === g}
            className={`tab ${d.genre === g ? 'on' : ''}`} style={{ zIndex: d.genre === g ? 30 : genres.length - i }}
            onClick={() => d.set({ genre: g, subject: '' })}>
            <span>{String(i).padStart(2, '0')}</span> {g || 'All'}
          </button>
        ))}
      </div>
      <div className="stacks-bar">
        <div className="typewriter">
          <I.Search width={16} height={16} />
          <input type="search" value={d.input} onChange={(e) => d.setInput(e.target.value)} placeholder="type to search the stacks…" aria-label="Search the stacks" />
        </div>
        <div className="chips" role="group" aria-label="Category">
          {(meta?.categories || []).map((c) => (
            <button key={c} className={`chip ${d.category === c ? 'on' : ''}`} aria-pressed={d.category === c}
              onClick={() => d.set({ category: d.category === c ? '' : c })}>{c}</button>
          ))}
        </div>
        <label className="i-select">
          <span>sort</span>
          <select value={d.sort} onChange={(e) => d.set({ sort: e.target.value === 'recent' ? '' : e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        {d.active > 0 && <button className="i-link" onClick={d.clear}>clear all</button>}
      </div>

      {d.books === null ? (
        <div className="stack-grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="i-skel" />)}</div>
      ) : d.books.length === 0 ? (
        <div className="i-empty">
          <p>{d.booksError || 'No books match. The shelf is bare.'}</p>
          <Link to="/give" className="i-btn">Give the first one →</Link>
        </div>
      ) : (
        <motion.div className="stack-grid" layout>
          <AnimatePresence mode="popLayout">
            {d.books.map((b, i) => (
              <motion.div
                key={b.id}
                layout
                className="stack-cell"
                initial={{ opacity: 0, y: 60, rotate: (hash(b.title) % 2 ? 1 : -1) * 4 }}
                whileInView={{ opacity: 1, y: 0, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.8 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ type: 'spring', stiffness: 90, damping: 16, delay: (i % 4) * 0.06 }}
              >
                <TiltCover
                  to={`/book/${b.id}`} src={b.coverUrl} title={b.title} author={b.author} size="L"
                  caption={<>
                    <span className="cap-no">№{String(b.id).padStart(3, '0')}</span>
                    <strong>{b.title}</strong>
                    <span>{b.author}</span>
                    <span className="cap-meta">{b.genre} · taken {b.takeCount}×</span>
                  </>}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- Open stacks */

const SUBJECTS = [
  ['poetry', 'Poetry'], ['science_fiction', 'Science fiction'], ['philosophy', 'Philosophy'],
  ['art', 'Art & design'], ['mystery_and_detective_stories', 'Mysteries'], ['travel', 'Travel'], ['history', 'History'],
] as const;

function SubjectPreview({ subject }: { subject: string }) {
  const [w, setW] = useState<Work | null>(null);
  useEffect(() => {
    let live = true;
    subjectWorks(subject, 6).then((r) => live && setW(r.works.find((x) => x.coverId) || null)).catch(() => {});
    return () => { live = false; };
  }, [subject]);
  return w ? <Cover src={coverUrl(w.coverId, 'M')} title={w.title} size="M" eager /> : null;
}

function OpenStacks({ d }: { d: DiscoverState }) {
  const { byWorkKey, saveWork } = useLibrary();
  const { user } = useAuth();
  const nav = useNavigate();
  const [hover, setHover] = useState<string | null>(null);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 300, damping: 30 });
  const sy = useSpring(py, { stiffness: 300, damping: 30 });
  const rail = useRef<HTMLDivElement>(null);
  const [railW, setRailW] = useState(0);
  const active = d.subject || GENRE_SUBJECT[d.genre] || '';

  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const measure = () => setRailW(Math.max(0, el.scrollWidth - el.parentElement!.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [d.works]);

  return (
    <section className="i-section open">
      <SectionHead no="02" kicker="Open stacks" title={<>The whole catalogue, <em>borrowed from the Open Library.</em></>}>
        <p className="i-sec-lede">Millions of records, no account needed. Save anything to your archive — read public-domain scans on the Internet Archive.</p>
      </SectionHead>

      <div className="open-layout">
        <ol className="subjects" onPointerMove={(e) => { px.set(e.clientX); py.set(e.clientY); }} onPointerLeave={() => setHover(null)}>
          {SUBJECTS.map(([key, label], i) => (
            <li key={key}>
              <button className={active === key ? 'on' : ''} onPointerEnter={() => setHover(key)}
                onClick={() => d.set({ subject: key, q: '', genre: '' })}>
                <span className="sub-no">{String(i + 1).padStart(2, '0')}</span>
                <span className="sub-name">{label}</span>
                <I.Arrow className="sub-arrow" />
              </button>
            </li>
          ))}
        </ol>
        <AnimatePresence>
          {hover && (
            <motion.div className="sub-preview" style={{ x: sx, y: sy }}
              initial={{ opacity: 0, scale: 0.6, rotate: -10 }} animate={{ opacity: 1, scale: 1, rotate: -4 }} exit={{ opacity: 0, scale: 0.6 }}>
              <SubjectPreview subject={hover} />
            </motion.div>
          )}
        </AnimatePresence>

        <div className="rail-wrap">
          <div className="rail-head">
            <span>{d.q ? <>results for “{d.q}”</> : <>browsing <b>{d.browseSubject.replace(/_/g, ' ')}</b></>}</span>
            <span>{d.worksTotal ? `${d.worksTotal.toLocaleString()} works` : ''} · drag →</span>
          </div>
          <div className="rail-viewport">
            {d.works === null || (d.worksLoading && !d.works.length) ? (
              <div className="rail">{Array.from({ length: 5 }, (_, i) => <div key={i} className="i-skel rail-skel" />)}</div>
            ) : d.works.length === 0 ? (
              <p className="i-empty-line">{d.worksError || 'Nothing found in the open stacks.'}</p>
            ) : (
              <motion.div className="rail" ref={rail} drag="x" dragConstraints={{ left: -railW, right: 0 }} dragElastic={0.08}>
                {d.works.map((w, i) => {
                  const saved = byWorkKey(w.key);
                  return (
                    <motion.div key={w.key} className="rail-item"
                      initial={{ opacity: 0, x: 80 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}>
                      <TiltCover to={workPath(w.key)} src={coverUrl(w.coverId, 'M')} title={w.title} author={w.authors[0]} size="M" />
                      <div className="rail-meta">
                        <strong>{w.title}</strong>
                        <span>{w.authors.slice(0, 2).join(', ')}{w.year ? ` · ${w.year}` : ''}</span>
                      </div>
                      <button
                        className={`rail-save ${saved ? 'on' : ''}`}
                        aria-label={saved ? 'Saved to your archive' : `Save ${w.title}`}
                        onClick={() => (user ? !saved && saveWork(w) : nav('/login'))}
                      >
                        <I.Bookmark width={14} height={14} /> {saved ? 'saved' : 'save'}
                      </button>
                    </motion.div>
                  );
                })}
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Marquee & footer */

function Marquee() {
  const base = useMotionValue(0);
  const { scrollY } = useScroll();
  const vel = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const factor = useTransform(vel, [-2000, 0, 2000], [-4, 1, 4], { clamp: false });
  const x = useTransform(base, (v) => `${((v % 50) + 50) % 50 - 50}%`);
  useAnimationFrame((_, delta) => base.set(base.get() - 0.006 * delta * factor.get()));
  const words = ['Give a book', 'Take a book', 'Pass it on', 'Read slowly', 'Shelve the good ones'];
  return (
    <div className="marquee" aria-hidden>
      <motion.div className="marquee-track" style={{ x }}>
        {[0, 1].map((k) => (
          <span key={k}>
            {words.map((w, i) => <span key={i}>{i % 2 ? <em>{w}</em> : w}<i>✦</i></span>)}
          </span>
        ))}
      </motion.div>
    </div>
  );
}

function Footer() {
  return (
    <footer className="i-footer">
      <div className="i-footer-big">Pass it <em>on.</em></div>
      <div className="i-footer-cols">
        <div><span>Room</span><Link to="/">Discover</Link><Link to="/library">Archive</Link><Link to="/give">Give a book</Link></div>
        <div><span>Catalogue</span><a href="https://openlibrary.org" target="_blank" rel="noreferrer">Open Library ↗</a><a href="https://archive.org" target="_blank" rel="noreferrer">Internet Archive ↗</a></div>
        <div><span>Lab</span><p>Task List Management Website — one app, two moods. Press <kbd>\</kbd> to switch.</p></div>
      </div>
    </footer>
  );
}

export function ImmersiveDiscover({ d }: { d: DiscoverState }) {
  // A stable set of covers for the hero pile (independent of filters).
  const [heroBooks, setHeroBooks] = useState<Book[]>([]);
  const [picks, setPicks] = useState<Work[]>([]);
  useEffect(() => {
    api.books({ sort: 'popular' }).then((r) => setHeroBooks(r.books)).catch(() => {});
    subjectWorks('classic_literature', 14).then((r) => setPicks(r.works)).catch(() => {});
  }, []);

  return (
    <div className="i-discover">
      <Hero d={d} books={heroBooks} picks={picks} />
      <Marquee />
      <Stacks d={d} />
      <OpenStacks d={d} />
      <Footer />
    </div>
  );
}
