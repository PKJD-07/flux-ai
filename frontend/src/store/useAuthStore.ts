import { create } from 'zustand';
import { authApi } from '../services/api';
import { useAppStore } from './useAppStore';
import type { User } from '../types';

interface AuthState {
  // 'offline' means the server could not be asked, not that the user is signed out
  status: 'loading' | 'signedIn' | 'signedOut' | 'offline';
  user: User | null;
  expired: boolean;
  load: () => Promise<void>;
  signedIn: (user: User) => void;
  expire: () => void;
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: 'loading',
  user: null,
  expired: false,

  load: async () => {
    set({ status: 'loading' });
    try {
      const res = await authApi.me();
      get().signedIn(res.data);
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      set({ status: status === 401 ? 'signedOut' : 'offline' });
    }
  },

  signedIn: (user) => set({ status: 'signedIn', user, expired: false }),

  // Called when any request comes back 401
  expire: () => {
    if (get().status !== 'signedIn') return;
    useAppStore.getState().setCategories([]); // do not show them to the next person
    set({ status: 'signedOut', user: null, expired: true });
  },
}));
