import { ReactNode, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { dashboardApi, transactionApi } from '../services/api';
import { useLoad } from '../hooks/useLoad';
import { useAppStore } from '../store/useAppStore';
import { formatDate, formatINR, formatINRExact, formatPercent, isBefore, monthLabel, NO_DATA, todayIST } from '../utils/format';
import { BUDGET_STATUS_LABELS } from '../utils/chartColors';
import { TransactionForm, type TransactionPayload } from '../components/transactions/TransactionForm';
import { AiInsight } from '../components/ui/AiInsight';
import { Badge } from '../components/ui/Badge';
import { BigAmount } from '../components/ui/BigAmount';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { MonthPicker } from '../components/ui/MonthPicker';
import { PageHeader } from '../components/ui/PageHeader';
import { ProgressBar } from '../components/ui/ProgressBar';
import { Skeleton } from '../components/ui/Skeleton';
import type { OverviewData } from '../types';

const BUDGET_TONES = { on_track: 'income', warning: 'warning', over: 'critical' } as const;

const labelClass = 'font-mono text-[11px] uppercase tracking-[0.16em] text-accent';
const captionClass = 'font-mono text-[11px] uppercase tracking-[0.12em] text-muted';
// A whole block that is a link. It lifts on hover and shows its arrow.
const linkCardClass =
  'group relative block overflow-hidden rounded-xl border border-line bg-surface transition-colors hover:border-line-em hover:bg-surface-hi';
const rowClass = 'block px-5 py-3 transition-colors hover:bg-surface-hi focus-visible:-outline-offset-2';

function Arrow() {
  return (
    <span
      aria-hidden="true"
      className="font-mono text-sm text-accent opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
    >
      →
    </span>
  );
}

function SectionHeader({ to, title, note }: { to: string; title: string; note: string }) {
  return (
    <Link to={to} className={`group flex items-center justify-between gap-3 border-b border-line ${rowClass}`}>
      <h2 className={labelClass}>{title}</h2>
      <span className="flex items-center gap-2">
        <span className={captionClass}>{note}</span>
        <Arrow />
      </span>
    </Link>
  );
}

function Section({ children }: { children: ReactNode }) {
  return <section className="overflow-hidden rounded-xl border border-line bg-surface">{children}</section>;
}

function KpiCard({ to, label, value, tone, caption }: { to: string; label: string; value: string; tone: 'income' | 'expense' | 'savings'; caption: string }) {
  const colors = {
    income: ['text-income', 'bg-income'],
    expense: ['text-expense', 'bg-expense'],
    savings: ['text-savings', 'bg-savings'],
  }[tone];

  return (
    <Link to={to} className={`${linkCardClass} px-5 py-4`}>
      <p className={captionClass}>{label}</p>
      <p className="mt-1.5">
        <BigAmount size="clamp(22px,2.2vw,28px)" className={`font-display font-bold ${colors[0]}`}>{formatINR(value)}</BigAmount>
      </p>
      <p className={`mt-1 ${captionClass}`}>{caption}</p>
      <span aria-hidden="true" className={`absolute bottom-0 left-0 h-0.5 w-0 transition-[width] duration-200 group-hover:w-full group-focus-visible:w-full ${colors[1]}`} />
    </Link>
  );
}

function CashFlow({ months, since }: { months: OverviewData['cash_flow']; since: string | null }) {
  const latest = months[months.length - 1];
  const max = Math.max(...months.flatMap((m) => [Number(m.income), Number(m.expenses)]));
  // Heights only draw the picture. The amounts themselves come from the server.
  const height = (value: string) => (max > 0 ? Math.round((Number(value) / max) * 72) : 0);
  const net = Number(latest.net);

  return (
    <Link to="/cash-flow" className={`${linkCardClass} px-6 py-5`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className={labelClass}>Cash flow · last 3 months</h2>
        <Arrow />
      </div>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
        <div className="flex flex-1 items-end gap-6">
          {months.map((m) => (
            <div key={`${m.year}-${m.month}`} className="flex flex-col items-center gap-1.5">
              <div className="flex h-[72px] items-end gap-1" aria-hidden="true">
                {isBefore(m, since) ? (
                  <span className="w-8 text-center font-mono text-[10px] leading-tight text-muted">{NO_DATA}</span>
                ) : (
                  <>
                    <div className="w-3.5 rounded-t-sm bg-income opacity-75" style={{ height: height(m.income) }} />
                    <div className="w-3.5 rounded-t-sm bg-expense opacity-75" style={{ height: height(m.expenses) }} />
                  </>
                )}
              </div>
              <span className={captionClass}>{monthLabel(m.month, m.year).slice(0, 3)}</span>
              <span className="sr-only">
                {isBefore(m, since) ? `${NO_DATA}.` : `income ${formatINR(m.income)}, expenses ${formatINR(m.expenses)}.`}
              </span>
            </div>
          ))}
        </div>
        <div className="border-t border-line pt-4 sm:border-l sm:border-t-0 sm:pl-7 sm:pt-0">
          <div className="mb-3 flex gap-4" aria-hidden="true">
            <span className={`flex items-center gap-1.5 ${captionClass}`}>
              <span className="h-2 w-2 rounded-full bg-income" /> Income
            </span>
            <span className={`flex items-center gap-1.5 ${captionClass}`}>
              <span className="h-2 w-2 rounded-full bg-expense" /> Expenses
            </span>
          </div>
          <p className={`whitespace-nowrap font-display text-2xl font-bold tabular-nums tracking-[0.01em] ${net < 0 ? 'text-expense' : 'text-savings'}`}>
            {net > 0 ? '+' : ''}
            {formatINR(net)}
          </p>
          <p className={`mt-1 ${captionClass}`}>Net · {monthLabel(latest.month, latest.year)}</p>
        </div>
      </div>
    </Link>
  );
}

function BudgetStatus({ data, period }: { data: OverviewData; period: string }) {
  const note = data.budgets.length ? `${data.budgets_at_risk} at risk` : 'Set a budget';

  return (
    <Section>
      <SectionHeader to="/budgets" title="Budget status" note={note} />
      {data.budgets.length === 0 ? (
        <p className="px-5 py-6 text-sm text-ink-2">No budgets for {period}.</p>
      ) : (
        <ul className="divide-y divide-line">
          {data.budgets.map((budget) => (
            <li key={budget.id}>
              <Link to="/budgets" state={{ budgetId: budget.id }} className={rowClass}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-ink">{budget.category_name}</span>
                  <span className="flex flex-wrap items-center gap-2 font-mono text-xs text-ink-2">
                    {budget.status !== 'on_track' && (
                      <Badge tone={budget.status === 'over' ? 'critical' : 'warning'}>{BUDGET_STATUS_LABELS[budget.status]}</Badge>
                    )}
                    <span>
                      {formatINR(budget.spent)} of {formatINR(budget.monthly_limit)}
                    </span>
                  </span>
                </div>
                <ProgressBar
                  value={Number(budget.percent_used)}
                  tone={BUDGET_TONES[budget.status]}
                  label={`${budget.category_name} budget used`}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function RecentActivity({ rows }: { rows: OverviewData['recent'] }) {
  return (
    <Section>
      <SectionHeader to="/transactions" title="Recent activity" note="View all" />
      <ul className="divide-y divide-line">
        {rows.map((tx) => (
          <li key={tx.id}>
            {/* Opens this transaction in the edit form */}
            <Link to="/transactions" state={{ edit: tx }} className={`flex items-center justify-between gap-4 ${rowClass}`}>
              <span className="min-w-0">
                <span className="block truncate text-sm text-ink">{tx.description || tx.category_name}</span>
                <span className={`mt-0.5 block ${captionClass}`}>
                  {[formatDate(tx.date), tx.category_name, tx.payment_method].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className={`whitespace-nowrap font-mono text-sm font-semibold ${tx.type === 'income' ? 'text-income' : 'text-expense'}`}>
                {tx.type === 'income' ? '+' : '-'}
                {formatINRExact(tx.amount)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Hero({ to, label, value, caption, negative }: { to: string; label: string; value: string; caption: string; negative: boolean }) {
  return (
    <Link to={to} className={`${linkCardClass} flex items-center justify-between gap-4 px-6 py-6 sm:px-7`}>
      <div className="min-w-0 flex-1">
        <h2 className={labelClass}>{label}</h2>
        <p className="mt-2">
          <BigAmount size="clamp(32px,8vw,72px)" className={`font-display font-bold ${negative ? 'text-expense' : 'text-ink'}`}>
            {formatINR(value)}
          </BigAmount>
        </p>
        <p className={`mt-3 ${captionClass}`}>{caption}</p>
      </div>
      <Arrow />
    </Link>
  );
}

function Goals({ goals }: { goals: OverviewData['goals'] }) {
  return (
    <Section>
      <SectionHeader to="/goals" title="Goals" note="View all" />
      <ul className="divide-y divide-line">
        {goals.slice(0, 3).map((goal) => (
          <li key={goal.id}>
            <Link to="/goals" className={rowClass}>
              <span className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-ink">
                  <span aria-hidden="true">{goal.icon}</span> {goal.name}
                </span>
                <span className="font-mono text-xs text-ink-2">
                  {formatINR(goal.saved)} of {formatINR(goal.target_amount)}
                </span>
              </span>
              <ProgressBar value={Number(goal.percent)} tone="savings" label={`${goal.name} progress`} />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function OverviewContent({ month, year, onAdd, version }: { month: number; year: number; onAdd: () => void; version: number }) {
  // version changes after a new transaction is saved, to load the figures again
  const load = useCallback(() => dashboardApi.overview(month, year), [month, year, version]);
  const { data, error, reload } = useLoad(load);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) {
    return (
      <div className="space-y-4" role="status" aria-label="Loading">
        <Skeleton className="h-36 w-full" />
        <div className="grid gap-3 md:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const hasWealth = data.net_position !== null || data.goals.length > 0;
  if (!data.has_transactions && !hasWealth) {
    return (
      <EmptyState
        title="No transactions yet"
        message="Your income, spending and savings appear here once you record them."
        action={<Button onClick={onAdd}>Add your first transaction</Button>}
      />
    );
  }

  const period = monthLabel(month, year);
  const isCurrentMonth = todayIST().startsWith(`${year}-${String(month).padStart(2, '0')}`);
  const hasMonth = Number(data.income) > 0 || Number(data.expenses) > 0;
  const hasCashFlow = data.cash_flow.some((m) => Number(m.income) > 0 || Number(m.expenses) > 0);
  const overspent = Number(data.savings) < 0;

  return (
    <div className="space-y-5">
      {data.net_position !== null && (
        <Hero
          to="/accounts"
          label="Total net position"
          value={data.net_position}
          caption={`Across ${data.account_count} ${data.account_count === 1 ? 'account' : 'accounts'}, today`}
          negative={Number(data.net_position) < 0}
        />
      )}

      {hasMonth ? (
        <div className="space-y-3">
          {data.net_position === null && (
            <Hero
              to="/savings"
              label={`Saved ${isCurrentMonth ? 'this month' : `in ${period}`}`}
              value={data.savings}
              caption={overspent ? 'You spent more than you earned' : 'Income minus expenses'}
              negative={overspent}
            />
          )}
          <div className="grid gap-3 md:grid-cols-3">
            <KpiCard to="/income" label="Income" tone="income" value={data.income} caption={period} />
            <KpiCard to="/expenses" label="Expenses" tone="expense" value={data.expenses} caption={period} />
            <KpiCard
              to="/savings"
              label="Saved"
              tone="savings"
              value={data.savings}
              caption={data.savings_rate === null ? 'No income recorded' : `${formatPercent(data.savings_rate)} of income`}
            />
          </div>
        </div>
      ) : (
        <EmptyState
          title={`Nothing recorded in ${period}`}
          message="Pick another month, or add a transaction."
          action={<Button onClick={onAdd}>Add transaction</Button>}
        />
      )}

      {hasCashFlow && <CashFlow months={data.cash_flow} since={data.first_date} />}
      <BudgetStatus data={data} period={period} />
      {data.goals.length > 0 && <Goals goals={data.goals} />}
      {data.recent.length > 0 && <RecentActivity rows={data.recent} />}
      <AiInsight key={version} month={month} year={year} />
    </div>
  );
}

export function Overview() {
  const { periodMonth, periodYear, setPeriod } = useAppStore();
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const closeForm = () => {
    setFormOpen(false);
    setFormError(null);
  };

  const save = async (data: TransactionPayload) => {
    setSaving(true);
    setFormError(null);
    try {
      await transactionApi.create(data as Parameters<typeof transactionApi.create>[0]);
      // Move to the month of the new transaction, so it is on screen
      const [year, month] = data.date!.split('-').map(Number);
      setPeriod(month, year);
      setVersion((n) => n + 1);
      closeForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save the transaction');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        label="Financial overview"
        title="Overview"
        caption={monthLabel(periodMonth, periodYear)}
        actions={<MonthPicker month={periodMonth} year={periodYear} onChange={setPeriod} />}
      />
      {/* A new month starts empty, so one month's figures never show under another's name */}
      <OverviewContent
        key={`${periodYear}-${periodMonth}`}
        month={periodMonth}
        year={periodYear}
        version={version}
        onAdd={() => setFormOpen(true)}
      />
      <TransactionForm isOpen={formOpen} onClose={closeForm} onSubmit={save} isLoading={saving} error={formError} />
    </>
  );
}
