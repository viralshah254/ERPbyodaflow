"use client";

import * as React from "react";
import Link from "next/link";
import { supplierAllocationsHref } from "@/lib/finance/allocation-links";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PartyStatementPanel } from "@/components/finance/PartyStatementPanel";
import { PartyDocumentsPanel } from "@/components/finance/PartyDocumentsPanel";
import { fetchPartyByIdApi, type PartyDetail } from "@/lib/api/parties";
import { fetchOpenBillsApi } from "@/lib/api/payments";
import { useFinancialSettings } from "@/lib/org/useFinancialSettings";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/rbac/can";
import { useCanWriteFinance } from "@/lib/rbac/use-write-guard";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "sonner";
import * as Icons from "lucide-react";

const TABS = ["overview", "ledger", "documents"] as const;
type TabId = (typeof TABS)[number];

function isTab(value: string | null): value is TabId {
  return TABS.includes((value ?? "") as TabId);
}

export default function Supplier360Page() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = String(params.id ?? "");
  const user = useAuthStore((s) => s.user);
  const canReadAp = can(user, "finance.ap.read");
  const canWriteFinance = useCanWriteFinance();
  const { settings } = useFinancialSettings();
  const currency = settings.baseCurrency?.trim()?.toUpperCase() || "KES";

  const requested = searchParams.get("tab");
  const initialTab: TabId =
    isTab(requested) && (requested !== "ledger" || canReadAp) ? requested : "overview";
  const [tab, setTab] = React.useState<TabId>(initialTab);
  const [party, setParty] = React.useState<PartyDetail | null>(null);
  const [outstanding, setOutstanding] = React.useState<number | null>(null);
  const [openBills, setOpenBills] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const load = React.useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [detail, bills] = await Promise.all([
        fetchPartyByIdApi(id),
        canReadAp ? fetchOpenBillsApi(id).then((rows) => rows, () => null) : Promise.resolve([]),
      ]);
      setParty(detail);
      // null = could not load: show "—" rather than a false zero balance.
      setOutstanding(bills ? bills.reduce((sum, bill) => sum + (bill.outstanding ?? 0), 0) : null);
      setOpenBills(bills ? bills.length : null);
      if (!bills) toast.error("Supplier balance could not be loaded. Refresh to try again.");
      if (!detail) toast.error("Supplier not found.");
    } catch (error) {
      toast.error((error as Error).message || "Failed to load supplier");
      setParty(null);
    } finally {
      setLoading(false);
    }
  }, [canReadAp, id]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const onTabChange = (value: string) => {
    const next = isTab(value) ? value : "overview";
    setTab(next);
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("tab", next);
    router.replace(`/ap/suppliers/${encodeURIComponent(id)}?${qs.toString()}`, { scroll: false });
  };

  const address = [
    party?.address?.line1,
    party?.address?.line2,
    party?.address?.city,
    party?.address?.region,
    party?.address?.country,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title={party?.name ?? "Supplier"}
        description={party?.code ? `Code ${party.code}` : "Supplier ledger and documents"}
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "AP Suppliers", href: "/ap/suppliers" },
          { label: party?.name ?? "Supplier" },
        ]}
        sticky
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/ap/suppliers">Back to list</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={supplierAllocationsHref(id)}>
                <Icons.Link2 className="mr-2 h-4 w-4" />
                Allocations
              </Link>
            </Button>
            <Button asChild>
              <Link href={`/docs/bill/new?party=${encodeURIComponent(id)}`}>
                <Icons.FilePlus className="mr-2 h-4 w-4" />
                New bill
              </Link>
            </Button>
          </div>
        }
      />
      <div className="p-6 space-y-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading supplier…</p>
        ) : !party ? (
          <p className="text-sm text-muted-foreground">Supplier not found.</p>
        ) : (
          <Tabs value={tab} onValueChange={onTabChange}>
            <TabsList className="mb-4 flex h-auto flex-wrap">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              {canReadAp ? <TabsTrigger value="ledger">Ledger</TabsTrigger> : null}
              <TabsTrigger value="documents">Documents</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Outstanding</CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">
                    {canReadAp && outstanding != null ? formatMoney(outstanding, party.defaultCurrency || currency) : "—"}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Open bills</CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">{openBills ?? "—"}</CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Status</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {party.onHold ? <Badge variant="destructive">On hold</Badge> : <Badge variant="secondary">{party.status}</Badge>}
                  </CardContent>
                </Card>
              </div>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Profile</CardTitle>
                  <CardDescription>Contact and payment details.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-2 text-sm md:grid-cols-2">
                  <div>
                    <p className="text-muted-foreground">Email</p>
                    <p>{party.email || "—"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Phone</p>
                    <p>{party.phone || "—"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Tax PIN</p>
                    <p>{party.taxId || "—"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Address</p>
                    <p>{address || "—"}</p>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {canReadAp ? (
              <TabsContent value="ledger">
                <PartyStatementPanel
                  kind="supplier"
                  partyId={id}
                  canEmail={canWriteFinance}
                  defaultAllTime
                  hideAccountCard
                />
              </TabsContent>
            ) : null}

            <TabsContent value="documents">
              <PartyDocumentsPanel kind="supplier" partyId={id} />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </PageShell>
  );
}
