import { describe, expect, it } from 'vitest';
import type { DataSettings } from '../src/config';
import type { HomeAssistant } from '../src/ha-types';
import type { PeriodStates } from '../src/chart/timeline';
import { loadBuckets } from '../src/data/buckets';
import { heatHourAt, heatHours, localHourStart, mergeHourPeriods } from '../src/data/heat';
import { MetaCache, loadWindow, mergeShifted } from '../src/data/loader';
import type { Buckets, LoadedData } from '../src/data/types';
import { labelEndIsInclusive, parseRangeSpec, resolveWindow, stepSpec, type RangeSpec } from '../src/time/range';
import { shownTimes, sourceWindow } from '../src/time/shift';
import { deviceZone, zonesDiffer } from '../src/time/zone';
import { springTicks } from '../src/chart/timeseries';
import { autumn, hours, isMidnight, midnight, spring, type ClockChange } from './clock-changes';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const changes = [spring, autumn].filter((change): change is ClockChange => change !== undefined);
const name = (change: ClockChange) => (change.forward ? 'spring' : 'autumn');
/** The local hour skipped in spring, or repeated in autumn. */
const changeHour = (change: ClockChange) => (change.forward ? new Date(change.at).getHours() - 1 : new Date(change.at).getHours());

describe.skipIf(!changes.length)('stepping a calendar span across a clock change', () => {
  for (const change of changes) {
    for (const text of ['today+24h', 'today+72h', 'yesterday+48h']) {
      it(`${text} stays on midnight stepping back and forward (${name(change)})`, () => {
        const live = parseRangeSpec(text) as RangeSpec;
        // Noon on the day after the change: the first step back lands on it.
        const now = midnight(change.at, 1) + 12 * HOUR;
        const liveWindow = resolveWindow(live, now, 1);
        let spec = live;
        const windows = [liveWindow];
        for (let k = 0; k < 4; k++) {
          spec = stepSpec(spec, -1, now, 1);
          const w = resolveWindow(spec, now, 1);
          expect(isMidnight(w.start) && isMidnight(w.end)).toBe(true);
          expect(labelEndIsInclusive(spec)).toBe(true);
          windows.push(w);
        }
        // Each step moves by the span's whole days, so the windows join up.
        for (let k = 1; k < windows.length; k++) {
          const days = Math.round((liveWindow.end - liveWindow.start) / DAY);
          expect(windows[k].start).toBe(midnight(liveWindow.start, -k * days));
          expect(windows[k].end).toBe(midnight(liveWindow.end, -k * days));
        }
        for (let k = 0; k < 4; k++) spec = stepSpec(spec, 1, now, 1);
        expect(spec).toEqual(live);
      });
    }

    it(`one step back from the day after is the change day, 23 or 25 hours long (${name(change)})`, () => {
      const now = midnight(change.at, 1) + 12 * HOUR;
      const w = resolveWindow(stepSpec(parseRangeSpec('today+24h') as RangeSpec, -1, now, 1), now, 1);
      expect(w).toEqual({ start: midnight(change.at), end: midnight(change.at, 1) });
      expect(w.end - w.start).toBe(change.forward ? 23 * HOUR : 25 * HOUR);
    });
  }

  for (const change of changes) {
    it(`one step forward from the day before is the change day (${name(change)})`, () => {
      const now = midnight(change.at, -1) + 12 * HOUR;
      const live = parseRangeSpec('today+24h') as RangeSpec;
      const spec = stepSpec(live, 1, now, 1);
      expect(resolveWindow(spec, now, 1)).toEqual({ start: midnight(change.at), end: midnight(change.at, 1) });
      expect(resolveWindow(stepSpec(spec, 1, now, 1), now, 1)).toEqual({ start: midnight(change.at, 1), end: midnight(change.at, 2) });
      expect(stepSpec(spec, -1, now, 1)).toEqual(live);
    });
  }

  it('offset spans and zoomed windows still step by their exact length', () => {
    const now = (autumn ?? spring)?.at ?? 0;
    const offset = stepSpec(parseRangeSpec('-12h+60h') as RangeSpec, -1, now, 1);
    const w = resolveWindow(offset, now, 1);
    expect(w.end - w.start).toBe(60 * HOUR);
    const zoomed: RangeSpec = { kind: 'fixed', start: now - 5 * HOUR, end: now };
    expect(stepSpec(zoomed, -1, now, 1)).toMatchObject({ start: now - 10 * HOUR, end: now - 5 * HOUR });
    expect(labelEndIsInclusive(zoomed)).toBe(false);
  });
});

