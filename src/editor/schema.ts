// Form definitions for the visual editor, and the conversion between the card
// config and the flat form data that Home Assistant's ha-form edits.

import {
  DEFAULT_QUICK_RANGES,
  legacyValues,
  type AttributeSourceInput,
  type AttributeValueInput,
  type CardConfigInput,
  type ColorThresholdInput,
  type EntityConfigInput,
  type ReferenceLineInput,
  type YAxisInput,
} from '../config';
import { shadeColor, toHex, toRgb } from '../chart/theme';
import { automaticValueKey, hasKnownTimeKey, listAttributes } from '../data/attribute';
import { EDITOR } from './strings';
import { editorLanguage, languages, menuLabel, plural, t, text, type StringKey } from '../localize';
import { boxOptions, chartThumb, toolbarThumb, valuesThumb } from './thumbs';
import { PRESET_IDS, parseRangeItem, rangeItemId, sortRangeItems, type RangeItem } from '../time/range';

export type FormData = Record<string, unknown>;
export type EntityItem = string | EntityConfigInput;

/** Card settings left out of the saved config when they equal these. */
const DEFAULTS: Readonly<Record<string, unknown>> = {
  chart_type: 'line',
  stacked: false,
  compare: false,
  language: 'auto',
  period: 'auto',
  timeline_row_height: 22,
  timeline_names: true,
  timeline_labels: true,
  timeline_durations: false,
  state_times: 'off',
  state_totals: 'off',
  state_times_placement: 'values_and_tooltip',
  default_range: '24h',
  toolbar_position: 'top',
  height: 250,
  show_arrows: true,
  show_now_button: true,
  show_reset_button: true,
  show_range_label: true,
  show_quick_ranges: true,
  show_presets_menu: true,
  show_download: true,
  corner_radius: 20,
  toolbar_background: true,
  drag_action: 'pan',
  values_placement: 'above',
  value_position: 'above',
  values_color: 'value',
  name_align: 'left',
  values_align: 'left',
  values_gap: 18,
  line_focus: true,
  value_tap_action: 'more_info',
  value_hold_action: 'line_focus',
  show_names: true,
  value_size: 22,
  name_size: 12,
  line_width: 2,
  show_now_line: true,
  y_padding_top: 5,
  y_padding_bottom: 5,
  x_padding_left: 0,
  x_padding_right: 0,
  tooltip: false,
  fade_rescale: false,
  x_axis_show: true,
  x_axis_grid: 'none',
  x_axis_label_size: 11,
  y_axis_show: true,
  y_axis_grid: 'dashed',
  y_axis_label_size: 11,
  y_axis_zero: false,
  lightweight: true,
  effects: ['santa', 'fireworks'],
  effects_on_days: true,
  effects_random: false,
  effects_packs: [],
  effects_order: [],
  // The ticks kept while the card has effects off; the same default as effects, so an untouched card saves nothing.
  effects_ticked: ['santa', 'fireworks'],
  // The built-in effects taken off the list with their bin; the list's reset brings them back.
  effects_removed: [],
  effects_duration: 0.25,
  effects_every: 5,
  effects_speed: 100,
  data_source: 'auto',
  statistic: 'auto',
  raw_max_hours: 24,
  five_minute_max_days: 10,
  hourly_max_days: 90,
  csv_separator: ',',
  csv_decimal: '.',
  csv_fill: 'blank',
};

const DEFAULT_FADED_OPACITY = 0.1;

/** The order settings are written back in, so the YAML stays readable. */
const ORDER = [
  'type',
  'title',
  'entities',
  'chart_type',
  'stacked',
  'period',
  'default_range',
  'compare',
  'language',
  'quick_ranges',
  'unused_quick_ranges',
  'presets',
  'unused_presets',
  'toolbar_position',
  'show_arrows',
  'show_now_button',
  'show_reset_button',
  'show_range_label',
  'show_quick_ranges',
  'show_presets_menu',
  'show_download',
  'corner_radius',
  'toolbar_background',
  'toolbar_color',
  'drag_action',
  'height',
  'values_placement',
  'value_position',
  'values_color',
  'name_align',
  'values_align',
  'values_gap',
  'line_focus',
  'value_tap_action',
  'value_hold_action',
  'show_names',
  'value_size',
  'name_size',
  'timeline_row_height',
  'timeline_names',
  'timeline_labels',
  'timeline_durations',
  'state_times',
  'state_totals',
  'state_times_placement',
  'grid_style',
  'show_now_line',
  'now_offset',
  'y_padding_top',
  'y_padding_bottom',
  'x_padding_left',
  'x_padding_right',
  'tooltip',
  'line_width',
  'faded_opacity',
  'fade_rescale',
  'x_axis_show',
  'x_axis_grid',
  'x_axis_label_size',
  'y_axis_show',
  'y_axis_grid',
  'y_axis_label_size',
  'y_axis_units',
  'y_axis_zero',
  'y_axes',
  'reference_lines',
  'lightweight',
  'animation',
  'effects',
  'effects_on_days',
  'effects_random',
  'effects_packs',
  'effects_order',
  'effects_ticked',
  'effects_removed',
  'effects_duration',
  'effects_every',
  'effects_speed',
  'data_source',
  'statistic',
  'raw_max_hours',
  'five_minute_max_days',
  'hourly_max_days',
  'csv_separator',
  'csv_decimal',
  'csv_fill',
];

/** A length of time such as "30m", which the editor's percentage sliders cannot show. */
const isLength = (value: unknown) => typeof value === 'string' && !/^\s*\d+(\.\d+)?\s*%?\s*$/.test(value) && value !== 'none';

const percentOf = (value: unknown) => {
  const n = Number(String(value ?? '').replace('%', ''));
  return Number.isFinite(n) ? n : 0;
};

const isBlank = (value: unknown) => value === undefined || value === null || value === '';

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Valid range ids (lengths and presets), without repeats: lengths shortest first, then presets. */
export function tidyRangeItems(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const items = value.map((text) => parseRangeItem(String(text))).filter((item): item is RangeItem => Boolean(item));
  return sortRangeItems(items).map(rangeItemId);
}

/** Valid range ids without repeats, in the order given: the order the card shows them. */
export function rangeIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.map((text) => parseRangeItem(String(text))).filter((item): item is RangeItem => Boolean(item)).map(rangeItemId);
  return [...new Set(ids)];
}

/** Adds an entry: in its sorted place while the list is in the standard order, so it stays so; otherwise at the end. */
export function insertRangeItem(key: string, list: string[], id: string): string[] {
  const sort = key === 'presets' ? tidyMenuItems : tidyRangeItems;
  return same(list, sort(list)) ? sort([...list, id]) : [...list, id];
}

/** Menu entries: presets in their usual order first, then lengths, shortest first. */
export function tidyMenuItems(value: unknown): string[] {
  const ids = tidyRangeItems(value);
  const presets = ids.filter((id) => (PRESET_IDS as readonly string[]).includes(id));
  return [...presets, ...ids.filter((id) => !presets.includes(id))];
}

/** How a range shows in the editor's lists: "Past 45 minutes", "Today". */
export function rangeLabel(id: string): string {
  const item = parseRangeItem(id);
  return item ? menuLabel(item) : id;
}

/** The flat form the editor's fields show: the config with every default filled in. */
export function toForm(config: CardConfigInput): FormData {
  const form: FormData = {
    ...DEFAULTS,
    quick_ranges: [...DEFAULT_QUICK_RANGES],
    presets: [...PRESET_IDS],
    unused_quick_ranges: [],
    unused_presets: [],
  };
  for (const [key, value] of Object.entries(config)) {
    if (key !== 'type' && key !== 'entities' && value !== undefined) form[key] = value;
  }
  // To the card an empty effects key is the default list, and a bare off, which YAML 1.1 reads as false, is off.
  const effects: unknown = config.effects;
  if (effects === null) form.effects = DEFAULTS.effects;
  if (effects === false) form.effects = 'off';
  // now_offset is the older name for the space after the end.
  const right = config.x_padding_right ?? config.now_offset;
  form.x_padding_right = isLength(right) ? 0 : percentOf(right);
  form.x_padding_left = isLength(config.x_padding_left) ? 0 : percentOf(config.x_padding_left);
  form.y_padding_top = config.y_padding_top === undefined ? 5 : percentOf(config.y_padding_top);
  form.y_padding_bottom = config.y_padding_bottom === undefined ? 5 : percentOf(config.y_padding_bottom);
  // grid_style is the older name for the horizontal grid lines.
  if (config.y_axis_grid === undefined && config.grid_style !== undefined) form.y_axis_grid = config.grid_style;
  form.animation = config.animation ?? !(config.lightweight ?? true);  // Shown as a percentage, saved as a fraction.
  form.faded_opacity = Math.round(Number(config.faded_opacity ?? DEFAULT_FADED_OPACITY) * 100);
  return form;
}

/**
 * Back to a tidy config: values equal to their defaults are left out, keys
 * keep a readable order, and options the editor does not show survive.
 */
export function fromForm(form: FormData, original: CardConfigInput, entities: EntityItem[]): CardConfigInput {
  const out: Record<string, unknown> = { type: original.type ?? 'custom:chart-explorer-card' };
  if (typeof form.title === 'string' && form.title.trim()) out.title = form.title;
  out.entities = entities;

  for (const key of CARD_COLORS) if (!isBlank(form[key])) out[key] = form[key];
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const value = form[key];
    if (!isBlank(value) && !same(value, fallback)) out[key] = value;
  }
  // No fixed default: unset, the units follow the number of scales, and the editor clears a value equal to that.
  if (typeof form.y_axis_units === 'boolean') out.y_axis_units = form.y_axis_units;

  const toolbar = rangeIds(form.quick_ranges ?? DEFAULT_QUICK_RANGES);
  if (!same(toolbar, DEFAULT_QUICK_RANGES)) out.quick_ranges = toolbar;
  const menu = rangeIds(form.presets ?? PRESET_IDS);
  if (!same(menu, PRESET_IDS)) out.presets = menu;
  // Custom lengths switched off: kept so the editor can offer them again.
  for (const [key, list] of [
    ['unused_quick_ranges', toolbar],
    ['unused_presets', menu],
  ] as const) {
    const unused = tidyRangeItems(form[key]).filter((id) => !list.includes(id));
    if (unused.length) out[key] = unused;
  }

  const opacity = Number(form.faded_opacity) / 100;
  if (Number.isFinite(opacity) && Math.abs(opacity - DEFAULT_FADED_OPACITY) > 0.001) {
    out.faded_opacity = Math.round(opacity * 100) / 100;
  }
  // Animation is written only when it differs from what lightweight mode implies.
  const lightweight = out.lightweight === undefined ? true : Boolean(out.lightweight);
  if (typeof form.animation === 'boolean' && form.animation === lightweight) out.animation = form.animation;

  // Lengths of time set in YAML stay when the slider was left alone.
  const originalRight = original.x_padding_right ?? original.now_offset;
  if (!out.x_padding_right && isLength(originalRight)) out.x_padding_right = originalRight;
  if (!out.x_padding_left && isLength(original.x_padding_left)) out.x_padding_left = original.x_padding_left;
  const scales = tidyScales(form.y_axes);
  if (scales.length) out.y_axes = scales;
  const references = tidyReferences(form.reference_lines);
  if (references.length) out.reference_lines = references;

  for (const [key, value] of Object.entries(original)) {
    if (!(key in out) && !ORDER.includes(key) && key !== 'recorder_days') out[key] = value;
  }
  const ordered: Record<string, unknown> = {};
  for (const key of ORDER) if (key in out) ordered[key] = out[key];
  for (const [key, value] of Object.entries(out)) if (!(key in ordered)) ordered[key] = value;
  return ordered as CardConfigInput;
}

// ---- Entities ----

const ENTITY_DEFAULTS = {
  curve: 'smooth',
  fill: false,
  show_in_header: true,
  show_unit: true,
  show_name: true,
  show_in_chart: true,
  show_range: false,
  envelope: false,
  show_extrema: false,
  show_state_times: true,
};
// state_colors is not listed: the state colour form edits it, and the main form keeps it as it is.
const ENTITY_KEYS = [
  'entity',
  'multiply',
  'time_shift',
  'average_over',
  'show_range',
  'envelope',
  'show_extrema',
  'color_thresholds',
  'color_thresholds_blend',
  'show_in_chart',
  'divide_by',
  'add',
  'min_divisor',
  'attribute',
  'type',
  'on_states',
  'show_state_times',
  'total_states',
  'name',
  'color',
  'unit',
  'curve',
  'line_style',
  'fill',
  'fill_opacity',
  'width',
  'y_axis',
  'decimals',
  'show_in_header',
  'show_name',
  'show_unit',
  'faded',
  'statistic',
];

export function entityId(item: EntityItem): string {
  return typeof item === 'string' ? item : item.entity;
}

/** The original text (rgba(), names) while the picker still shows it; hex once the user picks another colour. */
export function pickedColor(rgb: number[], original: string | undefined, automatic: string): string | undefined {
  const hex = toHex(rgb);
  const was = original === undefined ? undefined : toRgb(original);
  if (was && toHex(was) === hex) return original;
  return hex === toHex(toRgb(automatic) ?? [0, 0, 0]) ? undefined : hex;
}

