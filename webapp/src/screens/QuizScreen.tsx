import { useCallback, useState } from 'react';
import s from './QuizScreen.module.css';
import LessonCard from '../components/LessonCard';
import { LESSONS } from '../lib/lessons';

/**
 * Pick a random lesson, never the same as the previous one (when we have
 * more than one to choose from). Each draw also produces a fresh seed so
 * LessonCard's generator/variant choice differs on every visit.
 */
function nextDraw(prevId: string | null): { id: string; seed: number } {
  const pool = LESSONS.filter((L) => L.id !== prevId);
  const lesson = pool[Math.floor(Math.random() * pool.length)];
  return { id: lesson.id, seed: Math.random() };
}

// DEV: pin a specific lesson to show first on load. Useful while iterating
// on a particular card's design — set to a lesson ID, or null for random.
const PINNED_FIRST: string | null = 'L26';

export default function QuizScreen() {
  const [draw, setDraw] = useState(() => {
    if (PINNED_FIRST && LESSONS.some((L) => L.id === PINNED_FIRST)) {
      return { id: PINNED_FIRST, seed: Math.random() };
    }
    return nextDraw(null);
  });
  const [solved, setSolved] = useState(false);

  const lesson = LESSONS.find((L) => L.id === draw.id)!;

  const handleCorrect = useCallback(() => setSolved(true), []);

  const advance = useCallback(() => {
    setDraw((prev) => nextDraw(prev.id));
    setSolved(false);
  }, []);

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
