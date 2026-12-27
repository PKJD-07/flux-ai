// The five scroll scenes. Every figure is sample data, the same as in the demo (December 2026).
import { ReactNode, useEffect, useRef, useState } from 'react';

export const mono = 'font-mono text-[11px] uppercase tracking-[0.14em]';
const big = 'font-display font-bold tracking-tighter leading-none';
// Amounts are spaced out, so the ₹ does not touch the first digit
const bigAmount = 'font-display font-bold tabular-nums tracking-[0.01em] leading-none';

export function SampleTag() {
  return <span className="inline-block rounded-full bg-surface-el px-3 py-1 text-xs text-ink-2">Sample data</span>;
}

// A scene animates in the first time it is seen
function Scene({ label, title, text, children }: { label: string; title: string; text: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current!;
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
    <section ref={ref} className={`reveal flex min-h-[85svh] items-center border-t border-line ${seen ? 'in' : ''}`}>
      <div className="mx-auto w-full max-w-6xl px-5 py-20">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className={`text-accent ${mono}`}>{label}</p>
          <SampleTag />
        </div>
        <h2 className={`text-[clamp(32px,6vw,72px)] uppercase text-ink ${big}`}>{title}</h2>
        <p className="mb-12 mt-5 max-w-xl text-lg leading-relaxed text-ink-2">{text}</p>
        {children}
      </div>
    </section>
  );
}

function Bar({ percent, color, height = 'h-1' }: { percent: number; color: string; height?: string }) {
  return (
    <div aria-hidden="true" className={`w-full overflow-hidden rounded bg-surface-hi ${height}`}>
      <div className="grow h-full" style={{ width: `${Math.min(percent, 100)}%`, background: color }} />
    </div>
  );
}

export function CashFlowScene() {
  return (
    <Scene label="Cash flow" title="In, out, left." text="Income, expenses and what is left over, month by month for the last 12 months.">
      <div className="grid gap-1 md:grid-cols-[2fr_1fr]">
        <div className="from-left bg-income-soft p-7 sm:p-10">
          <p className={`text-income ${mono}`}>Income · Dec 2026</p>
          <p className={`mt-4 text-[clamp(48px,8vw,104px)] text-income ${bigAmount}`}>₹45,000</p>
        </div>
        <div className="from-right bg-expense-soft p-7 sm:p-10">
          <p className={`text-expense ${mono}`}>Expenses</p>
          <p className={`mt-4 text-[clamp(40px,5vw,68px)] text-expense ${bigAmount}`}>₹22,490</p>
        </div>
      </div>
      <p className="rise mt-8 flex flex-wrap items-baseline gap-x-5 gap-y-2 border-t border-line-em pt-8">
        <span className={`text-muted ${mono}`}>Left over</span>
        <span className={`text-[clamp(40px,6vw,76px)] text-accent ${bigAmount}`}>+₹22,510</span>
        <span className="text-ink-2">50.0% of income</span>
      </p>
    </Scene>
  );
}

// [category, amount, share of spending]
const SPENDING = [
  ['Housing', '₹12,000', 53.4],
  ['Food', '₹5,500', 24.5],
  ['Bills', '₹1,510', 6.7],
  ['Shopping', '₹1,300', 5.8],
  ['Entertainment', '₹1,200', 5.3],
  ['Transport', '₹980', 4.4],
] as const;

export function SpendingScene() {
  return (
    <Scene label="Spending" title="Where your money goes." text="Spending by category, with each one compared against the month before.">
      <ul className="divide-y divide-line">
        {SPENDING.map(([name, amount, share]) => (
          <li key={name} className="from-right grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 py-4 md:grid-cols-[16rem_minmax(0,1fr)_8rem]">
            <span className="font-display text-xl font-bold tracking-tight text-ink md:text-3xl">{name}</span>
            <span className="text-right font-mono text-sm text-ink md:order-3">
              {amount}
              <span className="block text-[11px] text-muted">{share}%</span>
            </span>
            <span className="col-span-2 md:col-span-1">
              <Bar percent={(share / 53.4) * 100} color="var(--flux-expense)" />
            </span>
          </li>
        ))}
      </ul>
    </Scene>
  );
}

const BUDGETS = [
  { name: 'Transport', state: 'Safe', spent: '₹980', limit: '₹1,500', percent: 65.3, color: 'var(--flux-income)', text: 'text-income' },
  { name: 'Food', state: 'Warning', spent: '₹5,500', limit: '₹6,000', percent: 91.6, color: 'var(--flux-warning)', text: 'text-warning' },
  { name: 'Entertainment', state: 'Exceeded', spent: '₹1,200', limit: '₹1,000', percent: 120, color: 'var(--flux-critical)', text: 'text-critical' },
];

export function BudgetScene() {
  return (
    <Scene label="Budgets" title="Stay ahead." text="Set a monthly limit for a category. It turns to Warning at 80% used and Exceeded at 100%.">
      <ul className="divide-y divide-line">
        {BUDGETS.map((b) => (
          <li key={b.name} className="rise py-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xl font-semibold text-ink">{b.name}</span>
              <span className="flex flex-wrap items-center gap-4">
                <span className={`${b.text} ${mono}`}>{b.state} · {b.percent}%</span>
                <span className="font-mono text-xs text-ink-2">{b.spent} of {b.limit}</span>
              </span>
            </div>
            <Bar percent={b.percent} color={b.color} height="h-2" />
          </li>
        ))}
      </ul>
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
      <div className="grid items-start gap-6 md:grid-cols-2">
        <div className="from-left flex flex-col gap-2" role="group" aria-label="Sample questions">
          {QUESTIONS.map((q, i) => (
            <button
              key={q.question}
              type="button"
              aria-pressed={i === active}
              onClick={() => setActive(i)}
              className={`rounded-lg border px-5 py-4 text-left transition-colors ${
                i === active ? 'border-accent bg-surface-el text-ink' : 'border-line-em bg-surface text-ink-2 hover:bg-surface-hi'
              }`}
            >
              {q.question}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="from-right min-h-[11rem] whitespace-pre-wrap rounded-lg border border-line-em bg-surface-el px-5 py-4 text-sm leading-relaxed text-ink">
          {QUESTIONS[active].answer}
        </p>
      </div>
    </Scene>
  );
}

const GOALS = [
  { name: 'Emergency fund', saved: '₹30,000', target: '₹1,00,000', by: 'Oct 2027', percent: 30, status: 'On track', color: 'var(--flux-savings)', text: 'text-savings' },
  { name: 'New laptop', saved: '₹16,000', target: '₹60,000', by: 'Jun 2027', percent: 26.6, status: 'Behind', color: 'var(--flux-warning)', text: 'text-warning' },
];

export function GoalScene() {
  return (
    <Scene label="Goals" title="Save towards something." text="Give a goal a target and a date. See what you need to set aside each month, and whether your plan gets there.">
      <ul className="grid gap-4 md:grid-cols-2">
        {GOALS.map((g) => (
          <li key={g.name} className="rise rounded-xl border border-line bg-surface p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-display text-xl font-bold text-ink">{g.name}</p>
                <p className={`mt-1 text-muted ${mono}`}>By {g.by}</p>
              </div>
              <span className={`rounded border border-current px-2 py-0.5 ${g.text} ${mono}`}>{g.status}</span>
            </div>
            <p className="my-4 font-mono text-sm text-ink-2">
              <span className="text-2xl font-semibold text-ink">{g.saved}</span> of {g.target}
            </p>
            <Bar percent={g.percent} color={g.color} height="h-2" />
          </li>
        ))}
      </ul>
    </Scene>
  );
}
