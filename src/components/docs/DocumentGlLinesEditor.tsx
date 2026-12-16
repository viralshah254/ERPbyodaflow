"use client";

import * as React from "react";
import * as Icons from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AsyncSearchableSelect, type AsyncSearchableSelectOption } from "@/components/ui/async-searchable-select";
import { fetchFinanceAccountsApi, type FinanceAccount } from "@/lib/api/finance";
import { fetchLastPurchasePricesApi, fetchPurchaseDefaultExpenseAccountApi, lastPurchasePriceReason, pickLastPurchasePrice } from "@/lib/api/documents";
import { formatMoney } from "@/lib/money";
import { applyLineTax, type DocumentLine } from "./DocumentLineEditor";

/**
 * Expense / GL lines on a purchase order or supplier bill (Sage's "GL" module line): the cost goes
 * straight to a ledger account such as rent, vehicle repairs or security. No stock item, no stock
 * movement. A new line starts on the purchase expense account, so description + amount is enough.
 * The supplier balance and input VAT work as for stock lines.
 */
export function DocumentGlLinesEditor({
  lines,
  onLinesChange,
  currency,
  supplierId,
  excludeDocumentId,
  taxCodes,
  lineTaxOptions,
  defaultLineTaxCodeId,
  linesAreTaxInclusive,
  disabled = false,
}: {
  /** Only the GL lines of the document. */
  lines: DocumentLine[];
  onLinesChange: (next: DocumentLine[] | ((prev: DocumentLine[]) => DocumentLine[])) => void;
  currency: string;
  supplierId?: string;
  excludeDocumentId?: string;
  taxCodes: Array<{ id: string; code: string; name: string; rate: number }>;
  lineTaxOptions: Array<{ taxCodeId: string; label: string }>;
  defaultLineTaxCodeId?: string;
  linesAreTaxInclusive: boolean;
  disabled?: boolean;
}) {
  const [accounts, setAccounts] = React.useState<FinanceAccount[]>([]);
  const [accountsError, setAccountsError] = React.useState("");
  const [defaultAccount, setDefaultAccount] = React.useState<{ id: string; code: string; name: string } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchFinanceAccountsApi()
      .then((rows) => { if (!cancelled) setAccounts(rows); })
      .catch(() => { if (!cancelled) setAccountsError("Could not load the chart of accounts."); });
    fetchPurchaseDefaultExpenseAccountApi()
      .then((account) => { if (!cancelled) setDefaultAccount(account); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const accountOptions = React.useMemo(
    () =>
      accounts
        .filter((account) => account.posts !== false && (account.type === "EXPENSE" || account.type === "ASSET"))
        .sort((a, b) => (a.type === b.type ? 0 : a.type === "EXPENSE" ? -1 : 1) || a.code.localeCompare(b.code, undefined, { numeric: true }))
        .map((account) => ({
          id: account.id,
          label: `${account.code} ${account.name}`,
          code: account.code,
          keywords: `${account.type} ${account.description ?? ""}`.toLowerCase(),
        })),
    [accounts]
  );

  const searchAccounts = React.useCallback(
    async (query: string) => {
      const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const options: AsyncSearchableSelectOption[] = accountOptions
        .filter((option) => tokens.every((token) => `${option.label} ${option.keywords}`.toLowerCase().includes(token)))
        .slice(0, 200)
        .map(({ id, label }) => ({ id, label }));
      return { options, nextCursor: null };
    },
    [accountOptions]
  );

  const taxChoices = React.useMemo(
    () =>
      lineTaxOptions.length
        ? lineTaxOptions
        : taxCodes.map((code) => ({ taxCodeId: code.id, label: `${code.code} · ${code.name}` })),
    [lineTaxOptions, taxCodes]
  );

  const recalc = React.useCallback(
    (line: DocumentLine): DocumentLine => {
      const amount = line.qty * line.price;
      const taxed = applyLineTax({ ...line, amount }, taxCodes, linesAreTaxInclusive);
      return { ...line, baseQty: line.qty, tax: taxed.tax, amount: taxed.amount };
    },
    [taxCodes, linesAreTaxInclusive]
  );

  // Tax mode or rates changed: keep amounts in step.
  React.useEffect(() => {
    onLinesChange((prev) => {
      let changed = false;
      const next = prev.map((line) => {
        const updated = recalc(line);
        if (updated.amount === line.amount && updated.tax === line.tax) return line;
        changed = true;
        return updated;
      });
      return changed ? next : prev;
    });
  }, [recalc, onLinesChange]);

  const patchLine = (id: string, patch: Partial<DocumentLine>) =>
    onLinesChange((prev) => prev.map((line) => (line.id === id ? recalc({ ...line, ...patch }) : line)));

  const addLine = () =>
    onLinesChange((prev) => [
      ...prev,
      recalc({
        id: `gl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        isGl: true,
        accountId: defaultAccount?.id ?? "",
        productId: "",
        sku: defaultAccount?.code ?? "",
        name: "",
        uom: "",
        qty: 1,
        baseQty: 1,
        price: 0,
        priceReason: "Manual",
        amount: 0,
        tax: 0,
        ...(defaultLineTaxCodeId ? { taxCodeId: defaultLineTaxCodeId } : {}),
      }),
    ]);

  const chooseAccount = (line: DocumentLine, accountId: string) => {
    const option = accountOptions.find((row) => row.id === accountId);
    patchLine(line.id, { accountId, sku: option?.code ?? "", name: line.name || (option ? option.label.slice(option.code.length + 1) : "") });
    if (!accountId) return;
    // Remember last time: same supplier first, else the latest bill for this account.
    void fetchLastPurchasePricesApi({ accountIds: [accountId], supplierId, excludeDocumentId })
      .then((rows) => {
        const picked = pickLastPurchasePrice(rows, "", linesAreTaxInclusive);
        if (!picked) return;
        onLinesChange((prev) =>
          prev.map((row) => {
            if (row.id !== line.id || row.accountId !== accountId) return row;
            return recalc({
              ...row,
              ...(row.price > 0 ? {} : { price: picked.price, priceReason: lastPurchasePriceReason(picked.row) }),
              ...(picked.row.description && (!row.name || row.name === option?.label.slice(option.code.length + 1))
                ? { name: picked.row.description }
                : {}),
              ...(!row.taxCodeId && picked.row.taxCodeId ? { taxCodeId: picked.row.taxCodeId } : {}),
            });
          })
        );
      })
      .catch(() => {});
  };

  const total = lines.reduce((sum, line) => sum + line.amount, 0);

  return (
    <div className="mt-4 rounded-md border">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
        <div>
          <div className="text-sm font-medium">Expense lines (no item)</div>
          <div className="text-xs text-muted-foreground">
            Rent, services, repairs and other costs that are not stock: a description and an amount is enough.
            {defaultAccount
              ? ` They post to ${defaultAccount.code} ${defaultAccount.name} unless you choose another account.`
              : " They post straight to the ledger account you pick."}
          </div>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={addLine} disabled={disabled}>
          <Icons.Plus className="mr-1 h-3.5 w-3.5" /> Add expense line
        </Button>
      </div>
      {accountsError ? <div className="px-3 py-2 text-xs text-destructive">{accountsError}</div> : null}
      {lines.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="min-w-[16rem] px-2 py-2 font-medium">Ledger account</th>
                <th className="min-w-[12rem] px-2 py-2 font-medium">Description</th>
                <th className="w-[6rem] px-2 py-2 font-medium text-right">Qty</th>
                <th className="w-[8rem] px-2 py-2 font-medium text-right">{linesAreTaxInclusive ? "Price (incl)" : "Price (excl)"}</th>
                <th className="w-[10rem] px-2 py-2 font-medium">Tax</th>
                <th className="w-[8rem] px-2 py-2 font-medium text-right">Amount</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const selected = accountOptions.find((row) => row.id === line.accountId);
                return (
                  <tr key={line.id} className="border-b last:border-b-0 align-top">
                    <td className="px-2 py-1.5">
                      <AsyncSearchableSelect
                        value={line.accountId ?? ""}
                        onValueChange={(id) => chooseAccount(line, id)}
                        loadOptions={searchAccounts}
                        selectedOption={selected ? { id: selected.id, label: selected.label } : line.accountId ? { id: line.accountId, label: line.sku || line.accountId } : null}
                        placeholder="Type repairs, security…"
                        searchPlaceholder="Search accounts"
                        emptyMessage="No matching expense or asset account."
                        searchDebounceMs={0}
                        minDropdownWidth={380}
                        disabled={disabled}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <Input
                        value={line.name}
                        onChange={(event) => patchLine(line.id, { name: event.target.value })}
                        placeholder="e.g. Office rent December"
                        className="h-8"
                        disabled={disabled}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={Number.isFinite(line.qty) ? line.qty : ""}
                        onChange={(event) => patchLine(line.id, { qty: Number(event.target.value) || 0 })}
                        className="h-8 text-right tabular-nums"
                        disabled={disabled}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={Number.isFinite(line.price) ? line.price : ""}
                        onChange={(event) => patchLine(line.id, { price: Number(event.target.value) || 0, priceReason: "Manual" })}
                        className="h-8 text-right tabular-nums"
                        disabled={disabled}
                        title={line.priceReason && line.priceReason !== "Manual" ? line.priceReason : undefined}
                      />
                      {line.priceReason?.startsWith("Last cost") ? (
                        <div className="mt-0.5 text-right text-[11px] text-muted-foreground">{line.priceReason}</div>
                      ) : null}
                    </td>
                    <td className="px-2 py-1.5">
                      <select
                        value={line.taxCodeId ?? ""}
                        onChange={(event) => patchLine(line.id, { taxCodeId: event.target.value || undefined })}
                        className="h-8 w-full rounded-md border bg-background px-2 text-sm"
                        disabled={disabled}
                        aria-label="Tax"
                      >
                        <option value="">No VAT</option>
                        {taxChoices.map((choice) => (
                          <option key={choice.taxCodeId} value={choice.taxCodeId}>{choice.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      <div className="pt-1.5">{formatMoney(line.amount, currency)}</div>
                      {line.tax ? <div className="text-[11px] text-muted-foreground">VAT {formatMoney(line.tax, currency)}</div> : null}
                    </td>
                    <td className="px-1 py-1.5">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label="Remove expense line"
                        onClick={() => onLinesChange((prev) => prev.filter((row) => row.id !== line.id))}
                        disabled={disabled}
                      >
                        <Icons.Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} className="px-2 py-2 text-right text-xs text-muted-foreground">Expense lines total</td>
                <td className="px-2 py-2 text-right font-medium tabular-nums">{formatMoney(total, currency)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : null}
    </div>
  );
}
