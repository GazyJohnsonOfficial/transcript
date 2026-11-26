import assert from "node:assert/strict";
import test from "node:test";
import { hasExceededWorkingDayTurnaround } from "./workingDays.ts";

test("counts weekdays after the processing start and excludes weekends", () => {
  const startedAt = new Date("2026-05-04T12:00:00.000Z");

  assert.equal(
    hasExceededWorkingDayTurnaround(startedAt, 5, new Date("2026-05-11T11:59:59.999Z")),
    false,
  );
  assert.equal(
    hasExceededWorkingDayTurnaround(startedAt, 5, new Date("2026-05-11T12:00:00.001Z")),
    true,
  );
});

test("does not count the processing-start day and handles a weekend start", () => {
  assert.equal(
    hasExceededWorkingDayTurnaround(
      new Date("2026-05-09T09:30:00.000Z"),
      1,
      new Date("2026-05-11T09:30:00.000Z"),
    ),
    false,
  );
  assert.equal(
    hasExceededWorkingDayTurnaround(
      new Date("2026-05-09T09:30:00.000Z"),
      1,
      new Date("2026-05-12T09:30:00.001Z"),
    ),
    true,
  );
});

test("rejects invalid turnaround inputs", () => {
  assert.throws(
    () => hasExceededWorkingDayTurnaround(new Date(Number.NaN), 5),
    RangeError,
  );
  assert.throws(
    () => hasExceededWorkingDayTurnaround(new Date(), 0),
    RangeError,
  );
});
