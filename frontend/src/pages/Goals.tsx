import { FormEvent, useCallback, useState } from 'react';
import { LessonLink } from '../components/learn/LessonLink';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmButton } from '../components/ui/ConfirmButton';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Field } from '../components/ui/Field';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { captionClass, PageSkeleton } from '../components/ui/Panel';
import { ProgressBar } from '../components/ui/ProgressBar';
import { Select } from '../components/ui/Select';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { goalApi } from '../services/api';
import { formatDate, formatINR, formatINRExact, todayIST } from '../utils/format';
import type { Goal } from '../types';

const ICONS = [
  ['🎯', 'Target'], ['🛡', 'Safety net'], ['✈', 'Travel'], ['💻', 'Computer'], ['🏠', 'Home'],
  ['🚗', 'Vehicle'], ['🎓', 'Education'], ['💍', 'Wedding'], ['📈', 'Investing'], ['🎁', 'Gift'],
];

const STATUS = {
  done: { label: 'Reached', tone: 'income' },
  on_track: { label: 'On track', tone: 'savings' },
  behind: { label: 'Behind', tone: 'warning' },
  overdue: { label: 'Past date', tone: 'critical' },
} as const;

function advice(goal: Goal): string {
  if (goal.status === 'done') return 'Fully saved. Nothing more is needed.';
  if (goal.status === 'overdue') return `${formatINR(goal.remaining)} short, and the date has passed. Pick a new date.`;
  const need = `${formatINR(goal.monthly_needed!)} a month needed to finish on time`;
  return Number(goal.monthly_contribution) === 0
    ? `${need}. No monthly contribution is planned.`
    : `${need}. You plan ${formatINR(goal.monthly_contribution)}.`;
}

function GoalForm({ goal, onClose, onSaved }: { goal: Goal | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(goal?.name ?? '');
  const [icon, setIcon] = useState(goal?.icon ?? ICONS[0][0]);
  const [target, setTarget] = useState(goal ? Number(goal.target_amount).toFixed(2) : '');
  const [date, setDate] = useState(goal?.target_date ?? '');
  const [monthly, setMonthly] = useState(goal ? Number(goal.monthly_contribution).toFixed(2) : '');
  const [errors, setErrors] = useState<{ name?: string; target?: string; date?: string; monthly?: string }>({});
  const { saving, error, run } = useSave();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const money = /^\d+(\.\d{1,2}0*)?$/;
    const found: typeof errors = {};
    if (!name.trim()) found.name = 'Name is required';
    if (!money.test(target) || Number(target) <= 0) found.target = 'Enter an amount greater than 0';
    if (!/^(20\d\d|2100)-/.test(date)) found.date = 'Pick a date from 2000 to 2100';
    if (monthly && !money.test(monthly)) found.monthly = 'Enter 0 or more, with at most 2 decimals';
    setErrors(found);
    if (Object.keys(found).length) return;
    const data = { name: name.trim(), icon, target_amount: target, target_date: date, monthly_contribution: monthly || '0' };
    run(() => (goal ? goalApi.update(goal.id, data) : goalApi.create(data)), onSaved);
  };

  return (
    <Modal isOpen onClose={onClose} title={goal ? 'Edit goal' : 'New goal'}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <Select label="Icon" value={icon} onChange={(e) => setIcon(e.target.value)}>
          {ICONS.map(([value, label]) => (
            <option key={value} value={value}>
              {value} {label}
            </option>
          ))}
        </Select>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Target amount (₹)" type="number" step="0.01" min="0.01" value={target} onChange={(e) => setTarget(e.target.value)} error={errors.target} />
          <Field label="Target date" type="date" min="2000-01-01" max="2100-12-31" value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} />
        </div>
        <Field label="Planned monthly contribution (₹)" type="number" step="0.01" min="0" value={monthly} onChange={(e) => setMonthly(e.target.value)} error={errors.monthly} />
        {error && <p role="alert" className="text-sm text-critical">{error}</p>}
        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <Button variant="surface" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Save goal</Button>
        </div>
      </form>
    </Modal>
  );
}

