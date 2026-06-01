/**
 * Registry of NodeGraph operators. Adding a new concept lesson (Item, Reverse
 * as concept, etc.) is a new module here — NodeGraph.tsx doesn't need to know.
 */

import type { NodeGraphOp } from '../../types';
import type { NodeGraphOpModule } from './types';
import { listLengthOp, listLengthCorrectFb } from './listLength';
import { reverseOp, reverseCorrectFb } from './reverse';
import { flattenOp, flattenCorrectFb } from './flatten';
import { trimOp, trimCorrectFb } from './trim';
import { cullEvenOp, cullEvenCorrectFb } from './cullEven';
import { NODES } from '../nodes';

/** Generic correct-answer feedback for ops without a custom string yet. */
const GENERIC_CORRECT_FB = "Right — that's what the op produces here.";

/**
 * Bare-minimum fallback module for ops that don't yet have a tailored library.
 * Used when a lesson wires up `graft`, `simplify`, `sort` as the primary op
 * without us having stood up a full per-op module. Distractors are sparse
 * (input unchanged) — the lesson SHOULD override with its own `treeOptions`
 * if the op is the lesson's actual teaching focus.
 */
function makeFallback(
  label: { full: string; abbr: string },
  transform: (t: import('../../types').Tree) => import('../../types').Tree,
): NodeGraphOpModule {
  return {
    label,
    transform,
    genDistractors: (input) => [
      { tree: input, ok: false, fb: "That's the input unchanged — the op didn't fire." },
    ],
  };
}

export const NODE_GRAPH_OPS: Record<NodeGraphOp, NodeGraphOpModule> = {
  'list-length': listLengthOp,
  flatten: flattenOp,
  reverse: reverseOp,
  trim: trimOp,
  cullEven: cullEvenOp,
  graft: makeFallback({ full: 'Graft', abbr: 'G' }, NODES.graft),
  simplify: makeFallback({ full: 'Simplify', abbr: 'S' }, NODES.simplify),
  sort: makeFallback({ full: 'Sort', abbr: '↕' }, NODES.sort),
};

/** Look up the correct-answer feedback string for a graph config. */
export function correctFb(graph: import('../../types').NodeGraphConfig): string {
  switch (graph.op) {
    case 'list-length':
      return listLengthCorrectFb(graph);
    case 'reverse':
      return reverseCorrectFb();
    case 'flatten':
      return flattenCorrectFb();
    case 'trim':
      return trimCorrectFb();
    case 'cullEven':
      return cullEvenCorrectFb();
    default:
      return GENERIC_CORRECT_FB;
  }
}
