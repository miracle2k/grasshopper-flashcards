/**
 * Trim op module — drops the last digit from every path, concatenating items
 * from sibling branches that collapse into the same parent.
 *
 * Distractors target the misconceptions a half-understanding learner holds:
 *   - input unchanged ("Trim didn't fire" / "Trim only touches the items")
 *   - empty path `{}` (Trim went too far; "removed the last digit even
 *     when only one digit existed")
 *   - per-branch counts (cross-pollutes with List Length — same shape, but
 *     items got replaced by their counts)
 *   - trimmed from the FRONT (cross-misconception with Simplify) — only
 *     when input has a shared leading digit
 */

import type { SingleInputOpModule } from './types';
import type { Tree, TreeOption } from '../../types';
import { NODES } from '../nodes';
import { shuffle } from '../inputGens';
import { parsePath, fmtPath } from '../tree';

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

/** All items collected onto the empty path `{}`. The "trim went too far"
 *  misconception. */
function emptyPathCollapse(input: Tree): Tree | null {
  const all: string[] = [];
  for (const items of Object.values(input)) all.push(...items);
  if (all.length === 0) return null;
  return { '{}': all };
}

/** Right structure (post-trim paths), but per-branch counts instead of items.
 *  Cross-pollution with List Length — same shape, different content. */
function perBranchCounts(input: Tree): Tree | null {
  // Compute the post-trim shape first.
  const out: Tree = {};
  for (const [path, items] of Object.entries(input)) {
    const parts = parsePath(path);
    const trimmed = parts.slice(0, Math.max(1, parts.length - 1));
    const key = fmtPath(trimmed);
    out[key] = (out[key] || []).concat(items);
  }
  // Skip if there are no items at all (nothing to count).
  if (Object.values(out).every((v) => v.length === 0)) return null;
  const counts: Tree = {};
  for (const [k, v] of Object.entries(out)) counts[k] = [String(v.length)];
  return counts;
}

/** Trim from the FRONT instead of the back — cross-misconception with
 *  Simplify. Only emit when at least one path has >=2 digits AND removing
 *  the leading digit yields a different shape. */
function trimFromFront(input: Tree): Tree | null {
  const out: Tree = {};
  let anyMultiDigit = false;
  for (const [path, items] of Object.entries(input)) {
    const parts = parsePath(path);
    if (parts.length >= 2) anyMultiDigit = true;
    const newParts = parts.length > 1 ? parts.slice(1) : parts;
    const key = fmtPath(newParts);
    out[key] = (out[key] || []).concat(items);
  }
  if (!anyMultiDigit) return null;
  return out;
}

const FB = {
  correct:
    'Right. Every path loses its last digit; sibling branches that collapse together concatenate their items in order.',
  inputUnchanged:
    "That's the input unchanged. Trim modifies the paths — it always fires.",
  emptyPath:
    "Trim leaves at least one digit; it doesn't produce empty paths.",
  counts:
    "Right shape — wrong content. Those are per-branch counts (List Length's job). Trim keeps the original items, it just rewrites their paths.",
  fromFront:
    "That trimmed the FRONT digit, like Simplify. Trim removes the LAST digit of each path.",
};

export const trimOp: SingleInputOpModule = {
  label: { full: 'Trim', abbr: 'T' },
  transform: (tree) => NODES.trim(tree),
  genDistractors: (input, _graph, expected) => {
    const out: TreeOption[] = [];
    const seen: Tree[] = [expected];
    const push = (tree: Tree | null, fb: string) => {
      if (!tree) return;
      if (seen.some((s) => treeEqual(s, tree))) return;
      seen.push(tree);
      out.push({ tree, ok: false, fb });
    };

    push(input, FB.inputUnchanged);
    push(emptyPathCollapse(input), FB.emptyPath);
    push(perBranchCounts(input), FB.counts);
    push(trimFromFront(input), FB.fromFront);

    return shuffle(out);
  },
};

export function trimCorrectFb(): string {
  return FB.correct;
}
