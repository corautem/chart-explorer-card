import { DAY, fixedLengthMs } from './duration';
import { addUnits, type RangeSpec, type TimeWindow } from './range';

/**
 * How a row's `time_shift` moves time. `shift` is negative for a shift into
 * the past (-1d draws yesterday's values today). A shift written in days or
 * weeks (`calendar`) keeps the clock time and moves by local calendar days,
 * so a day with a clock change still lines up hour by hour; shifts in hours
 * and minutes move by their exact length.
 */
function shiftDays(shift: number, calendar: boolean | undefined): number | undefined {
  return calendar && shift % DAY === 0 ? shift / DAY : undefined;
}

/** Where the data drawn at `time` comes from. */
export function sourceTime(time: number, shift: number, calendar?: boolean): number {
  const days = shiftDays(shift, calendar);
  return days === undefined ? time + shift : addUnits(time, 'day', days);
}

/** Where data recorded at `time` is drawn. */
export function shownTime(time: number, shift: number, calendar?: boolean): number {
  const days = shiftDays(shift, calendar);
  return days === undefined ? time - shift : addUnits(time, 'day', -days);
}

/** The window to load for a shifted row drawn over `window`. */
export function sourceWindow(window: TimeWindow, shift: number, calendar?: boolean): TimeWindow {
  return { start: sourceTime(window.start, shift, calendar), end: sourceTime(window.end, shift, calendar) };
}

/**
 * Times in order, moved to where they are drawn. Moving by calendar days folds
 * the hour repeated when clocks go back onto one hour (and the hour skipped in
 * spring onto the next), so each time is kept at or after the one before it.
 */
export function shownTimes(t: number[], shift: number, calendar?: boolean): number[] {
  const days = shiftDays(shift, calendar);
  if (days === undefined) return t.map((time) => time - shift);
  const out = t.map((time) => addUnits(time, 'day', -days));
  for (let i = 1; i < out.length; i++) if (out[i] < out[i - 1]) out[i] = out[i - 1];
  return out;
}

/**
 * The shift that draws the window before under the window picked: yesterday
 * under a day, last week under a week, and a fixed length under itself.
 * Months and years have no length to shift by, so they have none.
 */
export function beforeShift(spec: RangeSpec): { shift: number; calendar: boolean } | undefined {
  let length: number | undefined;
  if (spec.kind === 'calendar') length = spec.unit === 'day' ? DAY : spec.unit === 'week' ? 7 * DAY : undefined;
  else {
    const quick = spec.kind === 'rolling' ? spec.quick : spec.kind === 'span' ? spec.span.length : (spec.rolling ?? spec.span?.length);
    length = quick ? fixedLengthMs(quick) : spec.kind === 'fixed' ? spec.end - spec.start : undefined;
  }
  return length && length > 0 ? { shift: -length, calendar: length % DAY === 0 } : undefined;
}
