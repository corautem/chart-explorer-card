import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/config';
import type { HassEntity, HomeAssistant } from '../src/ha-types';
import { hasTextStates, kindSettled, rowKind, textStatesInHistory } from '../src/rows';
import { isOnState, stateColor } from '../src/chart/states';
import { mainState, periodStates, stateDurations, stateTotal, stretchAt, timelineSegments } from '../src/chart/timeline';
import { placeBars, stripNames, thresholdGradient, thresholdPatch, timelineHeight, type PlotInput, type PlotSeries } from '../src/chart/timeseries';
import { pickSide, scaleSides } from '../src/units';
import type { ScaleSide } from '../src/config';
import { heatColor } from '../src/chart/heatmap';
import { inkOn, readableColor, seriesColor } from '../src/chart/theme';
import {
  accumulators,
  addRaw,
  addRow,
  bucketAt,
  bucketPeriodFor,
  finish,
  loadBuckets,
  periodEdges,
  windowValue,
} from '../src/data/buckets';
import { MetaCache } from '../src/data/loader';
import { appendPoint, stateAt, trimBefore } from '../src/data/series';
import { parseHistory } from '../src/data/history';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const entity = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({
  entity_id,
  state,
  attributes,
  last_changed: '',
  last_updated: '',
});

describe('row kinds', () => {
  it('finds entities whose states are words', () => {
    expect(hasTextStates(entity('binary_sensor.demo_door', 'off'))).toBe(true);
    expect(hasTextStates(entity('climate.demo_room', 'heat'))).toBe(true);
    expect(hasTextStates(entity('sensor.demo_status', 'standby'))).toBe(true);
    expect(hasTextStates(entity('sensor.demo_mode', '3', { device_class: 'enum', options: ['1', '3'] }))).toBe(true);
    expect(hasTextStates(entity('sensor.demo_temperature', '21.5', { unit_of_measurement: '°C' }))).toBe(false);
    expect(hasTextStates(entity('sensor.demo_count', '7'))).toBe(false);
    // An unavailable number stays a line; without a unit the state alone cannot tell, so the history decides.
    expect(hasTextStates(entity('sensor.demo_power', 'unavailable', { unit_of_measurement: 'W' }))).toBe(false);
    expect(hasTextStates(entity('sensor.demo_unknown', 'unknown'))).toBe(false);
    expect(hasTextStates(undefined)).toBe(false);
  });

  it('judges a sensor that is unknown right now by its recorded states', () => {
    const unknown = entity('sensor.demo_status', 'unknown');
    expect(textStatesInHistory(['unknown', 'standby', 'heating'])).toBe(true);
    expect(textStatesInHistory(['unavailable', '12', '13.5'])).toBe(false);
    expect(textStatesInHistory(['unknown', ''])).toBeUndefined();
    // Before the history has loaded: a strip, so the words load, and not settled yet.
    expect(rowKind('auto', 'line', unknown)).toBe('timeline');
    expect(kindSettled('auto', unknown)).toBe(false);
    expect(rowKind('auto', 'line', unknown, ['standby', 'unknown'])).toBe('timeline');
    expect(rowKind('auto', 'bar', unknown, ['3', 'unknown'])).toBe('bar');
    expect(kindSettled('auto', unknown, ['3'])).toBe(true);
    expect(kindSettled('line', unknown)).toBe(true);
    // A unit settles it at once, unavailable or not.
    expect(kindSettled('auto', entity('sensor.demo_power', 'unavailable', { unit_of_measurement: 'W' }))).toBe(true);
  });

  it('lets the row choose, and draws numbers as bars in a bar chart', () => {
    const status = entity('sensor.demo_status', 'standby');
    const power = entity('sensor.demo_power', '120', { unit_of_measurement: 'W' });
    expect(rowKind('auto', 'line', status)).toBe('timeline');
    expect(rowKind('auto', 'bar', power)).toBe('bar');
    expect(rowKind('auto', 'line', power)).toBe('line');
    expect(rowKind('band', 'line', status)).toBe('band');
    expect(rowKind('line', 'bar', power)).toBe('line');
  });
});

