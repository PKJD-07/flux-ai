import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { AskFluxChat } from '../components/ask-flux/AskFluxChat';
import { useAppStore } from '../store/useAppStore';
import { formatINR, formatPercent } from '../utils/format';
import { dashboardApi } from '../services/api';
import type { DashboardSummary } from '../types';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function AskFlux() {
  const { periodMonth, periodYear, setPeriodMonth, setPeriodYear } = useAppStore();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);

  const fetchSummary = async (month: number, year: number) => {
    setIsLoadingSummary(true);
    try {
      const res = await dashboardApi.summary(month, year);
      setSummary(res.data);
    } catch (err) {
      console.error('Failed to fetch summary:', err);
    } finally {
      setIsLoadingSummary(false);
    }
  };

  useEffect(() => {
    fetchSummary(periodMonth, periodYear);
  }, [periodMonth, periodYear]);

  const handlePrevMonth = () => {
    if (periodMonth === 1) {
      setPeriodMonth(12);
      setPeriodYear(periodYear - 1);
    } else {
      setPeriodMonth(periodMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (periodMonth === 12) {
      setPeriodMonth(1);
      setPeriodYear(periodYear + 1);
    } else {
      setPeriodMonth(periodMonth + 1);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header with Period Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={handlePrevMonth} className="p-2">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-lg font-semibold text-gray-900 dark:text-gray-100 min-w-[160px] text-center">
              {MONTHS[periodMonth - 1]} {periodYear}
            </span>
            <Button variant="ghost" size="sm" onClick={handleNextMonth} className="p-2">
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg border border-indigo-200 dark:border-indigo-800">
            <Calendar className="w-4 h-4 text-indigo-500" />
            <span className="text-sm font-medium text-indigo-700 dark:text-indigo-300">
              AI Context Period
            </span>
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Income</p>
              <p className="text-2xl font-bold text-green-500 mt-1">
                {summary ? formatINR(summary.income) : isLoadingSummary ? '...' : '₹0'}
              </p>
            </div>
            <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
              <span className="w-6 h-6 text-green-500">+</span>
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Expenses</p>
              <p className="text-2xl font-bold text-red-500 mt-1">
                {summary ? formatINR(summary.expenses) : isLoadingSummary ? '...' : '₹0'}
              </p>
            </div>
            <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
              <span className="w-6 h-6 text-red-500">−</span>
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Savings</p>
              <p className={`text-2xl font-bold mt-1 ${summary && parseFloat(summary.savings) >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                {summary ? formatINR(summary.savings) : isLoadingSummary ? '...' : '₹0'}
              </p>
            </div>
            <div className={`p-3 rounded-lg ${summary && parseFloat(summary.savings) >= 0 ? 'bg-green-50 dark:bg-green-900/20' : 'bg-red-50 dark:bg-red-900/20'}`}>
              <span className="w-6 h-6">{summary && parseFloat(summary.savings) >= 0 ? '✓' : '⚠'}</span>
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Savings Rate</p>
              <p className="text-2xl font-bold text-indigo-500 mt-1">
                {summary ? formatPercent(summary.savings_rate) : isLoadingSummary ? '...' : '0%'}
              </p>
            </div>
            <div className="p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg">
              <span className="w-6 h-6 text-indigo-500">%</span>
            </div>
          </div>
        </Card>
      </div>

      {/* Chat Interface */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="h-[calc(100vh-320px)] min-h-[500px] max-h-[700px]"
      >
        <AskFluxChat month={periodMonth} year={periodYear} />
      </motion.div>
    </div>
  );
}