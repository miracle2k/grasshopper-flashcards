import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import s from './Mechanics.module.css';
import type { PlaceBranch, Tree } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';
import { usePointerDrag, type DragHit } from '../../lib/usePointerDrag';

type Props = {
  prompt?: string;
  input: Tree;
  branches: PlaceBranch[];
  hint?: string;
  onCorrect: () => void;
};

/**
 * place-items: input tree's pills are draggable. Drop them into the pre-built
 * empty target branches. Validated on every drop — once every input pill is
 * placed AND every branch has exactly its expected items in order, we win.
 */
export default function PlaceItems({ prompt, input, branches, hint, onCorrect }: Props) {
  // Source items, flattened in input order. Each is consumed exactly once.
  const sourceItems = useMemo(() => Object.values(input).flat(), [input]);

  // State: which source items still in tray, plus what's in each drop slot.
  const [tray, setTray] = useState<string[]>(sourceItems);
  const [placed, setPlaced] = useState<Record<string, string[]>>(() => {
    const init: Record<string, string[]> = {};
    for (const b of branches) init[b.path] = [];
    return init;
  });
  const [fb, setFb] = useState<FeedbackState>(null);
  const [locked, setLocked] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const dropTargets = useMemo(() => {
    const m: Record<string, string> = {};
    for (const b of branches) m[b.path] = 'slot-' + b.path.replace(/[^\w]/g, '_');
    return m;
  }, [branches]);
  const idToPath = useMemo(() => {
    const m: Record<string, string> = {};
    for (const [path, id] of Object.entries(dropTargets)) m[id] = path;
    return m;
  }, [dropTargets]);

  const check = useCallback(
    (next: Record<string, string[]>, nextTray: string[]) => {
      if (nextTray.length > 0) {
        setFb(null);
        return;
      }
      let ok = true;
      for (const b of branches) {
        if (next[b.path].join(',') !== b.expect.join(',')) {
          ok = false;
          break;
        }
      }
      if (ok) {
        setLocked(true);
        setFb({ kind: 'ok', text: 'Correct — every item lands in the branch its rule predicts.' });
        onCorrect();
      } else {
        setFb({
          kind: 'bad',
          text: 'All placed, but the arrangement doesn\'t match. Drag items back to the input and try again.',
        });
      }
    },
    [branches, onCorrect],
  );

  const handleDrop = useCallback(
    (hit: DragHit, item: string) => {
      setHoverId(null);
      if (!hit.dropId) return;
      const targetPath = idToPath[hit.dropId];
      if (!targetPath) return;
      setPlaced((prev) => {
        const next: Record<string, string[]> = {};
        for (const p of Object.keys(prev)) {
          // remove the item from any other slot first
          next[p] = prev[p].filter((x) => x !== item);
        }
        next[targetPath] = [...next[targetPath], item];
        // recompute tray: source minus all-placed
        const allPlaced = new Set(Object.values(next).flat());
        const newTray = sourceItems.filter((it) => !allPlaced.has(it));
        setTray(newTray);
        // defer check until state settles
        queueMicrotask(() => check(next, newTray));
        return next;
      });
    },
    [check, idToPath, sourceItems],
  );

  const drag = usePointerDrag({
    onHover: (hit) => setHoverId(hit.dropId || null),
    onDrop: handleDrop,
  });

  // Apply hover highlight to drop targets via direct DOM manipulation —
  // ReactDOM doesn't re-render fast enough for smooth pointer-following.
  // We toggle .over on the matching drop element from the card root.
  useHoverHighlight(cardRef, hoverId);

  // Build the "placed" tree for the output outline, including empty branches.
  const placedTree: Tree = useMemo(() => {
    const t: Tree = {};
    for (const b of branches) t[b.path] = placed[b.path];
    return t;
  }, [branches, placed]);

  // Build the "tray" tree (just the input minus what's been placed).
  const trayTree: Tree = useMemo(() => {
    const t: Tree = {};
    // We preserve original branch structure of the input so the source still
    // looks recognisable as the input outline, with consumed pills missing.
    for (const [path, items] of Object.entries(input)) {
      t[path] = items.filter((it) => tray.includes(it));
    }
    return t;
  }, [input, tray]);

  return (
    <div ref={cardRef}>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      <div className={s.sectionLabel}>Input (drag from here)</div>
      <Outline
        tree={trayTree}
        pillProps={(_path, item) =>
          locked
            ? {}
            : {
                className: 'gh-pill drag',
                onPointerDown: (e: React.PointerEvent<HTMLElement>) => drag.onPointerDown(e, item),
                onPointerMove: drag.onPointerMove,
                onPointerUp: drag.onPointerUp,
                onPointerCancel: drag.onPointerCancel,
              }
        }
      />
      <div className={s.arrowDown}>↓</div>
      <div className={s.sectionLabel}>After this node</div>
      <Outline
        tree={placedTree}
        dropTargets={dropTargets}
        pillProps={(_path, item) =>
          locked
            ? {}
            : {
                className: 'gh-pill drag',
                onPointerDown: (e: React.PointerEvent<HTMLElement>) => drag.onPointerDown(e, item),
                onPointerMove: drag.onPointerMove,
                onPointerUp: drag.onPointerUp,
                onPointerCancel: drag.onPointerCancel,
              }
        }
      />
      {hint && <div className={s.hint}>Hint — {hint}</div>}
      <Feedback value={fb} />
    </div>
  );
}

// imperatively keep the .over class on the right slot — avoids a re-render
// for every pixel of pointer motion.
function useHoverHighlight(ref: React.RefObject<HTMLElement>, dropId: string | null) {
  useEffect(() => {
    if (!ref.current) return;
    const all = ref.current.querySelectorAll<HTMLElement>('[data-drop-id]');
    all.forEach((el) => {
      el.classList.toggle('over', el.getAttribute('data-drop-id') === dropId);
    });
  }, [ref, dropId]);
}
