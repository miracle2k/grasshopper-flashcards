/**
 * Per-op contract for NodeGraph lessons.
 *
 * Each operator the node-graph mechanic can host (List Length, Item, Reverse,
 * Circle, Move, etc.) provides one of these. The mechanic resolves the
 * lesson's `graph.op` to its module and uses:
 *
 *   - `label` to render the node's chrome (full name + 1-letter badge)
 *   - `transform` to compute the expected output given the input(s)
 *   - `genDistractors` to produce multiple-choice wrong answers for Pick mode
 *
 * Arity:
 *   - `arity` (default 1) declares how many input pins the op consumes.
 *     Single-input modules can keep the original `(tree: Tree) => Tree` shape
 *     for `transform`; the registry's adapter wraps them to the N-input form
 *     transparently so no existing op needs to change.
 *   - Multi-input modules (arity >= 2) declare `arity` and write `transform`
 *     and `genDistractors` against an array of input trees in declared order.
 *
 * A lesson can still bypass `genDistractors` by supplying its own
 * `treeOptions` on the lesson definition — useful when a composition is the
 * teaching point and the op's defaults wouldn't capture it.
 */

import type { NodeGraphConfig, Tree, TreeOption } from '../../types';

/**
 * Multi-input form — what the mechanic actually calls. Single-input modules
 * authored against `SingleInputModule` are normalized into this shape by
 * the registry in `index.ts`.
 */
export type NodeGraphOpModule = {
  /** Display labels: full name (e.g. "List Length") and 1-char badge ("L"). */
  label: { full: string; abbr: string };

  /** Number of input pins consumed (default 1). */
  arity?: number;

  /** Pure transform from input trees (in declared order) to output tree. */
  transform: (inputs: Tree[]) => Tree;

  /**
   * Generate Pick-mode distractors. The implementation may inspect the graph
   * config to know which pin modifiers are active, so it can shape distractors
   * that fit "what a learner who half-understands this op + pin modifier set
   * would mistakenly produce".
   *
   * Must return AT LEAST one distractor; the mechanic will fall back to a
   * generic "input unchanged" entry if the array is empty (escape hatch).
   *
   * The mechanic will: prepend the correct option, de-dup against `expected`,
   * cap at 3-4 total choices, and shuffle order.
   */
  genDistractors: (inputs: Tree[], graph: NodeGraphConfig, expected: Tree) => TreeOption[];
};

/**
 * Authoring convenience for single-input ops — the historical shape, kept
 * working verbatim so existing op modules need ZERO changes. The registry
 * normalizes these into `NodeGraphOpModule` via a thin adapter.
 */
export type SingleInputOpModule = {
  label: { full: string; abbr: string };
  transform: (tree: Tree) => Tree;
  genDistractors: (input: Tree, graph: NodeGraphConfig, expected: Tree) => TreeOption[];
};
