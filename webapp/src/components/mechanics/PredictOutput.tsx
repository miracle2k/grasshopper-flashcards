import { useLayoutEffect, useRef, useState } from 'react';
import s from './Mechanics.module.css';
import type { RevealHint, Tree, TreeOption } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';
import { captureRects, runFlip, type RectMap } from '../../lib/flip';
import { applyReveal, REVEAL_DURATION_MS } from '../../lib/reveal';

type Props = {
  prompt?: string;
  input: Tree;
  options: TreeOption[];
  hint?: string;
  /** Optional reveal-on-resolve hint: when set and the user picks correctly,
   *  the input outline morphs into the post-operation outline via a brief
   *  FLIP-flavour transition. */
  reveal?: RevealHint;
  onCorrect: () => void;
};

export default function PredictOutput({ prompt, input, options, hint, reveal, onCorrect }: Props) {
  const [fb, setFb] = useState<FeedbackState>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [locked, setLocked] = useState(false);
  // When non-null, the input outline renders this tree instead of `input`,
  // and a FLIP animation has been queued from the previous render's pill
  // positions. Set on correct pick if `reveal.transform` resolves.
  const [morphedTree, setMorphedTree] = useState<Tree | null>(null);
  const inputBoxRef = useRef<HTMLDivElement>(null);
  const pendingRectsRef = useRef<RectMap | null>(null);

  const handle = (opt: TreeOption, i: number) => {
    if (locked || picked.has(i)) return;
    if (opt.ok) {
      // If there's a reveal transform, capture pill rects BEFORE re-render
      // so the FLIP layoutEffect can animate from the input-tree positions
      // to the morphed-tree positions.
      if (reveal && inputBoxRef.current) {
        const morphed = applyReveal(reveal.transform, input);
        if (morphed) {
          pendingRectsRef.current = captureRects(inputBoxRef.current);
          setMorphedTree(morphed);
        }
      }
      setLocked(true);
      // Mark only THIS pick (the correct one). Previously-clicked-wrong
      // options keep their red state; unselected wrong options stay
      // neutral. Painting every wrong button red at success made the
      // correct pick read as ambiguous.
      setPicked((p) => new Set(p).add(i));
      setFb({ kind: 'ok', text: opt.fb });
      onCorrect();
    } else {
      setPicked((p) => new Set(p).add(i));
      setFb({ kind: 'bad', text: opt.fb });
    }
  };

  // Run the FLIP morph once React commits the new DOM with the morphed tree.
  useLayoutEffect(() => {
    if (!morphedTree) return;
    const rects = pendingRectsRef.current;
    pendingRectsRef.current = null;
    if (!rects || !inputBoxRef.current) return;
    runFlip(inputBoxRef.current, rects, {
      moveMs: REVEAL_DURATION_MS,
      fadeMs: REVEAL_DURATION_MS,
    });
  }, [morphedTree]);

  const shownTree = morphedTree || input;

  return (
    <>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      <div className={s.sectionLabel}>{morphedTree ? 'Result' : 'Input'}</div>
      <div ref={inputBoxRef}>
        <Outline tree={shownTree} compact />
      </div>
      <div className={s.sectionLabel}>Pick the result</div>
      <div className={s.choices + ' ' + s.cols1}>
        {options.map((opt, i) => {
          const ok = locked && opt.ok;
          const wrong = picked.has(i) && !opt.ok;
          return (
            <button
              key={i}
              className={s.outlineChoice + (ok ? ' ' + s.correct : '') + (wrong ? ' ' + s.wrong : '')}
              disabled={locked || picked.has(i)}
              onClick={() => handle(opt, i)}
              type="button"
            >
              <Outline tree={opt.tree} compact flush />
            </button>
          );
        })}
      </div>
      {hint && <div className={s.hint}>Hint — {hint}</div>}
      <Feedback value={fb} />
    </>
  );
}
