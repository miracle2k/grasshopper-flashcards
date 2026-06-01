import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import s from './NodeGraph.module.css';
import ms from './Mechanics.module.css';
import type {
  NodeGraphConfig,
  NodeGraphMode,
  PinModifier,
  Tree,
  TreeOption,
} from '../../types';
import { NODES } from '../../lib/nodes';
import { stripSyntheticAncestors, treeEqual } from '../../lib/tree';
import { NODE_GRAPH_OPS, correctFb } from '../../lib/nodeGraphOps';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';
import { usePointerDrag, type DragHit } from '../../lib/usePointerDrag';

type Props = {
  prompt?: string;
  input: Tree;
  graph: NodeGraphConfig;
  mode: NodeGraphMode;
  /** Pick mode only: override the registry-generated candidate options. */
  treeOptions?: TreeOption[];
  hint?: string;
  onCorrect: () => void;
};

/** Apply a pin modifier (or no-op if null). */
function applyPinMod(tree: Tree, mod: PinModifier): Tree {
  if (!mod) return tree;
  if (mod === 'flatten') return NODES.flatten(tree);
  return NODES.graft(tree);
}

/* GH-style pin-modifier glyphs. Real Grasshopper draws a down-arrow on a
   flattened pin and an up-arrow on a grafted one (see the component panel
   in GH: Flatten = ↓, Graft = ↑). We render the same arrows as small SVGs
   so they sit inside the op pill cleanly. */
const FLATTEN_GLYPH = (
  <svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor"
       strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 2 L7 11" />
    <path d="M3.5 7.5 L7 11 L10.5 7.5" />
  </svg>
);
const GRAFT_GLYPH = (
  <svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor"
       strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 12 L7 3" />
    <path d="M3.5 6.5 L7 3 L10.5 6.5" />
  </svg>
);

/** Apply graph: inputMod → op → outputMod, dispatching the op via the registry. */
function computeOutput(input: Tree, graph: NodeGraphConfig): Tree {
  const preInput = applyPinMod(input, graph.inputMod ?? null);
  const opOut = NODE_GRAPH_OPS[graph.op].transform(preInput);
  return applyPinMod(opOut, graph.outputMod ?? null);
}

/**
 * Renders a tiny Grasshopper-style canvas: a Source node containing the input
 * outline, wired to an operator node (e.g. List Length), wired to a Panel that
 * reveals the resulting tree once solved. Wires are hand-drawn SVG paths whose
 * control points are nudged a few pixels each render so the stroke reads
 * pencil-on-paper rather than vector-perfect.
 *
 * Flatten/Graft are not separate nodes — when the graph config sets
 * `inputMod` or `outputMod`, a small modifier glyph is rendered at the
 * relevant pin to match real Grasshopper's pin-level toggles.
 */
