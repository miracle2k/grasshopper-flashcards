import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  emptyProgress,
  recordAttempt,
  WINDOW_SIZE,
  type LevelId,
  type Progress,
} from './difficulty';

/**
 * Per-level success-rate store. Mirrors the pattern of `answerModes.tsx`:
 * single Context-backed state, hydrated from localStorage on mount,
 * persisted on every change. Components read progress; QuizScreen records
 * attempts; SettingsScreen visualises and can reset.
 */

const STORAGE_KEY = 'gh-flashcards.progress';

type ProgressApi = {
  progress: Progress;
  record: (level: LevelId, correct: boolean) => void;
  reset: () => void;
};

function loadProgress(): Progress {
  if (typeof window === 'undefined') return emptyProgress();
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return emptyProgress();
    const parsed = JSON.parse(raw);
    const base = emptyProgress();
    for (const L of [1, 2, 3, 4, 5] as LevelId[]) {
      const entry = parsed?.[L];
      if (
        entry &&
        Array.isArray(entry.history) &&
        typeof entry.totalAttempts === 'number' &&
        typeof entry.totalCorrect === 'number'
      ) {
        base[L] = {
          history: entry.history.slice(0, WINDOW_SIZE).map((x: unknown) => Boolean(x)),
          totalAttempts: entry.totalAttempts,
          totalCorrect: entry.totalCorrect,
        };
      }
    }
    return base;
  } catch {
    return emptyProgress();
  }
}

const Ctx = createContext<ProgressApi | null>(null);

export function ProgressProvider({ children }: { children: ReactNode }) {
  const [progress, setProgress] = useState<Progress>(() => loadProgress());

  useEffect(() => {
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      /* private mode etc — silently ignore */
    }
  }, [progress]);

  const record = useCallback((level: LevelId, correct: boolean) => {
    setProgress((p) => recordAttempt(p, level, correct));
  }, []);

  const reset = useCallback(() => setProgress(emptyProgress()), []);

  return <Ctx.Provider value={{ progress, record, reset }}>{children}</Ctx.Provider>;
}

export function useProgress(): ProgressApi {
  const ctx = useContext(Ctx);
  if (!ctx) {
    // Out-of-provider fallback (tests, isolated mounts) — no-op.
    return { progress: emptyProgress(), record: () => {}, reset: () => {} };
  }
  return ctx;
}
