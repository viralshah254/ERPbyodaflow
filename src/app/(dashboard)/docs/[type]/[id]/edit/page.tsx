"use client";

import { useOperatingProfile } from "@/lib/fmcg/operating-profile";
import * as React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { DocumentCreateWizard } from "@/components/docs/DocumentCreateWizard";
import { DocumentEditWizardSkeleton } from "@/components/docs/DocumentEditWizardSkeleton";
import { fetchDocumentDetailApi } from "@/lib/api/documents";
import { fetchJoyRouteOrderEditState, type JoyDeliveryNoteDeliveryState, type JoyRouteOrderEditState } from "@/lib/api/joy-dispatch";
import { getDocTypeConfig } from "@/config/documents";
import { t } from "@/lib/terminology";
import { useTerminology } from "@/stores/orgContextStore";
import type { DocumentDetailRecord } from "@/lib/types/documents";
import { DeliveryNoteWarehousePanel } from "@/components/docs/DeliveryNoteWarehousePanel";
import { DeliveryNoteDeliveryBanner } from "@/components/docs/DeliveryNoteDeliveryBanner";
import { OdaflowSourceCard } from "@/components/integrations/OdaflowSourceCard";
import { odaflowSourceFromDetail } from "@/lib/odaflow/sales-order-source";
import { useCanWriteDocType, useSessionReady } from "@/lib/rbac/use-write-guard";
import { useAuthStore } from "@/stores/auth-store";
import { useUIStore } from "@/stores/ui-store";
import { usesInlineQuantitySheet } from "@/lib/docs/inline-quantity-sheet";
import { isBakeryTemplate } from "@/config/industry";
import { useOrgContextStore } from "@/stores/orgContextStore";
import { toast } from "sonner";
import * as Icons from "lucide-react";

