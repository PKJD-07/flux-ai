import { useState } from 'react';
import { Badge } from '../ui/Badge';
import { formatDate, formatINRExact } from '../../utils/format';
import type { Transaction, Category } from '../../types';

interface TransactionListProps {
  transactions: Transaction[];
  categories: Category[];
  onEdit?: (transaction: Transaction) => void;
  onDelete: (id: string) => void;
  onRestore?: (id: string) => void; // given for rows in the trash
}

function categoryName(categories: Category[], categoryId: string): string {
  const cat = categories.find((c) => c.id === categoryId);
  if (!cat) return 'Unknown';
  const parent = cat.parent_category_id ? categories.find((c) => c.id === cat.parent_category_id) : null;
  return parent ? `${parent.name} / ${cat.name}` : cat.name;
}

const actionClass =
  'rounded border border-line-em px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-2 transition-colors hover:bg-surface-hi hover:text-ink';

export function TransactionList({ transactions, categories, onEdit, onDelete, onRestore }: TransactionListProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const inTrash = Boolean(onRestore);

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {transactions.map((tx) => {
        const name = tx.description || categoryName(categories, tx.category_id);
        const confirming = confirmId === tx.id;
        // A transaction in the trash is gone for good, so that one has its own dialog
        const handleDelete = () => {
          if (inTrash || confirming) {
            setConfirmId(null);
            onDelete(tx.id);
          } else {
            setConfirmId(tx.id);
          }
        };

        return (
          // On phones: description and amount, then everything else on a second line
          <li key={tx.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:flex-nowrap md:px-5">
            <div className="min-w-0 flex-1 md:order-2">
              <p className="flex items-center gap-2">
                <span className="truncate text-sm text-ink">{name}</span>
                {tx.is_recurring && <Badge tone="accent">Recurring</Badge>}
              </p>
              {tx.notes && <p className="break-words text-xs text-muted">{tx.notes}</p>}
            </div>
            <span
              className={`whitespace-nowrap font-mono text-sm tabular-nums md:order-5 md:w-36 md:text-right ${
                tx.type === 'income' ? 'text-income' : 'text-expense'
              }`}
            >
              {tx.type === 'income' ? '+' : '-'}
              {formatINRExact(tx.amount)}
            </span>
            <div className="flex basis-full items-center gap-3 md:contents">
              {/* Stacked on phones, so every row fits its buttons beside them */}
              <div className="flex min-w-0 flex-col items-start gap-1 md:contents">
              <span className="font-mono text-[11px] text-muted md:order-1 md:w-24 md:shrink-0">{formatDate(tx.date)}</span>
              <span className="md:order-3">
                <Badge>{categoryName(categories, tx.category_id)}</Badge>
              </span>
              <span className={`break-words font-mono text-[11px] text-ink-2 md:order-4 md:w-20 md:text-right ${tx.payment_method ? '' : 'hidden md:block'}`}>
                {tx.payment_method}
              </span>
              </div>
              <span className="ml-auto flex shrink-0 gap-2 md:order-6 md:ml-0">
                {onRestore ? (
                  <button type="button" className={actionClass} onClick={() => onRestore(tx.id)} aria-label={`Restore ${name}`}>
                    Restore
                  </button>
                ) : (
                  <button type="button" className={actionClass} onClick={() => onEdit?.(tx)} aria-label={`Edit ${name}`}>
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  className={`${actionClass} min-w-[84px] ${confirming ? '!border-critical !text-critical' : ''}`}
                  // The second click of a double-click, or a held Enter, must not confirm
                  onClick={(e) => e.detail < 2 && handleDelete()}
                  onBlur={() => setConfirmId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setConfirmId(null);
                    if (e.repeat) e.preventDefault();
                  }}
                  aria-label={confirming ? `Confirm deleting ${name}` : `Delete ${name}${inTrash ? ' permanently' : ''}`}
                >
                  {confirming ? 'Confirm?' : 'Delete'}
                </button>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
