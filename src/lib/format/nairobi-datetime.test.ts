import { describe, expect, it, vi, afterEach } from "vitest";
import {
  currentMonthExportRangeYmd,
  formatActivityStamp,
  formatActivityWhenEat,
  formatDocumentCreatedLabel,
  formatNairobiRelativeTime,
} from "./nairobi-datetime";

describe("formatNairobiRelativeTime", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns relative minutes for recent times", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-23T09:05:00.000Z"));
    expect(formatNairobiRelativeTime("2026-04-23T09:03:00.000Z")).toBe("2 minutes ago");
  });

  it("returns Yesterday with clock for previous calendar day in Nairobi", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-23T05:00:00.000Z"));
    const result = formatNairobiRelativeTime("2026-04-22T05:00:00.000Z");
    expect(result.startsWith("Yesterday,")).toBe(true);
  });

  it("returns ordinal date for older times", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-25T10:00:00.000Z"));
    const result = formatNairobiRelativeTime("2026-04-23T05:00:00.000Z");
    expect(result).toMatch(/23rd April/);
  });

  it("prefers createdAt over date-only fallback", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-23T09:05:00.000Z"));
    expect(formatDocumentCreatedLabel("2026-04-23T09:03:00.000Z", "2026-04-23")).toBe(
      "2 minutes ago, 12:03 pm",
    );
  });

  it("formats date-only fallback without time", () => {
    expect(formatDocumentCreatedLabel(undefined, "2026-07-30")).toBe("30th July");
  });
});

describe("currentMonthExportRangeYmd", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the Nairobi month start through today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T09:00:00.000Z")); // noon EAT
    expect(currentMonthExportRangeYmd()).toEqual({ from: "2026-12-01", to: "2026-12-11" });
  });
});

describe("formatActivityStamp", () => {
  it("writes an ordinal date and a Nairobi clock", () => {
    expect(formatActivityStamp("2026-11-27T17:30:00.000Z")).toBe("27th Nov 2026, 8:30 pm");
  });

  it("omits the clock when only a date was stored", () => {
    expect(formatActivityStamp("2026-11-04")).toBe("4th Nov 2026");
  });
});

describe("formatActivityWhenEat", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("converts a UTC timestamp to East African time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-15T08:00:00.000Z"));
    expect(formatActivityWhenEat("2026-10-07T20:00:00.000Z")).toBe("7 October, 11:00 pm");
  });

  it("counts hours today, says Yesterday for one day back, and gives the date after that", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T09:00:00.000Z"));
    expect(formatActivityWhenEat("2026-11-30T06:00:00.000Z")).toBe("3 hours ago, 9:00 am");
    expect(formatActivityWhenEat("2026-11-29T15:00:00.000Z")).toBe("Yesterday, 6:00 pm");
    expect(formatActivityWhenEat("2026-11-28T15:00:00.000Z")).toBe("28 November, 6:00 pm");
  });

  it("never says N days ago, even weeks back or across years", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T09:00:00.000Z"));
    expect(formatActivityWhenEat("2026-11-04T09:00:00.000Z")).toBe("4 November, 12:00 pm");
    expect(formatActivityWhenEat("2025-11-04T09:00:00.000Z")).toBe("4 November 2025, 12:00 pm");
  });

  it("shows 12 on the clock at noon and midnight in Nairobi", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-25T10:00:00.000Z"));
    expect(formatActivityWhenEat("2026-04-23T09:03:00.000Z")).toBe("23 April, 12:03 pm");
    expect(formatActivityWhenEat("2026-04-22T21:00:00.000Z")).toBe("23 April, 12:00 am");
  });

  it("leaves a date-only value without a clock", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-15T08:00:00.000Z"));
    expect(formatActivityWhenEat("2026-10-07")).toBe("7 October");
  });

  it("does not call a future clock time Just now", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T09:00:00.000Z")); // noon EAT
    expect(formatActivityWhenEat("2026-12-11T16:26:00.000Z")).toBe("Today, 7:26 pm");
  });
});
