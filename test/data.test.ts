import { describe, expect, it } from 'vitest';
import type { DataSettings, EntityConfig } from '../src/config';
import { normalizeConfig } from '../src/config';
import type { HomeAssistant } from '../src/ha-types';
import { parseHistory } from '../src/data/history';
import { MetaCache, WindowCache, canReuse, loadWindow, loadWithLead, mergeShifted, rawFrom, refreshFrom, replaceTail, seriesFor } from '../src/data/loader';
import { chooseResolution } from '../src/data/resolution';
import type { EntityData, LoadedData, Series } from '../src/data/types';
import { appendPoint, decimate, envelope, holdValues, trimBefore, valueAt } from '../src/data/series';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const settings: DataSettings = {
  source: 'auto',
  rawMaxHours: 24,
  fiveMinuteMaxDays: 10,
  hourlyMaxDays: 90,
};
const NOW = Date.UTC(2026, 9, 30, 12, 0, 0);

describe('resolution', () => {
  const pick = (start: number, end: number, s = settings, rawSince?: number) =>
    chooseResolution({ start, end }, s, rawSince);

  it('raw history for short recent windows', () => {
    expect(pick(NOW - 6 * HOUR, NOW)).toBe('raw');
    expect(pick(NOW - 25 * HOUR, NOW)).toBe('raw'); // a 25-hour day at a clock change
  });

  it('statistics as windows get longer or older', () => {
    expect(pick(NOW - 7 * DAY, NOW)).toBe('5minute');
    expect(pick(NOW - 30 * DAY, NOW)).toBe('hour');
    expect(pick(NOW - 365 * DAY, NOW)).toBe('day');
    expect(pick(NOW - 5 * 365 * DAY, NOW)).toBe('week');
    // An old single day: raw history is tried until the card has learned where it ends.
    expect(pick(NOW - 40 * DAY, NOW - 39 * DAY)).toBe('raw');
    expect(pick(NOW - 40 * DAY, NOW - 39 * DAY, settings, NOW - 10 * DAY)).toBe('hour');
    expect(pick(NOW - 7 * DAY, NOW, settings, NOW - 10 * DAY)).toBe('5minute');
    expect(pick(NOW - 14 * DAY, NOW - 7 * DAY, settings, NOW - 10 * DAY)).toBe('hour');
  });

  it('can be forced', () => {
    expect(pick(NOW - 365 * DAY, NOW, { ...settings, source: 'history' })).toBe('raw');
    expect(pick(NOW - 6 * HOUR, NOW, { ...settings, source: 'statistics' })).toBe('5minute');
  });
});

