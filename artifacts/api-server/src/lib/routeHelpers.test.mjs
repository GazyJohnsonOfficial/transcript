import assert from "node:assert/strict";
import test from "node:test";
import { ghsToPesewas } from "./routeHelpers.ts";

test("converts valid two-decimal GHS amounts to pesewas", () => {
  assert.equal(ghsToPesewas(19.99), 1999);
  assert.equal(ghsToPesewas(0.29), 29);
  assert.equal(ghsToPesewas(200), 20000);
  assert.equal(ghsToPesewas(0), 0);
});

test("rejects amounts with more than two decimal places", () => {
  assert.throws(() => ghsToPesewas(1.234), /two decimal places|valid amount/);
  assert.throws(() => ghsToPesewas(0.001), /two decimal places|valid amount/);
});

test("rejects invalid and unsafe amounts", () => {
  assert.throws(() => ghsToPesewas(-1));
  assert.throws(() => ghsToPesewas(Number.NaN));
  assert.throws(() => ghsToPesewas(Number.POSITIVE_INFINITY));
  assert.throws(() => ghsToPesewas(Number.MAX_SAFE_INTEGER));
});
