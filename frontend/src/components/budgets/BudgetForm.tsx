import { useState, useEffect, FormEvent } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { monthLabel } from '../../utils/format';
import type { Category } from '../../types';

interface BudgetFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: BudgetFormData) => Promise<void>;
  initialData?: BudgetFormData | null;
  categories: Category[];
  isLoading?: boolean;
  error?: string | null;
  month: number;
  year: number;
}

export interface BudgetFormData {
  category_id: string;
  monthly_limit: string;
}

export function BudgetForm({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  categories,
  isLoading = false,
  error,
  month,
  year,
}: BudgetFormProps) {
  const [formData, setFormData] = useState<BudgetFormData>({ category_id: '', monthly_limit: '' });
  const [errors, setErrors] = useState<Partial<BudgetFormData>>({});

  useEffect(() => {
    setFormData({
      category_id: initialData?.category_id ?? '',
      monthly_limit: initialData ? Number(initialData.monthly_limit).toFixed(2) : '',
    });
    setErrors({});
  }, [initialData, isOpen]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const found: Partial<BudgetFormData> = {};
    if (!formData.category_id) found.category_id = 'Category is required';
    if (!formData.monthly_limit || Number(formData.monthly_limit) <= 0) {
      found.monthly_limit = 'Limit must be greater than 0';
    } else if (!/^\d*(\.\d{1,2}0*)?$/.test(formData.monthly_limit)) {
      found.monthly_limit = 'Use at most 2 decimal places';
    }
    setErrors(found);
    if (Object.keys(found).length === 0) await onSubmit(formData);
  };

  const choices = categories.filter(
    (c) => (c.kind === 'expense' && !c.deleted_at) || c.id === initialData?.category_id,
  );
  const nameOf = (c: Category) => {
    const parent = categories.find((p) => p.id === c.parent_category_id);
    return parent ? `${parent.name} / ${c.name}` : c.name;
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={initialData ? 'Edit Budget' : 'New Budget'} size="md">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="font-mono text-xs uppercase tracking-wider text-ink-2">{monthLabel(month, year)}</p>
        <Select
          label="Category"
          required
          disabled={Boolean(initialData)}
          value={formData.category_id}
          onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
          error={errors.category_id}
        >
          <option value="">Select a category</option>
          {choices
            .map((c) => ({ id: c.id, name: nameOf(c) }))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </Select>
        <Field
          label="Monthly limit (₹)"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          required
          value={formData.monthly_limit}
          onChange={(e) => setFormData({ ...formData, monthly_limit: e.target.value })}
          error={errors.monthly_limit}
          placeholder="0.00"
        />
        {error && <p role="alert" className="text-sm text-critical">{error}</p>}
        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <Button variant="surface" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" loading={isLoading}>
            {initialData ? 'Save changes' : 'Create budget'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