describe('series helpers', () => {
  it('values hold until the next change', () => {
    const s = { t: [10, 20, 30], v: [1, 2, NaN] };
    expect(valueAt(s, 5)).toBeNaN();
    expect(valueAt(s, 10)).toBe(1);
    expect(valueAt(s, 25)).toBe(2);
    expect(valueAt(s, 35)).toBeNaN();
  });

  it('live points append in order and skip repeats', () => {
    const s = { t: [10], v: [1] };
    expect(appendPoint(s, 5, 2)).toBe(false);
    expect(appendPoint(s, 20, 1)).toBe(false);
    expect(appendPoint(s, 20, 3)).toBe(true);
    expect(s).toEqual({ t: [10, 20], v: [1, 3] });
  });

  it('trimming keeps the point the line enters from', () => {
    const s = { t: [10, 20, 30, 40], v: [1, 2, 3, 4] };
    trimBefore(s, 25);
    expect(s).toEqual({ t: [20, 30, 40], v: [2, 3, 4] });
  });

  it('thinning keeps peaks, dips and gaps', () => {
    const t: number[] = [];
    const v: number[] = [];
    for (let i = 0; i < 100_000; i++) {
      t.push(i);
      v.push(i === 50_000 ? 999 : i === 70_000 ? -999 : Math.sin(i / 1000));
    }
    v[80_000] = NaN;
    const thin = decimate({ t, v }, 0, 100_000, 500);
    expect(thin.t.length).toBeLessThanOrEqual(2000);
    expect(Math.max(...thin.v.filter((x) => !Number.isNaN(x)))).toBe(999);
    expect(Math.min(...thin.v.filter((x) => !Number.isNaN(x)))).toBe(-999);
    for (let i = 1; i < thin.t.length; i++) expect(thin.t[i]).toBeGreaterThan(thin.t[i - 1]);
  });

  it('turns a crowded series into one mean per stretch, with the lowest and highest reading', () => {
    const t = Array.from({ length: 1000 }, (_, i) => i);
    const v: number[] = t.map((i) => (i % 2 ? 10 : 0));
    v[500] = 99;
    v[10] = NaN;
    const band = envelope({ t, v }, 0, 1000, 100)!;
    expect(band.t.length).toBe(100);
    expect(band.v[0]).toBe(5);
    expect(band.min[0]).toBe(0);
    expect(band.max[50]).toBe(99);
    expect(band.max[1]).toBe(10);
    for (let i = 1; i < band.t.length; i++) expect(band.t[i]).toBeGreaterThan(band.t[i - 1]);
  });

  it('leaves a series that is not crowded to the plain line, and keeps a gap', () => {
    expect(envelope({ t: [0, 10, 20], v: [1, 2, 3] }, 0, 20, 100)).toBeUndefined();
    const gap = envelope({ t: [0, 1, 2, 3, 4, 5, 6, 7], v: [1, 3, NaN, NaN, 5, 7, 1, 1] }, 0, 6, 3)!;
    expect(gap.v.slice(0, 3)).toEqual([2, NaN, 6]);
  });

  it('leaves short series alone', () => {
    const s = { t: [0, 10, 20], v: [1, 2, 3] };
    expect(decimate(s, 0, 20, 500)).toEqual({ t: [0, 10, 20], v: [1, 2, 3] });
  });

  it('keeps min and max aligned with t when thinning', () => {
    const t: number[] = [];
    const v: number[] = [];
    const min: number[] = [];
    const max: number[] = [];
    for (let i = 0; i < 10_000; i++) {
      t.push(i);
      v.push(i);
      min.push(i - 1);
      max.push(i + 1);
    }
    max[150] = 1000; // a peak at a point thinning drops
    const thin = decimate({ t, v, min, max }, 0, 10_000, 100, true);
    expect(thin.t.length).toBeLessThan(t.length);
    // Each kept point carries its column's lowest min and highest max.
    const column = (time: number) => Math.floor(time / 100) * 100;
    expect(thin.min).toEqual(thin.t.map((time) => column(time) - 1));
    expect(thin.max).toEqual(thin.t.map((time) => (column(time) === 100 ? 1000 : column(time) + 100)));
    // Without the band, nothing extra is built.
    expect(Object.keys(decimate({ t, v, min, max }, 0, 10_000, 100))).toEqual(['t', 'v']);
    const short = decimate({ t: [0, 10, 20], v: [1, 2, 3], min: [0, 1, 2], max: [2, 3, 4] }, 0, 20, 500, true);
    expect(short).toEqual({ t: [0, 10, 20], v: [1, 2, 3], min: [0, 1, 2], max: [2, 3, 4] });
    expect(Object.keys(decimate({ t: [0, 10], v: [1, 2] }, 0, 10, 500))).toEqual(['t', 'v']);
  });

  it('keeps min and max when holding a value, and adds none for a series without them', () => {
    const held = holdValues({ t: [0, 1, 2, 100, 101], v: [5, 5.1, 5, 50, 51], min: [4, 4, 4, 40, 41], max: [6, 6, 6, 60, 61] }, 10);
    expect(held).toEqual({ t: [0, 1, 2, 95, 100, 101], v: [5, 5.1, 5, 5, 50, 51], min: [4, 4, 4, 4, 40, 41], max: [6, 6, 6, 6, 60, 61] });
    expect(Object.keys(holdValues({ t: [0, 100], v: [5, 50] }, 10))).toEqual(['t', 'v']);
  });

  it('holds a value flat until a late change', () => {
    const held = holdValues({ t: [0, 1, 2, 100, 101], v: [5, 5.1, 5, 50, 51] }, 10);
    expect(held).toEqual({ t: [0, 1, 2, 95, 100, 101], v: [5, 5.1, 5, 5, 50, 51] });
    // Evenly spaced readings, however far apart, stay a curve.
    const even = { t: [0, 900, 1800, 2700], v: [1, 2, 3, 4] };
    expect(holdValues(even, 10)).toEqual(even);
    // Not after a gap, and not before `from` (statistics buckets).
    expect(holdValues({ t: [0, 100], v: [NaN, 50] }, 10)).toEqual({ t: [0, 100], v: [NaN, 50] });
    expect(holdValues({ t: [0, 100], v: [5, 50] }, 10, 200)).toEqual({ t: [0, 100], v: [5, 50] });
  });
});

