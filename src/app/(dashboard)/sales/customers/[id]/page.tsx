"use client";

import * as React from "react";
import Link from "next/link";
import { customerAllocationsHref } from "@/lib/finance/allocation-links";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CustomerCreditTab } from "@/components/customers/CustomerCreditTab";
import { CustomerVatWithholdingCard } from "@/components/customers/CustomerVatWithholdingCard";
import { CustomerLedger } from "@/components/customers/CustomerLedger";
import { CustomerFormSheet } from "@/components/customers/CustomerFormSheet";
import { CustomerBranchesPanel } from "@/components/customers/CustomerBranchesPanel";
import {
  CustomerCreditNotes,
  CustomerInvoicesPanel,
  CustomerOrdersPanel,
  CustomerPaymentsPanel,
} from "@/components/customers/CustomerHistoryPanels";
import { fetchPartyByIdApi, fetchPartyContactsApi, type PartyContactRow, fetchPartyCreditSummaryApi, type PartyDetail } from "@/lib/api/parties";
import type { PartyCreditSummary } from "@/lib/api/parties";
import { fetchArOpenPageApi } from "@/lib/api/payments";
import { isFmcgOrg } from "@/lib/fmcg/sfa-customer";
import { useFinancialSettings } from "@/lib/org/useFinancialSettings";
import { formatMoney } from "@/lib/money";
import { formatCustomerCreditLimit, isGeneralTradeParty } from "@/lib/customers/format-credit-limit";
import { can } from "@/lib/rbac/can";
import { useCanWriteFinance, useCanWriteSales } from "@/lib/rbac/use-write-guard";
import { useAuthStore } from "@/stores/auth-store";
import { useOrgContext } from "@/stores/orgContextStore";
import { toast } from "sonner";
import * as Icons from "lucide-react";

const TABS = ["overview", "branches", "orders", "invoices", "payments", "credit", "ledger"] as const;
type TabId = (typeof TABS)[number];

function isTab(value: string | null): value is TabId {
  return TABS.includes((value ?? "") as TabId);
}

