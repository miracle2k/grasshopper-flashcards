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
  | 'flipMatrix';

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

  // dynamic
  generate?: () => GeneratedPayload;

  // variants — each variant overrides a subset of the parent fields
  variants?: Array<Partial<Lesson> & { label: string }>;
};
