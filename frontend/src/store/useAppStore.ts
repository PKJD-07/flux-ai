import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEMO_PERIOD, isDemo } from '../demo/demoMode';
import type { Category } from '../types';
import { setDateFormat, todayIST, type DateFormat } from '../utils/format';

interface AppState {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;

  dateFormat: DateFormat;
  chooseDateFormat: (format: DateFormat) => void;

  // Period for dashboard and other pages
  periodMonth: number;
  periodYear: number;
  setPeriodMonth: (month: number) => void;
  setPeriodYear: (year: number) => void;
  setPeriod: (month: number, year: number) => void;

  // Categories
  categories: Category[];
  setCategories: (categories: Category[]) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: 'dark',
      toggleTheme: () =>
        set((state) => ({ theme: state.theme === 'light' ? 'dark' : 'light' })),
      setTheme: (theme) => set({ theme }),

      dateFormat: 'DD MMM YYYY',
      chooseDateFormat: (dateFormat) => {
        setDateFormat(dateFormat);
        set({ dateFormat });
      },

      // The month every page shows. Not saved: each visit starts on the current month.
      periodMonth: isDemo ? DEMO_PERIOD.month : Number(todayIST().slice(5, 7)),
      periodYear: isDemo ? DEMO_PERIOD.year : Number(todayIST().slice(0, 4)),
      setPeriodMonth: (month: number) => set({ periodMonth: month }),
      setPeriodYear: (year: number) => set({ periodYear: year }),
      setPeriod: (month: number, year: number) => set({ periodMonth: month, periodYear: year }),

      // Categories
      categories: [],
      setCategories: (categories: Category[]) => set({ categories }),
    }),
    {
      name: 'flux-app-storage',
      version: 2,
      migrate: (saved, version) => {
        // Versions 0 and 1 also saved the month, which must not come back
        const { periodMonth, periodYear, ...state } = saved as AppState;
        // Version 0 saved 'light' even when nobody had chosen it, so start those on dark
        return version < 1 ? { ...state, theme: 'dark' as const } : state;
      },
      partialize: (state) => ({ theme: state.theme, dateFormat: state.dateFormat }),
      onRehydrateStorage: () => (state) => {
        if (state?.dateFormat) setDateFormat(state.dateFormat);
      },
    }
  )
);