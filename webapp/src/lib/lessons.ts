import type { GeneratedPayload, Lesson, Tree } from '../types';
import { NODES } from './nodes';
import { inputGens, randInt, shuffle } from './inputGens';
import { genChooseNode, genPredict } from './generators';
import { makeNodeOpVariantMatrix } from './nodeOpVariants';

/** Pull only the combined-modifier variants out of the full matrix —
 *  used to append harder configs to lessons that already hand-crafted the
 *  simpler single-mod variants with bespoke prompts. */
function combinedModVariants(
  op: import('../types').NodeGraphOp,
  opLabel: string,
  opts?: import('./nodeOpVariants').NodeOpVariantMatrixOpts,
): Array<Partial<Lesson> & { label: string }> {
  return makeNodeOpVariantMatrix(op, opLabel, opts).filter((v) => {
    const g = v.graph;
    if (!g) return false;
    if (!('inputMod' in g)) return false;
    return g.inputMod != null && g.outputMod != null;
  });
}

/**
 * Ported lesson registry. Excludes:
 *   - Practical-SVG lessons L40–L50 (need SVG visuals we're not porting)
 *   - Sequence + tap-rows mechanics (not implemented in the webapp's mechanic set)
 *   - L31 (recognise-paths over a literal label list — would need its own mechanic)
 *   - L14 ("How many items survive flatten?") — structurally identical to
 *     L26's "Flatten on input" node-graph variant, which covers the same
 *     teaching point (per-branch listLength after a flatten on the input
 *     pin) inside the canonical canvas. L26 subsumes it.
 *
 * Everything else: multiple-choice, predict-output, choose-node, place-items,
 * place-build, tap-items, node-graph. Generators come along so Quiz cards
 * are random by default.
 */
