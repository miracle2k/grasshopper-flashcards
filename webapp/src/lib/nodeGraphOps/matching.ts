/**
 * Shared helper for matching-rule node-graph ops.
 *
 * Circle and Move (and any future op whose only teaching point is "how does
 * Grasshopper pair items across N inputs?") share the same misconception
 * family. This module lives between the generic pairMatch primitive and a
 * domain op's labels, so per-op modules can stay ~20 lines of declarative
 * "give me an item-label per pair" config.
 *
 * A matching-rule op only needs to supply:
 *   - `label`: { full, abbr } for the op pill
 *   - `itemLabels(branchIdx, perBranchCount)`: domain-specific item names
 *     for a given output branch (e.g. ['circle-1','circle-2',…] for Circle,
 *     ['moved-A1','moved-A2',…] for Move). The framework calls this once
 *     per output branch with that branch's item count.
 *   - feedback strings keyed by misconception name (correct / inputAOnly /
 *     inputBOnly / multiplied / sumOf — see FB_KEYS).
 *
 * Everything else (transform via pairMatch, the four misconception
 * distractors, dedup, output-tree shape) lives here.
 */

import type { Tree, TreeOption, NodeGraphConfig } from '../../types';
import type { NodeGraphOpModule } from './types';
import { pairMatch } from '../nodes';
import { treeEqual } from '../tree';
import { shuffle } from '../inputGens';

export type MatchingFeedback = {
  correct: string;
  /** Picked input A's item/branch count, missing the wider-side repeat. */
  inputAOnly: string;
  /** Picked input B's item/branch count. */
  inputBOnly: string;
  /** "Cross-product" misconception (|A| * |B|). */
  multiplied: string;
  /** "Sum" misconception (|A| + |B|) — wrong arithmetic for the rule. */
  sumOf: string;
};

export type MatchingOpSpec = {
  label: { full: string; abbr: string };
  /** Item labels for a single output branch. Receives the matched item
   *  count and a zero-based branch index. Pure naming convenience. */
  itemLabels: (branchIdx: number, count: number) => string[];
  fb: MatchingFeedback;
};

/* ----------------------------- internals ----------------------------- */

/** Build an output tree from per-branch item counts using the op's labels. */
function buildOutput(spec: MatchingOpSpec, branchCount: number, perBranchCounts: number[]): Tree {
  const out: Tree = {};
  for (let i = 0; i < branchCount; i++) {
    const items = spec.itemLabels(i, perBranchCounts[i]);
    out[`{${i}}`] = items;
  }
  return out;
}

/** Count branches in an input tree (single-branch fallback if empty). */
function branchesOf(t: Tree): number {
  return Math.max(1, Object.keys(t).length);
}

/** Total items across a tree's branches. */
function totalItemsOf(t: Tree): number {
  return Object.values(t).reduce((s, b) => s + b.length, 0);
}

/**
 * Generate the matching-rule misconception family. Used by both Circle and
 * Move via `makeMatchingOp` — authoring one of those ops is a 4-line module.
 *
 * Misconceptions:
 *   - inputAOnly:  treated only A's count (forgot the wider-side repeat)
 *   - inputBOnly:  symmetric — treated only B's count
 *   - multiplied:  total = |A| * |B| (cross-product, not branch-by-branch)
 *   - sumOf:       total = |A| + |B| (additive arithmetic for the rule)
 *
 * Distractors are emitted as single-branch trees `{ '{0}': [<N labels>] }`
 * so they render in the same Outline grid the pick variant already uses;
 * the lesson reads numerically because the items are labelled, but the
 * underlying tree shape stays uniform with the expected output.
 */
function genMatchingDistractors(
  spec: MatchingOpSpec,
  inputs: Tree[],
  expected: Tree,
): TreeOption[] {
  const a = inputs[0] ?? {};
  const b = inputs[1] ?? {};

  // For the misconception family we count things at the "outer" level —
  // total items across each input (matches how a learner thinks about
  // "the inputs" before reasoning per-branch).
  const aTotal = Math.max(totalItemsOf(a), branchesOf(a));
  const bTotal = Math.max(totalItemsOf(b), branchesOf(b));

  const seen: Tree[] = [expected];
  const out: TreeOption[] = [];
  const push = (count: number, fb: string) => {
    if (count <= 0) return;
    const tree: Tree = { '{0}': spec.itemLabels(0, count) };
    // Use treeEqual (same comparator the parent dedup + the handle-time
    // semantic check use) so a distractor that happens to equal expected
    // can never slip through and end up as a wrong-marked option with
    // the correct tree.
    if (seen.some((s) => treeEqual(s, tree))) return;
    seen.push(tree);
    out.push({ tree, ok: false, fb });
  };

  push(aTotal, spec.fb.inputAOnly);
  push(bTotal, spec.fb.inputBOnly);
  push(aTotal * bTotal, spec.fb.multiplied);
  push(aTotal + bTotal, spec.fb.sumOf);

  return shuffle(out);
}

/* ----------------------------- factory ------------------------------ */

/**
 * Factory for arity-2 matching-rule node-graph ops. Wires pairMatch into
 * `transform`, fans the op's labels across the resulting branches, and
 * delegates distractor generation to the shared misconception family.
 *
 * A new matching-rule op (e.g. Polyline, Bake) is now a one-call module:
 *
 *   export const polylineOp = makeMatchingOp({
 *     label: { full: 'Polyline', abbr: 'P' },
 *     itemLabels: (bi, n) => Array.from({length:n}, (_, i) => `poly-${bi}-${i}`),
 *     fb: { correct: …, inputAOnly: …, inputBOnly: …, multiplied: …, sumOf: … },
 *   });
 */
export function makeMatchingOp(spec: MatchingOpSpec): NodeGraphOpModule {
  return {
    label: spec.label,
    arity: 2,
    transform: (inputs: Tree[]): Tree => {
      const { branchCount, perBranchCounts } = pairMatch(inputs);
      return buildOutput(spec, branchCount, perBranchCounts);
    },
    genDistractors: (inputs: Tree[], _graph: NodeGraphConfig, expected: Tree) =>
      genMatchingDistractors(spec, inputs, expected),
  };
}

