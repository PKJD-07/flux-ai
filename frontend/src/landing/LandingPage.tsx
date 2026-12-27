import { useEffect, useRef } from 'react';
import { useTheme } from '../hooks/useTheme';
import { AskFluxScene, BudgetScene, CashFlowScene, GoalScene, SampleTag, SpendingScene, mono } from './Scenes';

const primary =
  'inline-flex items-center justify-center rounded-lg bg-accent px-6 py-3 font-mono text-xs font-semibold uppercase tracking-wider text-on-accent transition hover:brightness-110';
const secondary =
  'inline-flex items-center justify-center rounded-lg border border-line-strong px-6 py-3 font-mono text-xs font-semibold uppercase tracking-wider text-ink transition-colors hover:bg-surface-hi';

// "Sign in with Google" opens the sign-in page, so Google's script is not loaded here
function Actions({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      <a href="/signin" className={primary}>Sign in with Google</a>
      <a href="/demo" className={secondary}>Try the demo</a>
    </div>
  );
}

// [id, label, x, y, size, colour]
const NODES = [
  ['income', 'Income ₹45,000', 118, 96, 9, 'var(--flux-income)'],
  ['expenses', 'Expenses ₹22,490', 362, 104, 9, 'var(--flux-expense)'],
  ['savings', 'Saved ₹22,510', 96, 262, 9, 'var(--flux-savings)'],
  ['budgets', '3 budgets', 374, 270, 8, 'var(--flux-warning)'],
  ['goals', '2 goals', 160, 366, 8, 'var(--flux-ai)'],
  ['accounts', '2 accounts', 322, 372, 8, 'var(--flux-text-secondary)'],
] as const;
// Smaller dots around some of them: [parent, x, y]
const LEAVES = [
  [0, 46, 44], [0, 176, 30], [1, 314, 36], [1, 436, 48], [1, 448, 162], [2, 34, 196], [3, 448, 326], [4, 74, 410],
] as const;

function Graph() {
  return (
    <svg
      viewBox="0 0 480 430"
      className="h-auto w-full"
      role="img"
      aria-label="Sample data: income, expenses, savings, budgets, goals and accounts, all connected"
    >
      {LEAVES.map(([parent, x, y]) => (
        <g key={`${x}-${y}`}>
          <line x1={NODES[parent][2]} y1={NODES[parent][3]} x2={x} y2={y} stroke={NODES[parent][5]} strokeOpacity="0.3" strokeDasharray="4 4" />
          <circle cx={x} cy={y} r="3.5" fill={NODES[parent][5]} fillOpacity="0.7" />
        </g>
      ))}
      {NODES.map(([id, label, x, y, r, color]) => (
        <g key={id}>
          <line x1="240" y1="212" x2={x} y2={y} stroke={color} strokeOpacity="0.45" />
          <circle cx={x} cy={y} r={r * 2.4} fill={color} fillOpacity="0.09" />
          <circle cx={x} cy={y} r={r} fill={color} />
          <text x={x} y={y + r + 22} textAnchor="middle" className="fill-ink-2 font-mono text-[14px]">{label}</text>
        </g>
      ))}
      <circle cx="240" cy="212" r="40" fill="var(--flux-accent)" fillOpacity="0.12" />
      <circle cx="240" cy="212" r="15" fill="var(--flux-accent)" />
      <text x="240" y="264" textAnchor="middle" className="fill-ink font-display text-[17px] font-bold">Flux AI</text>
    </svg>
  );
}

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const progress = useRef<HTMLDivElement>(null);
  const heroText = useRef<HTMLDivElement>(null);
  const heroGraph = useRef<HTMLDivElement>(null);

  // Scroll effects write straight to the elements, so scrolling never re-renders the page
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const update = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (progress.current) progress.current.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
      // Parallax in the opening, on wide screens only
      const moves = !still.matches && window.innerWidth >= 1024;
      if (heroText.current) heroText.current.style.transform = moves ? `translateY(${-y * 0.1}px)` : '';
      if (heroGraph.current) heroGraph.current.style.transform = moves ? `translateY(${-y * 0.25}px)` : '';
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="overflow-x-clip">
      <div ref={progress} aria-hidden="true" className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left scale-x-0 bg-accent" />

      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
          <p className="font-display text-lg font-bold tracking-tight text-ink">Flux AI</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={toggleTheme} className={`rounded border border-line-em px-3 py-2 text-ink-2 hover:bg-surface-hi ${mono}`}>
              {theme === 'dark' ? 'Light' : 'Dark'} mode
            </button>
            <a href="/signin" className={`rounded px-3 py-2 text-ink hover:bg-surface-hi ${mono}`}>Sign in</a>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid min-h-[calc(100svh-4rem)] max-w-6xl items-center gap-10 px-5 py-12 lg:grid-cols-2">
          <div ref={heroText}>
            <p className={`text-accent ${mono}`}>Personal finance, in rupees</p>
            <h1 className="mt-4 font-display text-[clamp(64px,13vw,140px)] font-bold uppercase leading-[0.88] tracking-tighter text-ink">
              Your<br />money.
            </h1>
            <p className="mt-7 max-w-md text-lg leading-relaxed text-ink-2">
              Record what you earn and spend, or import your bank's CSV. See where it goes and what you can still save.
            </p>
            <Actions className="mt-8" />
            <p className="mt-4 text-xs text-muted">The demo is read-only sample data and needs no account. Signing up is for ages 18 and over.</p>
          </div>
          <div ref={heroGraph} className="text-right">
            <Graph />
            <SampleTag />
          </div>
        </section>

        <CashFlowScene />
        <SpendingScene />
        <BudgetScene />
        <AskFluxScene />
        <GoalScene />

        <section className="mx-auto max-w-3xl px-5 py-28 text-center">
          <h2 className="font-display text-[clamp(44px,9vw,104px)] font-bold uppercase leading-[0.9] tracking-tighter text-ink">
            Your money.<br />Understood.
          </h2>
          <p className="mx-auto mt-6 max-w-md text-lg text-ink-2">
            With eight short lessons on budgeting, debt and scams inside. You can download your data or delete your account at any time.
          </p>
          <Actions className="mt-9 justify-center" />
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-ink-2">
          <p>Educational only, not financial advice.</p>
          <nav aria-label="Legal" className="flex gap-5">
            <a href="/privacy" className="underline">Privacy</a>
            <a href="/terms" className="underline">Terms</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