describe('state colours', () => {
  const context = { overrides: {}, entityColor: '#123456', neutral: 'grey', dark: false };

  it('keeps one colour per state wherever it is drawn', () => {
    expect(stateColor('heating', context)).toBe(stateColor('heating', { ...context, overrides: { standby: '#000000' } }));
    expect(stateColor('on', context)).toBe('#123456');
    expect(stateColor('standby', context)).toBe('grey');
    expect(stateColor('Off', context)).toBe('grey');
    expect(stateColor('unavailable', context)).toBeUndefined();
    expect(stateColor('unknown', context)).toBeUndefined();
    expect(stateColor('heating', { ...context, overrides: { heating: '#ff0000' } })).toBe('#ff0000');
    // Unavailable is striped unless it gets a colour; standby can leave the grey.
    expect(stateColor('unavailable', { ...context, overrides: { unavailable: '#000000' } })).toBe('#000000');
    expect(stateColor('standby', { ...context, overrides: { standby: '#3987e5' } })).toBe('#3987e5');
  });

  it('lets a key with * colour every state that fits it', () => {
    const color = (state: string, overrides: Record<string, string>) => stateColor(state, { ...context, overrides });
    // * at the end, the start, the middle, several times, doubled and alone.
    expect(color('Heat 18.0°', { 'Heat*': 'red' })).toBe('red');
    expect(color('Heat', { 'Heat*': 'red' })).toBe('red');
    expect(color('Eco Heat', { '*Heat': 'red' })).toBe('red');
    expect(color('Heat Comfort/Heating, 22.5°', { 'Heat*Heating*°': 'red' })).toBe('red');
    expect(color('Heat Comfort/Idle, 22.5°', { 'Heat*Heating*°': 'red' })).toBe(color('Heat Comfort/Idle, 22.5°', {}));
    expect(color('abc', { 'a**c': 'red' })).toBe('red');
    expect(color('anything', { '*': 'red' })).toBe('red');
    // Each part needs its own characters: "aba" has one a too few for a*a*a, and "ab" none left for the second ab.
    expect(color('aba', { 'a*a*a': 'red' })).toBe(color('aba', {}));
    expect(color('ab', { 'ab*ab': 'red' })).toBe(color('ab', {}));
    expect(color('Cool 18.0°', { 'Heat*': 'red' })).toBe(color('Cool 18.0°', {}));
    // The exact key wins, then the key with the most characters besides *, whatever the order; a tie goes to the first.
    const both = { 'Heat*': 'red', 'Heat Eco*': 'blue', 'Heat Eco/Idle, 18.0°': 'green' };
    expect(color('Heat Eco/Idle, 18.0°', both)).toBe('green');
    expect(color('Heat Eco/Idle, 19.0°', both)).toBe('blue');
    expect(color('Heat Eco/Idle, 19.0°', { 'Heat Eco*': 'blue', 'Heat*': 'red' })).toBe('blue');
    expect(color('Heat 24.0°', both)).toBe('red');
    expect(color('ab', { 'a*': 'red', '*b': 'blue' })).toBe('red');
    // Capitals are ignored unless the key is written exactly as the state.
    expect(color('Heat 18.0°', { 'heat*': 'red' })).toBe('red');
    expect(color('Standby', { standby: 'red' })).toBe('red');
    expect(color('Standby', { standby: 'red', Standby: 'blue' })).toBe('blue');
    // A key with * also colours on and the quiet states; unavailable and unknown take only their own key.
    expect(color('on', { 'o*': 'red' })).toBe('red');
    expect(color('off', { 'o*': 'red' })).toBe('red');
    expect(color('unavailable', { '*': 'red' })).toBeUndefined();
    expect(color('unknown', { 'un*': 'red' })).toBeUndefined();
    expect(color('unavailable', { '*': 'red', unavailable: 'black' })).toBe('black');
    // A state named like a built-in property takes no colour from it, and an empty colour is no colour.
    expect(color('constructor', {})).toBe(color('constructor', { other: 'red' }));
    expect(color('Heat 1', { 'Heat*': '' })).toBe(color('Heat 1', {}));
    // A * in the state itself is plain text.
    expect(color('a*b', { 'a*b': 'red' })).toBe('red');
    expect(color('a*b', { 'a\\*b': 'red' })).toBe(color('a*b', {}));
  });

  it('gives listed options the palette in order, skipping quiet ones', () => {
    const options = ['off', 'low', 'high'];
    expect(stateColor('low', { ...context, options })).toBe(seriesColor(0, false).color);
    expect(stateColor('high', { ...context, options })).toBe(seriesColor(1, false).color);
  });

  it('shades bands for on states, or for the states listed', () => {
    const row = normalizeConfig({ entities: ['binary_sensor.a'] }).entities[0];
    expect(isOnState(row, 'on')).toBe(true);
    expect(isOnState(row, 'idle')).toBe(false);
    expect(isOnState(row, 'unavailable')).toBe(false);
    const listed = normalizeConfig({ entities: [{ entity: 'sensor.a', on_states: ['defrost'] }] }).entities[0];
    expect(isOnState(listed, 'defrost')).toBe(true);
    expect(isOnState(listed, 'heating')).toBe(false);
  });
});

describe('state series', () => {
  it('keeps the state text from history and live states', () => {
    const parsed = parseHistory(
      { 'sensor.a': [{ s: 'standby', lu: 100 }, { s: 'heating', lu: 200 }] },
      ['sensor.a', 'sensor.b'],
      0,
      new Set(['sensor.a']),
    );
    const series = parsed.get('sensor.a')!;
    expect(series.s).toEqual(['standby', 'heating']);
    expect(parsed.get('sensor.b')!.s).toBeUndefined();
    expect(appendPoint(series, 300_000, NaN, 'heating')).toBe(false);
    expect(appendPoint(series, 300_000, NaN, 'defrost')).toBe(true);
    expect(stateAt(series, 250_000)).toBe('heating');
    trimBefore(series, 250_000);
    expect(series.s).toEqual(['heating', 'defrost']);
  });
});

describe('timeline', () => {
  const series = { t: [0, 10, 20, 30, 31, 32, 60], v: [], s: ['a', 'a', 'b', 'c', 'b', 'c', 'a'] };

  it('merges repeats and clips to the window', () => {
    expect(timelineSegments(series, 5, 25, 0)).toEqual([
      { start: 5, end: 20, state: 'a' },
      { start: 20, end: 25, state: 'b' },
    ]);
  });

  it('pools stretches shorter than a pixel into the state that held longest', () => {
    const segments = timelineSegments(series, 0, 70, 5);
    expect(segments).toEqual([
      { start: 0, end: 20, state: 'a' },
      { start: 20, end: 30, state: 'b' },
      { start: 30, end: 60, state: 'c' },
      { start: 60, end: 70, state: 'a' },
    ]);
  });

  it('finds the stretch of the state at a moment', () => {
    expect(stretchAt(series, 15)).toEqual({ start: 0, end: 20, first: true });
    expect(stretchAt(series, 25)).toEqual({ start: 20, end: 30, first: false });
    expect(stretchAt(series, 65)).toEqual({ start: 60, end: undefined, first: false });
    expect(stretchAt(series, -1)).toBeUndefined();
  });

  it('adds up the time in chosen states and counts their stretches', () => {
    expect(stateTotal(series, 0, 70, (s) => s === 'b')).toEqual({ time: 11, count: 2, seen: ['b'] });
    // b and c follow each other from 20 to 60: one stretch.
    expect(stateTotal(series, 0, 70, (s) => s === 'b' || s === 'c')).toEqual({ time: 40, count: 1, seen: ['b', 'c'] });
    expect(stateTotal(series, 5, 25, (s) => s === 'a')).toEqual({ time: 15, count: 1, seen: ['a'] });
    expect(stateTotal(series, 0, 70, (s) => s === 'z')).toEqual({ time: 0, count: 0, seen: [] });
  });

  it('adds up the time in each state', () => {
    const totals = stateDurations(series, 0, 70);
    expect(totals.get('a')).toBe(30);
    expect(totals.get('b')).toBe(11);
    expect(totals.get('c')).toBe(29);
  });

  it('sizes the strips', () => {
    expect(timelineHeight(0, 22, true)).toBe(0);
    expect(timelineHeight(2, 22, true)).toBe(2 * (22 + 4 + 15));
    expect(timelineHeight(2, 22, false)).toBe(2 * (22 + 4));
  });
  it('hides the strip names when timeline_names is off or every strip has show_name off', () => {
    expect(stripNames(true, [{ showName: true }, { showName: false }])).toBe(true);
    expect(stripNames(true, [{ showName: false }])).toBe(false);
    expect(stripNames(false, [{ showName: true }])).toBe(false);
  });
});

