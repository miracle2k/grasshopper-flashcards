import type { GeneratedPayload, NodeOpName, Tree, TreeOption } from '../types';
import { NODES } from './nodes';
import { shuffle } from './inputGens';

/** Generator helper for choose-node lessons. */
export function genChooseNode(opts: {
  inputGen: () => Tree;
  answer: NodeOpName;
  transform?: (input: Tree) => Tree;
}): () => GeneratedPayload {
  const fn = opts.transform || ((input: Tree) => NODES[opts.answer](input));
  return () => {
    const input = opts.inputGen();
    return { before: input, after: fn(input) };
  };
}

type DistractorResult = Tree | { tree: Tree; fb?: string };

function isWrappedDistractor(r: unknown): r is { tree: Tree; fb?: string } {
  return !!r && typeof r === 'object' && 'tree' in (r as Record<string, unknown>);
}

/** Generator helper for predict-output lessons. */
export function genPredict(opts: {
  inputGen: () => Tree;
  transform: (input: Tree) => Tree;
  correctFb: string | ((input: Tree, correct: Tree) => string);
  distractorFns: Array<(input: Tree, correct: Tree) => DistractorResult>;
  defaultFb?: string;
  shuffleOpts?: boolean;
}): () => GeneratedPayload {
  const shuffleOpts = opts.shuffleOpts !== false;
  return () => {
    const input = opts.inputGen();
    const correct = opts.transform(input);
    const distractors: TreeOption[] = opts.distractorFns.map((d) => {
      const r = d(input, correct);
      if (isWrappedDistractor(r)) {
        return {
          tree: r.tree,
          ok: false as const,
          fb: r.fb || opts.defaultFb || "That isn't what this op produces here.",
        };
      }
      return {
        tree: r,
        ok: false as const,
        fb: opts.defaultFb || "That isn't what this op produces here.",
      };
    });
    const correctFbStr =
      typeof opts.correctFb === 'function' ? opts.correctFb(input, correct) : opts.correctFb;
    const options: TreeOption[] = [
      { tree: correct, ok: true, fb: correctFbStr },
      ...distractors,
    ];
    return { input, options: shuffleOpts ? shuffle(options) : options };
  };
}
