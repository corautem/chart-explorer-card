import type { Series } from './types';

export function emptySeries(): Series {
  return { t: [], v: [] };
}

/** Index of the last point at or before `time`, or -1. */
export function indexAtOrBefore(t: readonly number[], time: number): number {
  let low = 0;
  let high = t.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (t[mid] <= time) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

/** Index of the first point at or after `time` (t.length when none). */
export function indexAtOrAfter(t: readonly number[], time: number): number {
  let low = 0;
  let high = t.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (t[mid] < time) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** The value at `time` as Home Assistant states work: a value holds until the next change. */
export function valueAt(series: Series, time: number): number {
  const i = indexAtOrBefore(series.t, time);
  return i < 0 ? NaN : series.v[i];
}

/** The state text at `time`, for series that keep it. */
export function stateAt(series: Series, time: number): string | undefined {
  const i = indexAtOrBefore(series.t, time);
  return i < 0 ? undefined : series.s?.[i];
}

const same = (a: number, b: number) => a === b || (Number.isNaN(a) && Number.isNaN(b));

/**
 * Appends a live point; returns false when it adds nothing (older, or an
 * unchanged value). Series that keep state text compare the text.
 */
export function appendPoint(series: Series, time: number, value: number, text?: string): boolean {
  const n = series.t.length;
  const keepsText = series.s !== undefined;
  if (n > 0) {
    const lastTime = series.t[n - 1];
    if (time < lastTime) return false;
    if (keepsText ? series.s?.[n - 1] === text : same(series.v[n - 1], value)) return false;
    if (time === lastTime) {
      series.v[n - 1] = value;
      if (keepsText) (series.s as string[])[n - 1] = text ?? '';
      return true;
    }
  }
  series.t.push(time);
  series.v.push(value);
  if (keepsText) series.s?.push(text ?? '');
  series.min?.push(value);
  series.max?.push(value);
  return true;
}

/** A time-weighted moving average, with what is needed to extend it by appended points. */
export interface Averaged {
  span: number;
  /** Raw points done; the next raw point whose value is still to leave the window; the first and last times and last value seen. */
  n: number;
  k: number;
  first: number;
  last: number;
  lastValue: number;
  /** The drawn average: at each raw point and at each bend between them, where an old value leaves the window. */
  t: number[];
  v: number[];
  /** Running integral of the value over valid (non-gap) time, and that valid time, at each raw point. */
  area: number[];
  valid: number[];
}

/**
 * The average over the `span` before `time`, each value counted for the time
 * it held and gaps (NaN) left out; NaN in a gap. After the last raw point done
 * in `a`, that point's value holds. A time with no valid time before it keeps
 * its own value.
 */
export function averageAt(series: Series, a: Averaged, time: number): number {
  const { t, v } = series;
  const upTo = (x: number): [number, number] => {
    const j = Math.min(indexAtOrBefore(t, x), a.area.length - 1);
    if (j < 0) return [0, 0];
    return Number.isNaN(v[j]) ? [a.area[j], a.valid[j]] : [a.area[j] + v[j] * (x - t[j]), a.valid[j] + (x - t[j])];
  };
  const i = Math.min(indexAtOrBefore(t, time), a.area.length - 1);
  if (i < 0 || Number.isNaN(v[i])) return Number.NaN;
  const [area1, valid1] = upTo(time);
  const [area0, valid0] = upTo(time - a.span);
  const weight = valid1 - valid0;
  return weight > 0 ? (area1 - area0) / weight : v[i];
}

/**
 * The moving average of the series at each point and at each bend in between,
 * so a straight line between the drawn points is exact. Pass the previous
 * result to do only the points added since; a series that was trimmed or
 * changed is done again.
 */
export function extendAverage(series: Series, span: number, previous?: Averaged): Averaged {
  const { t, v } = series;
  let a = previous;
  if (!a || a.span !== span || a.n > t.length || (a.n > 0 && (t[0] !== a.first || t[a.n - 1] !== a.last || !same(v[a.n - 1], a.lastValue)))) {
    a = { span, n: 0, k: 0, first: Number.NaN, last: Number.NaN, lastValue: Number.NaN, t: [], v: [], area: [], valid: [] };
  }
  const { area, valid } = a;
  for (let i = a.n; i < t.length; i++) {
    const held = i > 0 && !Number.isNaN(v[i - 1]);
    for (; a.k < i && t[a.k] + span < t[i]; a.k++) {
      const bend = t[a.k] + span;
      if (held && bend > t[i - 1]) {
        a.t.push(bend);
        a.v.push(averageAt(series, a, bend));
      }
    }
    const dt = i > 0 ? t[i] - t[i - 1] : 0;
    area.push(i > 0 ? area[i - 1] + (held ? v[i - 1] * dt : 0) : 0);
    valid.push(i > 0 ? valid[i - 1] + (held ? dt : 0) : 0);
    a.t.push(t[i]);
    a.v.push(averageAt(series, a, t[i]));
  }
  a.n = t.length;
  a.first = t[0];
  a.last = t[t.length - 1];
  a.lastValue = t.length ? v[t.length - 1] : Number.NaN;
  return a;
}

/**
 * Continues a drawn moving average from its last point to `until`, the last
 * value holding: a point at each bend, at most one per `step`, and one at `until`.
 */
export function averageTail(data: Points, series: Series, a: Averaged, until: number, step: number): void {
  const n = data.t.length;
  let last = data.t[n - 1];
  if (!n || last >= until || Number.isNaN(data.v[n - 1])) return;
  const add = (time: number) => {
    data.t.push(time);
    data.v.push(averageAt(series, a, time));
    data.min?.push(data.min[n - 1]);
    data.max?.push(data.max[n - 1]);
    last = time;
  };
  const { t } = series;
  for (let k = indexAtOrBefore(t, last - a.span) + 1; k < t.length && t[k] + a.span < until; k++) {
    if (t[k] + a.span - last >= step) add(t[k] + a.span);
  }
  add(until);
}

/** Drops points before `time`, keeping the last one before it so the line starts at the edge. */
export function trimBefore(series: Series, time: number): void {
  const i = indexAtOrBefore(series.t, time);
  if (i <= 0) return;
  series.t.splice(0, i);
  series.v.splice(0, i);
  series.s?.splice(0, i);
  series.min?.splice(0, i);
  series.max?.splice(0, i);
}

/** Drawn points; min and max come along when the series has them (averaged statistics). */
export type Points = { t: number[]; v: number[]; min?: number[]; max?: number[] };

export function concatSeries(a: Series, b: Series, withBand: boolean): Series {
  if (!b.t.length) return a;
  if (!a.t.length) return b;
  const joined: Series = { t: a.t.concat(b.t), v: a.v.concat(b.v) };
  if (withBand) {
    joined.min = (a.min ?? a.v).concat(b.min ?? b.v);
    joined.max = (a.max ?? a.v).concat(b.max ?? b.v);
  }
  return joined;
}

/**
 * Thins a series for drawing to at most four points per pixel column: the
 * first, lowest, highest and last point of each column, so peaks and dips
 * survive. Includes the last point before `start` so the line enters the
 * window from the left edge, and the first point after `end`. With
 * `withRange`, each kept point also carries its column's lowest min and
 * highest max, so the band keeps the extremes of the points dropped.
 */
export function decimate(
  series: Series,
  start: number,
  end: number,
  columns: number,
  withRange = false,
): Points {
  const { t, v } = series;
  const min = withRange ? series.min : undefined;
  const max = withRange ? series.max : undefined;
  const from = Math.max(0, indexAtOrBefore(t, start));
  const to = Math.min(t.length, indexAtOrBefore(t, end) + 2);
  if (to - from <= columns * 4 || end <= start || columns < 1) {
    const out: Points = { t: t.slice(from, to), v: v.slice(from, to) };
    if (min && max) {
      out.min = min.slice(from, to);
      out.max = max.slice(from, to);
    }
    return out;
  }

  const outT: number[] = [];
  const outV: number[] = [];
  const outMin: number[] | undefined = min && max ? [] : undefined;
  const outMax: number[] | undefined = min && max ? [] : undefined;
  const width = (end - start) / columns;
  const picks: number[] = [];
  let i = from;
  while (i < to) {
    const bucketEnd = start + (Math.floor((t[i] - start) / width) + 1) * width;
    const first = i;
    let low = -1;
    let high = -1;
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (; i < to && t[i] < bucketEnd; i++) {
      if (min && max) {
        if (min[i] < lo) lo = min[i];
        if (max[i] > hi) hi = max[i];
      }
      const value = v[i];
      if (Number.isNaN(value)) continue;
      if (low < 0 || value < v[low]) low = i;
      if (high < 0 || value > v[high]) high = i;
    }
    const last = i - 1;
    picks.length = 0;
    picks.push(first);
    if (low > first) picks.push(low);
    if (high > first) picks.push(high);
    if (last > first) picks.push(last);
    picks.sort((a, b) => a - b);
    let previous = -1;
    for (const k of picks) {
      if (k === previous) continue;
      previous = k;
      outT.push(t[k]);
      outV.push(v[k]);
      outMin?.push(lo === Number.POSITIVE_INFINITY ? Number.NaN : lo);
      outMax?.push(hi === Number.NEGATIVE_INFINITY ? Number.NaN : hi);
    }
  }
  return outMin && outMax ? { t: outT, v: outV, min: outMin, max: outMax } : { t: outT, v: outV };
}

/**
 * A crowded series as one point per stretch of the window: the mean of the
 * stretch's readings, with its lowest and highest reading as `min` and `max`
 * for a band behind the line. Undefined when the readings average under two
 * a stretch, where the plain line reads well. Like `decimate`, keeps the last
 * point before `start` and the first after `end`.
 */
export function envelope(series: Series, start: number, end: number, stretches: number): Required<Points> | undefined {
  const { t, v } = series;
  const from = Math.max(0, indexAtOrBefore(t, start));
  const to = Math.min(t.length, indexAtOrBefore(t, end) + 2);
  if (end <= start || stretches < 1 || to - from <= stretches * 2) return undefined;
  const out: Required<Points> = { t: [], v: [], min: [], max: [] };
  const width = (end - start) / stretches;
  let i = from;
  while (i < to) {
    const stretchEnd = start + (Math.floor((t[i] - start) / width) + 1) * width;
    let count = 0;
    let sum = 0;
    let time = 0;
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    const first = i;
    for (; i < to && t[i] < stretchEnd; i++) {
      if (Number.isNaN(v[i])) continue;
      count++;
      // shortcut: a plain mean of the readings, not weighted by how long each held; weight it if sparse sensors draw off-centre.
      sum += v[i];
      time += t[i];
      lo = Math.min(lo, series.min?.[i] ?? v[i]);
      hi = Math.max(hi, series.max?.[i] ?? v[i]);
    }
    // A stretch of missing readings only keeps the gap in the line.
    out.t.push(count ? time / count : t[first]);
    out.v.push(count ? sum / count : Number.NaN);
    out.min.push(count ? lo : Number.NaN);
    out.max.push(count ? hi : Number.NaN);
  }
  return out;
}

/**
 * Adds a point just before each change that follows a long pause, so a value
 * that held for hours draws flat and then changes rather than as a long slope.
 * Home Assistant records changes only, so raw history needs this; statistics
 * buckets do not. A pause counts as long when it exceeds `minGap` and four
 * times the series' usual spacing, so a sensor that reports every 15 minutes
 * still draws as a curve. Applies to points from `from` on.
 */
export function holdValues(
  data: Points,
  minGap: number,
  from = Number.NEGATIVE_INFINITY,
): Points {
  const threshold = Math.max(minGap, 4 * medianGap(data.t));
  const t: number[] = [];
  const v: number[] = [];
  const { min, max } = data;
  const outMin: number[] | undefined = min && max ? [] : undefined;
  const outMax: number[] | undefined = min && max ? [] : undefined;
  for (let i = 0; i < data.t.length; i++) {
    if (i > 0 && data.t[i] >= from) {
      const gap = data.t[i] - data.t[i - 1];
      const previous = data.v[i - 1];
      if (gap > threshold && !Number.isNaN(previous)) {
        t.push(data.t[i] - minGap / 2);
        v.push(previous);
        if (min && max) {
          outMin?.push(min[i - 1]);
          outMax?.push(max[i - 1]);
        }
      }
    }
    t.push(data.t[i]);
    v.push(data.v[i]);
    if (min && max) {
      outMin?.push(min[i]);
      outMax?.push(max[i]);
    }
  }
  return outMin && outMax ? { t, v, min: outMin, max: outMax } : { t, v };
}

function medianGap(t: number[]): number {
  if (t.length < 3) return 0;
  const gaps: number[] = [];
  for (let i = 1; i < t.length; i++) gaps.push(t[i] - t[i - 1]);
  gaps.sort((a, b) => a - b);
  return gaps[gaps.length >> 1];
}
