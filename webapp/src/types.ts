// A "tree" is just an ordered object: { '{0;0}': ['a','b'], '{0;1}': ['c'] }.
// Paths are Grasshopper notation: {a;b;c}. Leaves are arrays of strings.
export type Tree = Record<string, string[]>;

export type Mechanic =
  | 'multiple-choice'
  | 'recognise-shape'
  | 'recognise-paths'
  | 'predict-output'
  | 'choose-node'
  | 'place-items'
  | 'place-build'
  | 'tap-items'
  | 'node-graph';

export type NodeOpName =
  | 'graft'
  | 'flatten'
  | 'simplify'
  | 'trim'
  | 'reverse'
  | 'sort'
  | 'shift'
  | 'cullEven'
  | 'flipMatrix'
  | 'listLength';

/**
 * node-graph mechanic identifiers for the operator node. These map to keys
 * in NODES (lib/nodes.ts). Using a string-kebab-case form in lesson configs
 * keeps the data shape JSON-friendly; the mechanic component resolves them
 * via a small lookup table.
 */
export type NodeGraphOp =
  | 'list-length'
  | 'flatten'
  | 'graft'
  | 'simplify'
  | 'reverse'
  | 'sort'
  | 'trim'
  | 'cullEven'
  | 'circle'
  | 'move';

export type NodeGraphMode = 'pick' | 'build';

/**
 * Pin-level modifiers, matching the way real Grasshopper exposes Flatten /
 * Graft: not as separate nodes wired in series but as toggles you set on a
 * specific input or output pin of an existing node. The modifier transforms
 * the data as it crosses that pin.
 */
export type PinModifier = 'flatten' | 'graft' | null;

/**
 * One labelled input pin on a multi-input op (e.g. Circle takes a "point"
 * pin and a "radii" pin). The label is surfaced as the source-node title
 * on the canvas so the data flow is self-describing.
 */
export type NodeGraphInput = {
  /** Pin label — "point", "radii", "shapes", "vectors", … */
  label: string;
  /** Optional pin-level modifier (flatten/graft) on THIS input pin. */
  pinMod?: PinModifier;
};

/**
 * Per-node graph configuration. Two shapes:
 *   - Single-input (legacy): one implicit source feeds the op via one pin
 *     with optional `inputMod`. This is what every existing op uses.
 *   - Multi-input: `inputs` declares N labelled pins. The lesson supplies
 *     one tree per pin via `inputTrees`. Matching-rule ops (Circle, Move)
 *     and any future signature with several inputs use this shape.
 *
 * Single-node graphs only for now; the shape leaves room for multi-node
 * chains (e.g. Loft → Bake) later without another breaking change.
 */
export type NodeGraphConfig =
  | {
      op: NodeGraphOp;
      /** Transform applied to the data flowing INTO the op node's input pin. */
      inputMod?: PinModifier;
      /** Transform applied to the data flowing OUT of the op node's output pin. */
      outputMod?: PinModifier;
      inputs?: undefined;
    }
  | {
      op: NodeGraphOp;
      /** Declared input pins, in order. Source nodes render top-to-bottom in this order. */
      inputs: NodeGraphInput[];
      /** Transform applied to the data flowing OUT of the op node's output pin. */
      outputMod?: PinModifier;
      inputMod?: undefined;
    };

export type Choice = {
  label: string;
  ok: boolean;
  fb: string;
};

export type TreeOption = {
  tree: Tree;
  ok: boolean;
  fb: string;
};

export type PlaceBranch = {
  path: string;
  expect: string[];
};

export type PlaceBuildGoal = 'graft' | 'reverse' | 'flatten';

/**
 * Optional reveal animation hint. When set, the mechanic component
 * may animate the input transforming into the expected output on a
 * correct answer. The shape mirrors the same conceptual pattern as
 * ideas.html's `reveal: { transform: opName }` field.
 *  - transform: name of a NodeOpName (graft, flatten, reverse, …)
 *    whose application explains the answer.
 *  - badge: an optional annotation hint ('item-count' adds a per-row
 *    count badge after the reveal; unused for now but reserved).
 */
export type RevealHint = {
  transform?: NodeOpName | string;
  badge?: 'item-count' | 'branch-count';
};

/**
 * A lesson generator returns the volatile parts of a lesson — the input,
 * the choices, etc. The same generator is reused across variants of the
 * same lesson so the random input stays stable when the user switches
 * variant (matches the ideas.html behaviour).
 */
export type GeneratedPayload = Partial<{
  input: Tree;
  tree: Tree;
  before: Tree;
  after: Tree;
  options: TreeOption[];
  choices: Choice[];
  branches: PlaceBranch[];
  correctIndices: Record<string, number[]>;
  goal: PlaceBuildGoal;
  // node-graph: per-card generated candidate output trees (pick mode).
  // Distractors are computed by the mechanic, not the generator, but a
  // lesson is free to override via this field if it wants bespoke options.
  treeOptions: TreeOption[];
  // node-graph multi-input: one tree per declared input pin, in declared
  // order. The single-input shape continues to use `input` / `tree`.
  inputTrees: Tree[];
  // Generators can return a reveal hint too — useful when the transform
  // applied varies with generator config (e.g. variant-driven).
  reveal: RevealHint;
}>;

export type Lesson = {
  id: string;
  tier: 1 | 2 | 3;
  topic: string;
  mechanic: Mechanic;
  title: string;
  prompt?: string;
  hint?: string;
  note?: string;

  // Static inputs (per-mechanic shape)
  input?: Tree;
  tree?: Tree;
  before?: Tree;
  after?: Tree;
  leftTree?: Tree;
  rightTree?: Tree;
  options?: TreeOption[];
  choices?: Choice[];
  cols?: number;

  // choose-node specific
  answer?: string;
  feedback?: Record<string, string>;
  optionsList?: string[]; // 'options' clashed with TreeOption[]; not used directly

  // place specific
  branches?: PlaceBranch[];
  goal?: PlaceBuildGoal;

  // tap-items
  correctIndices?: Record<string, number[]>;

  // node-graph
  /** Single-op graph config (Source → Op → Panel) with optional pin modifiers. */
  graph?: NodeGraphConfig;
  mode?: NodeGraphMode;
  /** Candidate output trees for node-graph 'pick' mode (optional override). */
  treeOptions?: TreeOption[];
  /** Multi-input variant: one tree per declared input pin, in declared
   *  order (matches graph.inputs order). The single-input variant keeps
   *  using `input` / `tree`. */
  inputTrees?: Tree[];

  /** Optional reveal-on-resolve hint. PredictOutput / MultipleChoice
   *  consume this to animate the input morphing into the expected output
   *  on a correct answer. NodeGraph has its own panel reveal and ignores
   *  this field. */
  reveal?: RevealHint;

  // dynamic
  generate?: () => GeneratedPayload;

  // variants — each variant overrides a subset of the parent fields
  variants?: Array<Partial<Lesson> & { label: string }>;
};
