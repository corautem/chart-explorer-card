// Finds the device zone's clock changes by scanning getTimezoneOffset, so
// tests work in any zone. UTC has none: tests built on them skip there.

const HOUR = 3_600_000;

export interface ClockChange {
  /** The first moment on the new clock. */
  at: number;
  /** True when clocks go forward (spring), false when they go back (autumn). */
  forward: boolean;
}

export function clockChanges(year: number): ClockChange[] {
  const found: ClockChange[] = [];
  for (let t = new Date(year, 0, 1).getTime(); t < new Date(year + 1, 0, 1).getTime(); t += HOUR) {
    const a = new Date(t).getTimezoneOffset();
    const b = new Date(t + HOUR).getTimezoneOffset();
    if (a !== b) found.push({ at: t + HOUR, forward: b < a });
  }
  return found;
}

const changes = clockChanges(2026);
/** This zone's spring and autumn changes in 2026, or undefined where clocks do not change. */
export const spring = changes.find((change) => change.forward);
export const autumn = changes.find((change) => !change.forward);

/** Local midnight at the start of the day containing `ms`, moved by `days`. */
export function midnight(ms: number, days = 0): number {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

export function isMidnight(ms: number): boolean {
  const date = new Date(ms);
  return date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0 && date.getMilliseconds() === 0;
}

/** Hourly period starts from `start` to `end`, real hours (25 on an autumn change day). */
export function hours(start: number, end: number): number[] {
  const out: number[] = [];
  for (let t = start; t < end; t += HOUR) out.push(t);
  return out;
}
