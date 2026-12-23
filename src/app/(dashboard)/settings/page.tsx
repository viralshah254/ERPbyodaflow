"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/stores/auth-store";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { isFmcgOrg } from "@/lib/fmcg/sfa-customer";
import { filterSettingsHubGroups } from "@/lib/settings/settings-hub-links";
import { visibleSettingsHubGroups } from "@/lib/settings/visible-settings-hub";
import { Input } from "@/components/ui/input";
import * as Icons from "lucide-react";

function IconByName({ name, className }: { name: string; className?: string }) {
  const I =
    (Icons[name as keyof typeof Icons] as React.ComponentType<{ className?: string }> | undefined) ??
    Icons.Circle;
  return <I className={className} />;
}

export default function SettingsHubPage() {
  const permissions = useAuthStore((s) => s.permissions);
  const isPlatformOperator = useAuthStore((s) => s.isPlatformOperator);
  const templateId = useOrgContextStore((s) => s.templateId);
  const industryCategory = useOrgContextStore((s) => s.industryCategory);
  const fmcg = industryCategory === "FMCG" || (industryCategory !== "SEAFOOD" && isFmcgOrg(templateId));

  const featureFlags = useOrgContextStore((s) => s.featureFlags);
  const visibleGroups = React.useMemo(
    () => visibleSettingsHubGroups({ permissions, isPlatformOperator, fmcg, featureFlags }),
    [permissions, isPlatformOperator, fmcg, featureFlags],
  );
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const searchRef = React.useRef<HTMLInputElement>(null);
  const shownGroups = React.useMemo(
    () => filterSettingsHubGroups(visibleGroups, query),
    [visibleGroups, query],
  );
  const searching = query.trim().length > 0;
  const firstMatchHref = shownGroups[0]?.links[0]?.href;

  // "/" focuses the search box, like other list pages.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const hasAnySettingsLink = visibleGroups.length > 0;

  return (
    <PageShell>
      <PageHeader
        title="Settings"
        description="Organization, financial, inventory, and access configuration"
        breadcrumbs={[{ label: "Settings" }]}
        sticky
        showCommandHint
      />
      <div className="p-6 space-y-10" data-tutorial-hint="settings-hub">
        {hasAnySettingsLink ? (
          <div className="relative max-w-xl">
            <Icons.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
                if (e.key === "Enter" && firstMatchHref) {
                  e.preventDefault();
                  router.push(firstMatchHref);
                }
              }}
              placeholder="Search settings — e.g. password, approval, tax, units"
              aria-label="Search settings"
              className="pl-9"
            />
          </div>
        ) : null}

        {!searching ? (
        <section>
          <h2 className="text-sm font-medium text-muted-foreground mb-3">Help</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Link href="/tutorial">
              <Card className="h-full transition-colors hover:bg-muted/50">
                <CardHeader className="flex flex-row items-center gap-2">
                  <div className="rounded-lg bg-muted p-2">
                    <IconByName name="BookOpen" className="h-5 w-5 text-muted-foreground" />
                  </div>
                  <CardTitle className="text-base">Tutorial</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>Guided walkthrough of OdaFlow</CardDescription>
                </CardContent>
              </Card>
            </Link>
          </div>
        </section>
        ) : null}

        {searching && shownGroups.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No settings match &ldquo;{query.trim()}&rdquo;. Try another word, or press ⌘K to search the whole app.
          </p>
        ) : null}

        {!hasAnySettingsLink ? (
          <p className="text-sm text-muted-foreground">
            You do not have access to configuration pages. Contact an administrator if you need changes.
          </p>
        ) : (
          shownGroups.map((group) => (
            <section key={group.id}>
              <h2 className="text-sm font-medium text-muted-foreground mb-3">{group.title}</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {group.links.map((link) => (
                  <Link key={link.href} href={link.href}>
                    <Card className="h-full transition-colors hover:bg-muted/50">
                      <CardHeader className="flex flex-row items-center gap-2">
                        <div className="rounded-lg bg-muted p-2">
                          <IconByName name={link.icon} className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <CardTitle className="text-base">{link.label}</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <CardDescription>{link.description}</CardDescription>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </PageShell>
  );
}
