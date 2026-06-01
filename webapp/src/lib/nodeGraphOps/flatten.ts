/**
 * Flatten op module — gathers every item from every branch into a single
 * branch at {0}, preserving order (branch order, then within-branch order).
 *
 * Distractors lean on the half-understandings a learner who only sort of gets
 * Flatten would actually hold:
 *   - "Flatten splits items between branches" (it partitioned, but kept >1
 *     branch — the user understood "merge" as "redistribute")
 *   - "Flatten only lifts ONE level of depth" (kept a deeper-than-{0} path)
 *   - "Flatten reverses everything end-to-end while merging" (right shape,
 *     wrong order)
 *   - input-unchanged as a last-resort fallback
 */

import type { SingleInputOpModule } from './types';
import type { Tree, TreeOption } from '../../types';
import { NODES } from '../nodes';
import { shuffle } from '../inputGens';

/** Structural tree equality (paths + ordered items). */
function treeEqual(a: Tree, b: Tree): boolean {
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (const k of ak) {
    if (!(k in b)) return false;
    const av = a[k], bv = b[k];
    if (av.length !== bv.length) return false;
    for (let i = 0; i < av.length; i++) if (av[i] !== bv[i]) return false;
  }
  return true;
}

/** All items, but split across {0} and {1} at the midpoint. Models the
 *  "flatten as partition" misconception. Only meaningful when >= 2 items. */
function partitionedFlatten(input: Tree): Tree | null {
  const all: string[] = [];
  for (const items of Object.values(input)) all.push(...items);
  if (all.length < 2) return null;
  const mid = Math.max(1, Math.floor(all.length / 2));
  const a = all.slice(0, mid);
  const b = all.slice(mid);
  if (b.length === 0) return null;
  return { '{0}': a, '{1}': b };
}

/** Items merged but at {0;0} instead of {0} — "only lifted one level" trap. */
function keptDeeperDepth(input: Tree): Tree | null {
  const all: string[] = [];
  for (const items of Object.values(input)) all.push(...items);
  if (all.length === 0) return null;
  return { '{0;0}': all };
}

/** All items, on one branch, but reversed. "Right destination, wrong order." */
function flattenedAndReversed(input: Tree): Tree | null {
  const all: string[] = [];
  for (const items of Object.values(input)) all.push(...items);
  if (all.length < 2) return null;
  // Skip if reverse is a no-op (palindrome).
  const rev = [...all].reverse();
  if (rev.join() === all.join()) return null;
  return { '{0}': rev };
}

const FB = {
  correct: 'Right. Every item, in branch order, on one branch at {0}.',
  partition:
    "Flatten doesn't split items between branches; it gathers them all into one.",
  deeperDepth: 'Flatten lifts back to {0} — no inner depth survives.',
  reversed:
    'Right items, wrong order — flatten preserves the branch-then-item order it found.',
  inputUnchanged:
    "That's the input unchanged. Flatten always collapses to a single branch.",
};

export const flattenOp: SingleInputOpModule = {
  label: { full: 'Flatten', abbr: 'F' },
  transform: NODES.flatten,
  genDistractors: (input, _graph, expected) => {
    const out: TreeOption[] = [];
    const seen: Tree[] = [expected];
    const push = (tree: Tree | null, fb: string) => {
      if (!tree) return;
      if (seen.some((s) => treeEqual(s, tree))) return;
      seen.push(tree);
      out.push({ tree, ok: false, fb });
    };

    push(partitionedFlatten(input), FB.partition);
    push(keptDeeperDepth(input), FB.deeperDepth);
    push(flattenedAndReversed(input), FB.reversed);

    // Final fallback — surfaces only when richer distractors collide.
    if (out.length < 2) push(input, FB.inputUnchanged);

    return shuffle(out);
  },
};

export function flattenCorrectFb(): string {
  return FB.correct;
}
