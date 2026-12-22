"use client";

import { useOperatingProfile } from "@/lib/fmcg/operating-profile";
import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useUIStore } from "@/stores/ui-store";
import { useAuthStore } from "@/stores/auth-store";
import { useOrgContextStore } from "@/stores/orgContextStore";
import {
  type ResolvedNavSection,
  type ResolvedNavItem,
} from "@/config/navigation";
import {
  applySidebarLayout,
  buildPinnedSection,
  PINNED_SECTION_KEY,
  splitSectionsMainAndMore,
  type SidebarLayout,
} from "@/config/navigation/sidebar-layout";
import {
  computeDashboardSidebarModules,
  computeDashboardSidebarSections,
} from "@/lib/nav/compute-dashboard-sidebar-sections";
import { isApiConfigured } from "@/lib/api/client";
import { readClickedNavId, rememberClickedNavId, resolveActiveNav } from "@/lib/nav/nav-active-path";
import { effectiveSidebarLayout, useSidebarLayoutStore } from "@/stores/sidebar-layout-store";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { OdaLogo } from "@/components/brand/OdaLogo";
import { ODA_BRAND } from "@/lib/brand";
import { NavSection, type NavSectionEditActions, type NavSectionLike } from "./NavSection";
import { SidebarNavProvider, type SidebarNavContextValue } from "./sidebar-nav-context";
import { useNavCounts } from "@/lib/use-nav-counts";
import type { NavCounts } from "@/lib/api/nav-counts";
import * as Icons from "lucide-react";
import { toast } from "sonner";

function applyCountsToItems(
  items: ResolvedNavItem[],
  counts: NavCounts,
  franchisorInboundMerge: boolean,
): ResolvedNavItem[] {
  return items.map((item) => {
    const children = item.children
      ? applyCountsToItems(item.children, counts, franchisorInboundMerge)
      : undefined;
    let count = counts[item.key] ?? 0;
    if (franchisorInboundMerge && item.key === "sales-orders") {
      count += counts["franchise-inbound-orders"] ?? 0;
    }
    if (count === 0 && children?.length) {
      count = children.reduce((sum, child) => {
        if (child.badge?.type !== "count") return sum;
        const n = Number(child.badge.value);
        return sum + (Number.isFinite(n) ? n : 0);
      }, 0);
    }
    const badge =
      count > 0
        ? { type: "count" as const, value: String(count) }
        : item.badge?.type === "text"
          ? item.badge
          : undefined;
    return { ...item, badge, children };
  });
}

interface AppSidebarProps {
  className?: string;
}


type SectionWithCounts = ResolvedNavSection & { badgeCount?: number };

function toggleKey(list: readonly string[] | undefined, key: string, on?: boolean): string[] {
  const has = (list ?? []).includes(key);
  const want = on ?? !has;
  if (want === has) return [...(list ?? [])];
  return want ? [...(list ?? []), key] : (list ?? []).filter((k) => k !== key);
}

