import { fixedLengthMs, parseQuickRange } from './time/duration';
import { PRESET_IDS, parseRangeItem, parseRangeSpec, type RangeItem, type RangeSpec } from './time/range';

export type Curve = 'smooth' | 'straight' | 'step';
export type DataSource = 'auto' | 'history' | 'statistics';
export type GridStyle = 'dashed' | 'solid' | 'none';
export type StatisticKind = 'mean' | 'min' | 'max' | 'state';
/** `none` hides the line, leaving its fill or shaded range. */
export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'none';
/** Where each value sits relative to its entity name. */
export type ValuePosition = 'above' | 'below' | 'left' | 'right';
export const VALUE_ACTIONS = ['more_info', 'line_focus', 'none'] as const;
export type ValueAction = (typeof VALUE_ACTIONS)[number];
export type ValuesColor = 'value' | 'name' | 'both' | 'dot' | 'line' | 'bar_bottom';
/** What timelines and bands tell about the state at the cursor: when it began and ended, how long it lasted, or both. */
export type StateTimes = 'off' | 'start_end' | 'duration' | 'both';
/** The time a timeline or band spent in a state over the window, alone or with how many times. */
export type StateTotals = 'off' | 'time' | 'time_count';
/** Where state times and totals show. */
export type StateTimesPlacement = 'values_and_tooltip' | 'tooltip' | 'values';
/** How the values row spreads across the card. */
export type ValuesAlign = 'left' | 'center' | 'right' | 'spread' | 'even';
/** What dragging across the chart does. */
export type DragAction = 'pan' | 'zoom';
/** The kind of chart: lines over time (area stacks them), bars per period, pie or donut totals, or an hour-by-day heatmap. */
export type ChartType = 'line' | 'area' | 'bar' | 'pie' | 'donut' | 'heatmap';
/** How one entity is drawn; automatic picks a timeline for text and on/off states. */
export type EntityType = 'auto' | 'line' | 'bar' | 'timeline' | 'band';
/** The length of each bar; automatic picks it from the window. */
export type BarPeriod = 'auto' | '15minute' | 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';
/** Empty space at a side of the chart: a share of the range, or a length of time. */
export interface Space {
  percent?: number;
  ms?: number;
}

/** One value drawn from each item of an attribute's list, such as pv_estimate10. */
export interface AttributeValueInput {
  key: string;
  name?: string;
  color?: string;
  line_style?: LineStyle;
  curve?: Curve;
  width?: number;
  /** `zero` fills down to zero; another key fills up to that value, a shaded range. */
  fill?: boolean | string;
  fill_opacity?: number;
  show_in_header?: boolean;
}

/**
 * A list kept in an attribute, such as a forecast: each item has a time and
 * values. `values` picks the ones to draw; the older `value`, `low` and `high`
 * still work and mean one value with a shaded range from low to high.
 */
export interface AttributeSourceInput {
  name: string;
  time?: string;
  values?: AttributeValueInput[];
  value?: string;
  low?: string;
  high?: string;
}

export interface EntityConfigInput {
  entity: string;
  /** Multiplies every value, for a unit the card cannot convert, such as 1000 to show kW as W. */
  multiply?: number;
  /**
   * Moves the entity in time: -8h draws, at each moment, the value from 8 hours
   * earlier, so its points move 8 hours later.
   */
  time_shift?: string;
  /** False keeps the entity in the values row only: no line, no scale. */
  show_in_chart?: boolean;
  show_range?: boolean;
  /** Draws the line as the average over this length, such as 1h: time-weighted, lines only. */
  average_over?: string;
  /** Marks the lowest and highest point in view with a dot and a label: lines only. */
  show_extrema?: boolean;
  /** The line at or above each value takes its colour, up to the next one: lines only. */
  color_thresholds?: ColorThresholdInput[];
  /** 0 to 100: the share of the band below each threshold over which its colour fades into the colour below; 0 keeps hard edges. */
  color_thresholds_blend?: number;
  /** A meter, or meters added together, whose rise divides this meter's rise: a ratio such as a heat pump's COP. */
  divide_by?: string | string[];
  /** Further meters whose rise is added to this one's before dividing. */
  add?: string | string[];
  /** The smallest divisor rise, in the first divisor's unit, for which a ratio is shown. */
  min_divisor?: number;
  /** Draw a list from this attribute instead of the recorded history. */
  attribute?: string | AttributeSourceInput;
  name?: string;
  color?: string;
  unit?: string;
  curve?: Curve;
  line_style?: LineStyle;
  fill?: boolean;
  /** 0 to 1: an even fill at this opacity instead of the fading gradient. */
  fill_opacity?: number;
  width?: number;
  y_axis?: string;
  decimals?: number;
  show_in_header?: boolean;
  show_unit?: boolean;
  show_name?: boolean;
  faded?: boolean;
  statistic?: StatisticKind;
  type?: EntityType;
  /** Colours for states, such as { standby: '#888888' }. */
  state_colors?: Record<string, string>;
  state_names?: Record<string, string>;
  /** States that shade a band; by default every state except off, idle, standby and the like. */
  on_states?: string[];
  /** False leaves this timeline's or band's state times and totals out. */
  show_state_times?: boolean;
  /** The states the total counts; by default the state under the cursor, or a band's shaded states. */
  total_states?: string[];
}

export type ScaleSide = 'left' | 'right' | 'none';

export interface ColorThresholdInput {
  value: number;
  color: string;
}