/** Card colours with no default: the picker shows the colour in use until one is picked. */
export const CARD_COLORS = ['toolbar_color'];

/** What a card colour picker writes: nothing for the colour in use, the colour as written while the picker still shows it. */
export function cardColor(rgb: number[], before: unknown, shown: string): unknown {
  if (Array.isArray(before) && same(before, rgb)) return before;
  return pickedColor(rgb, typeof before === 'string' ? before : undefined, shown);
}

// attribute_time and the values to draw sit inside attribute.
const INSIDE_ATTRIBUTE: Record<string, string[]> = { attribute_time: ['time'], attribute_values: ['values', 'value', 'low', 'high'] };

/** Whether an entity's config sets the setting behind a field. */
export function entitySets(item: EntityItem, name: string): boolean {
  if (typeof item === 'string') return false;
  const inside = INSIDE_ATTRIBUTE[name];
  if (!inside) return name in item;
  const source = item.attribute;
  return typeof source === 'object' && inside.some((key) => (source as unknown as Record<string, unknown>)[key] !== undefined);
}

/** An entity with the named fields back at their defaults; a plain ID once nothing else is set. */
export function resetEntity(item: EntityItem, names: string[]): EntityItem {
  if (typeof item === 'string') return item;
  const e: Record<string, unknown> = { ...item };
  for (const name of names) {
    const inside = INSIDE_ATTRIBUTE[name];
    if (!inside) {
      delete e[name];
      // add and min_divisor apply only to a ratio.
      if (name === 'divide_by') for (const key of ['add', 'min_divisor']) delete e[key];
      // The blend applies only with thresholds.
      if (name === 'color_thresholds') delete e.color_thresholds_blend;
    } else if (typeof e.attribute === 'object') {
      const source: Record<string, unknown> = { ...(e.attribute as AttributeSourceInput) };
      for (const key of inside) delete source[key];
      e.attribute = Object.keys(source).length === 1 ? source.name : source;
    }
  }
  return Object.keys(e).length === 1 ? item.entity : (e as unknown as EntityConfigInput);
}

// What Reset all keeps: what the card shows, Home Assistant's own keys, and pasted effects (unticked, as after the list's own reset): unlike a custom range, one cannot be typed in again.
const KEEP_CARD = ['type', 'title', 'entities', 'effects_packs', 'grid_options', 'view_layout', 'layout_options', 'visibility', 'disabled'];
const KEEP_ENTITY = ['entity', 'name', 'attribute', 'statistic', 'unit', 'multiply', 'divide_by', 'add', 'min_divisor', 'time_shift', 'average_over'];
const pick = (from: object, keys: string[]) => Object.fromEntries(Object.entries(from).filter(([key]) => keys.includes(key)));

/** The card with every setting at its default; the entities keep what picks their data. */
export function resetAll(config: CardConfigInput): CardConfigInput {
  const card = pick(config, KEEP_CARD) as CardConfigInput;
  card.entities &&= card.entities.map((item) => {
    if (typeof item === 'string') return item;
    const e = pick(item, KEEP_ENTITY) as unknown as EntityConfigInput;
    return Object.keys(e).length === 1 ? e.entity : e;
  });
  return card;
}

/** Form data for one entity, with its current (or default) colour as RGB. */
export function entityToForm(item: EntityItem, defaultColor: string, lineWidth = 2): FormData {
  const e: EntityConfigInput = typeof item === 'string' ? { entity: item } : item;
  const source = typeof e.attribute === 'string' ? { name: e.attribute } : e.attribute;
  return {
    ...ENTITY_DEFAULTS,
    ...e,
    width: e.width ?? lineWidth,
    attribute: undefined,
    divide_by: e.divide_by === undefined ? [] : [e.divide_by].flat(),
    add: e.add === undefined ? [] : [e.add].flat(),
    attribute_name: source?.name ?? '',
    attribute_time: source?.time ?? 'auto',
    fill_opacity: e.fill_opacity === undefined ? undefined : Math.round(e.fill_opacity * 100),
    color: toRgb(e.color ?? defaultColor) ?? toRgb(defaultColor),
    line_style: e.line_style ?? 'auto',
    y_axis: e.y_axis ?? 'auto',
    statistic: e.statistic ?? 'auto',
    type: e.type ?? 'auto',
    on_states: e.on_states ?? [],
    total_states: e.total_states ?? [],
  };
}

/** Back to the shortest config for one entity: a plain ID when nothing else is set. */
export function entityFromForm(form: FormData, original: EntityItem, defaultColor: string, lineWidth = 2): EntityItem {
  const base: Record<string, unknown> = typeof original === 'string' ? {} : { ...original };
  const out: Record<string, unknown> = { entity: String(form.entity ?? entityId(original)) };
  if (typeof form.attribute_name === 'string' && form.attribute_name) {
    // The values to draw are edited in their own section; a different attribute starts afresh.
    const before = base.attribute;
    const previous: AttributeSourceInput | undefined = typeof before === 'string' ? { name: before } : (before as AttributeSourceInput | undefined);
    const next: AttributeSourceInput = previous?.name === form.attribute_name ? { ...previous } : { name: form.attribute_name };
    if (form.attribute_time && form.attribute_time !== 'auto') next.time = String(form.attribute_time);
    else delete next.time;
    out.attribute = Object.keys(next).length === 1 ? next.name : next;
  }
  const list = (value: unknown) => (Array.isArray(value) ? value.map(String).filter(Boolean) : value ? [String(value)] : []);
  const divideBy = list(form.divide_by);
  if (divideBy.length && !out.attribute) {
    out.divide_by = divideBy.length === 1 ? divideBy[0] : divideBy;
    const add = list(form.add);
    if (add.length) out.add = add.length === 1 ? add[0] : add;
    if (typeof form.min_divisor === 'number' && Number.isFinite(form.min_divisor)) out.min_divisor = form.min_divisor;
  }
  if (form.type && form.type !== 'auto' && !out.attribute) out.type = form.type;
  if (typeof form.name === 'string' && form.name.trim()) out.name = form.name;
  if (Array.isArray(form.color)) {
    const color = pickedColor(form.color as number[], typeof original === 'string' ? undefined : original.color, defaultColor);
    if (color) out.color = color;
  }
  if (typeof form.unit === 'string' && form.unit.trim()) out.unit = form.unit;
  if (form.curve && form.curve !== ENTITY_DEFAULTS.curve) out.curve = form.curve;
  if (form.line_style && form.line_style !== 'auto') out.line_style = form.line_style;
  if (form.fill === true) out.fill = true;
  if (form.show_range === true) out.show_range = true;
  if (form.envelope === true) out.envelope = true;
  if (form.show_extrema === true) out.show_extrema = true;
  const steps = tidyThresholds(form.color_thresholds);
  if (steps.length) out.color_thresholds = steps;
  if (steps.length && typeof form.color_thresholds_blend === 'number' && form.color_thresholds_blend > 0) {
    out.color_thresholds_blend = Math.min(100, form.color_thresholds_blend);
  }
  if (form.fill === true && typeof form.fill_opacity === 'number' && Number.isFinite(form.fill_opacity)) {
    out.fill_opacity = Math.min(100, Math.max(0, form.fill_opacity)) / 100;
  }
  if (typeof form.width === 'number' && form.width !== lineWidth) out.width = form.width;
  if (form.y_axis && form.y_axis !== 'auto') out.y_axis = form.y_axis;
  if (typeof form.decimals === 'number' && Number.isFinite(form.decimals)) out.decimals = form.decimals;
  if (typeof form.multiply === 'number' && Number.isFinite(form.multiply) && form.multiply !== 0 && form.multiply !== 1) {
    out.multiply = form.multiply;
  }
  if (form.show_in_header === false) out.show_in_header = false;
  if (form.show_in_chart === false) out.show_in_chart = false;
  if (typeof form.time_shift === 'string' && form.time_shift.trim()) out.time_shift = form.time_shift.trim();
  if (typeof form.average_over === 'string' && form.average_over.trim()) out.average_over = form.average_over.trim();
  if (form.show_name === false) out.show_name = false;
  if (form.show_unit === false) out.show_unit = false;
  // Not shown in the editor, but kept when set in YAML.
  if (form.faded === true) out.faded = true;
  if (form.statistic && form.statistic !== 'auto') out.statistic = form.statistic;
  if (Array.isArray(form.on_states) && form.on_states.length) out.on_states = form.on_states;
  if (form.show_state_times === false) out.show_state_times = false;
  if (Array.isArray(form.total_states) && form.total_states.length) out.total_states = form.total_states;
  for (const [key, value] of Object.entries(base)) {
    if (!ENTITY_KEYS.includes(key)) out[key] = value;
  }
  return Object.keys(out).length === 1 ? (out.entity as string) : (out as unknown as EntityConfigInput);
}

// ---- Labels, explanations and field definitions ----

export const LABELS: Record<string, string> = {
  title: 'Title',
  chart_type: 'Chart type',
  stacked: 'Stack the bars',
  compare: 'Compare with the period before',
  period: 'Length of each bar',
  timeline_row_height: 'Strip height',
  timeline_names: 'Names above the strips',
  timeline_labels: 'States written inside the strips',
  timeline_durations: 'Durations written inside the strips',
  state_times: 'Times of each state',
  state_totals: 'Total time in the window',
  state_times_placement: 'Where they show',
  show_state_times: 'Show times and totals',
  total_states: 'States the total counts',
  type: 'Draw as',
  on_states: 'States that shade the band',
  state_colors: 'State colours',
  state_names: 'State names',
  default_range: 'Starting window',
  toolbar_position: 'Toolbar position',
  height: 'Chart height',
  values_placement: 'Row position',
  value_position: 'Value position',
  values_color: 'Entity colour',
  name_align: 'Name alignment',
  value_size: 'Value text size',
  name_size: 'Name text size',
  x_axis_grid: 'Vertical grid lines',
  y_axis_grid: 'Horizontal grid lines',
  show_now_line: 'Line at the present time',
  show_arrows: 'Previous and next arrows',
  show_now_button: 'Now button',
  show_reset_button: 'Reset button',
  show_range_label: 'Dates and times',
  show_quick_ranges: 'Show quick ranges',
  show_presets_menu: 'Presets menu',
  show_download: 'Download button',
  corner_radius: 'Corner radius',
  toolbar_background: 'Toolbar background',
  toolbar_color: 'Background colour',
  drag_action: 'Dragging the chart',
  values_align: 'Row alignment',
  values_gap: 'Space between values',
  line_focus: 'Pick out a line from its value',
  value_tap_action: 'Tapping a value',
  value_hold_action: 'Long tap on a value',
  y_padding_top: 'Space above the highest value',
  y_padding_bottom: 'Space below the lowest value',
  x_padding_left: 'Space before the start',
  x_padding_right: 'Space after the end',
  tooltip: 'Floating tooltip beside the cursor',
  line_width: 'Line width',
  faded_opacity: 'Faded line opacity',
  fade_rescale: 'Rescale the axis when a line is faded',
  x_axis_show: 'Show time labels',
  x_axis_label_size: 'Time label size',
  y_axis_show: 'Show value labels',
  y_axis_label_size: 'Value label size',
  y_axis_units: 'Show units above the axes',
  y_axis_zero: 'Always include zero',
  scale_unit: 'Unit',
  reference_value: 'Value',
  reference_name: 'Name',
  reference_color: 'Colour',
  reference_line_style: 'Line',
  reference_y_axis: 'Scale',
  scale_min: 'Lowest value',
  scale_max: 'Highest value',
  scale_type: 'Scale type',
  lightweight: 'Lightweight mode',
  animation: 'Animations',
  effects_on_days: 'Only on their days',
  effects_random: 'Random order',
  effects_duration: 'Duration',
  effects_every: 'Time between starts',
  effects_speed: 'Speed',
  data_source: 'Data source',
  raw_max_hours: 'Every recorded change for windows up to',
  five_minute_max_days: '5-minute averages for windows up to',
  hourly_max_days: 'Hourly averages for windows up to',
  csv_separator: 'Separator',
  csv_decimal: 'Decimal mark',
  csv_fill: 'Cells without a point',
  entity: 'Entity',
  name: 'Name',
  color: 'Colour',
  width: 'Line width',
  curve: 'Line shape',
  line_style: 'Line type',
  fill: 'Fill under the line',
  fill_opacity: 'Fill opacity',
  multiply: 'Multiply by',
  time_shift: 'Shift in time',
  average_over: 'Average over',
  color_thresholds: 'Colour thresholds',
  color_thresholds_blend: 'Blend between colours',
  threshold_value: 'At or above',
  threshold_color: 'Colour',
  show_range: 'Shade the range behind the line',
  envelope: 'Band for crowded readings',
  show_extrema: 'Mark the lowest and highest point',
  show_in_chart: 'Draw in the chart',
  divide_by: 'Divide by',
  add: 'Add to this meter',
  min_divisor: 'Smallest divisor',
  attribute_name: 'Draw from',
  attribute_time: 'Time in each item',
  unit: 'Unit',
  decimals: 'Decimal places',
  y_axis: 'Scale (y-axis)',
  statistic: 'Value drawn on long windows',
  show_in_header: 'Show the value above the chart',
  show_name: 'Show the name with the value',
  show_names: 'Show names',
  show_unit: 'Show the unit',
  language: 'Language',
};