describe('history replies', () => {
  it('clamps the first state to the window start and turns text into gaps', () => {
    const start = 1_000_000;
    const parsed = parseHistory(
      {
        'sensor.a': [
          { s: '20.5', lu: 900, lc: 800 },
          { s: 'unavailable', lu: 1100 },
          { s: '21', lu: 1200 },
          { s: '22', lu: 1200 },
        ],
      },
      ['sensor.a', 'sensor.missing'],
      start,
    );
    expect(parsed.get('sensor.a')).toEqual({ t: [start, 1_100_000, 1_200_000], v: [20.5, NaN, 22] });
    expect(parsed.get('sensor.missing')).toEqual({ t: [], v: [] });
  });
});

/** A connection that answers like Home Assistant, from fixed data. */
function fakeHass(log: Record<string, unknown>[]): HomeAssistant {
  return {
    states: {
      'sensor.temp': { entity_id: 'sensor.temp', state: '21', attributes: { unit_of_measurement: '°C' }, last_changed: '', last_updated: '' },
      'sensor.text': { entity_id: 'sensor.text', state: 'on', attributes: {}, last_changed: '', last_updated: '' },
    },
    locale: { language: 'en' },
    connection: { subscribeMessage: async () => () => undefined },
    callWS: async <T,>(msg: Record<string, unknown>) => {
      log.push(msg);
      if (msg.type === 'recorder/get_statistics_metadata') {
        return [{ statistic_id: 'sensor.temp', has_mean: true, statistics_unit_of_measurement: '°C' }] as T;
      }
      if (msg.type === 'recorder/statistics_during_period') {
        const start = Date.parse(String(msg.start_time));
        const rows = [0, 1, 2].map((i) => ({ start: start + i * HOUR, end: start + (i + 1) * HOUR, mean: 20 + i, min: 19 + i, max: 21 + i }));
        return { 'sensor.temp': rows } as T;
      }
      if (msg.type === 'history/history_during_period') {
        const start = Date.parse(String(msg.start_time)) / 1000;
        const out: Record<string, unknown[]> = {};
        for (const id of msg.entity_ids as string[]) {
          if (id === 'sensor.temp' || id === 'sensor.text') out[id] = [{ s: id === 'sensor.temp' ? '25' : 'on', lu: start }];
        }
        return out as T;
      }
      throw new Error('unexpected');
    },
  };
}

const row = (entity: string, index = 0): EntityConfig => ({
  ...normalizeConfig({ entities: [entity] }).entities[0],
  index,
  key: `${index}:${entity}`,
});

