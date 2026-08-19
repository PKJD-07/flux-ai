import { useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import { formatINR, formatPercent } from '../utils/format';
import { useAppStore } from '../store/useAppStore';
import { useDashboard } from '../hooks/useDashboard';
import { StatCard } from '../components/dashboard/StatCard';
import { SpendingByCategory } from '../components/dashboard/SpendingByCategory';
import { TrendLine } from '../components/dashboard/TrendLine';
import { BudgetProgress } from '../components/dashboard/BudgetProgress';
import { InsightsGrid } from '../components/dashboard/InsightCard';
import { Card } from '../components/ui/Card';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function Dashboard() {
  const { periodMonth, periodYear, setPeriodMonth, setPeriodYear } = useAppStore();
  const [viewMode, setViewMode] = useState<'pie' | 'bar'>('pie');

  const {
    summary,
    spendingByCategory,
    spendingTrend,
    budgetProgress,
    compareMonths,
    insights,
    isLoading,
    error,
    refetch,
  } = useDashboard(periodMonth, periodYear);

  const handleMonthChange = (delta: number) => {
    let newMonth = periodMonth + delta;
    let newYear = periodYear;

    if (newMonth > 12) {
      newMonth = 1;
      newYear += 1;
    } else if (newMonth < 1) {
      newMonth = 12;
      newYear -= 1;
    }

    setPeriodMonth(newMonth);
    setPeriodYear(newYear);
  };

  if (isLoading) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="space-y-6"
      >
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Dashboard</h1>
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-gray-400" />
            <span className="text-gray-500 dark:text-gray-400">
              {MONTHS[periodMonth - 1]} {periodYear}
            </span>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white dark:bg-gray-800 rounded-xl p-6 border border-gray-200 dark:border-gray-700 animate-pulse">
              <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/4 mb-2" />
              <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-3/4" />
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 border border-gray-200 dark:border-gray-700 animate-pulse h-64" />
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 border border-gray-200 dark:border-gray-700 animate-pulse h-64" />
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-xl p-6 border border-gray-200 dark:border-gray-700 animate-pulse h-64" />
      </motion.div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-12">
        <p className="text-red-500">Error: {error}</p>
        <button
          onClick={refetch}
          className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const income = parseFloat(summary?.income || '0');
  const expenses = parseFloat(summary?.expenses || '0');
  const savings = parseFloat(summary?.savings || '0');
  const savingsRate = parseFloat(summary?.savings_rate || '0');

  const prevIncome = parseFloat(compareMonths?.month1_income || '0');
  const currIncome = parseFloat(compareMonths?.month2_income || '0');
  const incomeDelta = currIncome - prevIncome;
  const incomeDeltaPct = prevIncome > 0 ? (incomeDelta / prevIncome) * 100 : 0;

  const prevExpenses = parseFloat(compareMonths?.month1_total || '0');
  const currExpenses = parseFloat(compareMonths?.month2_total || '0');
  const expenseDelta = currExpenses - prevExpenses;
  const expenseDeltaPct = prevExpenses > 0 ? (expenseDelta / prevExpenses) * 100 : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="space-y-6"
    >
      {/* Header with period selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Dashboard</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">Track your finances at a glance</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => handleMonthChange(-1)}
            className="p-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
            <Calendar className="w-5 h-5 text-gray-400" />
            <span className="font-medium text-gray-900 dark:text-gray-100">
              {MONTHS[periodMonth - 1]} {periodYear}
            </span>
          </div>
          <button
            onClick={() => handleMonthChange(1)}
            className="p-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
            aria-label="Next month"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Income"
          value={formatINR(income)}
          prefix="₹"
          icon={<div className="w-6 h-6 bg-green-500 rounded-lg flex items-center justify-center"><svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg></div>}
          trend={{
            value: `${incomeDelta >= 0 ? '+' : ''}${formatINR(incomeDelta)} (${incomeDeltaPct >= 0 ? '+' : ''}${incomeDeltaPct.toFixed(1)}%) vs last month`,
            isPositive: incomeDelta >= 0,
          }}
        />
        <StatCard
          title="Expenses"
          value={formatINR(expenses)}
          prefix="₹"
          icon={<div className="w-6 h-6 bg-red-500 rounded-lg flex items-center justify-center"><svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7H4a2 2 0 01-2-2V5a2 2 0 012-2h16a2 2 0 012 2v2a2 2 0 01-2 2m-5 9a2 2 0 01-2-2v-2a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 12v4m0 4h.01" /></svg></div>}
          trend={{
            value: `${expenseDelta >= 0 ? '+' : ''}${formatINR(expenseDelta)} (${expenseDeltaPct >= 0 ? '+' : ''}${expenseDeltaPct.toFixed(1)}%)`,
            isPositive: expenseDelta <= 0,
          }}
        />
        <StatCard
          title="Savings"
          value={formatINR(savings)}
          prefix="₹"
          icon={<div className="w-6 h-6 bg-blue-500 rounded-lg flex items-center justify-center"><svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg></div>}
        />
        <StatCard
          title="Savings Rate"
          value={formatPercent(savingsRate)}
          icon={<div className="w-6 h-6 bg-purple-500 rounded-lg flex items-center justify-center"><svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg></div>}
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Spending by Category</h2>
            <div className="flex gap-1 bg-gray-100 dark:bg-gray-700 rounded-lg p-1">
              <button
                onClick={() => setViewMode('pie')}
                className={`px-3 py-1 text-sm rounded transition-colors ${
                  viewMode === 'pie'
                    ? 'bg-white dark:bg-gray-800 shadow-sm text-gray-900 dark:text-gray-100'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                Pie
              </button>
              <button
                onClick={() => setViewMode('bar')}
                className={`px-3 py-1 text-sm rounded transition-colors ${
                  viewMode === 'bar'
                    ? 'bg-white dark:bg-gray-800 shadow-sm text-gray-900 dark:text-gray-100'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                Bar
              </button>
            </div>
          </div>
          <SpendingByCategory data={spendingByCategory} view={viewMode} />
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Spending Trend (12 Months)</h2>
          <TrendLine data={spendingTrend} />
        </Card>
      </div>

      {/* Budget Progress & Insights */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <BudgetProgress budgets={budgetProgress} />
        </Card>

        <Card>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Insights</h2>
          <InsightsGrid insights={insights} />
        </Card>
      </div>
    </motion.div>
  );
}