export const HELPERS: Record<string, string> = {
  // One paragraph per chart type; the editor shows the chosen type's (pie and donut share one).
  chart_type_line: "One line per entity over time: the usual choice for temperatures, power and other readings. Here each entity can be drawn its own way, under Draw as on its page, so lines can share the chart with bars, status strips or bands.",
  chart_type_area: "The lines stacked as filled areas, each on top of the one before, so entities on the same scale add up: the power of several circuits, for example. Here each entity can be drawn its own way, under Draw as on its page. Not with a logarithmic scale.",
  chart_type_bar: "One bar per period, from 15 minutes to a year. Meters such as energy show how much they rose in each bar, other entities their average: best for amounts per hour, day or month. Here each entity can be drawn its own way, under Draw as on its page, so a line can run over the bars.",
  chart_type_pie: "Each entity's share over the window: meters by how much they rose, other entities by their average. Best for a few entities that make up a whole, such as the energy of each circuit. An entity with states gets a chart of its own with the time spent in each state. No other chart type is drawn with it: Draw as only decides whether an entity counts as numbers or as states.",
  chart_type_heatmap: "One entity, with the days of the window across and the hours of the day down, coloured by value: best for seeing daily patterns over a week or more. It shows the first entity that is not faded (tap names to choose); states take the colour of the state that held longest in each hour. No other chart type is drawn with it: Draw as only decides whether the entity counts as numbers or as states.",
  stacked: 'Bars on the same scale stand on top of each other instead of side by side.',
  compare:
    'Draws each line and bar a second time from the window before, thinner and greyer: yesterday under today, last week under this week, the 24 hours before under 24h. Not for months, years, stacked bars, areas, pies or heatmaps. The earlier values stay out of the values row and the CSV file.',
  period: 'Automatic uses hours for windows up to two days, then days, weeks (up to about six months) and months. Fifteen minutes, quarters (January, April, July, October) and years are never chosen automatically; fifteen minutes reach back as far as the recorder keeps 5-minute statistics and raw history. Meters show how much they rose in each bar; other entities their average.',
  timeline_row_height: 'Height of each strip in pixels.',
  timeline_names: 'The entity name above each strip, so strips can be told apart.',
  timeline_labels: 'The state, such as Standby, inside each part of a strip that is wide enough.',
  timeline_durations:
    'How long each part of a strip lasted, such as "Heating · 40 min", where it fits. A part cut off by the edge of the window has none. On long windows a part can include changes too short to draw.',
  state_times:
    'For timeline strips and bands: when the state under the cursor began and ended, and how long it lasted, such as "06:00 – 06:40 · 40 min". Without the cursor, the current state: "since 16:40 · 13 min". A state that began before the window reads "until 17:20", as its start is not known.',
  state_totals:
    "How long the state under the cursor (without it, the current state) held over the window, such as \"6 h 20 min in view · 8 times\". A band counts the time it is shaded. An entity's page can choose other states to count.",
  state_times_placement:
    'The values row follows the cursor only while the tooltip is off; with it on, the row shows the current state. Tooltip only needs the tooltip on, under Lines and tooltip.',
  type: 'For Lines, Areas and Bars charts. Automatic draws numbers as lines (bars in a bar chart) and text or on/off states, such as a heat pump status, as a strip under the chart. A band shades the chart behind the lines while the entity is on. A pie, donut or heatmap counts an entity drawn as a strip or band by its states, and any other by its numbers.',
  on_states: 'Leave empty to shade every state except off, idle, standby and the like.',
  default_range: 'The window the card opens with: any quick range, menu entry or preset.',
  toolbar_position: 'Where the time controls and the download button sit.',
  height: 'Height of the chart area in pixels, without the toolbar and values.',
  values_placement: 'Above or below the chart.',
  values_color: "Where each entity's colour shows in the values row. Coloured text is darkened or lightened where needed to stay readable.",
  value_position: 'Where each value sits relative to its entity name.',
  values_align: 'How the entities spread across the card. Spread puts the first and last at the edges; Even leaves the same room around each.',
  name_align: 'How each name lines up with its value when one sits above the other.',
  line_width: "For every line on the card. A width set on an entity's page applies to that entity instead.",
  faded_opacity: 'How visible a line stays after you tap its name.',
  show_range_label: 'The window shown, such as Mon 26 Oct 00:00 - Sun 1 Nov 23:59. Turned off, its space stays empty for a clean look; Custom… stays in the Presets menu.',
  show_quick_ranges: 'At the top of the Presets menu.',
  show_presets_menu: 'Holds the quick ranges (1h, 6h…), the menu entries and Custom…; turned off, none of them are shown.',
  show_reset_button: 'Goes back to the starting window.',
  show_download: 'CSV and PNG export.',
  corner_radius: "How round the toolbar, its buttons, the menu entries and the chart's bars, strips, cells and slices are; 0 gives square corners.",
  toolbar_background: 'The faint capsule behind the toolbar buttons.',
  toolbar_color: "The capsule's colour. Until one is picked, the theme's is used and the picker shows the card background.",
  drag_action: 'Either way, pinch or Ctrl + mouse wheel zooms and Shift + drag selects a part. Double-click or double-tap goes back to the window picked in the toolbar.',
  values_gap: 'Between one entity and the next.',
  line_focus: 'Resting the mouse or keyboard focus on a value picks out its line.',
  value_tap_action: 'A click, a short tap or Enter on a value.',
  value_hold_action: 'Holding a finger on a value. Unless this is Nothing, the phone shows no menu or text selection there, except where Pick out the line has no line to pick out: with line focus off, and on pie, donut and heatmap charts.',
  show_names: 'Tapping a name on the card fades its entity, so without names an entity cannot be faded by tapping; hovering a value still shows whose it is.',
  show_name: 'Turned off, only the value or state shows, and a timeline strip loses its name above it. Tapping the name is what fades the entity, so it cannot be faded by tapping without it.',
  y_padding_top: 'A share of the value range left empty at the top. 0 puts the highest value on the top edge.',
  y_padding_bottom: 'A share of the value range left empty at the bottom. 0 puts the lowest value on the bottom edge.',
  x_padding_left: 'A share of the time window left empty at the left edge.',
  x_padding_right: 'A share of the time window left empty at the right edge. On rolling windows such as 24h the end is the present, so this brings the line at the present into view.',
  fade_rescale: 'When on, the y-axis fits the lines that are not faded; the faded ones may run off the chart.',
  tooltip: 'A box beside the cursor line listing the values at that time. With it on, the values row keeps showing the current values; with it off, the values row follows the cursor.',
  x_axis_grid: 'Lines up the chart at each time label.',
  y_axis_grid: 'Lines across the chart at each value label.',
  y_axis_units: 'Writes the unit, such as °C or W, at the top of each axis. On by default when the chart has two scales.',
  y_axis_zero: 'Each axis starts at zero instead of fitting the values closely. Turns off Rescale the axis when a line is faded.',
  scale_unit: 'The unit whose numbers show on this side. By default the first unit is on the right and the second on the left; picking the other side\'s unit swaps them. Units on neither side keep their lines without numbers. Lowest and highest values stay with their unit.',
  reference_name: 'Drawn above the left end of the line. Empty draws no name.',
  reference_y_axis: 'The scale the value is read on. Automatic is the first scale.',
  scale_min: 'Empty fits the scale to the values shown.',
  scale_max: 'Empty fits the scale to the values shown. A highest value not above the lowest is ignored.',
  scale_type: 'Log suits values that span several powers of ten; values at or below zero become gaps. Not offered for stacked bars or area charts.',
  lightweight: 'No animations, and live updates redraw the chart at most every 10 seconds. Saves processor time and battery on tablets and phones.',
  animation: 'Smooth transitions when the chart changes. Follows lightweight mode unless you change it here.',
  effects_on_days:
    'Each effect plays only on its own days: Santa on 24 and 25 December, fireworks on 31 December and 1 January. Turned off, the ticked effects play every day. Nothing plays on a device set to reduce motion.',
  effects_random: 'Turned off, each start plays the next ticked effect of the list. Turned on, each start picks one of them by chance.',
  effects_duration: 'How long an effect plays each time. Long play keeps the device drawing every frame, which uses battery on tablets and phones.',
  effects_every: 'From one start on this card to its next, so never shorter than the duration. The same as the duration plays without a pause. Charts on one page take turns.',
  data_source: 'Automatic: every recorded change for short windows, averages for long ones. Raw history always shows every change and loads more; statistics load less and average each period.',
  raw_max_hours: "In Automatic, longer windows switch to averages; higher values show more detail and load more data. An attribute's history loads only this far back.",
  five_minute_max_days: 'Home Assistant keeps 5-minute averages only as long as raw history; older parts use hourly averages.',
  hourly_max_days: 'Longer windows use daily averages, and weekly ones beyond three years.',
  csv_separator: 'Comma suits most programs; Excel set up for European formats expects a semicolon.',
  csv_decimal: 'Use a comma with the semicolon separator for European Excel.',
  csv_fill: 'Blank keeps only the recorded points. Repeat fills each empty cell with that entity\'s last value, which suits Excel charts and formulas.',
  unit: 'Leave empty to use the entity unit. For a list from an attribute it starts as kW when the entity reports kWh (forecast slots hold power), and otherwise has none.',
  show_unit: 'The unit, such as °C, after the value above the chart and in the tooltip.',
  decimals: 'Leave empty to use the entity display precision; a list from an attribute then shows up to two decimal places.',
  line_style: 'Automatic is a solid line; from the ninth entity on, lines are dashed so colours can repeat. None leaves only the fill or the shaded range.',
  fill_opacity: 'Leave empty for a fill that fades downwards; a percentage gives an even fill at that opacity.',
  attribute_name: 'The recorded history, or a list kept in one of the entity\'s attributes, such as a solar forecast or electricity prices. A list is drawn as it is now, including times still to come.',
  time_shift:
    'Moves the entity in time: -8h draws, at each moment, the value from 8 hours earlier, so a forecast made 8 hours ago lines up with the actual values. Minutes are m or min. Leave empty for none.',
  show_in_chart:
    'Off keeps the entity in the values row only, with its current value: no line and no scale of its own.',
  multiply:
    'Multiplies every value of this entity, for a unit the card cannot convert, such as 1000 to show a sensor in kW as W; set the unit to match. W and kW, Wh and kWh are converted without it. Leave empty for none.',
  divide_by:
    "Makes this meter a ratio: its rise in each period divided by the rise of these meters, added together. Heat delivered over electricity used gives a heat pump's COP. Wh and kWh convert; the ratio has no unit unless you set one, such as COP.",
  add: 'Meters whose rise is added to this one\'s before dividing, such as hot water to space heating.',
  min_divisor:
    'Periods where the divisor rose less than this, in its unit, stay empty, so a nearly idle day shows no absurd ratio. Leave empty for 50 Wh (0.05 kWh); other units count anything above zero.',
  attribute_time: 'The key holding each item\'s time. It is found automatically when it is called period_start, start, datetime, time and the like.',
  y_axis: 'Entities with different units cannot share one scale: 1,500 W would flatten a 20 °C line. Automatic gives each unit its own scale; the first unit\'s numbers show on the right and the second\'s on the left (Style, Scales). The first or second unit\'s scale puts this entity on that scale.',
  language:
    "The language of this card's own text and of its dates. These translations were produced automatically and have not been checked by a native speaker, so they may contain errors. Corrections are welcome; docs/translating.md on the card's GitHub page says how to send one.",
  statistic: 'For every entity: windows longer than 24 hours draw one point per 5 minutes, hour or day, with its average, lowest and highest value. Highest keeps short peaks, lowest keeps dips; energy and water meters always show their reading. An entity can choose differently on its own page.',
};

type Option = [value: string, label: string];
type SelectOption = [...Option, disabled?: boolean];
/** `data` marks a label made at run time or already in the editor's language, which stays as it is; `key` is a translation key of its own. */
interface OptionItem {
  value: string;
  label: string;
  disabled?: boolean;
  data?: true;
  key?: string;
}

const select = (options: (SelectOption | OptionItem)[], extra: Record<string, unknown> = {}) => ({
  select: {
    mode: 'dropdown',
    options: options.map((o) => (Array.isArray(o) ? { value: o[0], label: o[1], ...(o[2] ? { disabled: o[2] } : {}) } : o)),
    ...extra,
  },
});

/** Options whose labels are data, such as range names, scales and attribute keys. */
const asData = (options: Option[]): OptionItem[] => options.map(([value, label]) => ({ value, label, data: true }));

// Rows pair only fields of the same kind (two dropdowns, or two text or number
// boxes); sliders and switches get their own row. Home Assistant draws those
// kinds at different heights, so mixed pairs do not line up.
const grid = (...schema: unknown[]) => ({ type: 'grid', name: '', schema });

const number = (min: number, max: number, step: number, unit?: string, mode = 'box') => ({
  number: { min, max, step, mode, ...(unit ? { unit_of_measurement: unit } : {}) },
});

const box = (options: { value: string; label: string }[], columns: number) => ({
  select: { mode: 'box', box_max_columns: columns, options },
});

