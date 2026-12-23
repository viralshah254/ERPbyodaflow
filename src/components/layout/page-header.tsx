"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ChevronRight, PanelLeftOpen, PanelRightClose } from "lucide-react";
import { SheetTrigger } from "@/components/ui/sheet";
import { DocumentSummaryDrawer } from "./document-panel";
import { useUIStore } from "@/stores/ui-store";
import { CommandPaletteHint } from "@/components/command/CommandPaletteHint";
import { PageHelp } from "@/components/tutorial/PageHelp";

interface Breadcrumb {
  label: string;
  href?: string;
  className?: string;
}

interface PageHeaderProps {
  title: string;
  /** Optional page-specific help override. */
  help?: React.ReactNode;
  description?: React.ReactNode;
  breadcrumbs?: Breadcrumb[];
  actions?: React.ReactNode;
  /** Sticky header (default true for enterprise UX) */
  sticky?: boolean;
  /** Show ⌘K keyboard shortcut hint. When true, passes onCommandPalette to a hint element. */
  showCommandHint?: boolean;
  /** Show RightPanel toggle when page has a right slot */
  showRightPanelToggle?: boolean;
  /** Extra-tight padding; default chrome is already compact. */
  dense?: boolean;
  className?: string;
  actionsBelow?: boolean;
  titleClassName?: string;
  /** Live figures or status shown beside the title, inside the header. */
  titleAddon?: React.ReactNode;
  /** Breadcrumbs on the title line instead of above it (saves a row). */
  inlineCrumbs?: boolean;
  /** Actions share the title row and wrap under it only when they run out of room. */
  wrapActions?: boolean;
}

