import { describe, expect, it } from 'vitest';
import { buildOption, FOCUS_DIM, focusPatch, type PlotBar, type PlotInput, type PlotReference, type PlotSeries } from '../src/chart/timeseries';
import type { Theme } from '../src/chart/theme';
import { buildHeatmapOption } from '../src/chart/heatmap';
import { buildPieOption } from '../src/chart/pie';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);

const theme: Theme = {
  dark: false,
  text: '#212121',
  secondaryText: '#727272',
  divider: '#e0e0e0',
  background: '#ffffff',
  primary: '#03a9f4',
  fontFamily: 'sans-serif',
};

const line = (key: string, shifted = false): PlotSeries => ({
  key,
  name: key,
  color: '#2c7be5',
  curve: 'straight',
  lineStyle: 'solid',
  fill: false,
  width: 2,
  faded: false,
  shifted,
  axisIndex: 0,
  // The last point is at the present, as extendLastValue leaves it.
  data: { t: [NOW - 2 * HOUR, NOW - HOUR, NOW], v: [1, 2, 3] },
});

const input = (windowEnd: number, series: PlotSeries[]): PlotInput => ({
  window: { start: windowEnd - 6 * HOUR, end: windowEnd },
  axisStart: windowEnd - 6 * HOUR,
  axisEnd: windowEnd,
  yPadding: { top: 0.1, bottom: 0.1 },
  now: NOW,
  series,
  bars: [],
  bands: [],
  hasMain: true,
  axes: [{ position: 'left', show: true }],
  theme,
  fadedOpacity: 0.3,
  fadeRescale: false,
  animation: false,
  showNowLine: true,
  xAxis: { show: true, labelSize: 11, grid: 'none' },
  yAxis: { show: true, labelSize: 11, units: true, zero: false, grid: 'dashed' },
  splitNumber: 4,
  cornerRadius: 20,
  axisTime: String,
  cursorTime: String,
  axisNumber: String,
});

const ids = (option: Record<string, unknown>): string[] => (option.series as { id: string }[]).map((s) => s.id);
const nowDot = (option: Record<string, unknown>): unknown =>
  (option.series as { id: string; showSymbol: boolean }[]).find((s) => s.id === '__now')?.showSymbol;

describe('live dots', () => {
  it('draws none when the window ended an hour ago', () => {
    const option = buildOption(input(NOW - HOUR, [line('a')]));
    expect(ids(option)).not.toContain('a:live');
  });

  it('draws none when the last value lies beyond a fixed axis bound', () => {
    const over = { ...input(NOW, [line('a')]), axes: [{ position: 'left' as const, show: true, max: 2 }] };
    const under = { ...input(NOW, [line('a')]), axes: [{ position: 'left' as const, show: true, min: 5 }] };
    expect(ids(buildOption(over))).not.toContain('a:live');
    expect(ids(buildOption(under))).not.toContain('a:live');
    expect(ids(buildOption({ ...over, axes: [{ position: 'left', show: true, max: 3 }] }))).toContain('a:live');
  });

  it('draws one when the window ended 30 seconds ago', () => {
    const option = buildOption(input(NOW - 30_000, [line('a')]));
    expect(ids(option)).toContain('a:live');
  });

  it('draws one for a window that reaches the present', () => {
    expect(ids(buildOption(input(NOW + HOUR, [line('a')])))).toContain('a:live');
  });

  it('draws none for a shifted series, and one for an unshifted series beside it', () => {
    const option = buildOption(input(NOW + MINUTE, [line('a'), line('b', true)]));
    expect(ids(option)).toContain('a:live');
    expect(ids(option)).not.toContain('b:live');
  });

  it('puts the dot on the now line only in a live window', () => {
    expect(nowDot(buildOption(input(NOW + HOUR, [line('a')])))).toBe(true);
    // The axis reaches past the window's end, so the now line shows, without its dot.
    const after = { ...input(NOW - HOUR, [line('a')]), axisEnd: NOW + HOUR };
    expect(nowDot(buildOption(after))).toBe(false);
  });
});

