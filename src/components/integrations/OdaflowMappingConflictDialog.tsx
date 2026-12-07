"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Icons from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { OdaflowErmLookupMapping } from "@/lib/api/odaflow-integration";
import { sfaProductKindLabel } from "@/lib/odaflow-mapping-utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "product" | "customer";
  erpLabel: string;
  odaflowLabel: string;
  odaflowPackSize?: string;
  odaflowBarcode?: string;
  existingMappings: OdaflowErmLookupMapping[];
  productConflictReason?: "same_catalog" | "size_mismatch";
  onConfirmLink: () => void;
  onSearchAgain: () => void;
  onCreateNew?: () => void;
};

function formatSfaProductLabel(name: string, packSize?: string, barcode?: string) {
  const parts = [name.trim(), packSize?.trim(), barcode?.trim()].filter(
    (part): part is string => Boolean(part)
  );
  return parts.join(" · ");
}

function looksLikeRawId(value: string): boolean {
  return /^[a-f0-9]{24}$/i.test(value.trim());
}

/** A shop name. A database id is not something to show in this warning. */
function readableSfaLabel(mapping: OdaflowErmLookupMapping): string | null {
  const named = mapping.odaflowName?.trim();
  if (named && !looksLikeRawId(named)) return formatSfaProductLabel(named, mapping.odaflowPackSize);
  const label = mapping.displayLabel?.trim();
  if (label && !looksLikeRawId(label)) return label;
  return null;
}

/** Name, then size, then barcode. A database id is never the label. */
function matchedProductLabel(mapping: OdaflowErmLookupMapping): string | null {
  const name = mapping.odaflowName?.trim();
  const readableName = name && !looksLikeRawId(name) ? name : undefined;
  if (readableName) {
    return formatSfaProductLabel(readableName, mapping.odaflowPackSize, mapping.odaflowBarcode);
  }
  const barcode = mapping.odaflowBarcode?.trim();
  if (barcode) return `Barcode ${barcode}`;
  const fromDisplay = mapping.displayLabel?.trim();
  if (fromDisplay && !looksLikeRawId(fromDisplay)) return fromDisplay;
  return null;
}

function formatExistingMapping(mapping: OdaflowErmLookupMapping) {
  const kind = sfaProductKindLabel(mapping.sfaProductKind);
  const base = matchedProductLabel(mapping) ?? "another Odaflow product";
  return kind ? `${base} (${kind})` : base;
}

export function OdaflowMappingConflictDialog({
  open,
  onOpenChange,
  kind,
  erpLabel,
  odaflowLabel,
  odaflowPackSize,
  odaflowBarcode,
  existingMappings,
  productConflictReason,
  onConfirmLink,
  onSearchAgain,
  onCreateNew,
}: Props) {
  const entityWord = kind === "product" ? "product" : "customer";
  const orderLineLabel = formatSfaProductLabel(odaflowLabel, odaflowPackSize, odaflowBarcode);
  const existingLabel =
    existingMappings.length === 1
      ? formatExistingMapping(existingMappings[0]!)
      : existingMappings.map(formatExistingMapping).join(", ");
  const existingCustomerName = existingMappings
    .map((mapping) => readableSfaLabel(mapping))
    .filter((name): name is string => Boolean(name))
    .join(", ");

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-background/80 backdrop-blur-sm" />
        <Dialog.Content
          className={cn(
            "fixed left-[50%] top-[50%] z-[80] grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-6 shadow-lg rounded-lg"
          )}
        >
          <Dialog.Title className="text-lg font-semibold flex items-center gap-2">
            <Icons.Link2 className="h-4 w-4 text-amber-600 shrink-0" />
            {kind === "product"
              ? "This ERP product is already matched in Odaflow"
              : "This ERP customer is already matched in Odaflow"}
          </Dialog.Title>
          <Dialog.Description asChild>
            <div className="space-y-3 text-sm text-muted-foreground">
              {kind === "product" ? (
                <>
                  <p>
                    Your order line{" "}
                    <span className="font-medium text-foreground">{orderLineLabel}</span> is being linked to ERP product{" "}
                    <span className="font-medium text-foreground">{erpLabel}</span>.
                  </p>
                  {productConflictReason === "same_catalog" ? (
                    <>
                      <p>
                        That ERP product is already linked to another{" "}
                        {sfaProductKindLabel(
                          existingMappings.find((m) => m.sfaProductKind)?.sfaProductKind
                        ) ?? "SFA"}{" "}
                        product:{" "}
                        <span className="font-medium text-foreground">{existingLabel}</span>. Only one SFA product per
                        catalog (Modern Trade or General Trade) can map to each ERP SKU.
                      </p>
                      <p>Search for the correct ERP product, or create one if this size is missing from your catalog.</p>
                    </>
                  ) : (
                    <>
                      <p>
                        That ERP product is already matched to a different Odaflow SFA size:{" "}
                        <span className="font-medium text-foreground">{existingLabel}</span>. Each size needs its own
                        ERP product.
                      </p>
                      <p>
                        Modern Trade and General Trade can share one ERP SKU when the size matches, but you cannot link
                        two different sizes to the same ERP product.
                      </p>
                    </>
                  )}
                  <p>Are you sure you want to override the saved match?</p>
                </>
              ) : (
                <>
                  <p>
                    <span className="font-medium text-foreground">{erpLabel}</span> is already matched to{" "}
                    {existingCustomerName ? (
                      <>
                        <span className="font-medium text-foreground">{existingCustomerName}</span> in Odaflow.
                      </>
                    ) : (
                      <>another customer in Odaflow.</>
                    )}
                  </p>
                  <p>
                    You are linking order customer{" "}
                    <span className="font-medium text-foreground">{orderLineLabel}</span> to the same ERP customer.
                    Search for the correct ERP customer, or create one if this account is missing.
                  </p>
                  <p>Are you sure you want to change the saved match for future orders?</p>
                </>
              )}
            </div>
          </Dialog.Description>
          <div className="flex flex-col gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onSearchAgain();
                onOpenChange(false);
              }}
            >
              Search again
            </Button>
            {onCreateNew ? (
              <Button type="button" variant="outline" onClick={onCreateNew}>
                <Icons.Plus className="mr-1.5 h-3.5 w-3.5" />
                Create new ERP {entityWord}
                {kind === "product" ? " — missing from catalog" : ""}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => {
                onConfirmLink();
                onOpenChange(false);
              }}
            >
              Change mapping anyway
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
