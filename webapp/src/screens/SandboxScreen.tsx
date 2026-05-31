import { useLayoutEffect, useRef, useState } from 'react';
import s from './SandboxScreen.module.css';
import Outline from '../components/Outline';
import { NODES } from '../lib/nodes';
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

export default function SandboxScreen() {
  const [tree, setTree] = useState<Tree>(() => JSON.parse(JSON.stringify(START)));
  const [history, setHistory] = useState<string[]>([]);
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

  const applyOp = (op: Op) => {
    if (!treeBoxRef.current) return;
    pendingRectsRef.current = captureRects(treeBoxRef.current);
    setTree((t) => op.apply(t));
    setHistory((h) => [...h, op.label.toLowerCase()]);
  };

  const reset = () => {
    if (!treeBoxRef.current) return;
    pendingRectsRef.current = captureRects(treeBoxRef.current);
    setTree(JSON.parse(JSON.stringify(START)));
    setHistory([]);
  };

  return (
    <div className={s.wrap}>
      <div className={s.card}>
        <div className={s.treeBox} ref={treeBoxRef}>
          <Outline tree={tree} />
        </div>
        <div className={s.controls}>
          {OPS.map((op) => (
            <button key={op.label} className={s.btn} onClick={() => applyOp(op)}>
              {op.label}
            </button>
          ))}
          <span className={s.sep} />
          <button className={s.btn + ' ' + s.btnPrimary} onClick={reset}>
            Reset
          </button>
        </div>
        <div className={s.history}>
          {history.length === 0 ? (
            <div className={s.empty}>no operations yet — tap a node above</div>
          ) : (
            history.map((h, i) => (
              <div key={i} className={s.step}>
                {i + 1}. {h}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
