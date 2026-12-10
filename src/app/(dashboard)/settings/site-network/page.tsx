"use client";

import * as React from "react";
import { PageLayout } from "@/components/layout/page-layout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SiteNetworkEditor } from "@/components/settings/site-network-editor";
import { useAuthStore } from "@/stores/auth-store";
import { fetchSiteNetworkApi, saveSiteNetworkApi, type SiteNetworkSettings } from "@/lib/api/site-network";
import { toast } from "sonner";
import { Wifi } from "lucide-react";

export default function SiteNetworkSettingsPage() {
  const permissions = useAuthStore((s) => s.permissions);
  const canManage = permissions.includes("admin.settings") || permissions.includes("*");
  const [settings, setSettings] = React.useState<SiteNetworkSettings | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    void fetchSiteNetworkApi()
      .then((next) => {
        if (cancelled) return;
        setSettings(next);
        setLoadError("");
      })
      .catch((error: Error) => {
        if (!cancelled) {
          setLoadError(error.message);
          toast.error(error.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <PageLayout
      title="Site network"
      description="Permanent or temporary limit to each site’s internet connection"
      breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Site network" }]}
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wifi className="h-5 w-5" aria-hidden />
            On-site access
          </CardTitle>
          <CardDescription>
            Phones and computers at the plant or bakery share that site’s public internet address. Add that address and ERP opens for devices on the site Wi-Fi or cable. A laptop taken home, or a phone on mobile data, stays out.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SiteNetworkEditor
            settings={settings}
            loading={loading}
            loadError={loadError}
            canManage={canManage}
            saving={saving}
            showCurrentConnection
            intro="Organisation admins manage this for the ERP website. Dispatch and the other phone apps stay available on mobile data, because a phone’s address changes as it moves. Odaflow admins can manage the same limit from the customer record."
            onSave={async (body) => {
              setSaving(true);
              try {
                const next = await saveSiteNetworkApi(body);
                setSettings(next);
                toast.success(next.enabled ? "Site network limit saved." : "Site network settings saved.");
              } catch (error) {
                toast.error((error as Error).message);
              } finally {
                setSaving(false);
              }
            }}
          />
        </CardContent>
      </Card>
    </PageLayout>
  );
}
