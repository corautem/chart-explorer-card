import { describe, expect, it } from 'vitest';
import { normalizeConfig, unknownKeys } from '../src/config';
import { extendAverage } from '../src/data/series';
import type { Series } from '../src/data/types';

const H = 3_600_000;
const series = (t: number[], v: number[]): Series => ({ t: [...t], v: [...v] });
const avg = (s: Series, span = H) => extendAverage(s, span);

describe('extendAverage', () => {
  it('weights a held value by the time it held, not per sample', () => {
    // 0 for 50 minutes, then 60 for 10 minutes: (0 * 50 + 60 * 10) / 60 = 10 at the end.
    const out = avg(series([0, 50 * 60_000, H], [0, 60, 60]));
    expect(out.v[2]).toBeCloseTo(10, 9);
    expect(out.t).toEqual([0, 50 * 60_000, H]);
  });

  it('leaves a gap out of the average instead of counting it as zero', () => {
    const NaNv = Number.NaN;
    // 10 for 20 min, unavailable for 20 min, 30 for 20 min: the average at the end is (10 * 20 + 30 * 20) / 40 = 20 over the valid part.
    const out = avg(series([0, 20 * 60_000, 40 * 60_000, H], [10, NaNv, 30, 30]));
    expect(out.v[3]).toBeCloseTo(20, 9);
    expect(Number.isNaN(out.v[1])).toBe(true);
    // The first point after the gap has no valid time in its window beyond the gap: it is its own value.
    expect(out.v[2]).toBeCloseTo(10, 9);
  });

  it('forgets what is older than the length', () => {
    const out = avg(series([0, 2 * H, 3 * H], [100, 10, 10]), H);
    expect(out.v[1]).toBeCloseTo(100, 9);
    expect(out.v[2]).toBeCloseTo(10, 9);
  });

  it('gives the same result when points are appended as when it is computed whole', () => {
    const whole = series([], []);
    const grown = series([], []);
    let cache = extendAverage(grown, 30 * 60_000);
    for (let i = 0; i < 200; i++) {
      const time = i * 7 * 60_000 + (i % 5) * 1000;
      const value = i % 17 === 0 ? Number.NaN : Math.sin(i / 5) * 20;
      whole.t.push(time);
      whole.v.push(value);
      grown.t.push(time);
      grown.v.push(value);
      cache = extendAverage(grown, 30 * 60_000, cache);
    }
    const fresh = extendAverage(whole, 30 * 60_000);
    expect(cache.v.length).toBe(fresh.v.length);
    fresh.v.forEach((value, i) => (Number.isNaN(value) ? expect(Number.isNaN(cache.v[i])).toBe(true) : expect(cache.v[i]).toBeCloseTo(value, 9)));
  });

  it('only does the new points when extended', () => {
    const s = series([0, 10, 20], [1, 2, 3]);
    const first = extendAverage(s, H);
    s.t.push(30);
    s.v.push(4);
    const second = extendAverage(s, H, first);
    expect(second).toBe(first);
    expect(second.n).toBe(4);
  });

  it('starts again when the series was trimmed or its last value replaced', () => {
    const s = series([0, 10, 20], [1, 2, 3]);
    const first = extendAverage(s, H);
    s.t.shift();
    s.v.shift();
    expect(extendAverage(s, H, first).t).toEqual([10, 20]);
    const s2 = series([0, 10, 20], [1, 2, 3]);
    const c2 = extendAverage(s2, H);
    s2.v[2] = 9;
    expect(extendAverage(s2, H, c2).v[2]).toBeCloseTo(extendAverage(s2, H).v[2], 12);
  });
});

describe('average_over', () => {
  const row = (extra: object) => normalizeConfig({ entities: [{ entity: 'sensor.demo_power', ...extra }] } as never).entities[0];

  it('is off unless set', () => {
    expect(row({}).averageOver).toBeUndefined();
  });

  it('reads the length in milliseconds', () => {
    expect(row({ average_over: '1h' }).averageOver).toBe(H);
    expect(row({ average_over: '30min' }).averageOver).toBe(30 * 60_000);
    expect(row({ average_over: '30m' }).averageOver).toBe(30 * 60_000);
    expect(row({ average_over: '1d' }).averageOver).toBe(24 * H);
  });

  it('refuses a bad length in plain words', () => {
    for (const bad of ['soon', '-1h', '0h', '1 fortnight']) {
      expect(() => row({ average_over: bad })).toThrow(/average_over must be a length such as 1h, 30min or 1d/);
    }
  });

  it('is a known entity option', () => {
    expect(unknownKeys({ entities: [{ entity: 'sensor.demo_power', average_over: '1h' }] })).toEqual([]);
  });
});