describe.skipIf(!changes.length)('heatmap hours at a clock change', () => {
  const day = (change: ClockChange) => {
    const t = hours(midnight(change.at), midnight(change.at, 1));
    return { t, end: t.map((time) => time + HOUR) };
  };

  for (const change of changes) {
    it(`one cell per hour of the day (${name(change)})`, () => {
      const { t, end } = day(change);
      const cells = heatHours({ t, end, v: t.map(() => 1), meanType: true });
      const keys = cells.map((cell) => `${cell.day}|${cell.hour}`);
      expect(new Set(keys).size).toBe(keys.length);
      expect(cells).toHaveLength(change.forward ? 23 : 24);
      expect(cells.some((cell) => cell.hour === changeHour(change))).toBe(!change.forward);
    });

    it(`the cursor finds no reading in the skipped hour and the whole cell in the repeated one (${name(change)})`, () => {
      const { t, end } = day(change);
      const cells = heatHours({ t, end, v: t.map((_, i) => i), meanType: false });
      const start = localHourStart(midnight(change.at), changeHour(change));
      if (change.forward) {
        expect(start).toBeUndefined();
        return;
      }
      const cell = heatHourAt(cells, start as number);
      expect(cell?.hours).toBe(2);
      // Both occurrences of the hour read the same cell.
      expect(heatHourAt(cells, change.at + 30 * 60_000)).toBe(cell);
      expect(heatHourAt(cells, change.at - 30 * 60_000)).toBe(cell);
    });
  }

  it.skipIf(!autumn)('the repeated hour shows the hourly average; a meter also keeps the two-hour total', () => {
    const change = autumn as ClockChange;
    const { t, end } = day(change);
    const first = t.indexOf(change.at - HOUR);
    const v = t.map((_, i) => (i === first ? 3 : i === first + 1 ? 5 : 1));
    const meter = heatHours({ t, end, v, meanType: false }).find((cell) => cell.hours === 2);
    expect(meter).toMatchObject({ start: change.at - HOUR, end: change.at + HOUR, value: 4, total: 8 });
    const mean = heatHours({ t, end, v, meanType: true }).find((cell) => cell.hours === 2);
    expect(mean?.value).toBe(4);
    expect(mean?.total).toBeUndefined();
    // A mean is weighted by time: here the second occurrence holds only 30 minutes of data.
    const short = end.map((time, i) => (i === first + 1 ? change.at + 30 * 60_000 : time));
    const weighted = heatHours({ t, end: short, v, meanType: true }).find((cell) => cell.hours === 2);
    expect(weighted?.value).toBeCloseTo((3 * 60 + 5 * 30) / 90);
  });

  it.skipIf(!autumn)('states in the repeated hour add up their time', () => {
    const change = autumn as ClockChange;
    const periods: PeriodStates[] = [
      { start: change.at - 2 * HOUR, end: change.at - HOUR, durations: new Map([['on', HOUR]]) },
      { start: change.at - HOUR, end: change.at, durations: new Map([['on', 20 * 60_000], ['off', 40 * 60_000]]) },
      { start: change.at, end: change.at + HOUR, durations: new Map([['on', 50 * 60_000], ['off', 10 * 60_000]]) },
    ];
    const merged = mergeHourPeriods(periods);
    expect(merged).toHaveLength(2);
    expect(merged[1]).toMatchObject({ start: change.at - HOUR, end: change.at + HOUR, hours: 2 });
    expect(Object.fromEntries(merged[1].durations)).toEqual({ on: 70 * 60_000, off: 50 * 60_000 });
  });
});

