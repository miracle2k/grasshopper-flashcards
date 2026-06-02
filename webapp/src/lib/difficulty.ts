import type { Lesson, NodeGraphConfig, Tree } from '../types';
import { classifyMechanic, type AnswerMode } from './answerModes';

/**
 * Difficulty system.
 *
 * A card's difficulty is a number 1..5 derived from:
 *   - the lesson's intrinsic tier (1 easiest, 3 hardest)
 *   - the shape of the tree(s) the card uses (branches, depth, irregularity)
 *   - any pin modifiers on the operator node (flatten / graft on input or output)
 *   - the answer family (pick = easier, build = harder)
 *
 * The user does not have a single "level". Instead we track a rolling window
 * of recent attempts per level and derive a frontier — the lowest unmastered
 * level. Card selection samples levels with a weight that favours the frontier
 * and occasionally probes one level above, so the user is gently nudged up
 * as their success rate at the current level rises.
 */

export type LevelId = 1 | 2 | 3 | 4 | 5;
export const LEVELS: LevelId[] = [1, 2, 3, 4, 5];

export const LEVEL_LABELS: Record<LevelId, string> = {
  1: 'Starter',
  2: 'Easy',
  3: 'Medium',
  4: 'Hard',
  5: 'Expert',
};

/* ----------------------- classification of a single card ----------------------- */

/** The "primary" tree a card is teaching about. Trees on other slots
 *  (e.g. PredictOutput choices) inherit shape, so the input is enough. */
function pickPrimaryTree(eff: Lesson): Tree | undefined {
  return (
    eff.input ||
    (eff.inputTrees && eff.inputTrees[0]) ||
    eff.tree ||
    eff.before ||
    undefined
  );
}

function treeBranches(t: Tree | undefined): number {
  return t ? Object.keys(t).length : 0;
}

function treeMaxDepth(t: Tree | undefined): number {
  if (!t) return 0;
  let max = 0;
  for (const path of Object.keys(t)) {
    // '{0;1}' → depth 2; '{0}' → depth 1
    const depth = (path.match(/;/g) || []).length + 1;
    if (depth > max) max = depth;
  }
  return max;
}

function isIrregular(t: Tree | undefined): boolean {
  if (!t) return false;
  const sizes = Object.values(t).map((v) => v.length);
  if (sizes.length < 2) return false;
  return Math.max(...sizes) - Math.min(...sizes) >= 2;
}

/** Branches sit at different path depths — e.g. `{0}` next to `{1;0}`,
 *  or `{0;0}` next to `{0;1;0}`. Real-world Grasshopper trees are full
 *  of these shapes and they require the user to reason path-by-path
 *  instead of leaning on a uniform "everything-is-at-depth-N" mental
 *  model. Treated as a separate axis from item-count irregularity. */
function hasMixedDepth(t: Tree | undefined): boolean {
  if (!t) return false;
  const paths = Object.keys(t);
  if (paths.length < 2) return false;
  const depths = new Set<number>();
  for (const p of paths) depths.add((p.match(/;/g) || []).length + 1);
  return depths.size > 1;
}

function modifierPoints(graph: NodeGraphConfig | undefined): number {
  if (!graph) return 0;
  let p = 0;
  if ('inputMod' in graph && graph.inputMod) p += 1;
  if (graph.outputMod) p += 1;
  if ('inputs' in graph && graph.inputs) {
    for (const pin of graph.inputs) {
      if (pin.pinMod) p += 1;
    }
  }
  return p;
}

/**
 * Compute a difficulty level 1..5 for an already-resolved card
 * (lesson merged with the chosen variant + generated payload).
 *
 * Implementation note: we sum points across orthogonal axes, then bucket.
 * Tweaking buckets/weights here changes the distribution end-to-end.
 */
export function computeCardDifficulty(eff: Lesson): LevelId {
  let points = 0;

  // Base lesson tier (lesson author's own ordering)
  points += eff.tier === 1 ? 0 : eff.tier === 2 ? 1 : 2;

  // Tree complexity
  const tree = pickPrimaryTree(eff);
  const branches = treeBranches(tree);
  if (branches >= 4) points += 3;
  else if (branches === 3) points += 2;
  else if (branches === 2) points += 1;

  const depth = treeMaxDepth(tree);
  if (depth >= 2) points += 1;
  if (depth >= 3) points += 1;
  if (isIrregular(tree)) points += 1;
  // Mixed branch depths are a separate axis from per-branch item-count
  // variance: a tree like `{0}` + `{1;0}` reads regular by item count but
  // forces the user to track depth-mismatched paths, which is a real
  // bump in difficulty.
  if (hasMixedDepth(tree)) points += 1;

  // Pin modifiers (graft/flatten on input or output pin)
  points += modifierPoints(eff.graph);

  // Answer family: build > pick
  const fam: AnswerMode = classifyMechanic(eff.mechanic, eff.mode);
  if (fam === 'build') points += 2;

  // Bucket: chosen so the cheapest possible card lands at 1 and the
  // gnarliest at 5. The thresholds are tuned so that ANY pick-mode card
  // with a tier-1 or simple tier-2 lesson and a small input tree lands at
  // L1 — beginner cards must NOT require manual construction. The build
  // penalty (+2) keeps every build card at L2 or above.
  if (points <= 2) return 1;
  if (points <= 4) return 2;
  if (points <= 6) return 3;
  if (points <= 8) return 4;
  return 5;
}