// The sketches are built once, when the module loads, not on every render.
const CHART_TYPES = boxOptions(
  [
    ['line', 'Lines'],
    ['area', 'Areas'],
    ['bar', 'Bars'],
    ['pie', 'Pie'],
    ['donut', 'Donut'],
    ['heatmap', 'Heatmap'],
  ],
  chartThumb,
);

function chartTypeSchema(narrow: boolean): unknown[] {
  return [{ name: 'chart_type', selector: box(CHART_TYPES, narrow ? 2 : 3) }];
}

function startSchema(form: FormData): unknown[] {
  // The starting window may be any entry, or a span written in YAML that is in neither list.
  const ids = [
    ...new Set([...tidyRangeItems(form.quick_ranges), ...tidyRangeItems(form.presets), ...PRESET_IDS, ...tidyRangeItems([form.default_range])]),
  ];
  return [{ name: 'default_range', selector: select(asData(ids.map((id): Option => [id, rangeLabel(id)]))) }, { name: 'compare', selector: { boolean: {} } }];
}

const DRAG_SCHEMA: unknown[] = [
  {
    name: 'drag_action',
    selector: select([
      ['pan', 'Moves the time window'],
      ['zoom', 'Selects a part to zoom into'],
    ]),
  },
];

const TITLE_SCHEMA: unknown[] = [{ name: 'title', selector: { text: {} } }];

const TOOLBAR_POSITIONS: Option[] = [
  ['top', 'Top'],
  ['bottom', 'Bottom'],
  ['off', 'Off'],
];

export const TOOLBAR_POSITION_SCHEMA: unknown[] = [
  { name: 'toolbar_position', selector: box(boxOptions(TOOLBAR_POSITIONS, toolbarThumb), 3) },
];

const LAYOUT_SCHEMA: unknown[] = [
  ...TOOLBAR_POSITION_SCHEMA,
  { name: 'show_arrows', selector: { boolean: {} } },
  { name: 'show_now_button', selector: { boolean: {} } },
  { name: 'show_reset_button', selector: { boolean: {} } },
  { name: 'show_range_label', selector: { boolean: {} } },
  { name: 'show_presets_menu', selector: { boolean: {} } },
  { name: 'show_download', selector: { boolean: {} } },
];

const VALUE_POSITIONS = boxOptions([
  ['above', 'Above'],
  ['below', 'Below'],
  ['left', 'Left'],
  ['right', 'Right'],
], (v, d) => valuesThumb('position', v, d));
const VALUES_COLORS = boxOptions([
  ['value', 'Value'],
  ['name', 'Name'],
  ['both', 'Both'],
  ['dot', 'Dot'],
  ['line', 'Line'],
  ['bar_bottom', 'Bar'],
], (v, d) => valuesThumb('color', v, d));
const VALUES_ALIGNS = boxOptions([
  ['left', 'Left'],
  ['center', 'Centre'],
  ['right', 'Right'],
  ['spread', 'Spread'],
  ['even', 'Even'],
], (v, d) => valuesThumb('align', v, d));

// While line_focus is off the choice stays, greyed out, so a saved line_focus still reads properly.
const valueActions = (form: FormData): SelectOption[] => [
  ['more_info', 'Open the more-info dialogue'],
  ['line_focus', 'Pick out the line, again to undo', form.line_focus === false],
  ['none', 'Nothing'],
];

function valuesSchema(form: FormData, narrow: boolean): unknown[] {
  const names = form.show_names !== false;
  const stacked = form.value_position === 'above' || form.value_position === 'below';
  return [
    { name: 'values_placement', selector: select([['above', 'Above the chart'], ['below', 'Below the chart']]) },
    { name: 'show_names', selector: { boolean: {} } },
    ...(names ? [{ name: 'value_position', selector: box(VALUE_POSITIONS, 2) }] : []),
    ...(names && stacked
      ? [{ name: 'name_align', selector: select([['left', 'Left'], ['center', 'Centred'], ['right', 'Right']]) }]
      : []),
    { name: 'values_color', selector: box(VALUES_COLORS, narrow ? 2 : 3) },
    { name: 'values_align', selector: box(VALUES_ALIGNS, narrow ? 2 : 3) },
    grid({ name: 'value_size', selector: number(10, 64, 1, 'px') }, { name: 'name_size', selector: number(8, 40, 1, 'px') }),
    { name: 'values_gap', selector: number(0, 120, 2, 'px') },
    { name: 'line_focus', selector: { boolean: {} } },
    { name: 'value_tap_action', selector: select(valueActions(form)) },
    { name: 'value_hold_action', selector: select(valueActions(form)) },
  ];
}


const SHAPE_SCHEMA: unknown[] = [
  { name: 'corner_radius', selector: number(0, 20, 1, 'px', 'slider') },
  { name: 'toolbar_background', selector: { boolean: {} } },
  { name: 'toolbar_color', selector: { color_rgb: {} } },
];

const GRID_OPTIONS: Option[] = [
  ['dashed', 'Dashed'],
  ['solid', 'Solid'],
  ['none', 'None'],
];

const CHART_SCHEMA: unknown[] = [
  { name: 'line_width', selector: number(0.5, 8, 0.5, 'px', 'slider') },
  { name: 'faded_opacity', selector: number(0, 100, 5, '%', 'slider') },
  { name: 'show_now_line', selector: { boolean: {} } },
  { name: 'tooltip', selector: { boolean: {} } },
  { name: 'fade_rescale', selector: { boolean: {} } },
];

export const X_AXIS_SCHEMA: unknown[] = [
  { name: 'x_axis_show', selector: { boolean: {} } },
  { name: 'x_axis_label_size', selector: number(8, 24, 1, 'px') },
  { name: 'x_axis_grid', selector: select(GRID_OPTIONS) },
];

export const Y_AXIS_SCHEMA: unknown[] = [
  { name: 'y_axis_show', selector: { boolean: {} } },
  { name: 'y_axis_units', selector: { boolean: {} } },
  { name: 'y_axis_zero', selector: { boolean: {} } },
  { name: 'y_axis_label_size', selector: number(8, 24, 1, 'px') },
  { name: 'y_axis_grid', selector: select(GRID_OPTIONS) },
];

/** One side's fields in the Scales group: the scale shown there, then that scale's range while there is one. */
export const scaleSchema = (scales: [id: string, label: string][], range: boolean, log = false): unknown[] => [
  { name: 'scale_unit', selector: select([...asData(scales), ['none', 'None']]) },
  ...(range ? [grid({ name: 'scale_min', selector: { number: { mode: 'box', step: 'any' } } }, { name: 'scale_max', selector: { number: { mode: 'box', step: 'any' } } })] : []),
  ...(range && log ? [{ name: 'scale_type', selector: select([['linear', 'Linear'], ['log', 'Log']]) }] : []),
];

/** The card refuses a log scale with stacked bars or an area chart, so the editor offers it only without them. */
export const logScaleAllowed = (form: FormData): boolean => form.stacked !== true && form.chart_type !== 'area';

/** One reference line's fields; `scales` are the chart's scales, the first being what Automatic means. */
export const referenceSchema = (scales: [id: string, label: string][]): unknown[] => [
  grid({ name: 'value', selector: { number: { mode: 'box', step: 'any' } } }, { name: 'name', selector: { text: {} } }),
  grid(
    { name: 'color', selector: { color_rgb: {} } },
    {
      name: 'line_style',
      selector: select([
        ['dashed', 'Dashed'],
        ['dotted', 'Dotted'],
        ['solid', 'Solid'],
      ]),
    },
  ),
  { name: 'y_axis', selector: select([['auto', 'Automatic'], ...asData(scales.slice(1))]) },
];

/** A reference line as its fields show it: the colour in use while none is set, and Automatic or the default for the rest. */
export const referenceToForm = (line: Partial<ReferenceLineInput>, automatic: string): FormData => ({
  value: line.value,
  name: line.name ?? '',
  color: toRgb(line.color ?? automatic) ?? [0, 0, 0],
  line_style: line.line_style ?? 'dashed',
  y_axis: line.y_axis ?? 'auto',
});

/** Writes only what differs from the defaults, so a saved line stays as short as the YAML would be. */
export const referenceFromForm = (data: FormData, original: Partial<ReferenceLineInput>, automatic: string): ReferenceLineInput => {
  const line: Record<string, unknown> = { value: data.value };
  if (data.name) line.name = data.name;
  const color = Array.isArray(data.color) ? pickedColor(data.color as number[], original.color, automatic) : original.color;
  if (color) line.color = color;
  if (data.line_style && data.line_style !== 'dashed') line.line_style = data.line_style;
  if (data.y_axis && data.y_axis !== 'auto') line.y_axis = data.y_axis;
  return line as unknown as ReferenceLineInput;
};

/** The colour a threshold's picker shows; a colour the picker cannot show (a name, var()) stays as written until another is picked. */
export const thresholdToForm = (step: Partial<ColorThresholdInput>): FormData => ({
  value: step.value,
  color: toRgb(step.color ?? '') ?? [0, 0, 0],
});

/** The threshold the form shows, with the colour written as it was while the picker still shows it. */
export const thresholdFromForm = (data: FormData, original: Partial<ColorThresholdInput>): ColorThresholdInput => {
  const rgb = Array.isArray(data.color) ? (data.color as number[]) : [0, 0, 0];
  const shown = toRgb(original.color ?? '') ?? [0, 0, 0];
  return { value: data.value as number, color: original.color !== undefined && toHex(rgb) === toHex(shown) ? original.color : toHex(rgb) };
};

/** The entity with its thresholds replaced; none removes the key, and a bare ID stays one. */
export function setThresholds(item: EntityItem, steps: ColorThresholdInput[]): EntityItem {
  if (!steps.length) return resetEntity(item, ['color_thresholds']);
  return { ...(typeof item === 'string' ? { entity: item } : item), color_thresholds: steps };
}

/** The blend slider's field, shown under the threshold list. */
export const thresholdBlendSchema = (): unknown[] => [{ name: 'color_thresholds_blend', selector: number(0, 100, 5, '%', 'slider') }];

/** The entity with its blend set; 0 removes the key. */
export function setThresholdBlend(item: EntityItem, blend: number): EntityItem {
  if (typeof item === 'string') return item;
  const e: Record<string, unknown> = { ...item };
  if (blend > 0) e.color_thresholds_blend = Math.min(100, blend);
  else delete e.color_thresholds_blend;
  return e as unknown as EntityConfigInput;
}

/** One colour threshold's fields. */
export const thresholdSchema = (): unknown[] => [
  grid({ name: 'value', selector: { number: { mode: 'box', step: 'any' } } }, { name: 'color', selector: { color_rgb: {} } }),
];

/** The `color_thresholds` entries with a number value and a colour. */
const tidyThresholds = (value: unknown): ColorThresholdInput[] =>
  (Array.isArray(value) ? (value as Partial<ColorThresholdInput>[]) : []).filter(
    (step) => typeof step?.value === 'number' && Number.isFinite(step.value) && typeof step.color === 'string' && step.color !== '',
  ) as ColorThresholdInput[];

/** The `reference_lines` entries with a number value, without empty or default keys. */
const tidyReferences = (value: unknown): ReferenceLineInput[] =>
  (Array.isArray(value) ? (value as Record<string, unknown>[]) : [])
    .filter((line) => typeof line?.value === 'number' && Number.isFinite(line.value))
    .map(
      (line) =>
        Object.fromEntries(
          Object.entries(line).filter(([k, v]) => v !== undefined && v !== '' && !(k === 'line_style' && v === 'dashed') && !(k === 'y_axis' && v === 'auto')),
        ) as unknown as ReferenceLineInput,
    );

/** The `y_axes` entries that set something, without empty keys. */
const tidyScales = (value: unknown): YAxisInput[] =>
  (Array.isArray(value) ? (value as Record<string, unknown>[]) : [])
    .map((axis) => Object.fromEntries(Object.entries(axis ?? {}).filter(([, v]) => v !== undefined)) as unknown as YAxisInput)
    .filter((axis) => Object.keys(axis).some((key) => key !== 'id'));

const SPACE_SCHEMA: unknown[] = [
  { name: 'height', selector: number(80, 1200, 10, 'px') },
  { name: 'y_padding_top', selector: number(0, 50, 1, '%', 'slider') },
  { name: 'y_padding_bottom', selector: number(0, 50, 1, '%', 'slider') },
  { name: 'x_padding_left', selector: number(0, 30, 1, '%', 'slider') },
  { name: 'x_padding_right', selector: number(0, 30, 1, '%', 'slider') },
];

const BARS_SCHEMA: unknown[] = [
  {
    name: 'period',
    selector: select([
      ['auto', 'Automatic'],
      ['15minute', 'Fifteen minutes'],
      ['hour', 'One hour'],
      ['day', 'One day'],
      ['week', 'One week'],
      ['month', 'One month'],
      ['quarter', 'One quarter'],
      ['year', 'One year'],
    ]),
  },
  { name: 'stacked', selector: { boolean: {} } },
];

const TIMELINE_SCHEMA: unknown[] = [
  { name: 'timeline_row_height', selector: number(8, 80, 1, 'px') },
  { name: 'timeline_names', selector: { boolean: {} } },
  { name: 'timeline_labels', selector: { boolean: {} } },
];