describe.skipIf(!changes.length)('time_shift in days across a clock change', () => {
  const bucketsFor = (t: number[]): Buckets => ({
    t,
    end: t.map((time) => time + HOUR),
    mean: t.map((time) => new Date(time).getHours()),
    min: t.map(() => NaN),
    max: t.map(() => NaN),
    change: t.map(() => 1),
  });
  const source = (t: number[]): LoadedData => ({
    window: { start: t[0], end: t[t.length - 1] + HOUR },
    resolution: 'raw',
    loadedAt: 0,
    entities: new Map([['sensor.demo_power', { entityId: 'sensor.demo_power', meanType: true, raw: { t, v: t.map((time) => new Date(time).getHours()) } }]]),
    buckets: { period: 'hour', entities: new Map([['sensor.demo_power', { meanType: false, buckets: bucketsFor(t) }]]) },
  });

  for (const change of changes) {
    for (const days of [1, 7]) {
      for (const after of [0, 1]) {
        it(`-${days}d shows the same clock hour on ${after ? 'the day after' : 'the change day'} (${name(change)})`, () => {
          const shown = { start: midnight(change.at, after), end: midnight(change.at, after + 1) };
          const shift = -days * DAY;
          const from = sourceWindow(shown, shift, true);
          expect(from).toEqual({ start: midnight(shown.start, -days), end: midnight(shown.end, -days) });
          const t = hours(from.start, from.end);
          const into: LoadedData = { window: shown, resolution: 'raw', loadedAt: 0, entities: new Map() };
          mergeShifted(into, source(t), shift, true);

          const line = into.entities.get(`sensor.demo_power@${shift}`)?.raw as { t: number[]; v: number[] };
          expect(line.t).toHaveLength(t.length);
          line.t.forEach((time, i) => {
            expect(time >= shown.start && time < shown.end).toBe(true);
            if (i) expect(time).toBeGreaterThanOrEqual(line.t[i - 1]);
            // An hour that exists on the shown day holds that hour of the source day.
            if (localHourStart(shown.start, line.v[i]) !== undefined) expect(new Date(time).getHours()).toBe(line.v[i]);
          });

          const bars = into.buckets?.entities.get(`sensor.demo_power@${shift}`)?.buckets as Buckets;
          expect(bars.change.reduce((sum, value) => sum + value, 0)).toBe(t.length);
          bars.t.forEach((start, i) => {
            expect(bars.end[i]).toBeGreaterThan(start);
            if (i) expect(start).toBe(bars.end[i - 1]);
          });
          expect(bars.t[0]).toBe(shown.start);
          expect(bars.end[bars.end.length - 1]).toBe(shown.end);
          expect(new Set(bars.t.map((start) => new Date(start).getHours())).size).toBe(bars.t.length);
        });
      }
    }
  }

  it('shifts in hours stay exact', () => {
    const t = [0, HOUR, 2 * HOUR].map((x) => ((autumn ?? spring) as ClockChange).at - HOUR + x);
    expect(shownTimes(t, -24 * HOUR, false)).toEqual(t.map((time) => time + 24 * HOUR));
    expect(shownTimes(t, -24 * HOUR, true)).toEqual(t.map((time) => new Date(time).setDate(new Date(time).getDate() + 1)));
  });
});

/** A connection with one meter whose hourly rows each rise by 1, recording what was asked. */
function hourlyMeter(log: Record<string, unknown>[], dayRows?: (start: number) => Record<string, unknown>[]): HomeAssistant {
  return {
    states: { 'sensor.demo_energy': { entity_id: 'sensor.demo_energy', state: '1', attributes: {}, last_changed: '', last_updated: '' } },
    locale: { language: 'en' },
    connection: { subscribeMessage: async () => () => undefined },
    callWS: async <T,>(msg: Record<string, unknown>) => {
      log.push(msg);
      if (msg.type === 'recorder/get_statistics_metadata') return [{ statistic_id: 'sensor.demo_energy', has_sum: true }] as T;
      if (msg.type === 'recorder/statistics_during_period') {
        const start = Date.parse(String(msg.start_time));
        const end = Date.parse(String(msg.end_time));
        if (msg.period !== 'hour' && dayRows) return { 'sensor.demo_energy': dayRows(start) } as T;
        const rows = hours(start, end).map((time) => ({ start: time, end: time + HOUR, change: 1, mean: 1 }));
        return { 'sensor.demo_energy': rows } as T;
      }
      return {} as T;
    },
  };
}

