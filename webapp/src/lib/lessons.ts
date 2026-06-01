import type { Lesson } from '../types';
import { NODES } from './nodes';
import { inputGens, shuffle } from './inputGens';
import { genChooseNode, genPredict } from './generators';

/**
 * Ported lesson registry. Excludes:
 *   - Practical-SVG lessons L40–L50 (need SVG visuals we're not porting)
 *   - Sequence + tap-rows mechanics (not implemented in the webapp's mechanic set)
 *   - L31 (recognise-paths over a literal label list — would need its own mechanic)
 *
 * Everything else: multiple-choice, predict-output, choose-node, place-items,
 * place-build, tap-items. Generators come along so Quiz cards are random by default.
 */
export const LESSONS: Lesson[] = [
  // ---------- ONE-DRAWER OPERATIONS ----------
  {
    id: 'L04',
    tier: 2,
    topic: 'one-drawer',
    title: 'Reverse a list',
    mechanic: 'predict-output',
    input: { '{0}': ['a', 'b', 'c', 'd'] },
    options: [
      { tree: { '{0}': ['d', 'c', 'b', 'a'] }, ok: true, fb: 'Yes — items flipped end-to-end, same branch.' },
      {
        tree: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'], '{0;3}': ['d'] },
        ok: false,
        fb: "That's a graft — splits one branch into many.",
      },
      { tree: { '{0}': ['a', 'b', 'c', 'd'] }, ok: false, fb: 'Reverse always changes order (unless it was a palindrome).' },
    ],
    generate: genPredict({
      inputGen: () => inputGens.flatList(3, 5),
      transform: (input) => NODES.reverse(input),
      correctFb: (input) => `Right. Reverse flips the ${input['{0}'].length} items end-to-end in the same branch.`,
      distractorFns: [
        (input) => ({ tree: NODES.graft(input), fb: "That's a graft — splits one branch into many." }),
        (input) => ({ tree: { '{0}': [...input['{0}']] }, fb: 'Reverse always changes the order.' }),
      ],
    }),
    variants: [
      { label: 'Pick the result', mechanic: 'predict-output', prompt: 'Reverse runs on this list. Pick the output.' },
      {
        label: 'Build the reverse',
        mechanic: 'place-build',
        prompt: 'Reverse runs on this list. Build the output: drop items into the output branch, last input first.',
        goal: 'reverse',
        hint: 'Reverse keeps one branch. The first item to drop is the LAST item in the input.',
      },
    ],
  },

  // ---------- THE REVEAL: GRAFT ----------
  {
    id: 'L07',
    tier: 1,
    topic: 'graft',
    mechanic: 'multiple-choice',
    title: 'What graft does',
    prompt: "A list was grafted, producing the tree below. How many branches are in the result? (Don't count the parent folder.)",
    tree: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] },
    choices: [
      { label: '1', ok: false, fb: 'Graft makes more branches, not fewer.' },
      { label: '2', ok: false, fb: 'Count the indented branches under {0} — the {0} row itself is just a folder.' },
      { label: '3', ok: true, fb: 'Yes — every item got its own branch.' },
      { label: '0', ok: false, fb: 'Items still exist; they just each got their own branch.' },
    ],
    cols: 4,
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
          'A Graft turns this 2-item branch into 2 single-item branches. Drag each item from the input into the branch where it lands.',
        hint: 'Graft keeps order: the first item gets the first new path.',
        input: { '{0}': ['x', 'y'] },
        branches: [
          { path: '{0;0}', expect: ['x'] },
          { path: '{0;1}', expect: ['y'] },
        ],
      },
      {
        label: 'Build the tree',
        mechanic: 'place-build',
        prompt:
          'A Graft runs on this branch. Drop each item into the "new branch" zone — graft puts every item in its own fresh branch.',
        hint: 'Order matters: drop items in the same order they appear in the input.',
        input: { '{0}': ['x', 'y'] },
        goal: 'graft',
      },
    ],
    input: { '{0}': ['x', 'y'] },
    branches: [
      { path: '{0;0}', expect: ['x'] },
      { path: '{0;1}', expect: ['y'] },
    ],
    prompt:
      'A Graft turns this 2-item branch into 2 single-item branches. Drag each item from the input into the branch where it lands.',
    hint: 'Graft keeps order: the first item gets the first new path.',
  },
  {
    id: 'L10',
    tier: 3,
    topic: 'graft',
    mechanic: 'choose-node',
    title: 'One branch to many',
    prompt: 'Each item needs its own branch. Which node performs the split?',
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
    mechanic: 'predict-output',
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
      { label: 'Pick the result', mechanic: 'predict-output', prompt: 'Flatten runs. Pick the output.' },
      {
        label: 'Build the flatten',
        mechanic: 'place-build',
        prompt: 'Flatten runs. Build the output: drop every item into the single output branch in branch order.',
        goal: 'flatten',
        hint: 'Walk the input branches top-to-bottom; within each branch, take items in order.',
      },
    ],
    generate: genPredict({
      inputGen: () => inputGens.nestedMulti(),
      transform: (input) => NODES.flatten(input),
      correctFb: (_input, correct) =>
        `Right. All ${correct['{0}'].length} items, in branch order, on one branch.`,
      distractorFns: [
        (_input, correct) => {
          const items = correct['{0}'];
          const mid = Math.max(1, Math.floor(items.length / 2));
          return {
            tree: { '{0}': items.slice(0, mid), '{1}': items.slice(mid) },
            fb: "Flatten doesn't split items between branches; it gathers them all into one.",
          };
        },
        (_input, correct) => ({
          tree: { '{0;0}': [...correct['{0}']] },
          fb: 'Flatten lifts back to {0} — no inner depth survives.',
        }),
      ],
    }),
  },
  {
    id: 'L14',
    tier: 2,
    topic: 'flatten',
    mechanic: 'multiple-choice',
    title: 'How many items survive flatten?',
    prompt: 'Flatten this tree. How many items does the output branch hold?',
    tree: { '{0;0}': ['a', 'b'], '{0;1}': ['c', 'd', 'e'], '{1;0}': ['f'] },
    choices: [
      { label: '3', ok: false, fb: 'Three is the branch count, not the item count.' },
      { label: '6', ok: true, fb: 'Right. Flatten preserves every item: 2 + 3 + 1.' },
      { label: '1', ok: false, fb: 'Flatten merges branches but not items.' },
      { label: '8', ok: false, fb: 'No items appear or disappear.' },
    ],
    cols: 4,
    generate: () => {
      const tree = inputGens.multiBranchTree(null, 1, 3);
      const branches = Object.values(tree);
      const total = branches.reduce((s, b) => s + b.length, 0);
      const branchCount = branches.length;
      const sumExpr = branches.map((b) => b.length).join(' + ');
      const cands = [
        { n: branchCount, fb: `${branchCount} is the branch count, not the item count.` },
        { n: total - 1, fb: "Off by one — flatten doesn't drop any item." },
        { n: total + 1, fb: 'Off by one — recount each branch.' },
        { n: total + 2, fb: 'Too many — no items appear from nowhere.' },
        { n: Math.max(1, total - 2), fb: 'Too few — recount each branch.' },
      ];
      const seen = new Set([total]);
      const distractors: typeof cands = [];
      for (const c of cands) {
        if (c.n > 0 && !seen.has(c.n)) {
          seen.add(c.n);
          distractors.push(c);
        }
        if (distractors.length === 3) break;
      }
      const choices = shuffle([
        { label: String(total), ok: true, fb: `Right. Flatten preserves every item: ${sumExpr} = ${total}.` },
        ...distractors.map((d) => ({ label: String(d.n), ok: false, fb: d.fb })),
      ]);
      return { tree, input: tree, choices };
    },
  },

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
  {
    id: 'L17',
    tier: 2,
    topic: 'matching',
    mechanic: 'multiple-choice',
    title: 'Matching: 1 ↔ 3',
    prompt: 'A node takes points and radii to make circles. With one point and three radii on the inputs, how many circles come out?',
    leftTree: { '{0}': ['pt'] },
    rightTree: { '{0}': ['r1', 'r2', 'r3'] },
    choices: [
      { label: '1', ok: false, fb: 'When one side has fewer, it repeats — so all three radii are used.' },
      { label: '3', ok: true, fb: 'Right. The single point pairs with each radius — 3 circles.' },
      { label: '4', ok: false, fb: 'No new pairings appear from nowhere.' },
      { label: '0', ok: false, fb: 'A pair can still happen; the shorter side just repeats its last value.' },
    ],
    cols: 4,
  },
  {
    id: 'L18',
    tier: 2,
    topic: 'matching',
    mechanic: 'multiple-choice',
    title: 'Matching: 2 branches paired with 1 branch',
    prompt:
      'A Move node takes two inputs and produces one output per pair. Stream A (the shapes) has 2 branches. Stream B (the move vectors) has 1 branch. How many branches appear in the output?',
    hint: 'When one side has fewer branches, Grasshopper repeats the last branch to match the wider side.',
    leftTree: { '{0}': ['shape-a1', 'shape-a2'], '{1}': ['shape-b1'] },
    rightTree: { '{0}': ['vec'] },
    choices: [
      { label: '1', ok: false, fb: 'No — the output branch count follows the wider input (2 here). The lone right branch is reused.' },
      { label: '2', ok: true, fb: 'Right. The output has as many branches as the wider input (2).' },
      { label: '3', ok: false, fb: 'No new branches appear out of nowhere — pairing tops out at the wider input.' },
    ],
    cols: 3,
  },
  {
    id: 'L19',
    tier: 3,
    topic: 'matching',
    mechanic: 'choose-node',
    title: 'Fix the mismatch',
    prompt:
      'You want each item in the left list paired with the matching item on the right — but they keep multiplying. Which node on the LEFT input fixes it?',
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
    prompt: 'Every path starts with the same 0;0. Which node trims the shared prefix?',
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
    mechanic: 'predict-output',
    title: 'Trim by one',
    prompt: 'Trim (1) runs — it removes the last digit from each path. Pick the output.',
    input: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] },
    options: [
      { tree: { '{0}': ['a', 'b', 'c'] }, ok: true, fb: 'Right. {0;n} all become {0}, items concatenated in order.' },
      { tree: { '{0;0}': ['a'], '{0;1}': ['b'], '{0;2}': ['c'] }, ok: false, fb: 'Trim modifies the paths.' },
      { tree: { '{}': ['a', 'b', 'c'] }, ok: false, fb: "Trim leaves at least one digit; it doesn't produce empty paths." },
    ],
    generate: genPredict({
      inputGen: () => inputGens.graftedList(3, 5),
      transform: (input) => NODES.trim(input),
      correctFb: (_input, correct) =>
        `Right. Every {0;n} collapses to {0}; items concatenate in order (${correct['{0}'].length} total).`,
      distractorFns: [
        (input) => ({
          tree: Object.fromEntries(Object.entries(input).map(([k, v]) => [k, [...v]])),
          fb: "Trim modifies the paths — the input doesn't stay as-is.",
        }),
        (_input, correct) => ({
          tree: { '{}': [...correct['{0}']] },
          fb: "Trim leaves at least one digit; it doesn't produce empty paths.",
        }),
      ],
    }),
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
    generate: genChooseNode({ inputGen: () => inputGens.scrambledList(3, 5), answer: 'sort' }),
  },
  {
    id: 'L23',
    tier: 3,
    topic: 'debug',
    mechanic: 'choose-node',
    title: 'Which node ran? (rotate)',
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
    generate: genChooseNode({ inputGen: () => inputGens.flatList(3, 5), answer: 'shift' }),
  },

  // ---------- COUNT VARIATIONS ----------
  {
    id: 'L26',
    tier: 1,
    topic: 'lists',
    mechanic: 'node-graph',
    title: 'List Length',
    prompt:
      'A <strong>List Length</strong> node counts how many items pass through it. What number lights up on the panel?',
    tree: { '{0}': ['a', 'b'], '{1}': ['c', 'd', 'e'], '{2}': ['f'] },
    choices: [
      { label: '3', ok: false, fb: '3 is the branch count, not the item count.' },
      { label: '5', ok: false, fb: 'Recount — there are pills you may have missed.' },
      { label: '6', ok: true, fb: 'Right. 2 + 3 + 1 = 6 items flow through List Length.' },
      { label: '9', ok: false, fb: 'Closer to a sum-of-squares — not what List Length does.' },
    ],
    cols: 4,
    generate: () => {
      const tree = inputGens.multiBranchTree(null, 1, 3);
      const branches = Object.values(tree);
      const total = branches.reduce((s, b) => s + b.length, 0);
      const branchCount = branches.length;
      const sumExpr = branches.map((b) => b.length).join(' + ');
      const cands = [
        { n: branchCount, fb: `${branchCount} is the branch count, not the item count.` },
        { n: total - 1, fb: 'Off by one — recount each branch.' },
        { n: total + 1, fb: 'Off by one — recount each branch.' },
        { n: total + 2, fb: 'Too many — recount carefully.' },
        { n: Math.max(1, total - 2), fb: 'Too few — recount each branch.' },
      ];
      const seen = new Set([total]);
      const distractors: typeof cands = [];
      for (const c of cands) {
        if (c.n > 0 && !seen.has(c.n)) {
          seen.add(c.n);
          distractors.push(c);
        }
        if (distractors.length === 3) break;
      }
      const choices = shuffle([
        { label: String(total), ok: true, fb: `Right. ${sumExpr} = ${total} items flow through List Length.` },
        ...distractors.map((d) => ({ label: String(d.n), ok: false, fb: d.fb })),
      ]);
      return { tree, input: tree, choices };
    },
  },
  {
    id: 'L27',
    tier: 1,
    topic: 'lists',
    mechanic: 'multiple-choice',
    title: 'Count the branches',
    prompt: 'How many branches does this tree have? (A branch is a line that holds items — not a folder-only parent.)',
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
    title: 'Which node ran? (merge)',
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
    mechanic: 'predict-output',
    title: 'Cull alternates (dynamic)',
    prompt: 'Cull with pattern true,false runs on this list — it keeps items at even indices and drops items at odd indices. Pick the output.',
    generate: () => {
      const alphabet = 'abcdefghijklmn'.split('');
      const len = 4 + Math.floor(Math.random() * 4);
      const items = alphabet.slice(0, len);
      const input = { '{0}': items };
      const correct = { '{0}': items.filter((_, i) => i % 2 === 0) };
      const odd = { '{0}': items.filter((_, i) => i % 2 === 1) };
      const unchanged = { '{0}': items };
      const opts = [
        { tree: correct, ok: true, fb: `Right. Indices 0, 2, 4… survive: ${correct['{0}'].join(', ')}.` },
        { tree: odd, ok: false, fb: 'That would be keeping odd indices (1, 3, 5…).' },
        { tree: unchanged, ok: false, fb: 'Cull removes items; the output branch is shorter than the input.' },
      ];
      for (let i = opts.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [opts[i], opts[j]] = [opts[j], opts[i]];
      }
      const correctIndices: Record<string, number[]> = {
        '{0}': items.map((_, i) => i).filter((i) => i % 2 === 0),
      };
      return { input, options: opts, correctIndices };
    },
    variants: [
      {
        label: 'Pick the result',
        mechanic: 'predict-output',
        prompt: 'Cull with pattern true,false runs on this list. Pick the output.',
      },
      {
        label: 'Tap survivors',
        mechanic: 'tap-items',
        prompt:
          'Cull with pattern true,false runs on this list. Tap each item that survives (the ones at even indices: 0, 2, 4…), then press Check.',
        hint: 'Even indices start at 0 — the first item always survives.',
      },
    ],
  },

  // ---------- MATCHING (compound) ----------
  {
    id: 'L34',
    tier: 2,
    topic: 'matching',
    mechanic: 'multiple-choice',
    title: 'Total pairs across branches',
    prompt: 'Pair each item in the left tree with each item in the right tree, branch by branch. How many pairs total?',
    leftTree: { '{0}': ['a1', 'a2'], '{1}': ['b1', 'b2', 'b3'] },
    rightTree: { '{0}': ['x'], '{1}': ['y'] },
    hint: 'Within a branch, the shorter side repeats to match the longer.',
    choices: [
      { label: '2', ok: false, fb: "You'd be counting branches, not pairs inside." },
      { label: '5', ok: true, fb: 'Right. {0} gives 2 pairs, {1} gives 3 → total 5.' },
      { label: '6', ok: false, fb: "Each branch matches independently — you don't multiply across branches." },
      { label: '4', ok: false, fb: 'Branch {1} has 3 items on the left, all paired with the single right item.' },
    ],
    cols: 4,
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
    generate: () => {
      const alphabet = 'pqrstuvw'.split('');
      const len = 3 + Math.floor(Math.random() * 3);
      const items = alphabet.slice(0, len);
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
];
