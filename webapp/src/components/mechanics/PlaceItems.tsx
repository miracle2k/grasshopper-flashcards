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
  onCorrect: () => void;
  /** Fired once per FAILED Check-button press so the difficulty system
   *  records this card as a wrong attempt. */
  onWrong?: () => void;
};

const REVEAL_AFTER_WRONG = 3;

/**
 * place-items: the input tree's pills are draggable; drop them into the
 * pre-built empty target branches. Both the input and the target are
 * rendered through the canonical `<Outline>` component (target uses
 * `dropTargets` to expose a slot on each branch). Validation runs on every
 * drop — once every input pill is placed AND every branch holds exactly
 * its expected items in order, we win.
 *
 * Drag-back semantics: drop an already-placed pill on the input outline to
 * return it. Drop it on a different target branch to move it. Mirrors the
 * gesture vocabulary in PlaceBuild and NodeGraph's BuildVariant.
 */

const INPUT_ZONE_CLASS = 'gh-input-zone';

export default function PlaceItems({ prompt, input, branches, onCorrect, onWrong }: Props) {
  // Source items, flattened in input order. Each is consumed exactly once.
  const sourceItems = useMemo(() => Object.values(input).flat(), [input]);

  const [placed, setPlaced] = useState<Record<string, string[]>>(() => {
    const init: Record<string, string[]> = {};
    for (const b of branches) init[b.path] = [];
    return init;
  });
  const [fb, setFb] = useState<FeedbackState>(null);
  const [locked, setLocked] = useState(false);
  const [wrongChecks, setWrongChecks] = useState(0);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverClass, setHoverClass] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const dropTargets = useMemo(() => {
    const m: Record<string, string> = {};
    for (const b of branches) m[b.path] = 'pi-slot-' + b.path.replace(/[^\w]/g, '_');
    return m;
  }, [branches]);
  const idToPath = useMemo(() => {
    const m: Record<string, string> = {};
    for (const [path, id] of Object.entries(dropTargets)) m[id] = path;
    return m;
  }, [dropTargets]);

  const tray = useMemo(() => {
    const allPlaced = new Set<string>();
    for (const items of Object.values(placed)) for (const it of items) allPlaced.add(it);
    return sourceItems.filter((it) => !allPlaced.has(it));
  }, [placed, sourceItems]);

  // Silent-on-fail auto-check: success on match (lock + onCorrect).
  // Wrong-attempt feedback comes only from the explicit Check button.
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
        // Stay quiet on automatic re-check; the Check button handles
        // "not yet" feedback explicitly.
        setFb(null);
      }
    },
    [branches, onCorrect],
  );

  const allPlaced = tray.length === 0;

  const onCheck = useCallback(() => {
    if (locked) return;
    let ok = true;
    for (const b of branches) {
      if (placed[b.path].join(',') !== b.expect.join(',')) {
        ok = false;
        break;
      }
    }
    if (ok) {
      setLocked(true);
      setFb({ kind: 'ok', text: 'Correct — every item lands in the branch its rule predicts.' });
      onCorrect();
      return;
    }
    const next = wrongChecks + 1;
    setWrongChecks(next);
    onWrong?.();
    if (next >= REVEAL_AFTER_WRONG) {
      // Reveal: snap every item into the correct branch and lock.
      const revealed: Record<string, string[]> = {};
      for (const b of branches) revealed[b.path] = [...b.expect];
      setPlaced(revealed);
      setLocked(true);
      setFb({
        kind: 'bad',
        text: "Out of tries — here's the correct arrangement.",
      });
      onCorrect();
    } else {
      const tries = REVEAL_AFTER_WRONG - next;
      setFb({
        kind: 'bad',
        text: `Not quite — drag items back to the input and try again. (${tries} ${tries === 1 ? 'try' : 'tries'} left)`,
      });
    }
  }, [branches, locked, onCorrect, onWrong, placed, wrongChecks]);

  // Track whether the drag is from a placed pill (so we can also support
  // drop-onto-input to return it). Tray-side pills don't need provenance —
  // dropping them off-target is a no-op already.
  const dragFromPlacedRef = useRef(false);

  const handleDrop = useCallback(
    (hit: DragHit, item: string) => {
      setHoverId(null);
      setHoverClass(null);
      const fromPlaced = dragFromPlacedRef.current;
      dragFromPlacedRef.current = false;

      if (hit.dropId) {
        const targetPath = idToPath[hit.dropId];
        if (!targetPath) return;
        setPlaced((prev) => {
          const next: Record<string, string[]> = {};
          for (const p of Object.keys(prev)) next[p] = prev[p].filter((x) => x !== item);
          next[targetPath] = [...next[targetPath], item];
          const allPlaced = new Set(Object.values(next).flat());
          const newTray = sourceItems.filter((it) => !allPlaced.has(it));
          queueMicrotask(() => check(next, newTray));
          return next;
        });
        return;
      }

      // Drop on the input outline area — return the pill to the input.
      // Only applies to drags that originated from a placed pill (tray-side
      // pills are already in the input).
      if (fromPlaced && hit.hitClass === INPUT_ZONE_CLASS) {
        setPlaced((prev) => {
          const next: Record<string, string[]> = {};
          for (const p of Object.keys(prev)) next[p] = prev[p].filter((x) => x !== item);
          const allPlaced = new Set(Object.values(next).flat());
          const newTray = sourceItems.filter((it) => !allPlaced.has(it));
          queueMicrotask(() => check(next, newTray));
          return next;
        });
      }
    },
    [check, idToPath, sourceItems],
  );

  const drag = usePointerDrag({
    zoneClasses: [INPUT_ZONE_CLASS],
    onHover: (hit) => {
      setHoverId(hit.dropId || null);
      setHoverClass(hit.hitClass || null);
    },
    onDrop: handleDrop,
  });

  // Hover highlight via direct DOM — ReactDOM can't keep up with a smooth
  // pointer follow if we route every move through state.
  useEffect(() => {
    if (!cardRef.current) return;
    const all = cardRef.current.querySelectorAll<HTMLElement>('[data-drop-id]');
    all.forEach((el) => {
      el.classList.toggle('over', el.getAttribute('data-drop-id') === hoverId);
    });
    const zone = cardRef.current.querySelector<HTMLElement>('.' + INPUT_ZONE_CLASS);
    if (zone) {
      zone.classList.toggle(
        'over',
        hoverClass === INPUT_ZONE_CLASS && dragFromPlacedRef.current,
      );
    }
  }, [hoverId, hoverClass]);

  // Render the target as the canonical outline, preserving the pre-built
  // branch shape so the user sees what they're filling in.
  const placedTree: Tree = useMemo(() => {
    const t: Tree = {};
    for (const b of branches) t[b.path] = placed[b.path];
    return t;
  }, [branches, placed]);

  // Render the input outline preserving its original branch shape so the
  // source still looks recognisable, just with consumed pills missing.
  const trayTree: Tree = useMemo(() => {
    const t: Tree = {};
    for (const [path, items] of Object.entries(input)) {
      t[path] = items.filter((it) => tray.includes(it));
    }
    return t;
  }, [input, tray]);

  const onInputPillPointerDown = (e: React.PointerEvent<HTMLElement>, item: string) => {
    if (locked) return;
    dragFromPlacedRef.current = false;
    drag.onPointerDown(e, item);
  };

  const onTargetPillPointerDown = (e: React.PointerEvent<HTMLElement>, item: string) => {
    if (locked) return;
    dragFromPlacedRef.current = true;
    drag.onPointerDown(e, item);
  };

  return (
    <div ref={cardRef}>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      <div className={s.sectionLabel}>Input (drag from here)</div>
      <div className={INPUT_ZONE_CLASS}>
        <Outline
          tree={trayTree}
          pillProps={(_path, item) =>
            locked
              ? {}
              : {
                  className: 'gh-pill drag',
                  onPointerDown: (e: React.PointerEvent<HTMLElement>) =>
                    onInputPillPointerDown(e, item),
                  onPointerMove: drag.onPointerMove,
                  onPointerUp: drag.onPointerUp,
                  onPointerCancel: drag.onPointerCancel,
                }
          }
        />
      </div>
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
                onPointerDown: (e: React.PointerEvent<HTMLElement>) =>
                  onTargetPillPointerDown(e, item),
                onPointerMove: drag.onPointerMove,
                onPointerUp: drag.onPointerUp,
                onPointerCancel: drag.onPointerCancel,
              }
        }
      />
      {!locked && (
        <button
          type="button"
          className={s.checkBtn}
          onClick={onCheck}
          disabled={!allPlaced}
        >
          Check answer
        </button>
      )}
      <Feedback value={fb} />
    </div>
  );
}
