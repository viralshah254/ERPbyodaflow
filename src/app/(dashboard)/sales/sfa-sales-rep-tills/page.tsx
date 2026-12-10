"use client";

import * as React from "react";
import Link from "next/link";
import { PageShell } from "@/components/layout/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SfaSalesRepTillsPanel } from "@/components/sales/SfaSalesRepTillsPanel";
import { useErpSfaEnrollment } from "@/lib/integrations/use-erp-sfa-enrollment";
import { useAuthStore } from "@/stores/auth-store";
import { hasRuntimePermission } from "@/lib/settings/hub-permissions";
import * as Icons from "lucide-react";

export default function SfaSalesRepTillsPage() {
  const permissions = useAuthStore((s) => s.permissions ?? []);
  const canWrite = hasRuntimePermission(permissions, "sales.write") ||
    hasRuntimePermission(permissions, "inventory.write");
  const { enrolled: sfaEnrolled, loading: sfaEnrollmentLoading } = useErpSfaEnrollment();

  return (
    <PageShell>
      <PageHeader
        title="Sales rep tills"
        description="Add or update M-Pesa till numbers on SFA sales reps so they appear ready on sales orders."
        breadcrumbs={[
          { label: "SFA sync", href: "/sales/odaflow-customer-matching" },
          { label: "Sales rep tills" },
        ]}
        sticky
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/settings/integrations/odaflow?tab=setup">
              <Icons.Settings className="mr-2 h-4 w-4" />
              Connector settings
            </Link>
          </Button>
        }
      />

      <div className="p-6">
        {sfaEnrollmentLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            Checking your Odaflow connection…
          </div>
        ) : sfaEnrolled ? (
          <SfaSalesRepTillsPanel canWrite={canWrite} />
        ) : (
          <Card>
            <CardContent className="flex flex-col items-start gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-base font-medium">Odaflow is not connected yet</p>
                <p className="max-w-xl text-sm text-muted-foreground">
                  Finish the SFA connector setup first, then you can set till numbers on fetched sales reps here.
                </p>
              </div>
              <Button type="button" asChild>
                <Link href="/settings/integrations/odaflow?tab=setup">
                  Go to Setup
                  <Icons.ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </PageShell>
  );
}