describe('loading a window', () => {
  it('raw history for a short window, in one request', async () => {
    const log: Record<string, unknown>[] = [];
    const data = await loadWindow({
      hass: fakeHass(log),
      entityIds: ['sensor.temp', 'sensor.temp'],
      window: { start: NOW - 6 * HOUR, end: NOW },
      now: NOW,
      settings,
      meta: new MetaCache(),
    });
    expect(data.resolution).toBe('raw');
    expect(log.map((m) => m.type)).toEqual(['history/history_during_period']);
    expect((log[0].entity_ids as string[]).length).toBe(1);
    expect(seriesFor(row('sensor.temp'), data).v).toEqual([25]);
  });

  it('statistics plus the recent raw tail for a long window', async () => {
    const log: Record<string, unknown>[] = [];
    const window = { start: NOW - 3 * HOUR - 5 * 60_000, end: NOW };
    const data = await loadWindow({
      hass: fakeHass(log),
      entityIds: ['sensor.temp', 'sensor.text'],
      window,
      now: NOW,
      settings: { ...settings, source: 'statistics', fiveMinuteMaxDays: 0.0001 },
      meta: new MetaCache(),
    });
    expect(data.resolution).toBe('hour');
    const temp = seriesFor(row('sensor.temp'), data);
    expect(temp.v.slice(0, 3)).toEqual([20, 21, 22]);
    expect(temp.min?.slice(0, 3)).toEqual([19, 20, 21]);
    // The raw tail starts where the last bucket ends.
    expect(temp.t[3]).toBe(window.start + 3 * HOUR);
    expect(rawFrom(row('sensor.temp'), data)).toBe(window.start + 2 * HOUR + 1);
    // An entity without statistics falls back to raw history.
    expect(seriesFor(row('sensor.text', 1), data).t.length).toBe(1);
  });

  it('the card-wide statistic applies where it fits; an entity\'s own choice wins', () => {
    const columns = { t: [0, 3_600_000], mean: [20, 21], min: [18, 19], max: [24, 25], state: [NaN, NaN] };
    const meter = { t: [0, 3_600_000], mean: [NaN, NaN], min: [NaN, NaN], max: [NaN, NaN], state: [100, 104] };
    const data = {
      window: { start: 0, end: 7_200_000 },
      resolution: 'hour' as const,
      loadedAt: 0,
      entities: new Map([
        ['sensor.temp', { entityId: 'sensor.temp', raw: { t: [], v: [] }, stats: columns, meanType: true }],
        ['sensor.meter', { entityId: 'sensor.meter', raw: { t: [], v: [] }, stats: meter, meanType: false }],
      ]),
    };
    expect(seriesFor(row('sensor.temp'), data).v).toEqual([20, 21]);
    expect(seriesFor(row('sensor.temp'), data, 'max').v).toEqual([24, 25]);
    expect(seriesFor({ ...row('sensor.temp'), statistic: 'min' }, data, 'max').v).toEqual([18, 19]);
    // Meters keep their reading whatever the card asks for.
    expect(seriesFor(row('sensor.meter', 1), data, 'max').v).toEqual([100, 104]);
  });

  it('can load a margin at the resolution of the window being looked at', async () => {
    const log: Record<string, unknown>[] = [];
    const data = await loadWindow({
      hass: fakeHass(log),
      entityIds: ['sensor.temp'],
      window: { start: NOW - 36 * HOUR, end: NOW },
      now: NOW,
      settings,
      meta: new MetaCache(),
      resolution: 'raw',
    });
    expect(data.resolution).toBe('raw');
    expect(log.map((m) => m.type)).toEqual(['history/history_during_period']);
  });

  it('asks nothing for a window entirely in the future', async () => {
    const log: Record<string, unknown>[] = [];
    const data = await loadWindow({
      hass: fakeHass(log),
      entityIds: ['sensor.temp'],
      window: { start: NOW + HOUR, end: NOW + DAY },
      now: NOW,
      settings,
      meta: new MetaCache(),
    });
    expect(log).toEqual([]);
    expect(seriesFor(row('sensor.temp'), data).t).toEqual([]);
  });

  it('fills history the recorder no longer has from hourly statistics, and learns where it ends', async () => {
    const start = NOW - 20 * HOUR;
    const purgedUntil = NOW - 12 * HOUR;
    const log: Record<string, unknown>[] = [];
    const hass = fakeHass(log);
    hass.callWS = async <T,>(msg: Record<string, unknown>) => {
      log.push(msg);
      if (msg.type === 'history/history_during_period') {
        // The recorder purged everything before `purgedUntil`.
        return { 'sensor.temp': [{ s: '25', lu: purgedUntil / 1000 }] } as T;
      }
      if (msg.type === 'recorder/get_statistics_metadata') return [{ statistic_id: 'sensor.temp', has_mean: true }] as T;
      if (msg.type === 'recorder/statistics_during_period') {
        expect(msg.period).toBe('hour');
        const rows = [];
        for (let t = start; t < Date.parse(String(msg.end_time)); t += HOUR) rows.push({ start: t, mean: 20, min: 19, max: 21 });
        return { 'sensor.temp': rows } as T;
      }
      throw new Error('unexpected');
    };
    const meta = new MetaCache();
    const data = await loadWindow({ hass, entityIds: ['sensor.temp'], window: { start, end: NOW }, now: NOW, settings, meta });
    const series = seriesFor(row('sensor.temp'), data);
    expect(series.t[0]).toBe(start);
    expect(series.v[0]).toBe(20);
    expect(series.t[series.t.length - 1]).toBe(purgedUntil);
    expect(series.v[series.v.length - 1]).toBe(25);
    expect(series.t.every((t, i) => i === 0 || t > series.t[i - 1])).toBe(true);
    expect(meta.rawSince(NOW)).toBe(purgedUntil);
    expect(log.map((m) => m.type)).toEqual([
      'history/history_during_period',
      'recorder/get_statistics_metadata',
      'recorder/statistics_during_period',
    ]);
  });

  it('asks again from the last bucket when the statistics lag behind the guessed tail', async () => {
    const log: Record<string, unknown>[] = [];
    const hass = fakeHass(log);
    const answer = hass.callWS;
    hass.callWS = async <T,>(msg: Record<string, unknown>) => {
      if (msg.type !== 'recorder/statistics_during_period') return answer<T>(msg);
      log.push(msg);
      // Only the first hour has been compiled, so the guessed tail (the last two hours) starts too late.
      const start = Date.parse(String(msg.start_time));
      return { 'sensor.temp': [{ start, end: start + HOUR, mean: 20, min: 19, max: 21 }] } as T;
    };
    const window = { start: NOW - 3 * HOUR - 5 * 60_000, end: NOW };
    const data = await loadWindow({
      hass,
      entityIds: ['sensor.temp'],
      window,
      now: NOW,
      settings: { ...settings, source: 'statistics', fiveMinuteMaxDays: 0.0001 },
      meta: new MetaCache(),
    });
    expect(data.resolution).toBe('hour');
    const history = log.filter((m) => m.type === 'history/history_during_period');
    expect(history.map((m) => Date.parse(String(m.start_time)))).toEqual([NOW - 2 * HOUR, window.start + HOUR]);
    const temp = seriesFor(row('sensor.temp'), data);
    expect(temp.t).toEqual([window.start, window.start + HOUR]);
    expect(temp.v).toEqual([20, 25]);
  });

  it('flags entities that do not exist', async () => {
    const data = await loadWindow({
      hass: fakeHass([]),
      entityIds: ['sensor.gone'],
      window: { start: NOW - HOUR, end: NOW },
      now: NOW,
      settings,
      meta: new MetaCache(),
    });
    expect(data.entities.get('sensor.gone')?.error).toBe('not_found');
  });

  it('zooming inside loaded data needs no request', () => {
    const data = { window: { start: NOW - DAY, end: NOW }, resolution: 'raw' as const, loadedAt: NOW, entities: new Map() };
    expect(canReuse(data, { start: NOW - 6 * HOUR, end: NOW - 2 * HOUR }, NOW, settings)).toBe(true);
    expect(canReuse(data, { start: NOW - 2 * DAY, end: NOW }, NOW, settings)).toBe(false);
  });
});