export default function Customer360Page() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = String(params.id ?? "");
  const user = useAuthStore((s) => s.user);
  const canReadAr = can(user, "finance.ar.read");
  const canWriteFinance = useCanWriteFinance();
  const canWriteSales = useCanWriteSales();
  const { templateId } = useOrgContext();
  const fmcg = isFmcgOrg(templateId);
  const { settings } = useFinancialSettings();
  const currency = settings.baseCurrency?.trim()?.toUpperCase() || "KES";
  const [editOpen, setEditOpen] = React.useState(false);

  const requested = searchParams.get("tab");
  const initialTab: TabId =
    isTab(requested) && ((requested !== "ledger" && requested !== "payments") || canReadAr) && (requested !== "branches" || fmcg)
      ? requested
      : "overview";
  const [tab, setTab] = React.useState<TabId>(initialTab);
  const [party, setParty] = React.useState<PartyDetail | null>(null);
  const [contacts, setContacts] = React.useState<PartyContactRow[] | null>(null);
  const [contactsUnavailable, setContactsUnavailable] = React.useState(false);
  const [credit, setCredit] = React.useState<PartyCreditSummary | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [creditLoading, setCreditLoading] = React.useState(false);
  const [openInvoiceCount, setOpenInvoiceCount] = React.useState<number | null>(null);
  const requestRef = React.useRef(0);
  const cancelLoad = React.useCallback(() => { requestRef.current++; }, []);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const load = React.useCallback(async () => {
    if (!id) return;
    const request = ++requestRef.current;
    setLoading(true); setCreditLoading(canReadAr); setParty(null); setCredit(null); setOpenInvoiceCount(null);
    setContacts(null); setContactsUnavailable(false);
    const contactsTask = fetchPartyContactsApi(id).then((rows) => {
      if (request === requestRef.current) setContacts(rows);
    }).catch(() => {
      if (request === requestRef.current) setContactsUnavailable(true);
    });
    const detailTask = fetchPartyByIdApi(id).then((detail) => {
      if (request !== requestRef.current) return;
      setParty(detail);
      if (!detail) toast.error("Customer not found.");
    }).catch((error) => {
      if (request === requestRef.current) toast.error((error as Error).message || "Could not load customer.");
    }).finally(() => { if (request === requestRef.current) setLoading(false); });
    const creditTask = canReadAr ? fetchPartyCreditSummaryApi(id).then((summary) => {
      if (request === requestRef.current) setCredit(summary);
    }).finally(() => { if (request === requestRef.current) setCreditLoading(false); }) : Promise.resolve();
    const countTask = canReadAr ? fetchArOpenPageApi(id, { limit: 1, offset: 0 }).then((page) => {
      if (request === requestRef.current) setOpenInvoiceCount(page.openCount);
    }).catch(() => {}) : Promise.resolve();
    await Promise.allSettled([detailTask, contactsTask, creditTask, countTask]);
  }, [canReadAr, id]);

  React.useEffect(() => { void load(); return cancelLoad; }, [load, cancelLoad]);

  // A duplicate merged into another customer: show the customer that was kept.
  const mergedIntoPartyId = party?.mergedIntoPartyId;
  React.useEffect(() => {
    if (!mergedIntoPartyId) return;
    toast.message("This customer was merged into another customer. Showing that customer.");
    router.replace(`/sales/customers/${encodeURIComponent(mergedIntoPartyId)}`);
  }, [mergedIntoPartyId, router]);

  /** Orders tab branch filter, kept in the URL so it can be shared. */
  const shipToSiteId = searchParams.get("branch") ?? "";
  const replaceParams = (edit: (params: URLSearchParams) => void) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    edit(nextParams);
    router.replace(`/sales/customers/${encodeURIComponent(id)}?${nextParams.toString()}`, { scroll: false });
  };
  const onTabChange = (value: string) => {
    const next = isTab(value) ? value : "overview";
    if ((next === "ledger" || next === "payments") && !canReadAr) return;
    setTab(next);
    replaceParams((params) => params.set("tab", next));
  };
  const showOrdersForBranch = (siteId: string) => {
    setTab("orders");
    replaceParams((params) => {
      params.set("tab", "orders");
      if (siteId) params.set("branch", siteId);
      else params.delete("branch");
    });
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
    <PageShell>
      <PageHeader
        title={party?.name ?? "Customer"}
        description={party?.code ? `Code ${party.code}` : "Orders, invoices, payments, and credit"}
        breadcrumbs={[
          { label: "Sales", href: "/sales/overview" },
          { label: "Customers", href: "/sales/customers" },
          { label: party?.name ?? "Customer" },
        ]}
        sticky
        actions={
          <div className="flex flex-wrap gap-2" data-tutorial-hint="record-actions">
            <Button variant="outline" asChild>
              <Link href="/sales/customers">Back to list</Link>
            </Button>
            {canReadAr ? (
              <Button variant="outline" asChild>
                <Link href={customerAllocationsHref(id)}>
                  <Icons.Link2 className="mr-2 h-4 w-4" />
                  Allocations
                </Link>
              </Button>
            ) : null}
            {canWriteSales ? (
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Icons.Pencil className="mr-2 h-4 w-4" />
                Edit customer
              </Button>
            ) : null}
            {canWriteSales ? <><Button asChild>
              <Link href={`/docs/sales-order/new?party=${encodeURIComponent(id)}`}>
                <Icons.ShoppingCart className="mr-2 h-4 w-4" />
                New order
              </Link>
            </Button><Button variant="outline" asChild><Link href={`/docs/invoice/new?party=${encodeURIComponent(id)}`}>New invoice</Link></Button></> : null}
          </div>
        }
      />
      <div className="space-y-4 px-6 pb-24 pt-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading customer…</p>
        ) : !party ? (
          <p className="text-sm text-muted-foreground">Customer not found.</p>
        ) : (
          <Tabs value={tab} onValueChange={onTabChange}>
            {canReadAr && !creditLoading && !credit ? <div role="alert" className="mb-4 rounded border p-3 text-sm">Credit information is unavailable. <Button variant="outline" size="sm" onClick={() => void load()}>Retry customer data</Button></div> : null}
            <TabsList className="mb-4 flex h-auto flex-wrap" data-tutorial-hint="customer-tabs">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              {fmcg ? <TabsTrigger value="branches">Branches</TabsTrigger> : null}
              <TabsTrigger value="orders">Orders</TabsTrigger>
              <TabsTrigger value="invoices">Invoices</TabsTrigger>
              {canReadAr ? <TabsTrigger value="payments">Payments</TabsTrigger> : null}
              <TabsTrigger value="credit">Credit</TabsTrigger>
              {canReadAr ? <TabsTrigger value="ledger">Ledger</TabsTrigger> : null}
            </TabsList>

            <TabsContent value="overview" className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3" data-tutorial-hint="customer-kpis">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Outstanding</CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">
                    {canReadAr && credit ? formatMoney(credit.outstandingBalance, currency) : creditLoading ? "Loading…" : "—"}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Available credit</CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">
                    {!credit
                      ? "—"
                      : credit.availableCredit != null
                        ? formatMoney(credit.availableCredit, currency)
                        : "No amount limit"}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">{credit?.creditControlMode === "DAYS" ? "Credit terms" : "Credit limit"}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">
                    {formatCustomerCreditLimit({
                      mode: credit?.creditControlMode ?? party.creditControlMode,
                      amount: credit?.creditLimitAmount ?? party.creditLimitAmount,
                      days: credit?.creditDays ?? credit?.maxOutstandingInvoiceAgeDays ?? party.maxOutstandingInvoiceAgeDays,
                      currency,
                    })}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Pay within</CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">
                    {credit?.generalTrade || isGeneralTradeParty(party)
                      ? "7 days"
                      : credit?.creditDays
                        ? `${credit.creditDays} days`
                        : "—"}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Not paid</CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">
                    {openInvoiceCount == null ? "—" : openInvoiceCount}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Credit used</CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">{credit?.creditUsed == null ? "—" : formatMoney(credit.creditUsed, currency)}</CardContent>
                </Card>
              </div>
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Contacts</CardTitle>
                    <CardDescription>People and shared inboxes for this customer.</CardDescription>
                  </div>
                  {canWriteSales && <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>Manage contacts</Button>}
                </CardHeader>
                <CardContent>
                  {contactsUnavailable ? <p className="text-sm text-muted-foreground">Contacts are unavailable.</p>
                    : !contacts ? <p className="text-sm text-muted-foreground">Loading contacts…</p>
                    : contacts.length === 0 ? <p className="text-sm text-muted-foreground">No additional contacts on file.</p>
                    : <ul className="divide-y">
                      {contacts.map((contact) => (
                        <li key={contact.id} className="grid gap-1 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:gap-3">
                          <div className="min-w-0 break-words">
                            <span className="font-medium">{contact.name}</span>
                            {contact.role && <div className="text-muted-foreground">{contact.role}</div>}
                          </div>
                          <div className="min-w-0 break-words text-muted-foreground">
                            {contact.email && <div>{contact.email}</div>}
                            {contact.phone && <div>{contact.phone}</div>}
                          </div>
                          {contact.billingEmail && <span className="self-start justify-self-start rounded bg-primary/10 px-2 py-0.5 text-xs text-primary">Billing email</span>}
                        </li>
                      ))}
                    </ul>}
                </CardContent>
              </Card>
              <Card data-tutorial-hint="customer-profile">
                <CardHeader>
                  <CardTitle className="text-base">Profile</CardTitle>
                  <CardDescription>Contact and identity on file.</CardDescription>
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
                  <div>
                    <p className="text-muted-foreground">Orders</p>
                    <button className="text-primary hover:underline" onClick={() => onTabChange("orders")}>View orders</button>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Payments</p>
                    {canReadAr ? <button className="text-primary hover:underline" onClick={() => onTabChange("payments")}>View receipts</button> : <p>—</p>}
                  </div>
                  {party.onHold ? (
                    <div>
                      <p className="text-muted-foreground">Account</p>
                      <Badge variant="destructive">On hold</Badge>
                    </div>
                  ) : null}
                  {credit?.utilizationPct != null ? (
                    <div>
                      <p className="text-muted-foreground">Credit used</p>
                      <p>{Math.round(credit.utilizationPct)}%</p>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
              <CustomerVatWithholdingCard
                party={party}
                canEdit={canWriteSales || canWriteFinance}
                onSaved={() => void load()}
              />
            </TabsContent>

            {fmcg ? (
              <TabsContent value="branches">
                <CustomerBranchesPanel partyId={id} canWrite={canWriteSales} />
              </TabsContent>
            ) : null}

            <TabsContent value="orders">
              <CustomerOrdersPanel key={id} partyId={id} shipToSiteId={shipToSiteId} onShipToSiteChange={showOrdersForBranch} />
            </TabsContent>

            <TabsContent value="invoices">
              <CustomerInvoicesPanel key={id} partyId={id} canReadAr={canReadAr} />
            </TabsContent>

            {canReadAr ? (
              <TabsContent value="payments">
                <CustomerPaymentsPanel key={id} partyId={id} />
              </TabsContent>
            ) : null}

            <TabsContent value="credit" className="space-y-8">
              <section className="space-y-3">
                <h2 className="text-base font-semibold">Credit limit</h2>
                <p className="text-sm text-muted-foreground">
                  {!credit ? "Credit information is unavailable." : credit.creditLimitAmount != null
                    ? `${formatMoney(credit.creditLimitAmount, currency)} limit, ${formatMoney(credit.availableCredit ?? 0, currency)} still available.`
                    : "No cash credit amount limit is set, so orders are not capped by amount."}
                  {" "}
                  {credit?.generalTrade || isGeneralTradeParty(party)
                    ? "General trade orders must be paid within 7 days. A payment restores the amount that was used."
                    : "A payment restores the amount that was used."}
                </p>
                <CustomerCreditTab partyId={id} onSaved={() => void load()} />
              </section>
              <section className="space-y-3">
                <h2 className="text-base font-semibold">Credit notes</h2>
                <CustomerCreditNotes key={id} partyId={id} />
              </section>
            </TabsContent>

            {canReadAr ? (
              <TabsContent value="ledger">
                <CustomerLedger partyId={id} partyName={party.name} canEmail={canWriteFinance} />
              </TabsContent>
            ) : null}
          </Tabs>
        )}
      </div>
      <CustomerFormSheet
        open={editOpen}
        onOpenChange={setEditOpen}
        fmcg={fmcg}
        customerId={id}
        onSuccess={() => {
          void load();
        }}
      />
    </PageShell>
  );
}
