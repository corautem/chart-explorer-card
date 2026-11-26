import { describe, expect, it } from 'vitest';
import { buildOption, type PlotInput, type PlotSeries } from '../src/chart/timeseries';
import type { Theme } from '../src/chart/theme';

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
});
