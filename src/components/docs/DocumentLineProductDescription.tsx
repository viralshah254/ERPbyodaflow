import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ItemCodeMark } from "@/components/products/ItemCodeMark";
import {
  deliveryLineBarcode,
  deliveryLinePrimaryLabel,
  deliveryLineSize,
  deliveryLineSku,
  type DeliveryLineLabelInput,
} from "@/lib/documents/format-delivery-line";
import { cn } from "@/lib/utils";
import { CAPS_ON_PRODUCT_CLASS } from "@/lib/org/product-text";

type DocumentLineProductDescriptionProps = {
  line: DeliveryLineLabelInput;
  fmcgOrg?: boolean;
  nameClassName?: string;
};

export function DocumentLineProductDescription({
  line,
  fmcgOrg = false,
  nameClassName,
}: DocumentLineProductDescriptionProps) {
  const name = deliveryLinePrimaryLabel(line);
  const productId = (line.productId ?? "").trim();
  const productHref = productId ? `/master/products/${encodeURIComponent(productId)}` : "";
  const sku = deliveryLineSku(line);

  if (fmcgOrg) {
    const sizeLabel = deliveryLineSize(line);
    const barcode = !sku ? deliveryLineBarcode(line) : undefined;
    const nameClass = cn(
      "block",
      CAPS_ON_PRODUCT_CLASS,
      sizeLabel ? "pr-14" : "",
      productHref ? "hover:underline underline-offset-2" : "",
      nameClassName
    );

    return (
      <div className="flex min-w-0 items-start gap-2">
        {sku ? <ItemCodeMark code={sku} className="mt-0.5" /> : null}
        <div className="relative min-w-0 flex-1">
          {sizeLabel ? (
            <Badge
              variant="secondary"
              className="absolute right-0 top-0 px-1.5 py-0 text-[10px] font-normal"
            >
              {sizeLabel}
            </Badge>
          ) : null}
          {productHref ? (
            <Link href={productHref} className={nameClass}>
              {name}
            </Link>
          ) : (
            <span className={nameClass}>{name}</span>
          )}
          {barcode ? (
            <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{barcode}</p>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <>
      {productHref ? (
        <Link href={productHref} className={cn(CAPS_ON_PRODUCT_CLASS, nameClassName, "hover:underline underline-offset-2")}>
          {name}
        </Link>
      ) : (
        <span className={cn(CAPS_ON_PRODUCT_CLASS, nameClassName)}>{name}</span>
      )}
      {sku ? <p className="truncate font-mono text-xs text-muted-foreground">{sku}</p> : null}
    </>
  );
}
