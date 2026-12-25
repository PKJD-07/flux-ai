import { motion } from 'framer-motion';
import { Edit, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { formatINR } from '../../utils/format';
import { BUDGET_STATUS_LABELS } from '../../utils/chartColors';
import type { BudgetProgress, Category } from '../../types';

interface BudgetCardProps {
  budget: BudgetProgress;
  categories: Category[];
  onEdit: (budget: BudgetProgress) => void;
  onDelete: (id: string) => void;
}

function getCategoryName(categories: Category[], categoryId: string): string {
  const cat = categories.find((c: Category) => c.id === categoryId);
  if (!cat) return 'Unknown';
  const parent = cat.parent_category_id ? categories.find((c: Category) => c.id === cat.parent_category_id) : null;
  return parent ? `${parent.name} / ${cat.name}` : cat.name;
}

function getProgressPercent(spent: string, limit: string): number {
  const spentNum = parseFloat(spent);
  const limitNum = parseFloat(limit);
  if (limitNum === 0) return 0;
  return Math.min((spentNum / limitNum) * 100, 100);
}

function getRemaining(spent: string, limit: string): number {
  return parseFloat(limit) - parseFloat(spent);
}

export function BudgetCard({
  budget,
  categories,
  onEdit,
  onDelete,
}: BudgetCardProps) {
  const categoryName = categories.some((c) => c.id === budget.category_id)
    ? getCategoryName(categories, budget.category_id)
    : budget.category_name;
  const progressPercent = getProgressPercent(budget.spent, budget.monthly_limit);
  const remaining = getRemaining(budget.spent, budget.monthly_limit);
  const isOver = remaining < 0;

  const statusLabel = BUDGET_STATUS_LABELS[budget.status];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3 }}
      className="bg-white dark:bg-gray-800 rounded-xl p-5 border border-gray-200 dark:border-gray-700 hover:shadow-md transition-shadow"
    >
      <div className="flex items-start justify-between mb-4">
        <div className="flex-1 min-w-0">
          <h4 className="font-semibold text-gray-900 dark:text-gray-100 truncate">
            {categoryName}
          </h4>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onEdit(budget)}
            className="text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 p-1.5"
            title="Edit budget"
          >
            <Edit className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onDelete(budget.category_id)}
            className="text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 p-1.5"
            title="Delete budget"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="mb-3">
        <div className="flex items-center justify-between text-sm mb-1">
          <span className="text-gray-500 dark:text-gray-400">Spent</span>
          <span className="font-medium text-gray-900 dark:text-gray-100">
            {formatINR(budget.spent)}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm mb-1">
          <span className="text-gray-500 dark:text-gray-400">Limit</span>
          <span className="font-medium text-gray-900 dark:text-gray-100">
            {formatINR(budget.monthly_limit)}
          </span>
        </div>
        <div className={`flex items-center justify-between text-sm ${isOver ? 'text-red-500' : 'text-green-500'}`}>
          <span className="font-medium">
            {isOver ? 'Over by' : 'Remaining'}
          </span>
          <span className="font-semibold">
            {formatINR(Math.abs(remaining))}
          </span>
        </div>
      </div>

      <div className="mb-3">
        <div className="h-3 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${Math.min(progressPercent, 100)}%` }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
            className={`h-full rounded-full transition-colors ${
              budget.status === 'over' ? 'bg-red-500' :
              budget.status === 'warning' ? 'bg-amber-500' : 'bg-green-500'
            }`}
            style={{ width: `${Math.min(progressPercent, 100)}%` }}
          />
        </div>
        <div className="flex items-center justify-between mt-1 text-xs">
          <span className="text-gray-500 dark:text-gray-400">0%</span>
          <span className={`font-medium ${budget.status === 'over' ? 'text-red-500' : budget.status === 'warning' ? 'text-amber-500' : 'text-green-500'}`}>
            {Math.round(progressPercent)}%
          </span>
          <span className="text-gray-500 dark:text-gray-400">100%</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div
          className={`w-2.5 h-2.5 rounded-full ${
            budget.status === 'over' ? 'bg-red-500' :
            budget.status === 'warning' ? 'bg-amber-500' : 'bg-green-500'
          }`}
        />
        <span
          className={`text-sm font-medium px-2 py-0.5 rounded-full ${
            budget.status === 'over' ? 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300' :
            budget.status === 'warning' ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' :
            'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300'
          }`}
        >
          {statusLabel}
        </span>
      </div>
    </motion.div>
  );
}