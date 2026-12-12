import { describe, expect, it } from 'vitest';
import {
  classifyMove,
  isDoubleTap,
  msPerPixel,
  pinchDistance,
  pinchFactor,
  selectionWindow,
  shiftWindow,
  timeAt,
  wheelFactor,
  zoomWindow,
} from '../src/chart/interaction';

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

const plot = { left: 100, right: 500, axis: { start: 0, end: 4 * HOUR } };

describe('timeAt and msPerPixel', () => {
  it('maps pixels linearly onto the axis', () => {
    expect(timeAt(plot, 100)).toBe(0);
    expect(timeAt(plot, 300)).toBe(2 * HOUR);
    expect(timeAt(plot, 500)).toBe(4 * HOUR);
    expect(timeAt(plot, 50)).toBe(-0.5 * HOUR);
  });

  it('gives the length one pixel stands for', () => {
    expect(msPerPixel(plot)).toBe(HOUR / 100);
  });

  it('moves the window by n pixels times ms per pixel when dragged', () => {
    const moved = shiftWindow(day, -25 * msPerPixel(plot));
    expect(moved.start - day.start).toBe(-25 * (HOUR / 100));
  });
});

describe('pinch', () => {
  it('measures the distance and never returns less than 1', () => {
    expect(pinchDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(pinchDistance({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe(1);
  });

  it('doubles the length about the anchor when fingers go from 200 to 100 px', () => {
    const factor = pinchFactor(pinchDistance({ x: 0, y: 0 }, { x: 200, y: 0 }), pinchDistance({ x: 0, y: 0 }, { x: 100, y: 0 }));
    expect(factor).toBe(2);
    const anchor = 16 * HOUR;
    const z = zoomWindow(day, factor, anchor);
    expect(z.end - z.start).toBe(2 * (day.end - day.start));
    expect((anchor - z.start) / (z.end - z.start)).toBeCloseTo((anchor - day.start) / (day.end - day.start), 6);
  });
});

describe('wheelFactor', () => {
  it('is 1 at rest and one notch in and out returns to the start', () => {
    expect(wheelFactor(0)).toBe(1);
    const anchor = 20 * HOUR;
    const out = zoomWindow(day, wheelFactor(100), anchor);
    const back = zoomWindow(out, wheelFactor(-100), anchor);
    expect(back.start).toBeCloseTo(day.start, -1);
    expect(back.end).toBeCloseTo(day.end, -1);
  });

  it('zooms out for positive deltaY and in for negative', () => {
    expect(wheelFactor(100)).toBeGreaterThan(1);
    expect(wheelFactor(-100)).toBeLessThan(1);
  });
});

describe('selectionWindow', () => {
  it('ignores a selection under one minute', () => {
    expect(selectionWindow(1000, 1000 + MIN - 1)).toBeUndefined();
  });

  it('keeps one of exactly one minute and rounds the ends', () => {
    expect(selectionWindow(1000.4, 1000.4 + MIN)).toEqual({ start: 1000, end: MIN + 1000 });
  });

  it('ignores a selection with an unknown end', () => {
    expect(selectionWindow(undefined, 5 * MIN)).toBeUndefined();
    expect(selectionWindow(0, undefined)).toBeUndefined();
  });
});

describe('classifyMove', () => {
  it('reads 5 px sideways as a tap and 6 px as a drag', () => {
    expect(classifyMove(5, 0, false)).toBe('tap');
    expect(classifyMove(-5, 0, true)).toBe('tap');
    expect(classifyMove(6, 0, false)).toBe('drag');
    expect(classifyMove(-6, 0, true)).toBe('drag');
  });

  it('lets a mostly vertical touch move scroll the page', () => {
    expect(classifyMove(10, 11, true)).toBe('swipe');
    expect(classifyMove(10, 10, true)).toBe('drag');
  });

  it('drags with a mouse however vertical the move', () => {
    expect(classifyMove(10, 50, false)).toBe('drag');
  });
});

describe('isDoubleTap', () => {
  const last = { time: 1000, x: 50, y: 50 };

  it('accepts a close second tap inside 350 ms', () => {
    expect(isDoubleTap(last, 1349, 60, 50)).toBe(true);
  });

  it('rejects a second tap 350 ms later or more', () => {
    expect(isDoubleTap(last, 1350, 50, 50)).toBe(false);
  });

  it('rejects a second tap 30 px away or more', () => {
    expect(isDoubleTap(last, 1100, 80, 50)).toBe(false);
    expect(isDoubleTap(last, 1100, 79, 50)).toBe(true);
  });

  it('rejects a first tap', () => {
    expect(isDoubleTap(undefined, 1000, 0, 0)).toBe(false);
  });
});
