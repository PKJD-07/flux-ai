import { useCallback, useState } from 'react';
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
import { formatINR, formatPercent, isBefore, monthLabel, NO_DATA } from '../utils/format';

function signed(value: string): string {
  return `${Number(value) > 0 ? '+' : ''}${formatINR(value)}`;
}

const netColor = (value: string) => (Number(value) < 0 ? 'text-expense' : 'text-savings');

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="min-w-0 rounded-3xl bg-surface p-5">
      <p className={captionClass}>{label}</p>
      <p className="mt-1.5">
        <BigAmount size="1.25rem" className={`tabular-nums font-semibold ${color}`}>{value}</BigAmount>
      </p>
    </div>
  );
}

function CashFlowContent({ month, year }: { month: number; year: number }) {
  const setPeriod = useAppStore((s) => s.setPeriod);
  // Changes after the first save, to load the figures again
  const [version, setVersion] = useState(0);
  const load = useCallback(() => dashboardApi.cashFlow(month, year), [month, year, version]);
  const { data, error, stale, reload } = useLoad(load);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  // After the first save, the old answer still says there is nothing
  if (!data || (stale && !data.has_transactions)) return <PageSkeleton />;
  if (!data.has_transactions) {
    return (
      <FirstTransaction
        message="Money coming in and going out appears here once you record it."
        onSaved={(m, y) => (m === month && y === year ? setVersion((n) => n + 1) : setPeriod(m, y))}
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
        <BigAmount size="clamp(28px,6vw,48px)" className={`font-semibold ${netColor(latest.net)}`}>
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
        {/* On a phone each month is a small block, so long amounts are never cut off */}
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="12-month summary table">
          <table role="table" className="w-full whitespace-nowrap text-right tabular-nums text-xs">
            <thead role="rowgroup" className={`max-sm:sr-only ${captionClass}`}>
              <tr role="row">
                <th role="columnheader" scope="col" className="py-2 pr-3 text-left font-normal">Month</th>
                <th role="columnheader" scope="col" className="px-3 py-2 font-normal">Income</th>
                <th role="columnheader" scope="col" className="px-3 py-2 font-normal">Expenses</th>
                <th role="columnheader" scope="col" className="px-3 py-2 font-normal">Net</th>
                <th role="columnheader" scope="col" className="py-2 pl-3 font-normal">Savings rate</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-line">
              {data.months.map((m) => (
                <tr role="row" key={`${m.year}-${m.month}`} className="max-sm:block max-sm:py-2">
                  <th role="rowheader" scope="row" className="py-2.5 pr-3 text-left font-normal text-ink max-sm:block max-sm:py-1">{monthLabel(m.month, m.year)}</th>
                  {isBefore(m, data.first_date) ? (
                    <td role="cell" colSpan={4} className="px-3 text-center text-muted max-sm:block max-sm:px-0 max-sm:py-0.5 max-sm:text-left">{NO_DATA}</td>
                  ) : (
                    <>
                      <td role="cell" data-label="Income" className="px-3 text-income max-sm:flex max-sm:justify-between max-sm:px-0 max-sm:py-0.5 max-sm:before:text-muted max-sm:before:content-[attr(data-label)]">{formatINR(m.income)}</td>
                      <td role="cell" data-label="Expenses" className="px-3 text-expense max-sm:flex max-sm:justify-between max-sm:px-0 max-sm:py-0.5 max-sm:before:text-muted max-sm:before:content-[attr(data-label)]">{formatINR(m.expenses)}</td>
                      <td role="cell" data-label="Net" className={`px-3 ${netColor(m.net)} max-sm:flex max-sm:justify-between max-sm:px-0 max-sm:py-0.5 max-sm:before:text-muted max-sm:before:content-[attr(data-label)]`}>{signed(m.net)}</td>
                      <td role="cell" data-label="Savings rate" className="pl-3 text-ink-2 max-sm:flex max-sm:justify-between max-sm:px-0 max-sm:py-0.5 max-sm:before:text-muted max-sm:before:content-[attr(data-label)]">{m.savings_rate === null ? '—' : formatPercent(m.savings_rate)}</td>
                    </>
                  )}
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
