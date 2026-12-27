import { useCallback, useMemo, useState } from 'react';
import { EditableTransactions } from '../components/transactions/EditableTransactions';
import { FirstTransaction } from '../components/transactions/FirstTransaction';
import { AiInsight } from '../components/ui/AiInsight';
import { BigAmount } from '../components/ui/BigAmount';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { MonthBars } from '../components/ui/MonthBars';
import { MonthPicker } from '../components/ui/MonthPicker';
import { PageHeader } from '../components/ui/PageHeader';
import { captionClass, PageSkeleton, Panel } from '../components/ui/Panel';
import { ProgressBar } from '../components/ui/ProgressBar';
import { useCategoryNames } from '../hooks/useCategoryNames';
import { useLoad } from '../hooks/useLoad';
import { dashboardApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { formatINR, monthLabel, monthRange } from '../utils/format';
import type { ExpenseCategory } from '../types';

// "+₹500.00 (+12.5%) vs last month", or what there is to say without last month
function change(c: ExpenseCategory): string {
  if (c.change_percent === null) return 'New this month';
  const amount = Number(c.change);
  if (amount === 0) return 'Same as last month';
  const sign = amount > 0 ? '+' : '-';
  return `${sign}${formatINR(Math.abs(amount))} (${sign}${Math.abs(Number(c.change_percent))}%) vs last month`;
}

const changeColor = (c: ExpenseCategory) =>
  Number(c.change) > 0 ? 'text-expense' : Number(c.change) < 0 ? 'text-income' : 'text-muted';

const pillClass = (active: boolean) =>
  `rounded-full border px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors ${
    active ? 'border-accent-fill bg-accent-fill text-on-accent' : 'border-line bg-surface text-ink-2 hover:bg-surface-hi'
  }`;

function ExpensesContent({ month, year }: { month: number; year: number }) {
  const setPeriod = useAppStore((s) => s.setPeriod);
  const load = useCallback(() => dashboardApi.expenses(month, year), [month, year]);
  const { data, error, reload } = useLoad(load);
  const names = useCategoryNames();
  const [selected, setSelected] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const chosen = data?.categories.find((c) => c.category_id === selected);
  const chosenId = chosen?.category_id;

  const filters = useMemo(
    () => ({
      type: 'expense' as const,
      sort: 'amount' as const,
      ...monthRange(month, year),
      category_id: chosenId,
    }),
    [month, year, chosenId],
  );

  const changed = () => {
    reload();
    setVersion((n) => n + 1);
  };

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  if (!data.has_transactions) {
    return (
      <FirstTransaction
        message="Record what you spend to see it by category."
        onSaved={(m, y) => (m === month && y === year ? changed() : setPeriod(m, y))}
      />
    );
  }

  const period = monthLabel(month, year);
  const hasHistory = data.history.some((m) => Number(m.total) > 0);
  const spent = data.categories.filter((c) => Number(c.total) > 0);
  const toggle = (id: string) => setSelected(selected === id ? null : id);

  return (
    <div className="space-y-5">
      <div>
        <BigAmount size="clamp(28px,6vw,48px)" className="font-display font-bold text-expense">{formatINR(data.total)}</BigAmount>
        <p className={captionClass}>Total expenses · {period}</p>
      </div>

      {spent.length === 0 && <EmptyState title={`No expenses in ${period}`} message="Pick another month, or add an expense from Transactions." />}

      {spent.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
          <button type="button" className={pillClass(!chosen)} aria-pressed={!chosen} onClick={() => setSelected(null)}>
            All
          </button>
          {spent.map((c) => (
            <button
              key={c.category_id}
              type="button"
              className={pillClass(selected === c.category_id)}
              aria-pressed={selected === c.category_id}
              onClick={() => toggle(c.category_id)}
            >
              {c.category_name}
            </button>
          ))}
        </div>
      )}

      {hasHistory && (
        <Panel title="Monthly trend" note="12 months">
          <MonthBars
            since={data.first_date}
            months={data.history.map((m) => ({ ...m, bars: [{ label: 'Expenses', value: m.total, tone: 'expense' as const }] }))}
          />
        </Panel>
      )}

      {data.categories.length > 0 && (
        <Panel title="Category breakdown" note="Select a category to see its transactions">
          <ul className="space-y-2">
            {data.categories.map((c) => (
              <li key={c.category_id}>
                <button
                  type="button"
                  className={`w-full rounded-lg border p-2 text-left transition-colors hover:bg-surface-hi ${
                    selected === c.category_id ? 'border-line-strong bg-surface-el' : 'border-transparent'
                  }`}
                  aria-pressed={selected === c.category_id}
                  onClick={() => toggle(c.category_id)}
                >
                  <span className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-sm text-ink">{c.category_name}</span>
                    <span className="flex gap-3 font-mono text-xs">
                      {c.percent !== null && <span className="text-ink-2">{c.percent}%</span>}
                      <span className="text-expense">{formatINR(c.total)}</span>
                    </span>
                  </span>
                  <span className={`mb-2 block font-mono text-[11px] ${changeColor(c)}`}>{change(c)}</span>
                  <ProgressBar value={Number(c.percent ?? 0)} tone="expense" label={`${c.category_name} share of spending`} />
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {(spent.length > 0 || chosen) && (
        <Panel title={chosen ? `${chosen.category_name} transactions` : 'Top expense transactions'} note="Select a row to edit it">
          <EditableTransactions
            key={selected ?? 'all'}
            filters={filters}
            pageSize={chosen ? 20 : 5}
            paged={Boolean(chosen)}
            categoryNames={names}
            onChanged={changed}
          />
        </Panel>
      )}

      <AiInsight key={version} month={month} year={year} />
    </div>
  );
}

export function Expenses() {
  const { periodMonth, periodYear, setPeriod } = useAppStore();

  return (
    <>
      <PageHeader
        label="Spending analysis"
        title="Expenses"
        actions={<MonthPicker month={periodMonth} year={periodYear} onChange={setPeriod} />}
      />
      <ExpensesContent key={`${periodYear}-${periodMonth}`} month={periodMonth} year={periodYear} />
    </>
  );
}
