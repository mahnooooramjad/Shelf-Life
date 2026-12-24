import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MusicEngine, TRACK_LIST, type TrackInfo } from './engine';

interface PlayerCtx {
  playing: boolean;
  index: number;
  track: TrackInfo;
  tracks: TrackInfo[];
  volume: number;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  select: (i: number) => void;
  setVolume: (v: number) => void;
  /** Read elapsed seconds (poll from animation frames; not React state to avoid re-renders). */
  elapsed: () => number;
}

const Ctx = createContext<PlayerCtx>(null!);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const engine = useRef<MusicEngine>(null!);
  if (!engine.current) engine.current = new MusicEngine();
  const [playing, setPlaying] = useState(false);
  const [index, setIndex] = useState(0);
  const [volume, setVol] = useState(0.7);

  const select = useCallback((i: number) => {
    const e = engine.current;
    e.select(i).then(() => {
      setIndex(e.index);
      setPlaying(true);
    });
  }, []);
  const next = useCallback(() => select(engine.current.index + 1), [select]);
  const prev = useCallback(() => {
    const e = engine.current;
    // like a real player: restart the track unless we're at its start
    select(e.elapsed() > 4 ? e.index : e.index - 1);
  }, [select]);

  useEffect(() => {
    engine.current.onEnded = () => next();
    return () => { engine.current.onEnded = null; };
  }, [next]);

  const toggle = useCallback(() => {
    const e = engine.current;
    if (e.playing) e.pause().then(() => setPlaying(false));
    else e.play().then(() => setPlaying(true));
  }, []);

  const setVolume = useCallback((v: number) => {
    engine.current.setVolume(v);
    setVol(v);
  }, []);

  const value = useMemo<PlayerCtx>(() => ({
    playing, index, track: TRACK_LIST[index], tracks: TRACK_LIST, volume,
    toggle, next, prev, select, setVolume, elapsed: () => engine.current.elapsed(),
  }), [playing, index, volume, toggle, next, prev, select, setVolume]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const usePlayer = () => useContext(Ctx);