/** A flat line at a fixed value, such as a target temperature. */
export interface ReferenceLineInput {
  value: number;
  name?: string;
  color?: string;
  line_style?: Exclude<LineStyle, 'none'>;
  /** The scale it sits on, as an entity's `y_axis`; the first scale by default. */
  y_axis?: string;
}

export interface YAxisInput {
  id: string;
  min?: number;
  max?: number;
  /** Where the scale's numbers show, one scale per side; `none` draws its lines without numbers. */
  side?: ScaleSide;
  /** `log` draws the scale logarithmically; values at or below zero become gaps. Linear unless set. */
  scale?: 'linear' | 'log';
}

export interface CardConfigInput {
  type?: string;
  title?: string;
  entities?: (string | EntityConfigInput)[];
  chart_type?: ChartType;
  /** Bars stack on each other instead of standing side by side. */
  stacked?: boolean;
  period?: BarPeriod;
  timeline_row_height?: number;
  timeline_names?: boolean;
  timeline_labels?: boolean;
  /** Each part's length after its state inside the strips, where it fits. */
  timeline_durations?: boolean;
  default_range?: string;
  /** Toolbar buttons and menu entries: lengths such as 45m or presets such as today. */
  quick_ranges?: string[];
  presets?: string[];
  height?: number;
  line_width?: number;
  faded_opacity?: number;
  fade_rescale?: boolean;
  tooltip?: boolean;
  lightweight?: boolean;
  animation?: boolean;
  show_now_line?: boolean;
  state_times?: StateTimes;
  state_totals?: StateTotals;
  state_times_placement?: StateTimesPlacement;
  /** Older name for x_padding_right. */
  now_offset?: string | number;
  y_padding_top?: number | string;
  y_padding_bottom?: number | string;
  x_padding_left?: number | string;
  x_padding_right?: number | string;
  values_align?: ValuesAlign;
  values_gap?: number;
  /** The entity names next to the values; tapping a name fades its entity. */
  show_names?: boolean;
  show_range_label?: boolean;
  show_arrows?: boolean;
  show_now_button?: boolean;
  /** The button that goes back to default_range. */
  show_reset_button?: boolean;
  show_quick_ranges?: boolean;
  show_presets_menu?: boolean;
  show_download?: boolean;
  drag_action?: DragAction;
  /** Older name for y_axis_grid. */
  grid_style?: GridStyle;
  toolbar_position?: 'top' | 'bottom' | 'off';
  values_placement?: 'above' | 'below';
  name_align?: 'left' | 'center' | 'right';
  value_position?: ValuePosition;
  values_color?: ValuesColor;
  /** Pixels, 0 to 20: how round the toolbar, its buttons and the menu chips are. */
  corner_radius?: number;
  /** Resting the mouse or keyboard focus on a value picks out its line. */
  line_focus?: boolean;
  /** What a click, short tap or Enter on a value does. */
  value_tap_action?: ValueAction;
  /** What a long tap on a value does. */
  value_hold_action?: ValueAction;
  /** The faint capsule behind the toolbar buttons. */
  toolbar_background?: boolean;
  /** The capsule's colour: CSS text, or [r, g, b] from the colour picker. */
  toolbar_color?: string | number[];
  value_size?: number;
  name_size?: number;
  x_axis_show?: boolean;
  x_axis_grid?: GridStyle;
  y_axis_grid?: GridStyle;
  x_axis_label_size?: number;
  y_axis_show?: boolean;
  y_axis_label_size?: number;
  y_axis_units?: boolean;
  y_axis_zero?: boolean;
  csv_separator?: string;
  csv_decimal?: '.' | ',';
  csv_fill?: 'blank' | 'previous';
  data_source?: DataSource;
  /** What long windows show per period for every entity; entities can override it. */
  statistic?: 'mean' | 'min' | 'max';
  raw_max_hours?: number;
  five_minute_max_days?: number;
  hourly_max_days?: number;
  y_axes?: YAxisInput[];
  reference_lines?: ReferenceLineInput[];
}

/** The meters of a ratio row besides the entity itself. */
export interface RatioSource {
  add: string[];
  divideBy: string[];
  /** In the first divisor's unit; without it 50 Wh for energy meters, otherwise anything above zero. */
  minDivisor?: number;
}

/** Where one row's line comes from: a key in each item of an attribute's list. */
export interface AttributeSource {
  name: string;
  /** Keys in each item; without them the time and value keys are found automatically. */
  time?: string;
  value?: string;
}

