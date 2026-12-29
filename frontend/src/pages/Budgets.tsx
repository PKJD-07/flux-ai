import { useCallback, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BudgetForm, type BudgetFormData } from '../components/budgets/BudgetForm';
import { BudgetList } from '../components/budgets/BudgetList';
import { FirstTransaction } from '../components/transactions/FirstTransaction';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { MonthPicker } from '../components/ui/MonthPicker';
import { PageHeader } from '../components/ui/PageHeader';
import { PageSkeleton } from '../components/ui/Panel';
import { useLoad } from '../hooks/useLoad';
import { budgetApi, categoryApi, dashboardApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { BUDGET_STATUS_LABELS } from '../utils/chartColors';
import { monthLabel } from '../utils/format';
import type { BudgetProgress } from '../types';

type Tab = 'all' | BudgetProgress['status'];

const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'on_track', label: BUDGET_STATUS_LABELS.on_track },
  { key: 'warning', label: BUDGET_STATUS_LABELS.warning },
  { key: 'over', label: BUDGET_STATUS_LABELS.over },
];

function BudgetsContent({ month, year }: { month: number; year: number }) {
  const setPeriod = useAppStore((s) => s.setPeriod);
  // Changes after the first save, to load the figures again
  const [version, setVersion] = useState(0);
  const highlightId = (useLocation().state as { budgetId?: string } | null)?.budgetId;
  // The overview answer already has this month's budgets, and whether the user is new
  const load = useCallback(() => dashboardApi.overview(month, year), [month, year, version]);
  const { data, error, stale, reload } = useLoad(load);
  const loadCategories = useCallback(() => categoryApi.list(true), []);
  const categories = useLoad(loadCategories).data ?? [];
  const loadPrevious = useCallback(
    () => budgetApi.list(month === 1 ? 12 : month - 1, month === 1 ? year - 1 : year),
    [month, year],
  );
  // A budget on a deleted category is not copied
  const canCopy = (useLoad(loadPrevious).data ?? []).some((b) =>
    categories.some((c) => c.id === b.category_id && !c.deleted_at),
  );

  const [tab, setTab] = useState<Tab>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BudgetProgress | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const [copying, setCopying] = useState(false);

  const openForm = (budget: BudgetProgress | null) => {
    setEditing(budget);
    setFormError(null);
    setFormOpen(true);
  };

  const save = async (form: BudgetFormData) => {
    setSaving(true);
    setFormError(null);
    try {
      if (editing) await budgetApi.update(editing.id, form.monthly_limit);
      else await budgetApi.create({ ...form, month, year });
      setFormOpen(false);
      setNotice(null);
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save the budget');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (budget: BudgetProgress) => {
    setNotice(null);
    try {
      await budgetApi.delete(budget.id);
      reload();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : 'Failed to delete the budget', bad: true });
    }
  };

  const copy = async () => {
    setCopying(true);
    setNotice(null);
    try {
      const { copied } = (await budgetApi.copyPrevious(month, year)).data;
      setNotice({ text: copied ? `Copied ${copied} from last month.` : 'Nothing to copy from last month.' });
      reload();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : 'Failed to copy budgets', bad: true });
    } finally {
      setCopying(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={reload} />;
  // After the first save, the old answer still says there is nothing
  if (!data || (stale && !data.has_transactions)) return <PageSkeleton />;
  if (!data.has_transactions && data.budgets.length === 0) {
    return (
      <FirstTransaction
        message="Record some spending first, then set a monthly limit for each category."
        onSaved={(m, y) => (m === month && y === year ? setVersion((n) => n + 1) : setPeriod(m, y))}
      />
    );
  }

  const count = (status: BudgetProgress['status']) => data.budgets.filter((b) => b.status === status).length;
  const shown = data.budgets.filter((b) => tab === 'all' || b.status === tab);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="tabular-nums text-xs text-ink-2">
          <span className="text-income">{count('on_track')} safe</span>
          {' · '}
          <span className="text-warning">{count('warning')} warning</span>
          {' · '}
          <span className="text-critical">{count('over')} exceeded</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {canCopy && (
            <Button variant="surface" onClick={copy} loading={copying}>
              Copy last month's budgets
            </Button>
          )}
          <Button onClick={() => openForm(null)}>Add budget</Button>
        </div>
      </div>

      {notice && (
        <p role={notice.bad ? 'alert' : 'status'} className={`text-sm ${notice.bad ? 'text-critical' : 'text-ink-2'}`}>
          {notice.text}
        </p>
      )}

      {data.budgets.length === 0 ? (
        <EmptyState
          title={`No budgets for ${monthLabel(month, year)}`}
          message={canCopy ? "Add a limit for a category, or copy last month's." : 'Add a limit for a category.'}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Show budgets">
            {TABS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
                className={`rounded-full border px-4 py-1.5 text-xs tabular-nums transition-colors ${
                  tab === key ? 'border-transparent bg-accent-soft text-accent' : 'border-transparent text-ink-2 hover:bg-surface-hi'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="text-sm text-ink-2">No budgets in this group.</p>
          ) : (
            <BudgetList
              budgets={shown}
              categories={categories}
              highlightId={highlightId}
              onEdit={openForm}
              onDelete={remove}
            />
          )}
        </>
      )}

      <BudgetForm
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={save}
        initialData={editing}
        categories={categories}
        isLoading={saving}
        error={formError}
        month={month}
        year={year}
      />
    </div>
  );
}

export function Budgets() {
  const { periodMonth, periodYear, setPeriod } = useAppStore();

  return (
    <>
      <PageHeader
        label="Planning"
        title="Budgets"
        caption={monthLabel(periodMonth, periodYear)}
        actions={<MonthPicker month={periodMonth} year={periodYear} onChange={setPeriod} />}
      />
      <BudgetsContent key={`${periodYear}-${periodMonth}`} month={periodMonth} year={periodYear} />
    </>
  );
}
