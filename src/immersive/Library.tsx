import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, Reorder, motion } from 'motion/react';
import type { LibraryItem } from '../lib/types';
import { STATUS_LABEL } from '../lib/types';
import { Cover } from '../components/Cover';
import { I } from '../components/Icons';
import { ItemEditor } from '../components/ItemEditor';
import { NewShelf, ShelfControls } from '../components/ShelfManager';
import { Uploads } from '../components/Uploads';
import { SORT_LABEL, progressOf, type LibraryView, type SortId, type ViewId } from '../pages/useLibraryView';
import { LibraryCard } from './LibraryCard';
import { SectionHead, TiltCover } from './bits';
import { hash } from '../lib/util';

const SPINE_COLORS = ['#F2EADB', '#FF4D2E', '#4255FF', '#2F4A3A', '#E8B04B', '#7A2E2E', '#C8F560', '#17130F', '#FF9EC4', '#D9CDB6'];
const INK_ON = new Set(['#F2EADB', '#E8B04B', '#C8F560', '#FF9EC4', '#D9CDB6']);

function Spine({ item, onOpen, shelfColor, draggable }: { item: LibraryItem; onOpen: () => void; shelfColor?: string; draggable: boolean }) {
  const h = hash(item.title + item.id);
  const bg = SPINE_COLORS[h % SPINE_COLORS.length];
  const height = 74 + (h % 24); // % of shelf height
  const width = 38 + ((h >> 3) % 26) + Math.min(24, (item.totalPages || 0) / 30);
  const dragged = useRef(false);
  const pct = progressOf(item);
  return (
    <Reorder.Item
      value={item}
      className="spine"
      dragListener={draggable}
      style={{ '--bg': bg, '--fg': INK_ON.has(bg) ? '#17130F' : '#F2EADB', '--h': `${height}%`, width } as CSSProperties}
      onDragStart={() => { dragged.current = true; }}
      onPointerDown={() => { dragged.current = false; }}
      whileDrag={{ y: -24, rotate: -4, zIndex: 20, boxShadow: '0 30px 40px -10px rgba(0,0,0,.6)' }}
      whileHover={{ y: -14 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
    >
      <button
        className="spine-btn"
        onClick={() => !dragged.current && onOpen()}
        aria-label={`${item.title} — ${STATUS_LABEL[item.status]}. Open card.`}
      >
        <span className="spine-band" style={shelfColor ? { background: shelfColor } : undefined} />
        <span className="spine-title">{item.title}</span>
        <span className="spine-author">{item.author.split(/[ ,]/).filter(Boolean).pop()}</span>
        {item.status === 'finished' && <span className="spine-done" aria-hidden>✓</span>}
      </button>
      {item.status === 'reading' && <span className="spine-ribbon" style={{ height: `${18 + pct * 40}%` }} aria-hidden />}
      <span className="spine-peek" aria-hidden><Cover src={item.coverUrl} title={item.title} author={item.author} size="M" /></span>
    </Reorder.Item>
  );
}

export function ImmersiveLibrary({ v }: { v: LibraryView }) {
  const { lib } = v;
  const [order, setOrder] = useState(v.items);
  const [layout, setLayout] = useState<'spines' | 'covers'>(() => (localStorage.getItem('shelflife:liblayout') as 'covers') || 'spines');
  useEffect(() => setOrder(v.items), [v.items]);
  useEffect(() => localStorage.setItem('shelflife:liblayout', layout), [layout]);
  // Esc closes the index card.
  const cardOpen = !!v.openItem;
  const closeCard = v.open;
  useEffect(() => {
    if (!cardOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeCard(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardOpen, closeCard]);

  // Commit a new spine order once, when a drag ends.
  const orderRef = useRef(order);
  orderRef.current = order;
  useEffect(() => {
    const up = () => {
      const ids = orderRef.current.map((i) => i.id);
      if (v.canReorder && ids.join() !== v.items.map((i) => i.id).join()) v.lib.reorder(ids);
    };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [v]);

  const tabs: [ViewId, string, string, number | undefined][] = [
    ['all', 'Everything', '#D9CDB6', v.counts.all],
    ['reading', 'Reading', '#C8F560', v.counts.reading],
    ['want', 'Wishlist', '#FF9EC4', v.counts.want],
    ['finished', 'Finished', '#E8B04B', v.counts.finished],
    ['uploads', 'Drafts & gifts', '#8C8273', undefined],
    ...lib.shelves.map((s) => [`shelf-${s.id}`, s.name, s.color, s.count] as [ViewId, string, string, number]),
  ];
  const shelfColor = (id: number | null) => lib.shelves.find((s) => s.id === id)?.color;
  const current = tabs.find(([id]) => id === v.view);

  return (
    <div className="i-library">
      <div className="i-lib-top">
        <SectionHead no="04" kicker="Archive" title={<>Your <em>archive.</em></>}>
          <p className="i-sec-lede">Every list here is yours to arrange. Drag spines to reorder, pull one out to annotate it, file it on a shelf.</p>
        </SectionHead>
        <motion.div className="i-lib-card" initial={{ opacity: 0, rotate: 6, y: 40 }} animate={{ opacity: 1, rotate: 2, y: 0 }} transition={{ type: 'spring', stiffness: 120, damping: 16, delay: 0.2 }}>
          <LibraryCard />
        </motion.div>
      </div>

      <div className="ftabs" role="tablist" aria-label="Lists">
        {tabs.map(([id, label, color, n], i) => (
          <button key={id} role="tab" aria-selected={v.view === id} className={`ftab ${v.view === id ? 'on' : ''}`}
            style={{ '--t': color, zIndex: v.view === id ? 40 : tabs.length - i } as CSSProperties} onClick={() => v.setView(id)}>
            {label}{n !== undefined && <em>{n}</em>}
          </button>
        ))}
        <div className="ftab-new"><NewShelf compact onCreated={(s) => v.setView(`shelf-${s.id}`)} /></div>
      </div>

      <div className="drawer" style={{ '--t': current?.[2] || '#D9CDB6' } as CSSProperties}>
        {v.view === 'uploads' ? (
          <div className="drawer-inner">
            <h3 className="drawer-title">Books you’ve given <em>— public and private</em></h3>
            <Uploads books={v.uploads} onChange={v.setUploads} />
            <Link className="i-btn" to="/give">Give another →</Link>
          </div>
        ) : (
          <div className="drawer-inner">
            <div className="drawer-tools">
              <div className="typewriter">
                <I.Search width={16} height={16} />
                <input type="search" value={v.query} onChange={(e) => v.setQuery(e.target.value)} placeholder="search this list…" aria-label="Search this list" />
              </div>
              <label className="i-select">
                <span>order</span>
                <select value={v.sort} onChange={(e) => v.setSort(e.target.value as SortId)}>
                  {(Object.keys(SORT_LABEL) as SortId[]).map((s) => <option key={s} value={s}>{SORT_LABEL[s]}</option>)}
                </select>
              </label>
              <div className="i-seg" role="radiogroup" aria-label="Layout">
                <button role="radio" aria-checked={layout === 'spines'} className={layout === 'spines' ? 'on' : ''} onClick={() => setLayout('spines')}>spines</button>
                <button role="radio" aria-checked={layout === 'covers'} className={layout === 'covers' ? 'on' : ''} onClick={() => setLayout('covers')}>covers</button>
              </div>
              {v.shelf && <ShelfControls shelf={v.shelf} onDeleted={() => v.setView('all')} />}
            </div>

            {v.items.length === 0 ? (
              <div className="i-empty">
                <p>{v.query ? 'No spines match.' : 'An empty shelf. Lovely, in its way.'}</p>
                {!v.query && <Link to="/" className="i-btn">Find something to put here →</Link>}
              </div>
            ) : layout === 'spines' ? (
              <div className="bookcase">
                <Reorder.Group
                  axis="x"
                  values={order}
                  onReorder={setOrder}
                  className="shelf-row"
                  as="div"
                >
                  {order.map((item) => (
                    <Spine key={item.id} item={item} onOpen={() => v.open(item.id)} shelfColor={shelfColor(item.shelfId)} draggable={v.canReorder} />
                  ))}
                </Reorder.Group>
                <div className="shelf-ledge" aria-hidden />
                <p className="bookcase-hint">
                  {v.canReorder ? 'drag spines to reorder · click one to pull it out' : `sorted by ${SORT_LABEL[v.sort].toLowerCase()} — choose “my order” to drag`}
                </p>
              </div>
            ) : (
              <div className="cover-wall">
                {v.items.map((item) => (
                  <div key={item.id} className="cover-wall-item">
                    <TiltCover to={`?${new URLSearchParams({ ...(v.view !== 'all' ? { view: v.view } : {}), item: String(item.id) })}`} src={item.coverUrl} title={item.title} author={item.author} size="M" />
                    <span className={`wall-status s-${item.status}`}>{STATUS_LABEL[item.status]}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {v.openItem && (
          <motion.div className="modal-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => v.open(null)}>
            <motion.div
              className="index-card"
              role="dialog"
              aria-label={`Card for ${v.openItem.title}`}
              onClick={(e) => e.stopPropagation()}
              initial={{ y: 120, rotate: -6, opacity: 0 }}
              animate={{ y: 0, rotate: -1, opacity: 1 }}
              exit={{ y: 80, rotate: 4, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 200, damping: 22 }}
            >
              <div className="index-card-head">
                <Cover src={v.openItem.coverUrl} title={v.openItem.title} author={v.openItem.author} size="M" />
                <div>
                  <span className="i-sec-kicker"><span>(card)</span> {v.openItem.kind === 'local' ? 'from the room' : 'from the open stacks'}</span>
                  <h3>{v.openItem.title}</h3>
                  <p>{v.openItem.author}</p>
                </div>
                <button className="icon-btn index-close" onClick={() => v.open(null)} aria-label="Close"><I.Close /></button>
              </div>
              <ItemEditor item={v.openItem} onClose={() => v.open(null)} onNudge={(d) => v.nudge(v.openItem!.id, d)} canNudge={v.canReorder} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
