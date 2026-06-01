import { Fragment, forwardRef, useCallback, useRef, useState } from 'react';
import type { Tree } from '../types';
import { expandRows, fmtPath, parsePath } from '../lib/tree';
import s from './Outline.module.css';

/**
 * Optional knobs for turning Outline into a controlled, editable tree renderer.
 * When absent the component is the pure renderer it has always been; when
 * present the parent passes `tree` + `onTreeChange`, and Outline renders
 * subtle controls per branch (drag-handle reorder, × delete) plus an
 * optional "+ branch" footer.
 *
 * Design choice: single-tap delete (no confirmation modal). The user can
 * re-add via "+ branch" — this isn't a destructive context, and a confirm
 * step would add friction to a learning interaction where rapid build-up
 * and tear-down is the whole point.
 */
export type OutlineInteractive = {
  onTreeChange: (next: Tree) => void;
  /** Render a 6-dot drag handle per branch row; drag to swap root-level order. */
  allowReorder?: boolean;
  /** Render a small × delete per branch row. Folder-only parents promote
   *  their descendants up one level when removed. */
  allowDelete?: boolean;
  /** Render a "+ branch" footer row that appends an empty root branch. */
  allowAddBranch?: boolean;
};

type OutlineProps = {
  tree: Tree;
  compact?: boolean;
  flush?: boolean;
  style?: 'nested' | 'inline';
  pillClass?: string;
  pillProps?: (path: string, item: string, index: number) => Record<string, unknown> | undefined;
  dropTargets?: Record<string, string>; // path -> id
  onDropAt?: (path: string, item: string) => void;
  className?: string;
  /** When set, Outline gains add/delete/reorder controls. */
  interactive?: OutlineInteractive;
};

const FOLDER_ICON = (
  <svg
    className="gh-folder-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2h9A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-11Z" />
  </svg>
);

const GRIP_ICON = (
  <svg
    className={s.gripIcon}
    viewBox="0 0 12 16"
    fill="currentColor"
    aria-hidden="true"
  >
    <circle cx="3" cy="3" r="1.2" />
    <circle cx="3" cy="8" r="1.2" />
    <circle cx="3" cy="13" r="1.2" />
    <circle cx="9" cy="3" r="1.2" />
    <circle cx="9" cy="8" r="1.2" />
    <circle cx="9" cy="13" r="1.2" />
  </svg>
);

const CLOSE_ICON = (
  <svg
    className={s.closeIcon}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M4 4 L12 12 M12 4 L4 12" />
  </svg>
);

/** Append a new empty root-level branch at the next root index. */
function appendBranch(tree: Tree): Tree {
  let maxRoot = -1;
  for (const path of Object.keys(tree)) {
    const parts = parsePath(path);
    if (parts.length >= 1) maxRoot = Math.max(maxRoot, parts[0]);
  }
  return { ...tree, [fmtPath([maxRoot + 1])]: [] };
}

/**
 * Delete the branch (or folder) at `path` from the tree.
 *
 * - Leaf branch (the path is itself a key in the tree): drop just that entry,
 *   then renumber the siblings at that level so {0},{1},{2} stays contiguous.
 * - Folder-only ancestor (path appears only as a prefix of other branches):
 *   PROMOTE descendants up one level. e.g. deleting {1} when {1;0} and {1;1}
 *   exist turns them into siblings of the now-removed {1}. The promoted
 *   children take the slot the deleted folder occupied, and subsequent
 *   siblings shift up to make room — so deleting {1} from {0},{1;0},{1;1},{2}
 *   yields {0},{1},{2},{3} (the two ex-children land at {1} and {2}, and the
 *   former {2} becomes {3}).
 *
 * Edge case: if removal would empty the tree, leave one empty stub branch so
 * the user still has something to interact with (otherwise the "+ branch"
 * affordance is the only way back, which we want to preserve, but a stub
 * keeps the visual layout from collapsing to nothing).
 *
 * Path renormalisation is the genuinely hard part here — the naive approach
 * (renumber siblings of the removed path) collides when promoted children
 * land on the same indices as existing siblings. The implementation below
 * does a stable two-step: collect "groups" at the deleted level (one per
 * surviving entry in document order), then reassign group indices 0..n.
 */
