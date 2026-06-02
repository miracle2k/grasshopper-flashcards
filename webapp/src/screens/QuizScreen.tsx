import { useCallback, useMemo, useState } from 'react';
import s from './QuizScreen.module.css';
import LessonCard, { type ResolveResult } from '../components/LessonCard';
import { LESSONS } from '../lib/lessons';
import {
  allowedVariantIndices,
  classifyMechanic,
  lessonAllowed,
  useAnswerModes,
  type AnswerMode,
  type AnswerModes,
} from '../lib/answerModes';
import { computeCardDifficulty, pickTargetLevel, type LevelId } from '../lib/difficulty';
import { useProgress } from '../lib/progress';
import type { GeneratedPayload, Lesson } from '../types';

/**
 * One draw = one fully-resolved card the user will see next. We pre-pick
 * the variant and pre-run the generator HERE (not inside LessonCard) so
 * we can classify the card's difficulty before showing it — which is
 * what lets the difficulty system actually steer selection rather than
 * react to it after the fact.
 *
 * The seed is just a remount nonce so React re-mounts LessonCard on
 * "Next card" even when the same lesson id wins twice in a row.
 */
type Draw = {
  id: string;
  variantIndex: number;
  payload: GeneratedPayload | null;
  level: LevelId;
  seed: number;
};

function makePool(modes: AnswerModes): Lesson[] {
  return LESSONS.filter((L) => lessonAllowed(L, modes));
}

function mergeEffective(
  lesson: Lesson,
  variantIndex: number,
  payload: GeneratedPayload | null,
): Lesson {
  let merged: Lesson = { ...lesson };
  if (variantIndex >= 0 && lesson.variants && lesson.variants[variantIndex]) {
    merged = { ...merged, ...lesson.variants[variantIndex] };
  }
  if (payload) merged = { ...merged, ...payload };
  return merged;
}

function effectiveFamily(lesson: Lesson, variantIndex: number): AnswerMode {
  const v = variantIndex >= 0 ? lesson.variants?.[variantIndex] : undefined;
  const mechanic = v?.mechanic ?? lesson.mechanic;
  const mode = v?.mode ?? lesson.mode;
  return classifyMechanic(mechanic, mode);
}

type EvaluatedVariant = {
  variantIndex: number;
  level: LevelId;
  family: AnswerMode;
};

/**
 * Evaluate every allowed variant of a lesson under ONE freshly generated
 * payload, returning the per-variant computed difficulty level and answer
 * family. The generator runs exactly once per lesson sample so all
 * variants are scored against the same input shape — this is what makes
 * variant-level filtering well-defined.
 *
 * Returns null when the lesson has no allowed variant under the current
 * mode prefs.
 */
function evaluateLesson(
  lesson: Lesson,
  modes: AnswerModes,
): { payload: GeneratedPayload | null; variants: EvaluatedVariant[] } | null {
  const allowed = allowedVariantIndices(lesson, modes);
  if (allowed.length === 0) return null;
  const payload = lesson.generate ? lesson.generate() : null;
  const variants: EvaluatedVariant[] = allowed.map((vi) => {
    const merged = mergeEffective(lesson, vi, payload);
    return {
      variantIndex: vi,
      level: computeCardDifficulty(merged),
      family: effectiveFamily(lesson, vi),
    };
  });
  return { payload, variants };
}

/**
 * Pick one variant from an evaluated lesson, given a target level.
 *
 * Selection rule (in this order):
 *   1. Filter to variants whose level <= target — these are "legit" at the
 *      user's current ability and never exceed it.
 *   2. Among legit ones, prefer EXACT target matches; otherwise the
 *      closest from below. Random pick among ties.
 *   3. If no variant qualifies (every variant exceeds the target), fall
 *      back to the variant whose level is closest to target. This only
 *      kicks in for lessons that can't produce a card at the user's
 *      level at all (e.g. a place-items-only lesson when target=L1).
 *
 * Returning null means this lesson contributes no candidate at all
 * (no allowed variant under the current mode prefs).
 */
function pickVariantForTarget(
  evaluated: EvaluatedVariant[],
  target: LevelId,
): EvaluatedVariant {
  // Step 1: filter to legit variants (level <= target).
  const legit = evaluated.filter((e) => e.level <= target);
  if (legit.length > 0) {
    // Step 2: among legit, prefer the highest level (closest to target,
    // because legit = at-or-below). Random pick among ties at that level,
    // tiebreaking again toward pick over build at the same level.
    const maxLevel = legit.reduce((m, e) => (e.level > m ? e.level : m), 1 as LevelId);
    let topTier = legit.filter((e) => e.level === maxLevel);
    const picks = topTier.filter((e) => e.family === 'pick');
    if (picks.length) topTier = picks;
    return topTier[Math.floor(Math.random() * topTier.length)];
  }
  // Step 3: every variant exceeds target. Take the closest (smallest
  // overshoot), preferring pick over build at the same overshoot.
  let best = evaluated[0];
  let bestScore = evaluated[0].level - target + (evaluated[0].family === 'build' ? 0.1 : 0);
  for (const e of evaluated.slice(1)) {
    const sc = e.level - target + (e.family === 'build' ? 0.1 : 0);
    if (sc < bestScore) {
      best = e;
      bestScore = sc;
    }
  }
  return best;
}