describe('corner radius', () => {
  it('rounds the cursor time label by the radius in the input', () => {
    const label = (cornerRadius: number) => {
      const option = buildOption({ ...input(NOW, [line('a')]), cornerRadius });
      return (option.xAxis as { axisPointer: { label: { borderRadius: number } } }[])[0].axisPointer.label.borderRadius;
    };
    expect(label(0)).toBe(0);
    expect(label(12)).toBe(12);
  });

  // Each mark's radius scales by corner_radius / 20: 20 draws as before F44, 0 squares it.
  type Shape = { shape: { r: number | number[] } };
  type Render = { id: string; renderItem(p: unknown, a: unknown): Shape & { children: Shape[] } };
  const api = (values: number[]) => ({ value: (d: number) => values[d], coord: ([x, y]: [number, number]) => [(x - NOW) / 60_000 + 400, 100 - y * 10] });
  const series = (option: Record<string, unknown>, id: string) => (option.series as Render[]).find((s) => s.id === id)!;

  it('scales the bars', () => {
    const bar: PlotBar = { key: 'a', color: '#2c7be5', faded: false, axisIndex: 0, bars: [{ start: NOW - HOUR, end: NOW, low: 0, high: 5 }] };
    const r = (cornerRadius: number) => series(buildOption({ ...input(NOW, []), bars: [bar], cornerRadius }), 'a').renderItem({}, api([NOW - HOUR, NOW, 0, 5])).shape.r;
    expect(r(20)).toEqual([4, 4, 0, 0]);
    expect(r(0)).toEqual([0, 0, 0, 0]);
  });

  it('scales the strip track and its stretches', () => {
    const timeline = { rows: [{ key: 's', name: 's', faded: false, segments: [{ start: NOW - HOUR, end: NOW, color: '#43a047', label: 'on' }] }], rowHeight: 24, names: false, labels: false };
    const params = { coordSys: { x: 0, y: 0, width: 400, height: 30 } };
    const radii = (cornerRadius: number) => {
      const option = buildOption({ ...input(NOW, [line('a')]), timeline, cornerRadius });
      return [
        series(option, '__strips').renderItem(params, api([NOW - 6 * HOUR, NOW, 0])).children[0].shape.r,
        series(option, 's').renderItem(params, api([NOW - HOUR, NOW, 0])).children[0].shape.r,
      ];
    };
    expect(radii(20)).toEqual([4, 4]);
    expect(radii(0)).toEqual([0, 0]);
  });

  it('scales the heatmap cells', () => {
    const r = (cornerRadius: number) => {
      const option = buildHeatmapOption({
        cells: [{ day: NOW - 24 * HOUR, dayEnd: NOW, hour: 3, value: 1 }],
        color: '#2c7be5', theme, axisStart: NOW - 24 * HOUR, axisEnd: NOW, splitNumber: 4, cornerRadius,
        xAxis: input(NOW, []).xAxis, yAxis: input(NOW, []).yAxis, animation: false,
        axisTime: String, cursorTime: String, hourLabel: String,
      });
      const big = { value: (d: number) => [0, 20, 0, 20, 1][d], coord: ([x, y]: [number, number]) => [x, y] };
      return series(option, '__heatmap').renderItem({ dataIndex: 0 }, big).shape.r;
    };
    expect(r(20)).toBe(2);
    expect(r(0)).toBe(0);
  });

  it('scales the pie and donut slices', () => {
    const r = (cornerRadius: number) => {
      const option = buildPieOption({ pies: [{ key: 'p', named: false, slices: [] }], donut: true, theme, animation: false, hover: false, width: 400, height: 300, cornerRadius });
      return (option.series as { itemStyle: { borderRadius: number } }[])[0].itemStyle.borderRadius;
    };
    expect(r(20)).toBe(4);
    expect(r(0)).toBe(0);
  });
});

