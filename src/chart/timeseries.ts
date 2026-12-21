import type { CardConfig, Curve, GridStyle, LineStyle } from '../config';
import { HOUR } from '../time/duration';
import { containsNow, type TimeWindow } from '../time/range';
import { toRgb, withAlpha, type Theme } from './theme';

const gridLine = (style: GridStyle, color: string) => ({
  show: style !== 'none',
  lineStyle: { color, type: style === 'dashed' ? [4, 4] : 'solid' },
});

export interface PlotSeries {
  key: string;
  name: string;
  color: string;
  curve: Curve;
  lineStyle: LineStyle;
  fill: boolean;
  /** An even fill at this opacity; without it the fill fades from the line downwards. */
  fillOpacity?: number;
  width: number;
  faded: boolean;
  /** Drawn moved in time (yesterday shown today): its last point is not the present. */
  shifted: boolean;
  axisIndex: number;
  /** Already thinned to the chart width; NaN values are gaps. */
  data: { t: number[]; v: number[] };
  /** Lines with the same stack id pile up as areas; their points share timestamps. */
  stack?: string;
  /** A shaded range behind the line, between two values at the same timestamps as `data`. */
  band?: { low: number[]; high: number[]; opacity: number };
  /** show_extrema: writes a value with its unit; markers at the lowest and highest point in view. */
  extrema?: (value: number) => string;
  /** color_thresholds: steps in the row's own unit, `factor` takes them to the scale's unit; colours are resolved; `blend` is color_thresholds_blend. */
  thresholds?: { steps: { value: number; color: string }[]; base: string; factor: number; blend?: number };
}

/** One entity's bars, already placed: each bar spans start to end in time and low to high in value. */
export interface PlotBar {
  key: string;
  color: string;
  faded: boolean;
  axisIndex: number;
  bars: BarShape[];
}

export interface BarShape {
  start: number;
  end: number;
  low: number;
  high: number;
}

/** Shaded stretches behind the lines while an entity is on. */
export interface PlotBand {
  key: string;
  color: string;
  faded: boolean;
  spans: { start: number; end: number }[];
}

/** One strip of the timeline. */
export interface PlotTimelineRow {
  key: string;
  name: string;
  faded: boolean;
  /** Parts with no colour (unavailable or unknown) are drawn striped. */
  /** `duration` follows the state label where it fits whole. */
  segments: { start: number; end: number; color?: string; label: string; duration?: string }[];
}

export interface TimelineSettings {
  rows: PlotTimelineRow[];
  rowHeight: number;
  names: boolean;
  labels: boolean;
  /** Left and right edges of the plot above, in pixels, so the strips line up with it. */
  inset?: { left: number; right: number };
}

export interface PlotAxis {
  position: 'left' | 'right';
  show: boolean;
  unit?: string;
  min?: number;
  max?: number;
  /** Bars stand on zero, so their scale includes it. */
  zero?: boolean;
  /** A logarithmic scale: values at or below zero are gaps and the range never reaches zero. */
  log?: boolean;
}

/** A flat line at a fixed value, drawn after every other series; `key` is its series id. */
export interface PlotReference {
  key: string;
  name?: string;
  color: string;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  value: number;
  axisIndex: number;
}

export interface PlotInput {
  window: TimeWindow;
  /** Edges of the time axis: the window plus any space before and after it. */
  axisStart: number;
  axisEnd: number;
  /** Space above the highest and below the lowest value, as fractions of the value range. */
  yPadding: { top: number; bottom: number };
  now: number;
  /** Whether a pixel lies inside the plot; the extrema labels use it to stay inside. */
  inPlot?: (x: number, y: number) => boolean;
  series: PlotSeries[];
  bars: PlotBar[];
  bands: PlotBand[];
  /** Lines at fixed values; none unless the card sets reference_lines. */
  references?: PlotReference[];
  timeline?: TimelineSettings;
  /** False when every entity is a timeline strip: only the strips are drawn. */
  hasMain: boolean;
  axes: PlotAxis[];
  theme: Theme;
  fadedOpacity: number;
  fadeRescale: boolean;
  /** The row whose value the pointer rests on: it stays bright and the others step back. */
  focus?: string;
  animation: boolean;
  showNowLine: boolean;
  xAxis: CardConfig['xAxis'];
  yAxis: CardConfig['yAxis'];
  splitNumber: number;
  /** The card's corner_radius: ECharts draws on a canvas and cannot read the CSS variable. */
  cornerRadius: number;
  /** Counts the card's draws; see drawnId. */
  draw?: number;
  axisTime(ms: number): string;
  cursorTime(ms: number): string;
  axisNumber(value: number): string;
}

/**
 * Axis ticks on whole local hours when a spring clock change falls between the
 * window's first midnight (just before it, for zones that change at midnight)
 * and its end. ECharts steps from the skipped hour there
 * (2:00 becomes 3:00, then 5:00, 7:00), so its ticks land on odd hours. Undefined
 * elsewhere, and for steps ECharts places right (one hour, or half a day and up).
 */
export function springTicks(start: number, end: number, splitNumber: number): number[] | undefined {
  const approx = (end - start) / splitNumber / HOUR;
  const midnight = new Date(start).setHours(0, 0, 0, 0);
  if (approx <= 2 || approx >= 12 || new Date(end).getTimezoneOffset() >= new Date(midnight - 1).getTimezoneOffset()) return undefined;
  // ECharts' own hour step for this spacing.
  const step = approx > 6 ? 6 : approx > 3.5 ? 4 : 2;
  const ticks: number[] = [];
  for (let t = new Date(start).setMinutes(0, 0, 0); t <= end; t += HOUR) {
    if (t >= start && new Date(t).getHours() % step === 0) ticks.push(t);
  }
  return ticks;
}

