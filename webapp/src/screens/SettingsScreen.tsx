import { useState } from 'react';
import s from './SettingsScreen.module.css';
import { useAnswerModes } from '../lib/answerModes';
import { useProgress } from '../lib/progress';
import {
  LEVELS,
  LEVEL_LABELS,
  frontierLevel,
  levelStatus,
  windowRate,
  type LevelId,
  type LevelStatus,
} from '../lib/difficulty';

/**
 * Settings tab. iOS-grouped-table style; one section, two toggles for
 * the two answer-mode families. The toggle hook enforces "at least one
 * must remain on" — flipping the last enabled mode off auto-flips the
 * other back on, which the UI reflects on the next render.
 *
 * Below the answer styles, a Difficulty panel shows the user's per-level
 * progress: a stacked row per level with a success-rate fill, a status
 * chip ("Focus" / "Mastered" / "Locked"), and recent-attempts count.
 * The frontier (lowest unmastered level) is highlighted as the current
 * focus; cards are sampled around it by the QuizScreen.
 */
export default function SettingsScreen() {
  const { pick, build, togglePick, toggleBuild } = useAnswerModes();
  const { progress, reset } = useProgress();
  const [confirmReset, setConfirmReset] = useState(false);

  const frontier = frontierLevel(progress);

  return (
    <div className={s.wrap}>
      <p className={s.intro}>
        Choose which answer styles you want to practise. Quiz cards with no
        matching variant are skipped.
      </p>

      <div className={s.group}>
        <div className={s.groupLabel}>Answer styles</div>
        <div className={s.section}>
          <Row
            label="Multiple choice"
            sublabel="Pick the correct output from a few candidate trees."
            on={pick}
            onToggle={togglePick}
          />
          <Row
            label="Drag &amp; drop"
            sublabel="Build the result by dragging items and shaping the tree."
            on={build}
            onToggle={toggleBuild}
          />
        </div>
        <div className={s.groupFooter}>
          At least one style must stay on — flipping the last one off
          automatically turns the other back on.
        </div>
      </div>

      <div className={s.group}>
        <div className={s.groupLabel}>Difficulty</div>
        <div className={s.section}>
          {LEVELS.map((lvl) => {
            const stats = progress[lvl];
            const status = levelStatus(progress, lvl);
            const rate = windowRate(stats);
            return (
              <LevelRow
                key={lvl}
                level={lvl}
                status={status}
                attemptsWindow={stats.history.length}
                rate={rate}
                totalAttempts={stats.totalAttempts}
              />
            );
          })}
        </div>
        <div className={s.groupFooter}>
          <strong>Focus</strong> is the level cards lean toward right now:
          Level&nbsp;{frontier}, {LEVEL_LABELS[frontier].toLowerCase()}.
          Answer a handful in a row without slipping and harder cards start
          mixing in. Levels are unlocked one at a time so cards never jump
          ahead of where you are.
        </div>
      </div>

      <div className={s.group}>
        <div className={s.section}>
          {confirmReset ? (
            <div className={s.confirmRow}>
              <div className={s.rowText}>
                <div className={s.rowLabel}>Reset all progress?</div>
                <div className={s.rowSub}>
                  Clears your success history at every level.
                </div>
              </div>
              <div className={s.confirmActions}>
                <button
                  className={s.cancelBtn}
                  onClick={() => setConfirmReset(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className={s.dangerBtn}
                  onClick={() => {
                    reset();
                    setConfirmReset(false);
                  }}
                  type="button"
                >
                  Reset
                </button>
              </div>
            </div>
          ) : (
            <button
              className={s.linkRow}
              onClick={() => setConfirmReset(true)}
              type="button"
            >
              Reset difficulty progress
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  sublabel,
  on,
  onToggle,
}: {
  label: string;
  sublabel: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className={s.row} onClick={onToggle} role="switch" aria-checked={on} tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          onToggle();
        }
      }}
    >
      <div className={s.rowText}>
        <div className={s.rowLabel} dangerouslySetInnerHTML={{ __html: label }} />
        <div className={s.rowSub}>{sublabel}</div>
      </div>
      <span className={s.switch + (on ? ' ' + s.switchOn : '')} aria-hidden="true">
        <span className={s.switchThumb} />
      </span>
    </div>
  );
}

const STATUS_LABEL: Record<LevelStatus, string> = {
  mastered: 'Mastered',
  focus: 'Focus',
  challenge: 'Challenge',
  locked: 'Locked',
};

const CHIP_CLASS: Record<LevelStatus, string> = {
  mastered: s.chip_mastered,
  focus: s.chip_focus,
  challenge: s.chip_challenge,
  locked: s.chip_locked,
};

const FILL_CLASS: Record<LevelStatus, string> = {
  mastered: s.levelFill_mastered,
  focus: s.levelFill_focus,
  challenge: s.levelFill_challenge,
  locked: s.levelFill_locked,
};

function LevelRow({
  level,
  status,
  attemptsWindow,
  rate,
  totalAttempts,
}: {
  level: LevelId;
  status: LevelStatus;
  attemptsWindow: number;
  rate: number;
  totalAttempts: number;
}) {
  const ratePct = Math.round(rate * 100);
  // Locked rows have nothing to show — render the bar at 0 and grey it out.
  const fillPct = status === 'locked' ? 0 : ratePct;
  const rowCls =
    s.levelRow + ' ' + (status === 'focus' ? s.levelFocus : '') +
    (status === 'locked' ? ' ' + s.levelLocked : '');
  const fillCls = s.levelFill + ' ' + FILL_CLASS[status];

  return (
    <div className={rowCls}>
      <div className={s.levelHead}>
        <div className={s.levelTitle}>
          <span className={s.levelNum}>L{level}</span>
          <span className={s.levelName}>{LEVEL_LABELS[level]}</span>
        </div>
        <span className={s.statusChip + ' ' + CHIP_CLASS[status]}>
          {STATUS_LABEL[status]}
        </span>
      </div>
      <div className={s.levelBar} aria-hidden="true">
        <div className={fillCls} style={{ width: fillPct + '%' }} />
      </div>
      <div className={s.levelMeta}>
        {status === 'locked' && attemptsWindow === 0 ? (
          <span>Not yet practised</span>
        ) : (
          <>
            <span>{attemptsWindow > 0 ? ratePct + '% recent' : 'No recent attempts'}</span>
            <span className={s.levelMetaSep}>·</span>
            <span>
              {totalAttempts} {totalAttempts === 1 ? 'attempt' : 'attempts'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
