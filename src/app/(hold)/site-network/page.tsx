"use client";

import { Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function SiteNetworkBlockedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-16 text-foreground">
      <section className="w-full max-w-lg space-y-6">
        <Wifi className="h-8 w-8 text-primary" aria-hidden />
        <div className="space-y-3">
          <h1 className="text-3xl font-semibold tracking-tight">This device is outside the site network</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            ERP opens for phones and computers on the site Wi-Fi or the site cable. Join that network, then try again.
          </p>
        </div>
        <Button type="button" onClick={() => window.location.assign("/dashboard")}>
          Try again
        </Button>
      </section>
    </main>
  );
}