const NOW_LINE_ID = '__now';
export const FOCUS_DIM = 0.2;
const LIVE_SLACK = 5 * 60_000;

/**
 * A new id on each draw for the series with symbols: ECharts keeps the previous draw's data in
 * such a series' view, and that data holds the whole previous chart model.
 */
const drawnId = (id: string, input: PlotInput): string => (input.draw ? `${id}:${input.draw}` : id);

/** How strongly a row is drawn: the row in focus stands out, the others and faded rows step back. */
function strength(input: PlotInput, key: string, faded: boolean): number {
  if (input.focus) return input.focus === key ? 1 : FOCUS_DIM;
  return faded ? input.fadedOpacity : 1;
}
const NAME_SIZE = 11;
const ROW_GAP = 4;

/** Names show above the strips unless timeline_names is off or every strip's entity has show_name off. */
export const stripNames = (names: boolean, rows: { showName: boolean }[]): boolean => names && rows.some((row) => row.showName);

/** Height of the timeline strips in pixels, names included. */
export function timelineHeight(rows: number, rowHeight: number, names: boolean): number {
  return rows ? rows * (rowHeight + ROW_GAP + (names ? NAME_SIZE + 4 : 0)) : 0;
}

/** Room under the plot for the time labels. */
export function timeLabelHeight(xAxis: CardConfig['xAxis']): number {
  return xAxis.show ? xAxis.labelSize + 12 : 4;
}

/** Takes what a log axis cannot draw (values and reference lines at or below zero) out of the input. */
function withoutNonPositive(input: PlotInput): PlotInput {
  const log = (axisIndex: number) => input.axes[axisIndex]?.log;
  if (!input.axes.some((axis) => axis.log)) return input;
  const positive = (v: number) => (v > 0 ? v : NaN);
  return {
    ...input,
    series: input.series.map((s) =>
      log(s.axisIndex)
        ? {
            ...s,
            data: { t: s.data.t, v: s.data.v.map(positive) },
            band: s.band && { ...s.band, low: s.band.low.map(positive), high: s.band.high.map(positive) },
          }
        : s,
    ),
    references: input.references?.filter((r) => !log(r.axisIndex) || r.value > 0),
  };
}

