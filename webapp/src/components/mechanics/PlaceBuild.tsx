import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import s from './Mechanics.module.css';
import type { PlaceBuildGoal, Tree } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';
import { usePointerDrag, type DragHit } from '../../lib/usePointerDrag';

type Props = {
  prompt?: string;
  input: Tree;
  goal: PlaceBuildGoal;
  hint?: string;
  onCorrect: () => void;
};

const GOAL_LABELS: Record<
  PlaceBuildGoal,
  { out: string; zone: string; successFb: string; orderFb: string }
> = {
  graft: {
    out: 'Build the output (one item per branch, in input order)',
    zone: '+ drop next item — graft puts it in its own new branch',
    successFb: "Correct — each item now lives in its own branch, in the original order. That's graft.",
    orderFb:
      "All items placed, but the order doesn't match graft. Graft keeps the original sequence: first item → first new branch.",
  },
  reverse: {
    out: 'Build the output (single branch, items in reverse order)',
    zone: '+ drop next item — reverse keeps one branch with the input flipped',
    successFb: "Correct — one branch, items end-to-end in reverse of the input. That's reverse.",
    orderFb:
      "All items placed, but the order isn't reversed. Reverse flips the whole sequence.",
  },
  flatten: {
    out: 'Build the output (drop everything into one branch, in branch order)',
    zone: '+ drop next item — flatten merges every item into one branch',
    successFb:
      'Correct — every item from every input branch lands on a single output branch, in order.',
    orderFb:
      "All items placed, but the order doesn't match flatten. Flatten walks branches in order, concatenating their items.",
  },
};

const ZONE_CLASS = 'gh-new-zone';

export default function PlaceBuild({ prompt, input, goal, hint, onCorrect }: Props) {
  const labels = GOAL_LABELS[goal];

  const sourceItems = useMemo(() => Object.values(input).flat(), [input]);
  const expected = useMemo(() => {
    if (goal === 'reverse') return [...sourceItems].reverse();
    return [...sourceItems];
  }, [goal, sourceItems]);

  const [placed, setPlaced] = useState<string[]>([]);
  const [fb, setFb] = useState<FeedbackState>(null);
  const [locked, setLocked] = useState(false);
  const [zoneHot, setZoneHot] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const tray = useMemo(
    () => sourceItems.filter((it) => !placed.includes(it)),
    [sourceItems, placed],
  );

  const trayTree: Tree = useMemo(() => {
    const t: Tree = {};
    for (const [path, items] of Object.entries(input)) {
      t[path] = items.filter((it) => !placed.includes(it));
    }
    return t;
  }, [input, placed]);

  const builtTree: Tree = useMemo(() => {
    if (placed.length === 0) return {};
    if (goal === 'graft') {
      const t: Tree = {};
      placed.forEach((it, i) => {
        t['{0;' + i + '}'] = [it];
      });
      return t;
    }
    return { '{0}': [...placed] };
  }, [placed, goal]);

  const check = useCallback(
    (next: string[]) => {
      if (next.length !== expected.length) {
        setFb(null);
        return;
      }
      const ok = next.every((it, i) => it === expected[i]);
      if (ok) {
        setLocked(true);
        setFb({ kind: 'ok', text: labels.successFb });
        onCorrect();
      } else {
        setFb({ kind: 'bad', text: labels.orderFb });
      }
    },
    [expected, labels, onCorrect],
  );

  const handleDrop = useCallback(
    (hit: DragHit, item: string) => {
      setZoneHot(false);
      if (hit.hitClass !== ZONE_CLASS) return;
      setPlaced((prev) => {
        if (prev.includes(item)) return prev;
        const next = [...prev, item];
        queueMicrotask(() => check(next));
        return next;
      });
    },
    [check],
  );

  const drag = usePointerDrag({
    zoneClasses: [ZONE_CLASS],
    onHover: (hit) => setZoneHot(hit.hitClass === ZONE_CLASS),
    onDrop: handleDrop,
  });

  useEffect(() => {
    if (!cardRef.current) return;
    const zone = cardRef.current.querySelector('.' + ZONE_CLASS);
    if (zone) zone.classList.toggle('over', zoneHot);
  }, [zoneHot]);

  return (
    <div ref={cardRef}>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      <div className={s.sectionLabel}>Input (drag from here)</div>
      <Outline
        tree={trayTree}
        pillProps={(_path, item) =>
          locked || !tray.includes(item)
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
      <div className={s.sectionLabel}>{labels.out}</div>
      {placed.length === 0 ? (
        <div
          className="gh-outline compact"
          style={{ color: 'var(--color-text-tertiary)', fontStyle: 'italic', fontSize: 12 }}
        >
          (no items yet)
        </div>
      ) : (
        <Outline tree={builtTree} />
      )}
      <div className={s.newZone + ' ' + ZONE_CLASS}>{labels.zone}</div>
      {hint && <div className={s.hint}>Hint — {hint}</div>}
      <Feedback value={fb} />
    </div>
  );
}
