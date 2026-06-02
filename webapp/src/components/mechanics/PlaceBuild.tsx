import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import s from './Mechanics.module.css';
import type { PlaceBuildGoal, Tree } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';
import { stripSyntheticAncestors, treeEqual } from '../../lib/tree';
import { usePointerDrag, type DragHit } from '../../lib/usePointerDrag';

type Props = {
  prompt?: string;
  input: Tree;
  goal: PlaceBuildGoal;
  onCorrect: () => void;
  /** Fired once per FAILED Check-button press so the difficulty system
   *  records this card as a wrong attempt. Auto-success on a matching
   *  tree does NOT fire onWrong. */
  onWrong?: () => void;
};

/** After this many wrong Check presses, the mechanic reveals the
 *  expected tree and resolves the card so the user can move on. */
const REVEAL_AFTER_WRONG = 3;

/**
 * place-build: the user constructs the output tree from scratch using the
 * SAME canonical Outline component the rest of the app renders. The previous
 * implementation rendered a bespoke "drop next item" zone with a flat list of
 * placed pills; that diverged visually from the input outline above it, and
 * couldn't express the actual tree shape for the goal (especially `graft`,
 * which puts each item on its own branch).
 *
 * Mechanic:
 *   - Input outline above — pills are draggable. Drag one out, it disappears
 *     from the input (it's been placed).
 *   - Built tree below — interactive Outline with reorder / indent and
 *     drag-to-trash delete gestures, plus a `+` footer to add empty branches. Drop input pills onto
 *     a branch to fill it.
 *   - Drag an in-tree pill onto another branch to move it.
 *   - Drag an in-tree pill back onto the input outline to return it.
 *
 * Validation: each tree mutation runs `treeEqual(built, expected)` where the
 * expected tree is derived from the goal (graft / reverse / flatten). On
 * match the panel locks and `onCorrect` fires.
 */

const GOAL_FB: Record<
  PlaceBuildGoal,
  { successFb: string; orderFb: string; sectionLabel: string }
> = {
  graft: {
    sectionLabel: 'Build the output — one item per branch, in input order',
    successFb:
      "Correct — each item now lives in its own branch, in the original order. That's graft.",
    orderFb:
      "All items placed, but it doesn't match graft. Graft keeps the original sequence: first item on the first new branch, then the next, and so on.",
  },
  reverse: {
    sectionLabel: 'Build the output — single branch, items in reverse order',
    successFb:
      "Correct — one branch, items end-to-end in reverse of the input. That's reverse.",
    orderFb:
      "All items placed, but the order isn't reversed. Reverse flips the whole sequence end-to-end.",
  },
  flatten: {
    sectionLabel:
      'Build the output — every item into a single branch, in branch order',
    successFb:
      'Correct — every item from every input branch lands on a single output branch, in order.',
    orderFb:
      "All items placed, but it doesn't match flatten. Flatten walks the input branches top-to-bottom; within each branch, items keep their order.",
  },
};

const INPUT_ZONE_CLASS = 'gh-input-zone';

/** Derive the target tree for the given goal. */
function expectedTreeFor(goal: PlaceBuildGoal, input: Tree): Tree {
  const items = Object.values(input).flat();
  if (goal === 'graft') {
    const t: Tree = {};
    items.forEach((it, i) => {
      t['{0;' + i + '}'] = [it];
    });
    return t;
  }
  if (goal === 'reverse') return { '{0}': [...items].reverse() };
  return { '{0}': items };
}

