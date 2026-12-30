"use client";

import * as React from "react";
import Link from "next/link";
import * as Icons from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TablePagination } from "@/components/ui/table-pagination";
import { LIST_TABLE_STATIC_CLASS } from "@/components/layout/page-shell";
import {
  fetchFailedEmail,
  fetchFailedEmails,
  retryFailedEmail,
  type FailedEmail,
} from "@/lib/api/odaflow-integration";
import { formatDocumentCreatedLabel } from "@/lib/format/nairobi-datetime";

const PAGE_SIZE_OPTIONS = [25, 50, 100];
const POLL_MS = 5_000;
/** Reading a long LPO can take a few minutes. */
const POLL_LIMIT_MS = 5 * 60_000;

type Row = FailedEmail & { retryError?: string; slow?: boolean };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function Result({ row }: { row: Row }) {
  if (row.state === "sending") {
    return (
      <span className="inline-flex items-center gap-2 text-muted-foreground">
        {row.slow ? null : <Icons.Loader2 className="h-4 w-4 animate-spin" />}
        {row.slow ? "Still being read. Refresh in a few minutes." : "Reading the file again…"}
      </span>
    );
  }
  if (row.state === "sent") {
    return (
      <span className="text-emerald-700 dark:text-emerald-400">
        Sent. Look for it in{" "}
        <Link href="/sales/orders" className="underline">Orders</Link> or{" "}
        <Link href="/sales/odaflow-sync-queue" className="underline">Orders to review</Link>.
      </span>
    );
  }
  if (row.state === "no_order") return <span>The file was read, but no order was found in it.</span>;
  return (
    <>
      <div>{row.reason}</div>
      {row.retryError ? <div className="text-xs text-destructive">{row.retryError}</div> : null}
    </>
  );
}

export function FailedEmailsPanel() {
  const [rows, setRows] = React.useState<Row[]>([]);
  const [total, setTotal] = React.useState(0);
  const [pageOffset, setPageOffset] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(PAGE_SIZE_OPTIONS[0]);
  const [reloadToken, setReloadToken] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const mounted = React.useRef(true);

  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchFailedEmails({ page: pageOffset / pageSize + 1, limit: pageSize })
      .then((result) => {
        if (cancelled) return;
        setRows(result.items);
        setTotal(result.total);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the failed emails.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pageOffset, pageSize, reloadToken]);

  const patch = (id: string, change: Partial<Row>) => {
    if (mounted.current) setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)));
  };

  async function retry(row: Row) {
    patch(row.id, { state: "sending", retryError: undefined, slow: false });
    try {
      await retryFailedEmail(row.id);
    } catch (err) {
      patch(row.id, { state: "failed", retryError: err instanceof Error ? err.message : "Could not retry this email." });
      return;
    }
    const stopAt = Date.now() + POLL_LIMIT_MS;
    while (mounted.current && Date.now() < stopAt) {
      await wait(POLL_MS);
      if (!mounted.current) return;
      // A missed check is not a failed retry: ask again on the next turn.
      const latest = await fetchFailedEmail(row.id).catch(() => null);
      if (!latest || latest.state === "sending") continue;
      patch(row.id, { ...latest, retryError: latest.state === "failed" ? "Retried just now. It failed again." : undefined });
      return;
    }
    patch(row.id, { slow: true });
  }

  const refresh = () => setReloadToken((token) => token + 1);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button variant="secondary" size="sm" onClick={refresh} disabled={loading}>
          Refresh
        </Button>
      </div>

      <section className={LIST_TABLE_STATIC_CLASS}>
        {loading ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">Loading failed emails…</p>
        ) : error ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 px-4 py-6 text-sm">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={refresh}>Try again</Button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon="MailCheck" title="No failed emails" description="Every LPO that arrived was read and sent." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Received</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>LPO no.</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>What went wrong</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDocumentCreatedLabel(row.receivedAt) || "—"}
                  </TableCell>
                  <TableCell className="max-w-[18rem]">
                    <div className="line-clamp-2 font-medium">{row.subject || row.fileName}</div>
                    <div className="break-all text-xs text-muted-foreground">
                      {[row.source === "whatsapp" ? "WhatsApp" : null, row.subject ? row.fileName : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{row.poNumber || "—"}</TableCell>
                  <TableCell>
                    <div>{row.customerName || "—"}</div>
                    {row.branchName ? <div className="text-xs text-muted-foreground">{row.branchName}</div> : null}
                  </TableCell>
                  <TableCell className="max-w-[20rem]" aria-live="polite">
                    <Result row={row} />
                  </TableCell>
                  <TableCell className="text-right">
                    {row.state === "failed" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Retry ${row.poNumber || row.subject || row.fileName}`}
                        onClick={() => void retry(row)}
                      >
                        Retry
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <TablePagination
        pageOffset={pageOffset}
        pageSize={pageSize}
        itemCount={loading || error ? 0 : rows.length}
        hasMore={pageOffset + pageSize < total}
        loading={loading}
        totalCount={total}
        onPrevious={() => setPageOffset((offset) => Math.max(0, offset - pageSize))}
        onNext={() => setPageOffset((offset) => offset + pageSize)}
        entityLabel="failed emails"
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPageOffset(0);
        }}
      />
    </div>
  );
}