export function buildOption(plot: PlotInput): Record<string, unknown> {
  const input = withoutNonPositive(plot);
  const { theme, window } = input;
  const font = (size: number) => ({ color: theme.secondaryText, fontSize: size, fontFamily: theme.fontFamily });
  const extents = input.fadeRescale ? brightExtents(input) : [];
  const strips = input.timeline?.rows.length ? input.timeline : undefined;
  const main = input.hasMain || !strips;
  const nowShown =
    input.showNowLine && input.now >= window.start && input.now <= Math.max(window.end + 60_000, input.axisEnd);

  const yAxis: Record<string, unknown>[] = [];
  const series: Record<string, unknown>[] = [];
  const grid: Record<string, unknown>[] = [];
  const xAxis: Record<string, unknown>[] = [];
  const labelRoom = timeLabelHeight(input.xAxis);
  const stripHeight = strips ? timelineHeight(strips.rows.length, strips.rowHeight, strips.names) : 0;
  const top = input.yAxis.units && input.yAxis.show ? 22 : 10;

  const ticks = springTicks(input.axisStart, input.axisEnd, input.splitNumber);
  const timeAxis = (gridIndex: number, labels: boolean, line: boolean, grid: GridStyle) => ({
    type: 'time',
    gridIndex,
    min: input.axisStart,
    max: input.axisEnd,
    splitNumber: input.splitNumber,
    axisLine: { show: line, lineStyle: { color: theme.divider } },
    // The grid lines follow the ticks, and ECharts draws them at the window's edges too.
    axisTick: { show: false, customValues: ticks && [input.axisStart, ...ticks, input.axisEnd] },
    axisLabel: {
      ...font(input.xAxis.labelSize),
      show: labels && input.xAxis.show,
      hideOverlap: true,
      customValues: ticks,
      formatter: (value: number) => input.axisTime(value),
    },
    splitLine: gridLine(grid, theme.divider),
    axisPointer: {
      show: true,
      snap: false,
      type: 'line',
      triggerTooltip: false,
      lineStyle: { color: theme.secondaryText, width: 1, opacity: 0.7 },
      // The time under the cursor as a pill in the text colour, the strongest contrast the theme has.
      label: {
        show: labels,
        formatter: (p: { value: number | string }) => input.cursorTime(Number(p.value)),
        color: theme.background,
        backgroundColor: theme.text,
        fontSize: 11,
        fontWeight: 500,
        fontFamily: theme.fontFamily,
        padding: [3, 8],
        borderRadius: input.cornerRadius,
      },
    },
  });

  if (main) {
    // 8 px on the right leaves room for the dot on a line's live end.
    grid.push({ left: 4, right: 8, top, bottom: strips ? stripHeight + labelRoom + 6 : 4 });
    xAxis.push(timeAxis(0, !strips, true, input.xAxis.grid));
    const padded = paddedBounds(input.yPadding, input.yAxis.zero);
    const paddedZero = paddedBounds(input.yPadding, true);
    // Only one scale draws grid lines, the first with numbers, so the lines meet the numbers.
    const gridAxis = Math.max(0, input.axes.findIndex((axis) => axis.show));
    input.axes.forEach((axis, i) => {
      const bounds = axis.zero ? paddedZero : padded;
      // Zero stays on the axis, so a rescale to the bright lines does not apply to it.
      const fit = !axis.log && (input.yAxis.zero || axis.zero) ? undefined : extents[i];
      // A log axis leaves its range to ECharts (round powers of ten) unless fade_rescale or y_axes sets it;
      // y_axis_zero, the padding and a minimum of 0 do not apply, and nothing here may reach zero.
      const fixed = (v: number | undefined) => (axis.log && !(v! > 0) ? undefined : v);
      yAxis.push({
        type: axis.log ? 'log' : 'value',
        position: axis.position,
        show: axis.show,
        // scale: false makes ECharts include zero.
        scale: !(input.yAxis.zero || axis.zero),
        min: axis.log ? (fixed(axis.min) ?? fit?.min) : (axis.min ?? fit?.min ?? bounds.min),
        max: axis.log ? (fixed(axis.max) ?? fit?.max) : (axis.max ?? fit?.max ?? bounds.max),
        splitNumber: 4,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          ...font(input.yAxis.labelSize),
          show: input.yAxis.show,
          // Edges set by the space settings fall on odd numbers such as 38.2; label
          // only the round values between them, unless the edge was fixed by hand.
          showMinLabel: axis.min !== undefined,
          showMaxLabel: axis.max !== undefined,
          hideOverlap: true,
          formatter: (value: number) => input.axisNumber(value),
        },
        splitLine: i === gridAxis ? gridLine(input.yAxis.grid, theme.divider) : { show: false },
      });
    });
    if (input.bands.length || nowShown) {
      // A hidden 0 to 1 scale for things that span the plot from top to bottom.
      yAxis.push({ type: 'value', show: false, min: 0, max: 1 });
      const full = yAxis.length - 1;
      for (const band of input.bands) series.push(bandSeries(band, full, input));
      if (nowShown) series.push({ ...nowLine(input.now, 0, full, theme, isLive(input)), id: drawnId(NOW_LINE_ID, input) });
    }
    for (const bar of input.bars) series.push(barSeries(bar, input));
    for (const line of input.series) if (line.band) series.push(rangeSeries(line, input));
    for (const line of input.series) series.push(lineSeries(line, input));
    // In reverse, so where end dots overlap the first entity's stays on top.
    for (const line of [...input.series].reverse()) {
      const tip = liveTip(line, input);
      if (tip) series.push(tip);
    }
    for (const reference of input.references ?? []) series.push(referenceSeries(reference, input));
    for (const line of input.series) series.push(...extremaSeries(line, input));
  }

  if (strips) {
    const gridIndex = grid.length;
    const inset = strips.inset ?? { left: 40, right: 4 };
    grid.push(
      main
        ? { left: inset.left, right: inset.right, bottom: labelRoom, height: stripHeight, outerBoundsMode: 'none' }
        : { left: 4, right: 4, top: 4, bottom: 4 },
    );
    xAxis.push(timeAxis(gridIndex, true, false, 'none'));
    yAxis.push({ type: 'value', gridIndex, show: false, min: 0, max: 1 });
    const axisIndex = yAxis.length - 1;
    series.push(timelineFrame(strips, gridIndex, axisIndex, input));
    // A for loop: an arrow function here would put `series` into the context the axis formatters keep.
    for (let r = 0; r < strips.rows.length; r++) series.push(timelineSeries(strips.rows[r], r, strips, gridIndex, axisIndex, input));
    if (nowShown) {
      series.push({ ...nowLine(input.now, gridIndex, axisIndex, theme, !main && isLive(input)), id: drawnId(`${NOW_LINE_ID}-strips`, input) });
    }
  }

  return {
    animation: input.animation,
    animationDuration: 300,
    animationDurationUpdate: 300,
    textStyle: { fontFamily: theme.fontFamily },
    grid,
    xAxis,
    yAxis,
    // The cursor line follows the pointer across the plot and the strips; the
    // values row and the card's own tooltip read the time from it.
    axisPointer: { triggerOn: 'mousemove|click', animation: false, link: [{ xAxisIndex: 'all' }] },
    series,
  };
}

/**
 * A vertical gradient for color_thresholds, in canvas pixels (`global`), so the colours change where
 * the axis puts the values on screen, not where the data's range would. `steps` are sorted by value;
 * `toPixel` is the scale's own mapping. Undefined when the plot is not laid out.
 *
 * A threshold has its full colour at its value. `blend` (0 to 100, per cent) is the share of the band
 * below it, down to the next threshold, over which that colour fades into the colour below; 0 is a hard
 * edge. The lowest threshold's band runs down to `bottom`, the plot's bottom edge. When a fade starts or ends
 * outside the plot, the gradient reaches past the plot, so the part in view keeps its true colour.
 */
