import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import s from './NodeGraph.module.css';
import ms from './Mechanics.module.css';
import type {
  NodeGraphConfig,
  NodeGraphInput,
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
  /** Single-input shape (legacy). For multi-input graphs supply `inputTrees`. */
  input?: Tree;
  /** Multi-input shape — one tree per declared input pin in graph.inputs order. */
  inputTrees?: Tree[];
  graph: NodeGraphConfig;
  mode: NodeGraphMode;
  /** Pick mode only: override the registry-generated candidate options. */
  treeOptions?: TreeOption[];
  onCorrect: () => void;
  onWrong?: () => void;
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

/**
 * Resolve graph + per-source input data into a uniform multi-input view.
 * Single-input configs collapse to a 1-element array with a synthetic
 * "input" pin definition so the render path can be generic.
 */
function resolveInputs(
  graph: NodeGraphConfig,
  input: Tree | undefined,
  inputTrees: Tree[] | undefined,
): { trees: Tree[]; pins: NodeGraphInput[] } {
  if (graph.inputs) {
    // Multi-input shape: trees come from inputTrees in declared order.
    // Pad short arrays with {} so a misconfigured lesson still renders.
    const trees = (inputTrees ?? []).slice();
    while (trees.length < graph.inputs.length) trees.push({});
    return { trees, pins: graph.inputs };
  }
  // Single-input shape: synthesize a single unlabelled pin carrying any
  // `inputMod` the legacy config supplied.
  const tree = input ?? {};
  return {
    trees: [tree],
    pins: [{ label: 'input', pinMod: graph.inputMod ?? null }],
  };
}

/** Apply graph: per-input pin mods → op (N inputs) → outputMod, via registry. */
function computeOutput(trees: Tree[], pins: NodeGraphInput[], graph: NodeGraphConfig): Tree {
  const preInputs = trees.map((t, i) => applyPinMod(t, pins[i]?.pinMod ?? null));
  const opOut = NODE_GRAPH_OPS[graph.op].transform(preInputs);
  return applyPinMod(opOut, graph.outputMod ?? null);
}

/**
 * Renders a tiny Grasshopper-style canvas: N Source nodes (stacked vertically
 * on the left) feeding an operator node (e.g. List Length, Circle, Move),
 * wired to a Panel that reveals the resulting tree once solved. Wires are
 * hand-drawn SVG paths whose control points are nudged a few pixels each
 * render so the stroke reads pencil-on-paper rather than vector-perfect.
 *
 * Flatten/Graft are not separate nodes — when the graph config sets a pin
 * modifier (`inputMod` / per-input `pinMod` / `outputMod`) a small modifier
 * glyph is rendered at the relevant pin to match real Grasshopper's pin-
 * level toggles.
 */
export default function NodeGraph({
  prompt,
  input,
  inputTrees,
  graph,
  mode,
  treeOptions,
  onCorrect,
  onWrong,
}: Props) {
  const { trees, pins } = useMemo(
    () => resolveInputs(graph, input, inputTrees),
    [graph, input, inputTrees],
  );
  // The "expected output" — what the panel should show once solved.
  const expected = useMemo(() => computeOutput(trees, pins, graph), [trees, pins, graph]);

  return (
    <>
      {prompt && <div className={ms.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}
      {mode === 'build' ? (
        <BuildVariant
          trees={trees}
          pins={pins}
          graph={graph}
          expected={expected}
          onCorrect={onCorrect}
          onWrong={onWrong}
        />
      ) : (
        <PickVariant
          trees={trees}
          pins={pins}
          graph={graph}
          expected={expected}
          options={treeOptions}
          onCorrect={onCorrect}
          onWrong={onWrong}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Shared canvas (Sources → Op → Panel)                                */
/* ------------------------------------------------------------------ */

type CanvasProps = {
  trees: Tree[];
  pins: NodeGraphInput[];
  graph: NodeGraphConfig;
  /** What to render inside the panel body. */
  panel: React.ReactNode;
  /** Build-mode branch deletion target, shown while a branch handle is dragged. */
  deleteZone?: { active: boolean; over: boolean };
};

function Canvas({ trees, pins, graph, panel, deleteZone }: CanvasProps) {
  // Live wire endpoints, computed from the rendered DOM so the SVG paths
  // stay pinned to the actual pin dots no matter how the outline grows.
  const stageRef = useRef<HTMLDivElement>(null);
  // Per-input refs: source-out pin + op-in pin, indexed by position.
  const srcOutRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const opInRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const opOutRef = useRef<HTMLSpanElement>(null);
  const panelInRef = useRef<HTMLSpanElement>(null);
  const [geom, setGeom] = useState<{ w: number; h: number; inputWires: string[]; outputWire: string }>({
    w: 0,
    h: 0,
    inputWires: [],
    outputWire: '',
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
      // Build one wire per input (source-out → op-in), in declared order.
      const inputWires: string[] = [];
      for (let i = 0; i < trees.length; i++) {
        const a = pinCenter(srcOutRefs.current[i]);
        const b = pinCenter(opInRefs.current[i]);
        if (a && b) inputWires.push(handDrawnPath(a, b));
      }
      const c = pinCenter(opOutRef.current);
      const d = pinCenter(panelInRef.current);
      const outputWire = c && d ? handDrawnPath(c, d) : '';
      setGeom({ w: sb.width, h: sb.height, inputWires, outputWire });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (stageRef.current) ro.observe(stageRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [trees, pins, graph, panel]);

  const label = NODE_GRAPH_OPS[graph.op].label;
  const isMulti = trees.length > 1;

  return (
    <div ref={stageRef} className={s.stage}>
      <svg
        className={s.wires}
        width={geom.w || 1}
        height={geom.h || 1}
        viewBox={`0 0 ${geom.w || 1} ${geom.h || 1}`}
        aria-hidden="true"
      >
        {geom.inputWires.map((d, i) => (
          <path key={'in-' + i} d={d} className={s.wire} fill="none" />
        ))}
        {geom.outputWire && <path d={geom.outputWire} className={s.wire} fill="none" />}
      </svg>

      {/* Source node(s) — single-input renders one frame with the legacy
          "Source" header; multi-input renders one frame per declared pin
          with the pin label as the header so the data flow is self-
          describing on the canvas. */}
      {trees.map((tree, i) => (
        <div key={'src-' + i} className={s.node + ' ' + s.nodeFrame}>
          <div className={s.nodeHeader}>
            <span className={s.nodeLabel}>{isMulti ? pins[i]?.label ?? 'input' : 'Source'}</span>
            <span
              className={s.pin + ' ' + s.pinOut}
              ref={(el) => { srcOutRefs.current[i] = el; }}
              aria-hidden="true"
            />
          </div>
          <div className={s.nodeBody}>
            <Outline tree={tree} compact flush />
          </div>
        </div>
      ))}

      {/* Operator node. The op pill carries the full name plus, when a
          pin modifier is set, a small Grasshopper-style icon inside the
          pill at the appropriate end (left side for input mods, right for
          outputMod). For multi-input ops we stack N input pin dots on
          the left edge of the pill, each one anchored to a different y
          via inline positioning so the wires fan in cleanly. */}
      <div className={s.opWrap}>
        {trees.map((_, i) => {
          // Distribute pins along the pill's vertical extent.
          const top = isMulti ? `${((i + 1) / (trees.length + 1)) * 100}%` : '50%';
          return (
            <span
              key={'opin-' + i}
              className={s.pin + ' ' + s.pinIn + (isMulti ? ' ' + s.pinInMulti : '')}
              style={isMulti ? { top } : undefined}
              ref={(el) => { opInRefs.current[i] = el; }}
              aria-hidden="true"
            />
          );
        })}
        <div className={s.op}>
          {/* Legacy single-input `inputMod` rendered inline like before. */}
          {!isMulti && graph.inputMod && <PinModBadge mod={graph.inputMod} side="in" />}
          <span className={s.opLabel}>{label.full}</span>
          {graph.outputMod && <PinModBadge mod={graph.outputMod} side="out" />}
          {/* Hand-drawn annotation pointing at the modifier badge with a
              "flatten" / "graft" label. Absolute-positioned above the
              pill, inside .op which is the pin badge's parent — so the
              annotation tracks the badge if the pill ever resizes. */}
          {!isMulti && graph.inputMod && (
            <PinModAnnotation mod={graph.inputMod} side="in" />
          )}
          {graph.outputMod && <PinModAnnotation mod={graph.outputMod} side="out" />}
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

      <div
        className={
          s.deleteZone +
          (deleteZone?.active ? ' ' + s.deleteZoneActive : '') +
          (deleteZone?.over ? ' ' + s.deleteZoneOver : '')
        }
        data-nodegraph-delete-zone="1"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 7h16" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
          <path d="M6 7l1 13h10l1-13" />
          <path d="M9 7V4h6v3" />
        </svg>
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

/**
 * Hand-drawn "flatten" / "graft" annotation pointing at the pin-modifier
 * badge. The badge glyph alone is easy to miss; the sketched word + arrow
 * gives a learner a louder cue without competing with the operator name.
 *
 * Layout strategy: word and arrow are SIBLINGS of the badge inside .op
 * (its position-relative box), each absolutely positioned with explicit
 * coordinates so the arrowhead lands exactly on the badge. We deliberately
 * don't use a flex/centred wrapper — that ties the arrow's landing point
 * to the word's text width, which is what caused earlier off-target hits
 * with "flatten" vs "graft" (different word widths shifted the arrow).
 *
 * Coordinate math (relative to .op's content-box left/right edges):
 *   - badge sits at .op-x = 12 (padding-left) + 11 (half badge) = 23
 *     from the appropriate edge.
 *   - SVG is 44px wide, 28px tall, arrowhead anchored at SVG-y=22.
 *     Input variant has arrowhead at SVG-x=30 (curve goes left → right,
 *     so the word sits at the LEFT outside of the pill); positioning the
 *     SVG at left:-7 puts arrowhead at .op-x = -7 + 30 = 23. ✓
 *     Output variant mirrors: arrowhead at SVG-x=14, positioned at
 *     right:-7 puts arrowhead at .op-right - (-7 + 44 - 14) = .op-right
 *     - 23 = the output badge centre. ✓
 *
 * pointer-events: none so it never intercepts clicks.
 */
function PinModAnnotation({ mod, side }: { mod: PinModifier; side: 'in' | 'out' }) {
  if (!mod) return null;
  const word = mod === 'flatten' ? 'flatten' : 'graft';
  const wordCls =
    s.modWord + ' ' + (side === 'in' ? s.modWordIn : s.modWordOut);
  const arrowCls =
    s.modArrow + ' ' + (side === 'in' ? s.modArrowIn : s.modArrowOut);
  return (
    <>
      <span className={wordCls} aria-hidden="true">
        {word}
      </span>
      <svg
        className={arrowCls}
        viewBox="0 0 44 28"
        width="44"
        height="28"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {/* Two curves and an arrowhead, aligned to the curve's tangent at
            the tip rather than always opening straight up — so the arrow
            reads as a natural continuation of the curve.
            Input side: curve heads down-right; arrowhead opens upper-left.
            Output side: curve heads down-left; arrowhead opens upper-right. */}
        {side === 'in' ? (
          <>
            <path d="M 8 2 C 14 4, 22 8, 30 22" />
            <path d="M 30 17 L 30 22 L 26 19" />
          </>
        ) : (
          <>
            <path d="M 36 2 C 30 4, 22 8, 14 22" />
            <path d="M 14 17 L 14 22 L 18 19" />
          </>
        )}
      </svg>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Pick variant                                                         */
/* ------------------------------------------------------------------ */

type PickProps = {
  trees: Tree[];
  pins: NodeGraphInput[];
  graph: NodeGraphConfig;
  expected: Tree;
  options?: TreeOption[];
  onCorrect: () => void;
  onWrong?: () => void;
};

function PickVariant({ trees, pins, graph, expected, options, onCorrect, onWrong }: PickProps) {
  const [fb, setFb] = useState<FeedbackState>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [locked, setLocked] = useState(false);

  // Distractors come from the per-op module (lib/nodeGraphOps/*). The lesson
  // can fully override by supplying `treeOptions` on its definition — useful
  // when a composition is the lesson's teaching point and the op's defaults
  // wouldn't capture it.
  const candidates = useMemo<TreeOption[]>(() => {
    if (options && options.length) return options;
    return buildPickOptions(trees, graph, expected);
  }, [trees, graph, expected, options]);

  const handle = (opt: TreeOption, i: number) => {
    if (locked || picked.has(i)) return;
    // SEMANTIC check, not opt.ok flag — guards against the case where a
    // distractor tree coincidentally matches `expected` and slipped past
    // dedup (the matching ops in particular can synthesise distractor
    // trees with the same structure as the correct output when inputAOnly
    // == perBranchCount for a single-branch input). The flag was set at
    // option-construction time; this check uses the live expected output.
    const isCorrect = opt.ok && treeEqual(opt.tree, expected);
    if (isCorrect) {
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
      onWrong?.();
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
      <Canvas trees={trees} pins={pins} graph={graph} panel={panelBody} />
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
function buildPickOptions(trees: Tree[], graph: NodeGraphConfig, expected: Tree): TreeOption[] {
  const correct: TreeOption = { tree: expected, ok: true, fb: correctFb(graph) };
  const raw = NODE_GRAPH_OPS[graph.op].genDistractors(trees, graph, expected);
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
  trees: Tree[];
  pins: NodeGraphInput[];
  graph: NodeGraphConfig;
  expected: Tree;
  onCorrect: () => void;
  /** Fired once per FAILED Check-button press so the difficulty system
   *  records this card as a wrong attempt. */
  onWrong?: () => void;
};

const NG_REVEAL_AFTER_WRONG = 3;

/**
 * Build mode — the user constructs the output tree from scratch using the
 * SAME canonical Outline the rest of the app renders.
 *
 * Three gestures shape the tree:
 *   - drag the path label vertically → swap that subtree with the row
 *     under the cursor; drag horizontally → demote (right) or promote
 *     (left) one level of nesting; drag to the canvas trash target → delete.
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
 *
 * Build mode is only authored for single-input ops today; multi-input
 * lessons all use pick mode. The build UI consumes `trees[0]` for tray
 * derivation, which matches the legacy single-input path.
 */
function BuildVariant({ trees, pins, graph, expected, onCorrect, onWrong }: BuildProps) {
  const input = trees[0] ?? {};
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
  const [wrongChecks, setWrongChecks] = useState(0);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverClass, setHoverClass] = useState<string | null>(null);
  const [deleteZone, setDeleteZone] = useState({ active: false, over: false });
  const updateDeleteZone = useCallback((next: { active: boolean; over: boolean }) => {
    setDeleteZone((prev) =>
      prev.active === next.active && prev.over === next.over ? prev : next,
    );
  }, []);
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

  // True when the user has placed at least one pill anywhere — guards
  // the Check button against "check empty tree" presses.
  const hasAnyPill = useMemo(
    () => Object.values(built).some((items) => items.length > 0),
    [built],
  );

  const onCheck = useCallback(() => {
    if (locked) return;
    const normalized = stripSyntheticAncestors(built);
    if (treeEqual(normalized, expected)) {
      setLocked(true);
      setFb({ kind: 'ok', text: correctFb(graph) });
      onCorrect();
      return;
    }
    const next = wrongChecks + 1;
    setWrongChecks(next);
    onWrong?.();
    if (next >= NG_REVEAL_AFTER_WRONG) {
      // Reveal: replace user's work with the expected tree, lock the
      // card. firstTry is already false from the prior onWrong calls.
      setBuilt(expected);
      setLocked(true);
      setFb({
        kind: 'bad',
        text: "Out of tries — here's the correct output.",
      });
      onCorrect();
    } else {
      const tries = NG_REVEAL_AFTER_WRONG - next;
      setFb({
        kind: 'bad',
        text: `Not quite — keep adjusting. (${tries} ${tries === 1 ? 'try' : 'tries'} left)`,
      });
    }
  }, [built, expected, graph, locked, onCorrect, onWrong, wrongChecks]);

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
        deleteZoneSelector: '[data-nodegraph-delete-zone="1"]',
        onDeleteZoneDrag: updateDeleteZone,
      }}
    />
  );

  return (
    <div ref={cardRef}>
      <Canvas trees={trees} pins={pins} graph={graph} panel={panelBody} deleteZone={deleteZone} />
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
      {!locked && (
        <button
          type="button"
          className={ms.checkBtn}
          onClick={onCheck}
          disabled={!hasAnyPill}
        >
          Check answer
        </button>
      )}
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