export const LESSONS: Lesson[] = [
  // ---------- ONE-DRAWER OPERATIONS ----------
  {
    id: 'L04',
    tier: 2,
    topic: 'one-drawer',
    title: 'Reverse a list',
    mechanic: 'node-graph',
    graph: { op: 'reverse' },
    mode: 'pick',
    prompt: 'Reverse runs on this tree. Pick the output.',
    input: { '{0}': ['a', 'b'], '{1}': ['c', 'd', 'e'] },
    // Reverse is a per-branch operation, so the generator deliberately varies
    // the input TREE shape (root branches, nested branches, shared parents),
    // not just the number of items on a single {0} branch. About a third of
    // draws use a mixed-depth tree so the user encounters branches at
    // different path depths — Reverse still treats each branch independently
    // and the difficulty classifier adds +1 for the mixed-depth shape.
    generate: () => ({
      input: Math.random() < 0.35 ? inputGens.mixedDepthTree() : inputGens.branchyList(),
    }),
    variants: [
      {
        label: 'Pick the result',
        mechanic: 'node-graph',
        graph: { op: 'reverse' },
        mode: 'pick',
        prompt: 'Reverse runs on this tree. Pick the output.',
      },
      {
        label: 'Build the reverse',
        mechanic: 'node-graph',
        graph: { op: 'reverse' },
        mode: 'build',
        prompt: 'Reverse runs on this tree. Build the output: keep the paths, reverse the items inside each branch.',
        hint: 'Reverse works per branch: the branch paths stay put; only item order changes inside each branch.',
      },
      {
        label: 'Flatten input · pick',
        mechanic: 'node-graph',
        graph: { op: 'reverse', inputMod: 'flatten' },
        mode: 'pick',
        prompt: 'The Reverse node has <strong>Flatten</strong> on its input pin. Pick the output.',
      },
      {
        label: 'Flatten input · build',
        mechanic: 'node-graph',
        graph: { op: 'reverse', inputMod: 'flatten' },
        mode: 'build',
        prompt: 'The Reverse node flattens its input first. Build the single-branch reversed output.',
        hint: 'Flatten first gathers every item to {0}; Reverse then flips that one long branch.',
      },
      {
        label: 'Graft input · pick',
        mechanic: 'node-graph',
        graph: { op: 'reverse', inputMod: 'graft' },
        mode: 'pick',
        prompt: 'The Reverse node has <strong>Graft</strong> on its input pin. Pick the output.',
      },
      {
        label: 'Graft input · build',
        mechanic: 'node-graph',
        graph: { op: 'reverse', inputMod: 'graft' },
        mode: 'build',
        prompt: 'The Reverse node grafts its input first. Build the output tree.',
        hint: 'Graft first gives each item its own branch; Reverse has nothing to flip inside single-item branches.',
      },
      {
        label: 'Flatten output · pick',
        mechanic: 'node-graph',
        graph: { op: 'reverse', outputMod: 'flatten' },
        mode: 'pick',
        prompt: 'The Reverse node has <strong>Flatten</strong> on its output pin. Pick the output.',
      },
      {
        label: 'Flatten output · build',
        mechanic: 'node-graph',
        graph: { op: 'reverse', outputMod: 'flatten' },
        mode: 'build',
        prompt: 'Reverse runs per branch, then its output pin flattens the result. Build the output.',
        hint: 'Reverse each branch first; then gather those reversed branches into one {0} branch.',
      },
      {
        label: 'Graft output · pick',
        mechanic: 'node-graph',
        graph: { op: 'reverse', outputMod: 'graft' },
        mode: 'pick',
        prompt: 'The Reverse node has <strong>Graft</strong> on its output pin. Pick the output.',
      },
      {
        label: 'Graft output · build',
        mechanic: 'node-graph',
        graph: { op: 'reverse', outputMod: 'graft' },
        mode: 'build',
        prompt: 'Reverse runs per branch, then its output pin grafts the result. Build the output.',
        hint: 'Reverse items inside each branch first; then each output item gets its own child branch.',
      },
      // Combined-modifier variants — both pins set. Generated from the
      // shared matrix so every node-op can pick up the same combos with
      // one line. Build mode included so the user gets to construct the
      // gnarlier compositions too — these land in the higher difficulty
      // buckets via `computeCardDifficulty`'s modifierPoints sum.
      ...combinedModVariants('reverse', 'Reverse', { combinedBuild: true }),
    ],
  },

  // ---------- THE REVEAL: GRAFT ----------
  {
    id: 'L07',
    tier: 1,
    topic: 'graft',
    mechanic: 'predict-output',
    title: 'What graft does',
    reveal: { transform: 'graft' },
    prompt: 'Graft runs on this list. Pick the output.',
    input: { '{0}': ['a', 'b', 'c'] },
    options: [
      {
        tree: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] },
        ok: true,
        fb: 'Right — graft gives each item its own new branch under {0}.',
      },
      {
        tree: { '{0}': ['a', 'b', 'c'] },
        ok: false,
        fb: "That's the input. Graft adds a level of depth — items don't stay on the same branch.",
      },
      {
        tree: { '{0;0}': ['a', 'b', 'c'] },
        ok: false,
        fb: 'Graft puts ONE item per new branch, not many items under a single deeper path.',
      },
    ],
    generate: genPredict({
      // Prefix items with 'pt ' so the abstraction lands more
      // tangibly at L1 — "you have three points; graft puts each on its
      // own branch" reads better than naked letters.
      inputGen: () => inputGens.flatList(3, 5, 'pt '),
      transform: (input) => NODES.graft(input),
      correctFb: 'Right — graft gives each item its own new branch under {0}.',
      distractorFns: [
        (input) => ({
          tree: { '{0}': [...input['{0}']] },
          fb: "That's the input. Graft adds a level of depth — items don't stay on the same branch.",
        }),
        (input) => ({
          tree: { '{0;0}': [...input['{0}']] },
          fb: 'Graft puts ONE item per new branch, not many items under a single deeper path.',
        }),
      ],
    }),
  },
  {
    id: 'L08',
    tier: 2,
    topic: 'graft',
    title: 'Place after graft',
    mechanic: 'place-items',
    variants: [
      {
        label: 'Place into slots',
        mechanic: 'place-items',
        prompt:
          'Graft runs on this list. Drag each item into the branch where it lands after graft.',
        hint: 'Graft keeps order: the first item gets the first new path.',
      },
      {
        label: 'Build the tree',
        mechanic: 'place-build',
        prompt:
          'Graft runs on this list. Drop each item into the "new branch" zone.',
        hint: 'Order matters: drop items in the same order they appear in the input.',
        goal: 'graft',
      },
    ],
    input: { '{0}': ['x', 'y'] },
    branches: [
      { path: '{0;0}', expect: ['x'] },
      { path: '{0;1}', expect: ['y'] },
    ],
    prompt:
      'Graft runs on this list. Drag each item into the branch where it lands after graft.',
    hint: 'Graft keeps order: the first item gets the first new path.',
    generate: () => {
      // Tangible 'pt'-prefixed items match the L07 intro lesson and
      // make the "drop each point into its own branch" framing land.
      const input = inputGens.flatList(2, 4, 'pt ');
      const grafted = NODES.graft(input);
      const branches = Object.entries(grafted).map(([path, expect]) => ({ path, expect }));
      return { input, branches, goal: 'graft' as const };
    },
  },
  {
    id: 'L10',
    tier: 3,
    topic: 'graft',
    mechanic: 'choose-node',
    title: 'One branch to many',
    prompt: 'The single branch on the left has become three single-item branches. Which node did this?',
    before: { '{0}': ['a', 'b', 'c'] },
    after: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] },
    answer: 'Graft',
    feedback: {
      Graft: 'Right. Graft pushes every item down one level into its own branch.',
      Flatten: 'Flatten goes the other way — many branches to one.',
      Simplify: 'Simplify never adds depth, only trims.',
    },
    generate: genChooseNode({ inputGen: () => inputGens.flatList(3, 5), answer: 'graft' }),
  },

  // ---------- THE UNDO: FLATTEN ----------
  {
    id: 'L12',
    tier: 3,
    topic: 'flatten',
    mechanic: 'choose-node',
    title: 'Many branches to one',
    prompt: 'The branches on the left must collapse into the single branch on the right. Pick the node.',
    before: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] },
    after: { '{0}': ['a', 'b', 'c'] },
    answer: 'Flatten',
    feedback: {
      Flatten: 'Right. Flatten erases the inner indent levels and merges all items into one branch.',
      Graft: 'Graft goes the opposite way — more branches, not fewer.',
      Simplify: 'Simplify only trims shared leading digits; the branches would stay separate.',
    },
    generate: genChooseNode({ inputGen: () => inputGens.graftedList(3, 5), answer: 'flatten' }),
  },
  {
    id: 'L13',
    tier: 2,
    topic: 'flatten',
    title: 'Flatten across branches',
    mechanic: 'node-graph',
    graph: { op: 'flatten' },
    mode: 'pick',
    prompt: 'Flatten runs. Pick the output.',
    input: { '{0;0}': ['a', 'b'], '{0;1}': ['c'], '{1;0}': ['d'] },
    options: [
      { tree: { '{0}': ['a', 'b', 'c', 'd'] }, ok: true, fb: 'Right. All items, in order, on one branch.' },
      {
        tree: { '{0}': ['a', 'c', 'd'], '{1}': ['b'] },
        ok: false,
        fb: "Flatten doesn't split items between branches; it gathers them all into one.",
      },
      { tree: { '{0;0}': ['a', 'b', 'c', 'd'] }, ok: false, fb: 'Flatten lifts back to {0} — no inner depth survives.' },
    ],
    variants: [
      {
        label: 'Pick the result',
        mechanic: 'node-graph',
        graph: { op: 'flatten' },
        mode: 'pick',
        prompt: 'Flatten runs. Pick the output.',
      },
      {
        label: 'Build the flatten',
        mechanic: 'node-graph',
        graph: { op: 'flatten' },
        mode: 'build',
        prompt: 'Flatten runs. Build the output: drop every item into the single output branch in branch order.',
        hint: 'Walk the input branches top-to-bottom; within each branch, take items in order.',
      },
    ],
    generate: () => ({ input: inputGens.nestedMulti() }),
  },
  // L14 deleted — see file header. L26's "Flatten on input" variant
  // teaches the same rule on the canonical node-graph canvas.

  // ---------- GRAFT+FLATTEN SYMMETRY ----------
  {
    id: 'L15',
    tier: 3,
    topic: 'symmetry',
    mechanic: 'choose-node',
    title: 'Undo this graft',
    prompt: 'A graft put each item on its own branch. Which single node undoes it back to one branch?',
    before: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] },
    after: { '{0}': ['a', 'b', 'c'] },
    answer: 'Flatten',
    feedback: {
      Flatten: 'Yes. For a freshly-grafted list, flatten gets you back. (Trim works too — but flatten is the most common undo.)',
      Trim: 'Trim would also work here — both erase that extra level. Flatten is the more general answer.',
      Sort: 'Sort never removes a level; it only reorders items within branches.',
    },
    generate: genChooseNode({ inputGen: () => inputGens.graftedList(2, 4), answer: 'flatten' }),
  },

  // ---------- MATCHING ----------
  // L17 and L18 both teach Grasshopper's matching rule by rendering it
  // on the canonical NodeGraph canvas: two source nodes (one per input
  // pin) feeding an op with arity=2 (Circle / Move). The matching rule
  // itself lives in pairMatch() (lib/nodes.ts); the misconception
  // family — "counted one input only", "multiplied", "summed" — lives
  // in lib/nodeGraphOps/matching.ts and is shared across both ops.
  // Each lesson is just the declarative spec.
  {
    id: 'L17',
    tier: 2,
    topic: 'matching',
    mechanic: 'node-graph',
    title: 'Shorter input repeats',
    prompt:
      'A Circle node makes one circle per (point, radius) pair. Pick the output tree this graph produces.',
    graph: { op: 'circle', inputs: [{ label: 'point' }, { label: 'radii' }] },
    mode: 'pick',
    inputTrees: [
      { '{0}': ['pt-A'] },
      { '{0}': ['r-1', 'r-2', 'r-3'] },
    ],
    generate: () => {
      // L17 always exercises the within-branch matching rule: each input
      // is a single branch, but with different item counts so the shorter
      // side has to repeat. Random widths reseed each render.
      const pts = inputGens.flatList(1, 2);
      // Make the radii branch obviously the wider one (and never equal).
      let radiiLen = randInt(2, 4);
      const ptsLen = pts['{0}'].length;
      if (radiiLen === ptsLen) radiiLen += 1;
      const radii: Tree = {
        '{0}': Array.from({ length: radiiLen }, (_, i) => `r-${i + 1}`),
      };
      // Relabel points so they read as points, not generic letters.
      const ptItems = pts['{0}'].map((_, i) => `pt-${String.fromCharCode(65 + i)}`);
      return { inputTrees: [{ '{0}': ptItems }, radii] };
    },
  },
  {
    id: 'L18',
    tier: 2,
    topic: 'matching',
    mechanic: 'node-graph',
    title: 'Wider side wins',
    prompt:
      'A Move node takes shapes (Stream A) and vectors (Stream B), producing one moved shape per (shape, vector) pair. Pick the output tree.',
    hint: 'When one side has fewer branches, Grasshopper repeats the last branch to match the wider side.',
    graph: { op: 'move', inputs: [{ label: 'shapes' }, { label: 'vectors' }] },
    mode: 'pick',
    inputTrees: [
      { '{0}': ['shape-a1', 'shape-a2'], '{1}': ['shape-b1'] },
      { '{0}': ['vec'] },
    ],
    generate: () => {
      // L18 exercises the BRANCH-axis matching rule: shapes has 2 branches,
      // vectors has 1. Each render reseeds the per-branch item widths so
      // the surface answer stays fresh, but the structural lesson — "wider
      // side wins, shorter repeats its last branch" — is invariant.
      const a0 = randInt(1, 3);
      const a1 = randInt(1, 2);
      const vlen = 1; // keep vectors single-branch single-vector for the lesson
      const shapes: Tree = {
        '{0}': Array.from({ length: a0 }, (_, i) => `shape-a${i + 1}`),
        '{1}': Array.from({ length: a1 }, (_, i) => `shape-b${i + 1}`),
      };
      const vectors: Tree = {
        '{0}': Array.from({ length: vlen }, (_, i) => `vec-${i + 1}`),
      };
      return { inputTrees: [shapes, vectors] };
    },
  },
  {
    id: 'L19',
    tier: 3,
    topic: 'matching',
    mechanic: 'choose-node',
    title: 'Fix the mismatch',
    prompt:
      'You want each item in the left list paired with the matching item on the right — but they keep multiplying. Which node on the LEFT input fixes it?',
    hint: 'Picture a second input list of vectors with 3 branches. Today the LEFT list has one branch, so its single item pairs with every vector — every output uses item a. After the fix, left\'s three items pair 1-to-1: a→x, b→y, c→z.',
    before: { '{0}': ['a', 'b', 'c'] },
    after: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] },
    answer: 'Graft',
    feedback: {
      Graft: 'Right. Grafting the left list gives each item its own branch, which pairs one-to-one with the right branches.',
      Flatten: 'Flatten goes the wrong way — it would merge, making the mismatch worse.',
      Simplify: "Simplify just trims path digits; it doesn't change the branching count.",
    },
    generate: genChooseNode({ inputGen: () => inputGens.flatList(3, 5), answer: 'graft' }),
  },

  // ---------- PATH SURGERY ----------
  {
    id: 'L20',
    tier: 3,
    topic: 'paths',
    mechanic: 'choose-node',
    title: 'Simplify shared prefix',
    prompt: 'Every branch on the left starts with the same leading digits. After, those leading digits are gone. Which node did it?',
    before: { '{0;0;0}': ['a'], '{0;0;1}': ['b'], '{0;0;2}': ['c'] },
    after: { '{0}': ['a'], '{1}': ['b'], '{2}': ['c'] },
    answer: 'Simplify',
    feedback: {
      Simplify: 'Right. Simplify removes the shared leading digits across every branch.',
      Trim: 'Trim removes from the end of each path, not the start.',
      Flatten: 'Flatten would merge all the branches into one.',
    },
    generate: genChooseNode({ inputGen: () => inputGens.sharedPrefixTree(), answer: 'simplify' }),
  },
  {
    id: 'L21',
    tier: 3,
    topic: 'paths',
    mechanic: 'node-graph',
    graph: { op: 'trim' },
    mode: 'pick',
    title: 'Trim by one',
    prompt: 'Trim (1) runs — it removes the last digit from each path. Pick the output.',
    input: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] },
    options: [
      { tree: { '{0}': ['a', 'b', 'c'] }, ok: true, fb: 'Right. {0;n} all become {0}, items concatenated in order.' },
      { tree: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] }, ok: false, fb: 'Trim modifies the paths.' },
      { tree: { '{}': ['a', 'b', 'c'] }, ok: false, fb: "Trim leaves at least one digit; it doesn't produce empty paths." },
    ],
    generate: () => ({ input: inputGens.trimmableTree() }),
  },

  // ---------- DEBUG ----------
  {
    id: 'L22',
    tier: 3,
    topic: 'debug',
    mechanic: 'choose-node',
    title: 'Which node ran?',
    prompt: 'Before and after are shown. Which node was applied?',
    before: { '{0}': ['c', 'a', 'b', 'd'] },
    after: { '{0}': ['a', 'b', 'c', 'd'] },
    answer: 'Sort',
    feedback: {
      Sort: 'Right. Items got alphabetised within the same branch.',
      Reverse: "Reverse flips the order end-to-end; this output isn't the input flipped.",
      Shift: "Shift just rotates; the order pattern wouldn't become alphabetical.",
      Graft: 'Graft changes the branch count, not the item order.',
    },
    generate: genChooseNode({ inputGen: () => inputGens.scrambledBranchyList(), answer: 'sort' }),
  },
  {
    id: 'L23',
    tier: 3,
    topic: 'debug',
    mechanic: 'choose-node',
    title: 'Which node ran? (II)',
    prompt: 'Before and after are shown. Which node was applied?',
    before: { '{0}': ['a', 'b', 'c', 'd'] },
    after: { '{0}': ['b', 'c', 'd', 'a'] },
    answer: 'Shift',
    feedback: {
      Shift: 'Right. Items rotated by one — what was first moved to the end.',
      Sort: 'Already alphabetical before, so sort would not change it.',
      Reverse: "Reverse flips the order end-to-end; this output isn't the input flipped.",
      Cull: 'Cull would remove items; the count is unchanged.',
    },
    generate: genChooseNode({ inputGen: () => inputGens.branchyList(), answer: 'shift' }),
  },

  // ---------- COUNT VARIATIONS ----------
  {
    id: 'L26',
    tier: 2,
    topic: 'lists',
    mechanic: 'node-graph',
    title: 'List Length',
    // The prompt deliberately does NOT mention per-branch behaviour — that's
    // the rule the lesson is teaching. Saying it here would hand the user
    // the answer. The variant label + pin-modifier glyph carry the framing
    // ("with a flatten on the input pin" / "on the output pin"); the rest
    // the user has to deduce from the source tree + the choices.
    prompt: 'What tree does the <strong>List Length</strong> node emit?',
    // Default graph + mode — variants override.
    graph: { op: 'list-length' },
    mode: 'pick',
    generate: () => {
      const builders = [
        () => inputGens.flatList(3, 6),
        () => inputGens.multiBranchTree(null, 1, 3),
        () => inputGens.nestedMulti(),
        () => inputGens.graftedList(3, 4),
        // Mixed-depth tree pushes the user to think about per-branch
        // counting when branches live at different path depths.
        () => inputGens.mixedDepthTree(),
      ];
      const input = builders[Math.floor(Math.random() * builders.length)]();
      return { input };
    },
    variants: [
      { label: 'List Length',             graph: { op: 'list-length' },                       mode: 'pick'  },
      { label: 'List Length · build',     graph: { op: 'list-length' },                       mode: 'build' },
      // Flatten applied to the INPUT pin: the tree gets collapsed before
      // List Length counts it, so the panel shows a single-branch total.
      { label: 'Flatten on input · pick', graph: { op: 'list-length', inputMod: 'flatten' },  mode: 'pick'  },
      // Flatten applied to the OUTPUT pin: List Length still counts each
      // branch, then the F gathers those counts into a single branch.
      { label: 'Flatten on output · pick', graph: { op: 'list-length', outputMod: 'flatten' }, mode: 'pick' },
      // Combined-modifier variants. Both pins set at once — the user has to
      // reason about flatten/graft on input first, then List Length counts,
      // then flatten/graft on output. These land in the higher difficulty
      // buckets automatically.
      ...combinedModVariants('list-length', 'List Length', { combinedBuild: true }),
    ],
  },
  {
    id: 'L27',
    tier: 1,
    topic: 'lists',
    mechanic: 'multiple-choice',
    title: 'Count the branches',
    // No inline definition of "branch" — the distractor choices (folder count,
    // total-lines-drawn) implicitly teach the distinction; restating it in the
    // prompt was handing the user the answer.
    prompt: 'How many branches does this tree have?',
    tree: { '{0;0}': ['a', 'b'], '{0;1}': ['c'], '{1;0}': ['d', 'e', 'f'] },
    choices: [
      { label: '1', ok: false, fb: 'There are multiple branches.' },
      { label: '2', ok: false, fb: "Don't skip — three lines hold items." },
      { label: '3', ok: true, fb: 'Right. Three lines hold items: {0;0}, {0;1}, {1;0}. The {0} and {1} lines are folders.' },
      { label: '5', ok: false, fb: 'Five lines are drawn, but two are pure folders (no items of their own).' },
    ],
    cols: 4,
    generate: () => {
      const tree = inputGens.nestedMulti();
      const paths = Object.keys(tree);
      const branchCount = paths.length;
      const itemCount = Object.values(tree).reduce((s, b) => s + b.length, 0);
      const folders = new Set<string>();
      for (const p of paths) {
        const parts = p.replace(/[{}]/g, '').split(';').filter(Boolean);
        for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join(';'));
      }
      const totalLines = branchCount + folders.size;
      const cands = [branchCount - 1, branchCount + 1, itemCount, totalLines].filter(
        (n) => n > 0 && n !== branchCount,
      );
      const uniqueDistractors = [...new Set(cands)].slice(0, 3);
      const distFb: Record<number, string> = {
        [branchCount - 1]: 'Off by one — recount the lines that actually hold items.',
        [branchCount + 1]: 'Off by one — one of those lines is a pure folder, not a branch.',
        [itemCount]: "That's the total item count, not the branch count.",
        [totalLines]: 'You counted every line drawn, but some are pure folders (no items of their own).',
      };
      const choices = shuffle([
        { label: String(branchCount), ok: true, fb: `Right. ${branchCount} lines hold items; folder parents don't count.` },
        ...uniqueDistractors.map((n) => ({ label: String(n), ok: false, fb: distFb[n] })),
      ]);
      return { tree, input: tree, choices };
    },
  },

  // ---------- DEBUG SECOND PASS ----------
  {
    id: 'L32',
    tier: 3,
    topic: 'debug',
    mechanic: 'choose-node',
    title: 'Which node ran? (III)',
    prompt: 'Before and after are shown. Which node was applied?',
    before: { '{0;0}': ['a', 'b'], '{0;1}': ['c'] },
    after: { '{0}': ['a', 'b', 'c'] },
    answer: 'Flatten',
    feedback: {
      Flatten: 'Right — the inner level disappears, items are merged in order.',
      Graft: 'Graft adds depth; this lost depth.',
      Simplify: 'Simplify would have kept the inner level. Here the inner branches merged into one — that\'s flatten.',
      Cull: 'Cull removes items; here every item is preserved.',
    },
    generate: genChooseNode({ inputGen: () => inputGens.graftedList(3, 4), answer: 'flatten' }),
  },

  // ---------- ONE-DRAWER MORE ----------
  {
    id: 'L33',
    tier: 2,
    topic: 'one-drawer',
    mechanic: 'node-graph',
    graph: { op: 'cullEven' },
    mode: 'pick',
    // "(dynamic)" was a dev marker — the generator below already makes the
    // input vary; learners don't need to see the implementation detail.
    title: 'Cull alternates',
    prompt: 'Cull with pattern <code>true,false</code> runs on this tree. Pick the output.',
    hint: 'The pattern restarts on each branch: index 0 survives, index 1 drops, index 2 survives…',
    generate: () => {
      // NodeGraph computes pick-mode options from the cullEven op module.
      // TapItems needs `correctIndices` and `input`; we surface both so either
      // variant's mechanic finds what it needs after the merge in LessonCard.
      const input =
        Math.random() < 0.35 ? inputGens.mixedDepthTree() : inputGens.branchyList();
      const correctIndices: Record<string, number[]> = {};
      for (const [path, items] of Object.entries(input)) {
        correctIndices[path] = items.map((_, i) => i).filter((i) => i % 2 === 0);
      }
      return { input, correctIndices };
    },
    variants: [
      {
        label: 'Pick the result',
        mechanic: 'node-graph',
        graph: { op: 'cullEven' },
        mode: 'pick',
        prompt: 'Cull with pattern <code>true,false</code> runs on this tree. Pick the output.',
      },
      {
        // Build mode uses the canonical interactive Outline. The user
        // constructs the culled output by dragging items from the input
        // and dropping them into the output branch. Lets a learner who
        // can recognise the pattern PROVE it by producing the result.
        label: 'Build the result',
        mechanic: 'node-graph',
        graph: { op: 'cullEven' },
        mode: 'build',
        prompt: 'Cull with pattern <code>true,false</code> runs on this tree. Build the output: drop the items that survive in each branch.',
      },
      {
        label: 'Tap survivors',
        mechanic: 'tap-items',
        prompt:
          'Cull with pattern <code>true,false</code> runs on this tree. Tap each item that survives in each branch, then press Check.',
        hint: 'Even indices start at 0 on every branch — each branch’s first item survives.',
      },
    ],
  },

  // ---------- MATCHING (compound — both inputs multi-branch multi-item) ----------
  {
    id: 'L34',
    tier: 2,
    topic: 'matching',
    mechanic: 'node-graph',
    title: 'Pairing across multi-item branches',
    // The previous version asked for a numeric "total pairs" answer with the
    // operation explained in the prompt. Now uses the multi-input canvas
    // (Move with shapes + vectors), and the user picks the output TREE — so
    // misconceptions like "I multiplied within each branch" and "I flattened
    // first" become visible candidate trees instead of abstract numbers.
    prompt: 'A <strong>Move</strong> node takes shapes and vectors, one moved shape per pair. What does its output tree look like?',
    graph: { op: 'move', inputs: [{ label: 'shapes' }, { label: 'vectors' }] },
    mode: 'pick',
    // DEFAULT example: 2 multi-item branches on EACH side — exercising both
    // the branch-count matching rule AND the within-branch longest-wins rule.
    inputTrees: [
      { '{0}': ['shape-a1', 'shape-a2'], '{1}': ['shape-b1', 'shape-b2', 'shape-b3'] },
      { '{0}': ['vec-x1', 'vec-x2'], '{1}': ['vec-y'] },
    ],
    hint: 'Per branch: the shorter side repeats to match the longer.',
    generate: () => {
      // Multi-branch multi-item generation for both inputs. Forces
      // per-branch longest-wins reasoning in both axes.
      let idx = 0;
      const branch = (n: number, prefix: string) => {
        const out: string[] = [];
        for (let i = 0; i < n; i++) out.push(`${prefix}${idx++}`);
        return out;
      };
      const L0 = randInt(1, 3);
      const L1 = randInt(1, 3);
      const R0 = randInt(1, 3);
      const R1 = randInt(1, 3);
      const shapesTree: Tree = { '{0}': branch(L0, 'shape-'), '{1}': branch(L1, 'shape-') };
      const vectorsTree: Tree = { '{0}': branch(R0, 'vec-'), '{1}': branch(R1, 'vec-') };
      return { inputTrees: [shapesTree, vectorsTree] } as unknown as GeneratedPayload;
    },
  },

  // ---------- OUTLINE INTRO ----------
  {
    id: 'L35',
    tier: 1,
    topic: 'lists',
    mechanic: 'multiple-choice',
    title: 'What is the outline showing?',
    prompt: 'In the outline below, what does indentation mean?',
    tree: { '{0}': [], '{0;0}': ['a'], '{0;1}': ['b'] },
    choices: [
      { label: 'Item count', ok: false, fb: 'Indentation is structural, not numeric.' },
      { label: 'Nesting depth', ok: true, fb: 'Right — every indent step is one path level deeper.' },
      { label: 'Sort priority', ok: false, fb: "The outline doesn't imply any sort." },
      { label: 'Nothing — decoration', ok: false, fb: 'Indentation directly mirrors the path digits.' },
    ],
    cols: 2,
  },

  // ---------- L51 — FRAMEWORK SHOWCASE ----------
  {
    id: 'L51',
    tier: 2,
    topic: 'graft',
    mechanic: 'predict-output',
    title: 'Graft — three ways',
    reveal: { transform: 'graft' },
    generate: () => {
      // Pt-prefixed letters give a tangible "points being grafted"
      // feel; matches the framing in the other intro graft lessons.
      const alphabet = 'abcdefgh'.split('');
      const len = 3 + Math.floor(Math.random() * 3);
      const items = alphabet.slice(0, len).map((c) => 'pt ' + c);
      const input = { '{0}': items };
      const correct = NODES.graft(input);
      const wrongIdentity = { '{0}': items };
      const wrongGrouped = { '{0;0}': items };
      const opts = [
        { tree: correct, ok: true, fb: 'Right — graft gives each item its own branch under {0}, one path each.' },
        { tree: wrongIdentity, ok: false, fb: "That's the input unchanged. Graft splits one branch into many." },
        { tree: wrongGrouped, ok: false, fb: "Graft puts one item per new branch; it doesn't lump them under a single deeper path." },
      ];
      for (let i = opts.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [opts[i], opts[j]] = [opts[j], opts[i]];
      }
      const branches = items.map((it, i) => ({
        path: '{0;' + i + '}',
        expect: [it],
      }));
      return { input, options: opts, branches, goal: 'graft' as const };
    },
    variants: [
      {
        label: 'Pick the result',
        mechanic: 'predict-output',
        prompt: 'Graft runs on this input. Pick the outline that matches the result.',
      },
      {
        label: 'Build the result',
        mechanic: 'place-build',
        prompt: 'Graft runs on this input. Build the result yourself — drop each item into the "new branch" zone, in input order.',
        hint: 'Graft keeps order: drop items in the order they appear.',
      },
      {
        label: 'Place into slots',
        mechanic: 'place-items',
        prompt: 'Graft runs on this input. The target branches are pre-built — drop each item into the right one.',
      },
    ],
  },

  // ---------- GRAFT + SIMPLIFY → SEPARATE ROOT BRANCHES ----------
  // Demonstrates the canonical combo that takes a single list and yields
  // separate root branches without any nesting envelope: Graft creates
  // {0;0}, {0;1}, {0;2}, then Simplify peels off the shared {0} prefix.
  // The teaching distractor is the Graft-only output — most learners
  // already know Graft and need to *see* why Simplify follows it to land
  // at the multi-root shape they actually wanted.
  {
    id: 'L52',
    tier: 2,
    topic: 'graft',
    mechanic: 'predict-output',
    title: 'Graft + Simplify',
    prompt: '<strong>Graft</strong> runs on this list, then <strong>Simplify</strong> runs on the result. Pick the output.',
    input: { '{0}': ['a', 'b', 'c'] },
    options: [
      {
        tree: { '{0}': ['a'], '{1}': ['b'], '{2}': ['c'] },
        ok: true,
        fb: 'Right — Graft makes one branch per item, then Simplify peels off the shared {0} prefix every branch carries, leaving each item on its own root branch.',
      },
      {
        tree: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] },
        ok: false,
        fb: "That's the Graft output before Simplify runs. Simplify strips the {0} prefix that's shared by every branch.",
      },
      {
        tree: { '{0}': ['a', 'b', 'c'] },
        ok: false,
        fb: "That's the input unchanged. Graft splits items into separate branches.",
      },
    ],
    generate: genPredict({
      inputGen: () => inputGens.flatList(3, 5, 'pt '),
      transform: (input) => NODES.simplify(NODES.graft(input)),
      correctFb:
        'Right — Graft makes one branch per item, then Simplify peels off the shared {0} prefix every branch carries, leaving each item on its own root branch.',
      distractorFns: [
        (input) => ({
          tree: NODES.graft(input),
          fb: "That's the Graft output before Simplify runs. Simplify strips the {0} prefix that's shared by every branch.",
        }),
        (input) => ({
          tree: { '{0}': [...input['{0}']] },
          fb: "That's the input unchanged. Graft splits items into separate branches.",
        }),
      ],
    }),
  },
];
