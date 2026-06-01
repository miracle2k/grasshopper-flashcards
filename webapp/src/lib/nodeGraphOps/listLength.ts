/**
 * List Length op module — counts items per branch.
 *
 * Distractors lean into the misconceptions a learner who half-understands
 * the per-branch rule would actually hold:
 *
 *   - the "single total" trap (treating the tree as one flat list)
 *   - per-parent aggregation (rolling up nested counts to their parent path)
 *   - counts attached to the wrong branches (right values, wrong slots)
 *   - "input unchanged" / off-by-one as fallbacks when better options collide
 *
 * Pin modifiers (Flatten on input/output) reshape which distractors are
 * pedagogically interesting — see comments inline.
 */

import type { SingleInputOpModule } from './types';
import type { Tree, TreeOption } from '../../types';
import { NODES } from '../nodes';
import { shuffle } from '../inputGens';

const transform = NODES.listLength;

/** Are two trees structurally equal (same paths in any order, same items in order)? */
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

/** Parent path of "{a;b;c}" is "{a;b}"; of "{0}" is null (already root). */
function parentPath(path: string): string | null {
  const m = path.match(/^\{(.*)\}$/);
  if (!m || m[1] === '') return null;
  const parts = m[1].split(';');
  if (parts.length <= 1) return null;
  return '{' + parts.slice(0, -1).join(';') + '}';
}

/** Sum every count tucked under each parent path; e.g.
 *  input {0;0}:[a,b] {0;1}:[c] {1;0}:[d]  →  output {0}:[3] {1}:[1] */
function perParentRollup(input: Tree): Tree | null {
  const sums: Record<string, number> = {};
  let anyRolled = false;
  for (const [path, items] of Object.entries(input)) {
    const parent = parentPath(path);
    if (parent === null) {
      // Already root — pass through as its own count.
      sums[path] = (sums[path] ?? 0) + items.length;
    } else {
      sums[parent] = (sums[parent] ?? 0) + items.length;
      anyRolled = true;
    }
  }
  if (!anyRolled) return null;
  const out: Tree = {};
  for (const [p, n] of Object.entries(sums)) out[p] = [String(n)];
  return out;
}

/** Shift each branch's count to the NEXT branch's slot (cyclic). Right shape,
 *  wrong slot — forces the learner to verify which branch holds which count. */
function shiftedCounts(input: Tree): Tree | null {
  const entries = Object.entries(input);
  if (entries.length < 2) return null;
  const counts = entries.map(([, items]) => items.length);
  const out: Tree = {};
  entries.forEach(([path], i) => {
    const next = counts[(i + 1) % counts.length];
    out[path] = [String(next)];
  });
  // Skip if every branch already has the same count (shift is a no-op).
  if (counts.every((c) => c === counts[0])) return null;
  return out;
}

/** Items by index instead of count: branch with N items shows [0..N-1].
 *  A learner who confuses List Length with Series/Range picks this. */
function indicesInsteadOfCount(input: Tree): Tree {
  const out: Tree = {};
  for (const [path, items] of Object.entries(input)) {
    out[path] = items.map((_, i) => String(i));
  }
  return out;
}

const FB = {
  correct:
    "Right. List Length runs once per branch, emitting a single-item branch with that branch's count.",
  flattenedCorrect:
    'Right. The F on the input pin flattens the tree first, so List Length sees one branch and emits its total count.',
  outputFlatCorrect:
    'Right. List Length emits one count per branch, then the F on the output pin gathers those counts into a single branch.',
  singleTotal:
    "That's the total across every branch — the answer you'd get if you flattened the input first. List Length without a flatten counts each branch separately.",
  perBranchWhenFlattened:
    "That's the per-branch count — what List Length would emit without the flatten on its input pin. The pin's F mark collapses the tree first.",
  perBranchWhenOutputFlat:
    "That's the per-branch counts before the output flatten. The F on the output pin gathers them into a single branch.",
  parentRollup:
    "Those are per-parent rollups — counts summed up to the parent path. List Length doesn't aggregate across paths; it runs at the exact paths it received.",
  shifted:
    'Right numbers, wrong slots — each count is attached to the wrong branch. List Length keeps each count on its source branch.',
  indices:
    "Those are the item indices (0, 1, 2…), not the count. List Length emits a single number per branch — the count itself, not an index sequence.",
  inputUnchanged:
    "That's the input unchanged — the op didn't fire. The node has to transform something.",
  offByOne: 'Each count is one short — recount each branch.',
};

export const listLengthOp: SingleInputOpModule = {
  label: { full: 'List Length', abbr: 'L' },
  transform,
  genDistractors: (input, graph, expected) => {
    const out: TreeOption[] = [];
    const seen: Tree[] = [expected];
    const push = (tree: Tree | null, fb: string) => {
      if (!tree) return;
      if (seen.some((s) => treeEqual(s, tree))) return;
      seen.push(tree);
      out.push({ tree, ok: false, fb });
    };

    // The strongest distractor pivots on which pin modifiers are active.
    if (graph.inputMod === 'flatten') {
      // For "flattened input" variants, the most natural wrong answer is the
      // per-branch tree (what you'd get without the F on the input).
      const perBranch: Tree = {};
      for (const [p, items] of Object.entries(input)) perBranch[p] = [String(items.length)];
      push(perBranch, FB.perBranchWhenFlattened);
    } else if (graph.outputMod === 'flatten') {
      // For "flattened output" variants, the per-branch tree (the OP's
      // own output, before the F) is the most tempting wrong answer.
      const perBranch: Tree = {};
      for (const [p, items] of Object.entries(input)) perBranch[p] = [String(items.length)];
      push(perBranch, FB.perBranchWhenOutputFlat);
    } else {
      // Plain List Length: the naive "single total" is the classic trap.
      const total = Object.values(input).reduce((s, b) => s + b.length, 0);
      push({ '{0}': [String(total)] }, FB.singleTotal);
    }

    // Same numbers, wrong branches — only meaningful when there are >=2 branches
    // with non-uniform counts.
    push(shiftedCounts(input), FB.shifted);

    // Per-parent rollup — meaningful when the tree has nesting.
    push(perParentRollup(input), FB.parentRollup);

    // Indices instead of counts.
    push(indicesInsteadOfCount(input), FB.indices);

    // Off-by-one fallback.
    if (out.length < 3) {
      const offBy: Tree = {};
      let any = false;
      for (const [p, items] of Object.entries(input)) {
        const n = Math.max(0, items.length - 1);
        offBy[p] = [String(n)];
        if (items.length > 0) any = true;
      }
      if (any) push(offBy, FB.offByOne);
    }

    // Input-unchanged fallback (rarely surfaces — only when everything else collided).
    if (out.length === 0) push(input, FB.inputUnchanged);

    // The mechanic shuffles and caps; just return what we generated.
    return shuffle(out);
  },
};

// Re-export the correct-answer feedback so the mechanic can pull it without
// knowing op-specific wording. Indexed by which pin mods are active.
export function listLengthCorrectFb(graph: import('../../types').NodeGraphConfig): string {
  if (graph.inputMod === 'flatten') return FB.flattenedCorrect;
  if (graph.outputMod === 'flatten') return FB.outputFlatCorrect;
  return FB.correct;
}
