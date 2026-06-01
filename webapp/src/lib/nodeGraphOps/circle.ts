/**
 * Circle op module — arity-2 matching rule: one circle per (point, radius)
 * pair. The teaching point isn't the geometry; it's that Grasshopper pairs
 * across the two inputs using the matching rule (shorter side repeats its
 * last value to make up the difference).
 *
 * Everything mechanical lives in `./matching.ts`; this file is the
 * declarative spec — labels + correct/distractor copy + per-branch item
 * labels for the output. A new matching-rule op (e.g. Polyline taking
 * points + segment counts) is a sibling file the same shape and size.
 */

import { makeMatchingOp } from './matching';

const FB = {
  correct:
    'Right. Circle pairs each point with each radius; the shorter side repeats its last value to match the longer side.',
  inputAOnly:
    "That's the point count — but radii drive the pairing too. The shorter side repeats; you don't ignore the longer one.",
  inputBOnly:
    "That's the radius count alone. Matching uses both inputs; if one is shorter it repeats its last value.",
  multiplied:
    "That's the cross-product — every point paired with every radius. Grasshopper doesn't multiply; it pairs item-by-item with the shorter side repeating.",
  sumOf:
    "That's points + radii. The matching rule isn't additive — it's the longer side's count, with the shorter side repeating.",
};

export const circleOp = makeMatchingOp({
  label: { full: 'Circle', abbr: 'C' },
  itemLabels: (_bi, count) =>
    Array.from({ length: count }, (_, i) => `circle-${i + 1}`),
  fb: FB,
});

export function circleCorrectFb(): string {
  return FB.correct;
}