function deleteAtPath(tree: Tree, path: string): Tree {
  const target = parsePath(path);
  if (target.length === 0) return tree;
  const parentPrefix = target.slice(0, -1);
  const reindexDepth = target.length - 1;

  const isAncestor = (parts: number[], anc: number[]) => {
    if (parts.length <= anc.length) return false;
    for (let i = 0; i < anc.length; i++) if (parts[i] !== anc[i]) return false;
    return true;
  };
  const sharesParent = (parts: number[]) => {
    if (parts.length <= reindexDepth) return false;
    for (let i = 0; i < parentPrefix.length; i++) {
      if (parts[i] !== parentPrefix[i]) return false;
    }
    return true;
  };

  // Walk the entries in document order. For each one, decide:
  //   a) drop entirely (exact match)
  //   b) promote (descendant of the folder being removed) — its "group key"
  //      at the deleted level is its OWN segment-one-deeper.
  //   c) keep as-is — its group key is its original segment at reindexDepth.
  //   d) untouched (different subtree entirely) — passes through.
  //
  // Each entry's group key determines which slot it claims at the deleted
  // level. Group keys are assigned new contiguous indices in encounter order.
  type Survivor = { parts: number[]; items: string[]; groupKey?: number };
  const survivors: Survivor[] = [];
  for (const [p, items] of Object.entries(tree)) {
    const parts = parsePath(p);
    if (parts.length === target.length && parts.every((n, i) => n === target[i])) {
      continue; // exact match: drop
    }
    if (isAncestor(parts, target)) {
      // Promote: the segment immediately under the removed folder becomes
      // the new group identity at the deleted depth. The deleted folder's
      // own segment is spliced out of the path.
      const promotedParts = [...parts.slice(0, reindexDepth), ...parts.slice(target.length)];
      const groupKey = parts[target.length]; // the next segment down
      survivors.push({ parts: promotedParts, items, groupKey });
    } else if (sharesParent(parts)) {
      // Same parent as the deleted node — its segment at reindexDepth
      // participates in renumbering. We tag the group key with a large
      // offset so it never collides with promoted children's group keys
      // (which can occupy the deleted folder's slot).
      survivors.push({ parts: [...parts], items, groupKey: 1_000_000 + parts[reindexDepth] });
    } else {
      survivors.push({ parts: [...parts], items });
    }
  }

  // Assign new contiguous indices to group keys, in encounter order.
  // Groups derived from promotion (low keys) come from the deleted folder's
  // children; groups from existing siblings (high keys >= 1_000_000) come
  // after — but encounter order keeps the tree's document order intact, so
  // a sibling that appeared BEFORE the deleted folder in the source stays
  // before its ex-children in the output.
  const groupIndexRemap = new Map<number, number>();
  let nextIdx = 0;
  // We also need to know what indices the ORIGINAL siblings (other than the
  // deleted target) had, so promoted children can be slotted into the
  // deleted folder's old position. The simplest invariant: walk survivors
  // in their stored order; first time we see each group key, assign it the
  // next free index that's >= the index it WOULD have had, accounting for
  // the removal of the target's index.
  // But honestly, the cleanest semantic is "preserve document order at the
  // deleted level". So we do exactly that: encounter order → 0,1,2,…
  for (const s of survivors) {
    if (s.groupKey === undefined) continue;
    if (!groupIndexRemap.has(s.groupKey)) {
      groupIndexRemap.set(s.groupKey, nextIdx++);
    }
  }

  const next: Tree = {};
  for (const s of survivors) {
    const parts = [...s.parts];
    if (s.groupKey !== undefined) {
      parts[reindexDepth] = groupIndexRemap.get(s.groupKey)!;
    }
    next[fmtPath(parts)] = s.items;
  }

  if (Object.keys(next).length === 0) {
    next[fmtPath([0])] = [];
  }
  return next;
}

