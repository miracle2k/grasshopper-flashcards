import type { Tree } from '../types';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('');

export function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function randAlpha(n: number, startIdx = 0, prefix = ''): string[] {
  const letters = ALPHABET.slice(startIdx, startIdx + n);
  return prefix ? letters.map((c) => prefix + c) : letters;
}

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function fillPathTemplate(
  paths: string[],
  perBranchMin = 1,
  perBranchMax = 3,
  ensureMultiItemBranch = true,
): Tree {
  const counts = paths.map(() => randInt(perBranchMin, perBranchMax));
  if (ensureMultiItemBranch && counts.every((n) => n < 2)) {
    counts[randInt(0, counts.length - 1)] = 2;
  }
  const tree: Tree = {};
  let idx = 0;
  paths.forEach((path, branchIndex) => {
    const items: string[] = [];
    for (let i = 0; i < counts[branchIndex]; i++) {
      items.push(ALPHABET[idx % ALPHABET.length]);
      idx++;
    }
    tree[path] = items;
  });
  return tree;
}

/** Tree shapes commonly used by lesson generators. */
export const inputGens = {
  flatList: (min = 3, max = 6, prefix = ''): Tree => ({
    '{0}': randAlpha(randInt(min, max), 0, prefix),
  }),

  scrambledList: (min = 3, max = 5): Tree => {
    let items: string[] = randAlpha(randInt(min, max));
    for (let attempt = 0; attempt < 6; attempt++) {
      items = shuffle(randAlpha(randInt(min, max)));
      const sorted = items.slice().sort();
      if (items.join() !== sorted.join()) break;
    }
    return { '{0}': items };
  },

  graftedList: (min = 3, max = 5): Tree => {
    const items = randAlpha(randInt(min, max));
    return Object.fromEntries(items.map((it, i) => [`{0;${i}}`, [it]]));
  },

  multiBranchTree: (
    branches: number | null = null,
    perBranchMin = 1,
    perBranchMax = 3,
  ): Tree => {
    const bCount = branches ?? randInt(2, 3);
    const tree: Tree = {};
    let idx = 0;
    for (let b = 0; b < bCount; b++) {
      const n = randInt(perBranchMin, perBranchMax);
      tree[`{${b}}`] = randAlpha(n, idx);
      idx = (idx + n) % ALPHABET.length;
    }
    return tree;
  },

  nestedMulti: (): Tree => {
    const bCount = randInt(2, 3);
    const tree: Tree = {};
    let idx = 0;
    for (let b = 0; b < bCount; b++) {
      const sub = randInt(1, 2);
      for (let s = 0; s < sub; s++) {
        const n = randInt(1, 2);
        tree[`{${b};${s}}`] = randAlpha(n, idx);
        idx = (idx + n) % ALPHABET.length;
      }
    }
    return tree;
  },

  sharedPrefixTree: (): Tree => {
    const n = randInt(2, 4);
    const tree: Tree = {};
    for (let i = 0; i < n; i++) tree[`{0;0;${i}}`] = [ALPHABET[i]];
    return tree;
  },

  /**
   * Non-flat trees for per-branch item operations (Reverse, Cull, Shift).
   * The path template changes each draw, and at least one branch has multiple
   * items so item-order operations visibly do work.
   */
  branchyList: (): Tree => {
    const templates = [
      ['{0}', '{1}'],
      ['{0}', '{1}', '{2}'],
      ['{0;0}', '{0;1}', '{1;0}'],
      ['{0;0}', '{0;1}', '{0;2}'],
      ['{0;0;0}', '{0;0;1}', '{0;1;0}'],
      ['{0;0}', '{1;0}', '{1;1}', '{2;0}'],
    ];
    return fillPathTemplate(templates[randInt(0, templates.length - 1)], 1, 3, true);
  },

  scrambledBranchyList: (): Tree => {
    const tree = inputGens.branchyList();
    let changed = false;
    for (const [path, items] of Object.entries(tree)) {
      if (items.length < 2) continue;
      const scrambled = shuffle(items);
      if (scrambled.join() === items.join()) scrambled.reverse();
      tree[path] = scrambled;
      if (scrambled.join() !== items.join()) changed = true;
    }
    if (!changed) {
      const firstMulti = Object.keys(tree).find((path) => tree[path].length > 1);
      if (firstMulti) tree[firstMulti] = [...tree[firstMulti]].reverse();
    }
    return tree;
  },

  /** Trees whose paths all have depth >= 2, with varied parent groupings. */
  trimmableTree: (): Tree => {
    const templates = [
      ['{0;0}', '{0;1}', '{1;0}'],
      ['{0;0}', '{1;0}', '{1;1}', '{2;0}'],
      ['{0;0;0}', '{0;0;1}', '{0;1;0}'],
      ['{0;0;0}', '{0;1;0}', '{1;0;0}'],
      ['{2;0}', '{2;1}', '{3;0;0}'],
    ];
    return fillPathTemplate(templates[randInt(0, templates.length - 1)], 1, 2, false);
  },

  /**
   * Trees where branches sit at DIFFERENT path depths — `{0}` alongside
   * `{1;0}`, `{0;0}` alongside `{0;1;0}`, etc. Real Grasshopper trees
   * routinely look like this (a merge of streams that arrived at
   * different graft levels), but every other generator here returns
   * uniform-depth shapes. Used by per-branch ops (Reverse, List Length,
   * Cull) to force the user out of "everything sits at depth N" mental
   * models. Difficulty classifier adds +1 for mixed depth on top of any
   * existing branch-count and per-branch-depth penalties.
   */
  mixedDepthTree: (): Tree => {
    const templates = [
      ['{0}', '{1;0}', '{1;1}'],
      ['{0}', '{1}', '{2;0}'],
      ['{0;0}', '{1}'],
      ['{0;0}', '{0;1}', '{1}'],
      ['{0;0}', '{0;1;0}'],
      ['{0;0;0}', '{1}', '{2;0}'],
    ];
    return fillPathTemplate(templates[randInt(0, templates.length - 1)], 1, 3, true);
  },
};
