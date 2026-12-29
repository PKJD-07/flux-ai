import axios, { type InternalAxiosRequestConfig } from 'axios';
import { isDemo } from '../demo/demoMode';
import type {
  Transaction,
  Category,
  Budget,
  BudgetProgress,
  DashboardSummary,
  SpendingByCategory,
  SpendingTrend,
  CompareMonths,
  InsightCard,
  AIAskRequest,
  AIAskResponse,
  RecurringSeries,
  TransactionFilters,
  PaginatedResponse,
  User,
  OverviewData,
  IncomeData,
  ExpensesData,
  CashFlowData,
  AccountsData,
  AccountInput,
  Transfer,
  GoalsData,
  GoalInput,
  Contribution,
} from '../types';
import { useAuthStore } from '../store/useAuthStore';
import { ensureAwake, forget, heard } from './wake';

const baseURL = import.meta.env.VITE_API_BASE || '/api/v1';

const api = axios.create({
  baseURL,
  withCredentials: true, // send the session cookie
  headers: {
    'Content-Type': 'application/json',
  },
  // The demo answers from a saved copy, so none of its requests reach the server
  ...(isDemo && {
    adapter: async (config: InternalAxiosRequestConfig) => (await import('../demo/demo')).demoAdapter(config),
  }),
});

// After a quiet spell the server may be asleep, so wait for it before sending
api.interceptors.request.use(async (config) => {
  if (!isDemo) await ensureAwake(baseURL);
  return config;
});

// Our server puts this header on every answer, so anything without it came from in front of it
const fromServer = (response?: { headers: object }) => Boolean(response && 'x-request-id' in response.headers);

api.interceptors.response.use(
  (response) => {
    if (fromServer(response)) heard();
    return response;
  },
  async (error) => {
    const config = error.config as (InternalAxiosRequestConfig & { retried?: boolean }) | undefined;
    let unconfirmed = false; // a save that may or may not have happened
    if (fromServer(error.response)) {
      heard();
    } else if (config && !isDemo && (!error.response || [502, 503, 504].includes(error.response.status))) {
      forget();
      // Reading again is harmless. A save is never repeated: it may already have been done
      if (config.method === 'get' && !config.retried) {
        config.retried = true;
        return api(config);
      }
      unconfirmed = config.method !== 'get';
    }
    // Not the body: it can hold what the user typed
    console.error('API Error:', error.response?.status ?? error.message, error.config?.url);
    // Screens show error.message, so put the backend's own message there
    let data = error.response?.data;
    // Downloads ask for a blob, so their error body has to be read out of it
    if (data instanceof Blob) {
      try {
        data = JSON.parse(await data.text());
      } catch {
        data = undefined; // not JSON, keep the fallback message
      }
    }
    const detail = data?.detail;
    if (typeof detail === 'string') {
      error.message = detail;
    } else if (Array.isArray(detail)) {
      // Validation errors (422) come as a list
      error.message = detail.map((d) => `${d.loc?.[d.loc.length - 1]}: ${d.msg}`).join(', ');
    } else if (typeof detail?.message === 'string') {
      error.message = detail.message;
    } else if (error.response?.status >= 500) {
      error.message = 'The server hit an error. Please try again.';
    }
    // Saying "try again" here could record the same money twice
    if (unconfirmed) error.message = 'We could not confirm that this was saved. Check before trying again.';
    // The session ran out or was signed out elsewhere
    if (error.response?.status === 401) useAuthStore.getState().expire();
    return Promise.reject(error);
  }
);

export const authApi = {
  me: () => api.get<User>('/auth/me'),

  google: (credential: string, confirm_adult: boolean) =>
    api.post<User>('/auth/google', { credential, confirm_adult }),

  signOut: () => api.post('/auth/sign-out'),
};

export const accountApi = {
  export: () => api.get('/account/export', { responseType: 'blob' }),

  delete: (confirm: string) => api.delete('/account', { data: { confirm } }),
};

