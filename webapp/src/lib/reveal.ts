/**
 * Reveal-on-resolve helper. When a mechanic (predict-output, multiple-choice)
 * has a `reveal: { transform }` hint and the user picks the correct answer,
 * the input outline morphs into the post-operation outline. The morph is a
 * FLIP-flavour transition: shared pills (matched by text content) glide from
 * their input position to their output position; pills that don't carry over
 * cross-fade in place.
 *
 * The animation timing is deliberately modest (~500ms): noticeable enough to
 * communicate "the operation happened" without dragging the quiz flow.
 *
 * This file is the data side of the reveal — it computes the post-transform
 * tree for a given NodeOpName. The actual DOM animation reuses lib/flip.ts.
 */
import type { NodeOpName, Tree } from '../types';
import { NODES } from './nodes';

/** Resolve a reveal.transform string into the matching NODES op, applied to
 *  the input tree. Returns null if the transform name is unknown — the
 *  caller should fall back to no reveal in that case. */
export function applyReveal(transform: string | undefined, input: Tree): Tree | null {
  if (!transform) return null;
  const fn = (NODES as Record<string, ((t: Tree) => Tree) | undefined>)[transform as NodeOpName];
  if (typeof fn !== 'function') return null;
  try {
    return fn(input);
  } catch {
    return null;
  }
}

/** Duration in ms for the morph animation. Keep modest — the goal is "show
 *  the operation happened", not a showpiece. */
export const REVEAL_DURATION_MS = 500;
