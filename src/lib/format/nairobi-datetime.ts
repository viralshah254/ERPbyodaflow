const NAIROBI = "Africa/Nairobi";

function nairobiParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: NAIROBI,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    hourCycle: "h12",
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: get("hour"),
    minute: get("minute"),
    dayPeriod: get("dayPeriod").toLowerCase(),
  };
}

function dayKey(parts: ReturnType<typeof nairobiParts>) {
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatClock(parts: ReturnType<typeof nairobiParts>): string {
  const hourNum = Number(parts.hour);
  const hour = Number.isFinite(hourNum) && hourNum % 12 === 0 ? "12" : parts.hour;
  const minute = parts.minute.padStart(2, "0");
  return `${hour}:${minute} ${parts.dayPeriod}`;
}

/**
 * Human-readable time in East Africa (Nairobi):
 * "2 minutes ago", "Yesterday, 8:00 am", "23rd April, 8:00 am"
 */
export function formatNairobiRelativeTime(iso: string | Date | undefined | null): string {
  if (!iso) return "";
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);

  if (diffMin >= 0 && diffMin < 1) return "Just now";
  if (diffMin >= 1 && diffMin < 60) return `${diffMin} minute${diffMin === 1 ? "" : "s"} ago`;

  if (diffMin >= 60) {
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24 && dayKey(nairobiParts(date)) === dayKey(nairobiParts(now))) {
      return `${diffHours} hour${diffHours === 1 ? "" : "s"} ago`;
    }
  }

  const dateParts = nairobiParts(date);
  const nowParts = nairobiParts(now);
  const clock = formatClock(dateParts);

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (dayKey(dateParts) === dayKey(nairobiParts(yesterday))) {
    return `Yesterday, ${clock}`;
  }

  const monthLabel = MONTH_NAMES[dateParts.month - 1] ?? "";
  const dayLabel = `${ordinal(dateParts.day)} ${monthLabel}`;

  if (dateParts.year === nowParts.year) {
    return `${dayLabel}, ${clock}`;
  }

  return `${dayLabel} ${dateParts.year}, ${clock}`;
}

/** Prefer createdAt timestamp; fall back to document date (date-only). */
export function formatDocumentCreatedLabel(
  createdAt?: string | null,
  dateFallback?: string | null
): string {
  if (createdAt?.trim()) {
    const parsed = parseActivityInstant(createdAt);
    if (parsed?.hasTime) {
      const withClock = formatActivityWhenEat(createdAt);
      if (withClock !== "—") return withClock;
    }
    const label = formatNairobiRelativeTime(createdAt);
    if (label) return label;
  }
  const dateOnly = dateFallback?.trim().slice(0, 10);
  if (!dateOnly || !/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return dateOnly ?? "—";
  const [, y, m, d] = dateOnly.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];
  const monthLabel = MONTH_NAMES[Number(m) - 1] ?? "";
  const nowYear = nairobiParts(new Date()).year;
  const dayLabel = `${ordinal(Number(d))} ${monthLabel}`;
  return Number(y) === nowYear ? dayLabel : `${dayLabel} ${y}`;
}

function calendarDayUtc(date: Date): number {
  const parts = nairobiParts(date);
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

function parseActivityInstant(value: string): { date: Date; hasTime: boolean } | null {
  const raw = value.trim();
  if (!raw) return null;
  const hasTime = /T\d|\d:\d{2}/.test(raw);
  const date = hasTime ? new Date(raw) : new Date(`${raw.slice(0, 10)}T12:00:00+03:00`);
  if (Number.isNaN(date.getTime())) return null;
  return { date, hasTime };
}

/**
 * Chat-style recency: "Just now", "5 minutes ago", "3 hours ago", "Yesterday".
 * Anything older is the calendar date ("12 November", "27 November 2025"), never "N days ago",
 * so nobody has to count days to find the real date.
 */
export function formatActivityWhen(value?: string | null): string {
  if (!value?.trim()) return "—";
  const parsed = parseActivityInstant(value);
  if (!parsed) return value.trim();

  const now = new Date();
  const dayDelta = Math.round((calendarDayUtc(now) - calendarDayUtc(parsed.date)) / 86_400_000);

  if (parsed.hasTime && dayDelta <= 0) {
    const diffMin = Math.floor((now.getTime() - parsed.date.getTime()) / 60_000);
    // Future stamps (clock skew) used to match `diffMin < 1` and show "Just now".
    if (diffMin >= 0 && diffMin < 1) return "Just now";
    if (diffMin >= 1 && diffMin < 60) return diffMin === 1 ? "a minute ago" : `${diffMin} minutes ago`;
    if (diffMin >= 60) {
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) return diffHours === 1 ? "an hour ago" : `${diffHours} hours ago`;
    }
  }

  if (dayDelta <= 0) return "Today";
  if (dayDelta === 1) return "Yesterday";

  const parts = nairobiParts(parsed.date);
  const month = MONTH_NAMES[parts.month - 1] ?? "";
  return parts.year === nairobiParts(now).year
    ? `${parts.day} ${month}`
    : `${parts.day} ${month} ${parts.year}`;
}

