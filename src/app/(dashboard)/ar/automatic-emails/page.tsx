"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AutomaticEmailsPage } from "@/components/finance/automatic-emails/AutomaticEmailsPage";

function AutomaticEmails() {
  const router = useRouter();
  const kind = useSearchParams().get("tab") === "invoices" ? "INVOICE" : "STATEMENT";
  return (
    <AutomaticEmailsPage
      kind={kind}
      onKindChange={(next) => router.replace(`/ar/automatic-emails?tab=${next === "INVOICE" ? "invoices" : "statements"}`, { scroll: false })}
    />
  );
}

export default function Page() {
  return (
    <React.Suspense fallback={null}>
      <AutomaticEmails />
    </React.Suspense>
  );
}