describe('line focus', () => {
  type Line = { id: string; z: number; lineStyle: { opacity: number }; itemStyle: { opacity: number }; areaStyle?: { opacity: number } };
  const opacities = (option: Record<string, unknown>) =>
    Object.fromEntries((option.series as Line[]).filter((s) => s.lineStyle).map((s) => [s.id, s.lineStyle.opacity]));

  it('dims every other line to FOCUS_DIM and keeps the focused one at 1', () => {
    const option = buildOption({ ...input(NOW - HOUR, [line('a'), line('b'), line('c')]), focus: 'b' });
    expect(opacities(option)).toEqual({ a: FOCUS_DIM, b: 1, c: FOCUS_DIM });
  });

  it('dims nothing without a focused line', () => {
    expect(opacities(buildOption(input(NOW - HOUR, [line('a'), line('b')])))).toEqual({ a: 1, b: 1 });
  });

  it('patches the lines and their live dots as a full draw would, without data', () => {
    const filled = { ...line('b'), fill: true };
    const focused = { ...input(NOW + HOUR, [line('a'), filled]), focus: 'a' };
    const patch = focusPatch(focused).series as Line[];
    const full = buildOption(focused).series as Line[];
    for (const part of patch) {
      const drawn = full.find((s) => s.id === part.id) as Line;
      expect(part).not.toHaveProperty('data');
      if ('z' in part) expect(part.z).toBe(drawn.z);
      if (part.lineStyle) expect(part.lineStyle.opacity).toBe(drawn.lineStyle.opacity);
      expect(part.itemStyle.opacity).toBe(drawn.itemStyle.opacity);
      expect(part.areaStyle?.opacity).toBe(drawn.areaStyle?.opacity);
    }
    expect(patch.map((s) => s.id).sort()).toEqual(['a', 'a:live', 'b', 'b:live']);
  });

  it('names the live dots and the now line after the draw, and the patch uses the same names', () => {
    const drawn = (draw: number) => ({ ...input(NOW + HOUR, [line('a')]), draw });
    const first = ids(buildOption(drawn(1)));
    const second = ids(buildOption(drawn(2)));
    expect(first).toEqual(expect.arrayContaining(['a', 'a:live:1', '__now:1']));
    expect(second).toEqual(expect.arrayContaining(['a', 'a:live:2', '__now:2']));
    expect(second).not.toContain('a:live:1');
    expect(focusPatch(drawn(2)).series.map((s) => s.id)).toContain('a:live:2');
  });

  it("gives a bar a renderItem drawn at the new focus", () => {
    const bar = (key: string): PlotBar => ({ key, color: '#2c7be5', faded: false, axisIndex: 0, bars: [{ start: NOW - HOUR, end: NOW, low: 0, high: 5 }] });
    const api = { value: (d: number) => [NOW - HOUR, NOW, 0, 5][d], coord: ([x, y]: [number, number]) => [(x - NOW) / 60_000 + 100, 100 - y * 10] };
    const opacity = (focus: string, key: string) => {
      const patch = focusPatch({ ...input(NOW, []), bars: [bar('a'), bar('b')], focus }).series as { id: string; data?: unknown; renderItem(p: unknown, a: typeof api): { style: { opacity: number } } }[];
      const part = patch.find((s) => s.id === key);
      expect(part).not.toHaveProperty('data');
      return part?.renderItem({}, api).style.opacity;
    };
    expect(opacity('a', 'b')).toBe(FOCUS_DIM);
    expect(opacity('a', 'a')).toBe(1);
  });
});

describe('scales', () => {
  it('draws grid lines from the first scale with numbers', () => {
    const axes: PlotInput['axes'] = [{ position: 'left', show: false }, { position: 'right', show: true }];
    const [hidden, shown] = buildOption({ ...input(NOW, [line('a')]), axes }).yAxis as { splitLine: { show: boolean } }[];
    expect([hidden.splitLine.show, shown.splitLine.show]).toEqual([false, true]);
  });
});

