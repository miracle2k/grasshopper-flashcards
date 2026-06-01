/**
 * Cull (true,false) op module — keeps items at even indices (0, 2, 4, …)
 * within each branch and drops the rest.
 *
 * Distractors lean on the classic Cull misconceptions:
 *   - "I kept the wrong half" — odd indices (1, 3, 5, …)
 *   - input unchanged ("Cull didn't fire" / "no items survived removal")
 *   - "I removed every other but kept the second item, not the first" —
 *     the off-by-one form (effectively same as odd-indices, but framed as
 *     the post-shift cull a learner picks when they mis-read the pattern)
 *   - "Cull halved every branch but rebuilt it as a number" — cross-pollution
 *     with List Length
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

/** Keep items at ODD indices (1, 3, 5, …) — the inverted misconception. */
function oddIndices(input: Tree): Tree | null {
  const out: Tree = {};
  let anyDifferent = false;
  for (const [path, items] of Object.entries(input)) {
    const evens = items.filter((_, i) => i % 2 === 0);
    const odds = items.filter((_, i) => i % 2 === 1);
    out[path] = odds;
    if (evens.join() !== odds.join()) anyDifferent = true;
  }
  return anyDifferent ? out : null;
}

/** Per-branch surviving count instead of the surviving items — cross-pollution
 *  with List Length. */
function survivorCounts(input: Tree): Tree | null {
  const out: Tree = {};
  let anyItems = false;
  for (const [path, items] of Object.entries(input)) {
    const n = items.filter((_, i) => i % 2 === 0).length;
    out[path] = [String(n)];
    if (items.length > 0) anyItems = true;
  }
  return anyItems ? out : null;
}

const FB = {
  correct:
    'Right. Indices 0, 2, 4… survive in every branch; the rest are dropped.',
  oddIndices:
    'That kept the ODD indices (1, 3, 5…). The pattern true,false starts with true, so index 0 survives.',
  inputUnchanged:
    'Cull removes items; the surviving branch is shorter than the input.',
  counts:
    "Right structure, wrong content — those are the SURVIVOR counts (List Length on the cull result). Cull keeps the items themselves, not their count.",
};

export const cullEvenOp: SingleInputOpModule = {
  label: { full: 'Cull', abbr: 'C' },
  transform: NODES.cullEven,
  genDistractors: (input, _graph, expected) => {
    const out: TreeOption[] = [];
    const seen: Tree[] = [expected];
    const push = (tree: Tree | null, fb: string) => {
      if (!tree) return;
      if (seen.some((s) => treeEqual(s, tree))) return;
      seen.push(tree);
      out.push({ tree, ok: false, fb });
    };

    push(oddIndices(input), FB.oddIndices);
    push(input, FB.inputUnchanged);
    push(survivorCounts(input), FB.counts);

    return shuffle(out);
  },
};

export function cullEvenCorrectFb(): string {
  return FB.correct;
}
