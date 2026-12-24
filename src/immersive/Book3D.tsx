import { motion, useMotionValue, useSpring } from 'motion/react';
import type { CSSProperties } from 'react';
import { Cover } from '../components/Cover';
import { hash } from '../lib/util';

/** A physical book you can spin by dragging: cover, spine, page block. */
export function Book3D({ src, title, author, pages }: { src?: string; title: string; author?: string; pages?: number | null }) {
  const ry = useMotionValue(-28);
  const rySpring = useSpring(ry, { stiffness: 120, damping: 16 });
  const depth = Math.max(18, Math.min(60, (pages || 120) / 6));
  const spine = ['#FF4D2E', '#4255FF', '#17130F', '#2F4A3A', '#7A2E2E'][hash(title) % 5];
  return (
    <div className="b3-stage">
      <motion.div
        className="b3"
        style={{ rotateY: rySpring, '--d': `${depth}px`, '--spine': spine } as unknown as CSSProperties}
        initial={{ rotateX: 18, y: -40, opacity: 0 }}
        animate={{ rotateX: 6, y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 80, damping: 14 }}
        onPan={(_, info) => ry.set(Math.max(-170, Math.min(40, ry.get() + info.delta.x * 0.6)))}
        onPanEnd={() => ry.set(-28)}
        whileHover={{ rotateX: 2 }}
      >
        <div className="b3-face b3-front"><Cover src={src} title={title} author={author} size="L" eager /></div>
        <div className="b3-face b3-spine"><span>{title}</span></div>
        <div className="b3-face b3-pages" />
        <div className="b3-face b3-top" />
        <div className="b3-face b3-back" />
      </motion.div>
      <div className="b3-shadow" aria-hidden />
      <span className="b3-hint">drag to turn it over</span>
    </div>
  );
}
