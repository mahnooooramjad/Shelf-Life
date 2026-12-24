// Small immersive building blocks: floating windows, tilt covers, folders, sticky note, stamps.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { Cover } from '../components/Cover';

let zTop = 10;
/** Bring-to-front z-index for desk objects. */
function useZ() {
  const [z, setZ] = useState(0);
  return { z, raise: () => setZ(++zTop) };
}

interface WindowProps {
  title: string;
  meta?: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  bounds?: RefObject<HTMLElement | null>;
  rotate?: number;
  delay?: number;
  tone?: 'paper' | 'ink';
}

/** An OS-ish floating window you can drag around the desk. */
export function FloatingWindow({ title, meta, children, className, style, bounds, rotate = 0, delay = 0, tone = 'paper' }: WindowProps) {
  const { z, raise } = useZ();
  return (
    <motion.div
      className={`fw fw-${tone} ${className || ''}`}
      style={{ ...style, zIndex: z || undefined }}
      drag={!!bounds}
      dragConstraints={bounds}
      dragElastic={0.06}
      dragMomentum={false}
      onPointerDown={raise}
      initial={{ opacity: 0, y: 40, rotate: rotate * 2, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, rotate, scale: 1 }}
      whileDrag={{ scale: 1.02, rotate: rotate * 0.4, boxShadow: '0 40px 80px -20px rgba(0,0,0,.6)' }}
      transition={{ type: 'spring', stiffness: 140, damping: 18, delay }}
    >
      <div className="fw-bar">
        <span className="fw-dots" aria-hidden><i /><i /><i /></span>
        <span className="fw-title">{title}</span>
        {meta && <span className="fw-meta">{meta}</span>}
      </div>
      <div className="fw-body">{children}</div>
    </motion.div>
  );
}

/** A cover that tilts toward the cursor in 3D and lifts on hover. */
export function TiltCover({ to, src, title, author, caption, size = 'M', className, children }: {
  to: string; src?: string; title: string; author?: string; caption?: ReactNode; size?: 'S' | 'M' | 'L'; className?: string; children?: ReactNode;
}) {
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [10, -10]), { stiffness: 220, damping: 18 });
  const ry = useSpring(useTransform(mx, [0, 1], [-12, 12]), { stiffness: 220, damping: 18 });
  const glareX = useTransform(mx, [0, 1], ['0%', '100%']);
  return (
    <motion.div
      className={`tilt ${className || ''}`}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width);
        my.set((e.clientY - r.top) / r.height);
      }}
      onPointerLeave={() => { mx.set(0.5); my.set(0.5); }}
      whileHover="hover"
      initial="rest"
      animate="rest"
    >
      <Link to={to} className="tilt-link" aria-label={`${title}${author ? ` by ${author}` : ''}`}>
        <motion.div className="tilt-card" style={{ rotateX: rx, rotateY: ry }} variants={{ rest: { y: 0, z: 0 }, hover: { y: -10, z: 40 } }}>
          <Cover src={src} title={title} author={author} size={size} />
          <span className="tilt-spine" aria-hidden />
          <motion.span className="tilt-glare" style={{ '--gx': glareX } as unknown as CSSProperties} aria-hidden />
        </motion.div>
        {caption && (
          <motion.div className="tilt-caption" variants={{ rest: { opacity: 1, y: 0, rotate: -1 }, hover: { opacity: 1, y: 6, rotate: 1 } }}>
            {caption}
          </motion.div>
        )}
      </Link>
      {children}
    </motion.div>
  );
}

/** A manila folder icon that opens a little on hover. */
export function Folder({ label, to, color = '#FF4D2E', papers = 2, count }: { label: string; to: string; color?: string; papers?: number; count?: number }) {
  return (
    <Link to={to} className="folder" style={{ '--f': color } as CSSProperties}>
      <span className="folder-back" />
      {Array.from({ length: papers }, (_, i) => <span key={i} className="folder-paper" style={{ '--i': i } as CSSProperties} />)}
      <span className="folder-front" />
      <span className="folder-label"><i />{label}{count !== undefined && <em>{count}</em>}</span>
    </Link>
  );
}

/** Editable sticky note that remembers what you wrote (local only). */
export function StickyNote({ storageKey, initial, className, style }: { storageKey: string; initial: string; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const saved = localStorage.getItem(storageKey);
    if (ref.current) ref.current.textContent = saved || initial;
  }, [storageKey, initial]);
  return (
    <motion.div
      className={`sticky ${className || ''}`}
      style={style}
      initial={{ opacity: 0, rotate: 8, y: 30 }}
      animate={{ opacity: 1, rotate: 3, y: 0 }}
      whileHover={{ rotate: 0, y: -4 }}
      transition={{ type: 'spring', stiffness: 160, damping: 14, delay: 0.9 }}
    >
      <span className="sticky-tape" aria-hidden />
      <p
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        aria-label="Sticky note (editable)"
        onBlur={(e) => localStorage.setItem(storageKey, (e.target as HTMLElement).textContent?.slice(0, 120) || '')}
      />
      <span className="sticky-hint">click to edit</span>
    </motion.div>
  );
}

export function Stamp({ children, earned = true, color = 'var(--vermilion)', rotate = -8 }: { children: ReactNode; earned?: boolean; color?: string; rotate?: number }) {
  return (
    <span className={`stamp ${earned ? 'earned' : ''}`} style={{ '--s': color, '--r': `${rotate}deg` } as CSSProperties}>
      {children}
    </span>
  );
}

/** Numbered section heading in the editorial style. */
export function SectionHead({ no, kicker, title, children }: { no: string; kicker: string; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="i-sec-head">
      <div className="i-sec-kicker"><span>({no})</span> {kicker}</div>
      <motion.h2
        initial={{ opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-80px' }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      >
        {title}
      </motion.h2>
      {children}
    </header>
  );
}
