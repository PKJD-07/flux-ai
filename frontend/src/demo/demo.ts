// Answers the app's API calls in the demo. Nothing here reaches the server.
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import snapshot from './data.json';
import { DEMO_PERIOD } from './demoMode';
import type { Category, Transaction, TransactionFilters } from '../types';

const responses = snapshot.responses as unknown as Record<string, unknown>;
const answers = snapshot.answers as Record<string, string>;

const READ_ONLY = 'The demo is read-only. Sign in to keep your own records.';

// The filters of the Transactions page, over the saved rows
function listTransactions(filters: TransactionFilters) {
  const all = (responses['/transactions'] as { rows: Transaction[] }).rows;
  const q = filters.q?.toLowerCase();
  const categories = responses['/categories'] as Category[];
  const nameOf = (id: string | null) => categories.find((c) => c.id === id)?.name.toLowerCase() ?? '';
  // Its own category name, or its parent's
  const inNamed = (id: string) =>
    nameOf(id).includes(q!) || nameOf(categories.find((c) => c.id === id)?.parent_category_id ?? null).includes(q!);
  const rows = all.filter(
    (t) =>
      (!filters.type || t.type === filters.type) &&
      (!filters.category_id || t.category_id === filters.category_id) &&
      (!filters.date_from || t.date >= filters.date_from) &&
      (!filters.date_to || t.date <= filters.date_to) &&
      (!filters.amount_min || Number(t.amount) >= Number(filters.amount_min)) &&
      (!filters.amount_max || Number(t.amount) <= Number(filters.amount_max)) &&
      (!filters.payment_method || t.payment_method?.toLowerCase() === filters.payment_method.toLowerCase()) &&
      (!filters.recurring_only || t.is_recurring) &&
      (filters.is_recurring === undefined || t.is_recurring === filters.is_recurring) &&
      (!q || t.description?.toLowerCase().includes(q) || inNamed(t.category_id)),
  );
  if (filters.sort === 'date_asc') rows.reverse();
  if (filters.sort === 'amount') rows.sort((a, b) => Number(b.amount) - Number(a.amount));
  if (filters.sort === 'amount_asc') rows.sort((a, b) => Number(a.amount) - Number(b.amount));

  const total = (type: Transaction['type']) =>
    rows.reduce((sum, t) => sum + (t.type === type ? Number(t.amount) : 0), 0).toFixed(2);
  const page = filters.page ?? 1;
  const size = filters.page_size ?? 20;
  return {
    total: rows.length,
    page,
    page_size: size,
    rows: rows.slice((page - 1) * size, page * size),
    income_total: total('income'),
    expense_total: total('expense'),
    has_any: true,
  };
}

function answer(config: InternalAxiosRequestConfig): unknown {
  const { method, url = '' } = config;
  if (method === 'get') {
    if (url === '/transactions') return listTransactions(config.params ?? {});
    // The sample budgets are for one month only
    if (url === '/budgets' && config.params?.month !== DEMO_PERIOD.month) return [];
    return responses[url];
  }
  if (url === '/transactions/recurring/top-up') return { created: 0 }; // the app calls this on its own
  if (url === '/ai/ask') {
    const { question } = JSON.parse(config.data);
    return {
      answer: answers[question] ?? 'In the demo I can only answer the suggested questions below.',
      source: 'app',
      notice: null,
    };
  }
  return undefined;
}

export async function demoAdapter(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  const data = answer(config);
  if (data === undefined) throw new AxiosError(READ_ONLY, 'ERR_DEMO', config);
  return { data, status: 200, statusText: 'OK', headers: {}, config };
}
