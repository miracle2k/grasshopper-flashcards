import { useCallback, useRef } from 'react';

/**
 * Mobile-first drag. Native HTML5 drag-and-drop fights with iOS Safari, so we
 * roll a tiny pointer-event based picker:
 *   - pointerdown — capture the pointer, remember the start position
 *   - first pointermove past a small threshold — clone the pill into a fixed
 *     "ghost" follower that tracks the cursor, hide the original
 *   - pointermove — keep the ghost under the cursor, hit-test the element
 *     under the pointer for `[data-drop-id]` / class-based zone highlights
 *   - pointerup — final hit-test, call onDrop with the matched zone (if any)
 *
 * The component using this hook attaches the returned handlers to each pill
 * element. The drag zones declare themselves with `data-drop-id="<id>"` (for
 * per-branch slots inside an Outline) or by matching a CSS class (for
 * surrounding "drop-anywhere-in-this-region" semantics).
 */

export type DragHit = {
  dropId?: string; // matched data-drop-id="..." element
  hitClass?: string; // matched .className element (e.g. 'gh-input-zone')
};

export type DragOptions = {
  /** CSS class names whose closest-match qualifies as a drop target. */
  zoneClasses?: string[];
  /** Called as the pointer moves over potential zones — typically to toggle
   *  a hover/highlight class. */
  onHover?: (hit: DragHit) => void;
  /** Called on pointer up. The matched hit (if any) is passed through. */
  onDrop: (hit: DragHit, item: string) => void;
};

type DragState = {
  pillEl: HTMLElement;
  item: string;
  ghost: HTMLElement | null;
  dx: number;
  dy: number;
  startX: number;
  startY: number;
  moved: boolean;
};

const MOVE_THRESHOLD = 4; // px

export function usePointerDrag(opts: DragOptions) {
  const dragRef = useRef<DragState | null>(null);
  // Stash opts in a ref so the handlers always see the latest version
  // without us having to re-bind every render.
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const resolveHit = useCallback((x: number, y: number): DragHit => {
    const el = document.elementFromPoint(x, y);
    if (!el) return {};
    const dropEl = (el as HTMLElement).closest('[data-drop-id]') as HTMLElement | null;
    if (dropEl) return { dropId: dropEl.getAttribute('data-drop-id') || undefined };
    for (const cls of optsRef.current.zoneClasses || []) {
      const z = (el as HTMLElement).closest('.' + cls);
      if (z) return { hitClass: cls };
    }
    return {};
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>, item: string) => {
    // Only handle a single primary press; ignore right-click etc.
    if (e.button !== undefined && e.button !== 0) return;
    const pill = e.currentTarget;
    pill.setPointerCapture(e.pointerId);
    dragRef.current = {
      pillEl: pill,
      item,
      ghost: null,
      dx: 0,
      dy: 0,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
  }, []);

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dxAbs = Math.abs(e.clientX - drag.startX);
      const dyAbs = Math.abs(e.clientY - drag.startY);
      if (!drag.moved && dxAbs < MOVE_THRESHOLD && dyAbs < MOVE_THRESHOLD) return;
      if (!drag.ghost) {
        const r = drag.pillEl.getBoundingClientRect();
        const g = drag.pillEl.cloneNode(true) as HTMLElement;
        g.classList.add('flying');
        g.style.left = r.left + 'px';
        g.style.top = r.top + 'px';
        g.style.width = r.width + 'px';
        document.body.appendChild(g);
        drag.ghost = g;
        drag.dx = e.clientX - r.left;
        drag.dy = e.clientY - r.top;
        drag.pillEl.classList.add('ghost');
        drag.moved = true;
      }
      drag.ghost.style.left = e.clientX - drag.dx + 'px';
      drag.ghost.style.top = e.clientY - drag.dy + 'px';
      optsRef.current.onHover?.(resolveHit(e.clientX, e.clientY));
    },
    [resolveHit],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      if (drag.ghost) drag.ghost.remove();
      drag.pillEl.classList.remove('ghost');
      const hit = drag.moved ? resolveHit(e.clientX, e.clientY) : {};
      optsRef.current.onHover?.({});
      if (drag.moved) optsRef.current.onDrop(hit, drag.item);
      dragRef.current = null;
    },
    [resolveHit],
  );

  const onPointerCancel = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.ghost) drag.ghost.remove();
    drag.pillEl.classList.remove('ghost');
    optsRef.current.onHover?.({});
    dragRef.current = null;
  }, []);

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
