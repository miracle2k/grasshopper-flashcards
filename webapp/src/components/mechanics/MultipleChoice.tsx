import { useLayoutEffect, useRef, useState } from 'react';
import s from './Mechanics.module.css';
import type { Choice, RevealHint, Tree } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';
import { captureRects, runFlip, type RectMap } from '../../lib/flip';
import { applyReveal, REVEAL_DURATION_MS } from '../../lib/reveal';

type Props = {
  prompt?: string;
  tree?: Tree;
  leftTree?: Tree;
  rightTree?: Tree;
  choices: Choice[];
  cols?: number;
  /** Optional reveal-on-resolve hint: when set and the user picks correctly,
   *  the `tree` outline morphs into the post-operation outline via a brief
   *  FLIP-flavour transition. Ignored when there is no `tree` (e.g. matching
   *  lessons that render leftTree/rightTree only). */
  reveal?: RevealHint;
  onCorrect: () => void;
  /** Fires once per wrong pick — used by LessonCard to flag "not first-try". */
  onWrong?: () => void;
};

export default function MultipleChoice({
  prompt,
  tree,
  leftTree,
  rightTree,
  choices,
  cols = 2,
  reveal,
  onCorrect,
  onWrong,
}: Props) {
  const [fb, setFb] = useState<FeedbackState>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [locked, setLocked] = useState(false);
  const [morphedTree, setMorphedTree] = useState<Tree | null>(null);
  const treeBoxRef = useRef<HTMLDivElement>(null);
  const pendingRectsRef = useRef<RectMap | null>(null);

  const handle = (c: Choice, i: number) => {
    if (locked || picked.has(i)) return;
    if (c.ok) {
      if (reveal && tree && treeBoxRef.current) {
        const morphed = applyReveal(reveal.transform, tree);
        if (morphed) {
          pendingRectsRef.current = captureRects(treeBoxRef.current);
          setMorphedTree(morphed);
        }
      }
      setLocked(true);
      // Mark only THIS pick. Other unselected wrong choices stay neutral —
      // painting them all red at success made the correct moment ambiguous.
      setPicked((p) => new Set(p).add(i));
      setFb({ kind: 'ok', text: c.fb });
      onCorrect();
    } else {
      setPicked((p) => new Set(p).add(i));
      setFb({ kind: 'bad', text: c.fb });
      onWrong?.();
    }
  };

  useLayoutEffect(() => {
    if (!morphedTree) return;
    const rects = pendingRectsRef.current;
    pendingRectsRef.current = null;
    if (!rects || !treeBoxRef.current) return;
    runFlip(treeBoxRef.current, rects, {
      moveMs: REVEAL_DURATION_MS,
      fadeMs: REVEAL_DURATION_MS,
    });
  }, [morphedTree]);

  const colsClass =
    cols === 1 ? s.cols1 : cols === 3 ? s.cols3 : cols === 4 ? s.cols4 : s.cols2;

  const shownTree = morphedTree || tree;

  return (
    <>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      {shownTree && Object.keys(shownTree).length > 0 && (
        <div ref={treeBoxRef}>
          <Outline tree={shownTree} compact />
        </div>
      )}
      {leftTree && rightTree && (
        <div className={s.baGrid}>
          <div>
            <div className={s.baLabel}>Stream A</div>
            <Outline tree={leftTree} compact />
          </div>
          <div className={s.baArrow}>+</div>
          <div>
            <div className={s.baLabel}>Stream B</div>
            <Outline tree={rightTree} compact />
          </div>
        </div>
      )}
      <div className={s.choices + ' ' + colsClass}>
        {choices.map((c, i) => {
          const ok = locked && c.ok;
          const wrong = picked.has(i) && !c.ok;
          return (
            <button
              key={i}
              className={s.choiceBtn + (ok ? ' ' + s.correct : '') + (wrong ? ' ' + s.wrong : '')}
              disabled={locked || picked.has(i)}
              onClick={() => handle(c, i)}
              dangerouslySetInnerHTML={{ __html: c.label }}
            />
          );
        })}
      </div>
      <Feedback value={fb} />
    </>
  );
}
