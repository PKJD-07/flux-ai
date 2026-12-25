import { motion } from 'framer-motion';
import { Trash2, AlertCircle } from 'lucide-react';
import { Button } from '../ui/Button';
import { TransactionList } from './TransactionList';
import type { Transaction, Category } from '../../types';

interface TrashViewProps {
  transactions: Transaction[];
  categories: Category[];
  onRestore: (id: string) => void;
  onPermanentDelete: (id: string) => void;
  isLoading?: boolean;
  totalCount: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

export function TrashView({
  transactions,
  categories,
  onRestore,
  onPermanentDelete,
  isLoading = false,
  totalCount,
  page,
  pageSize,
  onPageChange,
}: TrashViewProps) {
  const totalPages = Math.ceil(totalCount / pageSize);

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="animate-pulse"
          >
            <div className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700" />
          </motion.div>
        ))}
      </div>
    );
  }

  if (!transactions || transactions.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="text-center py-12 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700"
      >
        <Trash2 className="w-16 h-16 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
        <p className="text-gray-500 dark:text-gray-400 text-lg">Trash is empty</p>
        <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">
          Deleted transactions will appear here
        </p>
      </motion.div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
        <div className="flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-amber-500" />
          <div>
            <p className="font-medium text-amber-800 dark:text-amber-300">
              Items stay in the trash until you delete them permanently
            </p>
            <p className="text-sm text-amber-700 dark:text-amber-400">
              Restore or permanently delete items below
            </p>
          </div>
        </div>
      </div>

      <TransactionList
        transactions={transactions}
        categories={categories}
        onEdit={() => {}}
        onDelete={onPermanentDelete}
        onRestore={onRestore}
        onViewReceipt={() => {}}
        isTrash={true}
        isLoading={isLoading}
      />

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
          >
            Previous
          </Button>
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}