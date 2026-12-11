import { MINUTE, fixedLengthMs, quickFromMinutes, type QuickRange } from './time/duration';
import type { PresetId, RangeItem, Span } from './time/range';

const STRINGS = {
  previous: 'Previous period',
  next: 'Next period',
  now: 'Now',
  now_hint: 'Same length, up to now',
  presets: 'Presets',
  quick_ranges: 'Quick ranges',
  custom: 'Custom…',
  custom_range: 'Custom range',
  from: 'From',
  to: 'To',
  apply: 'Apply',
  cancel: 'Cancel',
  invalid_range: '"From" must be before "To".',
  download: 'Download',
  download_csv: 'CSV of what is shown',
  download_png: 'PNG image',
  export_failed: 'Could not save the file:',
  loading: 'Loading…',
  retry: 'Retry',
  load_failed: 'Could not load the data.',
  no_data: 'No data for this range',
  total: 'Total',
  not_found: 'Entity not found',
  no_history: 'No history for this period',
  more_info: 'Show details',
  total_shown: 'Total of the bars shown. Tap for details.',
  ratio_shown: 'Ratio over the whole window shown. Tap for details.',
  fade: 'Fade or show the line',
  edit_range: 'Choose a custom range',
  // The visual editor's resets.
  reset_to: 'Reset {label} to {value}',
  reset_blank: 'blank',
  reset_none: 'none',
  reset_defaults: 'the defaults',
  reset_all: 'Reset all settings',
  fade_rescale_off: 'Off while Always include zero is on: zero stays on the axis.',
  help_text: 'Help text',
  undo: 'Undo',
  change_order: 'Change order',
  order_done: 'Done',
  reset_all_confirm: "Every setting on this card goes back to its default. The entity list and each entity's data stay.",
  reset_all_done: 'Every setting is back at its default. Undo, on the Data tab, puts back the settings from before and drops changes made since.',
  reset_all_shown: 'all shown',
  reset_standard_list: 'the standard list',
  reset_automatic: 'automatic',
  reset_automatic_colours: 'automatic colours',
  reset_card_background: 'the card background',
  reset_entity_name: "the entity's name",
  reset_entity_colour: 'the automatic colour',
  reset_entity_unit: "the entity's unit",
  reset_entity_precision: "the entity's precision",
  // The visual editor's own text.
  tab_chart: 'Chart',
  tab_time: 'Time',
  tab_style: 'Style',
  tab_data: 'Data',
  find_setting: 'Find a setting',
  time_axis: 'Time axis',
  value_axis: 'Value axis',
  left_side: 'Left side',
  right_side: 'Right side',
  toolbar_parts: 'Toolbar parts',
  toolbar_off: 'Toolbar off',
  toolbar_tap: 'Tap a part to show or hide it.',
  shown: 'shown',
  hidden: 'hidden',
  entity_page: "On each entity's page",
  no_settings_found: 'No settings found',
  drag_reorder: 'Drag to reorder',
  prev_entity: 'Previous entity',
  next_entity: 'Next entity',
  values_only: 'Values row only',
  chart_only: 'Chart only',
  log_hidden_note: 'No Log choice while bars are stacked or the chart is an area chart: stacked values add up, and a log scale cannot show the sum.',
  data_note: 'Raw history keeps every change, 10 days unless the recorder is set otherwise; statistics keep averages for longer. The card fills older parts from statistics.',
  list_help_quick: 'Each ends now. Tap one to show or hide it.',
  list_help_menu: 'Listed in the Presets menu, above Custom…; tap one to show or hide it. Next lengths run into the future.',
  list_help_custom: 'Lengths you add follow in their own shade; × deletes them. -12h+60h starts 12 hours ago and runs 60 hours; today+72h starts at midnight.',
  chip_shown: 'Shown: tap to hide',
  chip_hidden: 'Hidden: tap to show',
  chip_delete: 'Delete',
} as const;

const PRESET_NAMES: Record<PresetId, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  tomorrow: 'Tomorrow',
  this_week: 'This week',
  last_week: 'Last week',
  this_month: 'This month',
  last_month: 'Last month',
  this_year: 'This year',
  last_year: 'Last year',
};

export type StringKey = keyof typeof STRINGS;

export function t(key: StringKey): string {
  return STRINGS[key];
}

/** "Reset Height to 300 px". */
export function resetName(label: string, value: string): string {
  return STRINGS.reset_to.replace('{label}', label).replace('{value}', value);
}

