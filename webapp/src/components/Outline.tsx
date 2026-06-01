import {
  Fragment,
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { Tree } from '../types';
import { expandRows, fmtPath, parsePath } from '../lib/tree';
import s from './Outline.module.css';

/**
 * Optional knobs for turning Outline into a controlled, editable tree renderer.
 *
 * When `interactive` is omitted the component is the pure renderer it has
 * always been; when present the parent passes `tree` + `onTreeChange`, and
 * Outline turns each row's path label into a drag affordance and each row
 * body into a swipe-to-delete surface.
 *
 * Design choice: there is no visible grip icon and no × button. The path
 * label IS the reorder/indent handle (cursor: grab), and a left-swipe on
 * the row body reveals an iOS-style red delete action. Add-new is a quiet
 * `+` footer.
 *
 * Single-tap delete on the revealed action — no confirmation modal. The
 * user can always re-add via `+`, and a confirm step would add friction
 * to a learning interaction where rapid build-up and tear-down is the
 * whole point.
 */
export type OutlineInteractive = {
  onTreeChange: (next: Tree) => void;
  /** Path-label drag to swap row positions / change indent. */
  allowReorder?: boolean;
  /** Swipe-left-to-delete on the row body; also delete via drag-far-left. */
  allowDelete?: boolean;
  /** Render a quiet `+` footer that appends an empty root branch. */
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
  /** When set, Outline gains add/delete/reorder gestures. */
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

/** Append a new empty root-level branch at the next root index. */
function appendBranch(tree: Tree): Tree {
  let maxRoot = -1;
  for (const path of Object.keys(tree)) {
    const parts = parsePath(path);
    if (parts.length >= 1) maxRoot = Math.max(maxRoot, parts[0]);
  }
  return { ...tree, [fmtPath([maxRoot + 1])]: [] };
}

/** Path A is an ancestor (strict) of B. */
function isAncestorPath(a: number[], b: number[]): boolean {
  if (a.length >= b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Re-pack indices so every level's siblings are contiguous 0..n in encounter order. */
function normalisePaths(entries: Array<[number[], string[]]>): Tree {
  // Sort by current numeric path so document order is stable.
  // Then walk and assign new contiguous indices per parent prefix.
  type Counter = { byParent: Map<string, number>; remap: Map<string, number[]> };
  const c: Counter = { byParent: new Map(), remap: new Map() };
  // We process in the supplied order (caller controls insertion order).
  const out: Tree = {};
  for (const [parts, items] of entries) {
    const newParts: number[] = [];
    for (let i = 0; i < parts.length; i++) {
      const parentKey = newParts.join('.');
      const oldKey = parts.slice(0, i + 1).join('.');
      const cached = c.remap.get(oldKey);
      if (cached) {
        newParts.push(cached[cached.length - 1]);
        continue;
      }
      const next = (c.byParent.get(parentKey) ?? 0);
      c.byParent.set(parentKey, next + 1);
      newParts.push(next);
      c.remap.set(oldKey, [...newParts]);
    }
    out[fmtPath(newParts)] = items;
  }
  return out;
}

/**
 * Delete the branch (and any descendants) at `path`.
 *
 * Descendants of a deleted folder vanish along with it — a clean "remove
 * this subtree" semantic. If the deletion would empty the tree, we leave
 * a single empty stub branch so the visual layout doesn't collapse to
 * nothing (the user still has the `+` footer, but the stub keeps the
 * panel from looking broken between deletions).
 */
function deleteAtPath(tree: Tree, path: string): Tree {
  const target = parsePath(path);
  if (target.length === 0) return tree;
  const survivors: Array<[number[], string[]]> = [];
  for (const [p, items] of Object.entries(tree)) {
    const parts = parsePath(p);
    if (parts.length === target.length && parts.every((n, i) => n === target[i])) continue;
    if (isAncestorPath(target, parts)) continue;
    survivors.push([parts, items]);
  }
  if (survivors.length === 0) return { [fmtPath([0])]: [] };
  return normalisePaths(survivors);
}

/**
 * Swap two subtrees in document order. If both paths exist as keys the
 * subtrees rooted at each path trade places; sibling indices renumber so
 * the tree stays contiguous.
 *
 * Implementation: collect the entries in two groups (one belonging to
 * subtree A, one to subtree B, the rest untouched), then rebuild the
 * document order with the groups swapped. This keeps deeper subtrees
 * intact — swapping {0} and {1} moves {0;0}, {0;0;1}, … as a unit.
 */
function swapSubtrees(tree: Tree, pathA: string, pathB: string): Tree {
  const a = parsePath(pathA);
  const b = parsePath(pathB);
  if (a.length === 0 || b.length === 0) return tree;
  // Don't try cross-level swaps — they'd require reparenting semantics
  // that aren't necessarily desired. Same-depth swap only.
  if (a.length !== b.length) return tree;
  // Don't swap a path with its own ancestor/descendant.
  if (isAncestorPath(a, b) || isAncestorPath(b, a)) return tree;

  const inSubtree = (parts: number[], root: number[]) => {
    if (parts.length < root.length) return false;
    for (let i = 0; i < root.length; i++) if (parts[i] !== root[i]) return false;
    return true;
  };

  // Rewrite each path: if it's inside A's subtree, retarget under B (and
  // vice versa). The remainder of the path (below the swap point) stays.
  const survivors: Array<[number[], string[]]> = [];
  for (const [p, items] of Object.entries(tree)) {
    const parts = parsePath(p);
    let next = parts;
    if (inSubtree(parts, a)) {
      next = [...b, ...parts.slice(a.length)];
    } else if (inSubtree(parts, b)) {
      next = [...a, ...parts.slice(b.length)];
    }
    survivors.push([next, items]);
  }
  // Stable-sort lexicographically on numeric segments to give the renormaliser
  // a sane document order to walk.
  survivors.sort((x, y) => {
    const ax = x[0];
    const ay = y[0];
    for (let i = 0; i < Math.max(ax.length, ay.length); i++) {
      const v1 = ax[i] ?? -1;
      const v2 = ay[i] ?? -1;
      if (v1 !== v2) return v1 - v2;
    }
    return 0;
  });
  return normalisePaths(survivors);
}

/**
 * Demote the branch at `path` to become the last child of its previous
 * same-depth sibling. Returns the tree unchanged if there is no previous
 * sibling (depth-0 first row, or a row that's already first at its level).
 *
 * Descendants travel along: demoting {1} when it has children means those
 * children just gain one segment in their path.
 */
function demoteAtPath(tree: Tree, path: string): Tree | null {
  const target = parsePath(path);
  if (target.length === 0) return null;
  const myIdx = target[target.length - 1];
  if (myIdx === 0) return null; // no previous sibling
  const parentPrefix = target.slice(0, -1);
  const prevSibling = [...parentPrefix, myIdx - 1];
  // The previous sibling has to exist (either as a leaf or a folder).
  const prevKey = fmtPath(prevSibling);
  const hasPrev =
    tree[prevKey] !== undefined ||
    Object.keys(tree).some((p) => isAncestorPath(prevSibling, parsePath(p)));
  if (!hasPrev) return null;
  // Count existing children of the previous sibling to place us at the end.
  let childCount = 0;
  for (const p of Object.keys(tree)) {
    const parts = parsePath(p);
    if (parts.length > prevSibling.length && parts.slice(0, prevSibling.length).every((n, i) => n === prevSibling[i])) {
      if (parts.length === prevSibling.length + 1) childCount++;
    }
  }
  // If the previous sibling exists only as a leaf (in `tree` directly) it
  // becomes a folder hosting our subtree; its own items stay attached to
  // the now-folder path. That's fine — Outline rendering tolerates a
  // folder path that also has items.

  const survivors: Array<[number[], string[]]> = [];
  for (const [p, items] of Object.entries(tree)) {
    const parts = parsePath(p);
    if (parts.length >= target.length && parts.slice(0, target.length).every((n, i) => n === target[i])) {
      // Inside our subtree — splice our path's last segment, replace with
      // prev-sibling + childCount + the rest below us.
      const tail = parts.slice(target.length);
      const newParts = [...prevSibling, childCount, ...tail];
      survivors.push([newParts, items]);
    } else {
      survivors.push([parts, items]);
    }
  }
  survivors.sort((x, y) => {
    const ax = x[0];
    const ay = y[0];
    for (let i = 0; i < Math.max(ax.length, ay.length); i++) {
      const v1 = ax[i] ?? -1;
      const v2 = ay[i] ?? -1;
      if (v1 !== v2) return v1 - v2;
    }
    return 0;
  });
  return normalisePaths(survivors);
}

/**
 * Promote the branch at `path` one level up — it becomes the next sibling
 * of its parent. Returns null if the path is already at root level (no
 * parent to escape from).
 *
 * Descendants travel along: promoting {0;1} with children turns those
 * children into descendants of the promoted {1}-or-similar.
 */
function promoteAtPath(tree: Tree, path: string): Tree | null {
  const target = parsePath(path);
  if (target.length <= 1) return null;
  const parent = target.slice(0, -1);
  // New position: parent's parent + (parent's index + 1). i.e. inserted as
  // the next sibling of the parent. The normaliser will renumber so this
  // just needs to be > the parent's index.
  const grandparent = parent.slice(0, -1);
  const newHead = [...grandparent, parent[parent.length - 1] + 0.5];
  // We can't actually put a fractional index in the tree, but we sort
  // numerically and then renormalise — so 0.5 will land between {0} and
  // {1} of the grandparent's children, then become an integer index.
  const survivors: Array<[number[], string[]]> = [];
  for (const [p, items] of Object.entries(tree)) {
    const parts = parsePath(p);
    if (parts.length >= target.length && parts.slice(0, target.length).every((n, i) => n === target[i])) {
      const tail = parts.slice(target.length);
      const newParts = [...newHead, ...tail];
      survivors.push([newParts, items]);
    } else {
      survivors.push([parts, items]);
    }
  }
  survivors.sort((x, y) => {
    const ax = x[0];
    const ay = y[0];
    for (let i = 0; i < Math.max(ax.length, ay.length); i++) {
      const v1 = ax[i] ?? -Infinity;
      const v2 = ay[i] ?? -Infinity;
      if (v1 !== v2) return v1 - v2;
    }
    return 0;
  });
  return normalisePaths(survivors);
}

/** Visual constants for the gesture system. */
const INDENT_STEP = 20; // px per nesting level
const SWIPE_REVEAL = 80; // px width of revealed delete action
const SWIPE_COMMIT = 28; // px past which we snap to fully-revealed
const DRAG_THRESHOLD = 4; // px before we consider a gesture started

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

  // ---- Path-label drag (reorder + indent change) -------------------------
  // We track dx/dy live so the row visually translates as the user drags.
  // dx maps to indent steps (live preview); dy + hovered-row-at-release
  // determines the swap target. On release we commit BOTH if applicable.
  type PathDragState = {
    path: string;
    pointerId: number;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    moved: boolean;
    hoverPath: string | null;
  };
  const pathDragRef = useRef<PathDragState | null>(null);
  const [pathDrag, setPathDrag] = useState<{
    path: string;
    dx: number;
    dy: number;
    hoverPath: string | null;
    indentDelta: number;
  } | null>(null);

  // ---- Swipe-to-delete on row body ---------------------------------------
  // Tracked per row. Only one row can be in "swiped" state at a time —
  // tapping/swiping another row collapses the previous.
  const [swipedPath, setSwipedPath] = useState<string | null>(null);
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  type SwipeState = {
    path: string;
    pointerId: number;
    startX: number;
    startY: number;
    dx: number;
    captured: boolean;
    target: HTMLElement;
  };
  const swipeRef = useRef<SwipeState | null>(null);

  // ---- Path-label drag handlers ------------------------------------------

  const handlePathDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, path: string) => {
      if (!interactive?.allowReorder) return;
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      pathDragRef.current = {
        path,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        dx: 0,
        dy: 0,
        moved: false,
        hoverPath: null,
      };
      // Collapse any swiped row when a new gesture starts.
      setSwipedPath(null);
      setSwipeOffset(0);
    },
    [interactive],
  );

  const handlePathMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const drag = pathDragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    drag.dx = dx;
    drag.dy = dy;
    // Hit-test for hover row (used for vertical swap target). We use
    // elementsFromPoint (plural) and SKIP the dragged row, because the
    // dragged row's own transform places its visual self under the
    // pointer — single elementFromPoint would always return it and the
    // swap target would never resolve to anything else.
    const stack = document.elementsFromPoint(e.clientX, e.clientY);
    let hoverPath: string | null = null;
    for (const el of stack) {
      const row = (el as HTMLElement).closest('[data-reorder-path]') as HTMLElement | null;
      if (!row) continue;
      const path = row.getAttribute('data-reorder-path');
      if (!path || path === drag.path) continue;
      hoverPath = path;
      break;
    }
    drag.hoverPath = hoverPath;
    const indentDelta = Math.trunc(dx / INDENT_STEP);
    setPathDrag({
      path: drag.path,
      dx,
      dy,
      hoverPath: drag.hoverPath,
      indentDelta,
    });
  }, []);

  const handlePathUp = useCallback(() => {
    const drag = pathDragRef.current;
    pathDragRef.current = null;
    setPathDrag(null);
    if (!drag || !interactive) return;
    if (!drag.moved) return;

    const horiz = Math.abs(drag.dx);
    const vert = Math.abs(drag.dy);
    const indentDelta = Math.trunc(drag.dx / INDENT_STEP);

    // (Removed: drag-far-left → delete. Too easy to delete by accident when
    // promoting a deep branch all the way out. Delete is now exclusively the
    // swipe-left-on-the-row-body gesture.)

    // Horizontal dominant → indent change.
    if (horiz > vert && Math.abs(indentDelta) >= 1) {
      if (indentDelta > 0) {
        const next = demoteAtPath(tree, drag.path);
        if (next) interactive.onTreeChange(next);
        return;
      } else {
        const next = promoteAtPath(tree, drag.path);
        if (next) interactive.onTreeChange(next);
        return;
      }
    }

    // Vertical dominant → swap with hovered row.
    if (drag.hoverPath && drag.hoverPath !== drag.path) {
      interactive.onTreeChange(swapSubtrees(tree, drag.path, drag.hoverPath));
      return;
    }
    // No commit — snap back animation happens automatically because
    // pathDrag is cleared.
  }, [interactive, tree]);

  const handlePathCancel = useCallback(() => {
    pathDragRef.current = null;
    setPathDrag(null);
  }, []);

  // ---- Swipe-to-delete handlers ------------------------------------------

  const handleBodyDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, path: string) => {
      if (!interactive?.allowDelete) return;
      if (e.button !== undefined && e.button !== 0) return;
      // Don't start a swipe if the user is interacting with a pill or
      // anything explicitly marked as ungrabbable (e.g. inline drop slots).
      const tgt = e.target as HTMLElement;
      if (tgt.closest('[data-no-swipe]') || tgt.closest('.gh-pill')) return;
      swipeRef.current = {
        path,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        dx: 0,
        captured: false,
        target: e.currentTarget as HTMLElement,
      };
    },
    [interactive],
  );

  const handleBodyMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const sw = swipeRef.current;
    if (!sw) return;
    const dx = e.clientX - sw.startX;
    const dy = e.clientY - sw.startY;
    // Only commit to a horizontal swipe gesture once horizontal motion
    // dominates and crosses the threshold. This way a vertical scroll
    // attempt (even on a row body) isn't hijacked.
    if (!sw.captured) {
      if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        // Vertical scroll intent — abandon the swipe.
        swipeRef.current = null;
        return;
      }
      sw.captured = true;
      try {
        sw.target.setPointerCapture(sw.pointerId);
      } catch {
        // setPointerCapture can throw if the element no longer hosts the
        // pointer; safe to ignore — we just fall back to bubbling events.
      }
    }
    sw.dx = dx;
    // Clamp: only left-swipe reveals; rightward past 0 closes any open row.
    let off = Math.max(-SWIPE_REVEAL - 12, Math.min(0, dx));
    // If a different row was previously swiped open, opening THIS row
    // collapses it (the visual update happens via swipedPath state).
    if (swipedPath && swipedPath !== sw.path && dx < -DRAG_THRESHOLD) {
      setSwipedPath(null);
    }
    setSwipedPath(sw.path);
    setSwipeOffset(off);
  }, [swipedPath]);

  const handleBodyUp = useCallback(() => {
    const sw = swipeRef.current;
    swipeRef.current = null;
    if (!sw) return;
    if (!sw.captured) return;
    if (sw.dx < -SWIPE_COMMIT) {
      // Snap to fully revealed.
      setSwipedPath(sw.path);
      setSwipeOffset(-SWIPE_REVEAL);
    } else {
      // Snap back closed.
      setSwipedPath(null);
      setSwipeOffset(0);
    }
  }, []);

  const handleBodyCancel = useCallback(() => {
    swipeRef.current = null;
    setSwipedPath(null);
    setSwipeOffset(0);
  }, []);

  // ---- Tap-outside collapses any open swipe row --------------------------
  useEffect(() => {
    if (!swipedPath) return;
    const onDocPointer = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el) return;
      // If the click is inside the still-open swiped row, ignore — they
      // either tapped the delete action (handled separately) or are
      // intentionally interacting with the row content.
      if (el.closest(`[data-swipe-path="${swipedPath}"]`)) return;
      setSwipedPath(null);
      setSwipeOffset(0);
    };
    document.addEventListener('pointerdown', onDocPointer, true);
    return () => document.removeEventListener('pointerdown', onDocPointer, true);
  }, [swipedPath]);

  const handleDeleteClick = useCallback(
    (path: string) => {
      if (!interactive?.allowDelete) return;
      setSwipedPath(null);
      setSwipeOffset(0);
      interactive.onTreeChange(deleteAtPath(tree, path));
    },
    [interactive, tree],
  );

  const handleAddBranch = useCallback(() => {
    if (!interactive?.allowAddBranch) return;
    interactive.onTreeChange(appendBranch(tree));
  }, [interactive, tree]);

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
        const isSwiped = interactive && swipedPath === path;
        const isPathDragging = interactive && pathDrag && pathDrag.path === path;
        const isPathHover =
          interactive &&
          pathDrag &&
          pathDrag.hoverPath === path &&
          pathDrag.path !== path;

        // Live indent preview while the path label is being dragged.
        // We add indentDelta to the visible depth, clamped at depth 0
        // (you can't promote past the root). The clamp also feeds back
        // into the horizontal translate below so the row appears to hit
        // a wall when the user drags further left than allowed.
        const rawIndentDelta = isPathDragging && pathDrag ? pathDrag.indentDelta : 0;
        const clampedIndentDelta = Math.max(-depth, rawIndentDelta);
        const previewIndent =
          isPathDragging && pathDrag
            ? depth + clampedIndentDelta
            : depth;

        // Row transform: the path drag's horizontal motion commits as an
        // indent change (visualised via padding-left), so we don't
        // double-count it in translateX — translate only the dy and the
        // residual fractional dx within the current tab stop.
        const pathDragDx = isPathDragging && pathDrag
          ? pathDrag.dx - clampedIndentDelta * INDENT_STEP
          : 0;
        const pathDragDy = isPathDragging && pathDrag ? pathDrag.dy : 0;
        const swipeDx = isSwiped ? swipeOffset : 0;

        const transform =
          isPathDragging
            ? `translate(${pathDragDx}px, ${pathDragDy}px)`
            : isSwiped
              ? `translateX(${swipeDx}px)`
              : undefined;

        const transition =
          isPathDragging || (swipeRef.current && swipeRef.current.path === path)
            ? 'none'
            : 'transform 200ms cubic-bezier(.2,.8,.2,1)';

        const pathLabelClass =
          'gh-path' +
          (interactive?.allowReorder ? ' ' + s.pathDraggable : '') +
          (isPathDragging ? ' ' + s.pathDragging : '');

        const pathLabelHandlers = interactive?.allowReorder
          ? {
              onPointerDown: (e: React.PointerEvent<HTMLElement>) =>
                handlePathDown(e, path),
              onPointerMove: handlePathMove,
              onPointerUp: handlePathUp,
              onPointerCancel: handlePathCancel,
            }
          : {};

        // Row body handlers — only when delete is allowed and we're NOT
        // dragging the path label (which uses its own pointer capture).
        const bodyHandlers = interactive?.allowDelete
          ? {
              onPointerDown: (e: React.PointerEvent<HTMLElement>) =>
                handleBodyDown(e, path),
              onPointerMove: handleBodyMove,
              onPointerUp: handleBodyUp,
              onPointerCancel: handleBodyCancel,
            }
          : {};

        // The swipe-delete affordance behind the row content. Rendered
        // absolutely on the right; revealed as the row slides left.
        // We stop pointerdown propagation so a tap on the action doesn't
        // bubble up and start a fresh swipe gesture on the row body.
        const deleteAction = interactive?.allowDelete ? (
          <button
            type="button"
            className={s.deleteAction}
            aria-label={`Delete ${path}`}
            data-no-swipe
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              handleDeleteClick(path);
            }}
            tabIndex={isSwiped ? 0 : -1}
          >
            Delete
          </button>
        ) : null;

        const dropTargetSlot =
          style === 'inline' && hasDrop ? (
            <span
              className="gh-drop"
              data-drop-path={path}
              data-drop-id={dropTargets![path]}
              data-no-swipe
            />
          ) : null;

        const inlinePills =
          style === 'inline' && hasItems ? (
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
          ) : null;

        // Folder row: the path label sits at the start, draggable when
        // interactive; the row body holds inline pills/drop slot (inline
        // style) and is swipe-target when delete is enabled.
        const folderRow = (
          <div
            key={path + ':folder'}
            className={
              'gh-row gh-row-folder' +
              (interactive ? ' ' + s.row : '') +
              (isPathDragging ? ' ' + s.rowDragging : '') +
              (isPathHover ? ' ' + s.dropTarget : '')
            }
            data-path={path}
            data-reorder-path={interactive?.allowReorder ? path : undefined}
            data-swipe-path={interactive ? path : undefined}
            data-swiped={isSwiped ? '1' : undefined}
            style={{
              paddingLeft: previewIndent * INDENT_STEP,
              transform,
              transition,
              zIndex: isPathDragging ? 5 : undefined,
              position: interactive ? 'relative' : undefined,
            }}
            {...bodyHandlers}
          >
            {deleteAction}
            <span className={pathLabelClass} {...pathLabelHandlers}>
              {FOLDER_ICON}
              <span>{path}</span>
            </span>
            {inlinePills}
            {dropTargetSlot}
          </div>
        );

        if (style === 'inline') return folderRow;

        // nested style: items on their own indented row.
        const itemsRow =
          hasItems || hasDrop ? (
            <div
              key={path + ':items'}
              className="gh-row gh-row-items"
              data-path={path}
              data-swipe-path={interactive ? path : undefined}
              style={{
                paddingLeft: (previewIndent + 1) * INDENT_STEP,
                transform,
                transition,
              }}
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
                <span
                  className="gh-drop"
                  data-drop-path={path}
                  data-drop-id={dropTargets![path]}
                  data-no-swipe
                />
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
        </button>
      )}
    </div>
  );
});

export default Outline;