/** Swap two root-level branches and renumber so {0},{1},{2} stays contiguous. */
function swapRootBranches(tree: Tree, pathA: string, pathB: string): Tree {
  const a = parsePath(pathA);
  const b = parsePath(pathB);
  if (a.length !== 1 || b.length !== 1) return tree;
  const ai = a[0];
  const bi = b[0];
  if (ai === bi) return tree;
  const next: Tree = {};
  for (const [p, items] of Object.entries(tree)) {
    const parts = parsePath(p);
    if (parts.length === 0) {
      next[p] = items;
      continue;
    }
    let head = parts[0];
    if (head === ai) head = bi;
    else if (head === bi) head = ai;
    next[fmtPath([head, ...parts.slice(1)])] = items;
  }
  // Re-sort top-level so output order matches the new numbering.
  const sorted: Tree = {};
  const keys = Object.keys(next).sort((p1, p2) => {
    const a1 = parsePath(p1);
    const a2 = parsePath(p2);
    for (let i = 0; i < Math.max(a1.length, a2.length); i++) {
      const v1 = a1[i] ?? -1;
      const v2 = a2[i] ?? -1;
      if (v1 !== v2) return v1 - v2;
    }
    return 0;
  });
  for (const k of keys) sorted[k] = next[k];
  return sorted;
}