describe('scale sides', () => {
  const sides = (ids: string[], set: Record<string, ScaleSide> = {}) => scaleSides(ids, (id) => set[id]);
  it('puts the first unit on the right, the second on the left, and leaves the other scales without numbers', () => {
    expect(sides(['left', 'right', 'unit:%', 'battery'])).toEqual(['right', 'left', 'none', 'none']);
  });
  it('gives a side picked by hand to its scale, taking it from the scale that has it by default', () => {
    expect(sides(['left', 'right', 'unit:%'], { 'unit:%': 'left' })).toEqual(['right', 'none', 'left']);
    expect(sides(['left', 'right'], { left: 'left', right: 'right' })).toEqual(['left', 'right']);
    expect(sides(['left', 'right'], { left: 'left' })).toEqual(['left', 'none']);
    expect(sides(['left', 'right'], { right: 'none' })).toEqual(['right', 'none']);
  });
  it('keeps a side for the first of two scales picked for it', () => {
    expect(sides(['left', 'unit:%', 'unit:V'], { 'unit:%': 'left', 'unit:V': 'left' })).toEqual(['right', 'left', 'none']);
  });
  // Picking a unit for a side, as the editor does, then reading the sides back as the card does.
  const pick = (ids: string[], set: Record<string, ScaleSide>, side: 'left' | 'right', chosen: string) => {
    const written = pickSide(ids, sides(ids, set), side, chosen);
    return { written, shown: scaleSides(ids, (id) => written[ids.indexOf(id)]) };
  };
  it('swaps the two sides when the other side\'s unit is picked', () => {
    expect(pick(['left', 'right'], {}, 'right', 'right')).toEqual({ written: ['left', 'right'], shown: ['left', 'right'] });
  });
  it('takes a side from its scale for a unit that had no numbers', () => {
    expect(pick(['left', 'right', 'unit:V'], {}, 'left', 'unit:V')).toEqual({ written: [undefined, 'none', 'left'], shown: ['right', 'none', 'left'] });
  });
  it('leaves a side empty when None is picked, and writes nothing once all are back to default', () => {
    expect(pick(['left', 'right'], {}, 'right', 'none')).toEqual({ written: ['none', undefined], shown: ['none', 'left'] });
    expect(pick(['left', 'right'], { left: 'none' }, 'right', 'left').written).toEqual([undefined, undefined]);
    expect(pick(['left', 'right'], { left: 'left', right: 'right' }, 'right', 'left').written).toEqual([undefined, undefined]);
  });
});

describe('bars', () => {
  const day = (n: number) => n * DAY;
  const a = { t: [day(0), day(1)], end: [day(1), day(2)], v: [4, -2] };
  const b = { t: [day(0), day(1)], end: [day(1), day(2)], v: [1, NaN] };

  it('stand side by side within their period', () => {
    const [first, second] = placeBars([a, b], false);
    expect(first[0]).toEqual({ start: day(0) + 0.1 * DAY, end: day(0) + 0.5 * DAY, low: 0, high: 4 });
    expect(second[0]).toEqual({ start: day(0) + 0.5 * DAY, end: day(0) + 0.9 * DAY, low: 0, high: 1 });
    expect(first[1]).toMatchObject({ low: -2, high: 0 });
    expect(second).toHaveLength(1);
  });

  it('stack, rises upwards and drops downwards', () => {
    const [first, second] = placeBars([a, { ...a, v: [1, -3] }], true);
    expect(first[0]).toMatchObject({ low: 0, high: 4 });
    expect(second[0]).toMatchObject({ low: 4, high: 5 });
    expect(first[1]).toMatchObject({ low: 0, high: -2 });
    expect(second[1]).toMatchObject({ low: -2, high: -5 });
  });
});

