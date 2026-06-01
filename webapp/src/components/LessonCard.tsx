import { useMemo, useState } from 'react';
import s from './LessonCard.module.css';
import type { Lesson } from '../types';
import MultipleChoice from './mechanics/MultipleChoice';
import PredictOutput from './mechanics/PredictOutput';
import ChooseNode from './mechanics/ChooseNode';
import PlaceItems from './mechanics/PlaceItems';
import PlaceBuild from './mechanics/PlaceBuild';
import TapItems from './mechanics/TapItems';
import NodeGraph from './mechanics/NodeGraph';

type Props = {
  lesson: Lesson;
  variantIndex?: number; // optional override; otherwise random
  onCorrect: () => void;
};

/**
 * Resolves a lesson into a concrete effective lesson for rendering:
 *   - picks a variant (random index if not pinned)
 *   - if the lesson has a generator, runs it ONCE (memoised) and merges the
 *     output into the effective lesson. Quiz always runs in "random" mode
 *     when a generator is available, per the brief.
 *
 * The choice between generator and fixed input mirrors ideas.html's logic:
 * if there's a generator we prefer it (Quiz drills "the same rule, new input");
 * if there's no generator we fall back to the hand-picked example.
 */
export default function LessonCard({ lesson, variantIndex, onCorrect }: Props) {
  // Pick a variant: random per mount unless caller pinned one.
  const [chosenVariant] = useState(() => {
    if (variantIndex !== undefined) return variantIndex;
    const v = lesson.variants;
    if (!v || v.length === 0) return -1;
    return Math.floor(Math.random() * v.length);
  });

  // Memoise the generator output for this card-mount.
  const generated = useMemo(() => {
    if (!lesson.generate) return null;
    return lesson.generate();
  }, [lesson]);

  // Effective lesson = base + variant override + generated payload.
  // Variants might override `mechanic`, `prompt`, `goal`, etc.
  const eff: Lesson = useMemo(() => {
    let merged: Lesson = { ...lesson };
    if (chosenVariant >= 0 && lesson.variants && lesson.variants[chosenVariant]) {
      merged = { ...merged, ...lesson.variants[chosenVariant] };
    }
    if (generated) {
      merged = { ...merged, ...generated };
    }
    return merged;
  }, [lesson, chosenVariant, generated]);

  return (
    <div className={s.card}>
      <div className={s.head}>
        <div className={s.title}>{eff.title}</div>
      </div>
      {renderMechanic(eff, onCorrect)}
    </div>
  );
}

function renderMechanic(L: Lesson, onCorrect: () => void) {
  switch (L.mechanic) {
    case 'multiple-choice':
    case 'recognise-shape':
    case 'recognise-paths':
      return (
        <MultipleChoice
          prompt={L.prompt}
          tree={L.tree}
          leftTree={L.leftTree}
          rightTree={L.rightTree}
          choices={L.choices || []}
          cols={L.cols}
          hint={L.hint}
          reveal={L.reveal}
          onCorrect={onCorrect}
        />
      );
    case 'predict-output':
      return (
        <PredictOutput
          prompt={L.prompt}
          input={L.input || {}}
          options={L.options || []}
          hint={L.hint}
          reveal={L.reveal}
          onCorrect={onCorrect}
        />
      );
    case 'choose-node':
      return (
        <ChooseNode
          prompt={L.prompt}
          before={L.before || {}}
          after={L.after || {}}
          answer={L.answer || ''}
          feedback={L.feedback || {}}
          hint={L.hint}
          onCorrect={onCorrect}
        />
      );
    case 'place-items':
      return (
        <PlaceItems
          prompt={L.prompt}
          input={L.input || {}}
          branches={L.branches || []}
          hint={L.hint}
          onCorrect={onCorrect}
        />
      );
    case 'place-build':
      return (
        <PlaceBuild
          prompt={L.prompt}
          input={L.input || {}}
          goal={L.goal || 'graft'}
          hint={L.hint}
          onCorrect={onCorrect}
        />
      );
    case 'tap-items':
      return (
        <TapItems
          prompt={L.prompt}
          input={L.input || L.tree || {}}
          correctIndices={L.correctIndices || {}}
          hint={L.hint}
          onCorrect={onCorrect}
        />
      );
    case 'node-graph':
      return (
        <NodeGraph
          prompt={L.prompt}
          input={L.input || L.tree || {}}
          inputTrees={L.inputTrees}
          graph={L.graph || { op: 'list-length' }}
          mode={L.mode || 'pick'}
          treeOptions={L.treeOptions}
          hint={L.hint}
          onCorrect={onCorrect}
        />
      );
    default:
      return <div>Unsupported mechanic: {L.mechanic}</div>;
  }
}
