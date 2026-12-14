"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { BatchAllocationBoard } from "@/components/finance/BatchAllocationBoard";

export default function AllocatePayoutBatchPage() {
  const batch = useSearchParams().get("batch")?.trim() ?? "";
  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title={batch ? `Allocate payments · ${batch}` : "Allocate payments"}
        dense
        titleClassName="text-base sm:text-lg"
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "Pay suppliers", href: "/ap/payments/pay" },
          { label: "Allocate batch" },
        ]}
        sticky
        showCommandHint
        actions={
          <Button variant="outline" size="sm" className="h-8" asChild>
            <Link href="/ap/payments">AP payments</Link>
          </Button>
        }
      />
      <BatchAllocationBoard key={batch} payout batchNumber={batch} />
    </PageShell>
  );
}
