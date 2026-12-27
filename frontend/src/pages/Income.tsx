import { useCallback, useMemo, useState } from 'react';
import { EditableTransactions } from '../components/transactions/EditableTransactions';
import { FirstTransaction } from '../components/transactions/FirstTransaction';
import { AiInsight } from '../components/ui/AiInsight';
import { Badge } from '../components/ui/Badge';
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
import type { IncomeSource } from '../types';

const sourceKey = (s: IncomeSource) => `${s.category_id}-${s.recurring}`;

function IncomeContent({ month, year }: { month: number; year: number }) {
  const setPeriod = useAppStore((s) => s.setPeriod);
  const load = useCallback(() => dashboardApi.income(month, year), [month, year]);
  const { data, error, reload } = useLoad(load);
  const names = useCategoryNames();
  const [selected, setSelected] = useState<string | null>(null);
  const [version, setVersion] = useState(0); // rows are loaded again after a change

  const source = data?.sources.find((s) => sourceKey(s) === selected);
  const categoryId = source?.category_id;
  const recurring = source?.recurring;
  const filters = useMemo(
    () => ({
      type: 'income' as const,
      sort: 'date' as const,
      ...monthRange(month, year),
      ...(categoryId ? { category_id: categoryId, is_recurring: recurring } : {}),
    }),
    [month, year, categoryId, recurring],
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
        message="Record your salary or other income to see where it comes from."
        onSaved={(m, y) => (m === month && y === year ? changed() : setPeriod(m, y))}
      />
    );
  }

  const period = monthLabel(month, year);
  const hasHistory = data.history.some((m) => Number(m.total) > 0);
  const empty = data.sources.length === 0;

  return (
    <div className="space-y-5">
      <div>
        <p className="break-words font-display text-[clamp(28px,6vw,48px)] font-bold tracking-tight text-income">{formatINR(data.total)}</p>
        <p className={captionClass}>Total income · {period}</p>
      </div>

      {empty && <EmptyState title={`No income in ${period}`} message="Pick another month, or add income from Transactions." />}

      <div className="grid gap-5 xl:grid-cols-2">
        {!empty && (
          <Panel
            title="Source breakdown"
            note={`Recurring ${formatINR(data.recurring_total)} · Variable ${formatINR(data.variable_total)}`}
          >
            <ul className="space-y-2">
              {data.sources.map((s) => (
                <li key={sourceKey(s)}>
                  <button
                    type="button"
                    className={`w-full rounded-lg border p-2 text-left transition-colors hover:bg-surface-hi ${
                      selected === sourceKey(s) ? 'border-line-strong bg-surface-el' : 'border-transparent'
                    }`}
                    aria-pressed={selected === sourceKey(s)}
                    onClick={() => setSelected(selected === sourceKey(s) ? null : sourceKey(s))}
                  >
                    <span className="mb-1 flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-sm text-ink">{s.category_name}</span>
                      <span className="font-mono text-xs text-ink-2">{s.percent}%</span>
                    </span>
                    <span className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-lg font-semibold text-income">{formatINR(s.total)}</span>
                      <Badge tone={s.recurring ? 'income' : 'warning'}>{s.recurring ? 'Recurring' : 'Variable'}</Badge>
                    </span>
                    <ProgressBar value={Number(s.percent)} tone="accent" label={`${s.category_name} share of income`} />
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {hasHistory && (
          <Panel title="Monthly trend" note="12 months">
            <MonthBars
              months={data.history.map((m) => ({ ...m, bars: [{ label: 'Income', value: m.total, tone: 'income' as const }] }))}
            />
          </Panel>
        )}
      </div>

      {!empty && (
        <Panel
          title={source ? `${source.category_name} · ${source.recurring ? 'recurring' : 'variable'}` : 'Recent income transactions'}
          note="Select a row to edit it"
        >
          <EditableTransactions
            key={selected ?? 'all'}
            filters={filters}
            pageSize={source ? 20 : 5}
            paged={Boolean(source)}
            categoryNames={names}
            onChanged={changed}
          />
        </Panel>
      )}

      <AiInsight key={version} month={month} year={year} />
    </div>
  );
}

export function Income() {
  const { periodMonth, periodYear, setPeriod } = useAppStore();

  return (
    <>
      <PageHeader
        label="Income analysis"
        title="Income"
        actions={<MonthPicker month={periodMonth} year={periodYear} onChange={setPeriod} />}
      />
      <IncomeContent key={`${periodYear}-${periodMonth}`} month={periodMonth} year={periodYear} />
    </>
  );
}
