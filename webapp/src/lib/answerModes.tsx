import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Lesson } from '../types';

/**
 * Answer-mode preferences. Users can disable either pick-style answers
 * (multiple choice in its various forms) or build-style answers (drag-
 * drop construction, tap-items), but never both at once. If the user
 * toggles the last enabled mode off, the other auto-flips back on.
 *
 * Effects in Quiz:
 *   - LessonCard's random variant pick skips disabled variants.
 *   - QuizScreen excludes lessons that have no allowed variant from
 *     its draw pool.
 *
 * Persisted in localStorage so a refresh keeps the user's preference.
 * Single shared state via Context so toggling in Settings re-renders
 * the Quiz screen if it's currently mounted.
 */

export type AnswerModes = {
  pick: boolean;
  build: boolean;
};

export type AnswerModesApi = AnswerModes & {
  togglePick: () => void;
  toggleBuild: () => void;
};

const STORAGE_KEY = 'gh-flashcards.answerModes';
const DEFAULT: AnswerModes = { pick: true, build: true };

function loadFromStorage(): AnswerModes {
  if (typeof window === 'undefined') return DEFAULT;
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT;
    const parsed = JSON.parse(raw);
    const pick = typeof parsed?.pick === 'boolean' ? parsed.pick : true;
    const build = typeof parsed?.build === 'boolean' ? parsed.build : true;
    // Self-heal corruption: if both are false (shouldn't happen, but),
    // restore pick (the safer default).
    return pick || build ? { pick, build } : { pick: true, build: true };
  } catch {
    return DEFAULT;
  }
}

const Ctx = createContext<AnswerModesApi | null>(null);

export function AnswerModesProvider({ children }: { children: ReactNode }) {
  const [modes, setModes] = useState<AnswerModes>(() => loadFromStorage());

  useEffect(() => {
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(modes));
    } catch {
      /* private mode etc — silently ignore */
    }
  }, [modes]);

  const togglePick = useCallback(() => {
    setModes((prev) => {
      const next = { ...prev, pick: !prev.pick };
      // Constraint: at least one mode must remain on. If turning pick
      // off would leave both off, force build back on.
      if (!next.pick && !next.build) next.build = true;
      return next;
    });
  }, []);

  const toggleBuild = useCallback(() => {
    setModes((prev) => {
      const next = { ...prev, build: !prev.build };
      if (!next.pick && !next.build) next.pick = true;
      return next;
    });
  }, []);

  return <Ctx.Provider value={{ ...modes, togglePick, toggleBuild }}>{children}</Ctx.Provider>;
}

export function useAnswerModes(): AnswerModesApi {
  const ctx = useContext(Ctx);
  if (!ctx) {
    // Out-of-provider fallback: act as if both are enabled. Lets
    // components mounted outside the tree (e.g. tests) still render.
    return { pick: true, build: true, togglePick: () => {}, toggleBuild: () => {} };
  }
  return ctx;
}

/* ----------------------------- classification ------------------------------ */

export type AnswerMode = 'pick' | 'build';

/**
 * Bucket a mechanic + optional mode into one of two answer families.
 *
 *  - pick  : multiple-choice in any form (raw MC, predict-output, choose-node,
 *            recognise-*, node-graph with mode='pick' or unset).
 *  - build : interactive construction (place-items, place-build, tap-items,
 *            node-graph with mode='build').
 *
 * tap-items lives with build deliberately — it's still an active per-item
 * manipulation rather than a select-one-of-N choice.
 */
export function classifyMechanic(mechanic: string | undefined, mode?: string | undefined): AnswerMode {
  if (mechanic === 'node-graph') return mode === 'build' ? 'build' : 'pick';
  if (mechanic === 'place-items' || mechanic === 'place-build' || mechanic === 'tap-items') return 'build';
  return 'pick';
}

/** Effective mechanic+mode for a lesson variant, falling back to the
 *  lesson's defaults when the variant doesn't override either field. */
export function variantFamily(lesson: Lesson, variantIndex: number): AnswerMode {
  const v = lesson.variants?.[variantIndex];
  const mechanic = v?.mechanic ?? lesson.mechanic;
  const mode = v?.mode ?? lesson.mode;
  return classifyMechanic(mechanic, mode);
}

/** The set of variant indices on a lesson that are currently allowed
 *  by the user's mode prefs. If the lesson has no variants, returns
 *  [-1] when the lesson's own mechanic is allowed (sentinel meaning
 *  "use base lesson, no variant override"), otherwise [].  */
export function allowedVariantIndices(lesson: Lesson, modes: AnswerModes): number[] {
  const v = lesson.variants;
  if (!v || v.length === 0) {
    const fam = classifyMechanic(lesson.mechanic, lesson.mode);
    if ((fam === 'pick' && modes.pick) || (fam === 'build' && modes.build)) return [-1];
    return [];
  }
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) {
    const fam = variantFamily(lesson, i);
    if ((fam === 'pick' && modes.pick) || (fam === 'build' && modes.build)) out.push(i);
  }
  return out;
}

/** Whether a lesson has at least one variant the user's modes allow. */
export function lessonAllowed(lesson: Lesson, modes: AnswerModes): boolean {
  return allowedVariantIndices(lesson, modes).length > 0;
}