describe('periods', () => {
  it('picks the bar length from the window', () => {
    const w = (days: number) => ({ start: 0, end: days * DAY });
    expect(bucketPeriodFor(w(1), 'auto')).toBe('hour');
    expect(bucketPeriodFor(w(7), 'auto')).toBe('day');
    expect(bucketPeriodFor(w(90), 'auto')).toBe('week');
    expect(bucketPeriodFor(w(365), 'auto')).toBe('month');
    expect(bucketPeriodFor(w(365), 'day')).toBe('day');
  });

  it('steps through local hours across both clock changes', () => {
    // Clock changes in 2026: Europe 29 Mar and 25 Oct, United States 8 Mar and 1 Nov, Sydney 5 Apr and 4 Oct.
    const days = [[2, 29], [9, 25], [2, 8], [10, 1], [3, 5], [9, 4]].map(([month, date]) => new Date(2026, month, date));
    for (const day of days) {
      const start = day.getTime();
      const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
      const edges = periodEdges(start, end, 'hour', 1);
      for (let i = 1; i < edges.length; i++) expect(edges[i]).toBeGreaterThan(edges[i - 1]);
      for (const edge of edges) expect(new Date(edge).getMinutes()).toBe(0);
      expect(edges[edges.length - 1]).toBe(end);
      expect(edges.length - 1).toBe(Math.round((end - start) / HOUR));
    }
  });

  it('follows the week start and calendar months', () => {
    const wednesday = new Date(2026, 9, 28, 15).getTime();
    expect(new Date(periodEdges(wednesday, wednesday + 1, 'week', 1)[0]).getDay()).toBe(1);
    expect(new Date(periodEdges(wednesday, wednesday + 1, 'week', 0)[0]).getDay()).toBe(0);
    const months = periodEdges(new Date(2026, 0, 15).getTime(), new Date(2026, 3, 2).getTime(), 'month', 1);
    expect(months.map((ms) => new Date(ms).getMonth())).toEqual([0, 1, 2, 3, 4]);
    expect(months.every((ms) => new Date(ms).getDate() === 1)).toBe(true);
  });

  it('weighs held values by time and counts meter rises, resets included', () => {
    const edges = [0, HOUR, 2 * HOUR];
    const accs = accumulators(2);
    // 10 for 30 minutes, 20 for 60 minutes (half in each hour), then a reset to 2.
    addRaw(accs, edges, { t: [0, 30 * MINUTE, 90 * MINUTE], v: [10, 20, 2] }, 0, 2 * HOUR);
    const buckets = finish(accs, edges);
    expect(buckets.mean[0]).toBeCloseTo(15);
    expect(buckets.mean[1]).toBeCloseTo(11);
    expect(buckets.change).toEqual([10, 2]);
    expect([buckets.min[0], buckets.max[0]]).toEqual([10, 20]);
    // A meter that may go down counts the drop.
    const both = accumulators(2);
    addRaw(both, edges, { t: [0, 30 * MINUTE, 90 * MINUTE], v: [10, 20, 2] }, 0, 2 * HOUR, false);
    expect(finish(both, edges).change).toEqual([10, -18]);
  });

  it('counts a value held from before the first period from where that period starts', () => {
    // A background refresh loads periods from 1:00 with raw history from 0:00.
    const edges = [HOUR, 2 * HOUR];
    const accs = accumulators(1);
    addRaw(accs, edges, { t: [0, 90 * MINUTE], v: [10, 20] }, 0, 2 * HOUR);
    const buckets = finish(accs, edges);
    expect(buckets.mean[0]).toBeCloseTo(15);
    expect(buckets.change[0]).toBe(10);
  });

  it('places month rows built in another zone in the month that holds most of them', () => {
    const edges = periodEdges(new Date(2026, 0, 1).getTime(), new Date(2026, 2, 1).getTime() - 1, 'month', 1);
    expect(edges).toHaveLength(3);
    for (const offset of [-5 * HOUR, 5 * HOUR]) {
      const accs = accumulators(2);
      const starts = edges.map((edge) => edge + offset);
      addRow(accs, edges, { start: starts[0], end: starts[1], change: 31 }, 31 * DAY);
      addRow(accs, edges, { start: starts[1], end: starts[2], change: 28 }, 31 * DAY);
      expect(finish(accs, edges).change).toEqual([31, 28]);
    }
  });

  it('places statistics rows in their period and leaves empty periods empty', () => {
    const edges = [0, DAY, 2 * DAY];
    const accs = accumulators(2);
    addRow(accs, edges, { start: 0, end: DAY, mean: 4, min: 1, max: 9, change: 3 }, DAY);
    const buckets = finish(accs, edges);
    expect([buckets.mean[0], buckets.change[0]]).toEqual([4, 3]);
    expect(Number.isNaN(buckets.mean[1]) && Number.isNaN(buckets.change[1])).toBe(true);
  });

  it('reads one period and a whole window', () => {
    const meter = { t: [0, HOUR, 2 * HOUR], end: [HOUR, 2 * HOUR, 3 * HOUR], v: [1, 2, NaN], meanType: false };
    expect(bucketAt(meter, HOUR + 5)).toBe(2);
    expect(Number.isNaN(bucketAt(meter, 5 * HOUR))).toBe(true);
    expect(windowValue(meter, 0, 3 * HOUR)).toBe(3);
    const average = { ...meter, v: [10, 20, NaN], meanType: true };
    // The second hour counts for half of its length: the window ends half way.
    expect(windowValue(average, 0, 1.5 * HOUR)).toBeCloseTo(13.333, 2);
    expect(windowValue(average, 0, 3 * HOUR, 'max')).toBe(20);
  });
});

describe('loading periods', () => {
  const now = new Date(2026, 9, 31, 10, 20).getTime();
  const at = (h: number, m = 0) => new Date(2026, 9, 31, h, m).getTime();

  function fakeHass(log: Record<string, unknown>[]): HomeAssistant {
    return {
      states: { 'sensor.demo_energy': entity('sensor.demo_energy', '5', { state_class: 'total_increasing' }) },
      locale: { language: 'en' },
      connection: { subscribeMessage: async () => () => undefined },
      callWS: async <T,>(msg: Record<string, unknown>) => {
        log.push(msg);
        if (msg.type === 'recorder/get_statistics_metadata') {
          return [{ statistic_id: 'sensor.demo_energy', has_sum: true, statistics_unit_of_measurement: 'kWh' }] as T;
        }
        if (msg.type === 'recorder/statistics_during_period') {
          // Hours up to 09:00 compiled: 1 kWh each.
          const rows = [];
          for (let h = 0; h < 9; h++) rows.push({ start: at(h), end: at(h + 1), change: 1 });
          return { 'sensor.demo_energy': rows } as T;
        }
        // Raw history: 9.0 at 09:00, 9.4 at 09:30 and 9.7 at 10:10.
        return { 'sensor.demo_energy': [{ s: '9.0', lu: at(9) / 1000 }, { s: '9.4', lu: at(9, 30) / 1000 }, { s: '9.7', lu: at(10, 10) / 1000 }] } as T;
      },
    };
  }

  it('adds the hours not yet compiled from raw history', async () => {
    const log: Record<string, unknown>[] = [];
    const data = await loadBuckets(fakeHass(log), ['sensor.demo_energy'], { start: at(0), end: at(24) }, now, 'hour', new MetaCache());
    const { buckets, meanType, unit } = data.entities.get('sensor.demo_energy')!;
    expect(meanType).toBe(false);
    expect(unit).toBe('kWh');
    expect(buckets.change.slice(0, 9)).toEqual(Array(9).fill(1));
    expect(buckets.change[9]).toBeCloseTo(0.4);
    expect(buckets.change[10]).toBeCloseTo(0.3);
    // Periods stop at the one in progress.
    expect(buckets.t).toHaveLength(11);
    expect(log.some((msg) => (msg.types as string[] | undefined)?.includes('change'))).toBe(true);
  });
});

