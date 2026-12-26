export interface Transaction {
  id: string;
  amount: string;
  type: 'income' | 'expense';
  category_id: string;
  description?: string;
  date: string;
  payment_method?: string;
  notes?: string;
  is_recurring: boolean;
  recurring_frequency?: string;
  recurring_parent_id?: string;
  deleted_at?: string;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  kind: 'income' | 'expense';
  parent_category_id?: string | null;
  is_default: boolean;
  is_custom: boolean;
  deleted_at?: string;
}

export interface Budget {
  id: string;
  category_id: string;
  month: number;
  year: number;
  monthly_limit: string;
  deleted_at?: string;
}

export interface BudgetProgress {
  id: string;
  category_id: string;
  category_name?: string;
  monthly_limit: string;
  spent: string;
  status: 'on_track' | 'warning' | 'over';
}

export interface DashboardSummary {
  income: string;
  expenses: string;
  savings: string;
  savings_rate: string;
}

export interface SpendingByCategory {
  category: string;
  total: string;
}

export interface SpendingTrend {
  year: number;
  month: number;
  total: string;
}

export interface CompareMonths {
  month1_total: string;
  month2_total: string;
  month1_income?: string;
  month2_income?: string;
  delta: string;
}

export interface InsightCard {
  type: 'spending' | 'budget_warning' | 'positive';
  title: string;
  description: string;
  data: Record<string, unknown>;
}

export interface AIAskRequest {
  question: string;
  context_month: number;
  context_year: number;
}

export interface AIAskResponse {
  answer: string;
}

export interface RecurringSeries {
  id: string; // id of the first transaction
  frequency: string;
  start_date: string;
  paused: boolean;
  amount: string;
  type: 'income' | 'expense';
  category_id: string;
  description?: string;
  payment_method?: string;
  notes?: string;
  upcoming: Transaction[];
}

export interface TransactionFilters {
  date_from?: string;
  date_to?: string;
  category_id?: string;
  type?: 'income' | 'expense';
  amount_min?: string;
  amount_max?: string;
  payment_method?: string;
  is_recurring?: boolean;
  recurring_only?: boolean;
  include_deleted?: boolean;
  sort?: 'date' | 'amount' | 'category';
  page?: number;
  page_size?: number;
}

export interface PaginatedResponse<T> {
  total: number;
  page: number;
  page_size: number;
  rows: T[];
}