import { describe, expect, it } from "vitest";
import { linesFromSheet, linesOn, mainSheet, readExpenseSheet, suggestAccount, suggestRoute } from "./general-payment-excel";

const HEAD = ["Day", "Route", "Salesman", "Description", " Credit ", ""];
const none = { accounts: {}, routes: {} };

describe("reading the expense list", () => {
  it("carries day, route and salesman down and skips subtotals", () => {
    const lines = readExpenseSheet([
      HEAD,
      ["MONDAY", "TOWN", "KIBET", "BREAKFAST", 300, ""],
      ["", "", "", "PARKING", "1,000", 1300],
      ["", "LIMURU", "", "FUEL", "", ""],
      ["", "", "", "", 75900, ""],
      ["TUESDAY", "", "", "", "", ""],
      ["", "NGONG", "SAM", "BREAKFAST", 300, 300],
      [76200, "", "", "TRANSPORT TO  MTITU", 50, ""],
      ["TOTAL SALES EXPENSES", "", "", 414454, "", ""],
    ])!;
    expect(lines).toEqual([
      { day: 1, route: "TOWN", payee: "KIBET", description: "BREAKFAST", amount: "300" },
      { day: 1, route: "TOWN", payee: "KIBET", description: "PARKING", amount: "1000" },
      { day: 1, route: "LIMURU", payee: "", description: "FUEL", amount: "" },
      { day: 2, route: "NGONG", payee: "SAM", description: "BREAKFAST", amount: "300" },
      { day: 2, route: "NGONG", payee: "SAM", description: "TRANSPORT TO MTITU", amount: "50" },
    ]);
    expect([linesOn({ lines }, 2).length, linesOn({ lines }, "all").length]).toEqual([2, 5]);
    const sheets = [{ name: "inv", lines }, { name: "Sheet1", lines }, { name: "Sheet2", lines }];
    expect(mainSheet({ fileName: "f", sheets })!.name).toBe("Sheet1");
    expect(mainSheet({ fileName: "f", sheets: [{ name: "Expenses", lines }, { name: "Old", lines }] })!.name).toBe("Expenses");
    expect(readExpenseSheet([["Product", "Qty"], ["Bread", 1]])).toBeNull();
  });
});

it("suggests an account from past choices, then clear wording, then leaves it to the user", () => {
  const account = (id: string, label: string) => ({ id, label, suggest: true });
  const accounts = [account("park", "4650 MV Parking"), account("kds", "4650>025 PARKING KDS 368F"), account("t1", "4650>029 PARKING KDT 431F"), account("t2", "4650>030 PARKING KDT 265X"), account("meals", "4810 Accomodation & meals"), account("fuel", "4600 Motor Fuel Expenses")];
  const pick = (text: string, choices: Parameters<typeof suggestAccount>[3] = none) => suggestAccount(text, accounts, [{ memo: "Labour", ledgerAccountId: "meals", status: "POSTED" }], choices);
  expect(["PARKING", "PARKING KDS", "PARKING KDT", "PARKING KDT 431F", "BREKAFAST", "ACCOMODATION", "FUEL"].map((text) => pick(text))).toEqual(["park", "kds", "park", "t1", "meals", "meals", "fuel"]);
  expect(pick("LABOUR")).toBe("meals");
  expect(pick("CESS")).toBe("");
  expect(suggestAccount("CESS", accounts, [], none, { cess: "fuel" })).toBe("fuel");
  expect(pick("parking", { accounts: { parking: "fuel" }, routes: {} })).toBe("fuel");
});

it("finds the weekday route by name or code and carries a choice to other weekdays", () => {
  const routes = [
    { id: "town", label: "TOWN", code: "TOWN" }, { id: "tm", label: "TOWN MONDAY", code: "TOWN MONDAY" }, { id: "trt", label: "TR TUESDAY", code: "THIKA RD TUE" },
    { id: "mth", label: "MSA ROAD THURSDAY", code: "MSA RD THUR" }, { id: "c1", label: "C4 MONDAY", code: "C4 MONDAY" }, { id: "c2", label: "C4 TUESDAY", code: "C4 TUESDAY" },
    { id: "ew", label: "ELDORET WEDNESDAY", code: "ELDORET WEDNESDAY" },
  ];
  const find = (name: string, day: number, choices: Parameters<typeof suggestRoute>[3] = none) => suggestRoute(name, day, routes, choices).id;
  expect([find("TOWN", 1), find("TOWN", 3), find("THIKA RD", 2), find("MSA RD", 4), find("CARREFOUR", 1), find("ELDORET 1", 3), find("NAKURU", 1)]).toEqual(["tm", "town", "trt", "mth", "c1", "ew", ""]);
  const chosen = { accounts: {}, routes: { carrefour: { id: "c1", name: "C4 MONDAY" }, town: { id: "", name: "" } } };
  expect([find("CARREFOUR", 2, chosen), find("CARREFOUR", 5, chosen), find("TOWN", 1, chosen)]).toEqual(["c2", "", ""]);
});

it("brings in every line, dates each to its own day and marks what is missing", () => {
  const line = { day: 1, route: "TOWN", payee: "KIBET", description: "PARKING", amount: "1000" };
  const base = { date: "2026-12-30", method: "CASH" as const, accountFor: (text: string) => (text === "PARKING" ? "park" : ""), routeFor: () => ({ id: "tm", name: "TOWN MONDAY" }) };
  const rows = linesFromSheet({ ...base, day: "all", lines: [line, line, { ...line, day: 3, description: "NEW THING" }, { ...line, day: 0, amount: "" }] });
  expect(rows.map((row) => row.date)).toEqual(["2026-12-28", "2026-12-28", "2026-12-30", "2027-01-03"]);
  expect(rows[0]).toMatchObject({ payeeName: "KIBET", ledgerAccountId: "park", routeId: "tm", amount: "1000", method: "CASH", fromExcel: true });
  expect(rows.map((row) => row.error)).toEqual([undefined, undefined, "Choose what the payment is for.", "Enter the amount."]);
  expect(linesFromSheet({ ...base, day: 1, lines: [line] })[0]!.date).toBe("2026-12-30");
});
