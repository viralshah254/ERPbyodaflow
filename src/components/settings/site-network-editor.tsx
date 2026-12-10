"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  type SiteNetworkExemption,
  type SiteNetworkRule,
  type SiteNetworkSaveBody,
  type SiteNetworkSettings,
  type SiteNetworkUser,
} from "@/lib/api/site-network";
import { toast } from "sonner";
import { Info, Plus, Save, Trash2 } from "lucide-react";

type DurationMode = "permanent" | "temporary";

type DraftExemption = {
  userId: string;
  mode: DurationMode;
  untilLocal: string;
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function defaultTemporaryLocal(): string {
  return toLocalInput(new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString());
}

function draftsFrom(exemptions: SiteNetworkExemption[]): DraftExemption[] {
  return exemptions.map((exemption) => ({
    userId: exemption.userId,
    mode: exemption.until ? "temporary" : "permanent",
    untilLocal: exemption.until ? toLocalInput(exemption.until) : "",
  }));
}

/** True when a site row is this browser’s public address, with or without a single-host prefix. */
function listsThisConnection(observedIp: string, cidr: string): boolean {
  const host = observedIp.trim().toLowerCase();
  const rule = cidr.trim().toLowerCase();
  if (!host || !rule) return false;
  if (rule === host) return true;
  const slash = rule.indexOf("/");
  if (slash === -1) return false;
  const prefix = rule.slice(slash + 1);
  return rule.slice(0, slash) === host && (prefix === "32" || prefix === "128");
}

export function SiteNetworkEditor({
  settings,
  loading,
  loadError,
  canManage,
  saving,
  showCurrentConnection,
  intro,
  onSave,
}: {
  settings: SiteNetworkSettings | null;
  loading: boolean;
  loadError: string;
  canManage: boolean;
  saving: boolean;
  showCurrentConnection: boolean;
  intro: string;
  onSave: (body: SiteNetworkSaveBody) => Promise<void>;
}) {
  const [enabled, setEnabled] = React.useState(false);
  const [limitMode, setLimitMode] = React.useState<DurationMode>("permanent");
  const [limitUntil, setLimitUntil] = React.useState("");
  const [networks, setNetworks] = React.useState<SiteNetworkRule[]>([]);
  const [drafts, setDrafts] = React.useState<DraftExemption[]>([]);
  const [observedIp, setObservedIp] = React.useState("");
  const [users, setUsers] = React.useState<SiteNetworkUser[]>([]);
  const [personQuery, setPersonQuery] = React.useState("");

  React.useEffect(() => {
    if (!settings) return;
    setEnabled(settings.enabled);
    setLimitMode(settings.enabledUntil ? "temporary" : "permanent");
    setLimitUntil(settings.enabledUntil ? toLocalInput(settings.enabledUntil) : "");
    setNetworks(settings.networks);
    setDrafts(draftsFrom(settings.exemptions));
    setObservedIp(settings.observedIp);
    setUsers(settings.users);
  }, [settings]);

  const visibleUsers = users.filter((user) => {
    const query = personQuery.trim().toLowerCase();
    if (!query) return true;
    return `${user.name} ${user.email}`.toLowerCase().includes(query);
  });
  const earliest = toLocalInput(new Date().toISOString());

  const currentConnectionListed = Boolean(observedIp) && networks.some((network) => listsThisConnection(observedIp, network.cidr));

  const useThisConnection = () => {
    if (!observedIp || currentConnectionListed) return;
    setNetworks((current) => [...current, { id: "", label: "This site", cidr: observedIp }]);
  };

  const setDraft = (userId: string, next: DraftExemption | null) => {
    setDrafts((current) => {
      const rest = current.filter((entry) => entry.userId !== userId);
      return next ? [...rest, next] : rest;
    });
  };

  const handleSave = async () => {
    if (!settings || loadError) return;
    const enabledUntil = !enabled || limitMode === "permanent" ? null : fromLocalInput(limitUntil);
    if (enabled && limitMode === "temporary" && !enabledUntil) {
      toast.error("Choose when the temporary limit ends.");
      return;
    }
    const exemptions: SiteNetworkExemption[] = [];
    for (const draft of drafts) {
      if (draft.mode === "permanent") {
        exemptions.push({ userId: draft.userId, until: null });
        continue;
      }
      const until = fromLocalInput(draft.untilLocal);
      if (!until) {
        toast.error("Choose when each temporary exception ends.");
        return;
      }
      exemptions.push({ userId: draft.userId, until });
    }
    await onSave({
      enabled,
      enabledUntil,
      networks: networks.map((network) => ({
        ...(network.id ? { id: network.id } : {}),
        label: network.label,
        cidr: network.cidr,
      })),
      exemptions,
    });
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{intro}</p>
      {showCurrentConnection && !currentConnectionListed ? (
        <div className="rounded-lg border bg-muted/40 p-4">
          <p className="text-sm font-medium">This connection</p>
          <p className="mt-1 font-mono text-sm">{observedIp || (loading ? "Reading address…" : "Address unavailable")}</p>
          {loadError ? <p className="mt-2 text-sm text-destructive">{loadError}</p> : null}
          <p className="mt-2 text-sm text-muted-foreground">
            Open this page on a device at the site, then add the address shown here. Every device on that same internet connection uses it.
          </p>
          <Button type="button" variant="outline" className="mt-3" disabled={loading || !canManage || !observedIp} onClick={useThisConnection}>
            <Plus className="mr-2 h-4 w-4" />
            Add this connection
          </Button>
        </div>
      ) : (
        <div className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          {loadError ? <p className="mb-2 text-destructive">{loadError}</p> : null}
          Type the public address the organisation sees on its own Site network page while someone is at the site. Adding the address of this Odaflow connection would allow the wrong network.
        </div>
      )}

      <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
        <div className="space-y-1">
          <Label htmlFor="site-network-enabled">Limit ERP to these site networks</Label>
          <p className="text-sm text-muted-foreground">
            {showCurrentConnection
              ? "Leave this off until the site address is on the list. The browser you save from has to be on an allowed network."
              : "Leave this off until the customer’s site address is on the list."}
          </p>
        </div>
        <Switch
          id="site-network-enabled"
          checked={enabled}
          onCheckedChange={setEnabled}
          disabled={loading || !canManage}
          aria-label="Limit ERP to these site networks"
        />
      </div>

      <fieldset className="space-y-3 rounded-lg border p-4" disabled={loading || !canManage}>
        <legend className="px-1 text-sm font-medium">How long the limit lasts</legend>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="radio"
            name="site-limit-duration"
            className="mt-1"
            checked={limitMode === "permanent"}
            onChange={() => setLimitMode("permanent")}
          />
          <span>
            <span className="font-medium">Permanent</span>
            <span className="mt-1 block text-muted-foreground">Stays on until an organisation admin or an Odaflow admin turns it off.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="radio"
            name="site-limit-duration"
            className="mt-1"
            checked={limitMode === "temporary"}
            onChange={() => {
              setLimitMode("temporary");
              setLimitUntil((current) => current || defaultTemporaryLocal());
            }}
          />
          <span className="min-w-0 flex-1">
            <span className="font-medium">Temporary</span>
            <span className="mt-1 block text-muted-foreground">Ends at the time you choose. ERP then opens from any network again.</span>
            {limitMode === "temporary" ? (
              <span className="mt-3 block space-y-1">
                <Label htmlFor="site-limit-until">Ends</Label>
                <Input id="site-limit-until" type="datetime-local" min={earliest} value={limitUntil} onChange={(event) => setLimitUntil(event.target.value)} />
                {limitUntil && new Date(limitUntil).getTime() <= Date.now() ? (
                  <span className="block text-muted-foreground">This temporary limit has ended. Choose a new end time, or switch to permanent.</span>
                ) : null}
              </span>
            ) : null}
          </span>
        </label>
      </fieldset>

      <div className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">Sites</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            One row per site. Use a single public address, or a small range such as a /24, when the site’s internet provider assigns a block.
          </p>
        </div>
        {networks.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sites yet.</p>
        ) : (
          networks.map((network, index) => (
            <div key={network.id || `site-${index}`} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="space-y-1">
                <Label htmlFor={`site-label-${index}`}>Site name</Label>
                <Input
                  id={`site-label-${index}`}
                  value={network.label}
                  maxLength={80}
                  disabled={!canManage}
                  placeholder="Plant"
                  onChange={(event) => {
                    const label = event.target.value;
                    setNetworks((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, label } : row)));
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`site-cidr-${index}`}>Public address</Label>
                <Input
                  id={`site-cidr-${index}`}
                  value={network.cidr}
                  disabled={!canManage}
                  placeholder="41.90.64.15"
                  spellCheck={false}
                  onChange={(event) => {
                    const cidr = event.target.value;
                    setNetworks((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, cidr } : row)));
                  }}
                />
              </div>
              <div className="flex items-end">
                <Button type="button" variant="ghost" disabled={!canManage} onClick={() => setNetworks((current) => current.filter((_, rowIndex) => rowIndex !== index))}>
                  <Trash2 className="mr-2 h-4 w-4" />
                  Remove
                </Button>
              </div>
            </div>
          ))
        )}
        <Button type="button" variant="outline" disabled={loading || !canManage} onClick={() => setNetworks((current) => [...current, { id: "", label: "", cidr: "" }])}>
          <Plus className="mr-2 h-4 w-4" />
          Add a site
        </Button>
      </div>

      <div className="space-y-3">
        <div>
          <h3 className="text-base font-semibold">Away from the site</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Road sales use mobile data, which is a different address. A permanent exception stays until an admin removes it. A temporary exception ends at the time you choose.
          </p>
        </div>
        <Label htmlFor="site-person-search" className="sr-only">Find a person</Label>
        <Input id="site-person-search" value={personQuery} disabled={!canManage} placeholder="Find a person" onChange={(event) => setPersonQuery(event.target.value)} />
        <div className="max-h-96 space-y-2 overflow-y-auto rounded-lg border p-3">
          {visibleUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {loading ? "Loading people…" : loadError ? "People could not be loaded." : "No matching people."}
            </p>
          ) : (
            visibleUsers.map((user) => {
              const draft = drafts.find((entry) => entry.userId === user.id);
              return (
                <div key={user.id} className="rounded-md px-1 py-2">
                  <label className="flex items-start gap-3">
                    <Checkbox
                      checked={Boolean(draft)}
                      disabled={!canManage}
                      onCheckedChange={(value) => setDraft(user.id, value === true ? { userId: user.id, mode: "permanent", untilLocal: "" } : null)}
                      aria-label={`Allow ${user.name || user.email} to sign in away from the site`}
                    />
                    <span>
                      <span className="block text-sm font-medium">{user.name || user.email}</span>
                      <span className="block text-xs text-muted-foreground">{user.email}</span>
                    </span>
                  </label>
                  {draft ? (
                    <div className="ml-7 mt-2 flex flex-wrap items-end gap-3">
                      <label className="block text-sm">
                        Duration
                        <select
                          className="mt-1 h-10 rounded-md border border-input bg-background px-3 text-sm"
                          value={draft.mode}
                          disabled={!canManage}
                          onChange={(event) => {
                            const mode = event.target.value === "temporary" ? "temporary" : "permanent";
                            setDraft(user.id, {
                              ...draft,
                              mode,
                              untilLocal: mode === "temporary" ? draft.untilLocal || defaultTemporaryLocal() : "",
                            });
                          }}
                        >
                          <option value="permanent">Permanent</option>
                          <option value="temporary">Temporary</option>
                        </select>
                      </label>
                      {draft.mode === "temporary" ? (
                        <label className="block text-sm">
                          Ends
                          <Input className="mt-1" type="datetime-local" min={earliest} disabled={!canManage} value={draft.untilLocal} onChange={(event) => setDraft(user.id, { ...draft, untilLocal: event.target.value })} />
                        </label>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={saving || loading || !canManage || !settings || Boolean(loadError)} onClick={() => void handleSave()}>
          <Save className="mr-2 h-4 w-4" />
          Save changes
        </Button>
        {!canManage && (
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            Organisation admins change this. Ask an administrator if you need a permanent or temporary exception.
          </p>
        )}
      </div>
    </div>
  );
}
