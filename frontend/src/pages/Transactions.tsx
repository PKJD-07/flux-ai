import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { TransactionForm, type TransactionPayload } from '../components/transactions/TransactionForm';
import { TransactionList } from '../components/transactions/TransactionList';
import { TransactionFilters, type DateRange } from '../components/transactions/TransactionFilters';
import { TrashView } from '../components/transactions/TrashView';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { Skeleton } from '../components/ui/Skeleton';
import { useLoad } from '../hooks/useLoad';
import { categoryApi, downloadTransactionsCsv, transactionApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { formatINR, monthLabel, monthRange } from '../utils/format';
import type { Category, Transaction, TransactionFilters as Filters } from '../types';

const PAGE_SIZE = 20;
const NO_FILTERS: Filters = { sort: 'date' };

export function Transactions() {
  const { periodMonth, periodYear, setPeriod } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();

  // Includes deleted categories, so old transactions keep their names
  const [categories, setCategories] = useState<Category[]>([]);
  const [showTrash, setShowTrash] = useState(false);
  const [range, setRange] = useState<DateRange>('month');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState(''); // what is searched, once typing pauses
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    categoryApi.list(true).then(
      (res) => setCategories(res.data),
      (err) => setActionError(err.message),
    );
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Arriving from "recent activity" on Overview opens that transaction
  useEffect(() => {
    const edit = (location.state as { edit?: Transaction } | null)?.edit;
    if (!edit) return;
    setEditing(edit);
    setFormOpen(true);
    navigate(location.pathname, { replace: true, state: null }); // so a reload does not reopen it
  }, [location, navigate]);

  const load = useCallback(
    () =>
      transactionApi.list({
        ...filters,
        ...(range === 'month' ? monthRange(periodMonth, periodYear) : {}),
        q: query || undefined,
        page,
        page_size: PAGE_SIZE,
      }),
    [filters, range, periodMonth, periodYear, query, page],
  );
  const { data, error, stale, reload } = useLoad(load);

  // Step back if the last row on this page has gone
  useEffect(() => {
    if (data && !stale && data.rows.length === 0 && data.total > 0 && page > 1) setPage(page - 1);
  }, [data, stale, page]);

  const changeFilters = (changes: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...changes }));
    setPage(1);
  };

  const clearFilters = () => {
    setFilters(NO_FILTERS);
    setSearch('');
    setQuery('');
    setPage(1);
  };

  const hasFilters = Boolean(search) || Object.entries(filters).some(([key, value]) => key !== 'sort' && value !== undefined);

  const openForm = (tx: Transaction | null) => {
    setEditing(tx);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setFormError(null);
  };

  const save = async (payload: TransactionPayload) => {
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await transactionApi.update(editing.id, payload as Partial<Transaction>);
      } else {
        await transactionApi.create(payload as Parameters<typeof transactionApi.create>[0]);
        // Show the new transaction: drop the filters and, unless all dates are listed, go to its month
        clearFilters();
        if (range !== 'all') {
          const [year, month] = payload.date!.split('-').map(Number);
          setPeriod(month, year);
          setRange('month');
        }
      }
      closeForm();
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save the transaction');
    } finally {
      setSaving(false);
    }
  };

  const run = async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'That did not work');
    }
  };

  const toggleTrash = () => {
    setShowTrash(!showTrash);
    setActionError(null);
    reload(); // rows restored in the trash belong in the list again
  };

  const isNewUser = data?.has_any === false;
  const period = monthLabel(periodMonth, periodYear);

  const caption = showTrash
    ? 'Deleted transactions'
    : data && !isNewUser && !stale && !error
      ? `${data.total} ${data.total === 1 ? 'transaction' : 'transactions'} · Income ${formatINR(data.income_total)} · Expenses ${formatINR(data.expense_total)}`
      : undefined;

  return (
    <>
      <PageHeader
        label="Tools"
        title="Transactions"
        caption={caption}
        actions={
          <div className="flex flex-wrap gap-2">
            {!showTrash && !isNewUser && (
              <Button variant="surface" onClick={() => run(downloadTransactionsCsv)} title="Export all transactions as CSV">
                Export
              </Button>
            )}
            {!showTrash && (
              <Button variant="surface" onClick={() => navigate('/settings', { state: { tab: 'import-export' } })} title="Import CSV">
                Import
              </Button>
            )}
            <Button variant="surface" onClick={toggleTrash}>
              {showTrash ? 'Back to list' : 'Trash'}
            </Button>
            {!showTrash && !isNewUser && <Button onClick={() => openForm(null)}>+ Add</Button>}
          </div>
        }
      />

      {actionError && <p role="alert" className="mb-4 text-sm text-critical">{actionError}</p>}

      {showTrash ? (
        <TrashView categories={categories} />
      ) : isNewUser ? (
        <EmptyState
          title="No transactions yet"
          message="Record what you earn and spend to see where your money goes."
          action={<Button onClick={() => openForm(null)}>Add your first transaction</Button>}
        />
      ) : (
        <div className="space-y-4">
          <TransactionFilters
            categories={categories}
            search={search}
            onSearch={setSearch}
            range={range}
            onRange={(next) => {
              setRange(next);
              changeFilters({ date_from: undefined, date_to: undefined });
            }}
            month={periodMonth}
            year={periodYear}
            onMonth={(month, year) => {
              setPeriod(month, year);
              setPage(1);
            }}
            filters={filters}
            onChange={changeFilters}
            hasFilters={hasFilters}
            onClear={clearFilters}
          />

          {error ? (
            <ErrorState message={error} onRetry={reload} />
          ) : !data || (stale && data.rows.length === 0) ? (
            <div className="space-y-2" role="status" aria-label="Loading">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : data.rows.length === 0 ? (
            <EmptyState
              title={hasFilters ? 'No transactions match' : range === 'month' ? `Nothing in ${period}` : 'No transactions found'}
              action={
                hasFilters ? (
                  <Button variant="surface" onClick={clearFilters}>Clear filters</Button>
                ) : range !== 'all' ? (
                  <Button variant="surface" onClick={() => setRange('all')}>Show all dates</Button>
                ) : undefined
              }
            />
          ) : (
            <div className={`space-y-4 transition-opacity ${stale ? 'opacity-50' : ''}`} aria-busy={stale}>
              <TransactionList
                transactions={data.rows}
                categories={categories}
                onEdit={openForm}
                onDelete={(id) => run(() => transactionApi.delete(id))}
              />
              <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
            </div>
          )}
        </div>
      )}

      <TransactionForm isOpen={formOpen} onClose={closeForm} onSubmit={save} initialData={editing} isLoading={saving} error={formError} />
    </>
  );
}