export function thresholdGradient(
  steps: { value: number; color: string }[],
  base: string,
  toPixel: (value: number) => number,
  top: number,
  bottom: number,
  factor = 1,
  blend = 0,
): { type: 'linear'; x: number; y: number; x2: number; y2: number; global: true; colorStops: { offset: number; color: string }[] } | undefined {
  if (!(bottom > top)) return undefined;
  const share = Math.min(100, Math.max(0, Number.isFinite(blend) ? blend : 0)) / 100;
  // Pixel heights from the highest threshold down; they never go back up.
  const ys: number[] = [];
  for (let i = steps.length - 1; i >= 0; i--) {
    let y = toPixel(steps[i].value * factor);
    // A log scale has no place for zero or below: that edge is the bottom, so the colour covers the whole line.
    if (!Number.isFinite(y) && steps[i].value * factor <= 0) y = bottom;
    if (!Number.isFinite(y)) return undefined;
    ys.push(ys.length ? Math.max(y, ys[ys.length - 1]) : y);
  }
  // Hard edges outside the plot are clamped to it; a fade keeps its real size.
  let low = top;
  let high = bottom;
  if (share > 0) {
    for (const y of ys) {
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
  }
  const offset = (y: number) => Math.min(1, Math.max(0, (y - low) / (high - low)));
  const colorStops: { offset: number; color: string }[] = [];
  let from = 0;
  for (let k = 0; k < ys.length; k++) {
    const color = steps[steps.length - 1 - k].color;
    colorStops.push({ offset: from, color }, { offset: offset(ys[k]), color });
    // The colour below starts once the fade ends, a share of the way down to the next threshold or the plot's bottom.
    const end = k + 1 < ys.length ? ys[k + 1] : Math.max(bottom, ys[k]);
    from = offset(ys[k] + share * (end - ys[k]));
  }
  colorStops.push({ offset: from, color: base }, { offset: 1, color: base });
  return { type: 'linear', x: 0, y: low, x2: 0, y2: high, global: true, colorStops };
}

/**
 * The line colours for color_thresholds, merged by id after ECharts has laid the plot out. Run it
 * after every setOption that can move a y range or a line, as the full draw does.
 */
export function thresholdPatch(
  input: PlotInput,
  toPixel: (axisIndex: number, value: number) => number,
  top: number,
  bottom: number,
): { series: Record<string, unknown>[] } | undefined {
  const series: Record<string, unknown>[] = [];
  for (const s of input.series) {
    const t = s.thresholds;
    const color = t && thresholdGradient(t.steps, t.base, (value) => toPixel(s.axisIndex, value), top, bottom, t.factor, t.blend);
    if (color) series.push({ id: s.key, lineStyle: { color } });
  }
  return series.length ? { series } : undefined;
}

/**
 * Only what line focus changes, merged by id into the chart already drawn: no data, so the
 * lines are not rebuilt. Lines take opacities and z; the custom series take a new renderItem,
 * since their opacity sits inside it.
 */
export function focusPatch(input: PlotInput): { series: Record<string, unknown>[] } {
  const strips = input.timeline?.rows.length ? input.timeline : undefined;
  const series: Record<string, unknown>[] = [];
  const renderOnly = (s: Record<string, unknown>) => ({ id: s.id, renderItem: s.renderItem });
  if (input.hasMain || !strips) {
    for (const band of input.bands) series.push(renderOnly(bandSeries(band, 0, input)));
    for (const bar of input.bars) series.push(renderOnly(barSeries(bar, input)));
    for (const s of input.series) {
      if (s.band) series.push(renderOnly(rangeSeries(s, input)));
      const opacity = strength(input, s.key, s.faded);
      series.push({
        id: s.key,
        z: input.focus === s.key ? 3 : s.faded ? 1 : s.key.endsWith('@before') ? 1.5 : 2,
        lineStyle: { opacity: s.lineStyle === 'none' ? 0 : opacity },
        itemStyle: { opacity },
        // A line without an area must not get one.
        ...(s.stack || s.fill ? { areaStyle: { opacity: s.stack ? opacity * 0.5 : opacity } } : {}),
      });
      if (liveTip(s, input)) series.push({ id: drawnId(`${s.key}:live`, input), itemStyle: { opacity: strength(input, s.key, false) } });
      if (s.extrema) for (const end of ['max', 'min']) series.push({ id: drawnId(`${s.key}:${end}`, input), itemStyle: { opacity }, label: { opacity } });
    }
  }
  strips?.rows.forEach((row, r) => series.push(renderOnly(timelineSeries(row, r, strips, 0, 0, input))));
  return { series };
}

/**
 * Bars side by side in each period, or piled up where `stacked` is true. With
 * a list, rows marked true pile up in one slot and the others (ratios, which
 * cannot be added up) stand beside it.
 */
export function placeBars(
  rows: { t: number[]; end: number[]; v: number[] }[],
  stacked: boolean | boolean[],
): BarShape[][] {
  const out: BarShape[][] = rows.map(() => []);
  const piles = rows.map((_, k) => (Array.isArray(stacked) ? Boolean(stacked[k]) : stacked));
  const anyPile = piles.some(Boolean);
  // The pile takes the first slot; every other row gets one of its own.
  const slots: number[] = [];
  let next = anyPile ? 1 : 0;
  piles.forEach((pile) => slots.push(pile ? 0 : next++));
  const count = Math.max(1, next);
  const up = new Map<number, number>();
  const down = new Map<number, number>();
  rows.forEach((row, k) => {
    row.t.forEach((start, i) => {
      const value = row.v[i];
      if (!Number.isFinite(value) || (piles[k] && value === 0)) return;
      const end = row.end[i];
      const room = (end - start) * 0.1;
      const width = (end - start - 2 * room) / count;
      const from = start + room + slots[k] * width;
      if (piles[k]) {
        const pile = value > 0 ? up : down;
        const base = pile.get(start) ?? 0;
        pile.set(start, base + value);
        out[k].push({ start: from, end: from + width, low: base, high: base + value });
      } else {
        out[k].push({ start: from, end: from + width, low: Math.min(0, value), high: Math.max(0, value) });
      }
    });
  });
  return out;
}

function barSeries(bar: PlotBar, input: PlotInput): Record<string, unknown> {
  const opacity = strength(input, bar.key, bar.faded);
  return {
    type: 'custom',
    id: bar.key,
    yAxisIndex: bar.axisIndex,
    data: bar.bars.map((b) => [b.start, b.end, b.low, b.high]),
    encode: { x: [0, 1], y: [2, 3] },
    clip: true,
    silent: true,
    z: bar.faded ? 1 : 2,
    animation: input.animation,
    renderItem: (params: CustomParams, api: CustomApi) => {
      const low = api.value(2);
      const high = api.value(3);
      const topLeft = api.coord([api.value(0), high]);
      const bottomRight = api.coord([api.value(1), low]);
      // On a log scale zero has no position: a bar stands on the bottom edge, and one at or below zero is not drawn.
      if (!Number.isFinite(topLeft[1])) return null;
      if (!Number.isFinite(bottomRight[1])) bottomRight[1] = params.coordSys.y + params.coordSys.height;
      // Thin bars with a 2 px gap, centred in their slot, at most 40 px wide.
      const slot = bottomRight[0] - topLeft[0];
      const width = Math.max(1, Math.min(40, slot - 2));
      let top = topLeft[1];
      let bottom = bottomRight[1];
      // A part stacked on another leaves a 2 px gap of card behind it.
      if (low > 0 && bottom - top > 4) bottom -= 2;
      if (high < 0 && bottom - top > 4) top += 2;
      const height = bottom - top;
      // The end away from zero is rounded: the top of a bar, the bottom of one below zero.
      const r = Math.min(width >= 8 ? 4 : width >= 4 ? 2 : 0, height / 2) * (input.cornerRadius / 20);
      return {
        type: 'rect',
        shape: { x: topLeft[0] + (slot - width) / 2, y: top, width, height, r: high <= 0 && low < 0 ? [0, 0, r, r] : [r, r, 0, 0] },
        style: { fill: bar.color, opacity },
      };
    },
  };
}

function bandSeries(band: PlotBand, axisIndex: number, input: PlotInput): Record<string, unknown> {
  const fill = withAlpha(band.color, 0.14 * strength(input, band.key, band.faded));
  return {
    type: 'custom',
    id: band.key,
    yAxisIndex: axisIndex,
    data: band.spans.map((span) => [span.start, span.end]),
    encode: { x: [0, 1] },
    clip: true,
    silent: true,
    z: 0,
    animation: false,
    renderItem: (params: CustomParams, api: CustomApi) => {
      const box = params.coordSys;
      const x0 = api.coord([api.value(0), 0])[0];
      const x1 = api.coord([api.value(1), 0])[0];
      return { type: 'rect', shape: { x: x0, y: box.y, width: Math.max(1, x1 - x0), height: box.height }, style: { fill } };
    },
  };
}

/** The track behind each strip, and the entity names above them. */
function timelineFrame(
  strips: TimelineSettings,
  gridIndex: number,
  axisIndex: number,
  input: PlotInput,
): Record<string, unknown> {
  const { theme } = input;
  const nameRoom = strips.names ? NAME_SIZE + 4 : 0;
  return {
    type: 'custom',
    id: '__strips',
    xAxisIndex: gridIndex,
    yAxisIndex: axisIndex,
    data: strips.rows.map((_, r) => [input.axisStart, input.axisEnd, r]),
    encode: { x: [0, 1] },
    silent: true,
    animation: false,
    z: 0,
    renderItem: (params: CustomParams, api: CustomApi) => {
      const box = params.coordSys;
      const r = api.value(2);
      const row = strips.rows[r];
      const block = box.height / strips.rows.length;
      const top = box.y + r * block;
      const height = Math.max(2, block - ROW_GAP - nameRoom);
      const children: Record<string, unknown>[] = [
        {
          type: 'rect',
          shape: { x: box.x, y: top + nameRoom, width: box.width, height, r: Math.min(4, height / 2) * (input.cornerRadius / 20) },
          style: { fill: theme.divider, opacity: row.faded ? input.fadedOpacity : 0.6 },
        },
      ];
      if (strips.names) {
        children.push({
          type: 'text',
          x: box.x,
          y: top + nameRoom / 2,
          style: {
            text: row.name,
            fill: theme.secondaryText,
            font: `${NAME_SIZE}px ${theme.fontFamily}`,
            verticalAlign: 'middle',
            opacity: row.faded ? 0.5 : 1,
            width: box.width,
            overflow: 'truncate',
          },
        });
      }
      return { type: 'group', children };
    },
  };
}

function timelineSeries(
  row: PlotTimelineRow,
  r: number,
  strips: TimelineSettings,
  gridIndex: number,
  axisIndex: number,
  input: PlotInput,
): Record<string, unknown> {
  const { theme } = input;
  const nameRoom = strips.names ? NAME_SIZE + 4 : 0;
  const opacity = strength(input, row.key, row.faded);
  const labelSize = Math.min(12, Math.max(9, strips.rowHeight - 8));
  return {
    type: 'custom',
    id: row.key,
    xAxisIndex: gridIndex,
    yAxisIndex: axisIndex,
    data: row.segments.map((segment, i) => [segment.start, segment.end, i]),
    encode: { x: [0, 1] },
    clip: true,
    silent: true,
    animation: false,
    z: 2,
    renderItem: (params: CustomParams, api: CustomApi) => {
      const box = params.coordSys;
      const segment = row.segments[api.value(2)];
      const block = box.height / strips.rows.length;
      const top = box.y + r * block + nameRoom;
      const height = Math.max(2, block - ROW_GAP - nameRoom);
      const x0 = Math.max(box.x, api.coord([api.value(0), 0])[0]);
      const x1 = Math.min(box.x + box.width, api.coord([api.value(1), 0])[0]);
      if (x1 - x0 < 0.5) return null;
      const fill = segment.color ?? stripes(theme.secondaryText);
      // Each stretch is its own rounded block with a 1 px gap, once there is room for it.
      const gap = x1 - x0 > 3 ? 1 : 0;
      const round = x1 - x0 > 8 ? Math.min(4, height / 2) * (input.cornerRadius / 20) : 0;
      const children: Record<string, unknown>[] = [
        { type: 'rect', shape: { x: x0, y: top, width: x1 - x0 - gap, height, r: round }, style: { fill, opacity } },
      ];
      const state = strips.labels ? segment.label : '';
      const full = segment.duration ? (state ? `${state} · ${segment.duration}` : segment.duration) : state;
      // A rough text width: the length shows only when it fits whole, while a long state name is cut short.
      const text = full !== state && full.length * labelSize * 0.6 <= x1 - x0 - 8 ? full : state;
      if (segment.color && text && x1 - x0 > 44 && height >= 12) {
        children.push({
          type: 'text',
          x: x0 + 4,
          y: top + height / 2,
          style: {
            text,
            fill: readableOn(segment.color, theme),
            font: `${labelSize}px ${theme.fontFamily}`,
            verticalAlign: 'middle',
            width: x1 - x0 - 8,
            overflow: 'truncate',
            opacity,
          },
        });
      }
      return { type: 'group', children };
    },
  };
}

const stripeCache = new Map<string, unknown>();

/**
 * Diagonal stripes for stretches with no state (unavailable or unknown), so
 * they cannot be mistaken for a grey state such as standby.
 */
export function stripes(color: string): unknown {
  let pattern = stripeCache.get(color);
  if (pattern) return pattern;
  const canvas = typeof document === 'undefined' ? undefined : document.createElement('canvas');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return 'transparent';
  canvas.width = 6;
  canvas.height = 6;
  ctx.strokeStyle = withAlpha(color, 0.55);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  // One stripe across the tile and its two ends at the corners, so tiles join up.
  for (const [x0, y0, x1, y1] of [[0, 6, 6, 0], [-1, 1, 1, -1], [5, 7, 7, 5]]) {
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
  }
  ctx.stroke();
  pattern = { image: canvas, repeat: 'repeat' };
  stripeCache.set(color, pattern);
  return pattern;
}

/** Dark or light text, whichever reads better on `color`. */
function readableOn(color: string, theme: Theme): string {
  if (color.startsWith('rgba')) return theme.text;
  const rgb = toRgb(color);
  if (!rgb) return theme.text;
  const [r, g, b] = rgb.map((c) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1a1a1a' : '#ffffff';
}

interface CustomParams {
  dataIndex: number;
  coordSys: { x: number; y: number; width: number; height: number };
}

interface CustomApi {
  value(dimension: number): number;
  coord(point: [number, number]): number[];
}

/**
 * The shaded range between a line and another value, drawn as one polygon per
 * unbroken run so neighbouring slots show no seams. Its data carries both
 * values, so the scale makes room for them.
 */
function rangeSeries(s: PlotSeries, input: PlotInput): Record<string, unknown> {
  const band = s.band as NonNullable<PlotSeries['band']>;
  const { t } = s.data;
  const fill = withAlpha(s.color, band.opacity * strength(input, s.key, s.faded));
  const step = s.curve === 'step';
  const runs: number[][] = [];
  let run: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (Number.isFinite(band.low[i]) && Number.isFinite(band.high[i])) run.push(i);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return {
    type: 'custom',
    id: `${s.key}:range`,
    yAxisIndex: s.axisIndex,
    data: t.map((time, i) => [time, band.low[i], band.high[i]]),
    encode: { x: 0, y: [1, 2] },
    clip: true,
    silent: true,
    z: s.faded ? 0 : 1,
    animation: false,
    renderItem: (params: CustomParams, api: CustomApi) => {
      if (params.dataIndex !== 0) return null;
      const edge = (indices: number[], values: number[]) => {
        const points: number[][] = [];
        indices.forEach((i, k) => {
          points.push(api.coord([t[i], values[i]]));
          // A step holds each value until the next point, as the line does.
          if (step && k < indices.length - 1) points.push(api.coord([t[indices[k + 1]], values[i]]));
        });
        return points;
      };
      return {
        type: 'group',
        children: runs.map((indices) => ({
          type: 'polygon',
          shape: { points: [...edge(indices, band.high), ...edge(indices, band.low).reverse()] },
          style: { fill },
        })),
      };
    },
  };
}

const dash = (style: LineStyle) => (style === 'dashed' ? [6, 4] : style === 'dotted' ? [1, 4] : 'solid');

/** Two points across the whole time axis, so a drag shows the line without a rebuild; the name sits above its left end. */
function referenceSeries(r: PlotReference, input: PlotInput): Record<string, unknown> {
  const left: [number, number] = [input.axisStart, r.value];
  const label = {
    show: true,
    position: 'top',
    align: 'left',
    distance: 2,
    formatter: r.name,
    color: r.color,
    fontSize: NAME_SIZE,
    fontFamily: input.theme.fontFamily,
  };
  return {
    type: 'line',
    id: r.key,
    name: r.name,
    yAxisIndex: r.axisIndex,
    // ECharts writes a line's labels on its symbols, so the named point gets one of size 0.
    data: [r.name ? { value: left, label, symbol: 'circle', symbolSize: 0 } : left, [input.axisEnd, r.value]],
    symbol: 'none',
    silent: true,
    z: 1,
    animation: input.animation,
    lineStyle: { color: r.color, width: 1.5, type: dash(r.lineStyle) },
    emphasis: { disabled: true },
  };
}

function lineSeries(s: PlotSeries, input: PlotInput): Record<string, unknown> {
  const opacity = strength(input, s.key, s.faded);
  const hidden = s.lineStyle === 'none';
  const data = new Array<[number, number | null]>(s.data.t.length);
  for (let i = 0; i < data.length; i++) {
    const value = s.data.v[i];
    data[i] = [s.data.t[i], Number.isNaN(value) ? null : value];
  }
  return {
    type: 'line',
    id: s.key,
    name: s.name,
    yAxisIndex: s.axisIndex,
    data,
    showSymbol: false,
    symbol: 'none',
    smooth: s.curve === 'smooth' ? 0.3 : false,
    smoothMonotone: 'x',
    // A Home Assistant value holds until the next change, so the step comes at the end.
    step: s.curve === 'step' ? 'end' : false,
    connectNulls: false,
    stack: s.stack,
    silent: true,
    // The copy from the window before stays under the current lines.
    z: input.focus === s.key ? 3 : s.faded ? 1 : s.key.endsWith('@before') ? 1.5 : 2,
    animation: input.animation,
    lineStyle: {
      color: s.color,
      width: hidden ? 0 : s.width,
      opacity: hidden ? 0 : opacity,
      type: dash(s.lineStyle),
      cap: 'round',
      join: 'round',
    },
    itemStyle: { color: s.color, opacity },
    areaStyle: s.stack
      ? { opacity: opacity * 0.5, color: s.color }
      : s.fill && s.fillOpacity !== undefined
      ? { opacity, color: withAlpha(s.color, s.fillOpacity) }
      : s.fill
      ? {
          opacity,
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: withAlpha(s.color, 0.24) },
              { offset: 0.6, color: withAlpha(s.color, 0.08) },
              { offset: 1, color: withAlpha(s.color, 0) },
            ],
          },
        }
      : undefined,
    emphasis: { disabled: true },
  };
}

