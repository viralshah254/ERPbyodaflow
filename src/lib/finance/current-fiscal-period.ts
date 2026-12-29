import type { FinancePeriod } from "@/lib/api/finance";
import { todayNairobiYmd } from "@/lib/format/nairobi-datetime";

type PeriodDates = Pick<FinancePeriod, "id" | "startDate" | "endDate" | "status">;

/** Calendar day of a period boundary: plain dates and UTC midnights keep their day, other times are read in Nairobi. */
function boundaryDay(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?Z)?$/.test(value)) return value.slice(0, 10);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value.slice(0, 10) : todayNairobiYmd(date);
}

export function currentFiscalPeriodId(periods: readonly PeriodDates[], now = new Date()): string {
  const today = todayNairobiYmd(now);
  return periods.find(({ startDate, endDate }) => (
    boundaryDay(startDate) <= today && today <= boundaryDay(endDate)
  ))?.id ?? "";
}

/** The period a statement opens on: today's, else the latest one already started, else the earliest. */
export function defaultStatementPeriodId(periods: readonly PeriodDates[], now = new Date()): string {
  const current = currentFiscalPeriodId(periods, now);
  if (current) return current;
  const today = todayNairobiYmd(now);
  const oldestFirst = sortOldestFirst(periods);
  return (oldestFirst.filter((period) => boundaryDay(period.startDate) <= today).at(-1) ?? oldestFirst[0])?.id ?? "";
}

/** Open periods in the order they should be closed. */
export function openPeriodsOldestFirst<T extends PeriodDates>(periods: readonly T[]): T[] {
  return sortOldestFirst(periods.filter((period) => period.status === "OPEN"));
}

/** True once the period's last day has passed in Nairobi. */
export function fiscalPeriodHasEnded(period: Pick<PeriodDates, "endDate">, now = new Date()): boolean {
  return boundaryDay(period.endDate) < todayNairobiYmd(now);
}

function sortOldestFirst<T extends Pick<PeriodDates, "startDate">>(periods: readonly T[]): T[] {
  return [...periods].sort((a, b) => boundaryDay(a.startDate).localeCompare(boundaryDay(b.startDate)));
}
