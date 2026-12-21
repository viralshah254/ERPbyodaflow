"use client";

import * as React from "react";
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
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NavItem, type DragHandleProps, type NavItemLike } from "./NavItem";
import { useSidebarNav } from "./sidebar-nav-context";
import * as Icons from "lucide-react";

export interface NavSectionLike {
  id: string;
  key: string;
  label: string;
  badgeCount?: number;
  items: NavItemLike[];
}

export type NavSectionEditActions = {
  /** New order of this section's top-level link keys. */
  reorderItems: (keys: string[]) => void;
  /** "Move to More" / "Move to main" — absent for sections that cannot move (Pinned). */
  moveRail?: { label: string; run: () => void };
  /** Hide or show every link in the section. Absent for Pinned. */
  setAllHidden?: (hidden: boolean) => void;
};

interface NavSectionProps {
  section: NavSectionLike;
  /** Customize mode only. */
  edit?: NavSectionEditActions;
  /** Customize mode only: grip for dragging the whole section. */
  dragHandle?: DragHandleProps;
}

export function NavSection({ section, edit, dragHandle }: NavSectionProps) {
  const nav = useSidebarNav();
  const containsCurrent = nav.activeSectionId === section.id;
  const savedOpen = nav.isSectionOpen(section.key);
  const [isExpanded, setIsExpanded] = React.useState(savedOpen);

  // Follow the user's saved state (it may arrive from another device after load).
  React.useEffect(() => {
    setIsExpanded(savedOpen);
  }, [savedOpen]);
  // Landing on a page inside a closed section opens it; the user can still close it afterwards.
  React.useEffect(() => {
    if (containsCurrent) setIsExpanded(true);
  }, [containsCurrent, nav.activeId]);

  const toggle = () => {
    const next = !isExpanded;
    setIsExpanded(next);
    nav.setSectionOpen(section.key, next);
  };

  if (nav.collapsed) {
    return (
      <section className="flex flex-col items-center gap-1 border-t border-border/50 py-2 first:border-0 first:pt-0">
        <h2 className="sr-only">{section.label}</h2>
        {section.items.map((item) => (
          <NavItem key={item.id} item={item} />
        ))}
      </section>
    );
  }

  const allHidden = section.items.length > 0 && section.items.every((i) => nav.hiddenKeys.has(i.key));
  const open = nav.editing || isExpanded;

  return (
    <section className="border-t border-border/45 pt-4 first:border-0 first:pt-0">
      <h2 className="sr-only">{section.label}</h2>
      <div
        className={cn(
          "group sticky top-0 z-10 mb-2 flex min-h-[2.25rem] w-full items-center gap-1 rounded-lg border border-transparent bg-card/95 px-1 backdrop-blur-sm",
          containsCurrent && !nav.editing && "border-border/50 bg-muted/60",
          nav.editing && allHidden && "opacity-50",
        )}
      >
        {nav.editing && dragHandle ? (
          <button
            type="button"
            aria-label={`Drag ${section.label}`}
            className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing"
            {...dragHandle}
          >
            <Icons.GripVertical className="h-4 w-4" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={nav.editing ? undefined : toggle}
          aria-expanded={open}
          disabled={nav.editing}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1.5 text-left hover:bg-muted/50 disabled:hover:bg-transparent"
        >
          {!nav.editing ? (
            <Icons.ChevronRight
              className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")}
            />
          ) : section.key === "pinned" ? (
            <Icons.Pin className="h-3.5 w-3.5 shrink-0 text-primary" />
          ) : null}
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-[12px] font-semibold uppercase tracking-[0.1em]",
              containsCurrent ? "text-primary" : "text-foreground/75",
            )}
          >
            {section.label}
          </span>
          {containsCurrent && !open ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" /> : null}
          {section.badgeCount != null && section.badgeCount > 0 ? (
            <span className="shrink-0 rounded-full bg-destructive px-2 py-0.5 text-[10px] font-semibold text-destructive-foreground">
              {section.badgeCount}
            </span>
          ) : null}
        </button>
        {nav.editing && edit && (edit.moveRail || edit.setAllHidden) ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`${section.label} options`}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Icons.MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {edit.moveRail ? (
                <DropdownMenuItem onSelect={edit.moveRail.run}>
                  <Icons.ArrowUpDown className="mr-2 h-4 w-4" />
                  {edit.moveRail.label}
                </DropdownMenuItem>
              ) : null}
              {edit.setAllHidden ? (
                <DropdownMenuItem onSelect={() => edit.setAllHidden?.(!allHidden)}>
                  {allHidden ? <Icons.Eye className="mr-2 h-4 w-4" /> : <Icons.EyeOff className="mr-2 h-4 w-4" />}
                  {allHidden ? "Show this section" : "Hide this section"}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {open ? (
        nav.editing && edit ? (
          <SortableItems section={section} onReorder={edit.reorderItems} />
        ) : (
          <div className="flex flex-col gap-0.5">
            {section.items.map((item, idx) => {
              const prev = section.items[idx - 1];
              const showGroup = item.navGroupLabel && item.navGroupLabel !== prev?.navGroupLabel;
              return (
                <div key={item.id}>
                  {showGroup ? (
                    <div className="px-2.5 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {item.navGroupLabel}
                    </div>
                  ) : null}
                  <NavItem item={item} />
                </div>
              );
            })}
          </div>
        )
      ) : null}
    </section>
  );
}

function SortableItems({ section, onReorder }: { section: NavSectionLike; onReorder: (keys: string[]) => void }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = section.items.map((i) => i.id);
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(section.items, from, to).map((i) => i.key));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-0.5">
          {section.items.map((item) => (
            <SortableRow key={item.id} item={item} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ item }: { item: NavItemLike }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(isDragging && "relative z-20 rounded-md bg-card shadow-lg ring-1 ring-border")}
    >
      <NavItem item={item} dragHandle={{ ...attributes, ...listeners, ref: setActivatorNodeRef }} />
    </div>
  );
}