/** A hairline at the present; over the plot it ends in a small dot at the top. */
function nowLine(now: number, xAxisIndex: number, axisIndex: number, theme: Theme, cap = false): Record<string, unknown> {
  return {
    type: 'line',
    id: NOW_LINE_ID,
    xAxisIndex,
    yAxisIndex: axisIndex,
    data: [[now, 0], cap ? { value: [now, 1], symbol: 'circle', symbolSize: 6 } : [now, 1]],
    silent: true,
    animation: false,
    showSymbol: cap,
    symbol: 'none',
    clip: false,
    z: 0,
    itemStyle: { color: theme.secondaryText },
    lineStyle: { color: theme.secondaryText, width: 1, opacity: 0.55 },
    emphasis: { disabled: true },
  };
}

/** Whether the window holds the present; a rolling window's end moves once a minute, so the minute counts. */
function isLive(input: PlotInput): boolean {
  return containsNow(input.window, input.now - 60_000);
}

/**
 * Dots with a label at the highest and lowest point of a line in view, drawn from the points the
 * line itself draws (thinned, converted, log gaps out). A flat line gets one.
 */
function extremaSeries(s: PlotSeries, input: PlotInput): Record<string, unknown>[] {
  if (!s.extrema || s.stack !== undefined) return [];
  const { t, v } = s.data;
  let lo = -1;
  let hi = -1;
  for (let i = 0; i < t.length; i++) {
    if (!(t[i] >= input.window.start && t[i] <= input.window.end) || Number.isNaN(v[i])) continue;
    if (lo < 0 || v[i] < v[lo]) lo = i;
    if (hi < 0 || v[i] > v[hi]) hi = i;
  }
  if (hi < 0) return [];
  const opacity = strength(input, s.key, s.faded);
  const inside = input.inPlot ?? (() => true);
  const mark = (end: 'max' | 'min', i: number) => {
    const above = end === 'max';
    return {
      type: 'line',
      id: drawnId(`${s.key}:${end}`, input),
      yAxisIndex: s.axisIndex,
      data: [{ value: [t[i], v[i]], label: { formatter: `${s.extrema!(v[i])}\n${input.cursorTime(t[i])}` } }],
      symbol: 'circle',
      symbolSize: 7,
      showSymbol: true,
      silent: true,
      animation: false,
      z: 4,
      lineStyle: { width: 0 },
      itemStyle: { color: s.color, borderColor: input.theme.background, borderWidth: 1.5, opacity },
      label: {
        show: true,
        position: above ? 'top' : 'bottom',
        distance: 4,
        color: input.theme.text,
        opacity,
        fontSize: NAME_SIZE,
        fontFamily: input.theme.fontFamily,
        lineHeight: NAME_SIZE + 3,
        // Readable where it crosses a line, which still shows through.
        backgroundColor: withAlpha(input.theme.background, 0.75),
        padding: [1, 3],
        borderRadius: 3,
      },
      // Turned to the other side of its point, or inwards, where the label would leave the plot.
      labelLayout: (p: { rect: { x: number; y: number; width: number; height: number }; labelRect: { width: number; height: number } }) => {
        const x = p.rect.x + p.rect.width / 2;
        const y = p.rect.y + p.rect.height / 2;
        const { width, height } = p.labelRect;
        const fits = (upwards: boolean) =>
          inside(x, upwards ? p.rect.y - 4 - height : p.rect.y + p.rect.height + 4 + height);
        const up = fits(above) ? above : fits(!above) ? !above : above;
        return {
          x,
          y: up ? p.rect.y - 4 : p.rect.y + p.rect.height + 4,
          align: !inside(x - width / 2, y) ? 'left' : !inside(x + width / 2, y) ? 'right' : 'center',
          verticalAlign: up ? 'bottom' : 'top',
          // Two rows' markers close together: their labels move apart.
          moveOverlap: 'shiftY',
        };
      },
      emphasis: { disabled: true },
    };
  };
  return hi === lo || v[hi] === v[lo] ? [mark('max', hi)] : [mark('max', hi), mark('min', lo)];
}

