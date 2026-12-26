import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Category } from '../types';

interface AppState {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;

  // Period for dashboard and other pages
  periodMonth: number;
  periodYear: number;
  setPeriodMonth: (month: number) => void;
  setPeriodYear: (year: number) => void;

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

      // Period for dashboard and other pages
      periodMonth: new Date().getMonth() + 1,
      periodYear: new Date().getFullYear(),
      setPeriodMonth: (month: number) => set({ periodMonth: month }),
      setPeriodYear: (year: number) => set({ periodYear: year }),

      // Categories
      categories: [],
      setCategories: (categories: Category[]) => set({ categories }),
    }),
    {
      name: 'flux-app-storage',
      version: 1,
      // Version 0 saved 'light' even when nobody had chosen it, so start those on dark
      migrate: (saved, version) => {
        const state = saved as AppState;
        return version < 1 ? { ...state, theme: 'dark' as const } : state;
      },
      partialize: (state) => ({
        theme: state.theme,
        periodMonth: state.periodMonth,
        periodYear: state.periodYear,
      }),
    }
  )
);