describe('window cache', () => {
  const loaded = (start: number) => ({ window: { start, end: start + HOUR }, resolution: 'raw' as const, loadedAt: start, entities: new Map() });

  it('keeps the two windows read last and drops the one read longest ago', () => {
    const cache = new WindowCache(2);
    const [a, b, c] = [loaded(0), loaded(HOUR), loaded(2 * HOUR)];
    cache.set('a', a);
    cache.set('b', b);
    // Reading a leaves b as the one read longest ago.
    expect(cache.get('a')).toBe(a);
    cache.set('c', c);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(a);
    expect(cache.get('c')).toBe(c);
    cache.clear();
    expect(cache.get('a')).toBeUndefined();
  });
});

describe('background refresh', () => {
  const H = 3_600_000;
  const t0 = Date.UTC(2026, 0, 10, 0);
  const buckets = (starts: number[], values: number[]) => ({
    t: starts,
    end: starts.map((t) => t + H),
    mean: values,
    min: values,
    max: values,
    change: values.map(() => NaN),
  });
  const data = (window: { start: number; end: number }, starts: number[], values: number[], raw: Series): LoadedData => ({
    window,
    resolution: 'hour',
    loadedAt: window.start,
    entities: new Map([
      ['sensor.line', { entityId: 'sensor.line', raw, stats: { t: [t0], mean: [1], min: [1], max: [1], state: [NaN] }, meanType: true }],
    ]),
    buckets: { period: 'hour', entities: new Map([['sensor.heat', { buckets: buckets(starts, values), meanType: true }]]) },
  });

  it('starts at the period before the newest one', () => {
    const old = data({ start: t0, end: t0 + 5 * H }, [t0, t0 + H, t0 + 2 * H, t0 + 3 * H], [1, 2, 3, 4], { t: [t0 + 3 * H], v: [5] });
    expect(refreshFrom(old)).toBe(t0 + 2 * H);
  });

  it('starts earlier when a line\'s raw tail does', () => {
    const old = data({ start: t0, end: t0 + 5 * H }, [t0, t0 + H, t0 + 2 * H, t0 + 3 * H], [1, 2, 3, 4], { t: [t0 + H], v: [5] });
    expect(refreshFrom(old)).toBe(t0 + H);
  });

  it('keeps older periods, replaces the one in progress and adds a new one', () => {
    const window = { start: t0, end: t0 + 5 * H };
    const old = data(window, [t0, t0 + H, t0 + 2 * H, t0 + 3 * H], [1, 2, 3, 4], { t: [t0 + 2 * H, t0 + 3.5 * H], v: [5, 6] });
    const from = t0 + 2 * H;
    const fresh = data({ start: from, end: window.end }, [t0 + 2 * H, t0 + 3 * H, t0 + 4 * H], [30, 40, 50], { t: [t0 + 2 * H, t0 + 4.2 * H], v: [7, 8] });
    fresh.loadedAt = t0 + 4.2 * H;
    (fresh.entities.get('sensor.line') as EntityData).stats = { t: [], mean: [], min: [], max: [], state: [] };
    const joined = replaceTail(old, fresh, from);
    const heat = joined.buckets?.entities.get('sensor.heat')?.buckets;
    expect(heat?.t).toEqual([t0, t0 + H, t0 + 2 * H, t0 + 3 * H, t0 + 4 * H]);
    expect(heat?.mean).toEqual([1, 2, 30, 40, 50]);
    expect(heat?.end).toEqual(heat?.t.map((t) => t + H));
    const line = joined.entities.get('sensor.line') as EntityData;
    expect(line.stats?.t).toEqual([t0]);
    expect(line.raw).toEqual({ t: [t0 + 2 * H, t0 + 4.2 * H], v: [7, 8] });
    expect(joined.window).toEqual(window);
    expect(joined.loadedAt).toBe(t0 + 4.2 * H);
    expect(old.buckets?.entities.get('sensor.heat')?.buckets.mean).toEqual([1, 2, 3, 4]);
  });
});