export default function NodeGraph({
  prompt,
  input,
  graph,
  mode,
  treeOptions,
  hint,
  onCorrect,
}: Props) {
  // The "expected output" — what the panel should show once solved.
  const expected = useMemo(() => computeOutput(input, graph), [input, graph]);

  return (
    <>
      {prompt && <div className={ms.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      {mode === 'build' ? (
        <BuildVariant
          input={input}
          graph={graph}
          expected={expected}
          hint={hint}
          onCorrect={onCorrect}
        />
      ) : (
        <PickVariant
          input={input}
          graph={graph}
          expected={expected}
          options={treeOptions}
          hint={hint}
          onCorrect={onCorrect}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Shared canvas (Source → Op → Panel)                                 */
/* ------------------------------------------------------------------ */

type CanvasProps = {
  input: Tree;
  graph: NodeGraphConfig;
  /** What to render inside the panel body. */
  panel: React.ReactNode;
};

function Canvas({ input, graph, panel }: CanvasProps) {
  // Live wire endpoints, computed from the rendered DOM so the SVG paths
  // stay pinned to the actual pin dots no matter how the outline grows.
  const stageRef = useRef<HTMLDivElement>(null);
  const srcOutRef = useRef<HTMLSpanElement>(null);
  const opInRef = useRef<HTMLSpanElement>(null);
  const opOutRef = useRef<HTMLSpanElement>(null);
  const panelInRef = useRef<HTMLSpanElement>(null);
  const [geom, setGeom] = useState<{ w: number; h: number; wire1: string; wire2: string }>({
    w: 0,
    h: 0,
    wire1: '',
    wire2: '',
  });

  useLayoutEffect(() => {
    const measure = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const sb = stage.getBoundingClientRect();
      const pinCenter = (el: HTMLElement | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left - sb.left + r.width / 2, y: r.top - sb.top + r.height / 2 };
      };
      const a = pinCenter(srcOutRef.current);
      const b = pinCenter(opInRef.current);
      const c = pinCenter(opOutRef.current);
      const d = pinCenter(panelInRef.current);
      if (!a || !b || !c || !d) return;
      setGeom({
        w: sb.width,
        h: sb.height,
        wire1: handDrawnPath(a, b),
        wire2: handDrawnPath(c, d),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (stageRef.current) ro.observe(stageRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [input, graph, panel]);

  const label = NODE_GRAPH_OPS[graph.op].label;

  return (
    <div ref={stageRef} className={s.stage}>
      <svg
        className={s.wires}
        width={geom.w || 1}
        height={geom.h || 1}
        viewBox={`0 0 ${geom.w || 1} ${geom.h || 1}`}
        aria-hidden="true"
      >
        {geom.wire1 && <path d={geom.wire1} className={s.wire} fill="none" />}
        {geom.wire2 && <path d={geom.wire2} className={s.wire} fill="none" />}
      </svg>

      {/* Source node */}
      <div className={s.node + ' ' + s.nodeFrame}>
        <div className={s.nodeHeader}>
          <span className={s.nodeLabel}>Source</span>
          <span className={s.pin + ' ' + s.pinOut} ref={srcOutRef} aria-hidden="true" />
        </div>
        <div className={s.nodeBody}>
          <Outline tree={input} compact flush />
        </div>
      </div>

      {/* Operator node. The op pill carries the full name plus, when a
          pin modifier is set, a small Grasshopper-style icon inside the
          pill at the appropriate end (left side for inputMod, right for
          outputMod). The plain 1-letter abbreviation (the old "L" badge)
          is gone — it added noise without adding signal. */}
      <div className={s.opWrap}>
        <span className={s.pin + ' ' + s.pinIn} ref={opInRef} aria-hidden="true" />
        <div className={s.op}>
          {graph.inputMod && <PinModBadge mod={graph.inputMod} side="in" />}
          <span className={s.opLabel}>{label.full}</span>
          {graph.outputMod && <PinModBadge mod={graph.outputMod} side="out" />}
        </div>
        <span className={s.pin + ' ' + s.pinOut} ref={opOutRef} aria-hidden="true" />
      </div>

      {/* Panel node — shows '?' until solved, then the expected output */}
      <div className={s.node + ' ' + s.panelFrame}>
        <div className={s.nodeHeader}>
          <span className={s.pin + ' ' + s.pinIn} ref={panelInRef} aria-hidden="true" />
          <span className={s.nodeLabel}>Panel</span>
        </div>
        <div className={s.panelBody}>{panel}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pin-modifier badge                                                  */
/* ------------------------------------------------------------------ */

/**
 * Pin-modifier badge — a small Grasshopper-style icon glyph rendered
 * INSIDE the op pill, at the end matching the modified pin (left side
 * for inputMod, right side for outputMod). Mirrors real GH's component
 * panel icons: down-arrow for Flatten, up-arrow for Graft.
 *
 * The badge replaces the old plain-letter "abbr" slot (the "L" we used
 * to render); a node with no pin modifiers just shows its full name.
 */
function PinModBadge({ mod, side }: { mod: PinModifier; side: 'in' | 'out' }) {
  if (!mod) return null;
  const title =
    mod === 'flatten'
      ? `flatten on ${side === 'in' ? 'input' : 'output'} pin`
      : `graft on ${side === 'in' ? 'input' : 'output'} pin`;
  return (
    <span
      className={s.pinMod}
      aria-label={title}
      title={title}
    >
      {mod === 'flatten' ? FLATTEN_GLYPH : GRAFT_GLYPH}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Pick variant                                                         */
/* ------------------------------------------------------------------ */

type PickProps = {
  input: Tree;
  graph: NodeGraphConfig;
  expected: Tree;
  options?: TreeOption[];
  hint?: string;
  onCorrect: () => void;
};

function PickVariant({ input, graph, expected, options, hint, onCorrect }: PickProps) {
  const [fb, setFb] = useState<FeedbackState>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [locked, setLocked] = useState(false);

  // Distractors come from the per-op module (lib/nodeGraphOps/*). The lesson
  // can fully override by supplying `treeOptions` on its definition — useful
  // when a composition is the lesson's teaching point and the op's defaults
  // wouldn't capture it.
  const candidates = useMemo<TreeOption[]>(() => {
    if (options && options.length) return options;
    return buildPickOptions(input, graph, expected);
  }, [input, graph, expected, options]);

  const handle = (opt: TreeOption, i: number) => {
    if (locked || picked.has(i)) return;
    if (opt.ok) {
      setLocked(true);
      // Only record THIS pick — the previously-clicked-wrong options stay
      // red (their `picked` flag was set when they were chosen), but the
      // unselected wrong options stay neutral. Painting every wrong button
      // red at success makes the correct pick read as ambiguous.
      setPicked((p) => new Set(p).add(i));
      setFb({ kind: 'ok', text: opt.fb });
      onCorrect();
    } else {
      setPicked((p) => new Set(p).add(i));
      setFb({ kind: 'bad', text: opt.fb });
    }
  };

  const panelBody = locked ? (
    <div className={s.panelReveal} key="reveal">
      <Outline tree={expected} compact flush />
    </div>
  ) : (
    <span className={s.panelUnknown}>?</span>
  );

  return (
    <>
      <Canvas input={input} graph={graph} panel={panelBody} />
      <div className={s.sectionLabel}>Pick the output tree</div>
      <div className={s.optionGrid}>
        {candidates.map((opt, i) => {
          const ok = locked && opt.ok;
          const wrong = picked.has(i) && !opt.ok;
          return (
            <button
              key={i}
              type="button"
              className={
                ms.outlineChoice +
                (ok ? ' ' + ms.correct : '') +
                (wrong ? ' ' + ms.wrong : '')
              }
              disabled={locked || picked.has(i)}
              onClick={() => handle(opt, i)}
            >
              <Outline tree={opt.tree} compact flush />
            </button>
          );
        })}
      </div>
      {hint && <div className={ms.hint}>Hint — {hint}</div>}
      <Feedback value={fb} />
    </>
  );
}

/**
 * Build candidate trees for pick mode by dispatching distractor generation to
 * the per-op module. The mechanic handles the cross-op concerns (de-dup, cap,
 * correct-option prefix, shuffle) so each op's library only has to think
 * about pedagogically interesting wrong answers.
 */
function buildPickOptions(input: Tree, graph: NodeGraphConfig, expected: Tree): TreeOption[] {
  const correct: TreeOption = { tree: expected, ok: true, fb: correctFb(graph) };
  const raw = NODE_GRAPH_OPS[graph.op].genDistractors(input, graph, expected);
  // De-dup distractors against the correct answer AND against each other.
  const seen: Tree[] = [expected];
  const trimmed: TreeOption[] = [];
  for (const opt of raw) {
    if (seen.some((s) => treeEqual(s, opt.tree))) continue;
    seen.push(opt.tree);
    trimmed.push(opt);
    if (trimmed.length >= 3) break; // cap at 3 distractors → 4 total buttons
  }
  // Final shuffle so the correct answer isn't always in the same slot.
  const out = [correct, ...trimmed];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Build variant                                                        */
/* ------------------------------------------------------------------ */

type BuildProps = {
  input: Tree;
  graph: NodeGraphConfig;
  expected: Tree;
  hint?: string;
  onCorrect: () => void;
};

/**
 * Build mode — the user constructs the output tree from scratch using the
 * SAME canonical Outline the rest of the app renders.
 *
 * Three gestures shape the tree:
 *   - drag the path label vertically → swap that subtree with the row
 *     under the cursor; drag horizontally → demote (right) or promote
 *     (left) one level of nesting; drag far-left → delete.
 *   - swipe-left on the row body → reveal a red Delete action; tap to
 *     remove the row (and any descendants).
 *   - tap the `+` footer → append an empty root branch.
 *
 * The number tray below is a small palette of pills. Pills DO NOT deplete
 * on drop — each number can appear in multiple branches, and a branch
 * can accept multiple items. Pills already living in the tree are
 * themselves draggable: drop one onto another branch to move it; drop it
 * back onto the tray to remove it from the tree.
 *
 * Validation: every state change runs `treeEqual` against the expected
 * output. On match the panel locks and `onCorrect` fires.
 */
function BuildVariant({ input, graph, expected, hint, onCorrect }: BuildProps) {
  // Tray contents: depends on the op's domain.
  //  - List Length emits numeric counts → show a number palette {0..N}.
  //  - Reverse / Flatten / Trim / Cull etc. emit the SAME items the input
  //    held → show those items (the union of every item across the input
  //    branches, in input order, de-duplicated).
  // We detect "numeric op" by inspecting whether every item in the expected
  // tree parses as a number. The palette is then rendered from the union
  // of input items (or 0..N for the numeric case).
  const isNumericOp = useMemo(() => {
    for (const items of Object.values(expected)) {
      for (const it of items) {
        if (Number.isNaN(Number(it))) return false;
      }
    }
    return true;
  }, [expected]);
  const expectedMaxCount = useMemo(() => {
    let m = 0;
    if (!isNumericOp) return m;
    for (const items of Object.values(expected)) {
      for (const it of items) {
        const n = Number(it);
        if (!Number.isNaN(n) && n > m) m = n;
      }
    }
    return m;
  }, [expected, isNumericOp]);
  const tray = useMemo<string[]>(() => {
    if (isNumericOp) {
      const top = Math.max(3, expectedMaxCount + 1);
      const nums: string[] = [];
      for (let i = 0; i <= top; i++) nums.push(String(i));
      return nums;
    }
    // Item-domain tray: every item from the input, in input order, de-duped.
    const seen = new Set<string>();
    const out: string[] = [];
    for (const items of Object.values(input)) {
      for (const it of items) {
        if (!seen.has(it)) {
          seen.add(it);
          out.push(it);
        }
      }
    }
    return out;
  }, [isNumericOp, expectedMaxCount, input]);

  // The user's evolving tree. Starts empty.
  const [built, setBuilt] = useState<Tree>({});
  const [fb, setFb] = useState<FeedbackState>(null);
  const [locked, setLocked] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverClass, setHoverClass] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Each branch is its own drop target — drops APPEND items to that branch.
  // We also surface a `data-drop-id` on each existing pill so the drag
  // hit-test resolves to the containing branch when a pill is hovered.
  const dropTargets = useMemo<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    for (const p of Object.keys(built)) {
      m[p] = 'ng-slot-' + p.replace(/[^\w]/g, '_');
    }
    return m;
  }, [built]);
  const idToPath = useMemo(() => {
    const m: Record<string, string> = {};
    for (const [p, id] of Object.entries(dropTargets)) m[id] = p;
    return m;
  }, [dropTargets]);

  const checkComplete = useCallback(
    (next: Tree) => {
      // Normalize against synthetic ancestor rows: the gesture editor can't
      // always avoid leaving an empty `{0}` parent above demoted `{0;n}`
      // siblings, so we strip those before structural equality (mirroring
      // PlaceBuild's fix in commit 29b6e85).
      const normalized = stripSyntheticAncestors(next);
      if (treeEqual(normalized, expected)) {
        setLocked(true);
        setFb({ kind: 'ok', text: correctFb(graph) });
        onCorrect();
      }
    },
    [expected, graph, onCorrect],
  );

  // Drag source provenance: if `srcPath` is set, the dragged pill came from
  // an existing branch (and an index inside it). When the drop resolves we
  // first remove it from that branch, then append at the target. The drag
  // hook only passes the `item` string; we stash the source via a ref keyed
  // off pointerdown.
  const dragSrcRef = useRef<{ path: string; index: number } | null>(null);

  const handleDrop = useCallback(
    (hit: DragHit, item: string) => {
      setHoverId(null);
      setHoverClass(null);
      const src = dragSrcRef.current;
      dragSrcRef.current = null;

      // Dropped onto a branch: append the item there. If the pill came
      // from another branch, remove it from its source first (and from
      // the same branch only if a different index).
      if (hit.dropId) {
        const path = idToPath[hit.dropId];
        if (!path) return;
        setBuilt((prev) => {
          const next: Tree = {};
          for (const [p, items] of Object.entries(prev)) next[p] = [...items];
          if (src && next[src.path]) {
            next[src.path] = next[src.path].filter((_, i) => i !== src.index);
          }
          next[path] = [...(next[path] || []), item];
          queueMicrotask(() => checkComplete(next));
          setFb(null);
          return next;
        });
        return;
      }

      // Dropped onto the tray: remove the in-tree pill (palette is the
      // "graveyard" for unwanted items, matching how iOS lists return
      // dragged objects to a source list). Anywhere ELSE off-target is a
      // no-op — the pill stays where it was. Tray pills (no src) are
      // unaffected by any off-target drop, matching the infinite-palette
      // semantic.
      if (src && hit.hitClass === s.numTray) {
        setBuilt((prev) => {
          const next: Tree = {};
          for (const [p, items] of Object.entries(prev)) next[p] = [...items];
          if (next[src.path]) {
            next[src.path] = next[src.path].filter((_, i) => i !== src.index);
          }
          queueMicrotask(() => checkComplete(next));
          setFb(null);
          return next;
        });
      }
    },
    [idToPath, checkComplete],
  );

  const drag = usePointerDrag({
    zoneClasses: [s.numTray],
    onHover: (hit) => {
      setHoverId(hit.dropId || null);
      setHoverClass(hit.hitClass || null);
    },
    onDrop: handleDrop,
  });

  useEffect(() => {
    if (!cardRef.current) return;
    const all = cardRef.current.querySelectorAll<HTMLElement>('[data-drop-id]');
    all.forEach((el) => {
      el.classList.toggle('over', el.getAttribute('data-drop-id') === hoverId);
    });
    // Tray highlight when an in-tree pill is dragged back over the palette.
    const trayEl = cardRef.current.querySelector<HTMLElement>('.' + s.numTray);
    if (trayEl) {
      trayEl.classList.toggle(
        s.numTrayOver,
        hoverClass === s.numTray && !!dragSrcRef.current,
      );
    }
  }, [hoverId, hoverClass]);

  const onTreeChange = useCallback((next: Tree) => {
    setBuilt(next);
    setFb(null);
    // Path-label edits (reorder/indent/delete) can also yield the
    // expected tree; revalidate so success fires in those cases too.
    queueMicrotask(() => {
      const normalized = stripSyntheticAncestors(next);
      if (treeEqual(normalized, expected)) {
        setLocked(true);
        setFb({ kind: 'ok', text: correctFb(graph) });
        onCorrect();
      }
    });
  }, [expected, graph, onCorrect]);

  // Tray pill: source = tray (no src ref set on pointerdown).
  const onTrayPointerDown = (e: React.PointerEvent<HTMLElement>, item: string) => {
    if (locked) return;
    dragSrcRef.current = null;
    drag.onPointerDown(e, item);
  };

  // In-tree pill: source = its branch + index (so the drop handler can
  // remove it from there before appending at the target).
  const onTreePillPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    item: string,
    path: string,
    index: number,
  ) => {
    if (locked) return;
    dragSrcRef.current = { path, index };
    drag.onPointerDown(e, item);
  };

  const panelBody = locked ? (
    <div className={s.panelReveal} key="reveal">
      <Outline tree={expected} compact flush />
    </div>
  ) : (
    <Outline
      tree={built}
      compact
      flush
      pillClass={s.numPill + ' ' + s.slotFilled + ' drag'}
      pillProps={(path, item, index) => ({
        'data-drop-id': dropTargets[path],
        'data-drop-path': path,
        'data-no-swipe': true,
        onPointerDown: (e: React.PointerEvent<HTMLElement>) =>
          onTreePillPointerDown(e, item, path, index),
        onPointerMove: drag.onPointerMove,
        onPointerUp: drag.onPointerUp,
        onPointerCancel: drag.onPointerCancel,
      })}
      dropTargets={dropTargets}
      interactive={{
        onTreeChange,
        allowAddBranch: true,
        allowDelete: true,
        allowReorder: true,
      }}
    />
  );

  return (
    <div ref={cardRef}>
      <Canvas input={input} graph={graph} panel={panelBody} />
      <div className={s.sectionLabel}>
        {isNumericOp
          ? 'Shape the tree, then drop counts into each branch'
          : 'Shape the tree, then drop items into each branch'}
      </div>
      <div className={s.numTray + ' gh-tray'}>
        {tray.map((it) => (
          <span
            key={it}
            className={'gh-pill drag ' + s.numPill}
            onPointerDown={(e: React.PointerEvent<HTMLElement>) => onTrayPointerDown(e, it)}
            onPointerMove={drag.onPointerMove}
            onPointerUp={drag.onPointerUp}
            onPointerCancel={drag.onPointerCancel}
          >
            {it}
          </span>
        ))}
      </div>
      {hint && <div className={ms.hint}>Hint — {hint}</div>}
      <Feedback value={fb} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Wire geometry                                                        */
/* ------------------------------------------------------------------ */

/**
 * Build a cubic Bezier whose control points are pulled toward the dominant
 * axis between the two pin centres, then nudged a few pixels off the perfect
 * curve. The jitter is seeded from the endpoint coordinates so the wobble is
 * stable between renders for the same layout.
 */
function handDrawnPath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const stretch = vertical ? Math.max(20, Math.abs(dy) * 0.55) : Math.max(20, Math.abs(dx) * 0.55);
  const c1 = vertical
    ? { x: a.x + jitter(a.x + b.y, 4), y: a.y + stretch }
    : { x: a.x + stretch, y: a.y + jitter(a.x + b.y, 4) };
  const c2 = vertical
    ? { x: b.x + jitter(b.x + a.y, 4), y: b.y - stretch }
    : { x: b.x - stretch, y: b.y + jitter(b.x + a.y, 4) };
  return `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`;
}

function jitter(seed: number, amplitude: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  const f = x - Math.floor(x);
  return (f - 0.5) * 2 * amplitude;
}
