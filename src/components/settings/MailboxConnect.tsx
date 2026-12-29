"use client";
/**
 * Connects the mailbox a company sends from. The admin types an email address, the server works out
 * who hosts it, and the page then asks for the one thing still needed: a Google sign-in or a password.
 */
import * as React from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, Eye, EyeOff, Loader2, Mail, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api/client";
import type { CompanyEmail, MailboxLookup } from "@/lib/api/procurement-flow";

const BASE = "/api/settings/company-email";
type Busy = "" | "lookup" | "google" | "connect" | "test" | "disconnect" | "save";

export function isMailbox(data: CompanyEmail): boolean {
  return data.mode === "GOOGLE" || data.mode === "PASSWORD";
}

function Spinner() {
  return <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />;
}

export function MailboxConnect({ data, onChange }: { data: CompanyEmail; onChange: (next: CompanyEmail) => void }) {
  const [busy, setBusy] = React.useState<Busy>("");
  const [error, setError] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [found, setFound] = React.useState<MailboxLookup | null>(null);
  const [testTo, setTestTo] = React.useState("");
  const [changing, setChanging] = React.useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = React.useState(false);

  const connected = isMailbox(data);
  const stopped = Boolean(data.googleReconnect || data.passwordReconnect);

  const run = async (kind: Exclude<Busy, "">, work: () => Promise<void>) => {
    setBusy(kind);
    setError("");
    setMessage("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const post = <T,>(path: string, body: Record<string, unknown> = {}) => apiRequest<T>(`${BASE}${path}`, { method: "POST", body });
  const reset = () => {
    setFound(null);
    setChanging(false);
    setError("");
  };

  // Google sends the admin back here with a one-time code.
  const returned = React.useRef(false);
  React.useEffect(() => {
    if (returned.current) return;
    returned.current = true;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    const refused = params.get("error");
    if (!code && !refused) return;
    window.history.replaceState(null, "", window.location.pathname);
    if (refused) return setError("Google was not connected. Choose Connect Google to try again.");
    void run("google", async () => {
      onChange(await post<CompanyEmail>("/google/complete", { code, state }));
      setMessage("Mailbox connected. Send a test email to check it.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connectGoogle = () =>
    run("google", async () => {
      const { url } = await post<{ url: string }>("/google/start", { origin: window.location.origin });
      window.location.assign(url);
    });
  const lookup = (address: string) =>
    run("lookup", async () => setFound(await post<MailboxLookup>("/mailbox/lookup", { email: address })));
  const connectPassword = (values: Record<string, unknown>) =>
    run("connect", async () => {
      onChange(await post<CompanyEmail>("/mailbox/connect", values));
      reset();
      setMessage("Mailbox connected. Send a test email to check it.");
    });
  const test = () =>
    run("test", async () => {
      try {
        const { to } = await post<{ to: string }>("/mailbox/test", { to: testTo.trim() });
        setMessage(`Test email sent to ${to}. Check that it arrived.`);
      } catch (e) {
        // The server may have found that the connection has ended.
        await apiRequest<CompanyEmail>(BASE).then(onChange).catch(() => {});
        throw e;
      }
    });
  const disconnect = () =>
    run("disconnect", async () => {
      onChange(await post<CompanyEmail>("/mailbox/disconnect"));
      reset();
      setEmail("");
      setConfirmDisconnect(false);
      setMessage("Mailbox disconnected. Customer emails go from the OdaFlow address again.");
    });

  const googleButton = (label: string, variant: "default" | "outline" = "default") => (
    <Button type="button" variant={variant} disabled={Boolean(busy)} onClick={() => void connectGoogle()}>
      {busy === "google" ? <Spinner /> : null}
      {busy === "google" ? "Opening Google…" : label}
    </Button>
  );
  const passwordForm = (address: string, server?: MailboxLookup | null) => (
    <PasswordForm
      key={address}
      email={address}
      server={server ?? { email: address, provider: "other", smtpHost: data.smtpHost, smtpPort: data.smtpPort }}
      reconnecting={!server}
      name={data.fromName}
      busy={busy === "connect"}
      onSubmit={connectPassword}
    />
  );

  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm" aria-labelledby="mailbox-title">
      <div className="space-y-5 p-5 sm:p-6">
        {connected ? (
          <>
            <div className="flex items-start gap-4">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${stopped ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"}`}>
                {stopped ? <AlertTriangle className="h-5 w-5" aria-hidden /> : <CheckCircle2 className="h-5 w-5" aria-hidden />}
              </span>
              <div className="min-w-0 space-y-1">
                <p className={`text-sm font-medium ${stopped ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
                  {stopped ? "Emails are not being sent" : "Connected"}
                </p>
                <h2 id="mailbox-title" className="text-lg font-semibold [overflow-wrap:anywhere]">{data.fromEmail}</h2>
                <p className="text-sm text-muted-foreground">
                  {data.passwordReconnect
                    ? "The mail server no longer accepts the saved password. Enter the current password to start sending again."
                    : data.googleReconnect
                      ? "Google access has ended. Connect again to start sending."
                      : "Invoices, credit notes, delivery notes, statements and purchase orders are sent from this address."}
                </p>
                {!stopped ? (
                  <p className="text-sm text-muted-foreground">
                    {data.mode === "GOOGLE" || data.sentFolder
                      ? "A copy of each email is kept in this mailbox's Sent folder."
                      : "This mail server does not let us save copies in the Sent folder."}
                  </p>
                ) : null}
                {data.googleExpiresAt && !stopped ? (
                  <p className="text-sm text-muted-foreground">
                    Google access ends on {new Date(data.googleExpiresAt).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" })}. Connect again before then to keep sending.
                  </p>
                ) : null}
              </div>
            </div>
            {data.mode === "PASSWORD" && (stopped || changing) ? passwordForm(data.fromEmail) : null}
            {!stopped ? (
              <form
                className="space-y-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void test();
                }}
              >
                <Label htmlFor="mailbox-test-to">Send a test email to</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input id="mailbox-test-to" type="email" inputMode="email" required maxLength={254} placeholder="An inbox you can open" value={testTo} disabled={busy === "test"} onChange={(e) => setTestTo(e.target.value)} />
                  <Button type="submit" className="shrink-0" disabled={Boolean(busy) || !testTo.trim()}>
                    {busy === "test" ? <Spinner /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
                    {busy === "test" ? "Sending…" : "Send test"}
                  </Button>
                </div>
              </form>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {data.mode === "GOOGLE" ? googleButton("Connect Google again", stopped ? "default" : "outline") : null}
              {data.mode === "PASSWORD" && !stopped ? (
                <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => setChanging((on) => !on)}>
                  {changing ? "Cancel" : "Change password"}
                </Button>
              ) : null}
              <Button type="button" variant="ghost" className="text-muted-foreground" disabled={Boolean(busy)} onClick={() => setConfirmDisconnect(true)}>
                Disconnect
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Mail className="h-5 w-5" aria-hidden />
              </span>
              <div className="space-y-1">
                <h2 id="mailbox-title" className="text-lg font-semibold">Send from your own email address</h2>
                <p className="text-sm text-muted-foreground">
                  Customers will see your address on invoices, statements and other emails, and their replies come to you.
                </p>
              </div>
            </div>
            {!data.passwordAvailable ? (
              <div className="space-y-2">
                {googleButton("Connect Google")}
                <p className="text-xs text-muted-foreground">Works with Gmail and Google Workspace. The ERP can only send; it cannot read the mailbox.</p>
              </div>
            ) : !found ? (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void lookup(email.trim());
                }}
              >
                <Label htmlFor="mailbox-email">Which email address should customers see?</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="mailbox-email"
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    required
                    placeholder="accounts@yourcompany.co.ke"
                    value={email}
                    disabled={busy === "lookup"}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <Button type="submit" className="shrink-0" disabled={Boolean(busy) || !email.trim()}>
                    {busy === "lookup" ? <Spinner /> : null}
                    {busy === "lookup" ? "Finding your mail server…" : "Continue"}
                    {busy === "lookup" ? null : <ArrowRight className="ml-2 h-4 w-4" aria-hidden />}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-sm">
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{found.email}</span>
                  <Button type="button" variant="link" size="sm" className="h-auto shrink-0 p-0" disabled={Boolean(busy)} onClick={reset}>
                    Change
                  </Button>
                </div>
                {found.provider === "google" ? (
                  <div className="space-y-2">
                    <p className="text-sm">This is a Google mailbox, so no password is needed here. Sign in with Google and allow sending.</p>
                    {data.googleAvailable ? googleButton("Connect Google") : <p className="text-sm text-muted-foreground">Connecting Google is not switched on for this company. Contact OdaFlow support.</p>}
                  </div>
                ) : found.provider === "microsoft" ? (
                  <p className="text-sm">
                    This mailbox is with Microsoft (Outlook or Microsoft 365), which cannot be connected here yet. Use another address, or contact OdaFlow support.
                  </p>
                ) : (
                  passwordForm(found.email, found)
                )}
              </div>
            )}
          </>
        )}
        <div aria-live="polite" className="empty:hidden">
          {error ? (
            <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
            </p>
          ) : message ? (
            <p role="status" className="flex items-start gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{message}</span>
            </p>
          ) : null}
        </div>
      </div>
      {connected && !stopped ? (
        <SenderDetails
          key={data.revision}
          data={data}
          busy={busy === "save"}
          onSave={(values) =>
            run("save", async () => {
              onChange(await apiRequest<CompanyEmail>(BASE, { method: "PUT", body: { mode: data.mode, revision: data.revision, ...values } }));
              setMessage("Saved.");
            })
          }
        />
      ) : null}
      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title="Disconnect this mailbox?"
        description={`Emails will stop going from ${data.fromEmail}. Customer emails go from the OdaFlow address until you connect a mailbox again.`}
        confirmLabel="Disconnect"
        variant="destructive"
        onConfirm={() => void disconnect()}
      />
    </section>
  );
}

function PasswordForm({ email, server, reconnecting, name, busy, onSubmit }: {
  email: string;
  server: MailboxLookup;
  reconnecting: boolean;
  name: string;
  busy: boolean;
  onSubmit: (values: Record<string, unknown>) => void;
}) {
  const [password, setPassword] = React.useState("");
  const [shown, setShown] = React.useState(false);
  const [fromName, setFromName] = React.useState(name);
  const [host, setHost] = React.useState(server.smtpHost ?? "");
  const [port, setPort] = React.useState(String(server.smtpPort ?? 465));
  const [settingsOpen, setSettingsOpen] = React.useState(!server.smtpHost);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ email, password, fromName, smtpHost: host.trim(), smtpPort: Number(port) });
      }}
    >
      <fieldset disabled={busy} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="mailbox-password">Mailbox password</Label>
          <div className="relative">
            <Input
              id="mailbox-password"
              type={shown ? "text" : "password"}
              autoComplete="new-password"
              autoFocus
              required
              className="pr-11"
              value={password}
              aria-describedby="mailbox-password-help"
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={shown ? "Hide password" : "Show password"}
              onClick={() => setShown((on) => !on)}
            >
              {shown ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            </button>
          </div>
          <p id="mailbox-password-help" className="text-xs text-muted-foreground">
            The password that opens this mailbox in Outlook, on a phone or in webmail, not your ERP password. It is stored encrypted and never shown again.
          </p>
        </div>
        {!reconnecting ? (
          <div className="space-y-1.5">
            <Label htmlFor="mailbox-name">Name customers see</Label>
            <Input id="mailbox-name" maxLength={120} placeholder="Your company name" value={fromName} onChange={(e) => setFromName(e.target.value)} />
          </div>
        ) : null}
        <div className="rounded-lg border">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((on) => !on)}
          >
            <span className="flex min-w-0 items-center gap-2">
              {server.smtpHost ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden /> : <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />}
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {server.smtpHost ? `Mail server found: ${server.smtpHost}` : "We could not find your mail server. Enter it below."}
              </span>
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${settingsOpen ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {settingsOpen ? (
            <div className="grid gap-3 border-t p-3 sm:grid-cols-[1fr_9rem]">
              <div className="space-y-1.5">
                <Label htmlFor="mailbox-host">Outgoing (SMTP) server</Label>
                <Input id="mailbox-host" required placeholder="mail.yourcompany.co.ke" value={host} onChange={(e) => setHost(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mailbox-port">Port</Label>
                <select id="mailbox-port" className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" value={port} onChange={(e) => setPort(e.target.value)}>
                  <option value="465">465 (SSL)</option>
                  <option value="587">587 (TLS)</option>
                </select>
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">Your email or web hosting provider can give you these.</p>
            </div>
          ) : null}
        </div>
        <Button type="submit" disabled={busy || !password}>
          {busy ? <Spinner /> : null}
          {busy ? "Checking the password…" : reconnecting ? "Save password" : "Connect mailbox"}
        </Button>
      </fieldset>
    </form>
  );
}

function SenderDetails({ data, busy, onSave }: { data: CompanyEmail; busy: boolean; onSave: (values: { fromName: string; replyTo: string }) => void }) {
  const [fromName, setFromName] = React.useState(data.fromName);
  const [replyTo, setReplyTo] = React.useState(data.replyTo);
  const changed = fromName !== data.fromName || replyTo !== data.replyTo;
  return (
    <form
      className="space-y-4 border-t bg-muted/30 p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ fromName, replyTo });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="sender-name">Name customers see</Label>
          <Input id="sender-name" required maxLength={120} value={fromName} onChange={(e) => setFromName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sender-reply">Replies go to</Label>
          <Input id="sender-reply" type="email" required value={replyTo} onChange={(e) => setReplyTo(e.target.value)} />
        </div>
      </div>
      {changed ? (
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? <Spinner /> : null}
          Save changes
        </Button>
      ) : null}
    </form>
  );
}
