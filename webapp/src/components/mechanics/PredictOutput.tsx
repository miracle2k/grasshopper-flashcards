import { useState } from 'react';
import s from './Mechanics.module.css';
import type { Tree, TreeOption } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';

type Props = {
  prompt?: string;
  input: Tree;
  options: TreeOption[];
  hint?: string;
  onCorrect: () => void;
};

export default function PredictOutput({ prompt, input, options, hint, onCorrect }: Props) {
  const [fb, setFb] = useState<FeedbackState>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [locked, setLocked] = useState(false);

  const handle = (opt: TreeOption, i: number) => {
    if (locked || picked.has(i)) return;
    if (opt.ok) {
      setLocked(true);
      setPicked(new Set(options.map((_, idx) => idx)));
      setFb({ kind: 'ok', text: opt.fb });
      onCorrect();
    } else {
      setPicked((p) => new Set(p).add(i));
      setFb({ kind: 'bad', text: opt.fb });
    }
  };

  return (
    <>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      <div className={s.sectionLabel}>Input</div>
      <Outline tree={input} compact />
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
