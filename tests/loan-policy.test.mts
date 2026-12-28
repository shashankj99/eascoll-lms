import assert from "node:assert/strict";
import test from "node:test";
import { addCalendarDays, currentCollegeDate } from "../lib/circulation/date.ts";
import { calculateFine, parseDailyFine } from "../lib/circulation/policy.ts";

test("loan periods count Kathmandu calendar days across leap days and year boundaries", () => {
  assert.equal(currentCollegeDate(Date.parse("2028-02-28T18:14:59Z")), "2028-02-28");
  assert.equal(currentCollegeDate(Date.parse("2028-02-28T18:15:00Z")), "2028-02-29");
  assert.equal(addCalendarDays("2028-02-28", 2), "2028-03-01");
  assert.equal(addCalendarDays("2026-12-31", 14), "2027-01-14");
});

test("the due date and grace days do not incur fines", () => {
  const dueOn = "2028-02-28";
  assert.deepEqual(calculateFine(dueOn, "2028-02-27", 2, 125), { overdueDays: 0, chargeableDays: 0, fineMinor: 0 });
  assert.deepEqual(calculateFine(dueOn, dueOn, 2, 125), { overdueDays: 0, chargeableDays: 0, fineMinor: 0 });
  assert.deepEqual(calculateFine(dueOn, "2028-03-01", 2, 125), { overdueDays: 2, chargeableDays: 0, fineMinor: 0 });
  assert.deepEqual(calculateFine(dueOn, "2028-03-02", 2, 125), { overdueDays: 3, chargeableDays: 1, fineMinor: 125 });
});

test("fine multiplication is exact, with no fine when the daily rate is zero", () => {
  assert.deepEqual(calculateFine("2027-03-01", "2027-03-04", 0, 10), { overdueDays: 3, chargeableDays: 3, fineMinor: 30 });
  assert.equal(calculateFine("2027-03-01", "2027-03-04", 0, 0).fineMinor, 0);
});

test("rates are parsed to minor units and reject rounding, exponent notation and negatives", () => {
  assert.equal(parseDailyFine("0"), 0);
  assert.equal(parseDailyFine("12.3"), 1230);
  assert.equal(parseDailyFine("12.34"), 1234);
  assert.equal(parseDailyFine("100000.00"), 10_000_000);
  for (const invalid of ["100000.01", "-1", "1.001", "1e2", "12,34", ""]) {
    assert.equal(parseDailyFine(invalid), null);
  }
});
