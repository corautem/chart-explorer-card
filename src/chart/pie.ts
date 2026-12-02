import { sameFamily } from '../units';
import type { Theme } from './theme';

export interface PieSlice {
  name: string;
  value: number;
  color: string;
}

export interface PlotPie {
  key: string;
  /** Slices labelled with their names (states) or with their share only (entities, named in the values row). */
  named: boolean;
  slices: PieSlice[];
}

export interface PieInput {
  pies: PlotPie[];
  donut: boolean;
  theme: Theme;
  animation: boolean;
  hover: boolean;
  width: number;
  height: number;
  /** The card's corner_radius; 20 gives the slices their 4 px corners. */
  cornerRadius: number;
}

/** Centre of pie `i` of `count`, as a share of the chart width. */
export const pieCentre = (i: number, count: number) => (i + 0.5) / count;

/** Outer radius of each of `count` pies, leaving room for the labels outside and the names above. */
export const pieRadius = (width: number, height: number, count: number, named: boolean) =>
  Math.max(20, Math.min(width / (2 * count), height / 2 - (named ? 10 : 0)) * 0.6);

/** A donut's hole, as a share of its outer radius. */
export const DONUT_HOLE = 0.62;

/** A donut's slice as the total reads it: whether it is a meter, its unit and its value already in the common unit. */
export interface TotalSlice {
  meter: boolean;
  unit: string;
  drawn: number;
}

/**
 * What the donut's hole shows: the slices' sum, in the first slice's unit, when
 * every slice is a meter in one unit family and the hole is wide enough (30 px)
 * for a readable number.
 */
export function donutTotal(
  slices: TotalSlice[],
  width: number,
  height: number,
  count: number,
): { total: number; unit: string; hole: number } | undefined {
  if (!slices.length || slices.some((slice) => !slice.meter)) return undefined;
  const unit = slices[0].unit;
  if (!unit || slices.some((slice) => slice.unit !== unit && !sameFamily(slice.unit, unit))) return undefined;
  const hole = pieRadius(width, height, count, count > 1) * DONUT_HOLE;
  if (hole < 30) return undefined;
  return { total: slices.reduce((sum, slice) => sum + slice.drawn, 0), unit, hole };
}

/** Pies side by side: one for the entities' totals, one per entity with states. */
export function buildPieOption(input: PieInput): Record<string, unknown> {
  const { theme } = input;
  const count = Math.max(1, input.pies.length);
  // Room for the labels outside each pie, and for the names above them.
  const named = input.pies.length > 1;
  const radius = pieRadius(input.width, input.height, count, named);
  return {
    animation: input.animation,
    animationDuration: 300,
    animationDurationUpdate: 300,
    textStyle: { fontFamily: theme.fontFamily },
    series: input.pies.map((pie, i) => ({
      type: 'pie',
      id: pie.key,
      center: [`${pieCentre(i, count) * 100}%`, named ? '54%' : '50%'],
      percentPrecision: 0,
      radius: input.donut ? [radius * DONUT_HOLE, radius] : [0, radius],
      // Slices parted by a gap of card, with softened corners.
      padAngle: 1.5,
      startAngle: 90,
      clockwise: true,
      silent: !input.hover,
      emphasis: input.hover ? { scale: true, scaleSize: 4 } : { disabled: true },
      itemStyle: { borderRadius: 4 * (input.cornerRadius / 20), borderWidth: 0 },
      label: {
        show: true,
        position: 'outside',
        formatter: pie.named ? '{b}\n{d}%' : '{d}%',
        color: theme.secondaryText,
        fontSize: 11,
        fontFamily: theme.fontFamily,
        lineHeight: 14,
      },
      labelLine: { show: true, length: 6, length2: 6, lineStyle: { color: theme.divider } },
      data: pie.slices.map((slice) => ({ name: slice.name, value: slice.value, itemStyle: { color: slice.color } })),
    })),
  };
}