export default function DocEditPage() {
  const params = useParams();
  const router = useRouter();
  const type = params.type as string;
  const id = params.id as string;
  const terminology = useTerminology();
  const config = getDocTypeConfig(type);
  const label = config ? t(config.termKey, terminology) : type;
  const canWrite = useCanWriteDocType(type);
  const orgId = useAuthStore((state) => state.org?.orgId);
  const operatingProfile = useOperatingProfile(orgId);
  const templateId = useOrgContextStore((state) => state.templateId);
  const explicitSheetEdit = usesInlineQuantitySheet({
    type,
    editing: true,
    fullCatalogueSheet: operatingProfile.fullCatalogueOrderSheet,
    bakery: isBakeryTemplate(templateId),
  });
  const sessionReady = useSessionReady();

  // Customer order edit: fold the left sidebar to its icon rail for more room; restore it on leave.
  const setSidebarCollapsed = useUIStore((state) => state.setSidebarCollapsed);
  React.useEffect(() => {
    if (type !== "sales-order") return;
    const wasCollapsed = useUIStore.getState().sidebarCollapsed;
    setSidebarCollapsed(true);
    return () => setSidebarCollapsed(wasCollapsed);
  }, [type, setSidebarCollapsed]);

  const [loading, setLoading] = React.useState(true);
  const [document, setDocument] = React.useState<DocumentDetailRecord | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [routeEdit, setRouteEdit] = React.useState<JoyRouteOrderEditState | null>(null);
  /** Naivas-type delivery note not yet delivered: this edit is a correction before the truck left. */
  // "Normal edit" was already chosen on the delivery note page before Edit: do not ask again on save.
  const changeParam = useSearchParams().get("change");
  const [routeDeliveryKind, setRouteDeliveryKind] = React.useState<"GOODS_RECEIVED" | "CORRECTION" | undefined>(
    changeParam === "normal" ? "CORRECTION" : undefined
  );
  /** The Naivas route state of this delivery note, from the box above the form. */
  const [deliveryState, setDeliveryState] = React.useState<JoyDeliveryNoteDeliveryState | null>(null);
  const askRouteDeliveryKind =
    deliveryState?.onRoute && deliveryState.deliveryNoteFirst && deliveryState.stockIssued && !deliveryState.deliveredAt && !deliveryState.invoiceLocked &&
      !deliveryState.stockTransferred
      ? { deliveryNoteNumber: deliveryState.deliveryNoteNumber ?? "the delivery note" }
      : undefined;

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchDocumentDetailApi(type as import("@/config/documents/types").DocTypeKey, id, {
      include: ["core"],
    })
      .then(async (doc) => {
        if (cancelled) return;
        if (!doc) {
          setError("Document not found.");
          return;
        }
        if (doc.invoiceEditLock) {
          toast.error(
            `Invoice ${doc.invoiceEditLock.invoiceNumber} is already ${doc.invoiceEditLock.signed ? "signed" : "posted"}. ` +
              `Correct it with a credit note on ${doc.invoiceEditLock.invoiceNumber}.`,
          );
          router.replace(`/docs/${type}/${id}`);
          return;
        }
        if (doc.kraSigning?.status === "signed" || ["PREPARED", "DISPATCHING", "UNCERTAIN", "SIGNED"].includes(doc.fiscalState ?? "")) {
          toast.error("Fiscal values are frozen. Review fiscal recovery before editing this document.");
          router.replace(`/docs/${type}/${id}`);
          return;
        }
        const submittedSalesOrder = type === "sales-order" && ["PENDING_APPROVAL", "APPROVED"].includes(doc.status);
        // A route order with a delivery note stays editable until its invoice is signed. The save updates
        // the delivery note, pick list and draft invoice with it.
        let routeState: JoyRouteOrderEditState | null = null;
        if (type === "sales-order" && ["FULFILLED", "PARTIALLY_FULFILLED", "APPROVED"].includes(doc.status)) {
          routeState = await fetchJoyRouteOrderEditState(id).catch(() => null);
          if (cancelled) return;
          if (routeState?.onRoute && !routeState.editable) {
            toast.error(routeState.reason ?? "This order can no longer be edited.");
            router.replace(`/docs/${type}/${id}`);
            return;
          }
        }
        setRouteEdit(routeState?.onRoute && routeState.editable ? routeState : null);
        if (doc.status !== "DRAFT" && !submittedSalesOrder && !(routeState?.onRoute && routeState.editable)) {
          toast.error(type === "sales-order"
            ? "This sales order is already being fulfilled and can no longer be edited."
            : "Only draft documents can be edited.");
          router.replace(`/docs/${type}/${id}`);
          return;
        }
        setDocument(doc);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError((e as Error).message ?? "Failed to load document.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [type, id, router]);

  const refreshDocument = React.useCallback(async () => {
    const detail = await fetchDocumentDetailApi(type as import("@/config/documents/types").DocTypeKey, id, {
      include: ["core"],
    });
    if (detail) setDocument(detail);
  }, [type, id]);

  if (!sessionReady) return null;

  if (!canWrite) {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center py-24 gap-2 text-muted-foreground">
          <Icons.ShieldX className="h-8 w-8" />
          <p className="text-sm font-medium">You do not have write access</p>
          <p className="text-xs">You lack the required permission to edit this document type.</p>
        </div>
      </PageShell>
    );
  }

  if (error && !loading) {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center py-24 gap-2 text-muted-foreground">
          <Icons.AlertTriangle className="h-8 w-8" />
          <p className="text-sm">{error ?? "Document not found."}</p>
        </div>
      </PageShell>
    );
  }

  const odaflowSource = document ? odaflowSourceFromDetail(document) : null;

  return (
    <PageShell>
      <PageHeader
        title={document ? `Edit ${label} ${document.number}` : `Edit ${label}`}
        description={
          routeEdit
            ? `This order is on pick list ${routeEdit.pickListNumber}. Saving also updates delivery note ${routeEdit.deliveryNoteNumber}` +
              `${routeEdit.invoiceNumber ? ` and draft invoice ${routeEdit.invoiceNumber}` : ""}, and each keeps the change in its edit history. ` +
              "A change before delivery is a correction: a cut goes back to the route store and is not extra to account for. After a delivery note is marked delivered (goods received note), a cut stays on the truck to account for. More can only come from extra stock on the truck."
            : explicitSheetEdit
            ? "Update quantities in the full product sheet, review totals, then choose Save changes."
            : type === "delivery-note"
              ? "Modify header and line items, then choose Save changes. A reason is optional. Each saved edit is kept in the delivery note history."
              : type === "sales-order" && document && document.status !== "DRAFT"
                ? "This order is already submitted. Change the lines, route warehouse, or ship to, then choose Save changes."
                : "Modify header and line items. Use the numbered steps to go back; changes autosave as you work."
        }
        breadcrumbs={[
          { label: "Documents", href: "/docs" },
          { label, href: `/docs/${type}` },
          ...(document
            ? [{ label: document.number ?? id, href: `/docs/${type}/${id}` }]
            : []),
          { label: "Edit" },
        ]}
        sticky
      />
      <div className="p-6 w-full max-w-screen-2xl mx-auto space-y-4">
        {loading ? (
          <DocumentEditWizardSkeleton />
        ) : document ? (
          <>
            {odaflowSource ? (
              <OdaflowSourceCard
                info={odaflowSource}
                showPdfPreview={Boolean(odaflowSource.sourcePdfUrl)}
                pdfPreviewDefaultExpanded={false}
              />
            ) : null}
            {type === "delivery-note" || routeEdit?.deliveryNoteId ? (
              <DeliveryNoteDeliveryBanner
                deliveryNoteId={type === "delivery-note" ? document.id : routeEdit!.deliveryNoteId!}
                kind={routeDeliveryKind}
                onKind={setRouteDeliveryKind}
                onState={setDeliveryState}
              />
            ) : null}
            {type === "delivery-note" && document.status === "DRAFT" ? (
              <DeliveryNoteWarehousePanel
                documentId={document.id}
                branchId={document.branchId}
                warehouseId={document.warehouseId}
                canEdit={canWrite}
                compact
                onUpdated={refreshDocument}
              />
            ) : null}
            <DocumentCreateWizard
              type={type}
              mode="edit"
              existingDocument={document}
              routeDeliveryKind={routeDeliveryKind}
              askRouteDeliveryKind={askRouteDeliveryKind}
            />
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-24 gap-2 text-muted-foreground">
            <Icons.AlertTriangle className="h-8 w-8" />
            <p className="text-sm">{error ?? "Document not found."}</p>
          </div>
        )}
      </div>
    </PageShell>
  );
}
