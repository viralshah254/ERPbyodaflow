import { create } from "zustand";

interface UIState {
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  rightPanelOpen: boolean;
  commandPaletteOpen: boolean;
  theme: "light" | "dark" | "system";
  notifications: Notification[];
  /** Persisted: compact mode toggle */
  compactMode: boolean;

  /** Bumped when org sidebar layout prefs change so AppSidebar refetches without a full reload. */
  sidebarPreferencesRevision: number;

  bumpSidebarPreferencesRevision: () => void;

  setCommandPaletteOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setRightPanelOpen: (open: boolean) => void;
  toggleRightPanel: () => void;
  setTheme: (theme: "light" | "dark" | "system") => void;
  setCompactMode: (v: boolean) => void;
  addNotification: (notification: Notification) => void;
  removeNotification: (id: string) => void;
}

interface Notification {
  id: string;
  type: "info" | "success" | "warning" | "error";
  title: string;
  message?: string;
  duration?: number;
}

export const useUIStore = create<UIState>((set) => ({
  sidebarOpen: true,
  /** Auto-hide by default: the sidebar folds to its icon rail and opens on hover. Pinning it open is remembered. */
  sidebarCollapsed: true,
  rightPanelOpen: true,
  commandPaletteOpen: false,
  theme: "system",
  notifications: [],
  compactMode: false,
  sidebarPreferencesRevision: 0,

  bumpSidebarPreferencesRevision: () =>
    set((s) => ({ sidebarPreferencesRevision: s.sidebarPreferencesRevision + 1 })),

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setSidebarCollapsed: (collapsed) => {
    set({ sidebarCollapsed: collapsed });
    if (typeof window !== "undefined") localStorage.setItem("odaflow_sidebar_pinned_open", String(!collapsed));
  },
  setRightPanelOpen: (open) => {
    set({ rightPanelOpen: open });
    if (typeof window !== "undefined") localStorage.setItem("odaflow_right_panel", String(open));
  },
  toggleRightPanel: () => set((s) => {
    const next = !s.rightPanelOpen;
    if (typeof window !== "undefined") localStorage.setItem("odaflow_right_panel", String(next));
    return { rightPanelOpen: next };
  }),
  setTheme: (theme) => set({ theme }),
  setCompactMode: (v) => {
    set({ compactMode: v });
    if (typeof window !== "undefined") localStorage.setItem("odaflow_compact_mode", String(v));
  },
  addNotification: (notification) =>
    set((state) => ({
      notifications: [...state.notifications, notification],
    })),
  removeNotification: (id) =>
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    })),
}));