function buildCandidate(
  lesson: Lesson,
  modes: AnswerModes,
  target: LevelId,
): Omit<Draw, 'seed'> | null {
  const ev = evaluateLesson(lesson, modes);
  if (!ev) return null;
  const v = pickVariantForTarget(ev.variants, target);
  return { id: lesson.id, variantIndex: v.variantIndex, payload: ev.payload, level: v.level };
}

/**
 * Sample candidates until one matches the target level, or fall back to
 * the closest. SAMPLE_TRIES is small enough to stay snappy on slower
 * devices but big enough that frontier hits are likely when any lesson
 * in the pool can produce that level.
 */
const SAMPLE_TRIES = 24;

/**
 * Mirror of pickVariantForTarget but at the LESSON level: sample N
 * random lessons, classify each, collect all those whose chosen variant
 * matches the target exactly, then random-pick from that legit set.
 *
 * Only when not a single sampled lesson can hit the target do we fall
 * back to the closest one (preferring under-target over over-target,
 * pick over build at the same distance).
 */
function nextDraw(
  pool: Lesson[],
  prevId: string | null,
  targetLevel: LevelId,
  modes: AnswerModes,
): Draw {
  const distinct = pool.length > 1 ? pool.filter((L) => L.id !== prevId) : pool;

  const exactMatches: Omit<Draw, 'seed'>[] = [];
  let bestFallback: Omit<Draw, 'seed'> | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < SAMPLE_TRIES; i++) {
    const lesson = distinct[Math.floor(Math.random() * distinct.length)];
    const cand = buildCandidate(lesson, modes, targetLevel);
    if (!cand) continue;
    if (cand.level === targetLevel) {
      exactMatches.push(cand);
      continue;
    }
    const fam = effectiveFamily(lesson, cand.variantIndex);
    // Score: distance, with overshoot penalised more than undershoot, plus
    // a small bias against build at the same distance.
    const over = Math.max(0, cand.level - targetLevel);
    const under = Math.max(0, targetLevel - cand.level);
    const sc = over * 1.5 + under * 1.0 + (fam === 'build' ? 0.1 : 0);
    if (sc < bestScore) {
      bestFallback = cand;
      bestScore = sc;
    }
  }

  if (exactMatches.length > 0) {
    const pick = exactMatches[Math.floor(Math.random() * exactMatches.length)];
    return { ...pick, seed: Math.random() };
  }
  if (bestFallback) return { ...bestFallback, seed: Math.random() };
  // Truly degenerate (pool empty): synthesise an empty draw — render
  // guard catches it.
  const lesson = distinct[0] ?? pool[0];
  return { id: lesson.id, variantIndex: -1, payload: null, level: 1, seed: Math.random() };
}

// DEV: pin a specific lesson to show first on load. Useful while iterating
// on a particular card's design — set to a lesson ID, or null for random.
const PINNED_FIRST: string | null = null;

export default function QuizScreen() {
  const modes = useAnswerModes();
  const { progress, record } = useProgress();
  const pool = useMemo(
    () => makePool({ pick: modes.pick, build: modes.build }),
    [modes.pick, modes.build],
  );

  const [draw, setDraw] = useState<Draw>(() => {
    if (PINNED_FIRST && pool.some((L) => L.id === PINNED_FIRST)) {
      const lesson = pool.find((L) => L.id === PINNED_FIRST)!;
      const cand = buildCandidate(
        lesson,
        { pick: modes.pick, build: modes.build },
        pickTargetLevel(progress),
      );
      if (cand) return { ...cand, seed: Math.random() };
    }
    // Fall back to entire registry if the pool is somehow empty (shouldn't
    // happen — the answer-modes hook guarantees at least one mode is on).
    const initial = pool.length ? pool : LESSONS;
    return nextDraw(initial, null, pickTargetLevel(progress), { pick: modes.pick, build: modes.build });
  });
  const [solved, setSolved] = useState(false);

  // If the current lesson is no longer allowed (user just disabled a mode
  // that this lesson exclusively used), draw a fresh allowed card.
  const lesson = pool.find((L) => L.id === draw.id) ?? null;
  if (!lesson && pool.length > 0) {
    // Defer the state update until after render via a microtask so React
    // doesn't complain about a render-time setState. setTimeout(0) works.
    setTimeout(
      () => setDraw(nextDraw(pool, draw.id, pickTargetLevel(progress), modes)),
      0,
    );
  }

  const handleResolve = useCallback(
    (result: ResolveResult) => {
      record(result.level, result.firstTry);
      setSolved(true);
    },
    [record],
  );

  const advance = useCallback(() => {
    setDraw((prev) => nextDraw(pool, prev.id, pickTargetLevel(progress), modes));
    setSolved(false);
  }, [pool, progress, modes]);

  // Render guard: if we don't have a lesson yet (mid-transition above),
  // show a tiny placeholder rather than crashing.
  if (!lesson) {
    return <div className={s.wrap} />;
  }

  return (
    <div className={s.wrap}>
      {/* keying on (id + seed) forces a fresh mount, which re-randomises the
          generated payload and variant pick. */}
      <div key={draw.id + ':' + draw.seed} className={s.cardSlot}>
        <LessonCard
          lesson={lesson}
          variantIndex={draw.variantIndex}
          payload={draw.payload}
          onResolve={handleResolve}
        />
      </div>
      {solved ? (
        <div className={s.nextRow}>
          <button className={s.nextBtn} onClick={advance}>
            Next card →
          </button>
        </div>
      ) : (
        <div className={s.skipRow}>
          <button className={s.skipBtn} onClick={advance}>
            Skip
          </button>
        </div>
      )}
    </div>
  );
}