describe('15-minute, quarter and year periods', () => {
  // Local midnights of the 2026 clock changes: Europe 29 Mar and 25 Oct, United States 8 Mar and 1 Nov, Sydney 5 Apr and 4 Oct.
  const changeDays = [[2, 29], [9, 25], [2, 8], [10, 1], [3, 5], [9, 4]].map(([month, date]) => new Date(2026, month, date).getTime());
  const nextMidnight = (ms: number) => new Date(new Date(ms).getFullYear(), new Date(ms).getMonth(), new Date(ms).getDate() + 1).getTime();
  const QUARTER = 15 * MINUTE;

  it('accepts the three settings and leaves auto alone', () => {
    const w = (days: number) => ({ start: 0, end: days * DAY });
    for (const setting of ['15minute', 'quarter', 'year'] as const) {
      expect(bucketPeriodFor(w(7), setting)).toBe(setting);
      expect(normalizeConfig({ entities: ['sensor.demo_power'], period: setting }).period).toBe(setting);
    }
    expect(bucketPeriodFor(w(1), 'auto')).toBe('hour');
    expect(bucketPeriodFor(w(365 * 3), 'auto')).toBe('month');
  });

  it('puts 15-minute edges on :00, :15, :30 and :45 across both clock changes', () => {
    for (const start of changeDays) {
      const end = nextMidnight(start);
      const edges = periodEdges(start + 20 * MINUTE, end, '15minute', 1);
      expect(new Date(edges[0]).getMinutes()).toBe(15);
      for (let i = 1; i < edges.length; i++) expect(edges[i] - edges[i - 1]).toBe(QUARTER);
      for (const edge of edges) expect([new Date(edge).getMinutes() % 15, new Date(edge).getSeconds()]).toEqual([0, 0]);
      expect(edges[edges.length - 1]).toBe(end);
      expect(edges[0]).toBe(start + 15 * MINUTE);
    }
  });

  it('starts quarters on 1 January, April, July and October, and years on 1 January', () => {
    const quarters = periodEdges(new Date(2026, 1, 10).getTime(), new Date(2026, 10, 5).getTime(), 'quarter', 1);
    expect(quarters.map((ms) => [new Date(ms).getMonth(), new Date(ms).getDate(), new Date(ms).getHours()])).toEqual([
      [0, 1, 0], [3, 1, 0], [6, 1, 0], [9, 1, 0], [0, 1, 0],
    ]);
    expect(new Date(quarters[4]).getFullYear()).toBe(2027);
    const years = periodEdges(new Date(2025, 6, 4).getTime(), new Date(2026, 0, 2).getTime(), 'year', 1);
    expect(years.map((ms) => new Date(ms).getFullYear())).toEqual([2025, 2026, 2027]);
    expect(years.every((ms) => new Date(ms).getMonth() === 0 && new Date(ms).getDate() === 1 && new Date(ms).getHours() === 0)).toBe(true);
  });

  // A hass that answers statistics with the rows rows(period) gives, for a made-up meter and a made-up average.
  function hassWith(log: Record<string, unknown>[], rows: (period: string) => Record<string, unknown>[]): HomeAssistant {
    return {
      states: {},
      locale: { language: 'en' },
      connection: { subscribeMessage: async () => () => undefined },
      callWS: async <T,>(msg: Record<string, unknown>) => {
        log.push(msg);
        if (msg.type === 'recorder/get_statistics_metadata') {
          return [
            { statistic_id: 'sensor.demo_energy', has_sum: true, statistics_unit_of_measurement: 'kWh' },
            { statistic_id: 'sensor.demo_temperature', has_mean: true, statistics_unit_of_measurement: '°C' },
          ] as T;
        }
        if (msg.type === 'recorder/statistics_during_period') {
          const list = rows(String(msg.period));
          const mean = list.map((row) => ({ ...row, change: undefined }));
          const energy = list.map((row) => ({ ...row, mean: undefined }));
          return { 'sensor.demo_energy': energy, 'sensor.demo_temperature': mean } as T;
        }
        return {} as T;
      },
    };
  }
  const both = ['sensor.demo_energy', 'sensor.demo_temperature'];

  it('builds 15-minute periods from 5-minute statistics across both clock changes', async () => {
    for (const start of changeDays) {
      const end = nextMidnight(start);
      const log: Record<string, unknown>[] = [];
      const rows = (period: string) => {
        if (period !== '5minute') return [];
        const out = [];
        for (let t = start; t < end; t += 5 * MINUTE) out.push({ start: t, end: t + 5 * MINUTE, change: 1, mean: ((t - start) / (5 * MINUTE)) % 3 });
        return out;
      };
      const data = await loadBuckets(hassWith(log, rows), both, { start, end }, end + DAY, '15minute', new MetaCache());
      const meter = data.entities.get('sensor.demo_energy')!.buckets;
      const average = data.entities.get('sensor.demo_temperature')!.buckets;
      expect(log.some((msg) => msg.period === '5minute')).toBe(true);
      expect(meter.t).toHaveLength((end - start) / QUARTER);
      expect(meter.t.every((t, i) => t === start + i * QUARTER && new Date(t).getMinutes() % 15 === 0)).toBe(true);
      // Three rows of 1 add up to 3; means of 0, 1 and 2 over equal lengths give 1.
      expect(meter.change.every((value) => value === 3)).toBe(true);
      expect(average.mean.every((value) => value === 1)).toBe(true);
    }
  });

  it('builds 15-minute periods from raw history for an entity without statistics', async () => {
    const start = new Date(2026, 9, 25).getTime();
    const end = start + 2 * HOUR;
    const hass: HomeAssistant = {
      states: {},
      locale: { language: 'en' },
      connection: { subscribeMessage: async () => () => undefined },
      callWS: async <T,>(msg: Record<string, unknown>) => {
        if (msg.type === 'recorder/get_statistics_metadata') return [] as T;
        return { 'sensor.demo_power': [{ s: '10', lu: start / 1000 }, { s: '30', lu: (start + 30 * MINUTE) / 1000 }] } as T;
      },
    };
    const data = await loadBuckets(hass, ['sensor.demo_power'], { start, end }, end + DAY, '15minute', new MetaCache());
    expect(data.entities.get('sensor.demo_power')!.buckets.mean).toEqual([10, 10, 30, 30, 30, 30, 30, 30]);
  });

  it('adds up months into quarters and years, and weighs means by the length of each month', async () => {
    // Berlin and New York lose an hour in March, Sydney gains one in April, so the months differ by zone.
    const months = Array.from({ length: 24 }, (_, i) => new Date(2026, i, 1).getTime());
    const rows = (period: string) =>
      period === 'month' ? months.map((t, i) => ({ start: t, end: months[i + 1] ?? new Date(2028, 0, 1).getTime(), change: i + 1, mean: i + 1 })) : [];
    const log: Record<string, unknown>[] = [];
    const window = { start: new Date(2026, 0, 1).getTime(), end: new Date(2028, 0, 1).getTime() };
    const now = new Date(2029, 0, 1).getTime();
    const quarters = await loadBuckets(hassWith(log, rows), both, window, now, 'quarter', new MetaCache());
    const q = quarters.entities.get('sensor.demo_energy')!.buckets;
    expect(log.some((msg) => msg.period === 'month')).toBe(true);
    expect(q.t.map((t) => [new Date(t).getMonth(), new Date(t).getDate(), new Date(t).getHours()])).toEqual(
      [0, 3, 6, 9, 0, 3, 6, 9].map((month) => [month, 1, 0]),
    );
    expect(q.change).toEqual([6, 15, 24, 33, 42, 51, 60, 69]);
    const mean = quarters.entities.get('sensor.demo_temperature')!.buckets.mean;
    const length = (i: number) => months[i + 1] - months[i];
    const expected = (1 * length(0) + 2 * length(1) + 3 * length(2)) / (length(0) + length(1) + length(2));
    expect(mean[0]).toBeCloseTo(expected, 9);
    const years = await loadBuckets(hassWith([], rows), both, window, now, 'year', new MetaCache());
    expect(years.entities.get('sensor.demo_energy')!.buckets.change).toEqual([78, 222]);
    expect(years.entities.get('sensor.demo_energy')!.buckets.t.map((t) => new Date(t).getFullYear())).toEqual([2026, 2027]);
  });
});