export interface EntityConfig {
  /** Unique per row, so one entity can appear twice. */
  key: string;
  index: number;
  entity: string;
  attribute?: AttributeSource;
  /** A ratio: this meter's rise, plus `add`, divided by the rise of the `divideBy` meters. */
  ratio?: RatioSource;
  /** What every value is multiplied by; absent for 1. */
  multiply?: number;
  /** Milliseconds, signed as written: -8h is -28,800,000, and draws each value 8 hours after it was recorded. */
  timeShift?: number;
  /** True when the shift was written in days or weeks: shifted bars then move by calendar days, not fixed hours. */
  timeShiftCalendar?: boolean;
  /** False: in the values row only, with its current value; nothing drawn, no scale. */
  showInChart: boolean;
  /** Shade the lowest to highest value of each statistics period behind the line. */
  showRange: boolean;
  /** Milliseconds: the line is drawn as the time-weighted average over this length. */
  averageOver?: number;
  /** Dots with labels at the lowest and highest point of the line in view. */
  showExtrema: boolean;
  /** Sorted by value, in the row's own unit; undefined unless set. */
  colorThresholds?: { value: number; color: string }[];
  /** Percent, 0 to 100; absent for 0 (hard edges). */
  colorThresholdsBlend?: number;
  /** For a value from an attribute: the key whose value the fill reaches up to, a shaded range. */
  fillTo?: string;
  /** For the second and later values of one entity: how far their default colour moves towards grey. */
  shade?: number;
  /** The entity's own colour, which its values' default colours start from. */
  baseColor?: string;
  name?: string;
  color?: string;
  unit?: string;
  curve: Curve;
  lineStyle?: LineStyle;
  fill: boolean;
  fillOpacity?: number;
  width: number;
  yAxis?: string;
  decimals?: number;
  showInHeader: boolean;
  showUnit: boolean;
  showName: boolean;
  faded: boolean;
  statistic?: StatisticKind;
  type: EntityType;
  stateColors: Record<string, string>;
  stateNames: Record<string, string>;
  onStates?: string[];
  showStateTimes: boolean;
  totalStates?: string[];
}

export interface DataSettings {
  source: DataSource;
  rawMaxHours: number;
  fiveMinuteMaxDays: number;
  hourlyMaxDays: number;
}

export interface CsvSettings {
  separator: string;
  decimal: '.' | ',';
  fill: 'blank' | 'previous';
}

export interface CardConfig {
  title?: string;
  entities: EntityConfig[];
  chartType: ChartType;
  stacked: boolean;
  period: BarPeriod;
  /** Strips for entities with text or on/off states, under the lines. */
  timeline: { rowHeight: number; names: boolean; labels: boolean; durations: boolean };
  defaultRange: RangeSpec;
  quickRanges: RangeItem[];
  presets: RangeItem[];
  height: number;
  fadedOpacity: number;
  fadeRescale: boolean;
  tooltip: boolean;
  lightweight: boolean;
  animation: boolean;
  showNowLine: boolean;
  /** Timelines and bands: the state's start, end and length, its total over the window, and where these show. */
  stateTimes: { show: StateTimes; totals: StateTotals; placement: StateTimesPlacement };
  /** Empty space above the highest and below the lowest value, as fractions of the value range; 0 ends the scale at the value. */
  yPadding: { top: number; bottom: number };
  /** Empty space before the start and after the end of the window. */
  xPadding: { left?: Space; right?: Space };
  valuesAlign: ValuesAlign;
  valuesGap: number;
  showNames: boolean;
  showRangeLabel: boolean;
  /** Which toolbar controls show; with none, the toolbar row goes. */
  toolbar: { arrows: boolean; now: boolean; reset: boolean; quickRanges: boolean; presets: boolean; download: boolean };
  dragAction: DragAction;
  toolbarPosition: 'top' | 'bottom' | 'off';
  /** The values row above or below the chart. */
  valuesPlacement: 'above' | 'below';
  /** How each name lines up with its value when one sits above the other. */
  nameAlign: 'left' | 'center' | 'right';
  valuePosition: ValuePosition;
  valuesColor: ValuesColor;
  cornerRadius: number;
  lineFocus: boolean;
  valueTapAction: ValueAction;
  valueHoldAction: ValueAction;
  toolbarBackground: boolean;
  toolbarColor?: string;
  valueSize: number;
  nameSize: number;
  xAxis: { show: boolean; labelSize: number; grid: GridStyle };
  yAxis: { show: boolean; labelSize: number; units: boolean; zero: boolean; grid: GridStyle };
  csv: CsvSettings;
  data: DataSettings;
  statistic?: 'mean' | 'min' | 'max';
  yAxes: Record<string, { min?: number; max?: number; side?: ScaleSide; scale?: 'log' }>;
  referenceLines: ReferenceLine[];
}

export interface ReferenceLine {
  value: number;
  name?: string;
  color?: string;
  lineStyle: Exclude<LineStyle, 'none'>;
  yAxis?: string;
}

export const DEFAULT_QUICK_RANGES = ['1h', '6h', '12h', '24h', '7d', '30d', '1y'];

const CURVES: Curve[] = ['smooth', 'straight', 'step'];
const GRID_STYLES: GridStyle[] = ['dashed', 'solid', 'none'];
const LINE_STYLES: LineStyle[] = ['solid', 'dashed', 'dotted', 'none'];
const STATISTICS: StatisticKind[] = ['mean', 'min', 'max', 'state'];
const CHART_TYPES: ChartType[] = ['line', 'area', 'bar', 'pie', 'donut', 'heatmap'];
const ENTITY_TYPES: EntityType[] = ['auto', 'line', 'bar', 'timeline', 'band'];
const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;

/**
 * The options the card reads. A later option is added to the list that holds it:
 * the card's, an entity's or a `y_axes` entry's. Keys Home Assistant puts on
 * every card (`type`, `view_layout`, ...) are listed with the card's.
 */
