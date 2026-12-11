import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { User, Ticket, Department, Category, Coordinates, Notification } from '@/types';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  setAuth: (user: User, accessToken: string, refreshToken: string) => void;
  clearAuth: () => void;
  updateUser: (user: Partial<User>) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      setAuth: (user, accessToken, refreshToken) =>
        set({ user, accessToken, refreshToken, isAuthenticated: true }),
      clearAuth: () =>
        set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false }),
      updateUser: (userData) =>
        set((state) => ({ user: state.user ? { ...state.user, ...userData } : null })),
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

interface TicketState {
  tickets: Ticket[];
  currentTicket: Ticket | null;
  filters: {
    status?: string;
    priority?: string;
    departmentId?: string;
    categoryId?: string;
    page: number;
    limit: number;
  };
  setTickets: (tickets: Ticket[]) => void;
  addTicket: (ticket: Ticket) => void;
  updateTicket: (id: string, data: Partial<Ticket>) => void;
  removeTicket: (id: string) => void;
  setCurrentTicket: (ticket: Ticket | null) => void;
  setFilters: (filters: Partial<TicketState['filters']>) => void;
  clearFilters: () => void;
}

export const useTicketStore = create<TicketState>((set) => ({
  tickets: [],
  currentTicket: null,
  filters: { page: 1, limit: 20 },
  setTickets: (tickets) => set({ tickets }),
  addTicket: (ticket) => set((state) => ({ tickets: [ticket, ...state.tickets] })),
  updateTicket: (id, data) =>
    set((state) => ({
      tickets: state.tickets.map((t) => (t.id === id ? { ...t, ...data } : t)),
      currentTicket: state.currentTicket?.id === id ? { ...state.currentTicket, ...data } : state.currentTicket,
    })),
  removeTicket: (id) =>
    set((state) => ({
      tickets: state.tickets.filter((t) => t.id !== id),
      currentTicket: state.currentTicket?.id === id ? null : state.currentTicket,
    })),
  setCurrentTicket: (ticket) => set({ currentTicket: ticket }),
  setFilters: (filters) => set((state) => ({ filters: { ...state.filters, ...filters } })),
  clearFilters: () => set({ filters: { page: 1, limit: 20 } }),
}));

interface MapState {
  center: Coordinates;
  zoom: number;
  selectedTicketId: string | null;
  bounds: [[number, number], [number, number]] | null;
  setCenter: (center: Coordinates) => void;
  setZoom: (zoom: number) => void;
  setSelectedTicket: (id: string | null) => void;
  setBounds: (bounds: [[number, number], [number, number]] | null) => void;
  resetMap: () => void;
}

const DEFAULT_CENTER: Coordinates = { latitude: 40.7128, longitude: -74.0060 };

export const useMapStore = create<MapState>((set) => ({
  center: DEFAULT_CENTER,
  zoom: 13,
  selectedTicketId: null,
  bounds: null,
  setCenter: (center) => set({ center }),
  setZoom: (zoom) => set({ zoom }),
  setSelectedTicket: (selectedTicketId) => set({ selectedTicketId }),
  setBounds: (bounds) => set({ bounds }),
  resetMap: () => set({ center: DEFAULT_CENTER, zoom: 13, selectedTicketId: null, bounds: null }),
}));

interface OfflineState {
  isOnline: boolean;
  pendingActions: any[];
  setOnline: (online: boolean) => void;
  addPendingAction: (action: any) => void;
  clearPendingActions: () => void;
}

export const useOfflineStore = create<OfflineState>()(
  persist(
    (set) => ({
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      pendingActions: [],
      setOnline: (isOnline) => set({ isOnline }),
      addPendingAction: (action) => set((state) => ({ pendingActions: [...state.pendingActions, action] })),
      clearPendingActions: () => set({ pendingActions: [] }),
    }),
    {
      name: 'offline-storage',
      storage: createJSONStorage(() => localStorage),
    }
  )
);

interface NotificationState {
  notifications: Notification[];
  unreadCount: number;
  setNotifications: (notifications: Notification[]) => void;
  addNotification: (notification: Notification) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  setUnreadCount: (count: number) => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  notifications: [],
  unreadCount: 0,
  setNotifications: (notifications) => set({ notifications, unreadCount: notifications.filter(n => !n.readAt).length }),
  addNotification: (notification) => set((state) => ({ 
    notifications: [notification, ...state.notifications],
    unreadCount: state.unreadCount + (notification.readAt ? 0 : 1),
  })),
  markAsRead: (id) => set((state) => ({
    notifications: state.notifications.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
    unreadCount: Math.max(0, state.unreadCount - 1),
  })),
  markAllAsRead: () => set((state) => ({
    notifications: state.notifications.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })),
    unreadCount: 0,
  })),
  setUnreadCount: (count) => set({ unreadCount: count }),
}));

interface UIState {
  sidebarOpen: boolean;
  mobileMenuOpen: boolean;
  theme: 'light' | 'dark' | 'system';
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setMobileMenuOpen: (open: boolean) => void;
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarOpen: true,
      mobileMenuOpen: false,
      theme: 'system',
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
      setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen }),
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: 'ui-storage',
      storage: createJSONStorage(() => localStorage),
    }
  )
);