describe('heatmap colours', () => {
  it('runs from near the background to the entity colour', () => {
    expect(heatColor(1, '#2a78d6', '#ffffff')).toBe('#2a78d6');
    expect(heatColor(0, '#2a78d6', '#ffffff')).toBe('#eaf2fb');
  });
});

describe('heatmap of states', () => {
  const series = { t: [10, 50, 100], v: [NaN, NaN, NaN], s: ['standby', 'heating', 'standby'] };
  const edges = [0, 60, 120, 180];

  it('adds up the time in each state hour by hour, up to now', () => {
    const periods = periodStates(series, edges, 150);
    expect(periods.map((p) => [p.start, p.end])).toEqual([[0, 60], [60, 120], [120, 180]]);
    expect([...periods[0].durations]).toEqual([['standby', 40], ['heating', 10]]);
    expect([...periods[1].durations]).toEqual([['heating', 40], ['standby', 20]]);
    expect([...periods[2].durations]).toEqual([['standby', 30]]);
    expect(periods.map((p) => mainState(p.durations))).toEqual(['standby', 'heating', 'standby']);
  });

  it('leaves out hours before the history starts and splits a long state across hours', () => {
    expect(periodStates({ t: [70], v: [NaN], s: ['on'] }, edges, 180).map((p) => p.start)).toEqual([60, 120]);
    const long = periodStates({ t: [0], v: [NaN], s: ['on'] }, edges, 180);
    expect(long.map((p) => p.durations.get('on'))).toEqual([60, 60, 60]);
  });

  it('takes the first of states that held equally long', () => {
    expect(mainState(new Map([['heating', 30], ['standby', 30]]))).toBe('heating');
    expect(mainState(new Map())).toBeUndefined();
  });
});

describe('chart settings', () => {
  it('reads chart types, bar periods, timelines and entity kinds', () => {
    const c = normalizeConfig({
      entities: [{ entity: 'sensor.a', type: 'band', state_colors: { standby: '#888888' }, state_names: { standby: 'Resting', off: '' }, on_states: ['on'] }],
      chart_type: 'bar',
      stacked: true,
      period: 'week',
      timeline_row_height: 30,
    });
    expect([c.chartType, c.stacked, c.period]).toEqual(['bar', true, 'week']);
    expect(c.timeline).toEqual({ rowHeight: 30, names: true, labels: true, durations: false });
    expect(c.entities[0]).toMatchObject({ type: 'band', stateColors: { standby: '#888888' }, stateNames: { standby: 'Resting' }, onStates: ['on'] });
    const plain = normalizeConfig({ entities: ['sensor.a'] });
    expect([plain.chartType, plain.period, plain.entities[0].type]).toEqual(['line', 'auto', 'auto']);
    expect(() => normalizeConfig({ entities: ['sensor.a'], chart_type: 'radar' as never })).toThrow(/chart_type/);
    expect(() => normalizeConfig({ entities: [{ entity: 'sensor.a', type: 'dots' as never }] })).toThrow(/type/);
    expect(() => normalizeConfig({ entities: [{ entity: 'sensor.a', state_colors: ['red'] as never }] })).toThrow(/state_colors/);
    expect(() => normalizeConfig({ entities: [{ entity: 'sensor.a', state_names: 'Resting' as never }] })).toThrow(/state_names must map states to names/);
  });

  it('reads the state times settings', () => {
    const plain = normalizeConfig({ entities: ['sensor.a'] });
    expect(plain.stateTimes).toEqual({ show: 'off', totals: 'off', placement: 'values_and_tooltip' });
    expect(plain.entities[0]).toMatchObject({ showStateTimes: true, totalStates: undefined });
    const c = normalizeConfig({
      entities: [{ entity: 'sensor.a', show_state_times: false, total_states: ['heating'] }],
      state_times: 'both',
      state_totals: 'time_count',
      state_times_placement: 'tooltip',
      timeline_durations: true,
    });
    expect(c.stateTimes).toEqual({ show: 'both', totals: 'time_count', placement: 'tooltip' });
    expect(c.timeline.durations).toBe(true);
    expect(c.entities[0]).toMatchObject({ showStateTimes: false, totalStates: ['heating'] });
    expect(() => normalizeConfig({ entities: ['sensor.a'], state_times: 'always' as never })).toThrow(/state_times/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], state_totals: true as never })).toThrow(/state_totals/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], state_times_placement: 'hover' as never })).toThrow(/state_times_placement/);
    expect(() => normalizeConfig({ entities: [{ entity: 'sensor.a', total_states: 'on' as never }] })).toThrow(/total_states/);
  });
});

