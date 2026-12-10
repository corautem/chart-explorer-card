import { describe, expect, it } from 'vitest';
import { shiftWindow, zoomWindow } from '../src/chart/interaction';

const HOUR = 3_600_000;
const MIN = 60_000;
const MAX = 20 * 366 * 86_400_000;
const day = { start: 10 * HOUR, end: 34 * HOUR };

describe('shiftWindow', () => {
  it('moves both ends later for a positive length and earlier for a negative one', () => {
    expect(shiftWindow(day, HOUR)).toEqual({ start: 11 * HOUR, end: 35 * HOUR });
    expect(shiftWindow(day, -HOUR)).toEqual({ start: 9 * HOUR, end: 33 * HOUR });
  });

  it('keeps the length and rounds fractional milliseconds', () => {
    const moved = shiftWindow(day, 0.4);
    expect(moved).toEqual(day);
    expect(shiftWindow({ start: 0, end: 10 }, 2.6)).toEqual({ start: 3, end: 13 });
  });

  it('does not change the window it is given', () => {
    const copy = { ...day };
    shiftWindow(day, HOUR);
    expect(day).toEqual(copy);
  });
});

describe('zoomWindow', () => {
  it('zooms in about the centre and out again', () => {
    const centre = 22 * HOUR;
    expect(zoomWindow(day, 0.5, centre)).toEqual({ start: 16 * HOUR, end: 28 * HOUR });
    expect(zoomWindow(day, 2, centre)).toEqual({ start: -2 * HOUR, end: 46 * HOUR });
  });

  it('keeps the anchor at the same fraction of the window', () => {
    for (const fraction of [0, 0.25, 0.9, 1]) {
      const anchor = day.start + fraction * (day.end - day.start);
      const z = zoomWindow(day, 0.3, anchor);
      expect((anchor - z.start) / (z.end - z.start)).toBeCloseTo(fraction, 6);
    }
  });

  it('leaves the window alone at factor 1', () => {
    expect(zoomWindow(day, 1, 15 * HOUR)).toEqual(day);
  });

  it('keeps an anchor outside the window outside by the scaled distance', () => {
    const z = zoomWindow(day, 0.5, 4 * HOUR);
    expect(z).toEqual({ start: 7 * HOUR, end: 19 * HOUR });
  });

  it('clamps the length to one minute and twenty years, still about the anchor', () => {
    const tiny = zoomWindow(day, 1e-9, day.start + 6 * HOUR);
    expect(tiny.end - tiny.start).toBe(MIN);
    expect(tiny.start).toBe(day.start + 6 * HOUR - MIN / 4);
    const huge = zoomWindow(day, 1e9, day.start);
    expect(huge).toEqual({ start: day.start, end: day.start + MAX });
  });

  it('centres on the anchor when the window has no length', () => {
    const z = zoomWindow({ start: 1000, end: 1000 }, 1, 1000);
    expect(z.end - z.start).toBe(MIN);
    expect(z.start).toBe(1000 - MIN / 2);
  });
});
