import { useState, useEffect, Fragment } from 'react';
import { Calendar, DollarSign } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { format } from 'date-fns';
import { categoryApi } from '../../services/api';
import type { Category, Transaction } from '../../types';

interface TransactionFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: TransactionPayload) => Promise<void>;
  initialData?: FormSource | null;
  // Editing what a series repeats, not one transaction
  isSeries?: boolean;
  isLoading?: boolean;
  error?: string | null;
}

type TransactionFormData = {
  amount: string;
  type: 'income' | 'expense';
  category_id: string;
  description: string;
  date: string;
  payment_method: string;
  notes: string;
  is_recurring: boolean;
  recurring_frequency: string;
};

type FormSource = Pick<
  Transaction,
  'amount' | 'type' | 'category_id' | 'description' | 'date' | 'payment_method' | 'notes' | 'is_recurring' | 'recurring_frequency'
>;

// What gets sent. Fields a form does not show are left out.
export type TransactionPayload = Omit<TransactionFormData, 'date' | 'is_recurring' | 'recurring_frequency'> & {
  date?: string;
  is_recurring?: boolean;
  recurring_frequency?: string | null;
};

const FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'yearly'];

export function TransactionForm({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  isSeries = false,
  isLoading = false,
  error,
}: TransactionFormProps) {
  const [formData, setFormData] = useState<TransactionFormData>({
    amount: '',
    type: 'expense',
    category_id: '',
    description: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    payment_method: '',
    notes: '',
    is_recurring: false,
    recurring_frequency: 'monthly',
  });
  const [errors, setErrors] = useState<Partial<TransactionFormData>>({});
  const [localCategories, setLocalCategories] = useState<Category[]>([]);

  // Load categories when modal opens
  useEffect(() => {
    let mounted = true;
    if (isOpen) {
      // Deleted ones too, so an old transaction can keep its category
      categoryApi.list(true).then((res) => {
        if (mounted) setLocalCategories(res.data);
      });
    }
    return () => { mounted = false; };
  }, [isOpen]);

  // Reset form when initialData changes
  useEffect(() => {
    if (initialData) {
      setFormData({
        amount: initialData.amount,
        type: initialData.type,
        category_id: initialData.category_id,
        description: initialData.description || '',
        date: initialData.date.split('T')[0],
        payment_method: initialData.payment_method || '',
        notes: initialData.notes || '',
        is_recurring: initialData.is_recurring,
        recurring_frequency: initialData.recurring_frequency || 'monthly',
      });
    } else {
      setFormData({
        amount: '',
        type: 'expense',
        category_id: '',
        description: '',
        date: format(new Date(), 'yyyy-MM-dd'),
        payment_method: '',
        notes: '',
        is_recurring: false,
        recurring_frequency: 'monthly',
      });
    }
    setErrors({});
  }, [initialData, isOpen]);

  const validate = (): boolean => {
    const newErrors: Partial<TransactionFormData> = {};
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      newErrors.amount = 'Amount must be greater than 0';
    }
    if (!formData.category_id) {
      newErrors.category_id = 'Category is required';
    }
    if (!formData.description.trim()) {
      newErrors.description = 'Description is required';
    }
    if (!formData.date) {
      newErrors.date = 'Date is required';
    }
    if (formData.is_recurring && !formData.recurring_frequency) {
      newErrors.recurring_frequency = 'Frequency is required for recurring transactions';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    const { date, is_recurring, recurring_frequency, ...fields } = formData;
    const frequency = is_recurring ? recurring_frequency : null;
    if (isSeries) {
      await onSubmit({ ...fields, recurring_frequency: frequency });
    } else if (partOfSeries) {
      await onSubmit({ ...fields, date });
    } else {
      await onSubmit({ ...fields, date, is_recurring, recurring_frequency: frequency });
    }
  };

  // A saved recurring transaction is managed from Settings
  const partOfSeries = !isSeries && Boolean(initialData?.is_recurring);

  const activeCategories = localCategories.filter(
    (c) => c.kind === formData.type && (!c.deleted_at || c.id === initialData?.category_id)
  );
  const activeIds = new Set(activeCategories.map((c) => c.id));
  // A subcategory whose parent was deleted is listed at top level, so it stays selectable
  const topCategories = activeCategories.filter(
    (c) => !c.parent_category_id || !activeIds.has(c.parent_category_id)
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isSeries ? 'Edit Series' : initialData ? 'Edit Transaction' : 'New Transaction'}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Amount <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                className={`w-full pl-10 pr-4 py-2 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 ${
                  errors.amount ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                } focus:ring-2 focus:ring-indigo-500 focus:border-transparent`}
                placeholder="0.00"
              />
            </div>
            {errors.amount && <p className="mt-1 text-sm text-red-500">{errors.amount}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Type <span className="text-red-500">*</span>
            </label>
            <select
              value={formData.type}
              onChange={(e) => {
                const type = e.target.value as 'income' | 'expense';
                // The old category belongs to the other type. Going back restores the saved one.
                const category_id = initialData?.type === type ? initialData.category_id : '';
                setFormData({ ...formData, type, category_id });
              }}
              className="w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Category <span className="text-red-500">*</span>
          </label>
          <select
            value={formData.category_id}
            onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
            className={`w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-transparent ${
              errors.category_id ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
            }`}
          >
            <option value="">Select a category</option>
            {topCategories.map((cat) => (
              <Fragment key={cat.id}>
                <option value={cat.id}>{cat.name}</option>
                {activeCategories
                  .filter((c) => c.parent_category_id === cat.id)
                  .map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      — {sub.name}
                    </option>
                  ))}
              </Fragment>
            ))}
          </select>
          {errors.category_id && <p className="mt-1 text-sm text-red-500">{errors.category_id}</p>}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Description <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            className={`w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 ${
              errors.description ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
            } focus:ring-2 focus:ring-indigo-500 focus:border-transparent`}
            placeholder="e.g., Grocery shopping, Salary, etc."
          />
          {errors.description && <p className="mt-1 text-sm text-red-500">{errors.description}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {!isSeries && <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Date <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input
                type="date"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className={`w-full pl-10 pr-4 py-2 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 ${
                  errors.date ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                } focus:ring-2 focus:ring-indigo-500 focus:border-transparent`}
              />
            </div>
            {errors.date && <p className="mt-1 text-sm text-red-500">{errors.date}</p>}
          </div>}

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Payment Method
            </label>
            <input
              type="text"
              value={formData.payment_method}
              onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
              className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              placeholder="Cash, Card, UPI, etc."
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Notes</label>
          <textarea
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
            rows={3}
            className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            placeholder="Optional notes..."
          />
        </div>

        {isSeries && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Changes apply to upcoming payments only. Past ones stay as they are.
          </p>
        )}
        {partOfSeries && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            This changes this transaction only. Active series are managed in Settings, under Recurring Transactions.
          </p>
        )}

        {!partOfSeries && <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
          {!isSeries && <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.is_recurring}
              onChange={(e) => setFormData({ ...formData, is_recurring: e.target.checked })}
              className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
            />
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Recurring transaction</span>
          </label>}
          {formData.is_recurring && (
            <div className="mt-3">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Frequency <span className="text-red-500">*</span>
              </label>
              <select
                value={formData.recurring_frequency}
                onChange={(e) => setFormData({ ...formData, recurring_frequency: e.target.value })}
                className={`w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 ${
                  errors.recurring_frequency ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
                } focus:ring-2 focus:ring-indigo-500 focus:border-transparent`}
              >
                {FREQUENCIES.map((freq) => (
                  <option key={freq} value={freq}>
                    {freq.charAt(0).toUpperCase() + freq.slice(1)}
                  </option>
                ))}
              </select>
              {errors.recurring_frequency && (
                <p className="mt-1 text-sm text-red-500">{errors.recurring_frequency}</p>
              )}
            </div>
          )}
        </div>}

        {error && <p className="text-sm text-red-500">{error}</p>}

        <div className="flex justify-end gap-3 pt-4 border-t border-gray-200 dark:border-gray-700">
          <Button type="button" variant="ghost" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" loading={isLoading}>
            {initialData ? 'Save Changes' : 'Create Transaction'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}