describe('ink on a capsule', () => {
  it('takes the text colour or the background, whichever contrasts more', () => {
    expect(inkOn('#202020', '#212121', '#ffffff')).toBe('#ffffff');
    expect(inkOn('#f0f0f0', '#e1e1e1', '#1c1c1c')).toBe('#1c1c1c');
    expect(inkOn('#e0e0e0', '#212121', '#ffffff')).toBe('#212121');
  });

  it('takes the better of two colours that both miss 4.5:1', () => {
    // #7c7c7c: #212121 gives 3.86:1, white 4.17:1.
    expect(inkOn('#7c7c7c', '#212121', '#ffffff')).toBe('#ffffff');
    expect(inkOn('#6a6a6a', '#e1e1e1', '#1c1c1c')).toBe('#e1e1e1');
  });
});

describe('readable colours', () => {
  it('moves a colour towards the text colour only as far as 4.5:1 needs', () => {
    expect(readableColor('#eda100', '#212121', '#ffffff')).toBe('rgb(155, 110, 13)');
    expect(readableColor('#2a78d6', '#212121', '#ffffff')).toBe('rgb(42, 118, 210)');
    expect(readableColor('#d95926', '#e1e1e1', '#1c1c1c')).toBe('rgb(217, 93, 44)');
  });

  it('keeps a colour that already reads, or one it cannot read', () => {
    expect(readableColor('#6250d6', '#212121', '#ffffff')).toBe('#6250d6');
    expect(readableColor('#3987e5', '#e1e1e1', '#1c1c1c')).toBe('#3987e5');
    expect(readableColor('not a colour', '#212121', '#ffffff')).toBe('not a colour');
  });
});

