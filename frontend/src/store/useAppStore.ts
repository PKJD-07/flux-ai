import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Category } from '../types';

interface AppState {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;

  sidebarOpen: boolean;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;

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
      theme: 'light',
      toggleTheme: () =>
        set((state) => ({ theme: state.theme === 'light' ? 'dark' : 'light' })),
      setTheme: (theme) => set({ theme }),

      sidebarOpen: true,
      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),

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
      partialize: (state) => ({
        theme: state.theme,
        sidebarOpen: state.sidebarOpen,
        periodMonth: state.periodMonth,
        periodYear: state.periodYear,
      }),
    }
  )
);