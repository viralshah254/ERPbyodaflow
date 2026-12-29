/** How often statements go out. The server works out the real dates (auto-email-dates.ts); this shows them while editing. */
export type StatementCadence = { unit: "DAY" | "MONTH"; every: number; startDate: string; time: string };

export const CADENCE_PRESETS: Array<{ id: string; label: string; unit: StatementCadence["unit"]; every: number }> = [
  { id: "week", label: "Every week", unit: "DAY", every: 7 },
  { id: "2weeks", label: "Every 2 weeks", unit: "DAY", every: 14 },
  { id: "4weeks", label: "Every 4 weeks", unit: "DAY", every: 28 },
  { id: "month", label: "Every month", unit: "MONTH", every: 1 },
  { id: "3months", label: "Every 3 months", unit: "MONTH", every: 3 },
];

export function presetId(cadence: Pick<StatementCadence, "unit" | "every">): string {
  return CADENCE_PRESETS.find((preset) => preset.unit === cadence.unit && preset.every === cadence.every)?.id ?? "custom";
}

export function cadenceLabel(cadence: Pick<StatementCadence, "unit" | "every">): string {
  const preset = CADENCE_PRESETS.find((p) => p.unit === cadence.unit && p.every === cadence.every);
  if (preset) return preset.label;
  if (cadence.every === 1) return "Every day";
  return `Every ${cadence.every} ${cadence.unit === "DAY" ? "days" : "months"}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

function sendDate(cadence: StatementCadence, k: number): string {
  const [year, month, day] = cadence.startDate.split("-").map(Number);
  if (cadence.unit === "DAY") return new Date(Date.UTC(year!, month! - 1, day! + k * cadence.every)).toISOString().slice(0, 10);
  const months = year! * 12 + month! - 1 + k * cadence.every;
  const y = Math.floor(months / 12);
  const m = months % 12;
  return `${y}-${pad(m + 1)}-${pad(Math.min(day!, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()))}`;
}

/** The next sending times after `now`, or none while the form is incomplete. */
export function nextSendTimes(cadence: StatementCadence, count: number, now = new Date()): Date[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cadence.startDate) || !/^\d{2}:\d{2}$/.test(cadence.time) || !Number.isInteger(cadence.every) || cadence.every < 1) return [];
  const at = (k: number) => new Date(`${sendDate(cadence, k)}T${cadence.time}:00+03:00`);
  const days = (now.getTime() - at(0).getTime()) / 86_400_000;
  // Start a step early (a month has 28 to 31 days), then walk forward.
  let k = Math.max(0, Math.floor(days / (cadence.unit === "DAY" ? cadence.every : cadence.every * 31)) - 1);
  while (at(k) <= now) k += 1;
  return Array.from({ length: count }, (_, i) => at(k + i));
}

const part = (value: Date | string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", ...options }).format(new Date(value));

/** "Mon 4 Jan 2027" */
export const sendDay = (value: Date | string) => part(value, { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(",", "");
/** "8:00 am" */
export const sendClock = (value: Date | string) => part(value, { hour: "numeric", minute: "2-digit", hour12: true });
export const sendMoment = (value: Date | string) => `${sendDay(value)}, ${sendClock(value)}`;

/** The last day of the month, whichever it is. */
export const LAST_DAY = 31;
/** The monthly credit note email as a schedule. */
export const monthlyCadence = (day: number, time: string): StatementCadence => ({ unit: "MONTH", every: 1, startDate: `2026-01-${pad(day)}`, time });
export function dayOfMonthLabel(day: number): string {
  if (day === LAST_DAY) return "Last day of the month";
  const ending = day > 3 && day < 21 ? "th" : ["th", "st", "nd", "rd"][day % 10] ?? "th";
  return `${day}${ending} of the month`;
}
