import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import s from './NodeGraph.module.css';
import ms from './Mechanics.module.css';
import type {
  NodeGraphConfig,
  NodeGraphMode,
  NodeGraphOp,
  PinModifier,
  Tree,
  TreeOption,
} from '../../types';
import { NODES } from '../../lib/nodes';
import { treeEqual } from '../../lib/tree';
import { shuffle } from '../../lib/inputGens';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';
import { usePointerDrag, type DragHit } from '../../lib/usePointerDrag';

type Props = {
  prompt?: string;
  input: Tree;
  graph: NodeGraphConfig;
  mode: NodeGraphMode;
  /** Pick mode only: override the generated candidate options. */
  treeOptions?: TreeOption[];
  hint?: string;
  onCorrect: () => void;
};

/** Human-readable op labels for the canvas. */
const OP_LABEL: Record<NodeGraphOp, { full: string; abbr: string }> = {
  'list-length': { full: 'List Length', abbr: 'L' },
  flatten: { full: 'Flatten', abbr: 'F' },
  graft: { full: 'Graft', abbr: 'G' },
  simplify: { full: 'Simplify', abbr: 'S' },
  reverse: { full: 'Reverse', abbr: 'R' },
  sort: { full: 'Sort', abbr: '↕' },
};

/** Apply a pin modifier (or no-op if null). */
function applyPinMod(tree: Tree, mod: PinModifier): Tree {
  if (!mod) return tree;
  if (mod === 'flatten') return NODES.flatten(tree);
  return NODES.graft(tree);
}

/** Resolve an op key into the actual tree → tree fn. */
function opFn(op: NodeGraphOp): (t: Tree) => Tree {
  switch (op) {
    case 'list-length':
      return NODES.listLength;
    case 'flatten':
      return NODES.flatten;
    case 'graft':
      return NODES.graft;
    case 'simplify':
      return NODES.simplify;
    case 'reverse':
      return NODES.reverse;
    case 'sort':
      return NODES.sort;
  }
}

