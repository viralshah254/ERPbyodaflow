import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";

/** Whole days as YYYY-MM-DD, both ends included. Empty means no limit. */
export type YmdRange = { from: string; to: string };
export type QuickRangeId = "this-month" | "last-month" | "90-days";
export type QuickRange = YmdRange & { id: QuickRangeId; label: string };

const ymd = (date: Date) => date.toISOString().slice(0, 10);

/** First and last day of a month given as "2026-12". */
export function monthRange(month: string): YmdRange {
  const [year, number] = month.split("-").map(Number);
  return { from: `${month}-01`, to: ymd(new Date(Date.UTC(year!, number!, 0))) };
}

/** This month, last month and the last 90 days, by the calendar in Nairobi. */
export function quickRanges(now: Date = new Date()): QuickRange[] {
  const today = todayNairobiYmd(now);
  const [year, month, day] = today.split("-").map(Number) as [number, number, number];
  const lastMonth = ymd(new Date(Date.UTC(year, month - 2, 1))).slice(0, 7);
  return [
    { id: "this-month", label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
    { id: "last-month", label: "Last month", ...monthRange(lastMonth) },
    { id: "90-days", label: "90 days", from: ymd(new Date(Date.UTC(year, month - 1, day - 89))), to: today },
  ];
}

export function quickRange(id: QuickRangeId, now: Date = new Date()): YmdRange {
  const { from, to } = quickRanges(now).find((range) => range.id === id)!;
  return { from, to };
}

/** "December 2026" from "2026-12". */
export function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
