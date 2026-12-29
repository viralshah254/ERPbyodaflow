import { describe, expect, it } from "vitest";
import { applyMatch, groupsToPost, lineNote, lineState, readWithholdingSheet, type WithholdingLine } from "./withholding-sheet";

const HEAD = ["Withholder PIN", "Withholder Name", "Invoice No", "Certificate Date", "VAT Withholding Amount", "WHT Certificate No"];

describe("reading the withholding sheet", () => {
  it("reads Joy's Sheet1, keeps leading zeros and skips the total", () => {
    const sheet = readWithholdingSheet([
      HEAD,
      ["\u00a0P050000001A", "\u00a0SAMPLE SHOP", "\u00a0INV100001", "\u00a024/10/2026", 238, "KRAVWMTO00000000001"],
      ["P050000002B", "EXAMPLE STORES", "0040000000000000001", 46310, "1,353", "KRAVWMTO1"],
      ["", "", "", "", 1591, ""],
    ])!;
    expect(sheet.skipped).toEqual([]);
    expect(sheet.rows).toEqual([
      { withholderPin: "P050000001A", withholderName: "SAMPLE SHOP", invoiceNo: "INV100001", certificateDate: "2026-10-24", amount: 238, certificateNo: "KRAVWMTO00000000001" },
      { withholderPin: "P050000002B", withholderName: "EXAMPLE STORES", invoiceNo: "0040000000000000001", certificateDate: "2026-10-15", amount: 1353, certificateNo: "KRAVWMTO1" },
    ]);
  });

  it("reads the full iTax report and leaves out cancelled and repeated certificates", () => {
    const row = (no: string, status: string) => [1, "P050000001A", "P050000003C", "SHOP", "SHOP", status, "INV1", "24/10/2026", "10", no];
    const sheet = readWithholdingSheet([
      ["Total VAT Withholding Amount", "30"],
      ["Sr", "Withholder PIN", "Withholdee PIN", "Withholder Name", "Pay Point Name", "Status", "Invoice No", "Certificate Date", "VAT Withholding Amount", "WHT Certificate No"],
      row("A", "Active"),
      row("B", "Cancelled"),
      row("A", "Active"),
    ])!;
    expect(sheet.rows.map((item) => item.certificateNo)).toEqual(["A"]);
    expect(sheet.skipped).toEqual([{ line: 4, reason: "certificate is cancelled" }, { line: 5, reason: "certificate A is repeated" }]);
  });

  it("is not fooled by the summary sheet, and reports bad rows", () => {
    expect(readWithholdingSheet([["PIN", "Name", "Count", "Amount"], ["P050000001A", "SHOP", 7, 725]])).toBeNull();
    expect(readWithholdingSheet([HEAD, ["P050000001A", "S", "1", "31/02/2026", 5, "A"], ["P05", "S", "1", "01/02/2026", 5, "B"]])!.skipped.map((s) => s.line)).toEqual([2, 3]);
  });
});

describe("what a line needs", () => {
  const row = { certificateNo: "A", withholderPin: "P050000001A", withholderName: "S", invoiceNo: "1", certificateDate: "2026-10-01", amount: 100 };
  const invoice = { id: "i", number: "INV1", date: "2026-09-01", total: 5800, open: 100, expected: 100 };
  const line = (patch: Partial<WithholdingLine>): WithholdingLine => ({ ...applyMatch(row, { certificateNo: "A", partyId: "p", invoice, matchedBy: "NUMBER", posted: false }, () => "Shop"), ...patch });
  it("says so in the status", () => {
    expect(lineNote(line({}))).toBe("Ready");
    expect(lineNote(line({ partyId: "" }))).toBe("Choose customer");
    expect(lineNote(line({ invoice: null }))).toBe("On account");
    expect(lineNote(line({ matchedBy: "AMOUNT" }))).toBe("Same amount, check");
    expect(lineNote(line({ matchedBy: "CU_ORDER" }))).toBe("Ready");
    expect(lineNote(line({ matchedBy: "CU_ORDER", otherPin: true }))).toBe("Other PIN, check");
    expect(lineState(line({ matchedBy: "NUMBER", otherPin: true }))).toBe("amount");
    expect(lineNote(line({ invoice: { ...invoice, open: 0 } }))).toBe("Paid, on account");
    expect(lineNote(line({ invoice: { ...invoice, open: 40 } }))).toBe("Part on account");
    expect(lineState(line({ posted: true }))).toBe("posted");
  });
  it("groups by customer and leaves out posted lines and those without one", () => {
    expect(groupsToPost([line({}), line({ certificateNo: "B", amount: 0.1 }), line({ partyId: "" }), line({ posted: true })])).toMatchObject([{ partyId: "p", amount: 100.1 }]);
  });
});
