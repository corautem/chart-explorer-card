import type { PeriodStates } from '../chart/timeline';
import { addUnits, startOfUnit } from '../time/range';

/**
 * One cell of a heatmap: an hour of a local day. The hour repeated when clocks
 * go back is one cell over both of its periods (`hours` is 2); the hour skipped
 * in spring has no cell.
 */
export interface HeatHour {
  day: number;
  dayEnd: number;
  /** Hour of the day, 0 to 23. */
  hour: number;
  /** Start of the first period and end of the last. */
  start: number;
  end: number;
  hours: number;
  /** The colour value: the mean weighted by time, or a meter's average rise per hour. */
  value: number;
  /** A meter's rise over all the cell's hours. */
  total?: number;
}

/** Index ranges [first, last] of neighbouring times that fall in the same hour of the same local day. */
function hourGroups(t: number[]): [number, number][] {
  const groups: [number, number][] = [];
  let key = '';
  t.forEach((time, i) => {
    const date = new Date(time);
    const next = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`;
    if (next === key) groups[groups.length - 1][1] = i;
    else groups.push([i, i]);
    key = next;
  });
  return groups;
}

/** Heatmap cells from hourly periods; periods with no value are left out. */
export function heatHours(buckets: { t: number[]; end: number[]; v: number[]; meanType: boolean }): HeatHour[] {
  const cells: HeatHour[] = [];
  for (const [first, last] of hourGroups(buckets.t)) {
    let sum = 0;
    let weight = 0;
    let count = 0;
    for (let i = first; i <= last; i++) {
      const value = buckets.v[i];
      if (!Number.isFinite(value)) continue;
      const length = buckets.end[i] - buckets.t[i];
      sum += buckets.meanType ? value * length : value;
      weight += length;
      count++;
    }
    if (!count) continue;
    const start = buckets.t[first];
    const day = startOfUnit(start, 'day', 1);
    cells.push({
      day,
      dayEnd: addUnits(day, 'day', 1),
      hour: new Date(start).getHours(),
      start,
      end: buckets.end[last],
      hours: last - first + 1,
      value: buckets.meanType ? (weight > 0 ? sum / weight : sum / count) : sum / count,
      total: buckets.meanType ? undefined : sum,
    });
  }
  return cells;
}

/** An hour of an entity with states; `hours` is 2 for the hour repeated when clocks go back. */
export type HeatPeriod = PeriodStates & { hours: number };

/** Hourly periods of states with the two periods of a repeated hour joined: the time in each state added up. */
export function mergeHourPeriods(periods: PeriodStates[]): HeatPeriod[] {
  return hourGroups(periods.map((period) => period.start)).map(([first, last]) => {
    if (first === last) return { ...periods[first], hours: 1 };
    const durations = new Map<string, number>();
    for (let i = first; i <= last; i++) {
      for (const [state, time] of periods[i].durations) durations.set(state, (durations.get(state) ?? 0) + time);
    }
    return { start: periods[first].start, end: periods[last].end, durations, hours: last - first + 1 };
  });
}

/** The cell containing `time`. */
export function heatHourAt<T extends { start: number; end: number }>(cells: T[], time: number): T | undefined {
  let low = 0;
  let high = cells.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (time < cells[mid].start) high = mid - 1;
    else if (time >= cells[mid].end) low = mid + 1;
    else return cells[mid];
  }
  return undefined;
}

/**
 * The start of an hour of a local day, for the heatmap cursor: the first
 * occurrence of the hour repeated when clocks go back, and nothing for the
 * hour skipped in spring.
 */
export function localHourStart(day: number, hour: number): number | undefined {
  const date = new Date(day);
  date.setHours(hour, 0, 0, 0);
  return date.getHours() === hour ? date.getTime() : undefined;
}
