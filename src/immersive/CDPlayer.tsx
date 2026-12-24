import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion } from 'motion/react';
import { usePlayer } from '../audio/player';
import { I } from '../components/Icons';
import { pad } from '../lib/util';

const fmt = (s: number) => `${pad(Math.floor(s / 60))}:${pad(Math.floor(s % 60))}`;

/** A small portable CD player. The music is generated live (see audio/engine.ts). */
export function CDPlayer() {
  const p = usePlayer();
  const [folded, setFolded] = useState(() => window.innerWidth < 720);
  const [list, setList] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const e = p.elapsed();
      if (bar.current) bar.current.style.transform = `scaleX(${e / p.track.length})`;
      if (time.current) time.current.textContent = `${fmt(e)} / ${fmt(p.track.length)}`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [p]);

  return (
    <motion.aside
      className={`cd ${folded ? 'folded' : ''} ${p.playing ? 'playing' : ''}`}
      aria-label="Music corner: CD player"
      drag
      dragMomentum={false}
      dragConstraints={{ left: -window.innerWidth + 120, right: window.innerWidth - 120, top: -window.innerHeight + 160, bottom: 0 }}
      dragElastic={0.08}
      initial={{ x: -40, opacity: 0, rotate: -4 }}
      animate={{ x: 0, opacity: 1, rotate: folded ? 0 : -1.5 }}
      transition={{ type: 'spring', stiffness: 160, damping: 20, delay: 0.3 }}
      style={{ '--disc': p.track.color } as CSSProperties}
    >
      <div className="cd-well" onDoubleClick={() => setFolded((f) => !f)}>
        <button className="cd-disc" onClick={p.toggle} aria-label={p.playing ? 'Pause' : 'Play'} title={p.playing ? 'Pause' : 'Play'}>
          <span className="cd-label">
            <span className="cd-label-t">SHELF LIFE FM</span>
            <span className="cd-label-n">{pad(p.index + 1)}</span>
          </span>
          <span className="cd-hole" />
        </button>
        <span className="cd-arm" aria-hidden />
      </div>

      {!folded && (
        <div className="cd-panel">
          <button className="cd-lcd" onClick={() => setList((l) => !l)} aria-expanded={list} title="Track list">
            <span className="cd-lcd-row">
              <span>TRK {pad(p.index + 1)}/{pad(p.tracks.length)}</span>
              <span ref={time}>00:00</span>
            </span>
            <span className="cd-lcd-title"><span>{p.track.title} — {p.track.artist}</span><span aria-hidden>{p.track.title} — {p.track.artist}</span></span>
            <span className="cd-progress"><span ref={bar} /></span>
          </button>
          <div className="cd-buttons">
            <button onClick={p.prev} aria-label="Previous track"><I.Prev width={14} height={14} /></button>
            <button className="cd-play" onClick={p.toggle} aria-label={p.playing ? 'Pause' : 'Play'}>
              {p.playing ? <I.Pause width={16} height={16} /> : <I.Play width={16} height={16} />}
            </button>
            <button onClick={p.next} aria-label="Next track"><I.Next width={14} height={14} /></button>
            <input
              className="cd-vol"
              type="range" min={0} max={1} step={0.01} value={p.volume}
              onChange={(e) => p.setVolume(Number(e.target.value))}
              aria-label="Volume"
            />
          </div>
          {list && (
            <ol className="cd-list">
              {p.tracks.map((t, i) => (
                <li key={t.title}>
                  <button className={i === p.index ? 'on' : ''} onClick={() => { p.select(i); setList(false); }}>
                    <span>{pad(i + 1)}</span> {t.title} <em>{fmt(t.length)}</em>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      <button className="cd-fold" onClick={() => setFolded((f) => !f)} aria-label={folded ? 'Open player' : 'Fold player'}>
        {folded ? '+' : '–'}
      </button>
    </motion.aside>
  );
}
