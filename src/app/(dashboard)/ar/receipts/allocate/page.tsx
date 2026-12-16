"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { BatchAllocationBoard } from "@/components/finance/BatchAllocationBoard";

export default function AllocateReceiptBatchPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const batch = params.get("batch")?.trim() ?? "";
  const partyId = batch ? "" : params.get("customer")?.trim() ?? "";
  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title={batch ? `Allocate receipts · ${batch}` : "Allocations"}
        dense
        titleClassName="text-base sm:text-lg"
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "Collect receipts AR", href: "/ar/receipts" },
          { label: batch ? "Allocate batch" : "Allocations" },
        ]}
        sticky
        showCommandHint
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/ar/payments">AR payments</Link>
          </Button>
        }
      />
      <BatchAllocationBoard
        key={batch || "account"}
        batchNumber={batch}
        partyId={partyId}
        onPartyChange={(id) => router.replace(id ? `${pathname}?customer=${encodeURIComponent(id)}` : pathname)}
      />
    </PageShell>
  );
}