const Outline = forwardRef<HTMLDivElement, OutlineProps>(function Outline(
  {
    tree,
    compact,
    flush,
    style = 'nested',
    pillClass,
    pillProps,
    dropTargets,
    className,
    interactive,
  },
  ref,
) {
  const rows = expandRows(tree);

  // Pointer-drag state for branch reorder. Kept local rather than using
  // usePointerDrag because the drag-handle pattern (no ghost clone, just
  // hit-testing other rows) is materially different from the pill drag —
  // we only need to track which row the pointer is over and commit a swap
  // on release.
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [hoverPath, setHoverPath] = useState<string | null>(null);
  const dragRef = useRef<{ path: string; pointerId: number } | null>(null);

  const handleReorderDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, path: string) => {
      if (!interactive?.allowReorder) return;
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = { path, pointerId: e.pointerId };
      setDragPath(path);
    },
    [interactive],
  );

  const handleReorderMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el) {
      setHoverPath(null);
      return;
    }
    const row = (el as HTMLElement).closest('[data-reorder-path]') as HTMLElement | null;
    setHoverPath(row?.getAttribute('data-reorder-path') || null);
  }, []);

  const handleReorderUp = useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    const target = hoverPath;
    setDragPath(null);
    setHoverPath(null);
    if (!drag || !interactive) return;
    if (!target || target === drag.path) return;
    interactive.onTreeChange(swapRootBranches(tree, drag.path, target));
  }, [hoverPath, interactive, tree]);

  const handleReorderCancel = useCallback(() => {
    dragRef.current = null;
    setDragPath(null);
    setHoverPath(null);
  }, []);

  const handleDelete = useCallback(
    (path: string) => {
      if (!interactive?.allowDelete) return;
      interactive.onTreeChange(deleteAtPath(tree, path));
    },
    [interactive, tree],
  );

  const handleAddBranch = useCallback(() => {
    if (!interactive?.allowAddBranch) return;
    interactive.onTreeChange(appendBranch(tree));
  }, [interactive, tree]);

  // Only root-level branches participate in reorder for this pass; deeper
  // nesting hides the grip to keep semantics unambiguous (swapping {0;1}
  // with {1;0} would need a more involved reparenting model).
  const showControlsFor = (path: string) => {
    const depth = parsePath(path).length;
    return depth === 1;
  };

  return (
    <div
      ref={ref}
      className={
        'gh-outline' +
        (compact ? ' compact' : '') +
        (flush ? ' flush' : '') +
        (interactive ? ' ' + s.interactive : '') +
        (className ? ' ' + className : '')
      }
    >
      {rows.map(({ path, items, depth }) => {
        const hasItems = items && items.length > 0;
        const hasDrop = dropTargets && dropTargets[path];
        const isRoot = showControlsFor(path);
        const interactiveControls =
          interactive && isRoot ? (
            <span className={s.rowControls}>
              {interactive.allowReorder && (
                <button
                  type="button"
                  className={
                    s.gripBtn + (dragPath === path ? ' ' + s.gripActive : '')
                  }
                  aria-label={`Reorder branch ${path}`}
                  onPointerDown={(e) => handleReorderDown(e, path)}
                  onPointerMove={handleReorderMove}
                  onPointerUp={handleReorderUp}
                  onPointerCancel={handleReorderCancel}
                >
                  {GRIP_ICON}
                </button>
              )}
              {interactive.allowDelete && (
                <button
                  type="button"
                  className={s.deleteBtn}
                  aria-label={`Delete branch ${path}`}
                  onClick={() => handleDelete(path)}
                >
                  {CLOSE_ICON}
                </button>
              )}
            </span>
          ) : null;

        const folderRow = (
          <div
            key={path + ':folder'}
            className={
              'gh-row gh-row-folder' +
              (interactive && isRoot && hoverPath === path && dragPath && dragPath !== path
                ? ' ' + s.dropTarget
                : '')
            }
            data-path={path}
            data-reorder-path={interactive?.allowReorder && isRoot ? path : undefined}
            style={{ paddingLeft: depth * 20 }}
          >
            <span className="gh-path">
              {FOLDER_ICON}
              <span>{path}</span>
            </span>
            {style === 'inline' && hasItems && (
              <span className="gh-pills">
                {items!.map((item, i) => (
                  <span
                    key={i}
                    className={'gh-pill' + (pillClass ? ' ' + pillClass : '')}
                    data-path={path}
                    data-index={i}
                    data-item={item}
                    {...(pillProps?.(path, item, i) || {})}
                  >
                    {item}
                  </span>
                ))}
              </span>
            )}
            {style === 'inline' && hasDrop && (
              <span className="gh-drop" data-drop-path={path} data-drop-id={dropTargets![path]} />
            )}
            {interactiveControls}
          </div>
        );

        if (style === 'inline') return folderRow;

        // nested style: items on their own indented row
        const itemsRow =
          hasItems || hasDrop ? (
            <div
              key={path + ':items'}
              className="gh-row gh-row-items"
              data-path={path}
              style={{ paddingLeft: (depth + 1) * 20 }}
            >
              {hasItems && (
                <span className="gh-pills">
                  {items!.map((item, i) => (
                    <span
                      key={i}
                      className={'gh-pill' + (pillClass ? ' ' + pillClass : '')}
                      data-path={path}
                      data-index={i}
                      data-item={item}
                      {...(pillProps?.(path, item, i) || {})}
                    >
                      {item}
                    </span>
                  ))}
                </span>
              )}
              {hasDrop && (
                <span className="gh-drop" data-drop-path={path} data-drop-id={dropTargets![path]} />
              )}
            </div>
          ) : null;

        return (
          <Fragment key={path}>
            {folderRow}
            {itemsRow}
          </Fragment>
        );
      })}
      {interactive?.allowAddBranch && (
        <button
          type="button"
          className={s.addBranch}
          onClick={handleAddBranch}
          aria-label="Add new branch"
        >
          <span className={s.addPlus}>+</span>
          <span>branch</span>
        </button>
      )}
    </div>
  );
});

export default Outline;