const STATE_TIMES_SCHEMA: unknown[] = [
  {
    name: 'state_times',
    selector: select([
      ['off', 'Off'],
      ['start_end', 'Start and end'],
      ['duration', 'Duration'],
      ['both', 'Start, end and duration'],
    ]),
  },
  { name: 'state_totals', selector: select([['off', 'Off'], ['time', 'Total time'], ['time_count', 'Total time and count']]) },
  {
    name: 'state_times_placement',
    selector: select([
      ['values_and_tooltip', 'Values row and tooltip'],
      ['tooltip', 'Tooltip only'],
      ['values', 'Values row only'],
    ]),
  },
  { name: 'timeline_durations', selector: { boolean: {} } },
];

const effectsSchema = (form: FormData): unknown[] => [
  // Off is the switch the editor draws above these, and the list of effects is its own part there.
  ...(form.effects === 'off'
    ? []
    : [
        { name: 'effects_on_days', selector: { boolean: {} } },
        { name: 'effects_random', selector: { boolean: {} } },
        { name: 'effects_duration', selector: number(0.25, 10, 0.25, 'minutes', 'slider') },
        { name: 'effects_every', selector: number(Number(form.effects_duration) || 0.25, 60, 0.25, 'minutes', 'slider') },
        { name: 'effects_speed', selector: number(50, 200, 10, '%', 'slider') },
      ]),
];

const PERFORMANCE_SCHEMA: unknown[] = [
  { name: 'lightweight', selector: { boolean: {} } },
  { name: 'animation', selector: { boolean: {} } },
];

function dataSchema(form: FormData): unknown[] {
  return [
    {
      name: 'data_source',
      selector: select([
        ['auto', 'Automatic'],
        ['history', 'Always raw history'],
        ['statistics', 'Always statistics'],
      ]),
    },
    { name: 'raw_max_hours', selector: number(1, 24 * 60, 1, 'hours') },
    // Always raw history reads no day limit (resolution.ts), so they show only where they apply.
    ...(form.data_source === 'history'
      ? []
      : [
          { name: 'five_minute_max_days', selector: number(1, 60, 1, 'days') },
          { name: 'hourly_max_days', selector: number(1, 3650, 1, 'days') },
        ]),
  ];
}


const STATISTIC_SCHEMA: unknown[] = [
  {
    name: 'statistic',
    selector: select([
      ['auto', 'Automatic (average)'],
      ['mean', 'Average in each period'],
      ['min', 'Lowest in each period'],
      ['max', 'Highest in each period'],
    ]),
  },
];

const CSV_SCHEMA: unknown[] = [
  grid(
    { name: 'csv_separator', selector: select([[',', 'Comma ( , )'], [';', 'Semicolon ( ; )'], ['tab', 'Tab']]) },
    { name: 'csv_decimal', selector: select([['.', 'Point ( . )'], [',', 'Comma ( , )']]) },
  ),
  { name: 'csv_fill', selector: select([['blank', 'Leave blank'], ['previous', 'Repeat the last value']]) },
];

export const ADD_ENTITY_SCHEMA: unknown[] = [{ name: 'entity', selector: { entity: {} } }];

/** Explanations on the entity page where they differ from the card-wide ones. */
export const ENTITY_HELPERS: Record<string, string> = {
  show_state_times: 'Shows the times and totals chosen under Times and durations on the Style tab; off leaves them out for this entity.',
  total_states: 'Leave empty to count the state under the cursor, or for a band the states that shade it.',
  state_colors: 'A colour for each state of a timeline strip or band, in the State colours and names group.',
  state_names: "Shows a state under a name you type, on this card only. Leave the box empty to keep Home Assistant's name.",
  average_over: 'A length such as 30min, 1h or 1d. Each point of the line becomes the average of that length before it, so noisy readings look smooth. Leave empty to draw the values as recorded.',
  color_thresholds:
    "Colours the part of the line at or above each value, up to the next one; the part below the lowest value keeps the entity's colour. Values are in the entity's own unit.",
  color_thresholds_blend:
    "How much of the band below each value fades into the colour below it. 0 keeps hard edges; 100 fades continuously from each value to the next lower one. The colour is full at the value itself. The fade below the lowest value runs down to the bottom of the chart area.",
  envelope: 'Where the line has more readings than the chart has room for, shades from the lowest to the highest reading and draws the average through it, instead of a zigzag. The value under the cursor and the CSV stay the recorded readings. Step lines keep their plain line.',
  show_range: 'Shades the span from the lowest to the highest value of each period behind the line. It shows on windows drawn from statistics, not on raw history.',
  show_extrema: 'Marks the lowest and the highest point of the line in view with a dot, the value and the time.',
  width: "Starts at the card's line width (Style tab, Lines and tooltip). A different width here applies to this entity only.",
  statistic:
    'Same as the card follows the Data tab. Highest keeps short peaks visible on long windows; lowest shows the dips. Meter reading works for energy and water meters only, lowest and highest for measurements only.',
};

const KIND_NAMES: Record<string, string> = { line: 'line', bar: 'bars', timeline: 'timeline strip', band: 'band' };

/** The entity's attributes that hold lists, and what the editor needs to know about the chosen one. */
export interface ListSource {
  attributes: string[];
  /** All keys of the chosen list's items, for the time picker. */
  keys: string[];
  chosen: string;
  /** False when the time key could not be found automatically, so it must be picked. */
  showTime?: boolean;
  /** Attributes holding a single number, whose recorded history can be drawn. */
  numbers?: string[];
  /** The chosen attribute holds a single number: its history is drawn like an entity's. */
  history?: boolean;
}

// ---- Values drawn from an attribute's list ----

const VALUE_FIELDS = ['on', 'name', 'color', 'line', 'fill', 'opacity', 'show'] as const;

/** The default colour of the k-th value drawn: the entity's colour, then shades of it towards grey. */
export function valueColor(entityColor: string, k: number): string {
  return k === 0 ? entityColor : shadeColor(entityColor, k);
}

/**
 * The values an entity draws from its attribute, as a values list. The older
 * forms become one: an attribute name alone draws the automatic value, and
 * `value`, `low` and `high` a value with a shaded range.
 */
export function attributeValues(e: EntityConfigInput, automatic?: string): AttributeValueInput[] {
  const source = typeof e.attribute === 'string' ? { name: e.attribute } : e.attribute;
  if (!source) return [];
  if (source.values?.length) return source.values;
  const values = legacyValues(source, e);
  if (!values[0].key) {
    if (!automatic) return values.slice(1);
    values[0] = { ...values[0], key: automatic };
  }
  return values;
}

/** Form data for the values section: for each number in the items, whether it is drawn and how. */
export function valuesToForm(values: AttributeValueInput[], keys: string[], entityColor: string): FormData {
  const form: FormData = {};
  for (const key of keys) {
    const k = values.findIndex((value) => value.key === key);
    const value = values[k];
    form[`on:${key}`] = Boolean(value);
    if (!value) continue;
    form[`name:${key}`] = value.name ?? '';
    form[`color:${key}`] = toRgb(value.color ?? valueColor(entityColor, k));
    form[`line:${key}`] = value.line_style ?? 'solid';
    form[`fill:${key}`] = value.fill === true ? 'zero' : typeof value.fill === 'string' ? value.fill : 'none';
    form[`opacity:${key}`] = value.fill_opacity === undefined ? undefined : Math.round(value.fill_opacity * 100);
    form[`show:${key}`] = value.show_in_header ?? true;
  }
  return form;
}

/** The values list from the section's form data, saving only what differs from the defaults. */
export function valuesFromForm(form: FormData, keys: string[], previous: AttributeValueInput[], entityColor: string): AttributeValueInput[] {
  const out: AttributeValueInput[] = [];
  for (const key of keys) {
    if (!form[`on:${key}`]) continue;
    const before = previous.find((value) => value.key === key);
    const value: AttributeValueInput = { key };
    const name = form[`name:${key}`];
    if (typeof name === 'string' && name.trim()) value.name = name;
    const rgb = form[`color:${key}`];
    if (Array.isArray(rgb)) {
      const color = pickedColor(rgb as number[], before?.color, valueColor(entityColor, out.length));
      if (color) value.color = color;
    }
    const line = form[`line:${key}`];
    if (line && line !== 'solid') value.line_style = line as AttributeValueInput['line_style'];
    if (before?.curve) value.curve = before.curve;
    if (before?.width) value.width = before.width;
    const fill = form[`fill:${key}`];
    if (fill && fill !== 'none') {
      value.fill = String(fill);
      const opacity = form[`opacity:${key}`];
      if (typeof opacity === 'number' && Number.isFinite(opacity)) value.fill_opacity = Math.min(100, Math.max(0, opacity)) / 100;
    }
    if (form[`show:${key}`] === false) value.show_in_header = false;
    out.push(value);
  }
  // Values for keys the list does not hold right now are kept as they are.
  for (const value of previous) if (!keys.includes(value.key)) out.push(value);
  return out;
}