const CARD_KEYS = new Set([
  'type', 'view_layout', 'grid_options', 'layout_options', 'visibility',
  'entities', 'title', 'chart_type', 'period', 'stacked', 'timeline_row_height', 'timeline_names', 'timeline_labels', 'timeline_durations',
  'default_range', 'quick_ranges', 'unused_quick_ranges', 'presets', 'unused_presets', 'toolbar_position', 'show_range_label', 'show_arrows',
  'show_now_button', 'show_reset_button', 'show_quick_ranges', 'show_presets_menu', 'show_download', 'drag_action', 'corner_radius',
  'toolbar_background', 'toolbar_color', 'values_placement', 'value_position', 'values_color', 'name_align', 'value_size',
  'name_size', 'values_align', 'values_gap', 'show_names', 'line_focus', 'value_tap_action', 'value_hold_action',
  'y_padding_top', 'y_padding_bottom', 'x_padding_left', 'x_padding_right', 'now_offset', 'height', 'line_width',
  'faded_opacity', 'fade_rescale', 'tooltip', 'lightweight', 'animation', 'show_now_line', 'state_times', 'state_totals', 'state_times_placement', 'x_axis_show',
  'x_axis_label_size', 'x_axis_grid', 'y_axis_show', 'y_axis_label_size', 'y_axis_grid', 'grid_style', 'y_axis_units',
  'y_axis_zero', 'csv_separator', 'csv_decimal', 'csv_fill', 'data_source', 'statistic', 'raw_max_hours',
  'five_minute_max_days', 'hourly_max_days', 'y_axes', 'reference_lines',
]);
const ENTITY_KEYS = new Set([
  'entity', 'divide_by', 'add', 'min_divisor', 'attribute', 'type', 'state_colors', 'on_states', 'name', 'color', 'unit',
  'multiply', 'curve', 'line_style', 'fill', 'fill_opacity', 'width', 'y_axis', 'decimals', 'show_in_header',
  'show_in_chart', 'time_shift', 'show_unit', 'show_name', 'faded', 'statistic', 'show_range', 'average_over', 'show_extrema',
  'color_thresholds', 'color_thresholds_blend', 'show_state_times', 'total_states', 'state_names',
]);
const Y_AXIS_KEYS = new Set(['id', 'min', 'max', 'side', 'scale']);
const REFERENCE_KEYS = new Set(['value', 'name', 'color', 'line_style', 'y_axis']);
const COLOR_THRESHOLD_KEYS = new Set(['value', 'color']);

/** Option names the card does not read, as `name`, `entities[1].name` or `y_axes[0].name`; they are ignored. */
export function unknownKeys(raw: unknown): string[] {
  const out: string[] = [];
  const scan = (value: unknown, known: Set<string>, path: string) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    for (const key of Object.keys(value)) if (!known.has(key)) out.push(path + key);
  };
  scan(raw, CARD_KEYS, '');
  const c = raw as { entities?: unknown; y_axes?: unknown; reference_lines?: unknown } | null | undefined;
  if (Array.isArray(c?.entities)) {
    c.entities.forEach((e, i) => {
      scan(e, ENTITY_KEYS, `entities[${i}].`);
      const steps = (e as { color_thresholds?: unknown } | null)?.color_thresholds;
      if (Array.isArray(steps)) steps.forEach((step, k) => scan(step, COLOR_THRESHOLD_KEYS, `entities[${i}].color_thresholds[${k}].`));
    });
  }
  if (Array.isArray(c?.y_axes)) c.y_axes.forEach((a, i) => scan(a, Y_AXIS_KEYS, `y_axes[${i}].`));
  if (Array.isArray(c?.reference_lines)) c.reference_lines.forEach((l, i) => scan(l, REFERENCE_KEYS, `reference_lines[${i}].`));
  return out;
}

