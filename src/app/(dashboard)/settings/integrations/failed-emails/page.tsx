"use client";

import { LIST_PAGE_BODY_PAGINATED_CLASS, PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { FailedEmailsPanel } from "@/components/integrations/FailedEmailsPanel";

export default function FailedEmailsPage() {
  return (
    <PageShell>
      <PageHeader
        title="Failed LPO emails"
        description="LPOs that arrived by email or WhatsApp but did not become an order. Retry reads the file again and sends the order."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Failed LPO emails" }]}
        sticky
      />
      <div className={LIST_PAGE_BODY_PAGINATED_CLASS}>
        <FailedEmailsPanel />
      </div>
    </PageShell>
  );
}