// The user's bank and cash accounts (accountApi above is the sign-in account)
export const bankApi = {
  list: () => api.get<AccountsData>('/accounts'),
  create: (data: AccountInput) => api.post('/accounts', data),
  update: (id: string, data: AccountInput) => api.patch(`/accounts/${id}`, data),
  delete: (id: string) => api.delete(`/accounts/${id}`),
  transfers: () => api.get<Transfer[]>('/transfers'),
  transfer: (data: { from_account_id: string; to_account_id: string; amount: string; date: string; note?: string }) =>
    api.post('/transfers', data),
  deleteTransfer: (id: string) => api.delete(`/transfers/${id}`),
};

export const goalApi = {
  list: () => api.get<GoalsData>('/goals'),
  create: (data: GoalInput) => api.post('/goals', data),
  update: (id: string, data: Partial<GoalInput> & { saved?: string }) => api.patch(`/goals/${id}`, data),
  delete: (id: string) => api.delete(`/goals/${id}`),
  contributions: (id: string) => api.get<Contribution[]>(`/goals/${id}/contributions`),
  contribute: (id: string, data: { amount: string; date: string; note?: string }) =>
    api.post(`/goals/${id}/contributions`, data),
};

export const learnApi = {
  done: () => api.get<string[]>('/learn/done'),
  mark: (slug: string, done: boolean) => api.post('/learn/done', { slug, done }),
};

export const transactionApi = {
  list: (filters: TransactionFilters = {}) =>
    api.get<PaginatedResponse<Transaction>>('/transactions', { params: filters }),

  listRecurringSeries: () =>
    api.get<RecurringSeries[]>('/transactions/recurring-series'),

  get: (id: string) =>
    api.get<Transaction>(`/transactions/${id}`),

  topUpRecurring: () =>
    api.post<{ created: number }>('/transactions/recurring/top-up'),

  pauseSeries: (id: string) =>
    api.post(`/transactions/${id}/pause`),

  resumeSeries: (id: string) =>
    api.post(`/transactions/${id}/resume`),

  create: (data: Omit<Transaction, 'id' | 'is_recurring' | 'recurring_frequency' | 'recurring_parent_id'> & {
    is_recurring?: boolean;
    recurring_frequency?: string | null;
  }) =>
    api.post<Transaction>('/transactions', data),

  update: (id: string, data: Partial<Transaction>, scope: 'this' | 'future' = 'this') =>
    api.patch<Transaction>(`/transactions/${id}`, data, { params: { scope } }),

  delete: (id: string, scope: 'this' | 'future' = 'this') =>
    api.delete(`/transactions/${id}`, { params: { scope } }),

  restore: (id: string) =>
    api.post<Transaction>(`/transactions/${id}/restore`),

  // Only works on a transaction that is already in the trash
  deletePermanently: (id: string) =>
    api.delete(`/transactions/${id}/permanent`),

  listTrash: (filters: TransactionFilters = {}) =>
    api.get<PaginatedResponse<Transaction>>('/transactions/trash', { params: filters }),
};

export const categoryApi = {
  list: (includeDeleted = false) =>
    api.get<Category[]>('/categories', { params: { include_deleted: includeDeleted } }),

  create: (name: string, parent_id?: string, kind?: Category['kind']) =>
    api.post<Category>('/categories', { name, parent_category_id: parent_id ?? null, kind }),

  // null moves the category back to top level
  update: (id: string, name: string, parent_id?: string) =>
    api.patch<Category>(`/categories/${id}`, { name, parent_category_id: parent_id ?? null }),

  delete: (id: string) =>
    api.delete(`/categories/${id}`),

  restore: (id: string) =>
    api.post<Category>(`/categories/${id}/restore`),
};