describe('fade rescale and zero', () => {
  const faded = { ...line('b'), faded: true, data: { t: [NOW - HOUR, NOW], v: [100, 200] } };
  const yMin = (extra: Partial<PlotInput>, yZero = false) => {
    const base = input(NOW, [line('a'), faded]);
    const option = buildOption({ ...base, fadeRescale: true, ...extra, yAxis: { ...base.yAxis, zero: yZero } });
    return (option.yAxis as { min: unknown }[])[0].min;
  };
  it('fits the lines that are not faded', () => {
    expect(typeof yMin({})).toBe('number');
    expect(yMin({})).toBeLessThan(2);
  });
  it('keeps zero on the axis when y_axis_zero is on', () => {
    const min = yMin({}, true);
    expect(typeof min).toBe('function');
    expect((min as (e: { min: number; max: number }) => number)({ min: 1, max: 3 })).toBe(0);
  });
  it('gives a flat line at zero a scale from 0 to 1, not one that runs below zero', () => {
    const flat = { ...line('a'), data: { t: [NOW - HOUR, NOW], v: [0, 0] } };
    const base = input(NOW, [flat]);
    const [axis] = buildOption({ ...base, fadeRescale: true }).yAxis as { min: number; max: number }[];
    expect([axis.min, axis.max]).toEqual([0, 1]);
  });
  it('keeps zero on an axis that includes it by itself', () => {
    expect(typeof yMin({ axes: [{ position: 'left', show: true, zero: true }] })).toBe('function');
  });
});

describe('min-to-max band', () => {
  const ranged: PlotSeries = { ...line('a'), band: { low: [0, 1, 2], high: [2, 3, 4], opacity: 0.18 } };
  const rangeIds = (option: Record<string, unknown>) => ids(option).filter((id) => id.endsWith(':range'));

  it('adds one range series for a series with a band, and none without', () => {
    expect(rangeIds(buildOption(input(NOW, [ranged, line('b')])))).toEqual(['a:range']);
    expect(rangeIds(buildOption(input(NOW, [line('a'), line('b')])))).toEqual([]);
  });
});

describe('reference lines', () => {
  const reference = (key: string, value: number): PlotReference => ({ key, name: 'Target', color: '#e53935', lineStyle: 'dashed', value, axisIndex: 0 });
  type Drawn = { id?: string; type?: string; yAxisIndex?: number; data?: unknown; silent?: boolean; showSymbol?: boolean; symbol?: string };
  const seriesOf = (option: Record<string, unknown>) => option.series as Drawn[];
  const plain = input(NOW, [line('a'), line('b')]);

  it('adds nothing to a chart without them', () => {
    // JSON drops the formatter functions, which are new closures on every call.
    expect(JSON.stringify(buildOption({ ...plain, references: [] }))).toBe(JSON.stringify(buildOption(plain)));
  });

  it('draws each as one flat line over the whole time axis, after every other series', () => {
    const without = seriesOf(buildOption(plain));
    const drawn = seriesOf(buildOption({ ...plain, references: [reference('__ref:0', 21), reference('__ref:1', 5)] }));
    expect(drawn.length).toBe(without.length + 2);
    expect(drawn.slice(0, without.length)).toEqual(without);
    const [first, second] = drawn.slice(without.length);
    expect(first).toMatchObject({ type: 'line', id: '__ref:0', yAxisIndex: 0, silent: true, symbol: 'none' });
    // The name is a label, and ECharts draws a line's labels only on points that have a symbol.
    expect((first.data as Record<string, unknown>[])[0]).toMatchObject({ symbol: 'circle', symbolSize: 0, label: { show: true, formatter: 'Target' } });
    expect(first.showSymbol).not.toBe(false);
    const points = (s: Drawn) => (s.data as ({ value: number[] } | number[])[]).map((p) => (Array.isArray(p) ? p : p.value));
    expect(points(first)).toEqual([[plain.axisStart, 21], [plain.axisEnd, 21]]);
    expect(points(second)).toEqual([[plain.axisStart, 5], [plain.axisEnd, 5]]);
  });

  it('keeps the entity series and what line focus patches as they were', () => {
    const refs = { references: [reference('__ref:0', 21)] };
    expect(focusPatch({ ...plain, ...refs, focus: 'a' })).toEqual(focusPatch({ ...plain, focus: 'a' }));
    const ids = (option: Record<string, unknown>) => seriesOf(option).map((s) => s.id);
    expect(ids(buildOption({ ...plain, ...refs }))).toEqual([...ids(buildOption(plain)), '__ref:0']);
  });

  it('draws the line type and colour given, with the name only when there is one', () => {
    const [solid, dotted] = seriesOf(
      buildOption({ ...plain, references: [{ ...reference('__ref:0', 1), lineStyle: 'solid', name: undefined }, { ...reference('__ref:1', 2), lineStyle: 'dotted' }] }),
    ).slice(-2) as { lineStyle: { type: unknown; color: string }; data: { label?: { show: boolean; formatter: string } }[] }[];
    expect(solid.lineStyle).toMatchObject({ type: 'solid', color: '#e53935' });
    expect(dotted.lineStyle.type).not.toBe('solid');
    expect(solid.data[0].label).toBeUndefined();
    expect(dotted.data[0].label).toMatchObject({ show: true, formatter: 'Target' });
  });

  it('keeps a value outside the lines in view when the scale rescales to bright lines', () => {
    const rescaled = { ...plain, fadeRescale: true };
    const max = (option: Record<string, unknown>) => (option.yAxis as { max: number }[])[0].max;
    expect(max(buildOption(rescaled))).toBeLessThan(5);
    expect(max(buildOption({ ...rescaled, references: [reference('__ref:0', 21)] }))).toBeGreaterThanOrEqual(21);
  });
});