/* ------------------------------ progress model ------------------------------ */

/** Rolling window per level — number of most-recent attempts considered
 *  for success-rate. Older attempts still count toward totals. */
export const WINDOW_SIZE = 20;

/** Minimum window attempts before a level can be considered mastered. */
const MIN_ATTEMPTS_FOR_MASTERY = 5;

/** Window success-rate at which a level is considered mastered. */
const MASTERY_THRESHOLD = 0.75;

export type LevelStats = {
  /** Newest first, capped at WINDOW_SIZE. true = correct, false = wrong. */
  history: boolean[];
  /** All-time attempts at this level. */
  totalAttempts: number;
  /** All-time corrects at this level. */
  totalCorrect: number;
};

export type Progress = Record<LevelId, LevelStats>;

export function emptyStats(): LevelStats {
  return { history: [], totalAttempts: 0, totalCorrect: 0 };
}

export function emptyProgress(): Progress {
  return {
    1: emptyStats(),
    2: emptyStats(),
    3: emptyStats(),
    4: emptyStats(),
    5: emptyStats(),
  };
}

export function recordAttempt(progress: Progress, level: LevelId, correct: boolean): Progress {
  const prev = progress[level];
  const history = [correct, ...prev.history].slice(0, WINDOW_SIZE);
  return {
    ...progress,
    [level]: {
      history,
      totalAttempts: prev.totalAttempts + 1,
      totalCorrect: prev.totalCorrect + (correct ? 1 : 0),
    },
  };
}

/** Success rate within the rolling window. 0 if no attempts. */
export function windowRate(stats: LevelStats): number {
  if (stats.history.length === 0) return 0;
  return stats.history.filter(Boolean).length / stats.history.length;
}

/** Bayesian-smoothed mastery — leans toward 0.5 with few attempts.
 *  Used as a soft confidence-weighted signal for selection weighting. */
export function mastery(stats: LevelStats): number {
  return (stats.history.filter(Boolean).length + 1) / (stats.history.length + 2);
}

export function isLevelMastered(stats: LevelStats): boolean {
  return (
    stats.history.length >= MIN_ATTEMPTS_FOR_MASTERY &&
    windowRate(stats) >= MASTERY_THRESHOLD
  );
}

/** Frontier = lowest unmastered level — the user's "current focus". */
export function frontierLevel(progress: Progress): LevelId {
  for (const L of LEVELS) {
    if (!isLevelMastered(progress[L])) return L;
  }
  return 5;
}

export type LevelStatus = 'mastered' | 'focus' | 'challenge' | 'locked';

export function levelStatus(progress: Progress, level: LevelId): LevelStatus {
  const f = frontierLevel(progress);
  if (level < f) return 'mastered';
  if (level === f) return 'focus';
  if (level === f + 1) return 'challenge';
  return 'locked';
}

/**
 * Weight a level for random selection. Locked levels never get drawn;
 * challenge levels get a small probe weight that grows as the frontier
 * gets close to mastery; mastered levels get an occasional review draw.
 */
export function levelWeight(progress: Progress, level: LevelId): number {
  const status = levelStatus(progress, level);
  switch (status) {
    case 'locked':
      return 0;
    case 'challenge': {
      const f = frontierLevel(progress);
      const fm = mastery(progress[f]);
      return fm > 0.65 ? 0.35 : 0.1;
    }
    case 'focus':
      return 1.0;
    case 'mastered':
      return 0.15;
  }
}

/** Weighted random pick among the LEVELS using the current progress. */
export function pickTargetLevel(progress: Progress): LevelId {
  const weights = LEVELS.map((L) => levelWeight(progress, L));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return 1;
  let r = Math.random() * sum;
  for (let i = 0; i < LEVELS.length; i++) {
    r -= weights[i];
    if (r <= 0) return LEVELS[i];
  }
  return LEVELS[LEVELS.length - 1];
}
