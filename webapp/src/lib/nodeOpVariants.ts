import type { Lesson, NodeGraphConfig, NodeGraphMode, NodeGraphOp, PinModifier } from '../types';

/**
 * Programmatic generation of node-graph lesson variants.
 *
 * A node-graph card teaches an operator (Reverse, List Length, …) running
 * inside a Source → Op → Panel canvas. Difficulty grows along two
 * orthogonal axes:
 *
 *   1. Pin modifiers — flatten / graft can be set on the operator's input
 *      pin, output pin, or both. Each modifier set is +1 point in the
 *      difficulty classifier (`computeCardDifficulty`).
 *   2. Answer family — pick (multiple choice over candidate trees) or
 *      build (the user constructs the output by hand). Build adds +2.
 *
 * Hand-writing every combination per lesson is repetitive: 9 mod configs
 * (none, four single-mod, four combined-mod) × 2 modes = 18 variants per
 * op. This helper builds the entire matrix from a single op + label, so a
 * new node-op lesson just plugs in `...makeNodeOpVariantMatrix('graft',
 * 'Graft')` and the difficulty distribution falls out of the same
 * classifier that scores all other cards.
 */

type ModConfig = {
  inputMod?: PinModifier;
  outputMod?: PinModifier;
};

/** All single + combined pin-modifier configurations on (input × output). */
const MOD_CONFIGS: ModConfig[] = [
  {},
  { inputMod: 'flatten' },
  { inputMod: 'graft' },
  { outputMod: 'flatten' },
  { outputMod: 'graft' },
  { inputMod: 'flatten', outputMod: 'flatten' },
  { inputMod: 'flatten', outputMod: 'graft' },
  { inputMod: 'graft', outputMod: 'flatten' },
  { inputMod: 'graft', outputMod: 'graft' },
];

/** Human-readable phrase describing the pin modifiers in a config. */
function modPhrase(m: ModConfig): string {
  const i = m.inputMod ? `${m.inputMod} on the input pin` : '';
  const o = m.outputMod ? `${m.outputMod} on the output pin` : '';
  if (i && o) return `${i} and ${o}`;
  return i || o;
}

/** Short label suffix for a mod config — fits into the variant pill. */
function modLabel(m: ModConfig): string {
  const parts: string[] = [];
  if (m.inputMod) parts.push(`${m.inputMod === 'flatten' ? 'F' : 'G'} in`);
  if (m.outputMod) parts.push(`${m.outputMod === 'flatten' ? 'F' : 'G'} out`);
  return parts.join(' · ');
}

function buildPrompt(opLabel: string, m: ModConfig, mode: NodeGraphMode): string {
  const phrase = modPhrase(m);
  const action = mode === 'pick' ? 'Pick the output.' : 'Build the output.';
  if (!phrase) {
    return `<strong>${opLabel}</strong> runs on this tree. ${action}`;
  }
  return `<strong>${opLabel}</strong> with <strong>${phrase}</strong>. ${action}`;
}

type Variant = Partial<Lesson> & { label: string };

function buildVariant(
  op: NodeGraphOp,
  opLabel: string,
  m: ModConfig,
  mode: NodeGraphMode,
): Variant {
  const graph: NodeGraphConfig = { op };
  if (m.inputMod) graph.inputMod = m.inputMod;
  if (m.outputMod) graph.outputMod = m.outputMod;
  const ml = modLabel(m);
  const baseLabel = mode === 'pick' ? opLabel : `${opLabel} · build`;
  const label = ml ? `${baseLabel} · ${ml}` : baseLabel;
  return {
    label,
    mechanic: 'node-graph',
    graph,
    mode,
    prompt: buildPrompt(opLabel, m, mode),
  };
}

export type NodeOpVariantMatrixOpts = {
  /** Skip build-mode variants for combined-mod configs — build of nested
   *  modifiers is rarely the most useful drill and adds variant noise. */
  combinedBuild?: boolean;
};

/**
 * Build the full variant matrix for a node-op lesson: 9 modifier configs
 * (none, 4 single, 4 combined) × {pick, build} = up to 18 variants.
 *
 * The difficulty classifier scores each automatically:
 *   - tier (lesson) + branches/depth (input) + pin mods (+1 each)
 *     + build (+2). So pick + no-mod is easy, build + combined-mods is
 *     hard, and everything in between distributes naturally across L1–L5.
 */
export function makeNodeOpVariantMatrix(
  op: NodeGraphOp,
  opLabel: string,
  opts: NodeOpVariantMatrixOpts = {},
): Variant[] {
  const out: Variant[] = [];
  for (const m of MOD_CONFIGS) {
    const isCombined = m.inputMod != null && m.outputMod != null;
    out.push(buildVariant(op, opLabel, m, 'pick'));
    const includeBuild = !isCombined || opts.combinedBuild;
    if (includeBuild) out.push(buildVariant(op, opLabel, m, 'build'));
  }
  return out;
}
