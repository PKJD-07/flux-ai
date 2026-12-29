export interface Transaction {
  id: string;
  amount: string;
  type: 'income' | 'expense';
  category_id: string;
  account_id?: string | null;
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
  remaining: string; // negative once the limit is passed
  percent_used: string;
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
  ai: boolean; // false when the app wrote the sentence itself
  type: 'budget_warning' | 'goal' | 'payment' | 'category' | 'savings';
  title: string;
  description: string;
  name: string; // the category or goal it is about, if any
  question: string; // the follow-up to offer in Ask Flux
  data: Record<string, unknown>;
}

export interface AIExchange {
  question: string;
  answer: string;
}

export interface AIAskRequest {
  question: string;
  context_month: number;
  context_year: number;
  history: AIExchange[];
}

export interface AIAskResponse {
  answer: string;
  source: 'ai' | 'app';
  notice: string | null;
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
  sort?: 'date' | 'date_asc' | 'amount' | 'amount_asc' | 'category';
  q?: string; // searches descriptions
  page?: number;
  page_size?: number;
}

export interface PaginatedResponse<T> {
  total: number;
  page: number;
  page_size: number;
  rows: T[];
  // Over every matching row, not just this page
  income_total: string;
  expense_total: string;
  has_any: boolean; // false only when the user has no transactions at all
}

export interface IncomeSource {
  category_id: string;
  category_name: string;
  recurring: boolean;
  total: string;
  count: number;
  percent: string;
}

export interface IncomeData {
  has_transactions: boolean;
  first_date: string | null; // the user's first transaction
  total: string;
  recurring_total: string;
  variable_total: string;
  sources: IncomeSource[];
  history: { year: number; month: number; total: string }[];
}

export interface ExpenseCategory {
  category_id: string;
  category_name: string;
  total: string;
  percent: string | null; // null when nothing was spent this month
  previous: string;
  change: string;
  change_percent: string | null; // null when there was nothing last month
}

export interface ExpensesData {
  has_transactions: boolean;
  first_date: string | null;
  total: string;
  categories: ExpenseCategory[];
  history: { year: number; month: number; total: string }[];
}

export interface CashFlowData {
  has_transactions: boolean;
  first_date: string | null;
  months: { year: number; month: number; income: string; expenses: string; net: string; savings_rate: string | null }[];
  totals: { income: string; expenses: string; net: string };
  net_range: { min: string; average: string; max: string } | null;
}

export type AccountType = 'savings' | 'current' | 'salary' | 'cash' | 'credit';

export interface Account {
  id: string;
  name: string;
  bank: string | null;
  type: AccountType;
  last4: string | null;
  opening_balance: string; // negative means money owed
  opening_date: string;
  balance: string;
}

export interface AccountsData {
  accounts: Account[];
  total: string;
  assets: string;
  liabilities: string;
}

export type AccountInput = Omit<Account, 'id' | 'balance'>;

export interface Transfer {
  id: string;
  from_account_id: string | null; // null once that account is deleted
  to_account_id: string | null;
  amount: string;
  date: string;
  note: string | null;
}

export interface Goal {
  id: string;
  name: string;
  icon: string;
  target_amount: string;
  target_date: string;
  monthly_contribution: string;
  saved: string;
  remaining: string;
  percent: string;
  monthly_needed: string | null; // null once finished or past its date
  status: 'done' | 'overdue' | 'on_track' | 'behind';
}

export interface GoalsData {
  goals: Goal[];
  total_saved: string;
  total_target: string;
}

export type GoalInput = Pick<Goal, 'name' | 'icon' | 'target_amount' | 'target_date' | 'monthly_contribution'>;

export interface Contribution {
  id: string;
  amount: string; // negative is a withdrawal
  date: string;
  note: string | null;
}

export interface OverviewData {
  has_transactions: boolean;
  first_date: string | null;
  income: string;
  expenses: string;
  savings: string;
  savings_rate: string | null; // null when there is no income
  cash_flow: { year: number; month: number; income: string; expenses: string; net: string }[];
  budgets: BudgetProgress[];
  budgets_at_risk: number;
  recent: (Transaction & { category_name: string })[];
  net_position: string | null; // null until there is an account
  account_count: number;
  goals: Goal[];
}