/** "Default: 300 px. Help text." */
export const defaultLead = (value: string, help?: string) => `Default: ${value}.${help ? ` ${help}` : ''}`;
/** "3 changed". */
export const changedCount = (n: number) => `${n} changed`;
/** "Style, 3 changed". */
export const tabChanged = (tab: string, n: number) => `${tab}, ${n} changed`;
/** "3 settings found". */
export const settingsFound = (n: number) => (n === 1 ? '1 setting found' : `${n} settings found`);
/** "7 days, 3 of 8". */
export const orderPosition = (label: string, place: number, total: number) => `${label}, ${place} of ${total}`;
/** "Delete 7 days". */
export const deleteName = (label: string) => `Delete ${label}`;
/** "Move 7 days". */
export const moveName = (label: string) => `Move ${label}`;

export function presetName(id: PresetId): string {
  return PRESET_NAMES[id];
}

const UNIT_WORDS: Record<QuickRange['unit'], [string, string]> = {
  m: ['minute', 'minutes'],
  h: ['hour', 'hours'],
  d: ['day', 'days'],
  w: ['week', 'weeks'],
  mo: ['month', 'months'],
  y: ['year', 'years'],
};

/**
 * A rolling length in words: "Past 45 minutes", "Past week", "Next 6 hours".
 * "Past" keeps it apart from the calendar presets ("Last week" is Monday to Sunday).
 */
export function lengthName(range: QuickRange): string {
  const [one, many] = UNIT_WORDS[range.unit];
  const word = range.forward ? 'Next' : 'Past';
  return range.amount === 1 ? `${word} ${one}` : `${word} ${range.amount} ${many}`;
}

/** "12 hours", "1 day": an amount in words. */
function amountName(range: QuickRange): string {
  const [one, many] = UNIT_WORDS[range.unit];
  return range.amount === 1 ? `1 ${one}` : `${range.amount} ${many}`;
}

/** Where a span starting before now ends, relative to now: 48 hours ahead, or (if negative) some time ago. */
function spanEnd(span: Span): { ahead: boolean; range: QuickRange } | undefined {
  if (span.start.kind !== 'offset') return undefined;
  const back = fixedLengthMs(span.start.back);
  const length = fixedLengthMs(span.length);
  if (back === undefined || length === undefined) return undefined;
  const end = length - back;
  return { ahead: end >= 0, range: quickFromMinutes(Math.max(1, Math.round(Math.abs(end) / MINUTE))) };
}

/** "-12h…+48h" and "Today +3d" on a button; whole days from a calendar start count in days. */
function spanButton(span: Span): string {
  if (span.start.kind === 'preset') {
    const days = span.length.unit === 'h' && span.length.amount % 24 === 0 ? `${span.length.amount / 24}d` : span.length.id;
    return `${presetName(span.start.id)} +${days}`;
  }
  const end = spanEnd(span);
  return end ? `-${span.start.back.id}…${end.ahead ? '+' : '-'}${end.range.id}` : span.id;
}

/** "12 hours ago to 48 hours ahead", "Today for 3 days". */
function spanName(span: Span): string {
  if (span.start.kind === 'preset') {
    const length =
      span.length.unit === 'h' && span.length.amount % 24 === 0
        ? amountName({ ...span.length, amount: span.length.amount / 24, unit: 'd' })
        : amountName(span.length);
    return `${presetName(span.start.id)} for ${length}`;
  }
  const end = spanEnd(span);
  const from = `${amountName(span.start.back)} ago`;
  if (!end) return `From ${from}, for ${amountName(span.length)}`;
  return `${from[0].toUpperCase()}${from.slice(1)} to ${amountName(end.range)} ${end.ahead ? 'ahead' : 'ago'}`;
}

/** Text on a toolbar button: "45m" for lengths, "-12h…+48h" for spans, the preset name otherwise. */
export function buttonLabel(item: RangeItem): string {
  if (item.kind === 'span') return spanButton(item.span);
  return item.kind === 'length' ? item.quick.id : presetName(item.id);
}

/** Text in the menu: "Past 45 minutes" for lengths, "12 hours ago to 48 hours ahead" for spans, the preset name otherwise. */
export function menuLabel(item: RangeItem): string {
  if (item.kind === 'span') return spanName(item.span);
  return item.kind === 'length' ? lengthName(item.quick) : presetName(item.id);
}