describe('MetaCache.ensure', () => {
  const hassWith = (calls: string[][], fail = false) =>
    ({
      callWS: async (msg: { statistic_ids: string[] }) => {
        calls.push(msg.statistic_ids);
        await Promise.resolve();
        if (fail) throw new Error('Simulated failure');
        return msg.statistic_ids.map((id) => ({ statistic_id: id }));
      },
    }) as unknown as HomeAssistant;

  it('asks once for an id while another request for it is in flight', async () => {
    const calls: string[][] = [];
    const meta = new MetaCache();
    const hass = hassWith(calls);
    await Promise.all([meta.ensure(hass, ['sensor.demo_power']), meta.ensure(hass, ['sensor.demo_power', 'sensor.demo_flow'])]);
    expect(calls).toEqual([['sensor.demo_power'], ['sensor.demo_flow']]);
    expect(meta.get('sensor.demo_flow')).toBeDefined();
  });

  it('asks again after a request failed', async () => {
    const calls: string[][] = [];
    const meta = new MetaCache();
    await expect(meta.ensure(hassWith(calls, true), ['sensor.demo_power'])).rejects.toThrow();
    await meta.ensure(hassWith(calls), ['sensor.demo_power']);
    expect(calls).toEqual([['sensor.demo_power'], ['sensor.demo_power']]);
  });
});

