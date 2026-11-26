export function hasExceededWorkingDayTurnaround(
  startedAt: Date,
  maximumWorkingDays: number,
  now = new Date(),
): boolean {
  if (
    !Number.isFinite(startedAt.getTime()) ||
    !Number.isInteger(maximumWorkingDays) ||
    maximumWorkingDays < 1 ||
    !Number.isFinite(now.getTime())
  ) {
    throw new RangeError("A valid start date, current date, and positive working-day limit are required.");
  }

  const dueAt = new Date(startedAt);
  let workingDays = 0;
  while (workingDays < maximumWorkingDays) {
    dueAt.setUTCDate(dueAt.getUTCDate() + 1);
    const weekday = dueAt.getUTCDay();
    if (weekday !== 0 && weekday !== 6) workingDays += 1;
  }

  return now.getTime() > dueAt.getTime();
}
