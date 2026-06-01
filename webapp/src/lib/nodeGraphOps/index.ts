/**
 * Registry of NodeGraph operators. Adding a new concept lesson (Item, Reverse
 * as concept, Circle, Move, etc.) is a new module here — NodeGraph.tsx doesn't
 * need to know.
 *
 * Single-input ops author against `SingleInputOpModule` (transform takes one
 * Tree); the registry wraps them into the canonical multi-input
 * `NodeGraphOpModule` shape so the mechanic only has to handle one form.
 */

import type { NodeGraphOp, Tree, NodeGraphConfig } from '../../types';
import type { NodeGraphOpModule, SingleInputOpModule } from './types';
import { listLengthOp, listLengthCorrectFb } from './listLength';
import { reverseOp, reverseCorrectFb } from './reverse';
import { flattenOp, flattenCorrectFb } from './flatten';
import { trimOp, trimCorrectFb } from './trim';
import { cullEvenOp, cullEvenCorrectFb } from './cullEven';
import { NODES } from '../nodes';

/** Generic correct-answer feedback for ops without a custom string yet. */
const GENERIC_CORRECT_FB = "Right — that's what the op produces here.";

/**
 * Adapter: lift a single-input module into the N-input form by feeding the
 * first input tree through. Lets existing per-op modules stay verbatim.
 */
function liftSingle(m: SingleInputOpModule): NodeGraphOpModule {
  return {
    label: m.label,
    arity: 1,
    transform: (inputs: Tree[]) => m.transform(inputs[0] ?? {}),
    genDistractors: (inputs: Tree[], graph: NodeGraphConfig, expected: Tree) =>
      m.genDistractors(inputs[0] ?? {}, graph, expected),
  };
}

/**
 * Bare-minimum fallback module for ops that don't yet have a tailored library.
 * Used when a lesson wires up `graft`, `simplify`, `sort` as the primary op
 * without us having stood up a full per-op module. Distractors are sparse
 * (input unchanged) — the lesson SHOULD override with its own `treeOptions`
 * if the op is the lesson's actual teaching focus.
 */
function makeFallback(
  label: { full: string; abbr: string },
  transform: (t: Tree) => Tree,
): SingleInputOpModule {
  return {
    label,
    transform,
    genDistractors: (input) => [
      { tree: input, ok: false, fb: "That's the input unchanged — the op didn't fire." },
    ],
  };
}

/**
 * Multi-input fallback used while a multi-input op (circle, move) hasn't
 * been authored yet. Returns the first input verbatim — exists only to
 * keep the `Record<NodeGraphOp, NodeGraphOpModule>` exhaustive. Each
 * real multi-input op replaces this with its own module.
 */
function multiInputFallback(label: { full: string; abbr: string }, arity: number): NodeGraphOpModule {
  return {
    label,
    arity,
    transform: (inputs: Tree[]) => inputs[0] ?? {},
    genDistractors: (inputs, _g, _e) => [
      { tree: inputs[0] ?? {}, ok: false, fb: "That's input A unchanged — op didn't fire." },
    ],
  };
}

export const NODE_GRAPH_OPS: Record<NodeGraphOp, NodeGraphOpModule> = {
  'list-length': liftSingle(listLengthOp),
  flatten: liftSingle(flattenOp),
  reverse: liftSingle(reverseOp),
  trim: liftSingle(trimOp),
  cullEven: liftSingle(cullEvenOp),
  graft: liftSingle(makeFallback({ full: 'Graft', abbr: 'G' }, NODES.graft)),
  simplify: liftSingle(makeFallback({ full: 'Simplify', abbr: 'S' }, NODES.simplify)),
  sort: liftSingle(makeFallback({ full: 'Sort', abbr: '↕' }, NODES.sort)),
  // Multi-input ops — real modules land in the follow-up commit. The
  // fallbacks here keep the registry exhaustive without leaking semantics.
  circle: multiInputFallback({ full: 'Circle', abbr: 'C' }, 2),
  move: multiInputFallback({ full: 'Move', abbr: 'M' }, 2),
};

/** Look up the correct-answer feedback string for a graph config. */
export function correctFb(graph: NodeGraphConfig): string {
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

/** Convenience: ordered list of TreeOption arity for a graph. */
export function arity(graph: NodeGraphConfig): number {
  return NODE_GRAPH_OPS[graph.op].arity ?? 1;
}