describe('time shift of daily bars across a clock change', () => {
  const DAY = 86_400_000;
  // Every local midnight from 1 March to 15 April 2026 covers the spring change in Berlin and New York and the autumn change in Sydney.
  const days = Array.from({ length: 46 }, (_, i) => new Date(2026, 2, 1 + i).getTime());
  const loaded = (): LoadedData => ({
    window: { start: days[0], end: days[days.length - 1] },
    resolution: 'day',
    loadedAt: 0,
    entities: new Map(),
    buckets: {
      period: 'day',
      entities: new Map([
        ['sensor.demo_power', { meanType: true, buckets: { t: days, end: days.map((t) => new Date(t).setDate(new Date(t).getDate() + 1)), mean: days.map(() => 1), min: days.map(() => 1), max: days.map(() => 1), change: days.map(() => NaN) } }],
      ]),
    },
  });
  const merged = (shift: number, calendar?: boolean) => {
    const main: LoadedData = { ...loaded(), buckets: undefined };
    mergeShifted(main, loaded(), shift, calendar);
    return main.buckets?.entities.get(`sensor.demo_power@${shift}`)?.buckets as { t: number[]; end: number[] };
  };

  it('reads whether the shift was written in days or weeks', () => {
    const flag = (shift: string) => normalizeConfig({ entities: [{ entity: 'sensor.demo_power', time_shift: shift }] }).entities[0].timeShiftCalendar === true;
    expect([flag('-7d'), flag('+1w'), flag('-24h'), flag('-30m')]).toEqual([true, true, false, false]);
    // String(undefined) ends in d.
    expect(normalizeConfig({ entities: [{ entity: 'sensor.demo_power' }] }).entities[0].timeShiftCalendar).toBeUndefined();
  });

  it('moves day buckets by calendar days, so each lands on local midnight', () => {
    const bars = merged(-7 * DAY, true);
    const expected = days.map((t) => new Date(new Date(t).setDate(new Date(t).getDate() + 7)).getTime());
    expect(bars.t).toEqual(expected);
    expect(bars.t.every((t) => new Date(t).getHours() === 0)).toBe(true);
    expect(bars.end.every((t) => new Date(t).getHours() === 0)).toBe(true);
  });

  it('moves the same rows by fixed hours when the shift is in hours', () => {
    expect(merged(-48 * 3_600_000).t).toEqual(days.map((t) => t + 2 * DAY));
  });

  it('moves 15-minute buckets by calendar days too, keeping their clock time', () => {
    // Noon a week before the spring change in New York, Berlin and the autumn change in Sydney.
    const noons = [new Date(2026, 2, 1, 12), new Date(2026, 2, 22, 12), new Date(2026, 2, 29, 12)].map((d) => d.getTime());
    const t = noons.flatMap((noon) => [0, 1, 2, 3].map((k) => noon + k * 15 * 60_000));
    const entry = { meanType: true, buckets: { t, end: t.map((time) => time + 15 * 60_000), mean: t.map(() => 1), min: t.map(() => 1), max: t.map(() => 1), change: t.map(() => NaN) } };
    const quarterHours: LoadedData = { ...loaded(), buckets: { period: '15minute', entities: new Map([['sensor.demo_power', entry]]) } };
    const main: LoadedData = { ...loaded(), buckets: undefined };
    mergeShifted(main, quarterHours, -7 * DAY, true);
    const moved = main.buckets?.entities.get('sensor.demo_power@-604800000')?.buckets as { t: number[]; end: number[] };
    const week = (time: number) => new Date(time).setDate(new Date(time).getDate() + 7);
    expect(moved.t).toEqual(t.map(week));
    expect(moved.end).toEqual(t.map((time) => week(time + 15 * 60_000)));
  });
});

