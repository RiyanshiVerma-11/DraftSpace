import { create } from 'zustand';
import { authApi, getStoredToken, setStoredToken } from '../api/client.ts';
import type { UserProfile } from '../types/floorplan.ts';

interface AuthState {
  user: UserProfile | null;
  loading: boolean;
  initialized: boolean;
  error: string | null;
  initSession: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  loginDemo: () => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: false,
  initialized: false,
  error: null,

  initSession: async () => {
    const token = getStoredToken();
    if (!token) {
      set({ user: null, initialized: true });
      return;
    }
    try {
      const { user } = await authApi.me();
      set({ user, initialized: true });
    } catch {
      setStoredToken(null);
      set({ user: null, initialized: true });
    }
  },

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const { token, user } = await authApi.login({ email, password });
      setStoredToken(token);
      set({ user, loading: false, initialized: true });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Sign in failed.',
      });
      throw err;
    }
  },

  register: async (name, email, password) => {
    set({ loading: true, error: null });
    try {
      const { token, user } = await authApi.register({ name, email, password });
      setStoredToken(token);
      set({ user, loading: false, initialized: true });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Registration failed.',
      });
      throw err;
    }
  },

  loginDemo: async () => {
    set({ loading: true, error: null });
    try {
      const { token, user } = await authApi.demoLogin();
      setStoredToken(token);
      set({ user, loading: false, initialized: true });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Demo login failed.',
      });
      throw err;
    }
  },

  logout: async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore offline logout errors
    }
    setStoredToken(null);
    set({ user: null });
  },

  clearError: () => set({ error: null }),
}));
