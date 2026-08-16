import { motion } from 'framer-motion';
import { formatINR, formatPercent } from '../../utils/format';
import { BUDGET_STATUS_COLORS, BUDGET_STATUS_LABELS } from '../../utils/chartColors';

interface BudgetProgressItem {
  category_id: string;
  category_name?: string;
  monthly_limit: string;
  spent: string;
  status: 'on_track' | 'warning' | 'over';
}

interface BudgetProgressProps {
  budgets: BudgetProgressItem[];
  className?: string;
}

function getProgressColor(status: string) {
  return BUDGET_STATUS_COLORS[status as keyof typeof BUDGET_STATUS_COLORS] || BUDGET_STATUS_COLORS.on_track;
}

function getStatusLabel(status: string) {
  return BUDGET_STATUS_LABELS[status as keyof typeof BUDGET_STATUS_LABELS] || status;
}

export function BudgetProgress({ budgets, className = '' }: BudgetProgressProps) {
  if (!budgets || budgets.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className={`h-64 flex items-center justify-center bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 ${className}`}
      >
        <p className="text-gray-500 dark:text-gray-400">No budgets set for this period</p>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className={`bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700 ${className}`}
    >
      <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Budget Progress</h3>
      <div className="space-y-4">
        {budgets.map((budget, index) => {
          const spent = parseFloat(budget.spent);
          const limit = parseFloat(budget.monthly_limit);
          const progress = limit > 0 ? Math.min((spent / limit) * 100, 100) : 0;
          const remaining = limit - spent;
          const color = getProgressColor(budget.status);

          return (
            <motion.div
              key={budget.category_id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1, duration: 0.3 }}
              className="space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    {budget.category_name || budget.category_id}
                  </span>
                </div>
                <span className="text-sm font-semibold" style={{ color }}>
                  {getStatusLabel(budget.status)}
                </span>
              </div>
              <div className="relative h-3 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${progress}%` }}
                  transition={{ duration: 0.8, ease: 'easeOut' }}
                  className="h-full rounded-full transition-colors"
                  style={{ backgroundColor: color }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>Spent: {formatINR(spent)}</span>
                <span>Limit: {formatINR(limit)}</span>
                <span className={remaining >= 0 ? 'text-green-500' : 'text-red-500'}>
                  {remaining >= 0 ? `Remaining: ${formatINR(remaining)}` : `Over: ${formatINR(Math.abs(remaining))}`}
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}