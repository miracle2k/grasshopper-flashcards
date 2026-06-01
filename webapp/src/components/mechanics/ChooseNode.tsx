import { useMemo, useState } from 'react';
import s from './Mechanics.module.css';
import type { Tree } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';

const DEFAULT_OPTIONS = ['Graft', 'Flatten', 'Simplify'];

type Props = {
  prompt?: string;
  before: Tree;
  after: Tree;
  options?: string[];
  answer: string;
  feedback: Record<string, string>;
  hint?: string;
  onCorrect: () => void;
};

export default function ChooseNode({
  prompt,
  before,
  after,
  options,
  answer,
  feedback,
  hint,
  onCorrect,
}: Props) {
  // Default to the union of (answer, common ops) so generated cards still
  // present three distractors when the lesson didn't pin them.
  const opts = useMemo(() => {
    if (options && options.length) return options;
    const base = DEFAULT_OPTIONS.slice();
    if (!base.includes(answer)) base.push(answer);
    return base;
  }, [options, answer]);

  const [fb, setFb] = useState<FeedbackState>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [locked, setLocked] = useState(false);

  const handle = (name: string) => {
    if (locked || picked.has(name)) return;
    const ok = name === answer;
    if (ok) {
      setLocked(true);
      // Mark only THIS pick. Other unselected wrong options stay neutral —
      // painting every wrong button red at success made the correct moment
      // ambiguous (it looked like "you picked wrong on everything").
      setPicked((p) => new Set(p).add(name));
      setFb({ kind: 'ok', text: feedback[name] || '' });
      onCorrect();
    } else {
      setPicked((p) => new Set(p).add(name));
      setFb({ kind: 'bad', text: feedback[name] || '' });
    }
  };

  const colsClass = opts.length === 4 ? s.cols4 : s.cols3;

  return (
    <>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      <div className={s.baGrid}>
        <div>
          <div className={s.baLabel}>You have</div>
          <Outline tree={before} compact />
        </div>
        <div className={s.baArrow}>→</div>
        <div>
          <div className={s.baLabel}>Next node needs</div>
          <Outline tree={after} compact />
        </div>
      </div>
      <div className={s.choices + ' ' + colsClass}>
        {opts.map((name) => {
          const isAnswer = name === answer;
          const ok = locked && isAnswer;
          const wrong = picked.has(name) && !isAnswer;
          return (
            <button
              key={name}
              className={s.choiceBtn + (ok ? ' ' + s.correct : '') + (wrong ? ' ' + s.wrong : '')}
              disabled={locked || picked.has(name)}
              onClick={() => handle(name)}
            >
              {name}
            </button>
          );
        })}
      </div>
      {hint && <div className={s.hint}>Hint — {hint}</div>}
      <Feedback value={fb} />
    </>
  );
}
