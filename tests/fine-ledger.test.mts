import assert from "node:assert/strict";
import test from "node:test";
import { canApplyFineEntry, parsePaymentAmount } from "../lib/circulation/fine-ledger.ts";

test("payment input is converted to positive exact minor units", () => {
  assert.equal(parsePaymentAmount("1"), 100);
  assert.equal(parsePaymentAmount("0.01"), 1);
  assert.equal(parsePaymentAmount("825.25"), 82_525);
  for (const invalid of ["", "0", "0.00", "-2", "1e3", "10.001", "99999999999999.99"]) {
    assert.equal(parsePaymentAmount(invalid), null);
  }
});

test("full and partial payments may settle a fine without exceeding its balance", () => {
  assert.equal(canApplyFineEntry("payment", 225, 825), true);
  assert.equal(canApplyFineEntry("payment", 825, 825), true);
  assert.equal(canApplyFineEntry("payment", 826, 825), false);
  assert.equal(canApplyFineEntry("payment", 1, 0), false);
});

test("a waiver must match the entire current balance", () => {
  assert.equal(canApplyFineEntry("waiver", 600, 600), true);
  assert.equal(canApplyFineEntry("waiver", 825, 600), false);
  assert.equal(canApplyFineEntry("waiver", 599, 600), false);
  assert.equal(canApplyFineEntry("waiver", 0, 0), false);
});
