/**
 * Move op module — arity-2 matching rule: one moved shape per (shape, vector)
 * pair. The teaching point is "the wider branch count wins; the shorter side
 * repeats its last branch" — exactly the same matching rule Circle uses, but
 * exercised at the BRANCH axis instead of the within-branch item axis.
 *
 * Everything mechanical lives in `./matching.ts`; this file declares the
 * op's labels and the per-branch item naming convention. A new
 * matching-rule op is a sibling file of the same shape and size.
 */

import { makeMatchingOp } from './matching';

const FB = {
  correct:
    'Right. Move pairs each shape with each vector; when one input has fewer branches, its last branch repeats to match the wider one.',
  inputAOnly:
    "That's the shape count — but the vector input drives pairing too. When one side has fewer branches, the shorter repeats; you don't ignore the longer.",
  inputBOnly:
    "That's the vector count alone. Matching uses both inputs; the shorter side repeats its last branch to keep pace with the longer.",
  multiplied:
    "That's every shape moved by every vector — a cross-product. Move pairs branch-by-branch with the shorter side repeating, not all-to-all.",
  sumOf:
    "That's shapes + vectors. The matching rule isn't additive — it's the wider side's branch count, with the shorter side repeating.",
};

/** Output items per branch are named by zero-based branch letter so the
 *  pick options READ as "moved-A1, moved-A2 in branch 0; moved-B1 in
 *  branch 1" — the alphabet hint keeps the visual disambiguated across
 *  output branches when the branch counts are close. */
const BRANCH_LETTERS = 'ABCDEFGHIJKLMN'.split('');

export const moveOp = makeMatchingOp({
  label: { full: 'Move', abbr: 'M' },
  itemLabels: (bi, count) =>
    Array.from({ length: count }, (_, i) => `moved-${BRANCH_LETTERS[bi] ?? bi}${i + 1}`),
  fb: FB,
});

export function moveCorrectFb(): string {
  return FB.correct;
}
