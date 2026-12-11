"use client";

import Link from "next/link";
import { LIST_PAGE_BODY_PAGINATED_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { SalesBillingListPanel } from "@/components/sales/SalesBillingListPanel";
import { useCanWriteSales } from "@/lib/rbac/use-write-guard";
import * as Icons from "lucide-react";

export default function SalesInvoicesPage() {
  const canWrite = useCanWriteSales();

  return (
    <PageShell>
      <PageHeader
        title="Invoices"
        description="Bills for what left the gate. Delivery sales are invoiced from the delivery note after proof of delivery."
        breadcrumbs={[
          { label: "Sales", href: "/sales/overview" },
          { label: "Invoices" },
        ]}
        sticky
        showCommandHint
        actions={
          canWrite ? (
            <div className="flex gap-2">
              <Button variant="outline" asChild>
                <Link href="/docs/credit-note/new">
                  <Icons.RotateCcw className="mr-2 h-4 w-4" />
                  Credit Note
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/docs/debit-note/new">
                  <Icons.BadgePlus className="mr-2 h-4 w-4" />
                  Debit Note
                </Link>
              </Button>
              <Button asChild>
                <Link
                  href="/docs/invoice/new"
                  data-tour-step="create-button"
                  title="Pickup / ad-hoc invoice — for delivery sales, convert from the delivery note after POD"
                >
                  <Icons.Plus className="mr-2 h-4 w-4" />
                  Pickup / ad-hoc invoice
                </Link>
              </Button>
            </div>
          ) : undefined
        }
      />
      <div className={LIST_PAGE_BODY_PAGINATED_CLASS}>
        <SalesBillingListPanel type="invoice" savedViewsScope="sales-invoices" />
      </div>
    </PageShell>
  );
}
