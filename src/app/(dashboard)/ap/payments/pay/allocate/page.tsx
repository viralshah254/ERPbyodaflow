"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { BatchAllocationBoard } from "@/components/finance/BatchAllocationBoard";

export default function AllocatePayoutBatchPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const batch = params.get("batch")?.trim() ?? "";
  const partyId = batch ? "" : params.get("supplier")?.trim() ?? "";
  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title={batch ? `Allocate payments · ${batch}` : "Allocations"}
        dense
        titleClassName="text-base sm:text-lg"
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "Pay suppliers", href: "/ap/payments/pay" },
          { label: batch ? "Allocate batch" : "Allocations" },
        ]}
        sticky
        showCommandHint
        actions={
          <Button variant="outline" size="sm" className="h-8" asChild>
            <Link href="/ap/payments">AP payments</Link>
          </Button>
        }
      />
      <BatchAllocationBoard
        key={batch || "account"}
        payout
        batchNumber={batch}
        partyId={partyId}
        onPartyChange={(id) => router.replace(id ? `${pathname}?supplier=${encodeURIComponent(id)}` : pathname)}
      />
    </PageShell>
  );
}
