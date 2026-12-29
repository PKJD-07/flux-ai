import { useCallback, useState } from 'react';
import { useReturnFocus } from '../../hooks/useReturnFocus';
import { TransactionForm, type TransactionPayload } from './TransactionForm';
import { ErrorState } from '../ui/ErrorState';
import { captionClass } from '../ui/Panel';
import { Pagination } from '../ui/Pagination';
import { Skeleton } from '../ui/Skeleton';
import { useLoad } from '../../hooks/useLoad';
import { transactionApi } from '../../services/api';
import { formatDate, formatINRExact } from '../../utils/format';
import type { Transaction, TransactionFilters } from '../../types';

interface Props {
  filters: TransactionFilters; // keep it stable with useMemo
  pageSize: number;
  paged?: boolean; // false shows the first page only
  categoryNames: Record<string, string>;
  onChanged: () => void; // so the page totals load again
}

// Transaction rows that turn into the edit form where they are
export function EditableTransactions({ filters, pageSize, paged = false, categoryNames, onChanged }: Props) {
  const [page, setPage] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(
    () => transactionApi.list({ ...filters, page, page_size: pageSize }),
    [filters, page, pageSize],
  );
  const { data, error, stale, reload } = useLoad(load);
  const rowRef = useReturnFocus(editingId);

  const stop = () => {
    setEditingId(null);
    setFormError(null);
  };

  const save = async (tx: Transaction, payload: TransactionPayload) => {
    setSaving(true);
    setFormError(null);
    try {
      await transactionApi.update(tx.id, payload as Partial<Transaction>);
      stop();
      reload();
      onChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save the transaction');
    } finally {
      setSaving(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) {
    return (
      <div className="space-y-2" role="status" aria-label="Loading">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }
  if (data.rows.length === 0) return <p className="text-sm text-ink-2">No transactions here.</p>;

  return (
    <div className={`space-y-3 ${stale ? 'opacity-50' : ''}`}>
      <ul className="divide-y divide-line">
        {data.rows.map((tx) => (
          <li key={tx.id}>
            {editingId === tx.id ? (
              <div className="rounded-2xl bg-surface-el p-4">
                <TransactionForm
                  inline
                  isOpen
                  onClose={stop}
                  onSubmit={(payload) => save(tx, payload)}
                  initialData={tx}
                  isLoading={saving}
                  error={formError}
                />
              </div>
            ) : (
              <button
                ref={rowRef(tx.id)}
                type="button"
                className="flex w-full items-center justify-between gap-4 rounded-xl px-2 py-3.5 text-left transition-colors hover:bg-surface-hi disabled:cursor-default disabled:hover:bg-transparent"
                // One at a time, so typed changes are never thrown away
                disabled={editingId !== null}
                onClick={() => setEditingId(tx.id)}
                aria-label={`Edit ${tx.description || categoryNames[tx.category_id] || 'transaction'}, ${formatINRExact(tx.amount)}, ${formatDate(tx.date)}`}
              >
                <span className="min-w-0">
                  <span className="block break-words text-sm text-ink">{tx.description || categoryNames[tx.category_id]}</span>
                  <span className={`mt-0.5 block ${captionClass}`}>
                    {[formatDate(tx.date), categoryNames[tx.category_id], tx.payment_method].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className={`whitespace-nowrap text-base font-semibold tabular-nums ${tx.type === 'income' ? 'text-income' : 'text-expense'}`}>
                  {tx.type === 'income' ? '+' : '-'}
                  {formatINRExact(tx.amount)}
                </span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {paged && <Pagination page={page} pageSize={pageSize} total={data.total} onChange={setPage} />}
    </div>
  );
}
