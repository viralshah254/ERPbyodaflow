import { describe, expect, it } from "vitest";
import { blankLine, draftFromOldBatch, lineProblem, linesTotal, methodForAccount, parseDraft, rememberedLedgerAccount, repeatedLines, type GeneralPaymentLine } from "./general-payment-batch";

const line = (patch: Partial<GeneralPaymentLine> = {}) =>
  blankLine({ date: "2026-12-28", payeeName: "Shell Westlands", ledgerAccountId: "fuel", amount: "1000", ...patch });

describe("lineProblem", () => {
  it("asks for a cheque number but never for an M-Pesa code", () => {
    expect(lineProblem(line({ method: "MPESA" }))).toBeNull();
    expect(lineProblem(line({ method: "CHEQUE" }))).toBe("Enter the cheque number.");
    expect(lineProblem(line({ method: "CHEQUE", reference: "000123" }))).toBeNull();
  });
  it("needs a payee, an account and an amount", () => {
    expect(lineProblem(line({ payeeName: " " }))).toMatch(/who was paid/);
    expect(lineProblem(line({ ledgerAccountId: "" }))).toMatch(/what the payment is for/);
    expect(lineProblem(line({ amount: "0" }))).toMatch(/amount/);
  });
});

describe("repeatedLines", () => {
  it("flags the same payment twice and a repeated cheque or M-Pesa code", () => {
    expect(repeatedLines([line(), blankLine(), line()])).toEqual([{ line: 3, sameAs: 1 }]);
    expect(repeatedLines([line({ method: "MPESA", reference: "ab1" }), line({ method: "MPESA", reference: "AB1", payeeName: "B", amount: "2" })])).toHaveLength(1);
  });
  it("does not flag different amounts or different voucher numbers", () => {
    expect(repeatedLines([line(), line({ amount: "500" })])).toEqual([]);
    expect(repeatedLines([line({ reference: "V1" }), line({ reference: "V2" })])).toEqual([]);
  });
});

it("remembers a payee's account from this grid first, then past payments", () => {
  expect(rememberedLedgerAccount("shell westlands", [line()], [])).toBe("fuel");
  expect(rememberedLedgerAccount(" KPLC ", [], [{ payeeName: "kplc", ledgerAccountId: "power" }])).toBe("power");
  expect(rememberedLedgerAccount("Unknown", [], [])).toBe("");
});

it("adds in cents and picks the usual method for an account", () => {
  expect(linesTotal([line({ amount: "0.1" }), line({ amount: "0.2" })])).toBe(0.3);
  expect(["Petty Cash", "M-Pesa Till", "EQUITY BANK"].map(methodForAccount)).toEqual(["CASH", "MPESA", "BANK_TRANSFER"]);
});

it("brings back unposted lines from the earlier screen without changing their paid-from account", () => {
  const old = (patch: object) => ({ clientRequestId: "r1", status: "ready", date: "2026-12-27", payeeName: "A", ledgerAccountId: "fuel", memo: "van", amount: 50, bankAccountId: "petty", method: "MPESA", mpesaTransactionNo: "TX1", ...patch });
  const result = draftFromOldBatch([old({ status: "posted" }), old({}), old({ clientRequestId: "r2", bankAccountId: "equity" })])!;
  expect(result.draft).toMatchObject({ bankAccountId: "petty", rows: [{ id: "r1", reference: "TX1", description: "van", amount: "50" }] });
  expect(result.left).toHaveLength(1);
  expect(draftFromOldBatch([old({ status: "posted" })])).toBeNull();
  expect(parseDraft({ rows: [] })).toBeNull();
});
