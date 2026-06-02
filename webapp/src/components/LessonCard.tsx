import { useCallback, useMemo, useRef, useState } from 'react';
import s from './LessonCard.module.css';
import type { GeneratedPayload, Lesson } from '../types';
import MultipleChoice from './mechanics/MultipleChoice';
import PredictOutput from './mechanics/PredictOutput';
import ChooseNode from './mechanics/ChooseNode';
import PlaceItems from './mechanics/PlaceItems';
import PlaceBuild from './mechanics/PlaceBuild';
import TapItems from './mechanics/TapItems';
import NodeGraph from './mechanics/NodeGraph';
import { allowedVariantIndices, useAnswerModes } from '../lib/answerModes';
import { computeCardDifficulty, type LevelId } from '../lib/difficulty';

export type ResolveResult = {
  /** Computed difficulty level (1..5) of the card the user just answered. */
  level: LevelId;
  /** True if the user solved it without any wrong attempts.
   *  Build-style mechanics that don't surface wrong moves report `true`. */
  firstTry: boolean;
};

type Props = {
  lesson: Lesson;
  /** Pin a variant index. -1 means "use base lesson". Random otherwise. */
  variantIndex?: number;
  /** Pre-generated payload (when the parent wants control over what gets
   *  shown — e.g. QuizScreen pre-classifies the card by difficulty before
   *  mounting). When null/undefined and the lesson has a generator, we
   *  invoke it ourselves at mount. */
  payload?: GeneratedPayload | null;
  /** Fired when the user fully solves the card. Replaces the old onCorrect:
   *  carries the computed difficulty level plus whether the solve was clean. */
  onResolve: (result: ResolveResult) => void;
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
export default function LessonCard({ lesson, variantIndex, payload, onResolve }: Props) {
  const modes = useAnswerModes();

  // Pick a variant: random per mount unless caller pinned one.
  // Filter by the user's enabled answer modes — if both pick and build
  // are on, all variants are eligible. Sentinel -1 means "use the base
  // lesson with no variant override".
  const [chosenVariant] = useState(() => {
    if (variantIndex !== undefined) return variantIndex;
    const allowed = allowedVariantIndices(lesson, modes);
    if (allowed.length === 0) return -1;
    // The helper returns [-1] when the base lesson is what the user
    // should see; pass that through directly.
    if (allowed.length === 1 && allowed[0] === -1) return -1;
    // Drop any -1 sentinel mixed in with real indices (shouldn't happen
    // since the helper only emits -1 when there are no variants).
    const realIndices = allowed.filter((i) => i >= 0);
    return realIndices[Math.floor(Math.random() * realIndices.length)];
  });

  // Memoise the generator output for this card-mount. If the parent
  // supplied a payload, use that directly (this is how QuizScreen keeps
  // its pre-classification stable with what the user ends up seeing).
  const generated = useMemo<GeneratedPayload | null>(() => {
    if (payload !== undefined && payload !== null) return payload;
    if (!lesson.generate) return null;
    return lesson.generate();
  }, [lesson, payload]);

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

  const level = useMemo(() => computeCardDifficulty(eff), [eff]);

  // First-try tracking: each mechanic call to onWrong flips the ref. The
  // ref (not state) so flipping it mid-resolve doesn't re-render and race
  // with the success-path firing onCorrect on the same tick.
  const wrongedRef = useRef(false);
  const handleWrong = useCallback(() => {
    wrongedRef.current = true;
  }, []);
  const handleCorrect = useCallback(() => {
    onResolve({ level, firstTry: !wrongedRef.current });
  }, [level, onResolve]);

  return (
    <div className={s.card}>
      <div className={s.head}>
        <div className={s.title}>{eff.title}</div>
        <span
          className={s.difficulty}
          title={`Difficulty ${level} — sum of lesson tier, tree shape, pin modifiers, and answer style`}
          aria-label={`Difficulty level ${level}`}
        >
          {level}
        </span>
      </div>
      {renderMechanic(eff, handleCorrect, handleWrong)}
    </div>
  );
}

function renderMechanic(L: Lesson, onCorrect: () => void, onWrong: () => void) {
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
          reveal={L.reveal}
          onCorrect={onCorrect}
          onWrong={onWrong}
        />
      );
    case 'predict-output':
      return (
        <PredictOutput
          prompt={L.prompt}
          input={L.input || {}}
          options={L.options || []}
          reveal={L.reveal}
          onCorrect={onCorrect}
          onWrong={onWrong}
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
          onCorrect={onCorrect}
          onWrong={onWrong}
        />
      );
    case 'place-items':
      return (
        <PlaceItems
          prompt={L.prompt}
          input={L.input || {}}
          branches={L.branches || []}
          onCorrect={onCorrect}
          onWrong={onWrong}
        />
      );
    case 'place-build':
      return (
        <PlaceBuild
          prompt={L.prompt}
          input={L.input || {}}
          goal={L.goal || 'graft'}
          onCorrect={onCorrect}
          onWrong={onWrong}
        />
      );
    case 'tap-items':
      return (
        <TapItems
          prompt={L.prompt}
          input={L.input || L.tree || {}}
          correctIndices={L.correctIndices || {}}
          onCorrect={onCorrect}
          onWrong={onWrong}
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
          onCorrect={onCorrect}
          onWrong={onWrong}
        />
      );
    default:
      return <div>Unsupported mechanic: {L.mechanic}</div>;
  }
}
