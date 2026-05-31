import { useMemo, useState } from 'react';
import s from './Mechanics.module.css';
import type { Tree } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';

type Props = {
  prompt?: string;
  input: Tree;
  correctIndices: Record<string, number[]>;
  hint?: string;
  onCorrect: () => void;
};

// Stable key for a single pill click.
function key(path: string, i: number) {
  return path + '#' + i;
}

export default function TapItems({ prompt, input, correctIndices, hint, onCorrect }: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [fb, setFb] = useState<FeedbackState>(null);
  const [locked, setLocked] = useState(false);

  const wantSet = useMemo(() => {
    const s = new Set<string>();
    for (const path of Object.keys(correctIndices)) {
      for (const i of correctIndices[path]) s.add(key(path, i));
    }
    return s;
  }, [correctIndices]);

  const toggle = (path: string, i: number) => {
    if (locked) return;
    const k = key(path, i);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
    setFb(null);
  };

  const check = () => {
    let missing = 0;
    let extra = 0;
    for (const k of wantSet) if (!selected.has(k)) missing++;
    for (const k of selected) if (!wantSet.has(k)) extra++;
    if (missing === 0 && extra === 0) {
      setLocked(true);
      setFb({ kind: 'ok', text: 'Right — every kept item matches the rule, no extras.' });
      onCorrect();
    } else {
      const parts: string[] = [];
      if (missing) parts.push(`${missing} missing`);
      if (extra) parts.push(`${extra} extra`);
      setFb({ kind: 'bad', text: `Not quite — ${parts.join(' and ')}.` });
    }
  };

  return (
    <>
      {prompt && <div className={s.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      <Outline
        tree={input}
        compact={false}
        pillProps={(path, _item, i) => {
          const k = key(path, i);
          const isOn = selected.has(k);
          return {
            className: 'gh-pill' + (isOn ? ' kept' : ''),
            style: { cursor: locked ? 'default' : 'pointer' },
            onClick: () => toggle(path, i),
          };
        }}
      />
      <button className={s.checkBtn} onClick={check} disabled={locked}>
        Check selection
      </button>
      {hint && <div className={s.hint}>Hint — {hint}</div>}
      <Feedback value={fb} />
    </>
  );
}
