import s from './TabBar.module.css';

export type TabId = 'quiz' | 'sandbox' | 'settings';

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

// SF Symbols-ish gear icon. Concentric circle + teeth as 8 short radial
// segments. Lightweight stroke pass — fillOpacity bumps a hair on active
// for visual weight without breaking the line-icon look of the other tabs.
const IconSettings = ({ active }: { active: boolean }) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    stroke="currentColor"
    strokeWidth={active ? 2.0 : 1.65}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="14" cy="14" r="3.6" fill="currentColor" fillOpacity={active ? 0.12 : 0.05} />
    <circle cx="14" cy="14" r="6.6" />
    {/* Eight teeth as radial line segments. */}
    {Array.from({ length: 8 }).map((_, i) => {
      const a = (i * Math.PI) / 4;
      const r1 = 7.6, r2 = 10.3;
      const x1 = 14 + r1 * Math.cos(a);
      const y1 = 14 + r1 * Math.sin(a);
      const x2 = 14 + r2 * Math.cos(a);
      const y2 = 14 + r2 * Math.sin(a);
      return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
    })}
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
      <button
        className={s.tab + (active === 'settings' ? ' ' + s.active : '')}
        onClick={() => onChange('settings')}
        aria-current={active === 'settings' ? 'page' : undefined}
      >
        <IconSettings active={active === 'settings'} />
        <span>Settings</span>
      </button>
    </nav>
  );
}