/** Apply graph: inputMod → op → outputMod. */
function computeOutput(input: Tree, graph: NodeGraphConfig): Tree {
  const preInput = applyPinMod(input, graph.inputMod ?? null);
  const opOut = opFn(graph.op)(preInput);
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

  const label = OP_LABEL[graph.op];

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

  // Generate distractor trees. The naive-but-wrong total-count tree is always
  // included so the per-branch rule is reinforced; other distractors are mild
  // off-by-one variants and the unchanged input.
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
 * Build a set of 4 candidate trees for the pick mode. Always includes:
 *  - the correct expected output
 *  - the "single total" tree ({0}: [N]) — the most common wrong intuition,
 *    teaches that List Length acts per-branch not on the whole tree
 *  - the input unchanged
 *  - an off-by-one variant per branch
 * Duplicates and trees structurally equal to `expected` are filtered out.
 */
function buildPickOptions(input: Tree, graph: NodeGraphConfig, expected: Tree): TreeOption[] {
  const correct: TreeOption = {
    tree: expected,
    ok: true,
    fb: 'Right. List Length runs once per branch, emitting a single-item branch with that branch\'s count.',
  };
  const distractors: TreeOption[] = [];
  const seen: Tree[] = [expected];
  const pushIfNew = (t: Tree, fb: string) => {
    if (seen.some((s) => treeEqual(s, t))) return;
    seen.push(t);
    distractors.push({ tree: t, ok: false, fb });
  };

  // 1) Naive "single total" — what you'd get if you mentally flattened first.
  if (graph.op === 'list-length' && !graph.inputMod) {
    const total = Object.values(input).reduce((s, b) => s + b.length, 0);
    pushIfNew(
      { '{0}': [String(total)] },
      'That\'s the total across every branch — the answer you\'d get if you flattened the input first. List Length without a flatten counts each branch separately.',
    );
  } else if (graph.op === 'list-length' && graph.inputMod === 'flatten') {
    // For the flattened variant the per-branch tree is now the distractor
    // — it's what you'd get without the flatten on the input pin.
    const perBranch: Tree = {};
    for (const [p, items] of Object.entries(input)) perBranch[p] = [String(items.length)];
    pushIfNew(
      perBranch,
      'That\'s the per-branch count — what List Length would emit without the flatten on its input pin. The pin\'s F mark collapses the tree first.',
    );
  }

  // 2) Input unchanged.
  pushIfNew(
    input,
    'That\'s the input unchanged — the op didn\'t fire. The node has to transform something.',
  );

  // 3) Off-by-one per branch.
  if (graph.op === 'list-length') {
    const offBy: Tree = {};
    let any = false;
    if (graph.inputMod === 'flatten') {
      const total = Object.values(input).reduce((s, b) => s + b.length, 0);
      offBy['{0}'] = [String(Math.max(0, total - 1))];
      any = total > 0;
    } else {
      for (const [p, items] of Object.entries(input)) {
        const n = Math.max(0, items.length - 1);
        offBy[p] = [String(n)];
        if (items.length > 0) any = true;
      }
    }
    if (any) pushIfNew(offBy, 'Each count is one short — recount each branch.');
  }

  // 4) Filler: branch count packed into {0}, useful when the per-branch trees
  //    are too uniform. Only used if we still need a 4th distinct option.
  if (distractors.length < 3) {
    const bCount = Object.keys(input).length;
    pushIfNew(
      { '{0}': [String(bCount)] },
      'That\'s the branch count packed into a single-branch tree — List Length doesn\'t collapse the structure.',
    );
  }

  // Cap at 3 distractors so we have 4 buttons total.
  const trimmed = distractors.slice(0, 3);
  return shuffle([correct, ...trimmed]);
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
 * Drag-into-slots build mode. The panel renders the skeleton of the expected
 * output tree with one empty slot per branch (each branch holds a single
 * number for List Length). The tray under it has number pills 0..maxCount+2.
 * Drop a pill on the correct slot to lock it; wrong drops bounce back and
 * flash the slot red.
 */
function BuildVariant({ input, graph, expected, hint, onCorrect }: BuildProps) {
  // Expected count per branch path.
  const expectedCounts = useMemo<Record<string, number>>(() => {
    const m: Record<string, number> = {};
    for (const [p, items] of Object.entries(expected)) m[p] = Number(items[0]);
    return m;
  }, [expected]);

  const maxCount = useMemo(
    () => Object.values(expectedCounts).reduce((m, n) => Math.max(m, n), 0),
    [expectedCounts],
  );
  const tray = useMemo(() => {
    const top = Math.max(3, maxCount + 2);
    const nums: number[] = [];
    for (let i = 0; i <= top; i++) nums.push(i);
    return nums;
  }, [maxCount]);

  const [filled, setFilled] = useState<Record<string, number | null>>(() => {
    const init: Record<string, number | null> = {};
    for (const p of Object.keys(expectedCounts)) init[p] = null;
    return init;
  });
  const [fb, setFb] = useState<FeedbackState>(null);
  const [locked, setLocked] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [wrongFlash, setWrongFlash] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Map path -> stable drop id.
  const dropIds = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of Object.keys(expectedCounts)) {
      m[p] = 'ng-slot-' + p.replace(/[^\w]/g, '_');
    }
    return m;
  }, [expectedCounts]);
  const idToPath = useMemo(() => {
    const m: Record<string, string> = {};
    for (const [p, id] of Object.entries(dropIds)) m[id] = p;
    return m;
  }, [dropIds]);

  const checkComplete = useCallback(
    (next: Record<string, number | null>) => {
      const allCorrect = Object.entries(expectedCounts).every(([p, n]) => next[p] === n);
      if (allCorrect) {
        setLocked(true);
        setFb({ kind: 'ok', text: 'Correct — List Length emits each branch\'s count, in place.' });
        onCorrect();
      }
    },
    [expectedCounts, onCorrect],
  );

  const handleDrop = useCallback(
    (hit: DragHit, item: string) => {
      setHoverId(null);
      if (!hit.dropId) return;
      const path = idToPath[hit.dropId];
      if (!path) return;
      const n = Number(item);
      if (filled[path] != null) return; // slot already locked
      if (n !== expectedCounts[path]) {
        setFb({ kind: 'bad', text: 'Not that branch. Each slot wants the count of its own branch.' });
        setWrongFlash(path);
        window.setTimeout(() => setWrongFlash(null), 360);
        return;
      }
      setFilled((prev) => {
        const next = { ...prev, [path]: n };
        queueMicrotask(() => checkComplete(next));
        return next;
      });
      setFb(null);
    },
    [filled, expectedCounts, idToPath, checkComplete],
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

  const panelBody = locked ? (
    <div className={s.panelReveal} key="reveal">
      <Outline tree={expected} compact flush />
    </div>
  ) : (
    <SkeletonOutline
      expectedCounts={expectedCounts}
      filled={filled}
      dropIds={dropIds}
      wrongPath={wrongFlash}
    />
  );

  return (
    <div ref={cardRef}>
      <Canvas input={input} graph={graph} panel={panelBody} />
      <div className={s.sectionLabel}>Drag the right count into each branch</div>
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

/**
 * Mini-outline that renders the panel's branch skeleton: one row per
 * expected branch, with either the filled-in number or an empty drop slot.
 * Walks the path tree manually because each row has bespoke contents.
 */
function SkeletonOutline({
  expectedCounts,
  filled,
  dropIds,
  wrongPath,
}: {
  expectedCounts: Record<string, number>;
  filled: Record<string, number | null>;
  dropIds: Record<string, string>;
  wrongPath: string | null;
}) {
  const paths = Object.keys(expectedCounts);
  return (
    <div className={'gh-outline compact flush ' + s.skeleton}>
      {paths.map((p) => {
        const value = filled[p];
        const isWrong = wrongPath === p;
        return (
          <div key={p} className="gh-row gh-row-items" style={{ paddingLeft: 0 }}>
            <span className="gh-path">
              <span>{p}</span>
            </span>
            <span className="gh-pills">
              {value == null ? (
                <span
                  className={s.slot + (isWrong ? ' ' + s.slotWrong : '')}
                  data-drop-id={dropIds[p]}
                >
                  ?
                </span>
              ) : (
                <span className={'gh-pill ' + s.numPill + ' ' + s.slotFilled}>{value}</span>
              )}
            </span>
          </div>
        );
      })}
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
