import { useState } from 'react';
import { TransactionForm, type TransactionPayload } from './TransactionForm';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { transactionApi } from '../../services/api';

interface FirstTransactionProps {
  message: string;
  // Given the month of the new transaction, so the page can move there
  onSaved: (month: number, year: number) => void;
  title?: string;
  actionLabel?: string;
}

// The one next step for an empty page: record a transaction
export function FirstTransaction({
  message,
  onSaved,
  title = 'No transactions yet',
  actionLabel = 'Add your first transaction',
}: FirstTransactionProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setError(null);
  };

  const save = async (data: TransactionPayload) => {
    setSaving(true);
    setError(null);
    try {
      await transactionApi.create(data as Parameters<typeof transactionApi.create>[0]);
      const [year, month] = data.date!.split('-').map(Number);
      close();
      onSaved(month, year);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save the transaction');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <EmptyState title={title} message={message} action={<Button onClick={() => setOpen(true)}>{actionLabel}</Button>} />
      <TransactionForm isOpen={open} onClose={close} onSubmit={save} isLoading={saving} error={error} />
    </>
  );
}
