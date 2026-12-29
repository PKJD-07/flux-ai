import { useState, useEffect, Fragment } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { controlClass, Field, FieldShell } from '../ui/Field';
import { Select } from '../ui/Select';
import { formatDate, todayIST } from '../../utils/format';
import { bankApi, categoryApi } from '../../services/api';
import type { Account, Category, Transaction } from '../../types';

interface TransactionFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: TransactionPayload) => Promise<void>;
  initialData?: FormSource | null;
  // Editing what a series repeats, not one transaction
  isSeries?: boolean;
  // Show the fields where they are, without the dialog around them
  inline?: boolean;
  isLoading?: boolean;
  error?: string | null;
}

type TransactionFormData = {
  amount: string;
  type: 'income' | 'expense';
  category_id: string;
  account_id: string; // '' for none
  description: string;
  date: string;
  payment_method: string;
  notes: string;
  is_recurring: boolean;
  recurring_frequency: string;
};

type FormSource = Pick<
  Transaction,
  'amount' | 'type' | 'category_id' | 'account_id' | 'description' | 'date' | 'payment_method' | 'notes' | 'is_recurring' | 'recurring_frequency'
>;

// What gets sent. Fields a form does not show are left out.
export type TransactionPayload = Omit<TransactionFormData, 'account_id' | 'date' | 'is_recurring' | 'recurring_frequency'> & {
  account_id: string | null;
  date?: string;
  is_recurring?: boolean;
  recurring_frequency?: string | null;
};

const FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'yearly'];

function emptyForm(): TransactionFormData {
  return {
    amount: '',
    type: 'expense',
    category_id: '',
    account_id: '',
    description: '',
    date: todayIST(),
    payment_method: '',
    notes: '',
    is_recurring: false,
    recurring_frequency: 'monthly',
  };
}