describe('logarithmic scale', () => {
  type Axis = { type: string; min?: unknown; max?: unknown; scale?: boolean };
  const axes = (option: Record<string, unknown>) => option.yAxis as Axis[];
  const dataOf = (option: Record<string, unknown>, id: string) =>
    ((option.series as { id: string; data: [number, number | null][] }[]).find((s) => s.id === id) as { data: [number, number | null][] }).data;
  const logAxis = { position: 'left' as const, show: true, log: true };
  const wide = (v: number[]): PlotSeries => ({ ...line('a'), data: { t: [NOW - 2 * HOUR, NOW - HOUR, NOW], v } });
  const base = (series: PlotSeries[], extra: Partial<PlotInput> = {}): PlotInput => ({ ...input(NOW, series), axes: [logAxis], ...extra });

  it('is off unless set: the option is the same as without the flag', () => {
    const plain = input(NOW, [line('a')]);
    const off = { ...plain, axes: [{ position: 'left' as const, show: true, log: false }] };
    expect(JSON.stringify(buildOption(off))).toBe(JSON.stringify(buildOption(plain)));
    expect(axes(buildOption(plain))[0].type).toBe('value');
  });

  it('makes the axis logarithmic and leaves its range to ECharts', () => {
    const axis = axes(buildOption(base([wide([1, 10, 100])], { yAxis: { show: true, labelSize: 11, units: false, zero: true, grid: 'dashed' } })))[0];
    expect(axis.type).toBe('log');
    expect(axis.min).toBeUndefined();
    expect(axis.max).toBeUndefined();
  });

  it('ignores a fixed minimum at or below zero but keeps a positive one', () => {
    expect(axes(buildOption(base([wide([1, 10, 100])], { axes: [{ ...logAxis, min: 0 }] })))[0].min).toBeUndefined();
    expect(axes(buildOption(base([wide([1, 10, 100])], { axes: [{ ...logAxis, min: 0.5, max: 500 }] })))[0]).toMatchObject({ min: 0.5, max: 500 });
  });

  it('turns values at or below zero into gaps', () => {
    const data = dataOf(buildOption(base([wide([0, -3, 5])])), 'a');
    expect(data.map((p) => p[1])).toEqual([null, null, 5]);
  });

  it('keeps the rescaled range above zero, even for a flat line', () => {
    const rescaled = { fadeRescale: true };
    const spread = axes(buildOption(base([wide([0, 2, 50])], rescaled)))[0];
    expect(spread.min as number).toBeGreaterThan(0);
    const flat = axes(buildOption(base([wide([4, 4, 4])], rescaled)))[0];
    expect(flat.min as number).toBeGreaterThan(0);
    expect(flat.max as number).toBeGreaterThan(flat.min as number);
    const none = axes(buildOption(base([wide([0, 0, 0])], rescaled)))[0];
    expect(none.min === undefined || (none.min as number) > 0).toBe(true);
  });

  it('leaves reference lines and range bands at or below zero out', () => {
    const ranged = { ...wide([2, 3, 4]), band: { low: [-1, 1, 2], high: [3, 4, 5], opacity: 0.2 } };
    const ref = (key: string, value: number): PlotReference => ({ key, name: 'Target', color: '#e53935', lineStyle: 'dashed', value, axisIndex: 0 });
    const option = buildOption(base([ranged], { references: [ref('__ref:0', 0), ref('__ref:1', 30)], fadeRescale: true }));
    const drawn = (option.series as { id: string }[]).map((s) => s.id);
    expect(drawn).not.toContain('__ref:0');
    expect(drawn).toContain('__ref:1');
    const range = (option.series as { id: string; data: number[][] }[]).find((s) => s.id === 'a:range') as { data: number[][] };
    expect(range.data.map((p) => p[1])).toEqual([NaN, 1, 2]);
    expect(axes(option)[0].min as number).toBeGreaterThan(0);
  });

  it('stands a bar on the bottom edge, since zero is off a log axis, and leaves out a bar at or below zero', () => {
    type Rect = { shape: { y: number; height: number } } | null;
    const bar = (low: number, high: number): PlotBar => ({ key: 'b', color: '#2c7be5', faded: false, axisIndex: 0, bars: [{ start: NOW - HOUR, end: NOW, low, high }] });
    // ECharts gives a value at or below zero on a log axis no finite position.
    const logApi = (values: number[]) => ({
      value: (d: number) => values[d],
      coord: ([x, y]: [number, number]) => [(x - NOW) / 60_000 + 400, y > 0 ? 100 - Math.log10(y) * 10 : Number.NaN],
    });
    const params = { coordSys: { x: 0, y: 0, width: 800, height: 100 } };
    const draw = (low: number, high: number) => {
      const option = buildOption(base([], { bars: [bar(low, high)] }));
      const s = (option.series as { id: string; renderItem(p: unknown, a: unknown): Rect }[]).find((x) => x.id === 'b')!;
      return s.renderItem(params, logApi([NOW - HOUR, NOW, low, high]));
    };
    const rect = draw(0, 100)!;
    expect(rect.shape.y).toBe(80);
    expect(rect.shape.y + rect.shape.height).toBe(100);
    expect(draw(-5, 0)).toBeNull();
  });
});