// Add money to a goal or take it back, with the history underneath
function MoneyForm({ goal, onClose, onSaved }: { goal: Goal; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<'add' | 'withdraw'>('add');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIST());
  const [problem, setProblem] = useState<string | null>(null);
  const { saving, error, run } = useSave();
  const load = useCallback(() => goalApi.contributions(goal.id), [goal.id]);
  const history = useLoad(load);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!(Number(amount) > 0)) return setProblem('Amount must be greater than 0');
    setProblem(null);
    run(() => goalApi.contribute(goal.id, { amount: kind === 'add' ? amount : `-${amount}`, date }), onSaved);
  };

  return (
    <Modal isOpen onClose={onClose} title={goal.name}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Select label="What" value={kind} onChange={(e) => setKind(e.target.value as 'add' | 'withdraw')}>
          <option value="add">Set money aside</option>
          <option value="withdraw">Withdraw</option>
        </Select>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (₹)" type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Field label="Date" type="date" max={todayIST()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <p className="text-sm text-ink-2">This is money set aside, not an expense.</p>
        {(problem || error) && <p role="alert" className="text-sm text-critical">{problem || error}</p>}
        <div className="flex justify-end gap-3">
          <Button variant="surface" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>{kind === 'add' ? 'Add' : 'Withdraw'}</Button>
        </div>
      </form>
      <div className="mt-4 border-t border-line pt-3">
        <h3 className={captionClass}>History</h3>
        {history.error ? (
          <p role="alert" className="mt-2 text-sm text-critical">{history.error}</p>
        ) : history.data?.length === 0 ? (
          <p className="mt-2 text-sm text-ink-2">Nothing set aside yet.</p>
        ) : (
          <ul className="mt-2 max-h-40 divide-y divide-line overflow-y-auto">
            {history.data?.map((c) => (
              <li key={c.id} className="flex justify-between gap-3 py-2 font-mono text-xs">
                <span className="text-ink-2">{[formatDate(c.date), c.note].filter(Boolean).join(' · ')}</span>
                <span className={Number(c.amount) < 0 ? 'text-expense' : 'text-savings'}>
                  {Number(c.amount) > 0 ? '+' : ''}
                  {formatINRExact(c.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

export function Goals() {
  const load = useCallback(() => goalApi.list(), []);
  const { data, error, reload } = useLoad(load);
  const [editing, setEditing] = useState<Goal | 'new' | null>(null);
  const [money, setMoney] = useState<Goal | null>(null);
  const action = useSave();

  const changed = () => {
    setEditing(null);
    setMoney(null);
    reload();
  };

  const goals = data?.goals ?? [];

  return (
    <>
      <PageHeader
        label="Planning"
        title="Goals"
        caption={data && goals.length > 0 ? `${formatINR(data.total_saved)} set aside of ${formatINR(data.total_target)}` : undefined}
        actions={goals.length > 0 && <Button onClick={() => setEditing('new')}>+ New goal</Button>}
      />

      <div className="-mt-4 mb-6">
        <LessonLink slug="emergency-fund">Your emergency fund</LessonLink>
      </div>

      {action.error && <p role="alert" className="mb-4 text-sm text-critical">{action.error}</p>}

      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data ? (
        <PageSkeleton />
      ) : goals.length === 0 ? (
        <EmptyState
          title="No goals yet"
          message="Name what you are saving for, how much and by when."
          action={<Button onClick={() => setEditing('new')}>Add your first goal</Button>}
        />
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {goals.map((goal) => (
            <li key={goal.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-surface p-5">
              <div className="flex items-start gap-3">
                <span aria-hidden="true" className="text-2xl">{goal.icon}</span>
                <div className="min-w-0 flex-1">
                  <h2 className="break-words font-display text-base font-semibold text-ink">{goal.name}</h2>
                  <p className={captionClass}>By {formatDate(goal.target_date)}</p>
                </div>
                <Badge tone={STATUS[goal.status].tone}>{STATUS[goal.status].label}</Badge>
              </div>
              <p className="font-mono text-sm text-ink-2">
                <span className="text-xl font-semibold text-savings">{formatINR(goal.saved)}</span> of {formatINR(goal.target_amount)}
              </p>
              <ProgressBar value={Number(goal.percent)} tone="savings" label={`${goal.name} progress`} />
              <p className="text-sm text-ink-2">
                {goal.percent}% saved. {advice(goal)}
              </p>
              <div className="mt-auto flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setMoney(goal)} aria-label={`Add or withdraw money, ${goal.name}`}>Add / withdraw</Button>
                <Button variant="surface" size="sm" onClick={() => setEditing(goal)} aria-label={`Edit ${goal.name}`}>Edit</Button>
                <ConfirmButton label="Delete" name={goal.name} disabled={action.saving} onConfirm={() => action.run(() => goalApi.delete(goal.id), changed)} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && <GoalForm goal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={changed} />}
      {money && <MoneyForm goal={money} onClose={() => setMoney(null)} onSaved={changed} />}
    </>
  );
}
