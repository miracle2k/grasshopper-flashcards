/**
 * Reverse op module — flips items end-to-end within each branch.
 *
 * Distractors target the common misconceptions:
 *   - "Reverse splits the list" (confusing it with graft)
 *   - "Reverse just shifts" (only the last item moved to the front)
 *   - "Reverse flips the BRANCH order" (right shape, wrong axis — only
 *     interesting when there's more than one branch)
 *   - input-unchanged as a final fallback
 */

import type { SingleInputOpModule } from './types';
import type { NodeGraphConfig, PinModifier, Tree, TreeOption } from '../../types';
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

/** Shift each branch's items by one (last → front). A learner who confuses
 *  reverse with shift picks this. */
function shiftLastToFront(input: Tree): Tree | null {
  const out: Tree = {};
  let anyChanged = false;
  for (const [path, items] of Object.entries(input)) {
    if (items.length < 2) {
      out[path] = [...items];
      continue;
    }
    out[path] = [items[items.length - 1], ...items.slice(0, -1)];
    anyChanged = true;
  }
  return anyChanged ? out : null;
}

/** Reverse the BRANCH order (keys flipped) while keeping items intact.
 *  Right-shape misconception: "I reversed something — but I reversed the
 *  wrong axis." Only emit when the branch order actually differs. */
function reverseBranchOrder(input: Tree): Tree | null {
  const entries = Object.entries(input);
  if (entries.length < 2) return null;
  const out: Tree = {};
  for (let i = entries.length - 1; i >= 0; i--) {
    const [path, items] = entries[i];
    out[path] = [...items];
  }
  // Skip if reversing keys is identical (e.g. only one branch effectively).
  const keysA = Object.keys(input);
  const keysB = Object.keys(out);
  if (keysA.every((k, i) => k === keysB[i])) return null;
  return out;
}

/** Each branch grafted: items at {p} become items at {p;0}, {p;1}, ...
 *  (existing L04 distractor: "that's a graft, splits one into many"). */
function graftDistractor(input: Tree): Tree {
  return NODES.graft(input);
}

function applyPinMod(tree: Tree, mod: PinModifier): Tree {
  if (!mod) return tree;
  if (mod === 'flatten') return NODES.flatten(tree);
  return NODES.graft(tree);
}

function applyPinModMaybe(tree: Tree | null, mod: PinModifier): Tree | null {
  return tree ? applyPinMod(tree, mod) : null;
}

function effectiveReverse(input: Tree, graph: NodeGraphConfig): { preInput: Tree; opOut: Tree; finalOut: Tree } {
  const preInput = applyPinMod(input, graph.inputMod ?? null);
  const opOut = NODES.reverse(preInput);
  const finalOut = applyPinMod(opOut, graph.outputMod ?? null);
  return { preInput, opOut, finalOut };
}

const FB = {
  correct:
    'Right. Reverse flips items end-to-end within each branch — the count and the path stay the same.',
  flattenInputCorrect:
    'Right. The input pin flattens first, so Reverse sees one long branch and flips that whole sequence.',
  graftInputCorrect:
    'Right. The input pin grafts first; each item is alone in its own branch, so Reverse has no within-branch order left to change.',
  flattenOutputCorrect:
    'Right. Reverse flips each branch first, then the output pin flattens those reversed branches into one branch.',
  graftOutputCorrect:
    'Right. Reverse flips each branch first, then the output pin grafts each resulting item into its own child branch.',
  ignoredInputFlatten:
    "That ignores the input pin's Flatten mark. Flatten happens before Reverse sees the data.",
  ignoredInputGraft:
    "That ignores the input pin's Graft mark. Graft happens before Reverse sees the data.",
  ignoredOutputFlatten:
    "That's the Reverse result before the output Flatten mark gathers it into one branch.",
  ignoredOutputGraft:
    "That's the Reverse result before the output Graft mark splits items into child branches.",
  graft:
    "That's a graft — splits one branch into many. Reverse keeps the branch structure intact unless a Graft pin mark is present.",
  shift:
    "That's a shift — only the last item moved to the front. Reverse flips the whole sequence end-to-end within each branch.",
  branchOrder:
    "Reversed shape, wrong axis — that's the branch order flipped, not the items within each branch. Reverse acts inside each branch.",
  inputUnchanged:
    "That's the input unchanged. Reverse always changes order unless every affected branch has only one item.",
};

export const reverseOp: SingleInputOpModule = {
  label: { full: 'Reverse', abbr: 'R' },
  transform: NODES.reverse,
  genDistractors: (input, graph, expected) => {
    const out: TreeOption[] = [];
    const seen: Tree[] = [expected];
    const { preInput, opOut } = effectiveReverse(input, graph);
    const outputMod = graph.outputMod ?? null;
    const push = (tree: Tree | null, fb: string) => {
      if (!tree) return;
      if (seen.some((s) => treeEqual(s, tree))) return;
      seen.push(tree);
      out.push({ tree, ok: false, fb });
    };

    // Pin-modifier misconceptions first: learners often perform Reverse but
    // forget whether the F/G mark happens before or after the component.
    if (graph.inputMod) {
      const noInputMod = applyPinMod(NODES.reverse(input), outputMod);
      push(
        noInputMod,
        graph.inputMod === 'flatten' ? FB.ignoredInputFlatten : FB.ignoredInputGraft,
      );
    }
    if (outputMod) {
      push(
        opOut,
        outputMod === 'flatten' ? FB.ignoredOutputFlatten : FB.ignoredOutputGraft,
      );
    }

    // Strong misconception: confusing Reverse with Graft, applied to the data
    // as it reaches the component's input pin.
    push(applyPinMod(graftDistractor(preInput), outputMod), FB.graft);

    // Shift confusion — only one item moved inside each effective branch.
    push(applyPinModMaybe(shiftLastToFront(preInput), outputMod), FB.shift);

    // Branch-order flip — meaningful only with multiple branches that have
    // a distinguishable order.
    push(applyPinModMaybe(reverseBranchOrder(preInput), outputMod), FB.branchOrder);

    // Input unchanged — final fallback when all richer distractors collide
    // (e.g. single-item-per-branch after an input graft).
    if (out.length < 2) push(applyPinMod(preInput, outputMod), FB.inputUnchanged);

    return shuffle(out);
  },
};

export function reverseCorrectFb(graph?: NodeGraphConfig): string {
  if (graph?.inputMod === 'flatten') return FB.flattenInputCorrect;
  if (graph?.inputMod === 'graft') return FB.graftInputCorrect;
  if (graph?.outputMod === 'flatten') return FB.flattenOutputCorrect;
  if (graph?.outputMod === 'graft') return FB.graftOutputCorrect;
  return FB.correct;
}
