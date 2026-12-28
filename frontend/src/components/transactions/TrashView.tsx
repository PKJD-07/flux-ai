import { useCallback, useEffect, useState } from 'react';
import { TransactionList } from './TransactionList';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { Pagination } from '../ui/Pagination';
import { Skeleton } from '../ui/Skeleton';
import { useLoad } from '../../hooks/useLoad';
import { transactionApi } from '../../services/api';
import type { Category } from '../../types';

const PAGE_SIZE = 20;

export function TrashView({ categories }: { categories: Category[] }) {
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const load = useCallback(() => transactionApi.listTrash({ page, page_size: PAGE_SIZE }), [page]);
  const { data, error, stale, reload } = useLoad(load);

  // Step back if the last row on this page has gone
  useEffect(() => {
    if (data && !stale && data.rows.length === 0 && data.total > 0 && page > 1) setPage(page - 1);
  }, [data, stale, page]);

  const run = async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'That did not work');
    }
  };

  const restore = (id: string) => run(() => transactionApi.restore(id));

  const deleteForGood = (id: string) => {
    if (!confirm('Permanently delete this transaction? This cannot be undone. If it started a recurring series, the series ends: upcoming payments are removed and past ones stay as one-off transactions.')) return;
    run(() => transactionApi.deletePermanently(id));
  };

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-4">
      {actionError && <p role="alert" className="text-sm text-critical">{actionError}</p>}
      {data.total === 0 ? (
        <EmptyState title="Trash is empty" message="Deleted transactions appear here." />
      ) : (
        <>
          <p className="text-sm text-ink-2">Items stay in the trash until you delete them permanently.</p>
          <TransactionList transactions={data.rows} categories={categories} onRestore={restore} onDelete={deleteForGood} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}
