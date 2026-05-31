import type { Tree } from '../types';

const ALPHABET = 'abcdefghijklmnop'.split('');

export function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function randAlpha(n: number, startIdx = 0): string[] {
  return ALPHABET.slice(startIdx, startIdx + n);
}

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Tree shapes commonly used by lesson generators. */
export const inputGens = {
  flatList: (min = 3, max = 6): Tree => ({ '{0}': randAlpha(randInt(min, max)) }),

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
};
