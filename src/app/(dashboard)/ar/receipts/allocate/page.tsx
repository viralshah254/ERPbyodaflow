"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { BatchAllocationBoard } from "@/components/finance/BatchAllocationBoard";

export default function AllocateReceiptBatchPage() {
  const batch = useSearchParams().get("batch")?.trim() ?? "";
  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title={batch ? `Allocate receipts · ${batch}` : "Allocate receipts"}
        dense
        titleClassName="text-base sm:text-lg"
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "Collect receipts AR", href: "/ar/receipts" },
          { label: "Allocate batch" },
        ]}
        sticky
        showCommandHint
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/ar/payments">AR payments</Link>
          </Button>
        }
      />
      <BatchAllocationBoard key={batch} batchNumber={batch} />
    </PageShell>
  );
}
