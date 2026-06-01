/**
 * Capture pill positions before a re-render, then animate surviving pills
 * from their old positions to the new ones. Mirrors the flipReplace helper
 * in ideas.html. Call captureRects() right before changing state, then
 * runFlip() in a layout-effect once React has committed the new DOM.
 */
export type RectMap = Map<string, DOMRect[]>;

export function captureRects(container: HTMLElement): RectMap {
  const map: RectMap = new Map();
  container.querySelectorAll('.gh-pill').forEach((el) => {
    const k = (el.textContent || '').trim();
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(el.getBoundingClientRect());
  });
  return map;
}

export function runFlip(container: HTMLElement, oldRects: RectMap) {
  const usage = new Map<string, number>();
  container.querySelectorAll<HTMLElement>('.gh-pill').forEach((p) => {
    const k = (p.textContent || '').trim();
    const idx = usage.get(k) || 0;
    const olds = oldRects.get(k);
    if (olds && olds[idx]) {
      const oldRect = olds[idx];
      const newRect = p.getBoundingClientRect();
      const dx = oldRect.left - newRect.left;
      const dy = oldRect.top - newRect.top;
      if (dx !== 0 || dy !== 0) {
        p.style.transform = `translate(${dx}px, ${dy}px)`;
        p.style.transition = 'none';
        // eslint-disable-next-line @typescript-eslint/no-unused-expressions
        p.getBoundingClientRect(); // force layout
        requestAnimationFrame(() => {
          p.style.transition = 'transform 1500ms cubic-bezier(.2,.7,.2,1)';
          p.style.transform = '';
        });
      }
      usage.set(k, idx + 1);
    } else {
      // new pill — fade/scale in
      p.style.opacity = '0';
      p.style.transform = 'scale(0.7)';
      p.style.transition = 'none';
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions
      p.getBoundingClientRect();
      requestAnimationFrame(() => {
        p.style.transition = 'opacity 950ms ease, transform 950ms cubic-bezier(.2,.7,.2,1)';
        p.style.opacity = '1';
        p.style.transform = '';
      });
    }
  });
}
