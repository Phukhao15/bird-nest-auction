/**
 * Global Zustand store — auth + realtime bid state
 */
import { create } from 'zustand';

interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'SELLER' | 'BUYER' | 'EXPERT' | 'ADMIN';
}

interface BidStatus {
  productId: string;
  isWinning: boolean;
}

interface AuctionState {
  // Auth
  user: User | null;
  token: string | null;
  setAuth: (user: User, token: string) => void;
  logout: () => void;

  // Bid statuses (buyer: blue/red per product)
  bidStatuses: Record<string, boolean>; // productId -> isWinning
  setBidStatus: (productId: string, isWinning: boolean) => void;

  // Table timers
  tableTimers: Record<string, number>; // tableId -> secondsLeft
  setTableTimer: (tableId: string, seconds: number) => void;

  // Notifications
  unreadCount: number;
  incrementUnread: () => void;
  clearUnread: () => void;
}

export const useStore = create<AuctionState>((set) => ({
  // ── Auth ──
  user: typeof window !== 'undefined'
    ? JSON.parse(localStorage.getItem('user') || 'null')
    : null,
  token: typeof window !== 'undefined' ? localStorage.getItem('token') : null,

  setAuth: (user, token) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', token);
    set({ user, token });
  },

  logout: () => {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    set({ user: null, token: null });
  },

  // ── Bid statuses ──
  bidStatuses: {},
  setBidStatus: (productId, isWinning) =>
    set((s) => ({ bidStatuses: { ...s.bidStatuses, [productId]: isWinning } })),

  // ── Timers ──
  tableTimers: {},
  setTableTimer: (tableId, seconds) =>
    set((s) => ({ tableTimers: { ...s.tableTimers, [tableId]: seconds } })),

  // ── Notifications ──
  unreadCount: 0,
  incrementUnread: () => set((s) => ({ unreadCount: s.unreadCount + 1 })),
  clearUnread: () => set({ unreadCount: 0 }),
}));