describe('show_extrema markers', () => {
  type Marker = {
    id: string;
    yAxisIndex: number;
    data: { value: [number, number]; label: { formatter: string } }[];
    itemStyle: { opacity: number };
    labelLayout: (p: unknown) => { x: number; y: number; align: string; verticalAlign: string };
  };
  const marked = (t: number[], v: number[], extra: Partial<PlotSeries> = {}): PlotSeries => ({
    ...line('a'),
    data: { t, v },
    extrema: (value) => `${value} W`,
    ...extra,
  });
  const markers = (option: Record<string, unknown>) => (option.series as Marker[]).filter((s) => /:(min|max)$/.test(s.id));
  const run = (series: PlotSeries[], extra: Partial<PlotInput> = {}) => buildOption({ ...input(NOW, series), inPlot: (x, y) => x >= 40 && x <= 360 && y >= 20 && y <= 170, ...extra });
  const T = [NOW - 5 * HOUR, NOW - 3 * HOUR, NOW - 2 * HOUR, NOW];

  it('is off unless set: no markers and the same option as before', () => {
    const plain = input(NOW, [line('a')]);
    expect(markers(buildOption(plain))).toEqual([]);
    expect(ids(buildOption(plain))).toEqual(['__now', 'a', 'a:live']);
  });

  it('draws a point at the highest and the lowest value, after every other series', () => {
    const ref: PlotReference = { key: '__ref:0', color: '#e53935', lineStyle: 'dashed', value: 5, axisIndex: 0 };
    const option = run([marked(T, [4, 9, 1, 6])], { references: [ref] });
    expect(ids(option).slice(-3)).toEqual(['__ref:0', 'a:max', 'a:min']);
    const [max, min] = markers(option);
    expect(max.data[0].value).toEqual([T[1], 9]);
    expect(min.data[0].value).toEqual([T[2], 1]);
    expect(max.data[0].label.formatter).toContain('9 W');
  });

  it('counts only the points in the window, and leaves out gaps', () => {
    const t = [NOW - 8 * HOUR, NOW - 4 * HOUR, NOW - 3 * HOUR, NOW];
    const [max, min] = markers(run([marked(t, [100, 5, NaN, 7])]));
    expect(max.data[0].value[1]).toBe(7);
    expect(min.data[0].value[1]).toBe(5);
  });

  it('draws one marker for a flat line, and none for a line with no values', () => {
    expect(markers(run([marked(T, [3, 3, 3, 3])])).map((s) => s.id)).toEqual(['a:max']);
    expect(markers(run([marked(T, [NaN, NaN, NaN, NaN])]))).toEqual([]);
  });

  it('skips values a log scale cannot draw, and stacked areas', () => {
    const log: PlotInput['axes'] = [{ position: 'left', show: true, log: true }];
    const [max, min] = markers(run([marked(T, [-5, 4, 0, 9])], { axes: log }));
    expect([max.data[0].value[1], min.data[0].value[1]]).toEqual([9, 4]);
    expect(markers(run([marked(T, [4, 9, 1, 6], { stack: 's' })]))).toEqual([]);
  });

  it('keeps the labels inside the plot', () => {
    const [max, min] = markers(run([marked(T, [4, 9, 1, 6])]));
    const at = (x: number, y: number) => ({ rect: { x, y, width: 6, height: 6 }, labelRect: { width: 60, height: 28 } });
    // Mid plot: the highest above its point, the lowest below.
    expect(max.labelLayout(at(200, 100))).toMatchObject({ align: 'center', verticalAlign: 'bottom' });
    expect(min.labelLayout(at(200, 100))).toMatchObject({ align: 'center', verticalAlign: 'top' });
    // Near the top the label goes below, near the bottom above, near the edges it turns inwards.
    // The plot (x 40 to 360, y 20 to 170) is smaller than the chart: the scales and time labels sit outside it.
    expect(max.labelLayout(at(200, 30))).toMatchObject({ verticalAlign: 'top' });
    expect(min.labelLayout(at(200, 150))).toMatchObject({ verticalAlign: 'bottom' });
    expect(max.labelLayout(at(50, 100)).align).toBe('left');
    expect(max.labelLayout(at(345, 100)).align).toBe('right');
  });

  it('fades and dims with its line', () => {
    const a = marked(T, [4, 9, 1, 6]);
    const dim = (focus: string) => (focusPatch({ ...input(NOW, [a]), focus }).series as { id: string; itemStyle?: { opacity: number } }[]).filter((s) => /:(min|max)$/.test(s.id));
    expect(dim('other').map((s) => s.itemStyle?.opacity)).toEqual([FOCUS_DIM, FOCUS_DIM]);
    expect(markers(buildOption({ ...input(NOW, [{ ...a, faded: true }]) })).map((s) => s.itemStyle.opacity)).toEqual([0.3, 0.3]);
  });
});
