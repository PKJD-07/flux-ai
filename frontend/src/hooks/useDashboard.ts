import { useState, useEffect, useCallback } from 'react';
import { dashboardApi, aiApi } from '../services/api';
import {
  DashboardSummary,
  SpendingByCategory,
  SpendingTrend,
  BudgetProgress,
  CompareMonths,
  InsightCard,
} from '../types';

interface DashboardData {
  summary: DashboardSummary | null;
  spendingByCategory: SpendingByCategory[];
  spendingTrend: SpendingTrend[];
  budgetProgress: BudgetProgress[];
  compareMonths: CompareMonths | null;
  insights: InsightCard[];
  isLoading: boolean;
  error: string | null;
}

export function useDashboard(month: number, year: number) {
  const [data, setData] = useState<DashboardData>({
    summary: null,
    spendingByCategory: [],
    spendingTrend: [],
    budgetProgress: [],
    compareMonths: null,
    insights: [],
    isLoading: true,
    error: null,
  });

  const fetchDashboard = useCallback(async () => {
    let mounted = true;
    setData((prev) => ({ ...prev, isLoading: true, error: null }));

    try {
      const [
        summaryRes,
        spendingByCategoryRes,
        spendingTrendRes,
        budgetProgressRes,
        insightsRes,
      ] = await Promise.all([
        dashboardApi.summary(month, year),
        dashboardApi.spendingByCategory(month, year),
        dashboardApi.spendingTrend(12),
        dashboardApi.budgetProgress(month, year),
        // Insights are extra: if they fail, the rest of the dashboard still loads
        aiApi.insights(month, year).catch(() => ({ data: [] as InsightCard[] })),
      ]);

      // Calculate previous month for comparison
      let prevMonth = month - 1;
      let prevYear = year;
      if (prevMonth === 0) {
        prevMonth = 12;
        prevYear = year - 1;
      }

      const compareRes = await dashboardApi.compare(prevMonth, prevYear, month, year);

      if (mounted) {
        setData({
          summary: summaryRes.data,
          spendingByCategory: spendingByCategoryRes.data,
          spendingTrend: spendingTrendRes.data,
          budgetProgress: budgetProgressRes.data,
          compareMonths: compareRes.data,
          insights: insightsRes.data,
          isLoading: false,
          error: null,
        });
      }
    } catch (err) {
      if (mounted) {
        setData((prev) => ({
          ...prev,
          isLoading: false,
          error: err instanceof Error ? err.message : 'Failed to load dashboard',
        }));
      }
    }
  }, [month, year]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  return { ...data, refetch: fetchDashboard };
}