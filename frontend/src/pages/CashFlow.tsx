import { useCallback } from 'react';
import { FirstTransaction } from '../components/transactions/FirstTransaction';
import { BigAmount } from '../components/ui/BigAmount';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { MonthBars } from '../components/ui/MonthBars';
import { MonthPicker } from '../components/ui/MonthPicker';
import { PageHeader } from '../components/ui/PageHeader';
import { captionClass, PageSkeleton, Panel } from '../components/ui/Panel';
import { useLoad } from '../hooks/useLoad';
import { dashboardApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { formatINR, formatPercent, monthLabel } from '../utils/format';

function signed(value: string): string {
  return `${Number(value) > 0 ? '+' : ''}${formatINR(value)}`;
}

const netColor = (value: string) => (Number(value) < 0 ? 'text-expense' : 'text-savings');

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface p-5">
      <p className={captionClass}>{label}</p>
      <p className="mt-1.5">
        <BigAmount size="1.25rem" className={`font-mono font-semibold ${color}`}>{value}</BigAmount>
      </p>
    </div>
  );
}

function CashFlowContent({ month, year }: { month: number; year: number }) {
  const setPeriod = useAppStore((s) => s.setPeriod);
  const load = useCallback(() => dashboardApi.cashFlow(month, year), [month, year]);
  const { data, error, reload } = useLoad(load);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageSkeleton />;
  if (!data.has_transactions) {
    return (
      <FirstTransaction
        message="Money coming in and going out appears here once you record it."
        onSaved={(m, y) => (m === month && y === year ? reload() : setPeriod(m, y))}
      />
    );
  }

  const latest = data.months[data.months.length - 1];
  const first = data.months[0];
  const range = `${monthLabel(first.month, first.year)} – ${monthLabel(latest.month, latest.year)}`;
  if (data.months.every((m) => Number(m.income) === 0 && Number(m.expenses) === 0)) {
    return <EmptyState title="Nothing in these 12 months" message={`Nothing is recorded from ${range}.`} />;
  }

  return (
    <div className="space-y-5">
      <div>
        <BigAmount size="clamp(28px,6vw,48px)" className={`font-display font-bold ${netColor(latest.net)}`}>
          {signed(latest.net)}
        </BigAmount>
        <p className={captionClass}>Net · {monthLabel(month, year)}</p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Stat label="Income" value={formatINR(latest.income)} color="text-income" />
        <Stat label="Expenses" value={formatINR(latest.expenses)} color="text-expense" />
        <Stat label="Net flow" value={signed(latest.net)} color={netColor(latest.net)} />
      </div>

      <Panel title="Monthly income vs expenses" note={range}>
        <MonthBars
          height={180}
          since={data.first_date}
          months={data.months.map((m) => ({
            year: m.year,
            month: m.month,
            bars: [
              { label: 'Income', value: m.income, tone: 'income' as const },
              { label: 'Expenses', value: m.expenses, tone: 'expense' as const },
              { label: 'Net', value: m.net, tone: Number(m.net) < 0 ? ('expense' as const) : ('savings' as const) },
            ],
          }))}
        />
        <div className="mt-3 flex gap-4" aria-hidden="true">
          {[['bg-income', 'Income'], ['bg-expense', 'Expenses'], ['bg-savings', 'Net']].map(([color, label]) => (
            <span key={label} className={`flex items-center gap-1.5 ${captionClass}`}>
              <span className={`h-2 w-2 rounded-full ${color}`} /> {label}
            </span>
          ))}
        </div>
      </Panel>

      <div className="grid gap-3 md:grid-cols-3">
        <Stat label="12-month inflow" value={formatINR(data.totals.income)} color="text-income" />
        <Stat label="12-month outflow" value={formatINR(data.totals.expenses)} color="text-expense" />
        <Stat label="12-month net" value={signed(data.totals.net)} color={netColor(data.totals.net)} />
      </div>

      <Panel title="12-month summary">
        {/* The table scrolls inside its box on a phone, not the whole page */}
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="12-month summary table">
          <table className="w-full whitespace-nowrap text-right font-mono text-xs">
            <thead className={captionClass}>
              <tr>
                <th scope="col" className="py-2 pr-3 text-left font-normal">Month</th>
                <th scope="col" className="px-3 py-2 font-normal">Income</th>
                <th scope="col" className="px-3 py-2 font-normal">Expenses</th>
                <th scope="col" className="px-3 py-2 font-normal">Net</th>
                <th scope="col" className="py-2 pl-3 font-normal">Savings rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.months.map((m) => (
                <tr key={`${m.year}-${m.month}`}>
                  <th scope="row" className="py-2.5 pr-3 text-left font-normal text-ink">{monthLabel(m.month, m.year)}</th>
                  <td className="px-3 text-income">{formatINR(m.income)}</td>
                  <td className="px-3 text-expense">{formatINR(m.expenses)}</td>
                  <td className={`px-3 ${netColor(m.net)}`}>{signed(m.net)}</td>
                  <td className="pl-3 text-ink-2">{m.savings_rate === null ? '—' : formatPercent(m.savings_rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

export function CashFlow() {
  const { periodMonth, periodYear, setPeriod } = useAppStore();

  return (
    <>
      <PageHeader
        label="Cash flow analysis"
        title="Cash flow"
        actions={<MonthPicker month={periodMonth} year={periodYear} onChange={setPeriod} />}
      />
      <CashFlowContent key={`${periodYear}-${periodMonth}`} month={periodMonth} year={periodYear} />
    </>
  );
}
