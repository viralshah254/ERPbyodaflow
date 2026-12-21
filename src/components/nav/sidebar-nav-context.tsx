"use client";

import * as React from "react";

export type SidebarNavContextValue = {
  /** The single link drawn as the current page. */
  activeId: string | null;
  /** Parents of the current link: they open and get the soft "inside" mark. */
  ancestorIds: ReadonlySet<string>;
  activeSectionId: string | null;
  collapsed: boolean;
  /** Customize mode: drag handles, hide and pin controls on every link. */
  editing: boolean;
  hiddenKeys: ReadonlySet<string>;
  pinnedKeys: ReadonlySet<string>;
  /** Users without a live API (demo) cannot save a personal layout. */
  canCustomize: boolean;
  /** Open/closed state, saved on the user's account so it follows them to any device. */
  isSectionOpen: (key: string) => boolean;
  setSectionOpen: (key: string, open: boolean) => void;
  isGroupOpen: (key: string) => boolean;
  setGroupOpen: (key: string, open: boolean) => void;
  onNavigate: (id: string) => void;
  togglePin: (key: string) => void;
  toggleHidden: (key: string) => void;
};

const SidebarNavContext = React.createContext<SidebarNavContextValue | null>(null);

export const SidebarNavProvider = SidebarNavContext.Provider;

export function useSidebarNav(): SidebarNavContextValue {
  const ctx = React.useContext(SidebarNavContext);
  if (!ctx) throw new Error("useSidebarNav must be used inside AppSidebar");
  return ctx;
}