export function normalizeConfig(input: unknown): CardConfig {
  if (!input || typeof input !== 'object') throw new Error('The card configuration is empty.');
  const c = input as CardConfigInput;
  if (!Array.isArray(c.entities) || c.entities.length === 0) {
    throw new Error('Add at least one entity under "entities".');
  }

  const quickRanges = rangeItems(c.quick_ranges ?? DEFAULT_QUICK_RANGES, 'quick_ranges');
  const presets = rangeItems(c.presets ?? [...PRESET_IDS], 'presets');

  const defaultRange = parseRangeSpec(String(c.default_range ?? '24h'));
  if (!defaultRange) {
    throw new Error(
      `default_range: "${c.default_range}" is unknown. Use a length such as 24h, a preset such as today, or a span such as -12h+60h (12 hours back, 60 hours long) or today+72h.`,
    );
  }

  const lightweight = bool(c.lightweight, 'lightweight', true);
  const yAxes: CardConfig['yAxes'] = {};
  for (const axis of c.y_axes ?? []) {
    if (!axis || typeof axis.id !== 'string') throw new Error('y_axes: every entry needs an "id".');
    const min = optionalNumber(axis.min, `y_axes ${axis.id} min`);
    const max = optionalNumber(axis.max, `y_axes ${axis.id} max`);
    const side = axis.side == null ? undefined : oneOf(axis.side, `y_axes ${axis.id} side`, ['left', 'right', 'none'] as const, 'left');
    // A maximum that is not above the minimum would turn the scale upside down; fit instead.
    const range = min !== undefined && max !== undefined && max <= min ? {} : { min, max };
    const log = axis.scale == null ? false : oneOf(axis.scale, `y_axes ${axis.id} scale`, ['linear', 'log'] as const, 'linear') === 'log';
    yAxes[axis.id] = { ...range, side, ...(log && { scale: 'log' as const }) };
  }

  const chartType = oneOf(c.chart_type, 'chart_type', CHART_TYPES, 'line');
  const stacked = bool(c.stacked, 'stacked', false);
  if ((stacked || chartType === 'area') && Object.values(yAxes).some((a) => a.scale === 'log')) {
    throw new Error('y_axes: a logarithmic scale cannot be combined with stacked bars or stacked areas (chart_type: area), because stacked values add up and a log scale cannot show the sum. Use a linear scale or turn stacking off.');
  }

  const lineWidth = positiveNumber(c.line_width, 'line_width', 2);
  return {
    title: c.title === undefined || c.title === null ? undefined : String(c.title),
    entities: c.entities.flatMap((e, index) => normalizeEntity(e, index, lineWidth)),
    chartType,
    stacked,
    period: oneOf(c.period, 'period', ['auto', '15minute', 'hour', 'day', 'week', 'month', 'quarter', 'year'], 'auto'),
    timeline: {
      rowHeight: clamp(positiveNumber(c.timeline_row_height, 'timeline_row_height', 22), 8, 80),
      names: bool(c.timeline_names, 'timeline_names', true),
      labels: bool(c.timeline_labels, 'timeline_labels', true),
      durations: bool(c.timeline_durations, 'timeline_durations', false),
    },
    defaultRange,
    quickRanges,
    presets,
    height: positiveNumber(c.height, 'height', 250, 80),
    fadedOpacity: clamp(optionalNumber(c.faded_opacity, 'faded_opacity') ?? 0.1, 0, 1),
    fadeRescale: bool(c.fade_rescale, 'fade_rescale', false),
    tooltip: bool(c.tooltip, 'tooltip', false),
    lightweight,
    animation: bool(c.animation, 'animation', !lightweight),
    showNowLine: bool(c.show_now_line, 'show_now_line', true),
    stateTimes: {
      show: oneOf(c.state_times, 'state_times', ['off', 'start_end', 'duration', 'both'], 'off'),
      totals: oneOf(c.state_totals, 'state_totals', ['off', 'time', 'time_count'], 'off'),
      placement: oneOf(c.state_times_placement, 'state_times_placement', ['values_and_tooltip', 'tooltip', 'values'], 'values_and_tooltip'),
    },
    yPadding: {
      top: share(c.y_padding_top, 'y_padding_top', 5),
      bottom: share(c.y_padding_bottom, 'y_padding_bottom', 5),
    },
    xPadding: {
      left: space(c.x_padding_left, 'x_padding_left'),
      right: space(c.x_padding_right ?? c.now_offset, c.x_padding_right === undefined ? 'now_offset' : 'x_padding_right'),
    },
    valuesAlign: oneOf(c.values_align, 'values_align', ['left', 'center', 'right', 'spread', 'even'], 'left'),
    valuesGap: clamp(optionalNumber(c.values_gap, 'values_gap') ?? 18, 0, 120),
    showNames: bool(c.show_names, 'show_names', true),
    showRangeLabel: bool(c.show_range_label, 'show_range_label', true),
    toolbar: {
      arrows: bool(c.show_arrows, 'show_arrows', true),
      now: bool(c.show_now_button, 'show_now_button', true),
      reset: bool(c.show_reset_button, 'show_reset_button', true),
      quickRanges: bool(c.show_quick_ranges, 'show_quick_ranges', true),
      presets: bool(c.show_presets_menu, 'show_presets_menu', true),
      download: bool(c.show_download, 'show_download', true),
    },
    dragAction: oneOf(c.drag_action, 'drag_action', ['pan', 'zoom'], 'pan'),
    toolbarPosition: oneOf(c.toolbar_position, 'toolbar_position', ['top', 'bottom', 'off'], 'top'),
    valuesPlacement: oneOf(c.values_placement, 'values_placement', ['above', 'below'], 'above'),
    nameAlign: oneOf(c.name_align, 'name_align', ['left', 'center', 'right'], 'left'),
    valuePosition: oneOf(c.value_position, 'value_position', ['above', 'below', 'left', 'right'], 'above'),
    valuesColor: oneOf(c.values_color, 'values_color', ['value', 'name', 'both', 'dot', 'line', 'bar_bottom'], 'value'),
    // Lenient on purpose: a slider value, and nothing to break the card over.
    cornerRadius: typeof c.corner_radius === 'number' && Number.isFinite(c.corner_radius) ? clamp(c.corner_radius, 0, 20) : 20,
    lineFocus: bool(c.line_focus, 'line_focus', true),
    valueTapAction: oneOf(c.value_tap_action, 'value_tap_action', VALUE_ACTIONS, 'more_info'),
    valueHoldAction: oneOf(c.value_hold_action, 'value_hold_action', VALUE_ACTIONS, 'line_focus'),
    toolbarBackground: bool(c.toolbar_background, 'toolbar_background', true),
    toolbarColor: cssColor(c.toolbar_color),
    valueSize: clamp(positiveNumber(c.value_size, 'value_size', 22), 10, 64),
    nameSize: clamp(positiveNumber(c.name_size, 'name_size', 12), 8, 40),
    xAxis: {
      show: bool(c.x_axis_show, 'x_axis_show', true),
      grid: oneOf(c.x_axis_grid, 'x_axis_grid', GRID_STYLES, 'none'),
      labelSize: clamp(positiveNumber(c.x_axis_label_size, 'x_axis_label_size', 11), 8, 24),
    },
    yAxis: {
      show: bool(c.y_axis_show, 'y_axis_show', true),
      grid: oneOf(c.y_axis_grid ?? c.grid_style, 'y_axis_grid', GRID_STYLES, 'dashed'),
      labelSize: clamp(positiveNumber(c.y_axis_label_size, 'y_axis_label_size', 11), 8, 24),
      units: bool(c.y_axis_units, 'y_axis_units', false),
      zero: bool(c.y_axis_zero, 'y_axis_zero', false),
    },
    csv: {
      separator: csvSeparator(c.csv_separator),
      decimal: oneOf(c.csv_decimal, 'csv_decimal', ['.', ','], '.'),
      fill: oneOf(c.csv_fill, 'csv_fill', ['blank', 'previous'], 'blank'),
    },
    data: {
      source: oneOf(c.data_source, 'data_source', ['auto', 'history', 'statistics'], 'auto'),
      rawMaxHours: positiveNumber(c.raw_max_hours, 'raw_max_hours', 24),
      fiveMinuteMaxDays: positiveNumber(c.five_minute_max_days, 'five_minute_max_days', 10),
      hourlyMaxDays: positiveNumber(c.hourly_max_days, 'hourly_max_days', 90),
    },
    statistic:
      c.statistic === undefined ? undefined : oneOf<'mean' | 'min' | 'max'>(c.statistic, 'statistic', ['mean', 'min', 'max'], 'mean'),
    yAxes,
    referenceLines: referenceLines(c.reference_lines),
  };
}