export const budgetApi = {
  list: (month: number, year: number) =>
    api.get<BudgetProgress[]>('/budgets', { params: { month, year } }),

  get: (id: string) =>
    api.get<Budget>(`/budgets/${id}`),

  create: (data: { category_id: string; month: number; year: number; monthly_limit: string }) =>
    api.post<Budget>('/budgets', data),

  update: (id: string, monthly_limit: string) =>
    api.patch<Budget>(`/budgets/${id}`, { monthly_limit }),

  delete: (id: string) =>
    api.delete(`/budgets/${id}`),

  restore: (id: string) =>
    api.post<Budget>(`/budgets/${id}/restore`),

  copyPrevious: (month: number, year: number) =>
    api.post<{ copied: number }>('/budgets/copy-previous', null, { params: { month, year } }),
};

export const dashboardApi = {
  overview: (month: number, year: number) =>
    api.get<OverviewData>('/dashboard/overview', { params: { month, year } }),

  income: (month: number, year: number) =>
    api.get<IncomeData>('/dashboard/income', { params: { month, year } }),

  expenses: (month: number, year: number) =>
    api.get<ExpensesData>('/dashboard/expenses', { params: { month, year } }),

  cashFlow: (month: number, year: number) =>
    api.get<CashFlowData>('/dashboard/cash-flow', { params: { month, year } }),

  summary: (month: number, year: number) =>
    api.get<DashboardSummary>('/dashboard/summary', { params: { month, year } }),

  spendingByCategory: (month: number, year: number) =>
    api.get<SpendingByCategory[]>('/dashboard/spending-by-category', { params: { month, year } }),

  spendingTrend: (months = 12) =>
    api.get<SpendingTrend[]>('/dashboard/spending-trend', { params: { months } }),

  compare: (month1: number, year1: number, month2: number, year2: number) =>
    api.get<CompareMonths>('/dashboard/compare', { params: { month1, year1, month2, year2 } }),

  budgetProgress: (month: number, year: number) =>
    api.get<BudgetProgress[]>('/dashboard/budget-progress', { params: { month, year } }),

  spendingByTopCategory: (month: number, year: number) =>
    api.get<SpendingByCategory[]>('/dashboard/spending-by-top-category', { params: { month, year } }),
};

export const aiApi = {
  ask: (data: AIAskRequest) =>
    api.post<AIAskResponse>('/ai/ask', data),

  insights: (month: number, year: number) =>
    api.get<InsightCard[]>('/ai/insights', { params: { month, year } }),

  suggestions: (month: number, year: number) =>
    api.get<string[]>('/ai/suggestions', { params: { month, year } }),
};

export const importExportApi = {
  exportCsv: (filters: TransactionFilters = {}) =>
    api.get('/import-export/export/csv', {
      params: filters,
      responseType: 'blob',
    }),

  previewImport: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/import-export/import/csv/preview', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  // Counts the rows already recorded. Saves nothing
  checkImport: (file: File, mapping: Record<string, string>) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('mapping', JSON.stringify(mapping));
    return api.post<{ duplicates: number }>('/import-export/import/csv/check', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  confirmImport: (file: File, mapping: Record<string, string>, includeDuplicates: boolean) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('mapping', JSON.stringify(mapping));
    formData.append('include_duplicates', String(includeDuplicates));
    return api.post('/import-export/import/csv/confirm', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};

export async function downloadTransactionsCsv() {
  const res = await importExportApi.exportCsv();
  const url = URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  // en-CA gives YYYY-MM-DD
  link.download = `transactions-${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export const receiptApi = {
  upload: (transactionId: string, file: File) => {
    const formData = new FormData();
    formData.append('transaction_id', transactionId);
    formData.append('file', file);
    return api.post('/receipts', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  get: (id: string) =>
    api.get(`/receipts/${id}`, { responseType: 'blob' }),

  listForTransaction: (transactionId: string) =>
    api.get(`/receipts/transaction/${transactionId}`),

  delete: (id: string) =>
    api.delete(`/receipts/${id}`),
};

export default api;