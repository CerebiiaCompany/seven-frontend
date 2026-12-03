import { describe, expect, it } from "vitest";
import { calendarDateIn, getBirthdayInfo, isBirthdayOn, parseBirthDate, turningAge } from "./birthday";

describe("birthday", () => {
  it("detects a normal day vs the birthday (America/Bogota)", () => {
    expect(getBirthdayInfo("2012-05-20", new Date("2026-12-02T15:00:00Z")).isBirthday).toBe(false);
    const info = getBirthdayInfo("2012-05-20", new Date("2026-05-20T15:00:00Z"));
    expect(info).toEqual({ isBirthday: true, age: 14, todayKey: "2026-05-20" });
  });

  it("uses Bogota time, not UTC (UTC-5 edge)", () => {
    // 2026-05-21 03:00 UTC = 2026-05-20 22:00 en Bogotá → todavía es el cumpleaños
    expect(getBirthdayInfo("2012-05-20", new Date("2026-05-21T03:00:00Z")).isBirthday).toBe(true);
    // 2026-05-20 04:00 UTC = 2026-05-19 23:00 en Bogotá → aún no
    expect(getBirthdayInfo("2012-05-20", new Date("2026-05-20T04:00:00Z")).isBirthday).toBe(false);
    expect(calendarDateIn(new Date("2026-05-20T04:59:00Z"))).toEqual({ year: 2026, month: 5, day: 19 });
    expect(calendarDateIn(new Date("2026-05-20T05:00:00Z"))).toEqual({ year: 2026, month: 5, day: 20 });
  });

  it("celebrates Feb 29 birthdays on Feb 28 in non-leap years", () => {
    const birth = parseBirthDate("2012-02-29")!;
    expect(isBirthdayOn(birth, { year: 2027, month: 2, day: 28 })).toBe(true);
    expect(isBirthdayOn(birth, { year: 2027, month: 3, day: 1 })).toBe(false);
    expect(isBirthdayOn(birth, { year: 2028, month: 2, day: 28 })).toBe(false);
    expect(isBirthdayOn(birth, { year: 2028, month: 2, day: 29 })).toBe(true);
    expect(turningAge(birth, { year: 2027, month: 2, day: 28 })).toBe(15);
  });

  it("ignores missing or invalid birth dates", () => {
    expect(getBirthdayInfo(null).isBirthday).toBe(false);
    expect(getBirthdayInfo("not-a-date").isBirthday).toBe(false);
    expect(parseBirthDate("2012-13-01")).toBeNull();
  });
});
