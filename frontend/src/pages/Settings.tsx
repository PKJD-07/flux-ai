import { useCallback, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { LessonLink } from '../components/learn/LessonLink';
import { AccountSettings } from '../components/settings/AccountSettings';
import { CategoryManagement } from '../components/settings/CategoryManagement';
import { CsvImportExport } from '../components/settings/CsvImportExport';
import { RecurringManager } from '../components/settings/RecurringManager';
import { Field } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { Select } from '../components/ui/Select';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { DATE_FORMATS, formatDate, todayIST, type DateFormat } from '../utils/format';

const themeClass = (active: boolean) =>
  `rounded-lg border px-5 py-2 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors ${
    active ? 'border-accent bg-accent-soft text-accent' : 'border-line-em text-ink-2 hover:bg-surface-hi'
  }`;

export function Settings() {
  const user = useAuthStore((s) => s.user);
  const { theme, setTheme, dateFormat, chooseDateFormat, categories, setCategories } = useAppStore();
  // Other pages can link straight to a section
  const section = (useLocation().state as { tab?: string } | null)?.tab;
  const content = useRef<HTMLDivElement>(null);

  // Sections load at their own pace, so keep the wanted one in view while they grow
  useEffect(() => {
    const target = section && document.getElementById(section);
    if (!target || !content.current) return;
    const grown = new ResizeObserver(() => target.scrollIntoView());
    grown.observe(content.current);
    const stop = () => grown.disconnect();
    // Until the user takes over, or everything has had time to arrive
    const events = ['wheel', 'touchstart', 'keydown', 'mousedown'];
    events.forEach((name) => window.addEventListener(name, stop, { once: true }));
    const timer = setTimeout(stop, 8000);
    return () => {
      clearTimeout(timer);
      stop();
      events.forEach((name) => window.removeEventListener(name, stop));
    };
  }, [section]);

  const onCategories = useCallback((next: typeof categories) => setCategories(next), [setCategories]);

  return (
    <>
      <PageHeader label="Settings" title="Settings" />
      <div ref={content} className="max-w-4xl space-y-5">
        <Panel title="Profile" note="From your Google account">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" value={user?.name ?? ''} readOnly />
            <Field label="Email" type="email" value={user?.email ?? ''} readOnly />
          </div>
        </Panel>

        <Panel title="Appearance">
          <div className="flex gap-2" role="group" aria-label="Theme">
            {(['dark', 'light'] as const).map((value) => (
              <button key={value} type="button" className={themeClass(theme === value)} aria-pressed={theme === value} onClick={() => setTheme(value)}>
                {value}
              </button>
            ))}
          </div>
        </Panel>

        <Panel title="Date format" note={`Today shows as ${formatDate(todayIST())}`}>
          <div className="max-w-xs">
            <Select label="Show dates as" value={dateFormat} onChange={(e) => chooseDateFormat(e.target.value as DateFormat)}>
              {DATE_FORMATS.map((format) => (
                <option key={format} value={format}>
                  {format}
                </option>
              ))}
            </Select>
          </div>
        </Panel>

        <div id="categories" className="scroll-mt-20">
          <Panel title="Categories">
            <CategoryManagement categories={categories} onCategoriesChange={onCategories} />
          </Panel>
        </div>

        <div id="recurring" className="scroll-mt-20">
          <Panel title="Recurring transactions">
            <RecurringManager />
            <div className="mt-4">
              <LessonLink slug="subscriptions">Subscriptions</LessonLink>
            </div>
          </Panel>
        </div>

        <div id="import-export" className="scroll-mt-20">
          <Panel title="Import and export">
            <CsvImportExport />
          </Panel>
        </div>

        <div id="account" className="scroll-mt-20">
          <Panel title="Your data and account">
            <AccountSettings />
          </Panel>
        </div>
      </div>
    </>
  );
}
