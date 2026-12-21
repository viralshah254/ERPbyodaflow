"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSidebarNav } from "./sidebar-nav-context";
import * as Icons from "lucide-react";

export interface NavItemLike {
  id: string;
  key: string;
  label: string;
  href?: string;
  icon: string;
  children?: NavItemLike[];
  badge?: { type: "count" | "text"; value: string };
  navGroupLabel?: string;
}

/** Spread onto the grip button when the row can be dragged (customize mode, top-level links). */
export type DragHandleProps = React.HTMLAttributes<HTMLButtonElement> & { ref?: React.Ref<HTMLButtonElement> };

interface NavItemProps {
  item: NavItemLike;
  level?: number;
  dragHandle?: DragHandleProps;
}

function iconFor(name: string) {
  return (Icons[name as keyof typeof Icons] || Icons.Circle) as React.ComponentType<{ className?: string }>;
}

function treeHasId(item: NavItemLike, ids: ReadonlySet<string>): boolean {
  return ids.has(item.id) || Boolean(item.children?.some((c) => treeHasId(c, ids)));
}

export function NavItem({ item, level = 0, dragHandle }: NavItemProps) {
  const nav = useSidebarNav();
  const IconComponent = iconFor(item.icon);
  const isActive = nav.activeId === item.id;
  const isInside = nav.ancestorIds.has(item.id);
  const hasChildren = Boolean(item.children?.length);
  const nested = level > 0;
  const hidden = nav.hiddenKeys.has(item.key);
  const pinned = nav.pinnedKeys.has(item.key);
  const savedOpen = hasChildren && nav.isGroupOpen(item.key);
  const [isExpanded, setIsExpanded] = React.useState(isInside || savedOpen);
  const rowRef = React.useRef<HTMLElement | null>(null);

  // The user's saved open/closed state (may arrive from another device), then open whenever
  // they land on a page inside this group.
  React.useEffect(() => {
    if (hasChildren) setIsExpanded(savedOpen);
  }, [hasChildren, savedOpen]);
  React.useEffect(() => {
    if (hasChildren && isInside) setIsExpanded(true);
  }, [hasChildren, isInside, nav.activeId]);

  // Keep the current link in view after navigation or when its group opens.
  React.useEffect(() => {
    if (!isActive) return;
    const frame = window.requestAnimationFrame(() => {
      const el = rowRef.current;
      const scrollParent = el?.closest("[data-sidebar-scroll]") as HTMLElement | null;
      if (!el || !scrollParent) return;
      const elRect = el.getBoundingClientRect();
      const parentRect = scrollParent.getBoundingClientRect();
      if (elRect.top < parentRect.top + 8) scrollParent.scrollTop -= parentRect.top + 8 - elRect.top;
      else if (elRect.bottom > parentRect.bottom - 8) scrollParent.scrollTop += elRect.bottom - (parentRect.bottom - 8);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isActive, nav.activeId, nav.collapsed]);

  const toggle = () => {
    const next = !isExpanded;
    setIsExpanded(next);
    nav.setGroupOpen(item.key, next);
  };

  const iconClass = cn("shrink-0", nested ? "h-3.5 w-3.5" : "h-[1.0625rem] w-[1.0625rem]");
  const rowBase = cn(
    "flex w-full items-center rounded-md font-medium transition-colors",
    nested ? "gap-2 px-2 py-1 text-[12px]" : "gap-2.5 px-2.5 py-2 text-[13px]",
  );
  const rowTone = isActive
    ? "bg-primary text-primary-foreground shadow-sm"
    : isInside
      ? "bg-primary/10 text-foreground font-semibold hover:bg-primary/15"
      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground";
  const iconTone = isActive ? "opacity-95" : isInside ? "text-primary" : "opacity-80";

  const badge = item.badge ? (
    <Badge
      variant={item.badge.type === "count" ? "destructive" : "secondary"}
      className={cn("ml-auto shrink-0", nested && "h-5 px-1 py-0 text-[10px]")}
    >
      {item.badge.value}
    </Badge>
  ) : null;

  /* ---------- Collapsed rail: icons only, labels and sub-links in portals so nothing is clipped ---------- */
  if (nav.collapsed) {
    if (hasChildren) {
      const marked = isInside || isActive;
      return (
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={item.label}
                  className={cn(
                    "relative flex h-10 w-10 items-center justify-center rounded-md transition-colors",
                    marked ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  <IconComponent className="h-[1.125rem] w-[1.125rem]" />
                  {item.badge?.type === "count" ? (
                    <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-destructive" />
                  ) : null}
                </button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="right">{item.label}</TooltipContent>
          </Tooltip>
          <DropdownMenuContent side="right" align="start" className="min-w-[13rem]">
            <DropdownMenuLabel>{item.label}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <CollapsedChildren items={item.children ?? []} />
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    if (!item.href) return null;
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Link
            ref={(el) => {
              rowRef.current = el;
            }}
            href={item.href}
            aria-label={item.label}
            aria-current={isActive ? "page" : undefined}
            onClick={() => nav.onNavigate(item.id)}
            className={cn(
              "relative flex h-10 w-10 items-center justify-center rounded-md transition-colors",
              isActive ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
            )}
          >
            <IconComponent className="h-[1.125rem] w-[1.125rem]" />
            {item.badge?.type === "count" ? (
              <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-destructive" />
            ) : null}
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right">
          {item.label}
          {item.badge ? <span className="ml-2 text-muted-foreground">{item.badge.value}</span> : null}
        </TooltipContent>
      </Tooltip>
    );
  }

  /* ---------- Customize mode: no navigation, every row gets its controls ---------- */
  if (nav.editing) {
    return (
      <div>
        <div
          className={cn(
            rowBase,
            "group pr-1 text-foreground/85",
            hidden && "opacity-45",
            dragHandle ? "pl-0.5" : nested ? "" : "pl-2.5",
          )}
        >
          {dragHandle ? (
            <button
              type="button"
              aria-label={`Drag ${item.label}`}
              className="cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing"
              {...dragHandle}
            >
              <Icons.GripVertical className="h-4 w-4" />
            </button>
          ) : null}
          <IconComponent className={cn(iconClass, "opacity-80")} />
          <span className={cn("min-w-0 flex-1 truncate", hidden && "line-through")}>{item.label}</span>
          {item.href ? (
            <IconToggle
              label={pinned ? `Unpin ${item.label}` : `Pin ${item.label} to the top`}
              active={pinned}
              onClick={() => nav.togglePin(item.key)}
              icon={pinned ? Icons.PinOff : Icons.Pin}
            />
          ) : null}
          <IconToggle
            label={hidden ? `Show ${item.label}` : `Hide ${item.label}`}
            active={hidden}
            onClick={() => nav.toggleHidden(item.key)}
            icon={hidden ? Icons.EyeOff : Icons.Eye}
          />
        </div>
        {hasChildren ? (
          <div className={cn("mt-0.5 space-y-0.5 border-l border-border/60", nested ? "ml-4 pl-1.5" : "ml-5 pl-2")}>
            {item.children?.map((child) => <NavItem key={child.id} item={child} level={level + 1} />)}
          </div>
        ) : null}
      </div>
    );
  }

  /* ---------- Normal: group rows ---------- */
  if (hasChildren) {
    return (
      <div>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={isExpanded}
          className={cn(rowBase, "text-left", isActive || isInside ? rowTone : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}
        >
          <IconComponent className={cn(iconClass, iconTone)} />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {!isExpanded ? badge : null}
          <Icons.ChevronRight
            className={cn("shrink-0 opacity-60 transition-transform", nested ? "h-3 w-3" : "h-3.5 w-3.5", isExpanded && "rotate-90")}
          />
        </button>
        {isExpanded ? (
          <div className={cn("mt-0.5 space-y-0.5 border-l border-border/60", nested ? "ml-4 pl-1.5" : "ml-[1.15rem] pl-2")}>
            {item.children?.map((child) => <NavItem key={child.id} item={child} level={level + 1} />)}
          </div>
        ) : null}
      </div>
    );
  }

  /* ---------- Normal: links ---------- */
  const row = (
    <div
      ref={(el) => {
        rowRef.current = el;
      }}
      className={cn(rowBase, rowTone, nav.canCustomize && item.href && "group-hover:pr-8")}>
      <IconComponent className={cn(iconClass, iconTone)} />
      <span className={cn("min-w-0 flex-1 truncate", nested && !isActive && "font-normal")}>{item.label}</span>
      {badge}
    </div>
  );
  if (!item.href) return row;

  return (
    <div className="group relative">
      <Link href={item.href} aria-current={isActive ? "page" : undefined} onClick={() => nav.onNavigate(item.id)}>
        {row}
      </Link>
      {nav.canCustomize ? (
        <button
          type="button"
          aria-label={pinned ? `Unpin ${item.label}` : `Pin ${item.label} to the top`}
          title={pinned ? "Unpin" : "Pin to top"}
          onClick={() => nav.togglePin(item.key)}
          className={cn(
            "absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100",
            isActive ? "text-primary-foreground/80 hover:bg-primary-foreground/15" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {pinned ? <Icons.PinOff className="h-3.5 w-3.5" /> : <Icons.Pin className="h-3.5 w-3.5" />}
        </button>
      ) : null}
    </div>
  );
}

function IconToggle({
  label,
  active,
  onClick,
  icon: Icon,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center rounded transition-colors hover:bg-muted",
        active ? "text-primary" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

function CollapsedChildren({ items, depth = 0 }: { items: NavItemLike[]; depth?: number }) {
  const nav = useSidebarNav();
  return (
    <>
      {items.map((child) => {
        const ChildIcon = iconFor(child.icon);
        if (child.children?.length) {
          return (
            <React.Fragment key={child.id}>
              <DropdownMenuLabel
                className={cn("pt-2 text-[11px] uppercase tracking-wide text-muted-foreground", treeHasId(child, new Set([nav.activeId ?? ""])) && "text-primary")}
                style={{ paddingLeft: 8 + depth * 12 }}
              >
                {child.label}
              </DropdownMenuLabel>
              <CollapsedChildren items={child.children} depth={depth + 1} />
            </React.Fragment>
          );
        }
        if (!child.href) return null;
        const active = nav.activeId === child.id;
        return (
          <DropdownMenuItem key={child.id} asChild className={cn(active && "bg-primary text-primary-foreground focus:bg-primary focus:text-primary-foreground")}>
            <Link href={child.href} onClick={() => nav.onNavigate(child.id)} style={{ paddingLeft: 8 + depth * 12 }}>
              <ChildIcon className="mr-2 h-3.5 w-3.5 opacity-80" />
              <span className="flex-1 truncate">{child.label}</span>
              {child.badge ? <span className="ml-2 text-xs opacity-70">{child.badge.value}</span> : null}
            </Link>
          </DropdownMenuItem>
        );
      })}
    </>
  );
}
