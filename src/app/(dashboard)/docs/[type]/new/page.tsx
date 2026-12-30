"use client";

import * as React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { DocumentHubUploadButton } from "@/components/documents/DocumentHubUploadButton";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { CustomerCreditForm } from "@/components/docs/CustomerCreditForm";
import { DocumentCreateWizard } from "@/components/docs/DocumentCreateWizard";
import { getDocTypeConfig } from "@/config/documents";
import { isBakeryTemplate } from "@/config/industry";
import { t } from "@/lib/terminology";
import { useOrgContextStore, useTerminology } from "@/stores/orgContextStore";
import { useCanWriteDocType, useSessionReady } from "@/lib/rbac/use-write-guard";
import * as Icons from "lucide-react";

export default function DocTypeNewPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const type = (typeof params.type === "string" && params.type) || "grn";
  const terminology = useTerminology();
  const templateId = useOrgContextStore((s) => s.templateId);
  const denseCatalogue = isBakeryTemplate(templateId) && ["sales-order", "invoice", "credit-note", "delivery-note"].includes(type);
  /** Credit notes start from the customer's invoice (org flag uncostedReturns). */
  const creditFromInvoice = useOrgContextStore((s) => s.featureFlags.uncostedReturns === true) && type === "credit-note";
  const config = getDocTypeConfig(type);
  const label = config ? t(config.termKey, terminology) : type;
  const canWrite = useCanWriteDocType(type);
  const sessionReady = useSessionReady();

  if (!sessionReady) return null;

  if (!canWrite) {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center py-24 gap-2 text-muted-foreground">
          <Icons.ShieldX className="h-8 w-8" />
          <p className="text-sm font-medium">You do not have write access</p>
          <p className="text-xs">You lack the required permission to create this document type.</p>
        </div>
      </PageShell>
    );
  }

  // ?poId= — GRN from PO, or supplier bill from PO lifecycle (supplier + lines prefilled)
  const initialPoId =
    type === "grn" || type === "bill" ? (searchParams.get("poId") ?? undefined) : undefined;
  // ?grnId= — new bill prefilled from a GRN (supplier + lines); takes precedence over poId when both set
  const initialGrnId =
    type === "bill" ? (searchParams.get("grnId") ?? undefined) : undefined;

  return (
    <PageShell>
      <PageHeader
        title={`New ${label}`}
        description={denseCatalogue ? undefined : creditFromInvoice ? "Choose the customer and invoice, then what to credit." : "Complete the steps below. Leaving this page asks you to discard the document."}
        titleClassName={denseCatalogue ? "text-base sm:text-lg" : undefined}
        breadcrumbs={[
          { label: "Documents", href: "/docs" },
          { label, href: `/docs/${type}` },
          { label: "New" },
        ]}
        sticky
        showCommandHint
        dense
        className={denseCatalogue ? "py-1" : undefined}
        actions={creditFromInvoice ? undefined :
          <DocumentHubUploadButton
            label="Scan document"
            onUploaded={async (result) => {
              const id = result.uploads[0]?.items[0]?._id;
              if (!id) return;
              const next = new URLSearchParams(searchParams.toString());
              next.set("scanId", id);
              router.replace(`/docs/${type}/new?${next.toString()}`);
            }}
          />
        }
      />
      <div className={denseCatalogue ? "w-full max-w-none px-1 pb-1 pt-1" : "p-4 pb-8 w-full max-w-screen-2xl mx-auto"}>
        {creditFromInvoice ? (
          <div className="max-w-3xl"><CustomerCreditForm /></div>
        ) : (
          <DocumentCreateWizard type={type} initialPoId={initialPoId} initialGrnId={initialGrnId} />
        )}
      </div>
    </PageShell>
  );
}