/** Relative phrase plus the clock in East Africa time. Date-only values stay without a clock. */
export function formatActivityWhenEat(value?: string | null): string {
  const relative = formatActivityWhen(value);
  if (!value?.trim() || relative === "—") return relative;
  const parsed = parseActivityInstant(value);
  if (!parsed?.hasTime) return relative;
  const clock = formatClock(nairobiParts(parsed.date));
  return `${relative}, ${clock}`;
}

/** Same as formatActivityWhenEat, lowercased for the middle of a sentence: "Changed yesterday, 8:30 pm". */
export function formatActivityWhenInline(value?: string | Date | null): string {
  const text = formatActivityWhenEat(value instanceof Date ? value.toISOString() : value);
  return text.replace(/^(Yesterday|Today|Just now)/, (word) => word.toLowerCase());
}

/** "27th Nov 2026, 8:30 pm". Date-only values omit the clock. */
export function formatActivityStamp(value?: string | null): string {
  if (!value?.trim()) return "";
  const parsed = parseActivityInstant(value);
  if (!parsed) return value.trim();
  const parts = nairobiParts(parsed.date);
  const month = MONTH_SHORT[parts.month - 1] ?? "";
  const day = `${ordinal(parts.day)} ${month} ${parts.year}`;
  if (!parsed.hasTime) return day;
  return `${day}, ${formatClock(parts)}`;
}

/** Full date for tooltips and printed statements. */
export function formatActivityExact(value?: string | null): string {
  if (!value?.trim()) return "";
  const parsed = parseActivityInstant(value);
  if (!parsed) return value.trim();
  const parts = nairobiParts(parsed.date);
  const month = MONTH_NAMES[parts.month - 1] ?? "";
  const day = `${parts.day} ${month} ${parts.year}`;
  if (!parsed.hasTime) return day;
  return `${day}, ${formatClock(parts)}`;
}

/** Due date as "Due today", "Due in 3 days", or "5 days overdue". */
export function formatDueWhen(value?: string | null): string {
  if (!value?.trim()) return "—";
  const parsed = parseActivityInstant(value.slice(0, 10));
  if (!parsed) return value.trim();
  const dayDelta = Math.round((calendarDayUtc(new Date()) - calendarDayUtc(parsed.date)) / 86_400_000);
  if (dayDelta === 0) return "Due today";
  if (dayDelta < 0) {
    const ahead = -dayDelta;
    return ahead === 1 ? "Due tomorrow" : `Due in ${ahead} days`;
  }
  return dayDelta === 1 ? "1 day overdue" : `${dayDelta} days overdue`;
}

/** Today's calendar date in the company timezone as YYYY-MM-DD (never the UTC date). */
export function todayNairobiYmd(now: Date = new Date()): string {
  const p = nairobiParts(now);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** First day of the current calendar month in Nairobi as YYYY-MM-DD. */
export function monthStartNairobiYmd(now: Date = new Date()): string {
  const p = nairobiParts(now);
  return `${p.year}-${String(p.month).padStart(2, "0")}-01`;
}

/** Closed Created-from/to range for list CSV export when the user left dates empty. */
export function currentMonthExportRangeYmd(now: Date = new Date()): { from: string; to: string } {
  return { from: monthStartNairobiYmd(now), to: todayNairobiYmd(now) };
}

/** "14 Nov 2026" for a timestamp, read in the company timezone. */
export function formatNairobiDate(value?: string | Date | null): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const p = nairobiParts(date);
  return `${p.day} ${MONTH_NAMES[p.month - 1] ?? ""} ${p.year}`;
}
