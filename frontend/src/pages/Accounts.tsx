import { FormEvent, useCallback, useState } from 'react';
import { Badge } from '../components/ui/Badge';
import { BigAmount } from '../components/ui/BigAmount';
import { Button } from '../components/ui/Button';
import { ConfirmButton } from '../components/ui/ConfirmButton';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Field } from '../components/ui/Field';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { captionClass, PageSkeleton, Panel } from '../components/ui/Panel';
import { Select } from '../components/ui/Select';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { bankApi } from '../services/api';
import { formatDate, formatINR, formatINRExact, todayIST } from '../utils/format';
import type { Account, AccountType } from '../types';

const TYPES: { value: AccountType; label: string; tone: 'income' | 'savings' | 'neutral' | 'warning' | 'critical' }[] = [
  { value: 'savings', label: 'Savings', tone: 'income' },
  { value: 'current', label: 'Current', tone: 'neutral' },
  { value: 'salary', label: 'Salary', tone: 'savings' },
  { value: 'cash', label: 'Cash', tone: 'warning' },
  { value: 'credit', label: 'Credit', tone: 'critical' },
];
const PAGE_SIZE = 20;
const typeOf = (value: AccountType) => TYPES.find((t) => t.value === value)!;

function AccountForm({ account, onClose, onSaved }: { account: Account | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(account?.name ?? '');
  const [bank, setBank] = useState(account?.bank ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'savings');
  // A card's balance is typed as what is owed, and stored as a negative number
  const [amount, setAmount] = useState(
    account ? (Number(account.opening_balance) * (account.type === 'credit' ? -1 : 1)).toFixed(2) : '',
  );
  const [date, setDate] = useState(account?.opening_date ?? todayIST());
  const [last4, setLast4] = useState(account?.last4 ?? '');
  const [errors, setErrors] = useState<{ name?: string; amount?: string; last4?: string; date?: string }>({});
  const { saving, error, run } = useSave();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found: typeof errors = {};
    if (!name.trim()) found.name = 'Name is required';
    if (!/^-?\d+(\.\d{1,2}0*)?$/.test(amount)) found.amount = 'Enter an amount with at most 2 decimals';
    if (last4 && !/^\d{4}$/.test(last4)) found.last4 = 'Exactly 4 digits';
    if (!date || date > todayIST()) found.date = 'Pick today or an earlier date';
    setErrors(found);
    if (Object.keys(found).length) return;

    const opening = type === 'credit' && Number(amount) !== 0 ? String(-Number(amount)) : amount;
    const data = {
      name: name.trim(),
      bank: type === 'cash' ? null : bank.trim() || null,
      type,
      opening_balance: opening,
      opening_date: date,
      last4: type === 'cash' ? null : last4 || null,
    };
    run(() => (account ? bankApi.update(account.id, data) : bankApi.create(data)), onSaved);
  };

  return (
    <Modal isOpen onClose={onClose} title={account ? 'Edit account' : 'New account'}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <Select
          label="Type"
          value={type}
          onChange={(e) => {
            const next = e.target.value as AccountType;
            // "Owed" and "balance" have opposite signs, so the stored figure stays what it was
            if ((next === 'credit') !== (type === 'credit') && Number(amount)) setAmount((-Number(amount)).toFixed(2));
            setType(next);
          }}
        >
          {TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
        {type !== 'cash' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bank" maxLength={100} value={bank} onChange={(e) => setBank(e.target.value)} />
            {/* Only ever the last 4 digits */}
            <Field
              label="Last 4 digits (optional)"
              inputMode="numeric"
              maxLength={4}
              autoComplete="off"
              value={last4}
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              error={errors.last4}
            />
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={type === 'credit' ? 'Amount owed then (₹)' : 'Opening balance (₹)'}
            type="number"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            error={errors.amount}
          />
          <Field label="On date" type="date" max={todayIST()} value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} />
        </div>
        <p className="text-sm text-ink-2">
          This amount already includes everything before this date. Transactions and transfers dated earlier are still
          recorded, but they don’t change the balance.
        </p>
        {error && <p role="alert" className="text-sm text-critical">{error}</p>}
        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <Button variant="surface" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Save account</Button>
        </div>
      </form>
    </Modal>
  );
}

function TransferForm({ accounts, onClose, onSaved }: { accounts: Account[]; onClose: () => void; onSaved: () => void }) {
  const [from, setFrom] = useState(accounts[0].id);
  const [to, setTo] = useState(accounts[1].id);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIST());
  const { saving, error, run } = useSave();
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (from === to) return setProblem('Choose two different accounts');
    if (!(Number(amount) > 0)) return setProblem('Amount must be greater than 0');
    setProblem(null);
    run(() => bankApi.transfer({ from_account_id: from, to_account_id: to, amount, date }), onSaved);
  };

  // Their opening balances already count everything before their opening dates
  const beforeOpening = accounts.filter((a) => (a.id === from || a.id === to) && date && date < a.opening_date);

  const options = accounts.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name}
    </option>
  ));

  return (
    <Modal isOpen onClose={onClose} title="Transfer between accounts">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Select label="From" value={from} onChange={(e) => setFrom(e.target.value)}>{options}</Select>
        <Select label="To" value={to} onChange={(e) => setTo(e.target.value)}>{options}</Select>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (₹)" type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Field label="Date" type="date" max={todayIST()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        {beforeOpening.map((a) => (
          <p key={a.id} role="status" className="text-sm text-warning">
            This date is before {a.name}’s opening date ({formatDate(a.opening_date)}), so its balance won’t change.
          </p>
        ))}
        <p className="text-sm text-ink-2">A transfer is not counted as income or spending.</p>
        {(problem || error) && <p role="alert" className="text-sm text-critical">{problem || error}</p>}
        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <Button variant="surface" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Transfer</Button>
        </div>
      </form>
    </Modal>
  );
}

