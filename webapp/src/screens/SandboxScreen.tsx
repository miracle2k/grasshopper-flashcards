import { useLayoutEffect, useRef, useState } from 'react';
import s from './SandboxScreen.module.css';
import Outline from '../components/Outline';
import { NODES } from '../lib/nodes';
import { inputGens, randAlpha, randInt } from '../lib/inputGens';
import type { Tree } from '../types';
import { captureRects, runFlip, type RectMap } from '../lib/flip';

const START: Tree = { '{0}': ['a', 'b', 'c', 'd', 'e'] };

type Op = {
  label: string;
  apply: (t: Tree) => Tree;
};

const OPS: Op[] = [
  { label: 'Graft', apply: (t) => NODES.graft(t) },
  { label: 'Flatten', apply: (t) => NODES.flatten(t) },
  { label: 'Simplify', apply: (t) => NODES.simplify(t) },
  { label: 'Trim', apply: (t) => NODES.trim(t) },
  { label: 'Reverse', apply: (t) => NODES.reverse(t) },
  { label: 'Sort', apply: (t) => NODES.sort(t) },
  { label: 'Shift +1', apply: (t) => NODES.shift(t, 1) },
  { label: 'Cull alt', apply: (t) => NODES.cullEven(t) },
];

/** Add a new root-level branch with 1-3 random items. The new branch sits
 *  one level deep (a root-level path like {N}), never nested under
 *  existing structure — additive, doesn't disturb other branches. */
function addGroup(tree: Tree): Tree {
  let maxRoot = -1;
  for (const path of Object.keys(tree)) {
    const m = path.match(/^\{(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxRoot) maxRoot = n;
    }
  }
  const used = new Set(Object.values(tree).flat());
  const available = 'abcdefghijklmnopqrstuvwxyz'.split('').filter((a) => !used.has(a));
  const count = randInt(1, 3);
  const items = available.slice(0, count);
  // fall back to alphabet if we ran out (very long sessions)
  if (items.length === 0) items.push(...randAlpha(count));
  return { ...tree, [`{${maxRoot + 1}}`]: items };
}

/** Pick a fresh random structure across the various shape generators
 *  the lessons use, so the sandbox stays interesting. */
function randomTree(): Tree {
  const choices = [
    () => inputGens.flatList(3, 5),
    () => inputGens.scrambledList(3, 5),
    () => inputGens.multiBranchTree(null, 1, 3),
    () => inputGens.nestedMulti(),
    () => inputGens.graftedList(3, 4),
  ];
  return choices[Math.floor(Math.random() * choices.length)]();
}

export default function SandboxScreen() {
  const [tree, setTree] = useState<Tree>(() => JSON.parse(JSON.stringify(START)));
  // Undo stack: every state-changing action pushes the prior tree.
  // Reset clears the stack so undo can't time-travel across a reset boundary.
  const [history, setHistory] = useState<Tree[]>([]);
  const treeBoxRef = useRef<HTMLDivElement>(null);
  // captured-before-render rect map; consumed by the layout effect below
  const pendingRectsRef = useRef<RectMap | null>(null);

  // After every render where pendingRects was captured, FLIP-animate.
  useLayoutEffect(() => {
    const box = treeBoxRef.current;
    if (!box) return;
    const rects = pendingRectsRef.current;
    if (!rects) return;
    pendingRectsRef.current = null;
    runFlip(box, rects);
  });

  // Common path for any state-changing op: capture rects, push current tree
  // onto history, run the producer to get the next tree.
  const mutate = (producer: (t: Tree) => Tree) => {
    if (!treeBoxRef.current) return;
    pendingRectsRef.current = captureRects(treeBoxRef.current);
    setHistory((h) => [...h, tree]);
    setTree(producer);
  };

  const applyOp = (op: Op) => mutate(op.apply);

  const reset = () => {
    if (!treeBoxRef.current) return;
    pendingRectsRef.current = captureRects(treeBoxRef.current);
    setHistory([]);
    setTree(JSON.parse(JSON.stringify(START)));
  };

  const randomize = () => mutate(() => randomTree());

  const addGroupOp = () => mutate((t) => addGroup(t));

  const undo = () => {
    if (history.length === 0 || !treeBoxRef.current) return;
    pendingRectsRef.current = captureRects(treeBoxRef.current);
    const previous = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setTree(previous);
  };

  return (
    <div className={s.wrap}>
      <div className={s.treeBox} ref={treeBoxRef}>
        <Outline tree={tree} flush />
      </div>
      <div className={s.controls}>
        {/* operations on the existing tree */}
        {OPS.map((op) => (
          <button key={op.label} className={s.btn} onClick={() => applyOp(op)}>
            {op.label}
          </button>
        ))}
        {/* data-insertion / undo / reset row */}
        <button className={s.btn + ' ' + s.btnSecondary} onClick={addGroupOp}>
          + Group
        </button>
        <button
          className={s.btn + ' ' + s.btnSecondary}
          onClick={undo}
          disabled={history.length === 0}
        >
          ↶ Undo
        </button>
        <button className={s.btn + ' ' + s.btnPrimary} onClick={randomize}>
          🎲 Random
        </button>
        <button className={s.btn} onClick={reset}>
          Reset
        </button>
      </div>
    </div>
  );
}
