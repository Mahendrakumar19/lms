import { create } from 'zustand';
import Cookies from 'js-cookie';

export interface User {
  id: string;
  fullName: string;
  email: string;
  mobile?: string;
  role: 'student' | 'faculty' | 'admin';
  avatarUrl?: string;
  targetExam?: string;
  isEmailVerified?: boolean;
  isSuperAdmin?: boolean;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setAuth: (user: User, token: string) => void;
  setUser: (user: User) => void;
  logout: () => void;
  clearAuth: () => void;
  initAuth: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: true,

  setAuth: (user: User, token: string) => {
    Cookies.set('token', token, { expires: 30 });
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', token);
    set({ user, token, isAuthenticated: true, isLoading: false });
  },

  setUser: (user: User) => {
    localStorage.setItem('user', JSON.stringify(user));
    set({ user });
  },

  logout: () => {
    Cookies.remove('token');
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    set({ user: null, token: null, isAuthenticated: false, isLoading: false });
  },

  clearAuth: () => {
    Cookies.remove('token');
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    set({ user: null, token: null, isAuthenticated: false, isLoading: false });
  },

  initAuth: () => {
    console.log('[authStore] initAuth called');
    try {
      const storedToken = localStorage.getItem('token') || Cookies.get('token');
      const storedUser = localStorage.getItem('user');
      console.log('[authStore] localStorage token:', storedToken ? 'present' : 'null');
      console.log('[authStore] localStorage user:', storedUser ? 'present' : 'null');

      if (storedToken && storedUser) {
        set({
          token: storedToken,
          user: JSON.parse(storedUser),
          isAuthenticated: true,
          isLoading: false
        });
        console.log('[authStore] Auth restored from localStorage');
      } else {
        set({ user: null, token: null, isAuthenticated: false, isLoading: false });
        console.log('[authStore] No auth found in localStorage');
      }
    } catch (err) {
      console.error('[authStore] initAuth error:', err);
      set({ user: null, token: null, isAuthenticated: false, isLoading: false });
    }
  }
}));
