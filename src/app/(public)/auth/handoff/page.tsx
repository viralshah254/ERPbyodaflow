"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { completeOdaflowHandoff, isErpApprovalPending } from "@/lib/auth/complete-odaflow-handoff";
import { SsoContinuityScreen } from "@/components/auth/sso-continuity-screen";
import { odaflowHubResumeUrl } from "@/lib/auth/odaflow-hub";

function HandoffContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = React.useState<string | null>(null);
  const [waiting, setWaiting] = React.useState<string | null>(null);

  React.useEffect(() => {
    const code = params.get("code")?.trim();
    const next = params.get("next") || "";
    if (!code) {
      setError("Missing handoff code.");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const fallback = await completeOdaflowHandoff(code);
        if (cancelled) return;
        const dest = next.startsWith("/") && next !== "/" ? next : fallback;
        router.replace(dest);
      } catch (err) {
        if (cancelled) return;
        if (isErpApprovalPending(err)) {
          setWaiting(err.message);
          return;
        }
        setError(err instanceof Error ? err.message : "Could not continue into ERP.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params, router]);

  return (
    <SsoContinuityScreen
      title="Opening ERP"
      message="Continuing your session"
      error={error}
      waiting={waiting ? { title: "Waiting for approval", message: waiting } : undefined}
      actionHref={odaflowHubResumeUrl("erp")}
      actionLabel="Back to Odaflow"
      secondaryHref="/auth/sign-out"
      secondaryLabel="Sign out"
    />
  );
}

export default function ErpHandoffPage() {
  return (
    <React.Suspense fallback={<SsoContinuityScreen title="Opening ERP" message="Continuing your session" />}>
      <HandoffContent />
    </React.Suspense>
  );
}