/** A dot on the last point of each line that reaches the present, ringed in the card colour. */
function liveTip(s: PlotSeries, input: PlotInput): Record<string, unknown> | undefined {
  if (s.stack !== undefined || s.lineStyle === 'none' || s.faded || s.shifted || !isLive(input)) return undefined;
  const { t, v } = s.data;
  let i = t.length - 1;
  while (i >= 0 && Number.isNaN(v[i])) i--;
  if (i < 0 || t[i] < input.now - LIVE_SLACK || t[i] > input.now + 60_000) return undefined;
  // clip is off, so a value beyond a fixed axis bound would land outside the plot.
  const axis = input.axes[s.axisIndex];
  if ((axis?.min !== undefined && v[i] < axis.min) || (axis?.max !== undefined && v[i] > axis.max)) return undefined;
  return {
    type: 'line',
    id: drawnId(`${s.key}:live`, input),
    yAxisIndex: s.axisIndex,
    data: [[t[i], v[i]]],
    symbol: 'circle',
    symbolSize: 8,
    showSymbol: true,
    silent: true,
    animation: false,
    clip: false,
    z: 3,
    lineStyle: { width: 0 },
    itemStyle: { color: s.color, borderColor: input.theme.background, borderWidth: 2, opacity: strength(input, s.key, false) },
    emphasis: { disabled: true },
  };
}

