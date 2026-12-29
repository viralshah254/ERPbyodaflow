import { describe, expect, it } from "vitest";
import { cadenceLabel, nextSendTimes, presetId, sendMoment } from "./statement-cadence";

const at = (eat: string) => new Date(`${eat}:00+03:00`);

describe("statement cadence", () => {
  it("shows the same dates the server sends on", () => {
    const fourWeeks = { unit: "DAY" as const, every: 28, startDate: "2027-01-04", time: "08:00" };
    expect(nextSendTimes(fourWeeks, 2, at("2026-12-29T10:00"))).toEqual([at("2027-01-04T08:00"), at("2027-02-01T08:00")]);
    expect(nextSendTimes(fourWeeks, 1, at("2027-01-04T08:00"))).toEqual([at("2027-02-01T08:00")]);
    const monthEnd = { unit: "MONTH" as const, every: 1, startDate: "2027-01-31", time: "08:00" };
    expect(nextSendTimes(monthEnd, 3, at("2027-02-01T00:00"))).toEqual([at("2027-02-28T08:00"), at("2027-03-31T08:00"), at("2027-04-30T08:00")]);
    expect(nextSendTimes(monthEnd, 1, at("2029-05-31T09:00"))).toEqual([at("2029-06-30T08:00")]);
  });
  it("shows nothing for a half-filled form", () => {
    expect(nextSendTimes({ unit: "DAY", every: 7, startDate: "", time: "08:00" }, 2)).toEqual([]);
    expect(nextSendTimes({ unit: "DAY", every: Number.NaN, startDate: "2027-01-01", time: "08:00" }, 2)).toEqual([]);
  });
  it("names schedules and times in plain words", () => {
    expect(cadenceLabel({ unit: "DAY", every: 28 })).toBe("Every 4 weeks");
    expect(cadenceLabel({ unit: "DAY", every: 10 })).toBe("Every 10 days");
    expect(presetId({ unit: "DAY", every: 10 })).toBe("custom");
    expect(sendMoment(at("2027-01-04T08:00"))).toBe("Mon 4 Jan 2027, 8:00 am");
  });
});