function referenceLines(value: unknown): ReferenceLine[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error('reference_lines must be a list of { value: ... } entries.');
  return value.map((item: ReferenceLineInput, i) => {
    const where = `Reference line ${i + 1}`;
    if (!item || typeof item !== 'object') throw new Error(`${where} must be { value: ... }, with a number such as 21.`);
    const amount = optionalNumber(item.value, `${where} value`);
    if (amount === undefined) throw new Error(`${where} value must be a number, such as 21.`);
    return {
      value: amount,
      name: item.name === undefined || item.name === null || item.name === '' ? undefined : String(item.name),
      color: cssColor(item.color),
      lineStyle: oneOf(item.line_style, `${where} line_style`, ['solid', 'dashed', 'dotted'] as const, 'dashed'),
      yAxis: item.y_axis === undefined ? undefined : String(item.y_axis),
    };
  });
}

/**
 * One row per line. An entity drawing several values from an attribute
 * becomes one row per value, so each fades, shows its value and exports on its own.
 */
function normalizeEntity(raw: string | EntityConfigInput, index: number, lineWidth: number): EntityConfig[] {
  const e: EntityConfigInput = typeof raw === 'string' ? { entity: raw } : raw;
  const row = normalizeRow(e, index, lineWidth);
  const source = attributeSource(e?.attribute, `Entity ${index + 1} attribute`);
  if (!source) return [row];
  const plain = { name: source.name, time: source.time };
  const values = source.values ?? legacyValues(source, e);
  return values.map((value, k) => ({
    ...row,
    key: source.values ? `${index}:${e.entity}#${k}` : k === 0 ? row.key : `${index}:${e.entity}#range`,
    attribute: { ...plain, value: value.key },
    name: value.name ?? (values.length === 1 || !source.values ? row.name : value.key),
    color: value.color ?? (k === 0 ? row.color : undefined),
    baseColor: row.color,
    shade: source.values ? k : 0,
    lineStyle: value.line_style === undefined ? undefined : oneOf(value.line_style, `Entity ${index + 1} value ${value.key} line_style`, LINE_STYLES, 'solid'),
    curve: oneOf(value.curve, `Entity ${index + 1} value ${value.key} curve`, CURVES, row.curve),
    width: positiveNumber(value.width, `Entity ${index + 1} value ${value.key} width`, row.width),
    fill: value.fill === true || value.fill === 'zero',
    fillTo: typeof value.fill === 'string' && value.fill !== 'zero' && value.fill !== 'none' ? value.fill : undefined,
    fillOpacity: fillOpacity(value.fill_opacity, `Entity ${index + 1} value ${value.key} fill_opacity`),
    showInHeader: value.show_in_header ?? row.showInHeader,
  }));
}

/**
 * The older form as a values list: one value with the entity's own line and
 * fill settings, and with `low` and `high` a hidden value that fills from
 * high down to low in the same colour.
 */
export function legacyValues(source: { value?: string; low?: string; high?: string }, e: EntityConfigInput): AttributeValueInput[] {
  const values: AttributeValueInput[] = [
    { key: source.value as string, line_style: e.line_style, fill: e.fill, fill_opacity: e.fill_opacity },
  ];
  if (source.low && source.high) {
    values.push({
      key: source.high,
      name: e.name ? `${e.name} high` : source.high,
      color: e.color,
      line_style: 'none',
      fill: source.low,
      fill_opacity: 0.18,
      show_in_header: false,
    });
  }
  return values;
}