/** Axis ranges from the bright (not faded) lines only, rounded to tidy steps. */
function brightExtents(input: PlotInput): ({ min: number; max: number } | undefined)[] {
  const { start, end } = input.window;
  return input.axes.map((_, axisIndex) => {
    let low = Infinity;
    let high = -Infinity;
    for (const s of input.series) {
      if (s.axisIndex !== axisIndex || s.faded) continue;
      for (let i = 0; i < s.data.t.length; i++) {
        const t = s.data.t[i];
        if (t < start || t > end) continue;
        for (const value of [s.data.v[i], s.band?.low[i] ?? NaN, s.band?.high[i] ?? NaN]) {
          if (Number.isNaN(value)) continue;
          if (value < low) low = value;
          if (value > high) high = value;
        }
      }
    }
    // A reference line outside the bright lines stays in view.
    for (const r of input.references ?? []) {
      if (r.axisIndex !== axisIndex || !Number.isFinite(low)) continue;
      low = Math.min(low, r.value);
      high = Math.max(high, r.value);
    }
    if (!Number.isFinite(low)) return undefined;
    if (input.axes[axisIndex].log) return low === high ? { min: low / 2, max: high * 2 } : { min: low, max: high };
    // A flat line at zero gets 0 to 1, as paddedBounds does, not a scale that runs below zero.
    if (low === 0 && high === 0) return { min: 0, max: 1 };
    if (low === high) {
      low -= 1;
      high += 1;
    }
    const range = high - low;
    return { min: low - range * input.yPadding.bottom, max: high + range * input.yPadding.top };
  });
}

type Extent = { min: number; max: number };

/**
 * Scale edges that leave a share of the value range empty above the highest
 * and below the lowest value; at 0 the scale ends exactly at the value. With
 * "include zero", a scale of positive values still starts at 0.
 */
export function paddedBounds(
  pad: { top: number; bottom: number },
  zero: boolean,
): { min: (e: Extent) => number; max: (e: Extent) => number } {
  const span = (e: Extent) => e.max - e.min || Math.abs(e.max) || 1;
  // A flat line at zero, such as solar power at night, gets a scale from 0 to 1, not a sliver around zero.
  const flatZero = (e: Extent) => e.max === 0 && e.min === 0;
  return {
    max: (e) => (flatZero(e) ? 1 : zero && e.max <= 0 ? 0 : e.max + span(e) * pad.top),
    min: (e) => (flatZero(e) ? 0 : zero && e.min >= 0 ? 0 : e.min - span(e) * pad.bottom),
  };
}
