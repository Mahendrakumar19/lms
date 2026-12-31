'use client';

import { create } from 'zustand';
import { API_URL } from '@/services/api';

/**
 * Client-side mirror of the admin-controlled system settings.
 * Reads the public flags endpoint (no auth) — admin panel changes
 * propagate here without any code deployment.
 */

interface SystemState {
  flags: Record<string, any>;
  loaded: boolean;
  loadFlags: () => Promise<void>;
  isEnabled: (key: string, fallback?: boolean) => boolean;
}

export const useSystemStore = create<SystemState>((set, get) => ({
  flags: {},
  loaded: false,

  loadFlags: async () => {
    try {
      const res = await fetch(`${API_URL}/admin/settings/public`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`System settings returned HTTP ${res.status}`);
      const data = await res.json();
      if (!data.success || !data.data) throw new Error('System settings response is unavailable');
      set({ flags: data.data, loaded: true });
    } catch (e) {
      // Fail open: if settings can't be loaded, don't block the student portal
      console.warn('[System] Failed to load public settings, using defaults', e);
      set({ loaded: true });
    }
  },

  isEnabled: (key: string, fallback: boolean = true) => {
    const { flags } = get();
    if (!(key in flags)) return fallback;
    return Boolean(flags[key]);
  }
}));
