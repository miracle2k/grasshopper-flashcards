import type { Tree } from '../types';

export function parsePath(p: string): number[] {
  const m = /^\{(.*)\}$/.exec(p.trim());
  if (!m) return [];
  if (m[1] === '') return [];
  return m[1].split(';').map((x) => parseInt(x, 10));
}

export function fmtPath(parts: number[]): string {
  return '{' + parts.join(';') + '}';
}

export function pathDepth(p: string): number {
  return parsePath(p).length;
}

export type OutlineRow = {
  path: string;
  items: string[] | null; // null for ancestor-only folder rows
  depth: number;
};

/**
 * Expand a tree's paths so every ancestor folder row is rendered too,
 * in proper document order. depth is 0-based (root = {0} → depth 0).
 */
export function expandRows(tree: Tree): OutlineRow[] {
  const seen = new Map<string, string[] | null>();
  for (const path of Object.keys(tree)) {
    const parts = parsePath(path);
    for (let i = 1; i < parts.length; i++) {
      const anc = fmtPath(parts.slice(0, i));
      if (!seen.has(anc)) seen.set(anc, null);
    }
    seen.set(path, tree[path]);
  }
  const out: OutlineRow[] = [];
  for (const [path, items] of seen) {
    out.push({ path, items, depth: pathDepth(path) - 1 });
  }
  return out;
}

/**
 * Drop empty-items keys whose descendants exist as their own keys. Those
 * are "synthetic ancestor" rows that the Outline renders as folder-only
 * anyway — visually indistinguishable from a real null-ancestor row, so
 * structural equality should ignore them.
 *
 * Used by the build mechanics (PlaceBuild, NodeGraph BuildVariant) so a
 * gesture-built tree compares equal to the canonical expected tree even
 * when the user had to retain a parent branch (e.g. `{0}: []`) as the
 * substrate for demoting siblings into `{0;0}`, `{0;1}`.
 */
export function stripSyntheticAncestors(tree: Tree): Tree {
  const keys = Object.keys(tree);
  const parts: Record<string, number[]> = {};
  for (const k of keys) parts[k] = parsePath(k);
  const out: Tree = {};
  for (const k of keys) {
    if (tree[k].length === 0) {
      const me = parts[k];
      const hasChild = keys.some((other) => {
        if (other === k) return false;
        const op = parts[other];
        if (op.length <= me.length) return false;
        for (let i = 0; i < me.length; i++) if (op[i] !== me[i]) return false;
        return true;
      });
      if (hasChild) continue;
    }
    out[k] = tree[k];
  }
  return out;
}

/** Cheap structural equality on trees (paths + ordered items). */
export function treeEqual(a: Tree, b: Tree): boolean {
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (let i = 0; i < ak.length; i++) {
    if (ak[i] !== bk[i]) return false;
    const av = a[ak[i]];
    const bv = b[bk[i]];
    if (av.length !== bv.length) return false;
    for (let j = 0; j < av.length; j++) if (av[j] !== bv[j]) return false;
  }
  return true;
}
