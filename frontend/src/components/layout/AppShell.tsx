import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { isDemo } from '../../demo/demoMode';
import { authApi, transactionApi } from '../../services/api';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';

const NAV_GROUPS = [
  {
    label: 'Finances',
    items: [
      { to: '/overview', name: 'Overview', number: '01' },
      { to: '/income', name: 'Income', number: '02' },
      { to: '/expenses', name: 'Expenses', number: '03' },
      { to: '/cash-flow', name: 'Cash Flow', number: '04' },
      { to: '/savings', name: 'Savings', number: '05' },
    ],
  },
  {
    label: 'Planning',
    items: [
      { to: '/budgets', name: 'Budgets', number: '06' },
      { to: '/goals', name: 'Goals', number: '07' },
      { to: '/ask-flux', name: 'Ask Flux', number: '08' },
      { to: '/learn', name: 'Learn', number: '09' },
    ],
  },
  {
    label: 'Tools',
    items: [
      { to: '/transactions', name: 'Transactions', number: '10' },
      { to: '/accounts', name: 'Accounts', number: '11' },
    ],
  },
];

const SETTINGS = { to: '/settings', name: 'Settings', number: '12' };

function NavItem({ to, name, number, onClick }: { to: string; name: string; number: string; onClick: () => void }) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      className={({ isActive }) =>
        `flex items-center gap-3 border-l-2 px-5 py-2 transition-colors focus-visible:-outline-offset-2 ${
          isActive
            ? 'border-accent bg-surface-el font-medium text-ink'
            : 'border-transparent text-ink-2 hover:bg-surface-hi hover:text-ink'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span className={`font-mono text-[11px] ${isActive ? 'text-accent' : 'text-muted'}`} aria-hidden="true">
            {number}
          </span>
          {name}
        </>
      )}
    </NavLink>
  );
}

function ThemeButton({ className }: { className: string }) {
  const { theme, toggleTheme } = useAppStore();
  const next = theme === 'dark' ? 'light' : 'dark';

  return (
    <button type="button" onClick={toggleTheme} className={className} aria-label={`Switch to ${next} mode`}>
      {next} mode
    </button>
  );
}

async function signOut() {
  try {
    await authApi.signOut();
  } catch (err) {
    // Stay put: the cookie is still valid, so do not pretend to be signed out
    alert(err instanceof Error ? err.message : 'Could not sign out');
    return;
  }
  window.location.assign('/signin'); // a full reload forgets everything on screen
}

const themeButtonClass =
  'rounded border border-line-em bg-surface-el px-3 py-2 font-mono text-[11px] uppercase tracking-widest text-ink-2 transition-colors hover:bg-surface-hi hover:text-ink';

export function AppShell() {
  const user = useAuthStore((s) => s.user);
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // The daily job may not have run, so catch up recurring rows. The server does this once a day.
  useEffect(() => {
    if (!user) return; // the dev preview page has nobody signed in
    transactionApi.topUpRecurring().catch(() => {}); // the app works without it
  }, [user]);

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  // The back button can change the page while the menu is open
  useEffect(closeMenu, [pathname, closeMenu]);

  // While the phone menu is open, the page behind it cannot be scrolled, clicked or tabbed to
  useEffect(() => {
    if (!menuOpen) return;
    const content = contentRef.current;
    const menuButton = menuButtonRef.current;
    content?.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    const desktop = window.matchMedia('(min-width: 1024px)'); // the same width as Tailwind's lg
    document.addEventListener('keydown', onKeyDown);
    desktop.addEventListener('change', closeMenu);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', closeMenu);
      document.body.style.overflow = '';
      content?.removeAttribute('inert');
      menuButton?.focus();
    };
  }, [menuOpen, closeMenu]);

  return (
    <div className="flex min-h-dvh">
      {menuOpen && <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onClick={closeMenu} />}

      {/* Below lg this slides over the page. "invisible" keeps the closed menu out of the tab order. */}
      <aside
        id="app-sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex w-[220px] shrink-0 flex-col overflow-y-auto overscroll-contain scrollbar-thin border-r border-line bg-surface duration-200 lg:visible lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${
          menuOpen ? 'visible translate-x-0 transition-transform' : 'invisible -translate-x-full transition-[transform,visibility]'
        }`}
      >
        <div className="flex items-start justify-between border-b border-line px-5 pb-5 pt-7">
          <div>
            <p className="font-display text-lg font-bold tracking-tight text-ink">Flux AI</p>
            <p className="font-mono text-[11px] uppercase tracking-widest text-accent">Money, in ₹</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={closeMenu}
            className="rounded p-1 text-ink-2 hover:bg-surface-hi hover:text-ink lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex flex-1 flex-col pt-2" aria-label="Main">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-1">
              <p className="px-5 pb-1.5 pt-3 font-mono text-[11px] uppercase tracking-[0.18em] text-muted">{group.label}</p>
              {group.items.map((item) => (
                <NavItem key={item.to} {...item} onClick={closeMenu} />
              ))}
            </div>
          ))}
          <div className="mt-auto border-t border-line pt-3">
            <NavItem {...SETTINGS} onClick={closeMenu} />
          </div>
        </nav>

        <div className="border-t border-line py-3">
          <div className="px-5">
            <ThemeButton className={`${themeButtonClass} w-full text-left`} />
          </div>
          {user && !isDemo && (
            <div className="px-5 pt-3">
              <p className="truncate text-sm text-ink">{user.name}</p>
              <button
                type="button"
                onClick={signOut}
                className="font-mono text-[11px] uppercase tracking-widest text-accent hover:underline"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </aside>

      <div ref={contentRef} className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface px-3 lg:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen(true)}
            className="rounded p-2 text-ink hover:bg-surface-hi"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-controls="app-sidebar"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-base font-bold tracking-tight text-ink">Flux AI</span>
          <ThemeButton className={`${themeButtonClass} !px-2`} />
        </header>

        {isDemo && (
          <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-line bg-accent-soft px-4 py-2 text-center text-sm text-ink">
            <span>Demo · Sample data · Read-only</span>
            {/* Plain links, so leaving the demo loads the page afresh */}
            <a href="/signin" className="font-semibold text-accent underline">Sign in with Google</a>
            <a href="/" className="text-ink-2 underline">Leave the demo</a>
          </p>
        )}

        <main className="mx-auto max-w-[1140px] p-4 sm:p-6 lg:p-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
