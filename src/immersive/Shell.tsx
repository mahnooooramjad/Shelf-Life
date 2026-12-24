import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Logo } from '../components/Logo';
import { ModeSwitch } from '../components/ModeSwitch';
import { Account } from '../components/Account';
import { useMode } from '../state/mode';
import { useAuth } from '../state/auth';
import { useLibrary } from '../state/library';
import { CDPlayer } from './CDPlayer';
import { pad } from '../lib/util';

interface Desk { grid: boolean; setGrid: (v: boolean) => void }
const DeskCtx = createContext<Desk>({ grid: true, setGrid: () => {} });
export const useDesk = () => useContext(DeskCtx);

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  const h = now.getHours();
  const open = h >= 7 && h < 23;
  return (
    <div className="i-clock" aria-label="Reading room hours">
      <span className="i-clock-time">{pad(h)}:{pad(now.getMinutes())}</span>
      <span className="i-clock-sub"><i className={open ? 'dot on' : 'dot'} />{open ? 'Lamps on' : 'Night shift'}</span>
    </div>
  );
}

/** A short "opening the book" intro, once per browser session. */
function Intro({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(1);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 1100);
      setN(Math.round(1 + (1 - Math.pow(1 - p, 3)) * 239));
      if (p < 1) raf = requestAnimationFrame(step);
      else setTimeout(onDone, 250);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [onDone]);
  return (
    <motion.div className="i-intro" exit={{ clipPath: 'inset(0 0 100% 0)' }} transition={{ duration: 0.7, ease: [0.76, 0, 0.24, 1] }}>
      <div className="i-intro-row">
        <span className="i-intro-word">Shelf</span>
        <span className="i-intro-num">p.{pad(n, 3)}</span>
        <span className="i-intro-word">Life</span>
      </div>
      <motion.div className="i-intro-ribbon" initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 1.1, ease: [0.65, 0, 0.35, 1] }} />
      <div className="i-intro-bar" style={{ transform: `scaleX(${n / 240})` }} />
    </motion.div>
  );
}

/** Paper curtain that plays when switching from Minimal to Immersive. */
function Curtain() {
  return (
    <div className="i-curtain" aria-hidden>
      {['#FF4D2E', '#F2EADB', '#13110E'].map((c, i) => (
        <motion.div
          key={c}
          style={{ background: c }}
          initial={{ y: '0%' }}
          animate={{ y: '-101%' }}
          transition={{ duration: 0.75, delay: 0.08 * (2 - i), ease: [0.76, 0, 0.24, 1] }}
        />
      ))}
    </div>
  );
}

function LevelUp() {
  const { levelUps, stats } = useLibrary();
  const [show, setShow] = useState(false);
  const first = useRef(levelUps);
  useEffect(() => {
    if (levelUps === first.current) return;
    setShow(true);
    const t = setTimeout(() => setShow(false), 2600);
    return () => clearTimeout(t);
  }, [levelUps]);
  return (
    <AnimatePresence>
      {show && stats && (
        <motion.div className="i-levelup" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShow(false)}>
          {Array.from({ length: 26 }, (_, i) => (
            <motion.i
              key={i}
              className="scrap"
              style={{ background: ['#FF4D2E', '#C8F560', '#4255FF', '#F2EADB', '#FF9EC4'][i % 5] }}
              initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
              animate={{ x: (Math.random() - 0.5) * 900, y: (Math.random() - 0.7) * 700, rotate: Math.random() * 720, opacity: 0 }}
              transition={{ duration: 1.8, ease: 'easeOut' }}
            />
          ))}
          <motion.div className="i-levelup-stamp" initial={{ scale: 2.4, rotate: -14 }} animate={{ scale: 1, rotate: -6 }} transition={{ type: 'spring', stiffness: 400, damping: 18 }}>
            <small>Level {stats.level.index}</small>
            <strong>{stats.level.name}</strong>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ImmersiveShell({ children }: { children: ReactNode }) {
  const { switchCount } = useMode();
  const { user } = useAuth();
  const location = useLocation();
  const [grid, setGridState] = useState(() => localStorage.getItem('shelflife:grid') !== 'off');
  const setGrid = (v: boolean) => { setGridState(v); localStorage.setItem('shelflife:grid', v ? 'on' : 'off'); };
  const [intro, setIntro] = useState(() => !sessionStorage.getItem('shelflife:intro') && switchCount === 0);
  const [curtain, setCurtain] = useState(switchCount > 0);
  useEffect(() => {
    if (!curtain) return;
    const t = setTimeout(() => setCurtain(false), 1100);
    return () => clearTimeout(t);
  }, [curtain]);

  return (
    <DeskCtx.Provider value={{ grid, setGrid }}>
      <div className={`i-shell ${grid ? 'with-grid' : ''}`}>
        <a href="#main" className="skip">Skip to content</a>
        <div className="i-grain" aria-hidden />
        <header className="i-top">
          <div className="i-chip i-brand">
            <Logo />
            <span className="i-brand-no">reading room №04</span>
          </div>
          <nav className="i-nav i-chip" aria-label="Main">
            <span className="i-hello">{user ? `Welcome back, ${user.name.split(' ')[0]}` : 'Hello, come in'}</span>
            <NavLink to="/" end>Discover</NavLink>
            <NavLink to="/library">Archive</NavLink>
            <Link to="/give" className="i-nav-cta">Give a book <i /></Link>
          </nav>
          <div className="i-top-end">
            <ModeSwitch />
            <Clock />
            <Account />
          </div>
        </header>

        <span className="i-side i-side-l" aria-hidden>© 2026 Shelf Life · Independent reading room</span>
        <span className="i-side i-side-r" aria-hidden>Pass it on · Read slowly · Return nothing</span>

        <AnimatePresence mode="wait">
          <motion.main
            id="main"
            key={location.pathname}
            className="i-main"
            initial={{ opacity: 0, y: 24, filter: 'blur(6px)' }}
            // Drop the filter once settled: any filter makes <main> the containing block for
            // position:fixed children, which pushed modals off-screen on scrolled pages.
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
            exit={{ opacity: 0, y: -16, filter: 'blur(4px)' }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.main>
        </AnimatePresence>

        <nav className="i-tabbar" aria-label="Main (mobile)">
          <NavLink to="/" end>Discover</NavLink>
          <NavLink to="/library">Archive</NavLink>
          <NavLink to="/give" className="i-tab-cta">Give</NavLink>
        </nav>

        <CDPlayer />
        <LevelUp />
        <AnimatePresence>
          {intro && <Intro onDone={() => { sessionStorage.setItem('shelflife:intro', '1'); setIntro(false); }} />}
        </AnimatePresence>
        {curtain && <Curtain />}
      </div>
    </DeskCtx.Provider>
  );
}
