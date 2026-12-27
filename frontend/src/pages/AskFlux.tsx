import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { AskFluxChat } from '../components/ask-flux/AskFluxChat';
import { Badge } from '../components/ui/Badge';
import { ErrorState } from '../components/ui/ErrorState';
import { MonthPicker } from '../components/ui/MonthPicker';
import { PageHeader } from '../components/ui/PageHeader';
import { captionClass } from '../components/ui/Panel';
import { Skeleton } from '../components/ui/Skeleton';
import { useLoad } from '../hooks/useLoad';
import { dashboardApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { BUDGET_STATUS_LABELS } from '../utils/chartColors';
import { formatINR, formatPercent, monthLabel } from '../utils/format';
import type { OverviewData } from '../types';

const labelClass = 'font-mono text-[11px] uppercase tracking-[0.16em] text-accent';

function StatCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface-el p-3.5">
      <p className={captionClass}>{label}</p>
      {/* A value can be an amount or a category name, so it wraps and is not shrunk to fit */}
      <p className="mt-1 break-words font-display text-xl font-bold tabular-nums tracking-[0.01em] text-ink">{value}</p>
      <p className="mt-0.5 font-mono text-[11px] text-ink-2">{note}</p>
    </div>
  );
}

// The most urgent thing: the fullest budget at risk, then a goal that is behind
function topRisk(data: OverviewData, atRisk: OverviewData['budgets']) {
  if (atRisk.length > 0) {
    return { value: atRisk[0].category_name ?? 'Budget', note: `Budget ${formatPercent(Number(atRisk[0].percent_used) / 100)} used` };
  }
  const goal = data.goals.find((g) => g.status === 'behind' || g.status === 'overdue');
  if (goal) return { value: goal.name, note: 'Goal is behind' };
  return { value: 'None', note: data.budgets.length ? 'Budgets are on track' : 'No budgets set' };
}

function ContextPanel({ month, year }: { month: number; year: number }) {
  const load = useCallback(() => dashboardApi.overview(month, year), [month, year]);
  const { data, error, reload } = useLoad(load);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) {
    return (
      <div className="space-y-4" role="status" aria-label="Loading">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const atRisk = data.budgets
    .filter((b) => b.status !== 'on_track')
    .sort((a, b) => Number(b.percent_used) - Number(a.percent_used));
  const risk = topRisk(data, atRisk);

  return (
    <aside aria-label="Your figures" className="min-w-0 space-y-4">
      <h2 className={labelClass}>Context</h2>
      <StatCard
        label="Current balance"
        value={data.net_position === null ? '—' : formatINR(data.net_position)}
        note={
          data.net_position === null
            ? 'No accounts added'
            : `Across ${data.account_count} ${data.account_count === 1 ? 'account' : 'accounts'}, today`
        }
      />
      <StatCard
        label="Savings rate"
        value={data.savings_rate === null ? '—' : formatPercent(data.savings_rate)}
        note={data.savings_rate === null ? `No income in ${monthLabel(month, year)}` : monthLabel(month, year)}
      />
      <StatCard label="Top risk" value={risk.value} note={risk.note} />

      <h2 className={labelClass}>{monthLabel(month, year)}</h2>
      <dl className="flex flex-wrap justify-between gap-3 rounded-lg border border-line bg-surface px-3.5 py-3">
        {(
          [
            ['Income', data.income],
            ['Expenses', data.expenses],
            ['Saved', data.savings],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className={captionClass}>{label}</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-ink">{formatINR(value)}</dd>
          </div>
        ))}
      </dl>

      <h2 className={labelClass}>Risk alerts</h2>
      {atRisk.length === 0 ? (
        <p className="text-sm text-ink-2">
          {data.budgets.length ? 'No budget is close to its limit.' : 'No budgets for this month.'}{' '}
          <Link to="/budgets" className="text-accent underline">
            Budgets
          </Link>
        </p>
      ) : (
        <ul className="space-y-2">
          {atRisk.map((budget) => (
            <li key={budget.id}>
              <Link
                to="/budgets"
                state={{ budgetId: budget.id }}
                className={`flex items-center justify-between gap-3 rounded-lg border bg-surface-el px-3.5 py-2.5 transition-colors hover:bg-surface-hi ${
                  budget.status === 'over' ? 'border-critical' : 'border-warning'
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm text-ink">{budget.category_name}</span>
                  <span className="block font-mono text-[11px] text-muted">
                    {formatINR(budget.spent)} of {formatINR(budget.monthly_limit)}
                  </span>
                </span>
                <Badge tone={budget.status === 'over' ? 'critical' : 'warning'}>{BUDGET_STATUS_LABELS[budget.status]}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

export function AskFlux() {
  const { periodMonth, periodYear, setPeriod } = useAppStore();

  return (
    <>
      <PageHeader
        label="Flux AI intelligence"
        title="Ask Flux"
        caption={monthLabel(periodMonth, periodYear)}
        actions={<MonthPicker month={periodMonth} year={periodYear} onChange={setPeriod} />}
      />
      {/* Side by side on a wide screen, stacked on a phone */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <AskFluxChat month={periodMonth} year={periodYear} />
        <ContextPanel key={`${periodYear}-${periodMonth}`} month={periodMonth} year={periodYear} />
      </div>
    </>
  );
}
