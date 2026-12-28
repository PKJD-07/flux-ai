// The five scroll scenes. The pictures are screenshots of the demo, which holds sample data only.
import { ReactNode, useEffect, useRef, useState } from 'react';

export type Theme = 'dark' | 'light';

export function SampleTag() {
  return <span className="inline-block rounded-full bg-surface-el px-3 py-1 text-xs text-ink-2">Sample data</span>;
}

// A scene fades up the first time it is seen
function Scene({ label, title, text, children }: { label: string; title: string; text: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current!;
    if (!('IntersectionObserver' in window)) return setSeen(true); // show everything rather than nothing
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setSeen(true);
        observer.disconnect();
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={ref} className={`reveal flex min-h-[90svh] items-center px-5 py-24 ${seen ? 'in' : ''}`}>
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center text-center">
        <p className="text-lg text-ink-2">{label}</p>
        <h2 className="mt-3 font-display text-[clamp(44px,8vw,104px)] font-semibold leading-[1.05] tracking-tight text-ink">
          {title}
        </h2>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2 sm:text-xl">{text}</p>
        <div className="rise mt-14 flex w-full flex-col items-center gap-4">
          {children}
          <SampleTag />
        </div>
      </div>
    </section>
  );
}

// One screenshot of a demo page, for the current theme and screen width
function Shot({ name, theme, alt, height = 1140 }: { name: string; theme: Theme; alt: string; height?: number }) {
  return (
    <picture>
      <source media="(max-width: 899px)" srcSet={`/shots/${name}-phone-${theme}.webp`} width={780} height={1400} />
      <img
        src={`/shots/${name}-wide-${theme}.webp`}
        width={1710}
        height={height}
        loading="lazy"
        decoding="async"
        alt={alt}
        className="mx-auto h-auto w-full max-w-[390px] rounded-3xl border border-line-em min-[900px]:max-w-none"
      />
    </picture>
  );
}

export function CashFlowScene({ theme }: { theme: Theme }) {
  return (
    <Scene label="Cash flow" title="In, out, left." text="Income, expenses and what is left over, month by month for the last 12 months.">
      <Shot
        name="cash-flow"
        theme={theme}
        alt="The Cash flow page with sample data for December 2026: ₹45,000 in, ₹22,490 out, ₹22,510 left, and a 12-month chart"
      />
    </Scene>
  );
}

export function SpendingScene({ theme }: { theme: Theme }) {
  return (
    <Scene label="Spending" title="Where your money goes." text="Spending by category, with each one compared against the month before.">
      <Shot name="expenses" theme={theme} alt="Spending by category with sample data: Housing is the largest, and each is compared with the month before" />
    </Scene>
  );
}

export function BudgetScene({ theme }: { theme: Theme }) {
  return (
    <Scene label="Budgets" title="Stay ahead." text="Set a monthly limit for a category. It turns to Warning at 80% used and Exceeded at 100%.">
      <Shot name="budgets" theme={theme} alt="The Budgets page with sample data: Entertainment exceeded, Food at warning, Transport safe" />
    </Scene>
  );
}

// What the app itself answers for the sample data
const QUESTIONS = [
  {
    question: 'Am I over budget anywhere?',
    answer: 'Budgets for December 2026:\n• Entertainment: ₹1,200 of ₹1,000 (120.0%, over the limit)\n• Food: ₹5,500 of ₹6,000 (91.6%)\n• Transport: ₹980 of ₹1,500 (65.3%)',
  },
  {
    question: 'What are my top spending categories?',
    answer: 'Your top spending in December 2026:\n• Housing: ₹12,000\n• Food: ₹5,500\n• Bills: ₹1,510\n• Shopping: ₹1,300\n• Entertainment: ₹1,200',
  },
  {
    question: 'Are my goals on track?',
    answer: 'Your goals:\n• New laptop: ₹16,000 of ₹60,000, behind\n• Emergency fund: ₹30,000 of ₹1,00,000, on track',
  },
];

export function AskFluxScene() {
  const [active, setActive] = useState(0);
  return (
    <Scene
      label="Ask Flux"
      title="Ask your money."
      text="Ask about your income, spending, budgets, goals or repeating payments in plain words. The app does the maths from your records. AI answers can be wrong, so check them."
    >
      <div className="grid w-full items-start gap-4 text-left md:grid-cols-2">
        <div className="flex flex-col gap-2" role="group" aria-label="Sample questions">
          {QUESTIONS.map((q, i) => (
            <button
              key={q.question}
              type="button"
              aria-pressed={i === active}
              onClick={() => setActive(i)}
              className={`rounded-2xl px-5 py-4 text-left transition-colors ${
                i === active ? 'bg-accent-soft font-medium text-ink' : 'bg-surface text-ink-2 hover:bg-surface-hi'
              }`}
            >
              {q.question}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="min-h-[11rem] whitespace-pre-wrap rounded-3xl bg-surface px-6 py-5 text-base leading-relaxed text-ink">
          {QUESTIONS[active].answer}
        </p>
      </div>
    </Scene>
  );
}

export function GoalScene({ theme }: { theme: Theme }) {
  return (
    <Scene label="Goals" title="Save towards something." text="Give a goal a target and a date. See what you need to set aside each month, and whether your plan gets there.">
      <Shot
        name="goals"
        theme={theme}
        height={660}
        alt="The Goals page with sample data: a new laptop goal that is behind and an emergency fund on track"
      />
    </Scene>
  );
}
