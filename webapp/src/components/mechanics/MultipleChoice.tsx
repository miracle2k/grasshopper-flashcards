import { useState } from 'react';
import s from './Mechanics.module.css';
import type { Choice, Tree } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';

type Props = {
  prompt?: string;
  tree?: Tree;
  leftTree?: Tree;
  rightTree?: Tree;
  choices: Choice[];
  cols?: number;
  hint?: string;
  onCorrect: () => void;
};

export default function MultipleChoice({
  prompt,
  tree,
  leftTree,
  rightTree,
  choices,
  cols = 2,
  hint,
  onCorrect,
}: Props) {
  const [fb, setFb] = useState<FeedbackState>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [locked, setLocked] = useState(false);

  const handle = (c: Choice, i: number) => {
    if (locked || picked.has(i)) return;
    if (c.ok) {
      setLocked(true);
      setPicked(new Set(choices.map((_, idx) => idx)));
      setFb({ kind: 'ok', text: c.fb });
      onCorrect();
    } else {
      setPicked((p) => new Set(p).add(i));
      setFb({ kind: 'bad', text: c.fb });
    }
  };

  const colsClass =
    cols === 1 ? s.cols1 : cols === 3 ? s.cols3 : cols === 4 ? s.cols4 : s.cols2;

  return (
    <>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      {tree && Object.keys(tree).length > 0 && <Outline tree={tree} compact />}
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
      {hint && <div className={s.hint}>Hint — {hint}</div>}
      <Feedback value={fb} />
    </>
  );
}
