import { DAY } from './duration';
import { addUnits, type TimeWindow } from './range';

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