export default function PlaceBuild({ prompt, input, goal, onCorrect, onWrong }: Props) {
  const labels = GOAL_FB[goal];
  const sourceItems = useMemo(() => Object.values(input).flat(), [input]);
  const expected = useMemo(() => expectedTreeFor(goal, input), [goal, input]);

  // The user's evolving tree. Starts empty — Outline renders just its `+`
  // footer until the user adds a branch (or drops an item, which fails until
  // there is a branch to drop INTO — same as NodeGraph's BuildVariant).
  const [built, setBuilt] = useState<Tree>({});
  const [fb, setFb] = useState<FeedbackState>(null);
  const [locked, setLocked] = useState(false);
  // Counts FAILED Check-button presses. Auto-success bypasses this. When
  // it reaches REVEAL_AFTER_WRONG, the expected tree is shown and the
  // card resolves so the user isn't stuck.
  const [wrongChecks, setWrongChecks] = useState(0);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverClass, setHoverClass] = useState<string | null>(null);
  const [deleteZone, setDeleteZone] = useState({ active: false, over: false });
  const updateDeleteZone = useCallback((next: { active: boolean; over: boolean }) => {
    setDeleteZone((prev) =>
      prev.active === next.active && prev.over === next.over ? prev : next,
    );
  }, []);
  const cardRef = useRef<HTMLDivElement>(null);

  // Flatten the built tree's items so we can compute "what's still in input"
  // (the tray) without iterating the tree every render.
  const placed = useMemo(() => {
    const set = new Set<string>();
    for (const items of Object.values(built)) for (const it of items) set.add(it);
    return set;
  }, [built]);

  // Re-render the input outline with only the still-unplaced pills, keeping
  // the source's original branch shape so the panel still LOOKS like the
  // input outline — just with consumed pills missing.
  const inputTrayTree: Tree = useMemo(() => {
    const t: Tree = {};
    for (const [path, items] of Object.entries(input)) {
      t[path] = items.filter((it) => !placed.has(it));
    }
    return t;
  }, [input, placed]);

  // Drop-targets for the built outline: one id per branch path. The `+`
  // footer-added empty branches still get an id because we key off the
  // built tree's paths. Outline renders the dashed drop slot for branches
  // with no items, and inlines a slot on the items row for branches with
  // items — both surfaces are pointer-hittable.
  const dropTargets = useMemo<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    for (const p of Object.keys(built)) {
      m[p] = 'pb-slot-' + p.replace(/[^\w]/g, '_');
    }
    return m;
  }, [built]);
  const idToPath = useMemo(() => {
    const m: Record<string, string> = {};
    for (const [p, id] of Object.entries(dropTargets)) m[id] = p;
    return m;
  }, [dropTargets]);

  // Silent-on-fail auto-check: every gesture re-runs treeEqual; on a
  // match we lock + congratulate + fire onCorrect (this is the "you got
  // it right by tinkering" path). Anything else stays quiet — explicit
  // wrong-attempt feedback comes from the Check button below.
  const checkComplete = useCallback(
    (next: Tree) => {
      const normalized = stripSyntheticAncestors(next);
      if (treeEqual(normalized, expected)) {
        setLocked(true);
        setFb({ kind: 'ok', text: labels.successFb });
        onCorrect();
        return;
      }
      setFb(null);
    },
    [expected, labels, onCorrect],
  );

  // Explicit "Am I right?" check. Disabled until every input pill is
  // placed somewhere — matching TapItems' button affordance. After
  // REVEAL_AFTER_WRONG failed presses the expected tree is revealed and
  // the card resolves (firstTry is already false via onWrong fires).
  const allPlaced = useMemo(
    () =>
      sourceItems.every((it) => {
        for (const items of Object.values(built)) if (items.includes(it)) return true;
        return false;
      }),
    [built, sourceItems],
  );

  const onCheck = useCallback(() => {
    if (locked) return;
    const normalized = stripSyntheticAncestors(built);
    if (treeEqual(normalized, expected)) {
      setLocked(true);
      setFb({ kind: 'ok', text: labels.successFb });
      onCorrect();
      return;
    }
    const next = wrongChecks + 1;
    setWrongChecks(next);
    onWrong?.();
    if (next >= REVEAL_AFTER_WRONG) {
      // Reveal: replace the user's work with the expected tree, lock
      // the card, mark it solved so the standard "Next card" affordance
      // surfaces. firstTry is already false from the prior onWrong calls.
      setBuilt(expected);
      setLocked(true);
      setFb({
        kind: 'bad',
        text:
          "Out of tries — here's the correct answer. " + labels.orderFb,
      });
      onCorrect();
    } else {
      const tries = REVEAL_AFTER_WRONG - next;
      setFb({
        kind: 'bad',
        text: `Not quite — ${labels.orderFb} (${tries} ${tries === 1 ? 'try' : 'tries'} left)`,
      });
    }
  }, [built, expected, labels, locked, onCorrect, onWrong, wrongChecks]);

  // Drag-source provenance — mirrors NodeGraph BuildVariant. Pointerdown on
  // an in-tree pill stashes its (path, index). On drop, the handler removes
  // from the source branch first, then appends at the target.
  const dragSrcRef = useRef<{ path: string; index: number } | null>(null);

  const handleDrop = useCallback(
    (hit: DragHit, item: string) => {
      setHoverId(null);
      setHoverClass(null);
      const src = dragSrcRef.current;
      dragSrcRef.current = null;

      // Drop onto a branch — append (and remove from source branch if the
      // pill was already in the tree).
      if (hit.dropId) {
        const path = idToPath[hit.dropId];
        if (!path) return;
        setBuilt((prev) => {
          const next: Tree = {};
          for (const [p, items] of Object.entries(prev)) next[p] = [...items];
          if (src && next[src.path]) {
            next[src.path] = next[src.path].filter((_, i) => i !== src.index);
          }
          next[path] = [...(next[path] || []), item];
          queueMicrotask(() => checkComplete(next));
          return next;
        });
        return;
      }

      // Drop onto the input outline area — return an in-tree pill to the
      // input. Tray-side pills (no src) ignore this — they're already in
      // the input.
      if (src && hit.hitClass === INPUT_ZONE_CLASS) {
        setBuilt((prev) => {
          const next: Tree = {};
          for (const [p, items] of Object.entries(prev)) next[p] = [...items];
          if (next[src.path]) {
            next[src.path] = next[src.path].filter((_, i) => i !== src.index);
          }
          queueMicrotask(() => checkComplete(next));
          return next;
        });
      }
    },
    [idToPath, checkComplete],
  );

  const drag = usePointerDrag({
    zoneClasses: [INPUT_ZONE_CLASS],
    onHover: (hit) => {
      setHoverId(hit.dropId || null);
      setHoverClass(hit.hitClass || null);
    },
    onDrop: handleDrop,
  });

  // Apply hover highlight to drop-target elements via direct DOM. ReactDOM
  // doesn't re-render fast enough to follow the pointer smoothly.
  useEffect(() => {
    if (!cardRef.current) return;
    const all = cardRef.current.querySelectorAll<HTMLElement>('[data-drop-id]');
    all.forEach((el) => {
      el.classList.toggle('over', el.getAttribute('data-drop-id') === hoverId);
    });
    const zone = cardRef.current.querySelector<HTMLElement>('.' + INPUT_ZONE_CLASS);
    if (zone) {
      zone.classList.toggle('over', hoverClass === INPUT_ZONE_CLASS && !!dragSrcRef.current);
    }
  }, [hoverId, hoverClass]);

  // Path-label edits (reorder / indent / drag-to-trash delete) can also reach the
  // expected tree on their own; revalidate after each tree mutation so success
  // fires for those gestures too.
  const onTreeChange = useCallback(
    (next: Tree) => {
      setBuilt(next);
      queueMicrotask(() => checkComplete(next));
    },
    [checkComplete],
  );

  const onInputPillPointerDown = (e: React.PointerEvent<HTMLElement>, item: string) => {
    if (locked) return;
    dragSrcRef.current = null;
    drag.onPointerDown(e, item);
  };

  const onTreePillPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    item: string,
    path: string,
    index: number,
  ) => {
    if (locked) return;
    dragSrcRef.current = { path, index };
    drag.onPointerDown(e, item);
  };

  return (
    <div ref={cardRef}>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      <div className={s.sectionLabel}>Input (drag from here)</div>
      <div className={INPUT_ZONE_CLASS}>
        <Outline
          tree={inputTrayTree}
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
      <div className={s.sectionLabel}>{labels.sectionLabel}</div>
      <div className={s.buildOutputWrap}>
        <Outline
          tree={built}
          dropTargets={dropTargets}
          pillProps={(path, item, index) =>
            locked
              ? {}
              : {
                  className: 'gh-pill drag',
                  'data-drop-id': dropTargets[path],
                  'data-drop-path': path,
                  onPointerDown: (e: React.PointerEvent<HTMLElement>) =>
                    onTreePillPointerDown(e, item, path, index),
                  onPointerMove: drag.onPointerMove,
                  onPointerUp: drag.onPointerUp,
                  onPointerCancel: drag.onPointerCancel,
                }
          }
          interactive={
            locked
              ? undefined
              : {
                  onTreeChange,
                  allowAddBranch: true,
                  allowDelete: true,
                  allowReorder: true,
                  deleteZoneSelector: '[data-placebuild-delete-zone="1"]',
                  onDeleteZoneDrag: updateDeleteZone,
                }
          }
        />
        <div
          className={
            s.buildDeleteZone +
            (deleteZone.active ? ' ' + s.buildDeleteZoneActive : '') +
            (deleteZone.over ? ' ' + s.buildDeleteZoneOver : '')
          }
          data-placebuild-delete-zone="1"
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 7h16" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
            <path d="M6 7l1 13h10l1-13" />
            <path d="M9 7V4h6v3" />
          </svg>
        </div>
      </div>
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
