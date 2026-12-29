import { FormEvent, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { LessonLink } from '../components/learn/LessonLink';
import { FirstTransaction } from '../components/transactions/FirstTransaction';
import { BigAmount } from '../components/ui/BigAmount';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/ErrorState';
import { Field } from '../components/ui/Field';
import { MonthBars } from '../components/ui/MonthBars';
import { MonthPicker } from '../components/ui/MonthPicker';
import { PageHeader } from '../components/ui/PageHeader';
import { captionClass, PageSkeleton, Panel } from '../components/ui/Panel';
import { ProgressBar } from '../components/ui/ProgressBar';
import { useLoad } from '../hooks/useLoad';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { useSave } from '../hooks/useSave';
import { dashboardApi, goalApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { formatDate, formatINR, formatPercent, monthLabel } from '../utils/format';
import type { Goal } from '../types';

function RateRing({ rate }: { rate: string | null }) {
  const around = 2 * Math.PI * 48;
  const share = Math.min(Math.max(Number(rate ?? 0), 0), 1);
  return (
    <div className="relative h-[120px] w-[120px] shrink-0">
      <svg width="120" height="120" className="-rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r="48" fill="none" strokeWidth="8" className="stroke-surface-hi" />
        <circle cx="60" cy="60" r="48" fill="none" strokeWidth="8" className="stroke-savings" strokeDasharray={`${share * around} ${around}`} />
      </svg>
      <p className="absolute inset-0 flex items-center justify-center tabular-nums text-lg font-semibold text-ink">
        {rate === null ? '—' : formatPercent(rate)}
      </p>
    </div>
  );
}

// The fields of one goal, edited where the row was
function GoalEditor({ goal, onClose, onSaved }: { goal: Goal; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState({
    name: goal.name,
    saved: Number(goal.saved).toFixed(2),
    target_amount: Number(goal.target_amount).toFixed(2),
    target_date: goal.target_date,
    monthly_contribution: Number(goal.monthly_contribution).toFixed(2),
  });
  const [problem, setProblem] = useState<string | null>(null);
  const { saving, error, run } = useSave();
  const set = (changes: Partial<typeof draft>) => setDraft({ ...draft, ...changes });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const money = /^\d+(\.\d{1,2}0*)?$/;
    if (!draft.name.trim()) return setProblem('Name is required');
    if (![draft.saved, draft.target_amount, draft.monthly_contribution].every((v) => money.test(v)) || Number(draft.target_amount) <= 0) {
      return setProblem('Amounts need at most 2 decimals, and the target must be above 0');
    }
    if (!/^(20\d\d|2100)-/.test(draft.target_date)) return setProblem('Pick a date from 2000 to 2100');
    setProblem(null);
    // Only a changed saved amount is sent, so an untouched one adds no history
    const { saved, ...fields } = draft;
    run(() => goalApi.update(goal.id, { ...fields, ...(Number(saved) !== Number(goal.saved) ? { saved } : {}) }), onSaved);
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      noValidate
      className="space-y-3 rounded-2xl bg-surface-el p-3"
    >
      <Field label="Goal name" autoFocus maxLength={100} value={draft.name} onChange={(e) => set({ name: e.target.value })} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Saved (₹)" type="number" step="0.01" min="0" value={draft.saved} onChange={(e) => set({ saved: e.target.value })} />
        <Field label="Target (₹)" type="number" step="0.01" min="0.01" value={draft.target_amount} onChange={(e) => set({ target_amount: e.target.value })} />
        <Field label="Target date" type="date" value={draft.target_date} onChange={(e) => set({ target_date: e.target.value })} />
        <Field label="Monthly (₹)" type="number" step="0.01" min="0" value={draft.monthly_contribution} onChange={(e) => set({ monthly_contribution: e.target.value })} />
      </div>
      {(problem || error) && <p role="alert" className="text-sm text-critical">{problem || error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={saving}>Save</Button>
        <Button variant="surface" size="sm" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

function SavingsGoals() {
  const load = useCallback(() => goalApi.list(), []);
  const { data, error, reload } = useLoad(load);
  const [editingId, setEditingId] = useState<string | null>(null);
  const rowRef = useReturnFocus(editingId);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageSkeleton />;

  return (
    <Panel
      title="Goals contributing to savings"
      note={data.goals.length ? `${formatINR(data.total_saved)} set aside of ${formatINR(data.total_target)}` : undefined}
    >
      {data.goals.length === 0 ? (
        <p className="text-sm text-ink-2">
          No goals yet. <Link to="/goals" className="text-accent underline">Add your first goal</Link>.
        </p>
      ) : (
        <ul className="space-y-2">
          {data.goals.map((goal) => (
            <li key={goal.id}>
              {editingId === goal.id ? (
                <GoalEditor
                  goal={goal}
                  onClose={() => setEditingId(null)}
                  onSaved={() => {
                    setEditingId(null);
                    reload();
                  }}
                />
              ) : (
                <button
                  ref={rowRef(goal.id)}
                  type="button"
                  className="w-full rounded-2xl p-2 text-left transition-colors hover:bg-surface-hi disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
                  // One at a time, so typed changes are never thrown away
                  disabled={editingId !== null}
                  onClick={() => setEditingId(goal.id)}
                  aria-label={`Edit goal ${goal.name}, ${formatINR(goal.saved)} of ${formatINR(goal.target_amount)}`}
                >
                  <span className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm text-ink">
                      <span aria-hidden="true">{goal.icon}</span> {goal.name}
                    </span>
                    <span className="tabular-nums text-xs text-ink-2">{goal.percent}%</span>
                  </span>
                  <span className={`mb-2 block ${captionClass}`}>
                    {formatINR(goal.saved)} of {formatINR(goal.target_amount)} · by {formatDate(goal.target_date)}
                  </span>
                  <ProgressBar value={Number(goal.percent)} tone="savings" label={`${goal.name} progress`} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function SavingsContent({ month, year }: { month: number; year: number }) {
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
      <div className="space-y-5">
        <FirstTransaction
          message="Savings are what is left of your income after your expenses."
          onSaved={(m, y) => (m === month && y === year ? setVersion((n) => n + 1) : setPeriod(m, y))}
        />
        <SavingsGoals />
      </div>
    );
  }

  const latest = data.months[data.months.length - 1];
  const period = monthLabel(month, year);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-6 rounded-3xl bg-surface p-6">
        <RateRing rate={latest.savings_rate} />
        {/* Takes the rest of the row, or a row of its own when that is too narrow for the figure */}
        <div className="min-w-0 flex-1 basis-56">
          <p className={captionClass}>Saved in {period}</p>
          <BigAmount size="clamp(28px,6vw,48px)" className={`font-semibold ${Number(latest.net) < 0 ? 'text-expense' : 'text-savings'}`}>
            {formatINR(latest.net)}
          </BigAmount>
          <p className={captionClass}>
            {latest.savings_rate === null
              ? 'No income recorded, so there is no savings rate'
              : `${formatPercent(latest.savings_rate)} of ${formatINR(latest.income)} income`}
          </p>
          {latest.savings_rate !== null && <LessonLink slug="50-30-20-budget">The 50/30/20 budget</LessonLink>}
        </div>
      </div>

      {data.net_range && (
        <Panel title="Savings trend" note="12 months">
          <MonthBars
            since={data.first_date}
            months={data.months.map((m) => ({
              year: m.year,
              month: m.month,
              bars: [{ label: 'Saved', value: m.net, tone: Number(m.net) < 0 ? ('expense' as const) : ('savings' as const) }],
            }))}
          />
          <dl className={`mt-4 flex flex-wrap justify-between gap-3 ${captionClass}`}>
            {([['Lowest', data.net_range.min], ['Average', data.net_range.average], ['Highest', data.net_range.max]] as const).map(
              ([label, value]) => (
                <div key={label} className="flex gap-2">
                  <dt>{label}</dt>
                  <dd className="text-ink">{formatINR(value)}</dd>
                </div>
              ),
            )}
          </dl>
        </Panel>
      )}

      <SavingsGoals />
    </div>
  );
}

export function Savings() {
  const { periodMonth, periodYear, setPeriod } = useAppStore();

  return (
    <>
      <PageHeader
        label="Finances"
        title="Savings"
        actions={<MonthPicker month={periodMonth} year={periodYear} onChange={setPeriod} />}
      />
      <SavingsContent key={`${periodYear}-${periodMonth}`} month={periodMonth} year={periodYear} />
    </>
  );
}
