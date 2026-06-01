/**
 * Per-op contract for NodeGraph lessons.
 *
 * Each operator the node-graph mechanic can host (List Length, Item, Reverse,
 * etc.) provides one of these. The mechanic resolves the lesson's `graph.op`
 * to its module and uses:
 *
 *   - `label` to render the node's chrome (full name + 1-letter badge)
 *   - `transform` to compute the expected output given an input
 *   - `genDistractors` to produce multiple-choice wrong answers for Pick mode
 *
 * A lesson can still bypass `genDistractors` by supplying its own
 * `treeOptions` on the lesson definition — useful when a composition is the
 * teaching point and the op's defaults wouldn't capture it.
 */

import type { NodeGraphConfig, Tree, TreeOption } from '../../types';

export type NodeGraphOpModule = {
  /** Display labels: full name (e.g. "List Length") and 1-char badge ("L"). */
  label: { full: string; abbr: string };

  /** Pure transform from input tree to output tree (the op itself, no pin mods). */
  transform: (tree: Tree) => Tree;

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
  genDistractors: (input: Tree, graph: NodeGraphConfig, expected: Tree) => TreeOption[];
};
