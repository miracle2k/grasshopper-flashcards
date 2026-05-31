import s from './Mechanics.module.css';

export type FeedbackState = { kind: 'ok' | 'bad'; text: string } | null;

export function Feedback({ value }: { value: FeedbackState }) {
  if (!value) return <div className={s.feedback} aria-live="polite" />;
  return (
    <div
      className={s.feedback + ' ' + (value.kind === 'ok' ? s.feedbackOk : s.feedbackBad)}
      aria-live="polite"
    >
      {value.text}
    </div>
  );
}
