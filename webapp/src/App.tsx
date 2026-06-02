import { useEffect, useRef, useState } from 'react';
import s from './App.module.css';
import TabBar, { type TabId } from './components/TabBar';
import QuizScreen from './screens/QuizScreen';
import SandboxScreen from './screens/SandboxScreen';
import SettingsScreen from './screens/SettingsScreen';
import { AnswerModesProvider } from './lib/answerModes';
import { ProgressProvider } from './lib/progress';

const TAB_TITLES: Record<TabId, string> = {
  quiz: 'Cards',
  sandbox: 'Sandbox',
  settings: 'Settings',
};

const STORAGE_KEY = 'gh-flashcards.tab';

const VALID_TABS: TabId[] = ['quiz', 'sandbox', 'settings'];

export default function App() {
  const [tab, setTab] = useState<TabId>(() => {
    const raw = typeof window !== 'undefined' ? window.localStorage?.getItem(STORAGE_KEY) : null;
    return VALID_TABS.includes(raw as TabId) ? (raw as TabId) : 'quiz';
  });
  const [scrolled, setScrolled] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      window.localStorage?.setItem(STORAGE_KEY, tab);
    } catch {
      /* private mode etc — silently ignore */
    }
  }, [tab]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => setScrolled(el.scrollTop > 16);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  // Reset scroll position on tab change — feels more native than persisting it.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
    setScrolled(false);
  }, [tab]);

  return (
    <AnswerModesProvider>
      <ProgressProvider>
      <div className={s.app}>
        <div className={s.statusSafe} />
        <div ref={scrollRef} className={s.scroll + (tab === 'sandbox' ? ' ' + s.sandboxScroll : '')}>
          <div className={s.compactNav + (scrolled ? ' ' + s.show : '')}>
            {TAB_TITLES[tab]}
          </div>
          <header className={s.header}>
            <h1 className={s.largeTitle}>{TAB_TITLES[tab]}</h1>
          </header>
          <main key={tab} className={s.tabContent + (tab === 'sandbox' ? ' ' + s.sandboxContent : '')}>
            {tab === 'quiz' && <QuizScreen />}
            {tab === 'sandbox' && <SandboxScreen />}
            {tab === 'settings' && <SettingsScreen />}
          </main>
        </div>
        <TabBar active={tab} onChange={setTab} />
      </div>
      </ProgressProvider>
    </AnswerModesProvider>
  );
}