export function PageHeader({
  title,
  help,
  description,
  breadcrumbs,
  actions,
  sticky = true,
  showCommandHint = true,
  showRightPanelToggle = false,
  dense = false,
  className,
  actionsBelow = false,
  titleClassName,
  titleAddon,
  inlineCrumbs = false,
  wrapActions = false,
}: PageHeaderProps) {
  const { rightPanelOpen, toggleRightPanel } = useUIStore();
  const summaryInDrawer = React.useContext(DocumentSummaryDrawer);
  const visibleCrumbs = (breadcrumbs ?? []).filter((crumb, i, all) => {
    const isLast = i === all.length - 1;
    return !(isLast && crumb.label === title);
  });

  const crumbLinks = visibleCrumbs.map((crumb, i) => (
    <React.Fragment key={`${crumb.label}-${i}`}>
      {i > 0 && <ChevronRight className="h-3 w-3 shrink-0" />}
      {crumb.href ? (
        <Link href={crumb.href} className={cn("hover:text-foreground transition-colors", crumb.className)}>
          {crumb.label}
        </Link>
      ) : (
        <span className={crumb.className}>{crumb.label}</span>
      )}
    </React.Fragment>
  ));

  if (wrapActions) {
    return (
      <div
        className={cn(
          "min-w-0 shrink-0 border-b bg-card/95 px-3 py-1.5 backdrop-blur supports-[backdrop-filter]:bg-card/80 sm:px-5",
          sticky && "sticky top-0 z-30 shadow-sm",
          className
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5">
          <div className="flex min-w-0 flex-[1_1_18rem] flex-wrap items-center gap-x-2.5 gap-y-1" data-tutorial-hint="page-title">
            {inlineCrumbs && visibleCrumbs.length > 0 ? (
              <nav className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                {crumbLinks}
                <ChevronRight className="h-3 w-3 shrink-0" />
              </nav>
            ) : null}
            <h1
              className={cn(
                "min-w-0 break-words text-base font-semibold leading-tight tracking-tight text-foreground sm:text-lg",
                titleClassName,
              )}
            >
              {title}
            </h1>
            {titleAddon}
          </div>
          <div
            className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5 [&>div]:max-w-full"
            data-tutorial-hint="page-actions"
          >
            {actions}
            {help === undefined ? <PageHelp compact /> : help}
            {showRightPanelToggle &&
              (summaryInDrawer ? (
                <SheetTrigger asChild>
                  <Button variant="outline" size="sm">
                    <PanelLeftOpen className="mr-1.5 h-4 w-4" /> Summary
                  </Button>
                </SheetTrigger>
              ) : (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={toggleRightPanel}
                  aria-expanded={rightPanelOpen}
                  aria-label={rightPanelOpen ? "Hide summary" : "Show summary"}
                  title={rightPanelOpen ? "Hide summary" : "Show summary"}
                >
                  {rightPanelOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
                </Button>
              ))}
          </div>
        </div>
        {description ? (
          <div data-page-purpose className="mt-0.5 max-w-3xl text-xs leading-relaxed text-muted-foreground">
            {description}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "min-w-0 shrink-0 border-b bg-card px-3 sm:px-5 [container-type:inline-size]",
        dense ? "py-1.5" : "py-2.5",
        sticky && "sticky top-0 z-30 bg-card shadow-sm",
        className
      )}
    >
      {visibleCrumbs.length > 0 && (
        <nav
          className={cn(
            "flex flex-wrap items-center gap-1 break-words text-xs text-muted-foreground",
            dense ? "mb-0.5" : "mb-1",
          )}
        >
          {visibleCrumbs.map((crumb, i) => (
            <React.Fragment key={`${crumb.label}-${i}`}>
              {i > 0 && <ChevronRight className="h-3 w-3 shrink-0" />}
              {crumb.href ? (
                <Link href={crumb.href} className={cn("hover:text-foreground transition-colors", crumb.className)}>
                  {crumb.label}
                </Link>
              ) : (
                <span className={crumb.className}>{crumb.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
      )}
      {/* Side-by-side title + actions from ~40rem content width; stack on small screens. */}
      <div
        className={cn(
          "flex flex-col gap-2",
          actionsBelow
            ? "flex-row flex-wrap items-center justify-between"
            : "[@container_(min-width:40rem)]:flex-row [@container_(min-width:40rem)]:items-center [@container_(min-width:40rem)]:justify-between",
        )}
      >
        <div className="min-w-0 flex-1" data-tutorial-hint="page-title">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            <h1
              className={cn(
                "break-words text-lg font-semibold leading-snug tracking-tight text-foreground sm:text-xl",
                titleClassName,
              )}
            >
              {title}
            </h1>
            {titleAddon}
          </div>
          {description ? (
            <div data-page-purpose className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {description}
            </div>
          ) : null}
        </div>
        <div
          className={cn(
            "flex min-w-0 flex-wrap items-center gap-1.5 [&>div]:max-w-full",
            !actionsBelow &&
              "[@container_(min-width:40rem)]:shrink-0 [@container_(min-width:40rem)]:justify-end [@container_(min-width:56rem)]:flex-nowrap",
          )}
          data-tutorial-hint={actionsBelow ? undefined : "page-actions"}
        >
          {help === undefined ? <PageHelp compact /> : help}
          {showCommandHint ? <CommandPaletteHint /> : null}
          {showRightPanelToggle &&
            (summaryInDrawer ? (
              <SheetTrigger asChild>
                <Button variant="outline" size="sm">
                  <PanelLeftOpen className="mr-1.5 h-4 w-4" /> Summary
                </Button>
              </SheetTrigger>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={toggleRightPanel}
                aria-expanded={rightPanelOpen}
                aria-label={rightPanelOpen ? "Hide summary" : "Show summary"}
                title={rightPanelOpen ? "Hide summary" : "Show summary"}
              >
                {rightPanelOpen ? (
                  <PanelRightClose className="h-4 w-4" />
                ) : (
                  <PanelLeftOpen className="h-4 w-4" />
                )}
              </Button>
            ))}
          {!actionsBelow && actions}
        </div>
      </div>
      {actionsBelow && actions && (
        <div className="mt-2 min-w-0" data-tutorial-hint="page-actions">
          {actions}
        </div>
      )}
    </div>
  );
}