function normalizeRow(e: EntityConfigInput, index: number, lineWidth: number): EntityConfig {
  const where = `Entity ${index + 1}`;
  const ratio = ratioSource(e, where);
  if (!e || typeof e.entity !== 'string' || !ENTITY_ID.test(e.entity)) {
    throw new Error(`${where}: "entity" must be an entity ID such as sensor.outdoor_temperature.`);
  }
  const decimals = optionalNumber(e.decimals, `${where} decimals`);
  return {
    key: `${index}:${e.entity}`,
    index,
    entity: e.entity,
    ratio,
    multiply: multiplier(e.multiply, `${where} multiply`),
    timeShift: timeShift(e, where),
    timeShiftCalendar: /[dw]\s*$/.test(String(e.time_shift ?? '')) || undefined,
    showInChart: bool(e.show_in_chart, `${where} show_in_chart`, true),
    showRange: bool(e.show_range, `${where} show_range`, false),
    averageOver: averageOver(e.average_over, where),
    showExtrema: bool(e.show_extrema, `${where} show_extrema`, false),
    colorThresholds: colorThresholds(e.color_thresholds, where),
    colorThresholdsBlend: thresholdBlend(e.color_thresholds_blend, `${where} color_thresholds_blend`),
    name: e.name === undefined ? undefined : String(e.name),
    color: e.color === undefined ? undefined : String(e.color),
    unit: e.unit === undefined ? undefined : String(e.unit),
    curve: oneOf(e.curve, `${where} curve`, CURVES, 'smooth'),
    lineStyle: e.line_style === undefined ? undefined : oneOf(e.line_style, `${where} line_style`, LINE_STYLES, 'solid'),
    fill: bool(e.fill, `${where} fill`, false),
    fillOpacity: fillOpacity(e.fill_opacity, `${where} fill_opacity`),
    width: positiveNumber(e.width, `${where} width`, lineWidth),
    yAxis: e.y_axis === undefined ? undefined : String(e.y_axis),
    decimals: decimals === undefined ? undefined : clamp(Math.round(decimals), 0, 10),
    showInHeader: bool(e.show_in_header, `${where} show_in_header`, true),
    showName: bool(e.show_name, `${where} show_name`, true),
    showUnit: bool(e.show_unit, `${where} show_unit`, true),
    faded: bool(e.faded, `${where} faded`, false),
    statistic: e.statistic === undefined ? undefined : oneOf(e.statistic, `${where} statistic`, STATISTICS, 'mean'),
    type: oneOf(e.type, `${where} type`, ENTITY_TYPES, 'auto'),
    stateColors: stateMap(e.state_colors, `${where} state_colors`, 'colours, such as standby: "#888888"'),
    stateNames: stateMap(e.state_names, `${where} state_names`, 'names, such as defrost: "Defrost"'),
    onStates: e.on_states === undefined ? undefined : stringList(e.on_states, `${where} on_states`),
    showStateTimes: bool(e.show_state_times, `${where} show_state_times`, true),
    totalStates: e.total_states === undefined ? undefined : stringList(e.total_states, `${where} total_states`),
  };
}

function colorThresholds(value: unknown, where: string): EntityConfig['colorThresholds'] {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new Error(`${where} color_thresholds must be a list of { value: ..., color: ... } entries.`);
  const steps = value.map((item: ColorThresholdInput, i) => {
    const at = `${where} color_thresholds entry ${i + 1}`;
    if (!item || typeof item !== 'object') throw new Error(`${at} must be { value: 20, color: red }.`);
    const amount = optionalNumber(item.value, `${at} value`);
    if (amount === undefined) throw new Error(`${at} value must be a number, such as 20.`);
    const color = cssColor(item.color);
    if (!color) throw new Error(`${at} color must be a CSS colour, such as red or #e53935.`);
    return { value: amount, color };
  });
  return steps.length ? steps.sort((a, b) => a.value - b.value) : undefined;
}

function thresholdBlend(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100) throw new Error(`${name} must be a number from 0 to 100, such as 50.`);
  return amount === 0 ? undefined : amount;
}

const SHIFT_UNITS: Record<string, number> = { min: 60_000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };

function timeShift(e: EntityConfigInput, where: string): number | undefined {
  const value = e.time_shift;
  if (value === undefined || value === null || value === '') return undefined;
  const match = /^\s*([+-])?\s*(\d+(?:\.\d+)?)\s*(min|m|h|d|w)\s*$/.exec(String(value));
  if (!match) throw new Error(`${where} time_shift must be a length with a sign, such as -8h or +30m.`);
  if (e.divide_by) throw new Error(`${where}: time_shift does not work with divide_by.`);
  const ms = Number(match[2]) * SHIFT_UNITS[match[3]] * (match[1] === '-' ? -1 : 1);
  return ms === 0 ? undefined : ms;
}

function averageOver(value: unknown, where: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(min|m|h|d|w)\s*$/.exec(String(value));
  const ms = match ? Number(match[1]) * SHIFT_UNITS[match[2]] : 0;
  if (!(ms > 0)) throw new Error(`${where} average_over must be a length such as 1h, 30min or 1d.`);
  return ms;
}

function multiplier(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount === 0) throw new Error(`${name} must be a number other than 0, such as 1000.`);
  return amount === 1 ? undefined : amount;
}

function entityList(value: unknown, name: string): string[] {
  if (value === undefined || value === null || value === '') return [];
  const list = Array.isArray(value) ? value : [value];
  return list.map((id) => {
    if (typeof id !== 'string' || !ENTITY_ID.test(id)) {
      throw new Error(`${name} must be an entity ID, or a list of them, such as sensor.heat_pump_electricity.`);
    }
    return id;
  });
}