describe('colour thresholds', () => {
  const red = { value: 20, color: '#e53935' };
  const orange = { value: 25, color: 'orange' };
  // Pixel 200 is the bottom of the plot (value 0), pixel 0 the top (value 50).
  const linear = (value: number) => 200 - value * 4;
  const stops = (g: ReturnType<typeof thresholdGradient>) => g?.colorStops.map((s) => [s.offset, s.color]);

  it('makes hard edges at each threshold, the highest colour on top and the row colour below the lowest', () => {
    const g = thresholdGradient([red, orange], '#2a78d6', linear, 0, 200);
    expect(g).toMatchObject({ type: 'linear', x: 0, y: 0, x2: 0, y2: 200, global: true });
    expect(stops(g)).toEqual([
      [0, 'orange'], [0.5, 'orange'],
      [0.5, '#e53935'], [0.6, '#e53935'],
      [0.6, '#2a78d6'], [1, '#2a78d6'],
    ]);
  });

  it('clamps thresholds outside the plot to its edges', () => {
    const g = thresholdGradient([{ value: -10, color: 'green' }, { value: 80, color: 'red' }], 'blue', linear, 0, 200);
    expect(stops(g)).toEqual([[0, 'red'], [0, 'red'], [0, 'green'], [1, 'green'], [1, 'blue'], [1, 'blue']]);
  });

  it('puts a threshold at or below zero on a log scale at the bottom', () => {
    // Log scale from 1 to 1000 over 200 px: the plot starts at 1 and has no zero.
    const log = (value: number) => (value > 0 ? 200 - (Math.log10(value) / 3) * 200 : NaN);
    const g = thresholdGradient([{ value: 0, color: 'green' }, { value: 10, color: 'red' }], 'blue', log, 0, 200);
    const [first, second, third, fourth] = g!.colorStops;
    expect([first.color, first.offset]).toEqual(['red', 0]);
    expect(second.color).toBe('red');
    expect(second.offset).toBeCloseTo(2 / 3, 6);
    expect([third.color, fourth.color, fourth.offset]).toEqual(['green', 'green', 1]);
    expect(g!.colorStops.at(-1)).toEqual({ offset: 1, color: 'blue' });
  });

  it('reads the thresholds in the row unit when the row is drawn in the scale unit', () => {
    // A row in W on a kW scale is drawn at 0.001 of its values: 2000 W sits where 2 kW does.
    const g = thresholdGradient([{ value: 2000, color: 'red' }], 'blue', linear, 0, 200, 0.001);
    expect(stops(g)).toEqual([[0, 'red'], [(200 - 8) / 200, 'red'], [(200 - 8) / 200, 'blue'], [1, 'blue']]);
  });

  describe('with blend', () => {
    // Orange at pixel 100, red at 120, the plot's bottom at 200.
    const two = (blend: number) => thresholdGradient([red, orange], '#2a78d6', linear, 0, 200, 1, blend);

    it('at 0 gives the stops of the hard edges, in the same order', () => {
      expect(two(0)).toEqual(thresholdGradient([red, orange], '#2a78d6', linear, 0, 200));
      expect(thresholdGradient([red, orange], '#2a78d6', linear, 0, 200, 1, Number.NaN)).toEqual(two(0));
    });

    it('at 50 keeps each full colour at its value and fades over half the band below it', () => {
      const g = two(50)!;
      expect(g).toMatchObject({ y: 0, y2: 200 });
      expect(stops(g)).toEqual([
        [0, 'orange'], [0.5, 'orange'],
        // Orange at 100 px to red at 120 px: the fade ends at 110 px.
        [0.55, '#e53935'], [0.6, '#e53935'],
        // The lowest band runs to the plot's bottom: red at 120 px, the row colour from 160 px.
        [0.8, '#2a78d6'], [1, '#2a78d6'],
      ]);
    });

    it('at 100 fades from each threshold to the next and the lowest to the plot bottom', () => {
      expect(stops(two(100))).toEqual([
        [0, 'orange'], [0.5, 'orange'],
        [0.6, '#e53935'], [0.6, '#e53935'],
        [1, '#2a78d6'], [1, '#2a78d6'],
      ]);
      expect(stops(two(250))).toEqual(stops(two(100)));
      expect(stops(two(-5))).toEqual(stops(two(0)));
    });

    it('works with one threshold', () => {
      const one = (blend: number) => stops(thresholdGradient([red], 'blue', linear, 0, 200, 1, blend));
      expect(one(0)).toEqual([[0, '#e53935'], [0.6, '#e53935'], [0.6, 'blue'], [1, 'blue']]);
      expect(one(50)).toEqual([[0, '#e53935'], [0.6, '#e53935'], [0.8, 'blue'], [1, 'blue']]);
      expect(one(100)).toEqual([[0, '#e53935'], [0.6, '#e53935'], [1, 'blue'], [1, 'blue']]);
    });

    it('measures the fade in pixels on a log scale', () => {
      const log = (value: number) => (value > 0 ? 200 - (Math.log10(value) / 3) * 200 : NaN);
      // Red at 10 (pixel 133.3), green at 100 (pixel 66.7), plot bottom at 1.
      const g = thresholdGradient([{ value: 10, color: 'red' }, { value: 100, color: 'green' }], 'blue', log, 0, 200, 1, 50)!;
      const [a, b, c, d, e] = g.colorStops;
      expect([a.color, a.offset, b.color, c.color, d.color, e.color]).toEqual(['green', 0, 'green', 'red', 'red', 'blue']);
      expect(b.offset).toBeCloseTo(1 / 3, 6);
      // Half of the 66.7 px between 100 and 10.
      expect(c.offset).toBeCloseTo((200 / 3 + 100 / 3) / 200, 6);
      expect(d.offset).toBeCloseTo(2 / 3, 6);
      // Half of the 66.7 px between 10 and the bottom.
      expect(e.offset).toBeCloseTo((400 / 3 + 100 / 3) / 200, 6);
    });

    it('keeps a threshold at or below zero on a log scale at the bottom, with nothing to fade', () => {
      const log = (value: number) => (value > 0 ? 200 - (Math.log10(value) / 3) * 200 : NaN);
      const g = thresholdGradient([{ value: 0, color: 'green' }], 'blue', log, 0, 200, 1, 100)!;
      expect(stops(g)).toEqual([[0, 'green'], [1, 'green'], [1, 'blue'], [1, 'blue']]);
    });

    it('reaches past the plot for a threshold outside it, so the fade in view keeps its true colour', () => {
      // Green at pixel 240 (below the plot), red at pixel -120 (above it): the fade from red to green spans 360 px.
      const g = thresholdGradient([{ value: -10, color: 'green' }, { value: 80, color: 'red' }], 'blue', linear, 0, 200, 1, 50)!;
      expect(g).toMatchObject({ y: -120, y2: 240 });
      expect(stops(g)).toEqual([[0, 'red'], [0, 'red'], [0.5, 'green'], [1, 'green'], [1, 'blue'], [1, 'blue']]);
      // The plot's top (pixel 0) sits a third of the way down the gradient, two thirds of the way through the fade.
      expect((0 - g.y) / (g.y2 - g.y)).toBeCloseTo(1 / 3, 6);
    });

    it('keeps the plot as the range when every fade lies inside it', () => {
      expect(two(50)).toMatchObject({ y: 0, y2: 200 });
    });
  });

  it('gives no gradient when the layout is not ready', () => {
    expect(thresholdGradient([red], 'blue', () => NaN, 0, 200)).toBeUndefined();
    expect(thresholdGradient([red], 'blue', linear, 100, 100)).toBeUndefined();
  });

  it('patches the colour of the rows that set thresholds only, by series id', () => {
    const line = (key: string, extra: Partial<PlotSeries> = {}) => ({ key, axisIndex: key === 'b' ? 1 : 0, ...extra }) as PlotSeries;
    const input = {
      series: [line('a', { thresholds: { steps: [red], base: 'blue', factor: 1 } }), line('b'), line('c', { thresholds: { steps: [red], base: 'blue', factor: 1 } })],
    } as PlotInput;
    const seen: number[] = [];
    const patch = thresholdPatch(input, (axis, value) => (seen.push(axis), linear(value)), 0, 200);
    expect(patch?.series.map((s) => s.id)).toEqual(['a', 'c']);
    expect((patch?.series[0].lineStyle as { color: { global: boolean } }).color.global).toBe(true);
    expect(thresholdPatch({ series: [line('b')] } as PlotInput, linear as never, 0, 200)).toBeUndefined();
  });

  it('passes the row blend on to the gradient', () => {
    const input = { series: [{ key: 'a', axisIndex: 0, thresholds: { steps: [red], base: 'blue', factor: 1, blend: 100 } }] } as unknown as PlotInput;
    const colour = (thresholdPatch(input, (_axis, value) => linear(value), 0, 200)?.series[0].lineStyle as { color: ReturnType<typeof thresholdGradient> }).color;
    expect(stops(colour)).toEqual([[0, '#e53935'], [0.6, '#e53935'], [1, 'blue'], [1, 'blue']]);
  });
});
