import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Plus, ChevronLeft, ChevronRight, Calendar, AlertTriangle, CheckCircle, TrendingUp } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { BudgetForm } from '../components/budgets/BudgetForm';
import { BudgetList } from '../components/budgets/BudgetList';
import { useAppStore } from '../store/useAppStore';
import { budgetApi, categoryApi } from '../services/api';
import type { BudgetProgress, Category } from '../types';
import { formatINR } from '../utils/format';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function Budgets() {
  const { periodMonth, periodYear, setPeriodMonth, setPeriodYear, setCategories } = useAppStore();
  const [budgets, setBudgets] = useState<BudgetProgress[]>([]);
  const [localCategories, setLocalCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetProgress | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await categoryApi.list(true);
      setLocalCategories(res.data);
      setCategories(res.data.filter((c) => !c.deleted_at));
    } catch (err) {
      console.error('Failed to fetch categories:', err);
    }
  }, [setCategories]);

  const fetchBudgets = useCallback(async (month: number, year: number) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await budgetApi.list(month, year);
      setBudgets(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load budgets');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    fetchBudgets(periodMonth, periodYear);
  }, [periodMonth, periodYear, fetchBudgets]);

  const handleCreate = async (data: { category_id: string; monthly_limit: string }) => {
    setFormError(null);
    setFormLoading(true);
    try {
      await budgetApi.create({
        category_id: data.category_id,
        month: periodMonth,
        year: periodYear,
        monthly_limit: data.monthly_limit,
      });
      setFormOpen(false);
      setEditingBudget(null);
      fetchBudgets(periodMonth, periodYear);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create budget');
    } finally {
      setFormLoading(false);
    }
  };

  const handleUpdate = async (data: { category_id: string; monthly_limit: string }) => {
    if (!editingBudget) return;
    setFormError(null);
    setFormLoading(true);
    try {
      // Use the editingBudget's id directly (budget ID, not category_id)
      await budgetApi.update(editingBudget.id, data.monthly_limit);
      setFormOpen(false);
      setEditingBudget(null);
      fetchBudgets(periodMonth, periodYear);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to update budget');
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (categoryId: string) => {
    if (!confirm('Delete this budget?')) return;
    try {
      const budgetToDelete = budgets.find(b => b.category_id === categoryId);
      if (budgetToDelete) {
        await budgetApi.delete(budgetToDelete.id);
      }
      fetchBudgets(periodMonth, periodYear);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete budget');
    }
  };

  const handleEdit = (budget: BudgetProgress) => {
    setEditingBudget(budget);
    setFormOpen(true);
  };

  const handleNewBudget = () => {
    setEditingBudget(null);
    setFormOpen(true);
  };

  const handlePrevMonth = () => {
    if (periodMonth === 1) {
      setPeriodMonth(12);
      setPeriodYear(periodYear - 1);
    } else {
      setPeriodMonth(periodMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (periodMonth === 12) {
      setPeriodMonth(1);
      setPeriodYear(periodYear + 1);
    } else {
      setPeriodMonth(periodMonth + 1);
    }
  };

  // Summary calculations
  // A parent budget already includes its subcategories, so do not add those twice
  const budgeted = new Set(budgets.map(b => b.category_id));
  const totalled = budgets.filter(b => {
    const parentId = localCategories.find(c => c.id === b.category_id)?.parent_category_id;
    return !parentId || !budgeted.has(parentId);
  });
  const totalBudgeted = totalled.reduce((sum, b) => sum + parseFloat(b.monthly_limit), 0);
  const totalSpent = totalled.reduce((sum, b) => sum + parseFloat(b.spent), 0);
  const totalRemaining = totalBudgeted - totalSpent;
  const overBudgetCount = budgets.filter(b => b.status === 'over').length;
  const warningCount = budgets.filter(b => b.status === 'warning').length;
  const onTrackCount = budgets.filter(b => b.status === 'on_track').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={handlePrevMonth} className="p-2">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-lg font-semibold text-gray-900 dark:text-gray-100 min-w-[160px] text-center">
              {MONTHS[periodMonth - 1]} {periodYear}
            </span>
            <Button variant="ghost" size="sm" onClick={handleNextMonth} className="p-2">
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={handleNewBudget}>
            <Plus className="w-4 h-4 mr-2" />
            New Budget
          </Button>
        </div>
      </div>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-4 py-3 rounded-lg flex items-center justify-between"
        >
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700">
            ✕
          </button>
        </motion.div>
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Total Budgeted</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-gray-100 mt-1">
                {formatINR(totalBudgeted)}
              </p>
            </div>
            <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg">
              <Calendar className="w-6 h-6 text-indigo-500" />
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Total Spent</p>
              <p className="text-2xl font-bold text-red-500 mt-1">
                {formatINR(totalSpent)}
              </p>
            </div>
            <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
              <TrendingUp className="w-6 h-6 text-red-500" />
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Remaining</p>
              <p className={`text-2xl font-bold mt-1 ${totalRemaining >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                {formatINR(Math.abs(totalRemaining))}
              </p>
            </div>
            <div className={`p-3 rounded-lg ${totalRemaining >= 0 ? 'bg-green-50 dark:bg-green-900/20' : 'bg-red-50 dark:bg-red-900/20'}`}>
              {totalRemaining >= 0 ? (
                <CheckCircle className="w-6 h-6 text-green-500" />
              ) : (
                <AlertTriangle className="w-6 h-6 text-red-500" />
              )}
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Budgets Status</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-gray-100 mt-1">
                {budgets.length} total
              </p>
            </div>
            <div className="p-3 bg-gray-100 dark:bg-gray-700 rounded-lg">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-green-500" />
                <div className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                <div className="w-2.5 h-2.5 rounded-full bg-red-500" />
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Status Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="bg-green-50 dark:bg-green-900/20 !border-green-200 dark:!border-green-800">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-green-100 dark:bg-green-900/30 rounded-lg">
              <CheckCircle className="w-5 h-5 text-green-500" />
            </div>
            <div>
              <p className="text-sm font-medium text-green-700 dark:text-green-300">On Track</p>
              <p className="text-2xl font-bold text-green-700 dark:text-green-300">{onTrackCount}</p>
            </div>
          </div>
        </Card>

        <Card className="bg-amber-50 dark:bg-amber-900/20 !border-amber-200 dark:!border-amber-800">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-amber-100 dark:bg-amber-900/30 rounded-lg">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
            </div>
            <div>
              <p className="text-sm font-medium text-amber-700 dark:text-amber-300">Near Limit</p>
              <p className="text-2xl font-bold text-amber-700 dark:text-amber-300">{warningCount}</p>
            </div>
          </div>
        </Card>

        <Card className="bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-red-100 dark:bg-red-900/30 rounded-lg">
              <AlertTriangle className="w-5 h-5 text-red-500" />
            </div>
            <div>
              <p className="text-sm font-medium text-red-700 dark:text-red-300">Over Budget</p>
              <p className="text-2xl font-bold text-red-700 dark:text-red-300">{overBudgetCount}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Budget List */}
      <BudgetList
        budgets={budgets}
        categories={localCategories}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onAdd={handleNewBudget}
        isLoading={isLoading}
      />

      {/* Budget Form Modal */}
      <BudgetForm
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingBudget(null);
          setFormError(null);
        }}
        error={formError}
        onSubmit={editingBudget ? handleUpdate : handleCreate}
        initialData={editingBudget}
        isLoading={formLoading}
        month={periodMonth}
        year={periodYear}
      />
    </div>
  );
}