function ratioSource(e: EntityConfigInput, where: string): RatioSource | undefined {
  const divideBy = entityList(e.divide_by, `${where} divide_by`);
  const add = entityList(e.add, `${where} add`);
  const minDivisor = optionalNumber(e.min_divisor, `${where} min_divisor`);
  if (!divideBy.length) {
    if (add.length || minDivisor !== undefined) throw new Error(`${where}: add and min_divisor need divide_by, the meter to divide by.`);
    return undefined;
  }
  if (e.attribute) throw new Error(`${where}: divide_by works on meters, not on lists from an attribute.`);
  if (minDivisor !== undefined && minDivisor < 0) throw new Error(`${where} min_divisor must be zero or more.`);
  return { add, divideBy, minDivisor };
}

function fillOpacity(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1) throw new Error(`${name} must be between 0 and 1, such as 0.3.`);
  return amount;
}

interface ParsedAttribute {
  name: string;
  time?: string;
  values?: AttributeValueInput[];
  value?: string;
  low?: string;
  high?: string;
}

function attributeSource(value: unknown, name: string): ParsedAttribute | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string') return { name: value };
  if (typeof value !== 'object' || Array.isArray(value) || !(value as AttributeSourceInput).name) {
    throw new Error(`${name} must be an attribute name, or { name, time, values } with the keys in each item.`);
  }
  const input = value as AttributeSourceInput;
  const key = (text: unknown) => (text === undefined || text === null || text === '' ? undefined : String(text));
  let values: AttributeValueInput[] | undefined;
  if (input.values !== undefined) {
    if (!Array.isArray(input.values) || !input.values.every((item) => item && typeof item === 'object' && key(item.key))) {
      throw new Error(`${name} values must be a list of { key: ... } entries, one for each value to draw.`);
    }
    // An empty list draws nothing: every value was switched off.
    values = input.values.map((item) => ({ ...item, key: String(item.key) }));
  }
  return { name: String(input.name), time: key(input.time), values, value: key(input.value), low: key(input.low), high: key(input.high) };
}

function stateMap(value: unknown, name: string, example: string): Record<string, string> {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${name} must map states to ${example}.`);
  }
  const out: Record<string, string> = {};
  for (const [state, text] of Object.entries(value as Record<string, unknown>)) {
    if (text !== undefined && text !== null && text !== '') out[state] = String(text);
  }
  return out;
}

function stringList(value: unknown, name: string): string[] {
  if (!Array.isArray(value)) throw new Error(`${name} must be a list of states.`);
  return value.map((item) => String(item));
}

function rangeItems(list: unknown, name: string): RangeItem[] {
  if (!Array.isArray(list)) throw new Error(`${name} must be a list.`);
  return list.map((text) => {
    const item = parseRangeItem(String(text));
    if (!item) {
      throw new Error(
        `${name}: "${text}" is not a length, a span or a preset. Use a number followed by m, h, d, w, mo or y ` +
          `(such as 45m or 6d), a span such as -12h+60h or today+72h, or a preset such as today or last_week.`,
      );
    }
    return item;
  });
}

/** Space at a side of the time axis: "5%" of the window (a plain number is a percentage) or a length such as "1h". */
function space(value: unknown, name: string): Space | undefined {
  if (value === undefined || value === null || value === '' || value === 0 || value === '0') return undefined;
  const text = String(value).trim();
  if (text === 'none') return undefined;
  const percent = /^(\d+(?:\.\d+)?)\s*%?$/.exec(text);
  if (percent && (text.endsWith('%') || typeof value === 'number' || /^\d+(\.\d+)?$/.test(text))) {
    const amount = Number(percent[1]);
    return amount > 0 ? { percent: Math.min(amount, 50) } : undefined;
  }
  const range = parseQuickRange(text);
  const ms = range ? fixedLengthMs(range) : undefined;
  if (ms) return { ms };
  throw new Error(`${name} must be a share of the window, such as 5%, or a length such as 30m or 1h.`);
}

/** Space above or below the values, as a percentage of the value range (0 to 100), returned as a fraction. */
function share(value: unknown, name: string, fallback: number): number {
  if (value === undefined || value === null || value === '') return fallback / 100;
  const amount = Number(String(value).replace('%', '').trim());
  if (!Number.isFinite(amount) || amount < 0) throw new Error(`${name} must be a percentage, such as 10.`);
  return Math.min(amount, 100) / 100;
}

function bool(value: unknown, name: string, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'boolean') throw new Error(`${name} must be true or false.`);
  return value;
}

function optionalNumber(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number.`);
  return n;
}

function positiveNumber(value: unknown, name: string, fallback: number, minimum = 0): number {
  const n = optionalNumber(value, name);
  if (n === undefined) return fallback;
  if (n <= 0) throw new Error(`${name} must be greater than 0.`);
  return Math.max(n, minimum);
}

function oneOf<T extends string>(value: unknown, name: string, allowed: readonly T[], fallback: T): T {
  if (value === undefined || value === null) return fallback;
  if (!allowed.includes(value as T)) throw new Error(`${name} must be one of: ${allowed.join(', ')}.`);
  return value as T;
}

/** A colour as CSS text, or undefined when unset or unreadable; the picker writes [r, g, b]. */
function cssColor(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n)) ? `rgb(${value.join(', ')})` : undefined;
  }
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function csvSeparator(value: unknown): string {
  if (value === undefined || value === null) return ',';
  const text = String(value);
  if (text === 'tab' || text === '\\t') return '\t';
  if (text.length !== 1 || /["\r\n]/.test(text)) {
    throw new Error('csv_separator must be one character, such as "," or ";" (or "tab").');
  }
  return text;
}