describe("loading a moving average's span before the window", () => {
  type Msg = Record<string, unknown>;
  const history = (log: Msg[]) =>
    log.filter((m) => m.type === 'history/history_during_period').map((m) => [m.entity_ids, Date.parse(String(m.start_time))]);
  const input = (log: Msg[], window: { start: number; end: number }, entityIds: string[], textIds: string[] = []) => ({
    hass: fakeHass(log),
    entityIds,
    textIds,
    window,
    now: NOW,
    settings,
    meta: new MetaCache(),
  });

  it('loads the averaged line from its span earlier, the rest from the window start', async () => {
    const log: Msg[] = [];
    const window = { start: NOW - 6 * HOUR, end: NOW };
    const data = await loadWithLead(input(log, window, ['sensor.temp'], ['sensor.text']), new Set(['sensor.temp']), 2 * HOUR);
    expect(history(log)).toHaveLength(2);
    expect(history(log)).toContainEqual([['sensor.temp'], window.start - 2 * HOUR]);
    expect(history(log)).toContainEqual([['sensor.text'], window.start]);
    expect(data.window).toEqual(window);
    expect(seriesFor(row('sensor.temp'), data).t[0]).toBe(window.start - 2 * HOUR);
    expect(seriesFor(row('sensor.text', 1), data).s).toEqual(['on']);
  });

  it("keeps the window's resolution when the longer span would get another", async () => {
    const log: Msg[] = [];
    // 20 hours is raw history; 32 would be 5-minute statistics.
    const window = { start: NOW - 20 * HOUR, end: NOW };
    const data = await loadWithLead(input(log, window, ['sensor.temp']), new Set(['sensor.temp']), 12 * HOUR);
    expect(data.resolution).toBe('raw');
    expect(log.some((m) => m.type === 'recorder/statistics_during_period')).toBe(false);
    expect(history(log)).toEqual([[['sensor.temp'], window.start - 12 * HOUR]]);
  });

  it('keeps the state text of an entity also drawn as a strip, in one request', async () => {
    const log: Msg[] = [];
    const window = { start: NOW - 6 * HOUR, end: NOW };
    const data = await loadWithLead(input(log, window, ['sensor.text'], ['sensor.text']), new Set(['sensor.text']), HOUR);
    expect(history(log)).toEqual([[['sensor.text'], window.start - HOUR]]);
    expect(data.entities.get('sensor.text')?.raw.s).toEqual(['on']);
  });

  it('loads attribute histories early too', async () => {
    const log: Msg[] = [];
    const window = { start: NOW - 6 * HOUR, end: NOW };
    const data = await loadWithLead(
      { ...input(log, window, []), attributeHistory: [{ id: 'sensor.temp', name: 'target' }] },
      new Set(['sensor.temp|target']),
      HOUR,
    );
    expect(history(log)).toEqual([[['sensor.temp'], window.start - HOUR]]);
    expect(data.attributes?.has('sensor.temp|target')).toBe(true);
  });

  it('makes no extra request without an averaged row or a span', async () => {
    const window = { start: NOW - 6 * HOUR, end: NOW };
    for (const [early, lead] of [[new Set<string>(), HOUR], [new Set(['sensor.temp']), 0]] as const) {
      const log: Msg[] = [];
      await loadWithLead(input(log, window, ['sensor.temp']), early, lead);
      expect(history(log)).toEqual([[['sensor.temp'], window.start]]);
    }
  });
});