export function AppSidebar({ className }: AppSidebarProps) {
  const pathname = usePathname();
  const { sidebarCollapsed, setSidebarCollapsed, setSidebarOpen, sidebarPreferencesRevision } = useUIStore();
  const { user, org, permissions, isAuthenticated, isLoading } = useAuthStore();
  const {
    orgType: ctxOrgType,
    enabledModules,
    featureFlags,
    template,
    orgRole,
    franchisePersona,
    templateId,
  } = useOrgContextStore();
  const navCounts = useNavCounts();

  const layers = useSidebarLayoutStore((s) => s.layers);
  const editing = useSidebarLayoutStore((s) => s.editing);
  const setEditing = useSidebarLayoutStore((s) => s.setEditing);
  const loadLayers = useSidebarLayoutStore((s) => s.load);
  const clearLayers = useSidebarLayoutStore((s) => s.clear);
  const updateMine = useSidebarLayoutStore((s) => s.updateMine);
  const resetMine = useSidebarLayoutStore((s) => s.resetMine);
  const canCustomize = isApiConfigured() && isAuthenticated;

  // A sidebar belongs to one user. When a different person signs in on this device, drop the
  // previous person's layout at once, then load theirs from the server.
  const userId = isAuthenticated ? (user?.userId ?? null) : null;
  React.useEffect(() => {
    clearLayers();
  }, [userId, clearLayers]);
  React.useEffect(() => {
    if (isLoading) return;
    if (!isApiConfigured() || !userId) {
      clearLayers();
      return;
    }
    void loadLayers();
  }, [sidebarPreferencesRevision, userId, isLoading, loadLayers, clearLayers]);

  // Changes made on another device show up when the user comes back to this tab.
  React.useEffect(() => {
    if (!isApiConfigured() || !userId) return;
    let last = Date.now();
    const onFocus = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 30_000) return;
      if (useSidebarLayoutStore.getState().editing) return;
      last = Date.now();
      void loadLayers();
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [userId, loadLayers]);

  /** undefined while loading (no flash of the default order), null when nothing is customised. */
  const sidebarLayout: SidebarLayout | null | undefined =
    !isApiConfigured() || (!isLoading && !isAuthenticated) ? null : layers === undefined ? undefined : effectiveSidebarLayout(layers);

  const operatingProfile = useOperatingProfile(org?.orgId);
  const navParams = React.useMemo(
    () => ({
      ctxOrgType,
      orgId: org?.orgId,
      productionRecording: operatingProfile.productionRecording,
      orgOrgType: org?.orgType,
      enabledModules,
      featureFlags: featureFlags ?? {},
      template,
      user,
      permissions,
      orgRole,
      franchisePersona,
      templateId,
    }),
    [
      ctxOrgType,
      org?.orgId,
      operatingProfile.productionRecording,
      org?.orgType,
      enabledModules,
      featureFlags,
      template,
      user,
      permissions,
      orgRole,
      franchisePersona,
      templateId,
    ],
  );

  const gatedSections = React.useMemo(() => computeDashboardSidebarSections(navParams), [navParams]);

  const visibleSections = React.useMemo((): ResolvedNavSection[] => {
    const modules = computeDashboardSidebarModules(navParams);
    const pins = {
      dashboardEnabled: modules.includes("dashboard"),
      manufacturingEnabled: modules.includes("manufacturing"),
    };
    // While customising, hidden links stay on screen (dimmed) so they can be brought back.
    const layout = sidebarLayout ? (editing ? { ...sidebarLayout, hiddenItemKeys: [] } : sidebarLayout) : sidebarLayout;
    return applySidebarLayout(gatedSections, layout === undefined ? undefined : (layout ?? undefined), pins);
  }, [navParams, gatedSections, sidebarLayout, editing]);

  const franchisorInboundMerge =
    orgRole === "FRANCHISOR" &&
    featureFlags?.franchiseNetworkMonitoring === true;

  const sectionsWithCounts = React.useMemo(
    (): SectionWithCounts[] =>
      visibleSections.map((section) => ({
        ...section,
        badgeCount:
          section.key === "sales"
            ? (navCounts["odaflow-sync-queue"] ?? 0)
            : section.key === "sfa-sync"
              ? (navCounts["odaflow-sfa-sync"] ??
                  (navCounts["odaflow-customer-matching"] ?? 0) +
                    (navCounts["odaflow-product-matching"] ?? 0))
              : undefined,
        items: applyCountsToItems(
          section.items,
          navCounts,
          franchisorInboundMerge,
        ),
      })),
    [visibleSections, navCounts, franchisorInboundMerge],
  );

  const pinnedSection = React.useMemo((): SectionWithCounts | null => {
    const sec = buildPinnedSection(gatedSections, sidebarLayout?.pinnedItemKeys);
    if (!sec) return null;
    return { ...sec, items: applyCountsToItems(sec.items, navCounts, franchisorInboundMerge) };
  }, [gatedSections, sidebarLayout?.pinnedItemKeys, navCounts, franchisorInboundMerge]);

  const { main: primarySections, more: secondarySections } = React.useMemo(
    () => splitSectionsMainAndMore(sectionsWithCounts, sidebarLayout ?? null),
    [sectionsWithCounts, sidebarLayout],
  );

  /* ---------- Which link is the current page (one owner for the whole sidebar) ---------- */
  const [clickedId, setClickedId] = React.useState<string | null>(null);
  React.useEffect(() => setClickedId(readClickedNavId()), []);
  const onNavigate = React.useCallback((id: string) => {
    rememberClickedNavId(id);
    setClickedId(id);
  }, []);

  const active = React.useMemo(
    () =>
      resolveActiveNav(
        [...(pinnedSection ? [pinnedSection] : []), ...primarySections, ...secondarySections],
        pathname,
        clickedId,
        new Set([PINNED_SECTION_KEY]),
      ),
    [pinnedSection, primarySections, secondarySections, pathname, clickedId],
  );

  // On phones and tablets the sidebar is an overlay: close it once the user has picked a page.
  const firstPath = React.useRef(true);
  React.useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    if (window.matchMedia("(max-width: 1023px)").matches) setSidebarOpen(false);
  }, [pathname, setSidebarOpen]);

  /* ---------- Auto-hide: folded to the icon rail; hovering opens it over the page ---------- */
  const [peek, setPeek] = React.useState(false);
  const [wideScreen, setWideScreen] = React.useState(true);
  const peekTimer = React.useRef<number | null>(null);
  React.useEffect(() => {
    // The user's own choice to keep it open (pin) outlives reloads.
    if (localStorage.getItem("odaflow_sidebar_pinned_open") === "true") useUIStore.setState({ sidebarCollapsed: false });
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWideScreen(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const clearPeekTimer = () => {
    if (peekTimer.current != null) window.clearTimeout(peekTimer.current);
    peekTimer.current = null;
  };
  React.useEffect(() => () => clearPeekTimer(), []);
  React.useEffect(() => setPeek(false), [pathname]);
  // Phones and tablets use the full drawer; the rail is for desktop only.
  const folded = sidebarCollapsed && wideScreen;
  const collapsed = folded && !peek && !editing;
  const onRailEnter = () => {
    if (!folded) return;
    clearPeekTimer();
    peekTimer.current = window.setTimeout(() => setPeek(true), 120);
  };
  const onRailLeave = () => {
    clearPeekTimer();
    if (!editing) setPeek(false);
  };

  // Esc leaves customise mode.
  React.useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditing(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, setEditing]);

  /* ---------- Customise actions (saved to the user's own layout) ---------- */
  const togglePin = React.useCallback(
    (key: string) => {
      const pinnedNow = (sidebarLayout?.pinnedItemKeys ?? []).includes(key);
      void updateMine((cur) => ({ ...cur, pinnedItemKeys: toggleKey(cur.pinnedItemKeys, key) }));
      toast.success(pinnedNow ? "Unpinned." : "Pinned to the top of your sidebar.", { duration: 1800 });
    },
    [sidebarLayout?.pinnedItemKeys, updateMine],
  );
  const toggleHidden = React.useCallback(
    (key: string) => void updateMine((cur) => ({ ...cur, hiddenItemKeys: toggleKey(cur.hiddenItemKeys, key) })),
    [updateMine],
  );

  const mainKeys = primarySections.map((s) => s.key);
  const moreKeys = secondarySections.map((s) => s.key);

  const editActionsFor = (section: SectionWithCounts, rail: "main" | "more" | "pinned"): NavSectionEditActions => {
    if (rail === "pinned") {
      return { reorderItems: (keys) => void updateMine((cur) => ({ ...cur, pinnedItemKeys: keys })) };
    }
    return {
      reorderItems: (keys) =>
        void updateMine((cur) => ({ ...cur, topLevelItemOrder: { ...(cur.topLevelItemOrder ?? {}), [section.key]: keys } })),
      moveRail: {
        label: rail === "main" ? "Move under “More”" : "Move up to main list",
        run: () =>
          void updateMine((cur) => {
            const nextMain = rail === "main" ? mainKeys.filter((k) => k !== section.key) : [...mainKeys, section.key];
            const nextMore = rail === "main" ? [section.key, ...moreKeys] : moreKeys.filter((k) => k !== section.key);
            return { ...cur, mainSectionKeys: nextMain, sectionOrder: [...nextMain, ...nextMore] };
          }),
      },
      setAllHidden: (hide) =>
        void updateMine((cur) => {
          let hidden = cur.hiddenItemKeys ?? [];
          for (const item of section.items) hidden = toggleKey(hidden, item.key, hide);
          return { ...cur, hiddenItemKeys: hidden };
        }),
    };
  };

  const reorderRail = (rail: "main" | "more", keys: string[]) =>
    void updateMine((cur) => {
      const nextMain = rail === "main" ? keys : mainKeys;
      const nextMore = rail === "more" ? keys : moreKeys;
      return {
        ...cur,
        sectionOrder: [...nextMain, ...nextMore],
        // Keep the current split explicit, so reordering never shuffles sections across "More".
        mainSectionKeys: nextMain,
      };
    });

  // Open/closed state lives on the user's account (same on every device they use).
  // Without a live API (demo) it is simply not remembered.
  const collapsedSections = React.useMemo(
    () => new Set(sidebarLayout?.collapsedSectionKeys ?? []),
    [sidebarLayout?.collapsedSectionKeys],
  );
  const openGroups = React.useMemo(() => new Set(sidebarLayout?.openGroupKeys ?? []), [sidebarLayout?.openGroupKeys]);
  const isSectionOpen = React.useCallback((key: string) => !collapsedSections.has(key), [collapsedSections]);
  const isGroupOpen = React.useCallback((key: string) => openGroups.has(key), [openGroups]);
  const setSectionOpen = React.useCallback(
    (key: string, open: boolean) => {
      if (!canCustomize) return;
      void updateMine((cur) => ({ ...cur, collapsedSectionKeys: toggleKey(cur.collapsedSectionKeys, key, !open) }));
    },
    [canCustomize, updateMine],
  );
  const setGroupOpen = React.useCallback(
    (key: string, open: boolean) => {
      if (!canCustomize) return;
      void updateMine((cur) => ({ ...cur, openGroupKeys: toggleKey(cur.openGroupKeys, key, open) }));
    },
    [canCustomize, updateMine],
  );

  const navCtx = React.useMemo(
    (): SidebarNavContextValue => ({
      activeId: active.activeId,
      ancestorIds: active.ancestorIds,
      activeSectionId: active.sectionId,
      collapsed,
      editing: editing && !collapsed,
      hiddenKeys: new Set(sidebarLayout?.hiddenItemKeys ?? []),
      pinnedKeys: new Set(sidebarLayout?.pinnedItemKeys ?? []),
      canCustomize,
      isSectionOpen,
      setSectionOpen,
      isGroupOpen,
      setGroupOpen,
      onNavigate,
      togglePin,
      toggleHidden,
    }),
    [active, collapsed, editing, sidebarLayout?.hiddenItemKeys, sidebarLayout?.pinnedItemKeys, canCustomize, isSectionOpen, setSectionOpen, isGroupOpen, setGroupOpen, onNavigate, togglePin, toggleHidden],
  );

  const isEditing = navCtx.editing;
  const startCustomizing = () => {
    if (folded) setPeek(true);
    setEditing(true);
  };

  return (
    <TooltipProvider delayDuration={150}>
      <SidebarNavProvider value={navCtx}>
        <div
          className={cn("relative h-full min-h-0 shrink-0", folded ? "w-16" : "w-[17.5rem] min-w-[17.5rem]", className)}
          onMouseEnter={onRailEnter}
          onMouseLeave={onRailLeave}
        >
        <div
          className={cn(
            "flex h-full min-h-0 flex-col border-r bg-card transition-[width]",
            collapsed ? "w-16" : "w-[17.5rem] min-w-[17.5rem]",
            folded && !collapsed && "absolute inset-y-0 left-0 z-50 shadow-2xl",
          )}
        >
          <div
            className={cn(
              "flex h-16 items-center border-b px-1 gap-0.5",
              collapsed
                ? "flex-col justify-center py-1.5"
                : "justify-between px-2",
            )}
          >
            {!collapsed ? (
              <Link
                href="/dashboard"
                className="flex min-w-0 flex-1 items-center gap-2 pr-1"
              >
                <OdaLogo height={30} className="min-w-0 shrink" />
                <span className="truncate text-sm font-semibold">
                  {franchisePersona === "LIGHT_ERP" || orgRole === "FRANCHISEE"
                    ? "Outlet"
                    : "OdaFlow"}
                </span>
              </Link>
            ) : (
              <Link
                href="/dashboard"
                aria-label="Oda ERP"
                className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md"
                style={{ backgroundColor: ODA_BRAND.navy }}
              >
                <img
                  src={ODA_BRAND.logoSrc}
                  alt=""
                  className="h-7 w-12 max-w-none object-contain object-left"
                />
              </Link>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={folded ? "Keep sidebar open" : "Auto-hide sidebar"}
              title={folded ? "Keep sidebar open" : "Auto-hide sidebar (opens when you point at it)"}
              onClick={() => {
                if (!folded) setEditing(false);
                setPeek(false);
                setSidebarCollapsed(!sidebarCollapsed);
              }}
              className={cn("shrink-0", collapsed && "mt-0.5 h-8 w-8")}
            >
              {folded ? (
                collapsed ? <Icons.ChevronRight className="h-4 w-4" /> : <Icons.Pin className="h-4 w-4" />
              ) : (
                <Icons.ChevronLeft className="h-4 w-4" />
              )}
            </Button>
          </div>

          {isEditing ? (
            <div className="border-b bg-primary/5 px-3 py-2.5 text-xs text-muted-foreground">
              <p className="font-semibold text-foreground">Customising your sidebar</p>
              <p className="mt-0.5 leading-relaxed">
                Drag <Icons.GripVertical className="inline h-3 w-3" /> to reorder, <Icons.Pin className="inline h-3 w-3" /> pin
                what you use daily, <Icons.Eye className="inline h-3 w-3" /> hide what you don&rsquo;t. Only you see these changes.
              </p>
            </div>
          ) : null}

          <div
            data-sidebar-scroll
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden"
          >
            <nav className={cn("pb-6 space-y-0", collapsed ? "px-3 pt-3" : "p-3")}>
              {pinnedSection ? (
                <div className="mb-1">
                  <NavSection
                    section={pinnedSection as NavSectionLike}
                    edit={isEditing ? editActionsFor(pinnedSection, "pinned") : undefined}
                  />
                </div>
              ) : isEditing ? (
                <div className="mb-4 rounded-lg border border-dashed border-primary/40 px-3 py-3 text-xs text-muted-foreground">
                  <p className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Icons.Pin className="h-3.5 w-3.5 text-primary" /> Pinned
                  </p>
                  <p className="mt-1">Pin the links you open most and they stay here at the top.</p>
                </div>
              ) : null}

              <SectionRail
                sections={primarySections}
                editing={isEditing}
                onReorder={(keys) => reorderRail("main", keys)}
                editActions={(s) => editActionsFor(s, "main")}
              />

              {!collapsed && secondarySections.length > 0 && (
                <div className="mx-2 my-5">
                  <div className="flex items-center gap-2">
                    <div className="h-px flex-1 bg-border" />
                    <span className="text-xs text-muted-foreground">More</span>
                    <div className="h-px flex-1 bg-border" />
                  </div>
                </div>
              )}

              <SectionRail
                sections={secondarySections}
                editing={isEditing}
                onReorder={(keys) => reorderRail("more", keys)}
                editActions={(s) => editActionsFor(s, "more")}
              />
            </nav>
          </div>

          {canCustomize ? (
            isEditing ? (
              <div className="flex flex-col gap-2 border-t bg-card p-2.5">
                <Button size="sm" onClick={() => setEditing(false)}>
                  <Icons.Check className="mr-1.5 h-4 w-4" /> Done
                </Button>
                <div className="flex items-center justify-between gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs text-muted-foreground"
                    disabled={!layers?.user}
                    onClick={() => void resetMine()}
                  >
                    <Icons.RotateCcw className="mr-1 h-3.5 w-3.5" /> Reset to default
                  </Button>
                  <Link
                    href="/settings/sidebar"
                    onClick={() => setEditing(false)}
                    className="rounded px-2 py-1 text-xs text-primary hover:underline"
                  >
                    All options
                  </Link>
                </div>
              </div>
            ) : (
              <div className={cn("border-t p-2", collapsed && "flex justify-center")}>
                {collapsed ? (
                  <Button variant="ghost" size="icon" aria-label="Customise sidebar" title="Customise sidebar" onClick={startCustomizing}>
                    <Icons.SlidersHorizontal className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start text-xs text-muted-foreground hover:text-foreground"
                    onClick={startCustomizing}
                  >
                    <Icons.SlidersHorizontal className="mr-2 h-3.5 w-3.5" /> Customise sidebar
                  </Button>
                )}
              </div>
            )
          ) : null}
        </div>
        </div>
      </SidebarNavProvider>
    </TooltipProvider>
  );
}

function SectionRail({
  sections,
  editing,
  onReorder,
  editActions,
}: {
  sections: SectionWithCounts[];
  editing: boolean;
  onReorder: (keys: string[]) => void;
  editActions: (s: SectionWithCounts) => NavSectionEditActions;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  if (!editing) {
    return (
      <>
        {sections.map((section) => (
          <NavSection key={section.id} section={section as NavSectionLike} />
        ))}
      </>
    );
  }
  const ids = sections.map((s) => s.id);
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(sections, from, to).map((s) => s.key));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {sections.map((section) => (
          <SortableSection key={section.id} section={section} edit={editActions(section)} />
        ))}
      </SortableContext>
    </DndContext>
  );
}

function SortableSection({ section, edit }: { section: SectionWithCounts; edit: NavSectionEditActions }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("pt-1", isDragging && "relative z-30 rounded-lg bg-card shadow-xl ring-1 ring-border")}
    >
      <NavSection
        section={section as NavSectionLike}
        edit={edit}
        dragHandle={{ ...attributes, ...listeners, ref: setActivatorNodeRef }}
      />
    </div>
  );
}
