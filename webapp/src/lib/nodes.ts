import type { Tree } from '../types';
import { fmtPath, parsePath } from './tree';

/**
 * Pure tree → tree operations. Ported verbatim from ideas.html so the
 * semantics line up exactly with the Idea Lab.
 */
export const NODES = {
  /** Each leaf gets its own branch: items at {p} become items at {p;0}, {p;1}, ... */
  graft(tree: Tree): Tree {
    const out: Tree = {};
    for (const [path, items] of Object.entries(tree)) {
      const parts = parsePath(path);
      items.forEach((it, i) => {
        out[fmtPath([...parts, i])] = [it];
      });
    }
    return out;
  },

  /** Collapse everything to {0}. */
  flatten(tree: Tree): Tree {
    const all: string[] = [];
    for (const items of Object.values(tree)) all.push(...items);
    return { '{0}': all };
  },

  /** Strip shared leading path digits across all branches. */
  simplify(tree: Tree): Tree {
    const paths = Object.keys(tree).map(parsePath);
    if (paths.length === 0) return {};
    let shared = 0;
    const minLen = Math.min(...paths.map((p) => p.length));
    for (let i = 0; i < minLen; i++) {
      const v = paths[0][i];
      if (paths.every((p) => p[i] === v)) shared++;
      else break;
    }
    if (shared >= minLen) shared = minLen - 1;
    const out: Tree = {};
    for (const [path, items] of Object.entries(tree)) {
      const parts = parsePath(path).slice(shared);
      out[fmtPath(parts.length ? parts : [0])] = items;
    }
    return out;
  },

  /** Trim N items from the end of every path (default 1). */
  trim(tree: Tree, n = 1): Tree {
    const out: Tree = {};
    for (const [path, items] of Object.entries(tree)) {
      const parts = parsePath(path);
      const trimmed = parts.slice(0, Math.max(1, parts.length - n));
      const key = fmtPath(trimmed);
      if (!out[key]) out[key] = [];
      out[key].push(...items);
    }
    return out;
  },

  reverse(tree: Tree): Tree {
    const out: Tree = {};
    for (const [path, items] of Object.entries(tree)) out[path] = [...items].reverse();
    return out;
  },

  sort(tree: Tree): Tree {
    const out: Tree = {};
    for (const [path, items] of Object.entries(tree)) out[path] = [...items].sort();
    return out;
  },

  shift(tree: Tree, n = 1): Tree {
    const out: Tree = {};
    for (const [path, items] of Object.entries(tree)) {
      const len = items.length;
      const k = len === 0 ? 0 : ((n % len) + len) % len;
      out[path] = items.slice(k).concat(items.slice(0, k));
    }
    return out;
  },

  /** Keep only items at even indices. */
  cullEven(tree: Tree): Tree {
    const out: Tree = {};
    for (const [path, items] of Object.entries(tree)) {
      out[path] = items.filter((_, i) => i % 2 === 0);
    }
    return out;
  },

  /**
   * Per-branch List Length. Each branch in the input becomes a single-item
   * branch in the output whose item is the count of items that branch held.
   * Paths are preserved; items stringified so the output stays a Tree.
   *
   * This is the *correct* Grasshopper semantic — List Length applies per
   * branch, not to the whole tree. Pair with Flatten upstream to collapse
   * everything first if you want a single total.
   */
  listLength(tree: Tree): Tree {
    const out: Tree = {};
    for (const [path, items] of Object.entries(tree)) {
      out[path] = [String(items.length)];
    }
    return out;
  },

  /** Transpose at the leaf level. */
  flipMatrix(tree: Tree): Tree {
    const branches = Object.values(tree);
    const out: Tree = {};
    if (branches.length === 0) return out;
    const maxLen = Math.max(...branches.map((b) => b.length));
    for (let j = 0; j < maxLen; j++) {
      const row: string[] = [];
      for (let i = 0; i < branches.length; i++) {
        if (branches[i][j] !== undefined) row.push(branches[i][j]);
      }
      out['{' + j + '}'] = row;
    }
    return out;
  },
} as const;

export type NodeOps = typeof NODES;