export function TransactionForm({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  isSeries = false,
  inline = false,
  isLoading = false,
  error,
}: TransactionFormProps) {
  const [formData, setFormData] = useState<TransactionFormData>(emptyForm);
  const [errors, setErrors] = useState<Partial<TransactionFormData>>({});
  const [localCategories, setLocalCategories] = useState<Category[]>([]);

  const [accounts, setAccounts] = useState<Account[]>([]);

  useEffect(() => {
    let mounted = true;
    if (isOpen) {
      bankApi.list().then(
        (res) => mounted && setAccounts(res.data.accounts),
        () => {}, // the form works without the list
      );
    }
    return () => { mounted = false; };
  }, [isOpen]);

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
        amount: Number(initialData.amount).toFixed(2),
        type: initialData.type,
        category_id: initialData.category_id,
        account_id: initialData.account_id || '',
        description: initialData.description || '',
        date: initialData.date.split('T')[0],
        payment_method: initialData.payment_method || '',
        notes: initialData.notes || '',
        is_recurring: initialData.is_recurring,
        recurring_frequency: initialData.recurring_frequency || 'monthly',
      });
    } else {
      setFormData(emptyForm());
    }
    setErrors({});
  }, [initialData, isOpen]);

  const validate = (): boolean => {
    const newErrors: Partial<TransactionFormData> = {};
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      newErrors.amount = 'Amount must be greater than 0';
    } else if (!/^\d*(\.\d{1,2}0*)?$/.test(formData.amount)) {
      newErrors.amount = 'Use at most 2 decimal places'; // saved amounts carry trailing zeros
    }
    if (!formData.category_id) {
      newErrors.category_id = 'Category is required';
    }
    if (!formData.date) {
      newErrors.date = 'Date is required';
    } else if (!/^(20\d\d|2100)-/.test(formData.date)) {
      newErrors.date = 'The year must be between 2000 and 2100';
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
    const { date, is_recurring, recurring_frequency, account_id, ...rest } = formData;
    const fields = { ...rest, description: rest.description.trim(), account_id: account_id || null };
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

  // Its opening balance already counts everything before the opening date
  const account = accounts.find((a) => a.id === formData.account_id);
  const beforeOpening = !isSeries && account && formData.date && formData.date < account.opening_date ? account : null;

  const activeCategories = localCategories.filter(
    (c) => c.kind === formData.type && (!c.deleted_at || c.id === initialData?.category_id)
  );
  const activeIds = new Set(activeCategories.map((c) => c.id));
  // A subcategory whose parent was deleted is listed at top level, so it stays selectable
  const topCategories = activeCategories.filter(
    (c) => !c.parent_category_id || !activeIds.has(c.parent_category_id)
  );

  const form = (
      <form
        onSubmit={handleSubmit}
        onKeyDown={inline ? (e) => e.key === 'Escape' && onClose() : undefined}
        noValidate
        className="space-y-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Amount (₹)"
            autoFocus={inline}
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            required
            value={formData.amount}
            onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
            error={errors.amount}
            placeholder="0.00"
          />
          <Select
            label="Type"
            value={formData.type}
            onChange={(e) => {
              const type = e.target.value as 'income' | 'expense';
              // The old category belongs to the other type. Going back restores the saved one.
              const category_id = initialData?.type === type ? initialData.category_id : '';
              setFormData({ ...formData, type, category_id });
            }}
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </Select>
        </div>

        <Select
          label="Category"
          required
          value={formData.category_id}
          onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
          error={errors.category_id}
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
        </Select>

        {accounts.length > 0 && (
          <Select
            label="Account"
            value={formData.account_id}
            onChange={(e) => setFormData({ ...formData, account_id: e.target.value })}
          >
            <option value="">No account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        )}

        <Field
          label="Description (optional)"
          maxLength={500}
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          error={errors.description}
          placeholder="e.g. Groceries, Salary"
        />

        <div className="grid gap-4 sm:grid-cols-2">
          {!isSeries && (
            <Field
              label="Date"
              type="date"
              min="2000-01-01"
              max="2100-12-31"
              required
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
              error={errors.date}
            />
          )}
          <Field
            label="Payment method"
            maxLength={50}
            value={formData.payment_method}
            onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
            placeholder="Cash, Card, UPI…"
          />
        </div>

        {beforeOpening && (
          <p role="status" className="text-sm text-warning">
            This date is before {beforeOpening.name}’s opening date ({formatDate(beforeOpening.opening_date)}), so{' '}
            {/* Moving a saved one back before that date does change the balance */}
            {initialData ? 'it isn’t counted in that account’s balance.' : 'its balance won’t change.'}
          </p>
        )}

        <FieldShell id="transaction-notes" label="Notes">
          <textarea
            id="transaction-notes"
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
            rows={3}
            maxLength={2000}
            className={controlClass}
            placeholder="Optional"
          />
        </FieldShell>

        {isSeries && (
          <p className="text-sm text-ink-2">Changes apply to upcoming payments only. Past ones stay as they are.</p>
        )}
        {partOfSeries && (
          <p className="text-sm text-ink-2">
            This changes this transaction only. Active series are managed in Settings, under Recurring transactions.
          </p>
        )}

        {!partOfSeries && (
          <div className="space-y-3 border-t border-line pt-4">
            {!isSeries && (
              <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={formData.is_recurring}
                  onChange={(e) => setFormData({ ...formData, is_recurring: e.target.checked })}
                  className="h-4 w-4 accent-[var(--flux-accent)]"
                />
                Recurring transaction
              </label>
            )}
            {formData.is_recurring && (
              <Select
                label="Frequency"
                value={formData.recurring_frequency}
                onChange={(e) => setFormData({ ...formData, recurring_frequency: e.target.value })}
                error={errors.recurring_frequency}
              >
                {FREQUENCIES.map((freq) => (
                  <option key={freq} value={freq}>
                    {freq.charAt(0).toUpperCase() + freq.slice(1)}
                  </option>
                ))}
              </Select>
            )}
          </div>
        )}

        {error && <p role="alert" className="text-sm text-critical">{error}</p>}

        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <Button variant="surface" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" loading={isLoading}>
            {initialData ? 'Save changes' : 'Create transaction'}
          </Button>
        </div>
      </form>
  );

  if (inline) return form;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isSeries ? 'Edit series' : initialData ? 'Edit transaction' : 'New transaction'}
      size="lg"
    >
      {form}
    </Modal>
  );
}
