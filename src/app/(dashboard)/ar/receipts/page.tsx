"use client";

import * as React from "react";
import Link from "next/link";
import { LIST_PAGE_SHELL_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ReceiptCollectionGrid } from "@/components/finance/ReceiptCollectionGrid";

export default function CollectReceiptsPage() {
  const [totalsSlot, setTotalsSlot] = React.useState<HTMLDivElement | null>(null);
  return (
    <PageShell className={LIST_PAGE_SHELL_CLASS}>
      <PageHeader
        title="Collect receipts AR"
        dense
        titleClassName="text-base sm:text-lg"
        breadcrumbs={[
          { label: "Finance", href: "/finance" },
          { label: "AR Payments", href: "/ar/payments" },
          { label: "Collect receipts AR" },
        ]}
        sticky
        titleAddon={<div ref={setTotalsSlot} />}
        showCommandHint
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/ar/payments">AR payments</Link>
          </Button>
        }
      />
      <ReceiptCollectionGrid totalsSlot={totalsSlot} />
    </PageShell>
  );
}
