import { useCallback, useMemo, useState } from 'react';
import s from './QuizScreen.module.css';
import LessonCard from '../components/LessonCard';
import { LESSONS } from '../lib/lessons';
import { lessonAllowed, useAnswerModes, type AnswerModes } from '../lib/answerModes';
import type { Lesson } from '../types';

/**
 * Pick a random lesson from the pool of lessons that have at least one
 * variant matching the user's current answer-mode preferences. The
 * "no repeats" check is best-effort — if the pool has only one lesson
 * after filtering, that lesson keeps coming up.
 */
function nextDraw(pool: Lesson[], prevId: string | null): { id: string; seed: number } {
  const distinct = pool.length > 1 ? pool.filter((L) => L.id !== prevId) : pool;
  const lesson = distinct[Math.floor(Math.random() * distinct.length)];
  return { id: lesson.id, seed: Math.random() };
}

function makePool(modes: AnswerModes): Lesson[] {
  return LESSONS.filter((L) => lessonAllowed(L, modes));
}

// DEV: pin a specific lesson to show first on load. Useful while iterating
// on a particular card's design — set to a lesson ID, or null for random.
const PINNED_FIRST: string | null = null;

export default function QuizScreen() {
  const modes = useAnswerModes();
  const pool = useMemo(
    () => makePool({ pick: modes.pick, build: modes.build }),
    [modes.pick, modes.build],
  );

  const [draw, setDraw] = useState(() => {
    if (PINNED_FIRST && pool.some((L) => L.id === PINNED_FIRST)) {
      return { id: PINNED_FIRST, seed: Math.random() };
    }
    // Fall back to entire registry if the pool is somehow empty (shouldn't
    // happen — the answer-modes hook guarantees at least one mode is on).
    const initial = pool.length ? pool : LESSONS;
    return nextDraw(initial, null);
  });
  const [solved, setSolved] = useState(false);

  // If the current lesson is no longer allowed (user just disabled a mode
  // that this lesson exclusively used), draw a fresh allowed card.
  const lesson = pool.find((L) => L.id === draw.id) ?? null;
  if (!lesson && pool.length > 0) {
    // Defer the state update until after render via a microtask so React
    // doesn't complain about a render-time setState. setTimeout(0) works.
    setTimeout(() => setDraw(nextDraw(pool, draw.id)), 0);
  }

  const handleCorrect = useCallback(() => setSolved(true), []);

  const advance = useCallback(() => {
    setDraw((prev) => nextDraw(pool, prev.id));
    setSolved(false);
  }, [pool]);

  // Render guard: if we don't have a lesson yet (mid-transition above),
  // show a tiny placeholder rather than crashing.
  if (!lesson) {
    return <div className={s.wrap} />;
  }

  return (
    <div className={s.wrap}>
      {/* keying on (id + seed) forces a fresh mount, which re-randomises the
          generated payload and variant pick. */}
      <div key={draw.id + ':' + draw.seed} className={s.cardSlot}>
        <LessonCard lesson={lesson} onCorrect={handleCorrect} />
      </div>
      {solved ? (
        <div className={s.nextRow}>
          <button className={s.nextBtn} onClick={advance}>
            Next card →
          </button>
        </div>
      ) : (
        <div className={s.skipRow}>
          <button className={s.skipBtn} onClick={advance}>
            Skip
          </button>
        </div>
      )}
    </div>
  );
}