/** The fields for each number in the items: a switch, and once it is on its name, colour, line type and fill. */
export function attributeValuesSchema(keys: string[], form: FormData): unknown[] {
  const schema: unknown[] = [];
  for (const key of keys) {
    schema.push({ name: `on:${key}`, selector: { boolean: {} } });
    if (!form[`on:${key}`]) continue;
    const fills: (Option | OptionItem)[] = [
      ['none', 'No fill'],
      ['zero', 'Down to zero'],
      ...asData(keys.filter((other) => other !== key).map((other): Option => [other, t('value_fill_up_to', { key: other })])),
    ];
    schema.push(
      grid({ name: `name:${key}`, selector: { text: {} } }, { name: `color:${key}`, selector: { color_rgb: {} } }),
      grid(
        { name: `line:${key}`, selector: select([['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['none', 'None']]) },
        { name: `fill:${key}`, selector: select(fills) },
      ),
    );
    if (form[`fill:${key}`] && form[`fill:${key}`] !== 'none') schema.push({ name: `opacity:${key}`, selector: number(0, 100, 5, '%') });
    schema.push({ name: `show:${key}`, selector: { boolean: {} } });
  }
  return schema;
}

/** Labels for the values section's fields, which carry their key after a colon. */
export function valueFieldLabel(name: string): string {
  const [field, key] = name.split(/:(.*)/s);
  const labels: Record<(typeof VALUE_FIELDS)[number], string> = {
    on: key,
    name: t('value_name'),
    color: t('value_color'),
    line: t('value_line'),
    fill: t('value_fill'),
    opacity: t('value_opacity'),
    show: t('value_show'),
  };
  return labels[field as (typeof VALUE_FIELDS)[number]] ?? name;
}

interface EntitySection {
  /** state-colors is the group the editor draws itself; it stands in search hits only. */
  id: 'e-line' | 'e-show' | 'e-times' | 'e-number' | 'e-data' | 'state-colors';
  title: string;
  schema: unknown[];
}

/**
 * The entity page: the fields that decide what the entity is, open, then the
 * refinements in folded sections. `autoKind` is what Automatic means for this
 * entity; `states` are its known states, offered for bands.
 */
export function entityParts(
  kind = 'line',
  autoKind = 'line',
  states: string[] = [],
  list: ListSource = { attributes: [], keys: [], chosen: '' },
  ratio = false,
  stateLabel: (state: string) => string = (state) => state,
): { open: unknown[]; sections: EntitySection[] } {
  const numeric = kind === 'line' || kind === 'bar';
  const numbers = (list.numbers ?? []).filter((name) => !list.attributes.includes(name));
  const known = [...list.attributes, ...numbers];
  const names = list.chosen && !known.includes(list.chosen) ? [...known, list.chosen] : known;
  // A list is drawn through its values; a single-number attribute is drawn like an entity.
  const asList = Boolean(list.chosen) && !list.history;
  const keyOptions = (first: Option) => select([first, ...asData(list.keys.map((key): Option => [key, key]))]);
  const open: unknown[] = [{ name: 'entity', required: true, selector: { entity: {} } }];
  if (names.length && !ratio) {
    open.push({
      name: 'attribute_name',
      selector: select(
        asData([
          ['', t('recorded_history')],
          ...names.map((name): Option => [name, t(numbers.includes(name) ? 'attribute_history' : 'attribute_list', { name })]),
        ]),
      ),
    });
  }
  open.push(grid({ name: 'name', selector: { text: {} } }, { name: 'color', selector: { color_rgb: {} } }));
  if (asList) {
    if (list.showTime) open.push({ name: 'attribute_time', selector: keyOptions(['auto', 'Automatic']) });
  } else if (!list.chosen) {
    open.push({
      name: 'type',
      selector: select([
        { value: 'auto', label: t('type_auto', { kind: text(`kind.${autoKind}`, KIND_NAMES[autoKind] ?? autoKind) }), data: true },
        ['line', 'Line'],
        ['bar', 'Bars'],
        ...(ratio
          ? []
          : ([
              ['timeline', 'Timeline strip'],
              ['band', 'Band behind the lines'],
            ] as [string, string][])),
      ]),
    });
  }
  if (kind === 'band') {
    open.push({
      name: 'on_states',
      selector: { select: { multiple: true, mode: 'list', options: states.map((state) => ({ value: state, label: stateLabel(state), data: true })) } },
    });
  }

  const sections: EntitySection[] = [];
  const curve = { name: 'curve', selector: select([['smooth', 'Smooth'], ['straight', 'Straight'], ['step', 'Steps']]) };
  const width = { name: 'width', selector: number(0.5, 8, 0.5, 'px', 'slider') };
  if (kind === 'line') {
    // Each value of a list has its own line type and fill, in the Values to draw section.
    sections.push({
      id: 'e-line',
      title: 'Line',
      schema: asList
        ? [curve, width]
        : [
            grid(curve, {
              name: 'line_style',
              selector: select([['auto', 'Automatic'], ['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['none', 'None']]),
            }),
            width,
            { name: 'fill', selector: { boolean: {} } },
            { name: 'fill_opacity', selector: number(0, 100, 5, '%') },
            // A ratio is drawn from its own buckets, which have no range or extremes to mark.
            ...(ratio ? [] : [{ name: 'show_range', selector: { boolean: {} } }, { name: 'envelope', selector: { boolean: {} } }, { name: 'show_extrema', selector: { boolean: {} } }]),
          ],
    });
    // The editor draws the list of thresholds itself; the entry stands for it in resets and search. Lists and ratios ignore it.
    if (!asList && !ratio) sections[0].schema.push({ name: 'color_thresholds', selector: { color_thresholds: {} } });
  }
  sections.push({
    id: 'e-show',
    title: 'Where it shows',
    schema: [
      { name: 'show_in_chart', selector: { boolean: {} } },
      { name: 'show_in_header', selector: { boolean: {} } },
      { name: 'show_name', selector: { boolean: {} } },
    ],
  });
  if (kind === 'timeline' || kind === 'band') {
    sections.push({
      id: 'e-times',
      title: 'Times and durations',
      schema: [
        { name: 'show_state_times', selector: { boolean: {} } },
        { name: 'total_states', selector: { select: { multiple: true, mode: 'list', options: states.map((state) => ({ value: state, label: stateLabel(state), data: true })) } } },
      ],
    });
  }
  if (numeric) {
    sections.push({
      id: 'e-number',
      title: 'Number and unit',
      schema: [
        { name: 'show_unit', selector: { boolean: {} } },
        grid({ name: 'unit', selector: { text: {} } }, { name: 'decimals', selector: number(0, 6, 1) }),
        { name: 'multiply', selector: number(-1_000_000, 1_000_000, 0.001) },
      ],
    });
  }
  const data: unknown[] = [];
  if (numeric) data.push({ name: 'y_axis', selector: select([{ value: 'auto', label: 'Automatic (by unit)', key: 'option.y_axis.auto_entity' }, ['left', "First unit's scale"], ['right', "Second unit's scale"]]) });
  // A list or attribute is drawn as it is, and a ratio divides rises, so the choice for long windows does not apply.
  if (numeric && !list.chosen && !ratio) {
    data.push({
      name: 'statistic',
      selector: select([
        { value: 'auto', label: 'Same as the card (Data tab)', key: 'option.statistic.auto_entity' },
        ['mean', 'Average in each period'],
        ['min', 'Lowest in each period'],
        ['max', 'Highest in each period'],
        ['state', 'Meter reading'],
      ]),
    });
  }
  // A ratio's meters are read over the window as it is, so it cannot be shifted.
  if (!ratio) data.push({ name: 'time_shift', selector: { text: {} } });
  // Attribute lists and ratios ignore the average, and so do bars and strips.
  if (kind === 'line' && !asList && !ratio) data.push({ name: 'average_over', selector: { text: {} } });
  // A meter can become a ratio; a list from an attribute cannot.
  if (!list.chosen && numeric) {
    data.push({ name: 'divide_by', selector: { entity: { multiple: true } } });
    if (ratio) data.push({ name: 'add', selector: { entity: { multiple: true } } }, { name: 'min_divisor', selector: number(0, 1_000_000, 0.01) });
  }
  sections.push({ id: 'e-data', title: 'Scale and data', schema: data });
  return { open, sections };
}

export function entitySchema(...args: Parameters<typeof entityParts>): unknown[] {
  const { open, sections } = entityParts(...args);
  return [...open, ...sections.flatMap((section) => section.schema)];
}


/** A state with each number replaced by *, such as "Heat *°" for "Heat 21.5°"; undefined when it holds no number, or a * already. */
export function numberGroup(state: string): string | undefined {
  if (state.includes('*')) return undefined;
  const key = state.replace(/-?\d+(?:[.,]\d+)?/g, '*');
  return key === state ? undefined : key;
}

/**
 * One colour picker and one name box per known state; `state:` and `name:` keep them apart from other settings.
 * A key with * (such as Heat*) colours many states and names none, so it has no name box.
 */
export function stateColorSchema(states: string[]): unknown[] {
  return states.map((state) => {
    const color = { name: `state:${state}`, selector: { color_rgb: {} } };
    return state.includes('*') ? grid(color) : grid(color, { name: `name:${state}`, selector: { text: {} } });
  });
}

// ---- Groups: one table for the tabs, summaries, changed counts, reset and search ----

export type TabId = 'chart' | 'time' | 'style' | 'data' | 'effects';

export interface Field {
  name: string;
  type?: string;
  schema?: Field[];
  selector?: { select?: { options: OptionItem[] }; number?: { unit_of_measurement?: string }; boolean?: unknown };
}

export interface Group {
  tab: TabId;
  id: string;
  title: string;
  /** Folds away behind its title and summary; the others are always open. */
  fold?: boolean;
  schema(form: FormData, narrow: boolean): unknown[];
  /** Saved keys the group edits outside ha-form, such as the range lists. */
  extra?: string[];
  summary?(form: FormData): string;
}

/** The form of a card with nothing set: every default. */
export const BASE_FORM = toForm({});

// ---- Resets ----

/** Fields without a reset button: the entity and its attribute decide what the rest of its page shows. */
export const NO_RESET = ['entity', 'attribute_name'];

/** Settings one button resets together: the toolbar parts, each range list with its switched-off entries, an entity's values to draw and its state colours. */
export const SHARED_RESETS: Record<string, string[]> = {
  'toolbar-parts': ['show_arrows', 'show_now_button', 'show_reset_button', 'show_range_label', 'show_presets_menu', 'show_download'],
  quick_ranges: ['quick_ranges', 'unused_quick_ranges'],
  presets: ['presets', 'unused_presets'],
  'attribute-values': ['attribute_values'],
  'state-colors': ['state_colors', 'state_names'],
  effects: ['effects', 'effects_packs', 'effects_order', 'effects_ticked', 'effects_removed'],
};
const UNUSED: Record<string, string> = { quick_ranges: 'unused_quick_ranges', presets: 'unused_presets' };

/**
 * The rows of the editor's effect list: effects_order as far as it names effects the card has, then any it leaves out.
 * The ticked rows keep their slots and take the order of effects, so a list reordered in YAML moves no unticked row.
 */
export function effectRows(stored: unknown, ticked: readonly string[], known: readonly string[]): string[] {
  const rows = (Array.isArray(stored) ? stored : []).filter((id, at, list): id is string => known.includes(id) && list.indexOf(id) === at);
  rows.push(...known.filter((id) => !rows.includes(id)));
  // An id the card does not know, or one named twice, never becomes a row.
  const order = ticked.filter((id, at) => known.includes(id) && ticked.indexOf(id) === at);
  let next = 0;
  return rows.map((id) => (order.includes(id) ? order[next++] : id));
}

/** Animation follows lightweight mode until the config sets it; reset, it takes what lightweight mode implies. */
export function linkAnimation(before: FormData, next: FormData, config: CardConfigInput, reset: string[] = []): FormData {
  const follows = next.lightweight !== before.lightweight && next.animation === before.animation && config.animation === undefined;
  return reset.includes('animation') || follows ? { ...next, animation: !next.lightweight } : next;
}

/**
 * Puts settings back to their defaults and drops them from the config, so a
 * length kept from YAML goes too. Custom range entries that were switched on
 * wait, switched off, in the unused list.
 */
export function resetKeys(form: FormData, config: CardConfigInput, keys: string[]): { form: FormData; config: CardConfigInput } {
  const next: FormData = { ...form };
  const original: Record<string, unknown> = { ...config };
  for (const key of keys) {
    const unusedKey = UNUSED[key];
    if (unusedKey) {
      const defaults = BASE_FORM[key] as string[];
      next[unusedKey] = [...tidyRangeItems(next[unusedKey]), ...tidyRangeItems(next[key]).filter((id) => !defaults.includes(id))];
      // Pasted effects stay through a reset too, unticked; the bin on each row removes one.
    } else if (Object.values(UNUSED).includes(key) || key === 'effects_packs') continue;
    next[key] = structuredClone(BASE_FORM[key]);
    delete original[key];
  }
  // The older names of the space after the end and of the grid lines.
  if (keys.includes('x_padding_right')) delete original.now_offset;
  if (keys.includes('y_axis_grid')) delete original.grid_style;
  return { form: linkAnimation(form, next, original as CardConfigInput, keys), config: original as CardConfigInput };
}

/** The fields of a schema, with grid rows opened up. */
export const fieldsOf = (schema: unknown[]): Field[] =>
  (schema as Field[]).flatMap((field) => (field.type === 'grid' ? fieldsOf(field.schema ?? []) : [field]));

// ---- Text in the editor's language ----

/** The translation key of an option: by field and value; the values section's fields count by their name before the colon. */
const optionKey = (name: string, option: OptionItem) => option.key ?? `option.${name.split(':')[0]}.${option.value}`;
/** The translation key of a number's unit when it is a word (hours, days); symbols such as % and px stay. */
const unitKey = (unit?: string) => (unit && /^[a-z]{3,}$/.test(unit) ? `unit.${unit}` : undefined);

/** The schema with its option labels in the editor's language; labels marked as data stay. Applied just before a schema goes to an ha-form. */
export function localizeSchema(schema: unknown[]): unknown[] {
  return (schema as Field[]).map((field): Field => {
    if (field.type === 'grid') return { ...field, schema: localizeSchema(field.schema ?? []) as Field[] };
    const unit = field.selector?.number?.unit_of_measurement;
    if (unitKey(unit)) return { ...field, selector: { ...field.selector, number: { ...field.selector?.number, unit_of_measurement: text(unitKey(unit)!, unit!) } } };
    const options = field.selector?.select?.options;
    if (!options) return field;
    const localized = options.map((o) => (o.data ? o : { ...o, label: text(optionKey(field.name, o), o.label) }));
    return { ...field, selector: { ...field.selector, select: { ...field.selector?.select, options: localized } } };
  });
}

/** A field's label, or undefined for a field without one. */
export const fieldLabel = (name: string): string | undefined => (LABELS[name] === undefined ? undefined : text(`label.${name}`, LABELS[name]));
export const fieldHelp = (name: string): string | undefined => (HELPERS[name] === undefined ? undefined : text(`helper.${name}`, HELPERS[name]));
/** The help on the entity page: its own where it differs from the card-wide one. */
export const entityHelp = (name: string): string | undefined =>
  ENTITY_HELPERS[name] === undefined ? fieldHelp(name) : text(`entity_helper.${name}`, ENTITY_HELPERS[name]);
export const groupTitle = (group: { id: string; title: string }): string => text(`group.${group.id}`, group.title);
export const sectionTitle = (section: { id: string; title: string }): string => text(`section.${section.id}`, section.title);
/** A summary part for a value, such as sum_align_center; values without one show \`fallback\`. */
const sumKey = (key: string, fallback: string): string => (key in EDITOR ? t(key as StringKey) : fallback);

/** A value as its field shows it: an option's label, a number with its unit, on or off. */
export function describe(field: Field | undefined, value: unknown): string {
  const selector = field?.selector ?? {};
  if ('boolean' in selector) return t(value ? 'value_on' : 'value_off');
  const option = selector.select?.options.find((o) => o.value === value);
  if (option) return option.label;
  const unit = selector.number?.unit_of_measurement;
  return unit ? `${value} ${unit}` : String(value ?? '');
}

const label = (schema: unknown[], name: string, form: FormData) => describe(fieldsOf(localizeSchema(schema)).find((f) => f.name === name), form[name]);
const menuHidden = (f: FormData) => f.show_presets_menu === false;

/** One line of an entity section, from the entity's form data; it leaves out what the section does not have. */
export function sectionSummary(section: EntitySection, d: FormData): string {
  const has = new Set(fieldsOf(section.schema).map((f) => f.name));
  const say = (name: string) => label(section.schema, name, d);
  switch (section.id) {
    case 'e-line': {
      const thresholds = tidyThresholds(d.color_thresholds).length;
      return [
        say('curve'),
        ...(has.has('line_style') ? [say('line_style')] : []),
        `${d.width} px`,
        ...(has.has('fill') ? [t(d.fill ? 'sum_fill' : 'sum_no_fill')] : []),
        ...(thresholds ? [plural('sum_thresholds', thresholds)] : []),
      ].join(' · ');
    }
    case 'e-show': {
      const where = d.show_in_chart && d.show_in_header ? 'sum_chart_and_values' : d.show_in_chart ? 'chart_only' : d.show_in_header ? 'values_only' : 'sum_hidden';
      return `${t(where)} · ${t(d.show_name ? 'sum_name_shown' : 'sum_name_hidden')}`;
    }
    case 'e-times': {
      const counted = ((d.total_states as string[] | undefined) ?? []).map((state) => label(section.schema, 'total_states', { total_states: state }));
      const total = counted.length ? t('sum_total_of', { states: counted.join(', ') }) : t('sum_total_shown_state');
      return `${t(d.show_state_times ? 'sum_shown' : 'sum_hidden')} · ${total}`;
    }
    case 'e-number': {
      const unit = d.unit ? String(d.unit) : undefined;
      const decimals = typeof d.decimals === 'number' ? d.decimals : undefined;
      const amount =
        decimals === undefined
          ? unit ? t('sum_unit_precision', { unit }) : t('sum_entity_unit_precision')
          : unit ? plural('sum_unit_decimals', decimals, { unit }) : plural('sum_entity_unit_decimals', decimals);
      return `${t(d.show_unit ? 'sum_unit_shown' : 'sum_no_unit')} · ${amount}` + (typeof d.multiply === 'number' && d.multiply !== 1 ? ` · × ${d.multiply}` : '');
    }
    default:
      return [
        ...(has.has('y_axis') ? [d.y_axis === 'auto' ? t('sum_by_unit') : say('y_axis')] : []),
        ...(has.has('statistic') ? [d.statistic === 'auto' ? t('sum_same_as_card') : sumKey(`sum_stat_${d.statistic}`, say('statistic'))] : []),
        ...(has.has('time_shift') ? [d.time_shift ? t('sum_shifted', { shift: String(d.time_shift) }) : t('sum_no_shift')] : []),
        ...(has.has('average_over') && d.average_over ? [t('sum_averaged', { length: String(d.average_over) })] : []),
        ...((d.divide_by as unknown[] | undefined)?.length ? [t('sum_ratio')] : []),
      ].join(' · ');
  }
}

const GRID_FIELDS = [...X_AXIS_SCHEMA, ...Y_AXIS_SCHEMA];
const axis = (f: FormData, x: 'x' | 'y') =>
  f[`${x}_axis_show`] === false
    ? t('sum_axis_hidden')
    : [
        `${f[`${x}_axis_label_size`]} px`,
        sumKey(`sum_grid_${f[`${x}_axis_grid`]}`, label(GRID_FIELDS, `${x}_axis_grid`, f)),
        ...(x === 'y' && f.y_axis_units ? [t('sum_axis_units')] : []),
        ...(x === 'y' && f.y_axis_zero ? [t('sum_axis_zero')] : []),
      ].join(', ');
/** CSV characters by name, for their summary keys. */
const CSV_NAMES: Record<string, string> = { ',': 'comma', ';': 'semicolon', tab: 'tab', '.': 'point' };

/** The languages on offer, each in its own name and in alphabetical order; a code without a name shows as it is. */
const LANGUAGE_NAMES: Record<string, string> = { en: 'English', de: 'Deutsch', nl: 'Nederlands', fr: 'Français', ro: 'Română', it: 'Italiano', es: 'Español', pl: 'Polski' };
function languageSchema(form: FormData): unknown[] {
  // A code set in YAML that is not loaded stays listed, so the field still shows it.
  const chosen = typeof form.language === 'string' && form.language !== 'auto' ? [form.language] : [];
  const codes = [...new Set(['en', ...languages(), ...chosen])].sort((a, b) => (LANGUAGE_NAMES[a] ?? a).localeCompare(LANGUAGE_NAMES[b] ?? b));
  return [{ name: 'language', selector: select([['auto', 'Same as Home Assistant'], ...asData(codes.map((code): Option => [code, LANGUAGE_NAMES[code] ?? code]))]) }];
}

export const GROUPS: Group[] = [
  { tab: 'chart', id: 'chart-type', title: 'Chart type', schema: (_f, narrow) => chartTypeSchema(narrow) },
  {
    tab: 'chart',
    id: 'bars',
    title: 'Bars',
    fold: true,
    schema: () => BARS_SCHEMA,
    summary: (f) =>
      `${f.period === 'auto' ? t('sum_auto_length') : t('sum_period_each', { period: label(BARS_SCHEMA, 'period', f) })} · ${t(f.stacked ? 'sum_stacked' : 'sum_side_by_side')}`,
  },
  { tab: 'chart', id: 'title', title: 'Title', schema: () => TITLE_SCHEMA },

  { tab: 'time', id: 'start', title: 'Starting window', schema: (f) => startSchema(f) },
  { tab: 'time', id: 'toolbar', title: 'Toolbar', schema: () => LAYOUT_SCHEMA },
  { tab: 'time', id: 'drag', title: 'Dragging', schema: () => DRAG_SCHEMA },
  {
    tab: 'time',
    id: 'toolbar-buttons',
    title: 'Quick ranges',
    fold: true,
    schema: () => [{ name: 'show_quick_ranges', selector: { boolean: {} } }],
    extra: ['quick_ranges', 'unused_quick_ranges'],
    summary: (f) => (menuHidden(f) ? t('sum_hidden_with_menu') : f.show_quick_ranges === false ? t('sum_off') : rangeIds(f.quick_ranges).join(' · ') || t('sum_none')),
  },
  {
    tab: 'time',
    id: 'menu-entries',
    title: 'Menu entries',
    fold: true,
    schema: () => [],
    extra: ['presets', 'unused_presets'],
    summary: (f) => {
      if (menuHidden(f)) return t('sum_hidden_with_menu');
      const items = rangeIds(f.presets).map(rangeLabel);
      return items.length ? items.slice(0, 3).join(' · ') + (items.length > 3 ? ` +${items.length - 3}` : '') : t('sum_none');
    },
  },

  {
    tab: 'style',
    id: 'values',
    title: 'Values row',
    fold: true,
    schema: valuesSchema,
    summary: (f) =>
      [
        label(valuesSchema(f, false), 'values_placement', f),
        f.show_names === false ? t('sum_no_names') : sumKey(`sum_value_${f.value_position}`, ''),
        sumKey(`sum_colour_${f.values_color}`, ''),
        ...(f.values_align === 'left' ? [] : [sumKey(`sum_align_${f.values_align}`, label(valuesSchema(f, false), 'values_align', f))]),
        `${f.value_size}/${f.name_size} px`,
        ...(f.line_focus === false ? [t('sum_no_line_focus')] : []),
      ].join(' · '),
  },
  {
    tab: 'style',
    id: 'space',
    title: 'Height and spacing',
    fold: true,
    schema: () => SPACE_SCHEMA,
    summary: (f) =>
      `${f.height} px · ` +
      (f.y_padding_top === f.y_padding_bottom
        ? t('sum_pad_same', { n: String(f.y_padding_top) })
        : t('sum_pad_apart', { top: String(f.y_padding_top), bottom: String(f.y_padding_bottom) })) +
      (f.x_padding_left || f.x_padding_right ? ` · ${t('sum_pad_sides', { left: String(f.x_padding_left), right: String(f.x_padding_right) })}` : ''),
  },
  {
    tab: 'style',
    id: 'chart',
    title: 'Lines and tooltip',
    fold: true,
    schema: () => CHART_SCHEMA,
    summary: (f) =>
      `${f.line_width} px · ${t('sum_faded', { n: String(f.faded_opacity) })} · ${t(f.show_now_line ? 'sum_now_line' : 'sum_no_now_line')} · ${t(f.tooltip ? 'sum_tooltip' : 'sum_no_tooltip')}` +
      (f.fade_rescale ? ` · ${t('sum_rescales')}` : ''),
  },
  {
    tab: 'style',
    id: 'axes',
    title: 'Axes',
    fold: true,
    schema: () => [...X_AXIS_SCHEMA, ...Y_AXIS_SCHEMA],
    summary: (f) => t('sum_axes', { x: axis(f, 'x'), y: axis(f, 'y') }),
  },
  {
    tab: 'style',
    id: 'scales',
    title: 'Scales',
    fold: true,
    schema: () => [],
    extra: ['y_axes'],
    summary: (f) => {
      const set = tidyScales(f.y_axes).length;
      return set ? plural('sum_scales_set', set) : t('sum_automatic');
    },
  },
  {
    tab: 'style',
    id: 'reference-lines',
    title: 'Reference lines',
    fold: true,
    schema: () => [],
    extra: ['reference_lines'],
    summary: (f) => {
      const count = tidyReferences(f.reference_lines).length;
      return count ? plural('sum_lines', count) : t('sum_none');
    },
  },
  {
    tab: 'style',
    id: 'timeline',
    title: 'Timeline strips',
    fold: true,
    schema: () => TIMELINE_SCHEMA,
    summary: (f) =>
      `${f.timeline_row_height} px · ` +
      t(f.timeline_names && f.timeline_labels ? 'sum_names_states' : f.timeline_names ? 'sum_names' : f.timeline_labels ? 'sum_states' : 'sum_plain_strips'),
  },
  {
    tab: 'style',
    id: 'state-times',
    title: 'Times and durations',
    fold: true,
    schema: () => STATE_TIMES_SCHEMA,
    summary: (f) => {
      const say = (name: string) => label(STATE_TIMES_SCHEMA, name, f);
      const shown = f.state_times !== 'off' || f.state_totals !== 'off';
      // The first part reads as its option does; the parts after it have keys of their own, as they start in lower case.
      const parts = [
        ...(f.state_times === 'off' ? [] : [say('state_times')]),
        ...(f.state_totals === 'off' ? [] : [f.state_times === 'off' ? say('state_totals') : sumKey(`sum_totals_${f.state_totals}`, say('state_totals'))]),
        ...(shown && f.state_times_placement !== 'values_and_tooltip' ? [sumKey(`sum_place_${f.state_times_placement}`, say('state_times_placement'))] : []),
        ...(f.timeline_durations ? [t('sum_durations')] : []),
      ];
      return parts.length ? parts.join(' · ') : t('sum_off');
    },
  },

  {
    tab: 'style',
    id: 'shape',
    title: 'Shape and toolbar',
    fold: true,
    schema: () => SHAPE_SCHEMA,
    summary: (f) =>
      `${t('sum_corners', { n: String(f.corner_radius) })} · ${t(f.toolbar_background ? 'sum_background' : 'sum_no_background')}` +
      (CARD_COLORS.some((key) => !isBlank(f[key])) ? ` · ${t('sum_own_colour')}` : ''),
  },

  { tab: 'data', id: 'statistic', title: 'Long windows', schema: () => STATISTIC_SCHEMA },
  {
    tab: 'data',
    id: 'data',
    title: 'Data source',
    fold: true,
    schema: (f) => dataSchema(f),
    summary: (f) => {
      const days = { five: String(f.five_minute_max_days), hourly: String(f.hourly_max_days) };
      if (f.data_source === 'history') return t('sum_raw_history', { hours: String(f.raw_max_hours) });
      return f.data_source === 'auto' ? t('sum_data_auto', { hours: String(f.raw_max_hours), ...days }) : t('sum_data_statistics', days);
    },
  },
  {
    tab: 'data',
    id: 'performance',
    title: 'Performance',
    fold: true,
    schema: () => PERFORMANCE_SCHEMA,
    summary: (f) => `${t(f.lightweight ? 'sum_lightweight' : 'sum_full_redraws')} · ${t(f.animation ? 'sum_animation' : 'sum_no_animation')}`,
  },
  {
    tab: 'data',
    id: 'csv',
    title: 'CSV export',
    fold: true,
    schema: () => CSV_SCHEMA,
    summary: (f) =>
      `${sumKey(`sum_sep_${CSV_NAMES[String(f.csv_separator)]}`, String(f.csv_separator))} · ${sumKey(`sum_dec_${CSV_NAMES[String(f.csv_decimal)]}`, String(f.csv_decimal))} · ` +
      t(f.csv_fill === 'blank' ? 'sum_blank_cells' : 'sum_last_repeated'),
  },
  {
    tab: 'data',
    id: 'language',
    title: 'Language',
    fold: true,
    schema: (f) => languageSchema(f),
    summary: (f) => label(languageSchema(f), 'language', f),
  },

  { tab: 'effects', id: 'effects', title: 'Seasonal effects', schema: (f) => effectsSchema(f), extra: ['effects', 'effects_packs', 'effects_order', 'effects_ticked', 'effects_removed'] },
];

/** The saved keys each group edits, read from its fields at the defaults. */
export const groupKeys = (group: Group): string[] => [...fieldsOf(group.schema(BASE_FORM, false)).map((f) => f.name), ...(group.extra ?? [])];

interface Hit {
  field: Field;
  group?: Group;
  /** For a field on each entity's page: the folded section that holds it, if any. */
  entity?: { section?: EntitySection };
  /** For a setting the current choices hide: when it shows. */
  when?: string;
  /** Shows the label only, as the setting lives in a list the group draws itself. */
  pointer?: true;
}

// Every field shows with these choices, so search finds the ones the current choices hide.
const SHOW_ALL: FormData = { show_names: true, value_position: 'above', data_source: 'auto' };
const SHOWN_WHEN: Record<string, string> = {
  value_position: 'Shown while names are shown',
  name_align: 'Shown for names above or below their values',
  five_minute_max_days: 'Shown unless the data source is Always raw history',
  hourly_max_days: 'Shown unless the data source is Always raw history',
};
const BARS_WHEN = 'Shown for bar charts, or with an entity drawn as bars';

const KIND_PLURALS: Record<string, string> = { line: 'lines', bar: 'bars', timeline: 'timeline strips', band: 'bands' };
/** Each kind of row has its own settings, so search reads the entity page of each kind, lines first; built per search, as the option labels follow the language. */
const entityPartsByKind = () =>
  Object.keys(KIND_PLURALS).map((kind) => {
    const { open, sections } = entityParts(kind);
    return { kind, open: localizeSchema(open), sections: sections.map((section) => ({ ...section, schema: localizeSchema(section.schema) })) };
  });
/** The editor draws each state's colour and name itself; these entries stand for them in search. */
export const STATE_LIST: EntitySection = { id: 'state-colors', title: 'State colours and names', schema: [{ name: 'state_colors' }, { name: 'state_names' }] };
/** The values drawn from an attribute's list, a group the editor draws itself. */
export const VALUES_SECTION = { id: 'attribute-values', title: 'Values to draw' };
// English lists read the British way, without a comma before "and".
const shownFor = (kinds: string[]) =>
  t('shown_for', {
    kinds: new Intl.ListFormat(editorLanguage() === 'en' ? 'en-GB' : editorLanguage()).format(kinds.map((kind) => text(`kind_plural.${kind}`, KIND_PLURALS[kind]))),
  });

/** Settings whose label, helper text, key or option labels, as shown, hold every word typed; at most 12. */
export function findSettings(query: string, form: FormData, narrow: boolean, barsShown = true): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (field: Field, helper?: string) => {
    const text = [fieldLabel(field.name), helper, field.name, ...(field.selector?.select?.options ?? []).map((o) => o.label)].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const hits: Hit[] = [];
  for (const group of GROUPS) {
    const shown = new Set(fieldsOf(group.schema(form, narrow)).map((f) => f.name));
    for (const field of fieldsOf(localizeSchema(group.schema({ ...form, ...SHOW_ALL }, narrow)))) {
      // Chart type has one help text per type; the search reads them all.
      if (!matches(field, field.name === 'chart_type' ? ['line', 'area', 'bar', 'pie', 'heatmap'].map((type) => fieldHelp(`chart_type_${type}`)).join(' ') : fieldHelp(field.name))) continue;
      const when =
        group.id === 'bars' && !barsShown
          ? text('shown_when.bars', BARS_WHEN)
          : shown.has(field.name)
            ? undefined
            : SHOWN_WHEN[field.name] === undefined
              ? t('hidden_by_choices')
              : text(`shown_when.${field.name}`, SHOWN_WHEN[field.name]);
      hits.push({ field, group, ...(when ? { when } : {}) });
    }
  }
  const scales = GROUPS.find((g) => g.id === 'scales');
  const scaleType = fieldsOf(localizeSchema(scaleSchema([], true, true))).find((f) => f.name === 'scale_type');
  if (scales && scaleType && matches(scaleType, fieldHelp('scale_type'))) hits.push({ field: scaleType, group: scales, pointer: true });
  const onEntity = (field: Field) => matches(field, entityHelp(field.name));
  // A field is listed once, where it first shows, and says which kinds of row have it unless all do.
  const parts = entityPartsByKind();
  const kinds = new Map<string, string[]>();
  const found = new Map<string, Hit>();
  for (const { kind, open, sections } of parts) {
    const places = [...fieldsOf(open).map((field) => ({ field, section: undefined })), ...sections.flatMap((section) => fieldsOf(section.schema).map((field) => ({ field, section })))];
    for (const { field, section } of places) {
      kinds.set(field.name, [...(kinds.get(field.name) ?? []), kind]);
      if (!found.has(field.name) && onEntity(field)) found.set(field.name, { field, entity: section ? { section } : {} });
    }
  }
  for (const [name, hit] of found) {
    const where = kinds.get(name) ?? [];
    hits.push(where.length < parts.length ? { ...hit, when: shownFor(where) } : hit);
  }
  for (const field of fieldsOf(STATE_LIST.schema)) if (onEntity(field)) hits.push({ field, entity: { section: STATE_LIST }, when: shownFor(['timeline', 'band']) });
  // The blend slider is drawn by the thresholds part, not listed in a section.
  const blend = fieldsOf(thresholdBlendSchema())[0];
  const thresholds = parts[0].sections.find((section) => fieldsOf(section.schema).some((field) => field.name === 'color_thresholds'));
  if (thresholds && onEntity(blend)) hits.push({ field: blend, entity: { section: thresholds }, when: shownFor(['line']) });
  return hits.slice(0, 12);
}

// ---- Ready-made charts ----

type LookState = { state: string; attributes: Record<string, unknown> } | undefined;
const asEntity = (item: EntityItem): EntityConfigInput => (typeof item === 'string' ? { entity: item } : item);

/** The first attribute that holds a list the card can draw unaided: its times and its value are found automatically. */
function forecastList(attributes: Record<string, unknown> | undefined): { name: string; key: string } | undefined {
  for (const name of listAttributes(attributes)) {
    const key = automaticValueKey(attributes?.[name]);
    if (key !== undefined && hasKnownTimeKey(attributes?.[name])) return { name, key };
  }
  return undefined;
}

/** A chart that takes several settings to build, written over the entities already chosen. */
export interface Look {
  id: string;
  label: string;
  /** What it draws, when it suits and what it needs: shown under the list while the chart is chosen. */
  help: string;
  card: Partial<CardConfigInput>;
  /** The entity list rewritten; `states` holds each entity's state, in the same order. */
  entities?: (items: EntityItem[], states: LookState[]) => EntityItem[];
}

export const LOOKS: Look[] = [
  {
    id: 'forecast',
    label: 'Forecast: today + 2 days',
    help: 'From midnight today to two days ahead: the measured values up to now, and the forecast as a dashed line. For solar, battery or price forecasts beside what was measured. It needs a sensor that keeps its forecast as a list in an attribute, as Solcast and Predbat do; choose it and the measured sensor first. Sets the starting window, and Draw from on each sensor that holds such a list.',
    card: { default_range: 'today+72h' },
    entities: (items, states) =>
      items.map((item, i) => {
        const list = forecastList(states[i]?.attributes);
        const e = asEntity(item);
        return e.attribute || !list ? item : { ...e, attribute: { name: list.name, values: [{ key: list.key, line_style: 'dashed' }] } };
      }),
  },
  {
    id: 'status',
    label: 'Lines with on/off shading',
    help: 'Each on/off sensor shades the time it was on behind the lines, such as heating on behind the room temperatures. For seeing what the lines did while something ran. It needs an on/off sensor and a sensor with numbers; choose them first. Sets Draw as to Band on each on/off sensor.',
    card: {},
    entities: (items, states) => items.map((item, i) => (['on', 'off'].includes(states[i]?.state ?? '') && !asEntity(item).type ? { ...asEntity(item), type: 'band' } : item)),
  },
  {
    id: 'ratio',
    label: 'Ratio per day (COP)',
    help: "The first entity divided by the second, one bar per day this week. For efficiency figures: heat delivered divided by electricity used is a heat pump's COP. It needs two meters in the same unit, the one to divide first in the list. Sets the chart type Bars, a bar per day, the starting window This week, and Divide by on the first entity; the second leaves the list.",
    card: { chart_type: 'bar', period: 'day', default_range: 'this_week' },
    entities: (items) => (items.length < 2 || asEntity(items[0]).divide_by ? items : [{ ...asEntity(items[0]), divide_by: entityId(items[1]) }, ...items.slice(2)]),
  },
  {
    id: 'compare',
    label: 'Today against yesterday',
    help: "Today's lines with yesterday's behind them, thinner and faded. For anything with a daily rhythm, such as temperatures or power, to see where today differs. Sets the starting window Today and Compare with the period before.",
    card: { default_range: 'today', compare: true },
  },
  {
    id: 'bars',
    label: 'Energy per day',
    help: 'One bar per day for this week. For meters that only count up, such as kWh or m³: a line would draw the running total, the bars show what each day used. Sets the chart type Bars and the starting window This week.',
    card: { chart_type: 'bar', default_range: 'this_week' },
  },
  {
    id: 'clean',
    label: 'Clean card',
    help: 'The value over a filled line, with the toolbar at the bottom, no dates and no names. For a small card that shows one sensor. Sets the toolbar position, hides the dates and the names, and fills under each line.',
    card: { toolbar_position: 'bottom', show_range_label: false, show_names: false },
    entities: (items) => items.map((item) => ({ ...asEntity(item), fill: true })),
  },
];

/** The chart that suits the entities chosen: a forecast for a list in an attribute, shading for on/off beside numbers, bars for meters. */
export function suggestLook(states: LookState[]): string | undefined {
  const known = states.filter((s) => s !== undefined);
  if (!known.length) return undefined;
  if (known.some((s) => forecastList(s.attributes))) return 'forecast';
  if (known.some((s) => ['on', 'off'].includes(s.state)) && known.some((s) => Number.isFinite(Number(s.state)))) return 'status';
  if (known.every((s) => s.attributes.device_class === 'energy' || s.attributes.state_class === 'total_increasing')) return 'bars';
  return undefined;
}

const lookLabel = (look: Look) => text(`look.${look.id}`, look.label);
export const lookHelp = (look: Look) => text(`look_help.${look.id}`, look.help);
const PLAIN_LOOK = 'Plain chart';

/** The list of ready-made charts: the plain chart first, the suggested one marked. */
export function looksSchema(suggested: string | undefined, suggestedLabel: (label: string) => string): unknown[] {
  const options = LOOKS.map((look) => ({ value: look.id, label: look.id === suggested ? suggestedLabel(lookLabel(look)) : lookLabel(look), data: true as const }));
  return [{ name: 'look', selector: select([{ value: 'none', label: text('look.none', PLAIN_LOOK), data: true as const }, ...options]) }];
}

/** Whether two configs say the same: `{ entity: 'sensor.a' }` and `'sensor.a'` are one entity. */
export function sameCard(a: CardConfigInput, b: CardConfigInput): boolean {
  const tidy = (card: CardConfigInput) => JSON.stringify({ ...card, entities: card.entities?.map((item) => (typeof item !== 'string' && Object.keys(item).length === 1 ? item.entity : item)) });
  return tidy(a) === tidy(b);
}

export function applyLook(config: CardConfigInput, look: Look, states: LookState[] = []): CardConfigInput {
  const entities = look.entities && config.entities ? look.entities(config.entities, states) : config.entities;
  return { ...config, ...look.card, ...(entities ? { entities } : {}) };
}


/**
 * Every key the editor makes up at run time (labels, help, options, groups,
 * sections, looks, kinds and search notes) with its English. Each schema is
 * read in every variant, so fields that show only with some choices count too;
 * one key with two English texts is a mistake and throws.
 */
export function englishStrings(): Record<string, string> {
  const out: Record<string, string> = {};
  const add = (key: string, english: string) => {
    if (out[key] !== undefined && out[key] !== english) throw new Error(`${key} has two English texts: "${out[key]}" and "${english}"`);
    out[key] = english;
  };
  const table = (prefix: string, strings: Record<string, string>) => Object.entries(strings).forEach(([key, english]) => add(prefix + key, english));
  const walk = (schema: unknown[]) => {
    for (const field of fieldsOf(schema)) {
      for (const option of field.selector?.select?.options ?? []) if (!option.data) add(optionKey(field.name, option), option.label);
      const unit = field.selector?.number?.unit_of_measurement;
      if (unitKey(unit)) add(unitKey(unit)!, unit!);
    }
  };
  table('label.', LABELS);
  table('helper.', HELPERS);
  table('entity_helper.', ENTITY_HELPERS);
  for (const group of GROUPS) {
    add(`group.${group.id}`, group.title);
    walk(group.schema(BASE_FORM, false));
    walk(group.schema({ ...BASE_FORM, ...SHOW_ALL }, false));
    walk(group.schema({ ...BASE_FORM, ...SHOW_ALL }, true));
  }
  walk(scaleSchema([], true, true));
  walk(referenceSchema([]));
  const lists: ListSource[] = [
    { attributes: [], keys: [], chosen: '' },
    { attributes: ['a'], keys: ['k'], chosen: 'a', showTime: true },
    { attributes: [], numbers: ['n'], keys: [], chosen: 'n', history: true },
  ];
  for (const kind of Object.keys(KIND_NAMES)) {
    for (const ratio of [false, true]) {
      for (const list of lists) {
        const { open, sections } = entityParts(kind, kind, ['on'], list, ratio);
        walk(open);
        for (const section of sections) {
          add(`section.${section.id}`, section.title);
          walk(section.schema);
        }
      }
    }
  }
  for (const section of [STATE_LIST, VALUES_SECTION]) add(`section.${section.id}`, section.title);
  walk(attributeValuesSchema(['a', 'b'], { 'on:a': true, 'fill:a': 'zero' }));
  add('look.none', PLAIN_LOOK);
  for (const look of LOOKS) {
    add(`look.${look.id}`, look.label);
    add(`look_help.${look.id}`, look.help);
  }
  table('kind.', KIND_NAMES);
  table('kind_plural.', KIND_PLURALS);
  table('shown_when.', SHOWN_WHEN);
  add('shown_when.bars', BARS_WHEN);
  return out;
}
