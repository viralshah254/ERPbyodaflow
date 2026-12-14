"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  ReceiptCollectionGrid,
  type ReceiptCollectionPrefill,
} from "@/components/finance/ReceiptCollectionGrid";

export default function PaySuppliersPage() {
  const searchParams = useSearchParams();
  const [totalsSlot, setTotalsSlot] = React.useState<HTMLDivElement | null>(null);
  const prefill = React.useMemo<ReceiptCollectionPrefill | null>(() => {
    const partyId = searchParams.get("supplierId")?.trim();
    if (!partyId) return null;
    const amount = Number(searchParams.get("amount"));
    return {
      partyId,
      partyName: searchParams.get("supplierName")?.trim() || partyId,
      documentNumber: searchParams.get("billNumber")?.trim() || undefined,
      amount: Number.isFinite(amount) && amount > 0 ? amount : undefined,
    };
  }, [searchParams]);

  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="Pay suppliers"
        dense
        titleClassName="text-base sm:text-lg"
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "AP Payments", href: "/ap/payments" },
          { label: "Pay suppliers" },
        ]}
        sticky
        titleAddon={<div ref={setTotalsSlot} />}
        showCommandHint
        actions={
          <Button variant="outline" size="sm" className="h-8" asChild>
            <Link href="/ap/payments">AP payments</Link>
          </Button>
        }
      />
      <ReceiptCollectionGrid payout prefill={prefill} totalsSlot={totalsSlot} />
    </PageShell>
  );
}
