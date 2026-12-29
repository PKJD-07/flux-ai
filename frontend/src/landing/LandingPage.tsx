import { useEffect, useRef } from 'react';
import { useTheme } from '../hooks/useTheme';
import { AskFluxScene, BudgetScene, CashFlowScene, GoalScene, SampleTag, SpendingScene } from './Scenes';

const primary =
  'press inline-flex items-center justify-center rounded-full bg-accent-fill px-6 py-3 text-base font-medium text-on-accent transition hover:brightness-110';
const secondary =
  'press inline-flex items-center justify-center rounded-full px-6 py-3 text-base font-medium text-accent transition-colors hover:bg-accent-soft';

// "Sign in with Google" opens the sign-in page, so Google's script is not loaded here
function Actions({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      <a href="/signin" className={primary}>Sign in with Google</a>
      <a href="/demo" className={secondary}>Try the demo</a>
    </div>
  );
}

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const progress = useRef<HTMLDivElement>(null);
  const heroShot = useRef<HTMLElement>(null);

  // Scroll effects write straight to the elements, so scrolling never re-renders the page
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const update = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (progress.current) progress.current.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
      // The screenshot grows to its full size as it is scrolled into view
      const size = Math.min(1, 0.94 + y / 5000);
      if (heroShot.current) heroShot.current.style.transform = still.matches ? '' : `scale(${size})`;
    };
    update();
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
      <div ref={progress} aria-hidden="true" className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left scale-x-0 bg-line-strong" />

      <header className="glass sticky top-0 z-40 border-b border-line">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-5">
          <p className="font-display text-lg font-semibold tracking-tight text-ink">Flux AI</p>
          <div className="flex items-center gap-1">
            <button type="button" onClick={toggleTheme} className="rounded-full px-3 py-2 text-sm text-ink-2 hover:bg-surface-hi">
              {theme === 'dark' ? 'Light' : 'Dark'} mode
            </button>
            <a href="/signin" className="press rounded-full px-3 py-2 text-sm text-accent hover:bg-accent-soft">Sign in</a>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto flex max-w-5xl flex-col items-center px-5 pb-24 pt-20 text-center sm:pt-28">
          <p className="text-lg text-ink-2">Personal finance, in rupees</p>
          <h1 className="mt-3 font-display text-[clamp(56px,12vw,144px)] font-semibold leading-[1.05] tracking-tight text-ink">
            Your money.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2 sm:text-xl">
            Record what you earn and spend, or import a CSV file with date, amount and type columns. See where it goes and what you can still save.
          </p>
          <Actions className="mt-8 justify-center" />
          <p className="mt-4 text-xs text-muted">The demo is read-only sample data and needs no account. Signing up is for ages 18 and over.</p>
          {/* Real screenshots of the demo, one for each theme and screen width */}
          {/* Starts slightly small; the scroll handler above grows it (not with reduced motion) */}
          <figure ref={heroShot} className="mt-16 w-full motion-safe:[transform:scale(0.94)]">
            <picture>
              <source media="(max-width: 899px)" srcSet={`/shots/income-phone-${theme}.webp`} width={780} height={1400} />
              <img
                src={`/shots/income-wide-${theme}.webp`}
                width={2040}
                height={1275}
                alt="The Income page of Flux AI with sample data: total income and where it comes from"
                className="mx-auto h-auto w-full max-w-[390px] rounded-3xl border border-line-em min-[900px]:max-w-none"
              />
            </picture>
            <figcaption className="mt-4">
              <SampleTag />
            </figcaption>
          </figure>
        </section>

        <CashFlowScene theme={theme} />
        <SpendingScene theme={theme} />
        <BudgetScene theme={theme} />
        <AskFluxScene />
        <GoalScene theme={theme} />

        <section className="mx-auto flex min-h-[70svh] max-w-4xl flex-col justify-center px-5 py-28 text-center">
          <h2 className="font-display text-[clamp(44px,9vw,112px)] font-semibold leading-[1.05] tracking-tight text-ink">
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