export function Accounts() {
  const loadAccounts = useCallback(() => bankApi.list(), []);
  const loadTransfers = useCallback(() => bankApi.transfers(), []);
  const { data, error, reload } = useLoad(loadAccounts);
  const transfers = useLoad(loadTransfers);
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [transferring, setTransferring] = useState(false);
  const action = useSave();
  const [page, setPage] = useState(1);

  const changed = () => {
    setEditing(null);
    setTransferring(false);
    setPage(1);
    reload();
    transfers.reload();
  };

  const nameOf = (id: string | null) => data?.accounts.find((a) => a.id === id)?.name ?? 'Deleted account';
  const accounts = data?.accounts ?? [];

  return (
    <>
      <PageHeader
        label="Tools"
        title="Accounts"
        actions={
          accounts.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {accounts.length > 1 && (
                <Button variant="surface" onClick={() => setTransferring(true)}>Transfer</Button>
              )}
              <Button onClick={() => setEditing('new')}>+ Add account</Button>
            </div>
          )
        }
      />

      {action.error && <p role="alert" className="mb-4 text-sm text-critical">{action.error}</p>}

      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data ? (
        <PageSkeleton />
      ) : accounts.length === 0 ? (
        <EmptyState
          title="No accounts yet"
          message="Add a bank account or your cash, with its balance on a date. Nothing is connected to your bank."
          action={<Button onClick={() => setEditing('new')}>Add your first account</Button>}
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-3xl bg-surface p-5">
              <p className={captionClass}>Total assets</p>
              <p className="mt-1.5">
                <BigAmount size="1.5rem" className="tabular-nums font-semibold text-income">{formatINR(data.assets)}</BigAmount>
              </p>
            </div>
            <div className="rounded-3xl bg-surface p-5">
              <p className={captionClass}>Total owed</p>
              <p className="mt-1.5">
                <BigAmount size="1.5rem" className="tabular-nums font-semibold text-critical">{formatINR(data.liabilities)}</BigAmount>
              </p>
            </div>
          </div>

          <ul className="space-y-3">
            {accounts.map((a) => (
              <li key={a.id} className="rounded-3xl bg-surface p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="min-w-0 break-words font-display text-base font-semibold text-ink">{a.name}</h2>
                  <Badge tone={typeOf(a.type).tone}>{typeOf(a.type).label}</Badge>
                  <span className="ml-auto flex gap-2">
                    <Button variant="surface" size="sm" onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`}>Edit</Button>
                    <ConfirmButton
                      label="Delete"
                      name={a.name}
                      disabled={action.saving}
                      onConfirm={() => action.run(() => bankApi.delete(a.id), changed)}
                    />
                  </span>
                </div>
                <p className="mt-2">
                  <BigAmount size="1.5rem" className={`tabular-nums font-semibold ${Number(a.balance) < 0 ? 'text-critical' : 'text-ink'}`}>
                    {formatINR(a.balance)}
                  </BigAmount>
                </p>
                <p className={`mt-1 ${captionClass}`}>
                  {[a.bank, a.last4 && `•••• ${a.last4}`, `Opened here ${formatDate(a.opening_date)}`].filter(Boolean).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
          <p className="text-sm text-ink-2">
            A balance is the opening amount plus the income, minus the expenses, you link to the account. Deleting an account keeps its transactions.
          </p>

          {transfers.error && <ErrorState message={transfers.error} onRetry={transfers.reload} />}

          {(transfers.data?.length ?? 0) > 0 && (
            <Panel title="Recent transfers">
              <ul className="divide-y divide-line">
                {transfers.data!.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm text-ink">
                        {nameOf(t.from_account_id)} → {nameOf(t.to_account_id)}
                      </span>
                      <span className={captionClass}>{formatDate(t.date)}</span>
                    </span>
                    <span className="tabular-nums text-sm text-ink">{formatINRExact(t.amount)}</span>
                    <ConfirmButton
                      label="Delete"
                      name={`transfer of ${formatINRExact(t.amount)}`}
                      disabled={action.saving}
                      onConfirm={() => action.run(() => bankApi.deleteTransfer(t.id), changed)}
                    />
                  </li>
                ))}
              </ul>
              <Pagination page={page} pageSize={PAGE_SIZE} total={transfers.data!.length} onChange={setPage} />
            </Panel>
          )}
        </div>
      )}

      {editing && (
        <AccountForm account={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={changed} />
      )}
      {transferring && <TransferForm accounts={accounts} onClose={() => setTransferring(false)} onSaved={changed} />}
    </>
  );
}
