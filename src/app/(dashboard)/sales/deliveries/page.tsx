"use client";

import Link from "next/link";
import { LIST_PAGE_BODY_PAGINATED_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { SalesBillingListPanel } from "@/components/sales/SalesBillingListPanel";
import { useCanWriteSales } from "@/lib/rbac/use-write-guard";
import * as Icons from "lucide-react";

/** Same list as invoices: ship to, route warehouse, sales rep, server filters and sorting. */
export default function SalesDeliveriesPage() {
  const canWrite = useCanWriteSales();

  return (
    <PageShell>
      <PageHeader
        title="Deliveries"
        description="Delivery notes and shipments"
        breadcrumbs={[
          { label: "Sales", href: "/sales/overview" },
          { label: "Deliveries" },
        ]}
        sticky
        showCommandHint
        actions={
          canWrite ? (
            <Button asChild>
              <Link href="/docs/delivery-note/new">
                <Icons.Plus className="mr-2 h-4 w-4" />
                Create Delivery Note
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className={LIST_PAGE_BODY_PAGINATED_CLASS}>
        <SalesBillingListPanel type="delivery-note" savedViewsScope="sales-deliveries" />
      </div>
    </PageShell>
  );
}
