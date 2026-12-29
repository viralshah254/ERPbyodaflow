"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AutomaticEmailsPage } from "@/components/finance/automatic-emails/AutomaticEmailsPage";
import { kindForTab, KINDS } from "@/components/finance/automatic-emails/kinds";

function AutomaticEmails() {
  const router = useRouter();
  const kind = kindForTab(useSearchParams().get("tab"));
  return (
    <AutomaticEmailsPage
      kind={kind}
      onKindChange={(next) => router.replace(`/ar/automatic-emails?tab=${KINDS[next].tab}`, { scroll: false })}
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
