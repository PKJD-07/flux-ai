import { ReactNode, useState } from 'react';
import { controlClass, Field } from '../ui/Field';
import { MonthPicker } from '../ui/MonthPicker';
import { Select } from '../ui/Select';
import type { Category, TransactionFilters as Filters } from '../../types';

export type DateRange = 'month' | 'all' | 'custom';

interface TransactionFiltersProps {
  categories: Category[];
  search: string;
  onSearch: (search: string) => void;
  range: DateRange;
  onRange: (range: DateRange) => void;
  month: number;
  year: number;
  onMonth: (month: number, year: number) => void;
  filters: Filters;
  onChange: (changes: Partial<Filters>) => void;
  hasFilters: boolean;
  onClear: () => void;
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors ${
        active ? 'border-accent-fill bg-accent-fill text-on-accent' : 'border-line-em text-ink-2 hover:bg-surface-hi hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

export function TransactionFilters(props: TransactionFiltersProps) {
  const { categories, range, filters, onChange } = props;
  const [showMore, setShowMore] = useState(false);
  const shownCategories = categories.filter((c) => !c.deleted_at && (!filters.type || c.kind === filters.type));

  return (
    <div className="space-y-3">
      <input
        type="search"
        value={props.search}
        onChange={(e) => props.onSearch(e.target.value)}
        maxLength={100}
        placeholder="Search by description…"
        aria-label="Search by description"
        className={`${controlClass} max-w-sm`}
      />

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Dates">
        <Pill active={range === 'month'} onClick={() => props.onRange('month')}>Month</Pill>
        <Pill active={range === 'all'} onClick={() => props.onRange('all')}>All dates</Pill>
        <Pill active={range === 'custom'} onClick={() => props.onRange('custom')}>Custom range</Pill>
        {range === 'month' && <MonthPicker month={props.month} year={props.year} onChange={props.onMonth} />}
      </div>
      {range === 'custom' && (
        <div className="grid max-w-sm gap-3 sm:grid-cols-2">
          <Field label="From" type="date" value={filters.date_from ?? ''} onChange={(e) => onChange({ date_from: e.target.value || undefined })} />
          <Field label="To" type="date" value={filters.date_to ?? ''} onChange={(e) => onChange({ date_to: e.target.value || undefined })} />
        </div>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Type">
        {([undefined, 'income', 'expense'] as const).map((type) => (
          <Pill key={type ?? 'all'} active={filters.type === type} onClick={() => onChange({ type, category_id: undefined })}>
            {type ?? 'All'}
          </Pill>
        ))}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
        <Pill active={!filters.category_id} onClick={() => onChange({ category_id: undefined })}>All categories</Pill>
        {shownCategories.map((c) => (
          <Pill key={c.id} active={filters.category_id === c.id} onClick={() => onChange({ category_id: c.id })}>
            {/* Two subcategories may share a name, so they show their parent */}
            {c.parent_category_id ? `${categories.find((p) => p.id === c.parent_category_id)?.name} / ${c.name}` : c.name}
          </Pill>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
          Sort
          <select
            value={filters.sort}
            onChange={(e) => onChange({ sort: e.target.value as Filters['sort'] })}
            className={`${controlClass} !w-auto !py-1.5 text-xs`}
          >
            <option value="date">Date (newest)</option>
            <option value="date_asc">Date (oldest)</option>
            <option value="amount">Amount (high to low)</option>
            <option value="amount_asc">Amount (low to high)</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => setShowMore(!showMore)}
          aria-expanded={showMore}
          className="font-mono text-[11px] uppercase tracking-[0.12em] text-accent hover:underline"
        >
          {showMore ? 'Fewer filters' : 'More filters'}
        </button>
        {props.hasFilters && (
          <button type="button" onClick={props.onClear} className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-2 hover:underline">
            Clear filters
          </button>
        )}
      </div>

      {showMore && (
        <div className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Minimum amount (₹)" type="number" min="0" step="0.01" value={filters.amount_min ?? ''} onChange={(e) => onChange({ amount_min: e.target.value || undefined })} />
          <Field label="Maximum amount (₹)" type="number" min="0" step="0.01" value={filters.amount_max ?? ''} onChange={(e) => onChange({ amount_max: e.target.value || undefined })} />
          <Field label="Payment method" placeholder="Cash, Card, UPI…" value={filters.payment_method ?? ''} onChange={(e) => onChange({ payment_method: e.target.value || undefined })} />
          <Select
            label="Recurring"
            value={filters.is_recurring === undefined ? '' : String(filters.is_recurring)}
            onChange={(e) => onChange({ is_recurring: e.target.value === '' ? undefined : e.target.value === 'true' })}
          >
            <option value="">All</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </Select>
        </div>
      )}
    </div>
  );
}
