import s from './SettingsScreen.module.css';
import { useAnswerModes } from '../lib/answerModes';

/**
 * Settings tab. iOS-grouped-table style; one section, two toggles for
 * the two answer-mode families. The toggle hook enforces "at least one
 * must remain on" — flipping the last enabled mode off auto-flips the
 * other back on, which the UI reflects on the next render.
 */
export default function SettingsScreen() {
  const { pick, build, togglePick, toggleBuild } = useAnswerModes();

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
