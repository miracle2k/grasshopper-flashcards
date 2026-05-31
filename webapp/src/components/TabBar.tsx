import s from './TabBar.module.css';

export type TabId = 'quiz' | 'sandbox';

type Props = {
  active: TabId;
  onChange: (id: TabId) => void;
};

// SF Symbols-ish line icons in inline SVG. Keeping them inline saves the
// ~25KB cost of pulling phosphor-react for two icons.
const IconCards = ({ active }: { active: boolean }) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    stroke="currentColor"
    strokeWidth={active ? 2.1 : 1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="4.5" y="7.5" width="14" height="16" rx="2.4" transform="rotate(-7 11.5 15.5)" />
    <rect x="8.5" y="6.5" width="14" height="16" rx="2.4" transform="rotate(6 15.5 14.5)" fill="currentColor" fillOpacity={active ? 0.12 : 0.05} />
  </svg>
);

const IconSandbox = ({ active }: { active: boolean }) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    stroke="currentColor"
    strokeWidth={active ? 2.1 : 1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 7h6l1.5 1.5H23v13.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 5 22V7Z" fill="currentColor" fillOpacity={active ? 0.12 : 0.05} />
    <path d="M9 14h10M9 17.5h7M9 11h4" />
  </svg>
);

export default function TabBar({ active, onChange }: Props) {
  return (
    <nav className={s.tabbar} aria-label="Primary">
      <button
        className={s.tab + (active === 'quiz' ? ' ' + s.active : '')}
        onClick={() => onChange('quiz')}
        aria-current={active === 'quiz' ? 'page' : undefined}
      >
        <IconCards active={active === 'quiz'} />
        <span>Cards</span>
      </button>
      <button
        className={s.tab + (active === 'sandbox' ? ' ' + s.active : '')}
        onClick={() => onChange('sandbox')}
        aria-current={active === 'sandbox' ? 'page' : undefined}
      >
        <IconSandbox active={active === 'sandbox'} />
        <span>Sandbox</span>
      </button>
    </nav>
  );
}
