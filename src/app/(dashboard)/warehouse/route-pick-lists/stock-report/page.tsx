"use client";

import * as React from "react";
import { PageShell } from "@/components/layout/page-shell";
import { RouteStockReport } from "@/components/warehouse/RouteStockReport";

export default function RouteStockReportPage() {
  return (
    <PageShell>
      <React.Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <RouteStockReport />
      </React.Suspense>
    </PageShell>
  );
}
