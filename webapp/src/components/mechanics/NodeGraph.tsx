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
import { treeEqual } from '../../lib/tree';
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

      {/* Operator node — input pin (optionally modified), label, output pin */}
      <div className={s.opWrap}>
        <span className={s.pin + ' ' + s.pinIn} ref={opInRef} aria-hidden="true" />
        {graph.inputMod && <PinModBadge mod={graph.inputMod} side="in" />}
        <div className={s.op}>
          <span className={s.opLabel}>{label.full}</span>
          <span className={s.opSub}>{label.abbr}</span>
        </div>
        {graph.outputMod && <PinModBadge mod={graph.outputMod} side="out" />}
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
 * Small flag rendered just outside the op node, next to the pin it modifies.
 * Real Grasshopper uses a tiny coloured triangle drawn on the pin itself;
 * we render a one-letter pill ("F" flatten, "G" graft) tinted with the
 * warning colour so it reads "this pin transforms the data".
 *
 * Critically: the badge is layout-positioned outside the op pill, NOT on
 * top of the pin dot, so the wire still terminates at the geometric pin
 * centre. Removing the badge wouldn't shift the pin location.
 */
function PinModBadge({ mod, side }: { mod: PinModifier; side: 'in' | 'out' }) {
  if (!mod) return null;
  const letter = mod === 'flatten' ? 'F' : 'G';
  const title = mod === 'flatten' ? 'flatten on input' : 'graft on input';
  return (
    <span
      className={s.pinMod + ' ' + (side === 'in' ? s.pinModIn : s.pinModOut)}
      aria-label={title}
      title={title}
    >
      {letter}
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
      setPicked(new Set(candidates.map((_, idx) => idx)));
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
 * SAME canonical Outline the rest of the app renders. Subtle "+ branch",
 * delete and drag-handle controls live on the Outline itself; the number
 * tray below provides the pills that fill each branch's count.
 *
 * Validation: when the user's constructed tree structurally equals the
 * expected output, success fires.
 */
function BuildVariant({ input, graph, expected, hint, onCorrect }: BuildProps) {
  const expectedMaxCount = useMemo(() => {
    let m = 0;
    for (const items of Object.values(expected)) {
      const n = Number(items[0]);
      if (!Number.isNaN(n) && n > m) m = n;
    }
    return m;
  }, [expected]);
  const tray = useMemo(() => {
    const top = Math.max(3, expectedMaxCount + 2);
    const nums: number[] = [];
    for (let i = 0; i <= top; i++) nums.push(i);
    return nums;
  }, [expectedMaxCount]);

  // The user's evolving tree. Starts empty — no branches at all. Each branch
  // holds either zero items (rendered as a dashed drop slot) or exactly one
  // number pill once a count has been assigned.
  const [built, setBuilt] = useState<Tree>({});
  const [fb, setFb] = useState<FeedbackState>(null);
  const [locked, setLocked] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [wrongPath, setWrongPath] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Path -> stable drop id, used both for the dashed slot on an empty
  // branch AND as the data-drop-id on the filled pill so the drag hook's
  // hit-test resolves to the same path either way. The slot affordance
  // only renders for empty branches (see `slotTargets` below); a filled
  // branch's pill IS the drop target, and dropping replaces its count.
  const dropTargets = useMemo<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    for (const p of Object.keys(built)) {
      m[p] = 'ng-slot-' + p.replace(/[^\w]/g, '_');
    }
    return m;
  }, [built]);
  const slotTargets = useMemo<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    for (const [p, items] of Object.entries(built)) {
      if (items.length === 0) m[p] = dropTargets[p];
    }
    return m;
  }, [built, dropTargets]);
  const idToPath = useMemo(() => {
    const m: Record<string, string> = {};
    for (const [p, id] of Object.entries(dropTargets)) m[id] = p;
    return m;
  }, [dropTargets]);

  const checkComplete = useCallback(
    (next: Tree) => {
      if (treeEqual(next, expected)) {
        setLocked(true);
        setFb({ kind: 'ok', text: "Correct — List Length emits each branch's count, in place." });
        onCorrect();
      }
    },
    [expected, onCorrect],
  );

  const handleDrop = useCallback(
    (hit: DragHit, item: string) => {
      setHoverId(null);
      if (!hit.dropId) return;
      const path = idToPath[hit.dropId];
      if (!path) return;
      setBuilt((prev) => {
        const next: Tree = { ...prev, [path]: [item] };
        queueMicrotask(() => checkComplete(next));
        // Clear lingering bad feedback once the user does something.
        setFb(null);
        return next;
      });
      // If they fill a branch with a number that's globally not in the
      // expected tree, give a gentle nudge — but don't lock anything; the
      // user is still building and may reorder/re-drop.
      const expectedNums = new Set(Object.values(expected).map((it) => it[0]));
      if (!expectedNums.has(item)) {
        setWrongPath(path);
        window.setTimeout(() => setWrongPath(null), 360);
      }
    },
    [idToPath, checkComplete, expected],
  );

  const drag = usePointerDrag({
    onHover: (hit) => setHoverId(hit.dropId || null),
    onDrop: handleDrop,
  });

  useEffect(() => {
    if (!cardRef.current) return;
    const all = cardRef.current.querySelectorAll<HTMLElement>('[data-drop-id]');
    all.forEach((el) => {
      el.classList.toggle('over', el.getAttribute('data-drop-id') === hoverId);
    });
  }, [hoverId]);

  // Visual flash for the most recent rejected drop.
  useEffect(() => {
    if (!cardRef.current) return;
    const all = cardRef.current.querySelectorAll<HTMLElement>('[data-drop-path]');
    all.forEach((el) => {
      el.classList.toggle(
        s.dropWrong,
        wrongPath !== null && el.getAttribute('data-drop-path') === wrongPath,
      );
    });
  }, [wrongPath]);

  const onTreeChange = useCallback((next: Tree) => {
    setBuilt(next);
    setFb(null);
  }, []);

  const panelBody = locked ? (
    <div className={s.panelReveal} key="reveal">
      <Outline tree={expected} compact flush />
    </div>
  ) : (
    <Outline
      tree={built}
      compact
      flush
      style="inline"
      pillClass={s.numPill + ' ' + s.slotFilled}
      pillProps={(path) => ({
        'data-drop-id': dropTargets[path],
        'data-drop-path': path,
      })}
      dropTargets={slotTargets}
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
        Shape the tree, then drop a count into each branch
      </div>
      <div className={s.numTray}>
        {tray.map((n) => (
          <span
            key={n}
            className={'gh-pill drag ' + s.numPill}
            onPointerDown={(e: React.PointerEvent<HTMLElement>) =>
              !locked && drag.onPointerDown(e, String(n))
            }
            onPointerMove={drag.onPointerMove}
            onPointerUp={drag.onPointerUp}
            onPointerCancel={drag.onPointerCancel}
          >
            {n}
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
