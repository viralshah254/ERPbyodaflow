import { create } from "zustand";
import { mergeSidebarLayouts, type SidebarLayout } from "@/config/navigation/sidebar-layout";
import {
  fetchSidebarLayoutLayersApi,
  saveMySidebarLayoutApi,
  type SidebarLayoutLayers,
} from "@/lib/api/sidebar-layout";
import { fetchPreferencesApi } from "@/lib/api/preferences";
import { toast } from "sonner";

type State = {
  /** undefined until the first load finishes, so the sidebar does not flash the default order. */
  layers: SidebarLayoutLayers | undefined;
  /** Sidebar is in "customize" mode: handles, hide and pin controls show on every link. */
  editing: boolean;
  setEditing: (editing: boolean) => void;
  load: () => Promise<void>;
  clear: () => void;
  /**
   * Changes the user's own layout. Starts from the layout they see now, so the first edit
   * does not drop what their role or organisation already arranged. Saved at once, rolled back on failure.
   */
  updateMine: (change: (current: SidebarLayout) => SidebarLayout) => Promise<void>;
  resetMine: () => Promise<void>;
};

export function effectiveSidebarLayout(layers: SidebarLayoutLayers | undefined): SidebarLayout | null {
  if (!layers) return null;
  return mergeSidebarLayouts(layers.org, layers.role?.layout, layers.user);
}

let loadSeq = 0;

export const useSidebarLayoutStore = create<State>((set, get) => ({
  layers: undefined,
  editing: false,
  setEditing: (editing) => set({ editing }),

  load: async () => {
    const seq = ++loadSeq;
    try {
      const layers = await fetchSidebarLayoutLayersApi();
      if (seq === loadSeq) set({ layers });
    } catch {
      // Older API without personal layouts: keep showing the organisation layout.
      const org = await fetchPreferencesApi()
        .then((p) => p.sidebarLayout ?? null)
        .catch(() => null);
      if (seq === loadSeq) set({ layers: { org, role: null, user: get().layers?.user ?? null } });
    }
  },

  clear: () => set({ layers: undefined, editing: false }),

  updateMine: async (change) => {
    const before = get().layers ?? { org: null, role: null, user: null };
    const base = mergeSidebarLayouts(before.org, before.role?.layout, before.user) ?? {};
    const own = { ...(before.user ?? {}) };
    const next = change({ ...base });
    // Keep only fields the change touched or the user had already set, so org updates still flow in.
    const changed: SidebarLayout = { ...own };
    for (const key of Object.keys(next) as Array<keyof SidebarLayout>) {
      if (JSON.stringify(next[key]) !== JSON.stringify(base[key]) || key in own) {
        (changed as Record<string, unknown>)[key] = next[key];
      }
    }
    loadSeq++;
    set({ layers: { ...before, user: changed } });
    try {
      // Keep the optimistic copy: with quick successive clicks an older reply must not undo a newer one.
      await saveMySidebarLayoutApi(changed);
    } catch (e) {
      set({ layers: before });
      toast.error(e instanceof Error && e.message ? e.message : "Could not save your sidebar.");
    }
  },

  resetMine: async () => {
    const before = get().layers;
    loadSeq++;
    if (before) set({ layers: { ...before, user: null } });
    try {
      await saveMySidebarLayoutApi(null);
      toast.success("Sidebar back to the default layout.");
    } catch (e) {
      if (before) set({ layers: before });
      toast.error(e instanceof Error && e.message ? e.message : "Could not reset your sidebar.");
    }
  },
}));
