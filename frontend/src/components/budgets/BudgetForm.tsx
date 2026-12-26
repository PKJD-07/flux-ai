import { useState, useEffect, FormEvent, ChangeEvent } from 'react';
import { DollarSign } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { categoryApi } from '../../services/api';
import type { Category } from '../../types';

interface BudgetFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: BudgetFormData) => Promise<void>;
  initialData?: BudgetFormData | null;
  isLoading?: boolean;
  error?: string | null;
  month: number;
  year: number;
}

export interface BudgetFormData {
  category_id: string;
  monthly_limit: string;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function BudgetForm({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  isLoading = false,
  error,
  month,
  year,
}: BudgetFormProps) {
  const [formData, setFormData] = useState<BudgetFormData>({
    category_id: '',
    monthly_limit: '',
  });
  const [errors, setErrors] = useState<Partial<BudgetFormData>>({});
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    let mounted = true;
    if (isOpen) {
      categoryApi.list(true).then((res) => {
        if (mounted) setCategories(res.data);
      });
    }
    return () => { mounted = false; };
  }, [isOpen]);

  useEffect(() => {
    if (initialData) {
      setFormData({
        category_id: initialData.category_id,
        monthly_limit: initialData.monthly_limit,
      });
    } else {
      setFormData({
        category_id: '',
        monthly_limit: '',
      });
    }
    setErrors({});
  }, [initialData, isOpen]);

  const validate = (): boolean => {
    const newErrors: Partial<BudgetFormData> = {};
    if (!formData.category_id) {
      newErrors.category_id = 'Category is required';
    }
    if (!formData.monthly_limit || parseFloat(formData.monthly_limit) <= 0) {
      newErrors.monthly_limit = 'Limit must be greater than 0';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const submitData: BudgetFormData = {
      category_id: formData.category_id,
      monthly_limit: formData.monthly_limit,
    };
    await onSubmit(submitData);
  };

  const expenseCategories = categories.filter(
    (c: Category) =>
      (c.kind === 'expense' && !c.deleted_at && (!c.parent_category_id || c.is_custom)) ||
      c.id === initialData?.category_id
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initialData ? 'Edit Budget' : 'New Budget'}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="mb-4 p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg">
          <p className="text-sm text-indigo-700 dark:text-indigo-300 font-medium">
            {MONTHS[month - 1]} {year}
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Category <span className="text-red-500">*</span>
          </label>
          <select
            value={formData.category_id}
            disabled={Boolean(initialData)}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, category_id: e.target.value })}
            className={`w-full px-4 py-2 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-transparent ${
              errors.category_id ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
            }`}
          >
            <option value="">Select a category</option>
            {expenseCategories.map((cat: Category) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
          {errors.category_id && (
            <p className="mt-1 text-sm text-red-500">{errors.category_id}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Monthly Limit (₹) <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={formData.monthly_limit}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, monthly_limit: e.target.value })}
              className={`w-full pl-10 pr-4 py-2 border rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-transparent ${
                errors.monthly_limit ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
              }`}
              placeholder="0.00"
            />
          </div>
          {errors.monthly_limit && (
            <p className="mt-1 text-sm text-red-500">{errors.monthly_limit}</p>
          )}
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <div className="flex justify-end gap-3 pt-4 border-t border-gray-200 dark:border-gray-700">
          <Button type="button" variant="ghost" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" loading={isLoading}>
            {initialData ? 'Save Changes' : 'Create Budget'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}