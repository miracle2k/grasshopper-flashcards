import { useLayoutEffect, useRef, useState } from 'react';
import s from './NodeGraph.module.css';
import ms from './Mechanics.module.css';
import type { Choice, Tree } from '../../types';
import Outline from '../Outline';
import { Feedback, type FeedbackState } from './Feedback';

type Props = {
  prompt?: string;
  tree?: Tree;
  choices: Choice[];
  cols?: number;
  hint?: string;
  onCorrect: () => void;
};

/**
 * Renders a tiny Grasshopper-style canvas: a Source node containing the input
 * outline, wired to a List Length operator, wired to a Panel that reveals the
 * answer when the player picks the correct count below. Wires are hand-drawn
 * SVG paths whose control points are nudged a few pixels each render so the
 * stroke reads pencil-on-paper rather than vector-perfect.
 */
export default function NodeGraph({ prompt, tree, choices, cols = 4, hint, onCorrect }: Props) {
  const [fb, setFb] = useState<FeedbackState>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [locked, setLocked] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);

  // Live wire endpoints, computed from the rendered DOM so the SVG paths stay
  // pinned to the actual pin dots no matter how the outline grows or wraps.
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
  }, [tree, answer]);

  const handle = (c: Choice, i: number) => {
    if (locked || picked.has(i)) return;
    if (c.ok) {
      setLocked(true);
      setPicked(new Set(choices.map((_, idx) => idx)));
      setAnswer(c.label);
      setFb({ kind: 'ok', text: c.fb });
      onCorrect();
    } else {
      setPicked((p) => new Set(p).add(i));
      setFb({ kind: 'bad', text: c.fb });
    }
  };

  const colsClass =
    cols === 1 ? ms.cols1 : cols === 3 ? ms.cols3 : cols === 4 ? ms.cols4 : ms.cols2;

  return (
    <>
      {prompt && <div className={ms.prompt} dangerouslySetInnerHTML={{ __html: prompt }} />}

      <div ref={stageRef} className={s.stage}>
        <svg
          className={s.wires}
          width={geom.w || 1}
          height={geom.h || 1}
          viewBox={`0 0 ${geom.w || 1} ${geom.h || 1}`}
          aria-hidden="true"
        >
          {geom.wire1 && (
            <path d={geom.wire1} className={s.wire} fill="none" />
          )}
          {geom.wire2 && (
            <path d={geom.wire2} className={s.wire} fill="none" />
          )}
        </svg>

        {/* Source node */}
        <div className={s.node + ' ' + s.nodeFrame}>
          <div className={s.nodeHeader}>
            <span className={s.nodeLabel}>Source</span>
            <span className={s.pin + ' ' + s.pinOut} ref={srcOutRef} aria-hidden="true" />
          </div>
          <div className={s.nodeBody}>
            {tree && <Outline tree={tree} compact flush />}
          </div>
        </div>

        {/* Operator node */}
        <div className={s.opWrap}>
          <span className={s.pin + ' ' + s.pinIn} ref={opInRef} aria-hidden="true" />
          <div className={s.op}>
            <span className={s.opLabel}>List Length</span>
            <span className={s.opSub}>L</span>
          </div>
          <span className={s.pin + ' ' + s.pinOut} ref={opOutRef} aria-hidden="true" />
        </div>

        {/* Panel node */}
        <div className={s.node + ' ' + s.panelFrame}>
          <div className={s.nodeHeader}>
            <span className={s.pin + ' ' + s.pinIn} ref={panelInRef} aria-hidden="true" />
            <span className={s.nodeLabel}>Panel</span>
          </div>
          <div className={s.panelBody}>
            {answer == null ? (
              <span className={s.panelUnknown}>?</span>
            ) : (
              <span className={s.panelAnswer}>{answer}</span>
            )}
          </div>
        </div>
      </div>

      <div className={ms.choices + ' ' + colsClass}>
        {choices.map((c, i) => {
          const ok = locked && c.ok;
          const wrong = picked.has(i) && !c.ok;
          return (
            <button
              key={i}
              className={
                ms.choiceBtn + (ok ? ' ' + ms.correct : '') + (wrong ? ' ' + ms.wrong : '')
              }
              disabled={locked || picked.has(i)}
              onClick={() => handle(c, i)}
              dangerouslySetInnerHTML={{ __html: c.label }}
            />
          );
        })}
      </div>
      {hint && <div className={ms.hint}>Hint — {hint}</div>}
      <Feedback value={fb} />
    </>
  );
}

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
  // Pull control points toward the dominant axis; on a vertical layout that
  // means the wire leaves the source pin going *down* and arrives at the
  // target pin coming *up*, which reads as a proper Grasshopper noodle.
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
  // Cheap deterministic hash → [-amplitude, +amplitude]. Keeps the wobble
  // identical between renders so the wire doesn't shimmer on every paint.
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  const f = x - Math.floor(x);
  return (f - 0.5) * 2 * amplitude;
}