describe("Home Assistant's time zone differs from the device's", () => {
  it('compares zones by name', () => {
    expect(zonesDiffer(undefined)).toBe(false);
    expect(zonesDiffer(deviceZone())).toBe(false);
    // No zone the tests run in is a fixed UTC+9 zone.
    expect(zonesDiffer('Etc/GMT-9')).toBe(true);
  });

  it('builds day bars from hourly rows on the device\'s midnights', async () => {
    const log: Record<string, unknown>[] = [];
    const window = { start: new Date(2026, 9, 26).getTime(), end: new Date(2026, 9, 29).getTime() };
    const now = window.end + DAY;
    const data = await loadBuckets(hourlyMeter(log), ['sensor.demo_energy'], window, now, 'day', new MetaCache(), 1, true);
    const asked = log.filter((m) => m.type === 'recorder/statistics_during_period').map((m) => m.period);
    expect(asked).toEqual(['hour']);
    const bars = data.entities.get('sensor.demo_energy')?.buckets as Buckets;
    expect(bars.t).toEqual([0, 1, 2].map((k) => new Date(2026, 9, 26 + k).getTime()));
    expect(bars.change).toEqual([24, 24, 24]);
  });

  it('keeps day rows when the zones match', async () => {
    const log: Record<string, unknown>[] = [];
    const window = { start: new Date(2026, 9, 26).getTime(), end: new Date(2026, 9, 29).getTime() };
    await loadBuckets(hourlyMeter(log), ['sensor.demo_energy'], window, window.end + DAY, 'day', new MetaCache(), 1);
    expect(log.filter((m) => m.type === 'recorder/statistics_during_period').map((m) => m.period)).toEqual(['day']);
  });
});

describe.skipIf(!autumn)('raw history after daily statistics', () => {
  it("starts where the last row ends, also on a 25-hour day", async () => {
    const change = autumn as ClockChange;
    const day = midnight(change.at);
    const log: Record<string, unknown>[] = [];
    const settings: DataSettings = { source: 'auto', rawMaxHours: 24, fiveMinuteMaxDays: 10, hourlyMaxDays: 90 };
    const hass = hourlyMeter(log, () => [{ start: day, end: midnight(day, 1), change: 5, mean: 1 }]);
    await loadWindow({
      hass,
      entityIds: ['sensor.demo_energy'],
      window: { start: day, end: midnight(day, 3) },
      now: midnight(day, 1) + 5 * HOUR,
      settings,
      meta: new MetaCache(),
      resolution: 'day',
    });
    const history = log.filter((m) => m.type === 'history/history_during_period').map((m) => Date.parse(String(m.start_time)));
    expect(history).toEqual([midnight(day, 1)]);
  });
});

describe.skipIf(!spring)('time axis ticks on the spring change day', () => {
  // The body runs also where the block is skipped, as in UTC.
  const at = spring?.at ?? 0;
  const start = midnight(at);
  const end = midnight(at, 1);
  it('fall on whole, even local hours with a two-hour step', () => {
    // 11 splits of a 23-hour day: ECharts picks a two-hour step.
    const ticks = springTicks(start, end, 11) ?? [];
    expect(ticks.length).toBeGreaterThan(9);
    for (const t of ticks) {
      expect(t >= start && t <= end).toBe(true);
      expect([new Date(t).getHours() % 2, new Date(t).getMinutes()]).toEqual([0, 0]);
    }
  });
  it('leave other days, one-hour steps and half-day steps to ECharts', () => {
    expect(springTicks(midnight(at, 1), midnight(at, 2), 11)).toBeUndefined();
    expect(springTicks(start, end, 23)).toBeUndefined();
    expect(springTicks(start, start + 36 * HOUR, 2)).toBeUndefined();
    if (autumn) expect(springTicks(midnight(autumn.at), midnight(autumn.at, 1), 11)).toBeUndefined();
  });
});
