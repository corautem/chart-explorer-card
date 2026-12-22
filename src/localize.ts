import type { EDITOR } from './editor/strings';
import { MINUTE, fixedLengthMs, quickFromMinutes, type QuickRange } from './time/duration';
import type { PresetId, RangeItem, Span } from './time/range';
import type { StateTimes } from './config';

/**
 * English, the source of every translation. `src/lang/en.json` is written from
 * these (npm run lang) and the other languages there follow its keys. Keys ending
 * in _one and _other are plural forms; a language adds _few and _many as it needs.
 */
/** Text the card shows. */
export const CARD = {
  previous: 'Previous period',
  next: 'Next period',
  now: 'Now',
  now_hint: 'Same length, up to now',
  reset_hint: 'Back to the starting window',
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
  effects_note: 'Seasonal effects: Santa on 24 and 25 December, fireworks at New Year. Each card has an Effects tab in its editor.',
  effects_keep: 'Keep',
  effects_turn_off: 'Turn off in this browser',
  retry: 'Retry',
  load_failed: 'Could not load the data.',
  no_data: 'No data for this range',
  total: 'Total',
  not_found: 'Entity not found',
  no_history: 'No history for this period',
  more_info: 'Show details',
  total_shown: 'Total of the bars shown. Tap for details.',
  ratio_shown: 'Ratio over the whole window shown. Tap for details.',
  ratio_not_found: '{id} was not found.',
  ratio_not_meter: '{id} is a measurement, not a meter: a ratio needs meters with a running total, such as kWh.',
  fade: 'Fade or show the line',
  edit_range: 'Choose a custom range',
  before_name: '{name}, before',
  preset_today: 'Today',
  preset_yesterday: 'Yesterday',
  preset_tomorrow: 'Tomorrow',
  preset_this_week: 'This week',
  preset_last_week: 'Last week',
  preset_this_month: 'This month',
  preset_last_month: 'Last month',
  preset_this_year: 'This year',
  preset_last_year: 'Last year',
  // Rolling lengths. "Past" keeps them apart from the calendar presets ("Last week" is Monday to Sunday).
  past_m_one: 'Past minute',
  past_m_other: 'Past {n} minutes',
  past_h_one: 'Past hour',
  past_h_other: 'Past {n} hours',
  past_d_one: 'Past day',
  past_d_other: 'Past {n} days',
  past_w_one: 'Past week',
  past_w_other: 'Past {n} weeks',
  past_mo_one: 'Past month',
  past_mo_other: 'Past {n} months',
  past_y_one: 'Past year',
  past_y_other: 'Past {n} years',
  next_m_one: 'Next minute',
  next_m_other: 'Next {n} minutes',
  next_h_one: 'Next hour',
  next_h_other: 'Next {n} hours',
  next_d_one: 'Next day',
  next_d_other: 'Next {n} days',
  next_w_one: 'Next week',
  next_w_other: 'Next {n} weeks',
  next_mo_one: 'Next month',
  next_mo_other: 'Next {n} months',
  next_y_one: 'Next year',
  next_y_other: 'Next {n} years',
  amount_m_one: '{n} minute',
  amount_m_other: '{n} minutes',
  amount_h_one: '{n} hour',
  amount_h_other: '{n} hours',
  amount_d_one: '{n} day',
  amount_d_other: '{n} days',
  amount_w_one: '{n} week',
  amount_w_other: '{n} weeks',
  amount_mo_one: '{n} month',
  amount_mo_other: '{n} months',
  amount_y_one: '{n} year',
  amount_y_other: '{n} years',
  // Spans in the menu: "Today for 3 days", "12 hours ago to 48 hours ahead".
  span_preset: '{start} for {length}',
  span_from: 'From {from} ago, for {length}',
  span_ahead: '{from} ago to {to} ahead',
  span_ago: '{from} ago to {to} ago',
  // Lengths of time: "45 s", "1 h 28 min".
  dur_s: '{n} s',
  dur_min: '{n} min',
  dur_h: '{n} h',
  dur_d: '{n} d',
  // How long a state held: "for 40 min", "over 27 min" when the data does not hold its start or end.
  stretch_for: 'for {length}',
  stretch_over: 'over {length}',
  stretch_since_before: 'since before {time}',
  stretch_whole: 'whole window',
  stretch_until: 'until {time}',
  stretch_since: 'since {time}',
  stretch_from: 'from {time}',
  // "6 h 20 min in view · 8 times".
  in_view: '{length} in view',
  none_in_view: 'none in view',
  times_one: 'once',
  times_other: '{n} times',
  // Mistakes in the YAML. Option names, entity IDs and the examples stay as they are.
  err_card_configuration_is_empty: 'The card configuration is empty.',
  err_add_at_least_one: 'Add at least one entity under "entities".',
  err_default_range_is_unknown_use: 'default_range: "{value}" is unknown. Use a length such as 24h, a preset such as today, or a span such as -12h+60h (12 hours back, 60 hours long) or today+72h.',
  err_y_axes_every_entry_needs: 'y_axes: every entry needs an "id".',
  err_y_axes_logarithmic_scale_cannot: 'y_axes: a logarithmic scale cannot be combined with stacked bars or stacked areas (chart_type: area), because stacked values add up and a log scale cannot show the sum. Use a linear scale or turn stacking off.',
  err_reference_lines_list_value_entries: 'reference_lines must be a list of { value: ... } entries.',
  err_reference_item: '{where} must be { value: ... }, with a number such as 21.',
  err_reference_value: '{where} value must be a number, such as 21.',
  err_entity_entity_id_sensor: '{where}: "entity" must be an entity ID such as sensor.outdoor_temperature.',
  err_color_thresholds_list_value_color: '{where} color_thresholds must be a list of { value: ..., color: ... } entries.',
  err_threshold_item: '{at} must be { value: 20, color: red }.',
  err_threshold_value: '{at} value must be a number, such as 20.',
  err_color_css_colour_red: '{at} color must be a CSS colour, such as red or #e53935.',
  err_number_0_100: '{name} must be a number from 0 to 100, such as 50.',
  err_time_shift_length_sign_h: '{where} time_shift must be a length with a sign, such as -8h or +30m.',
  err_time_shift_does_not_work: '{where}: time_shift does not work with divide_by.',
  err_average_over_length_h_min: '{where} average_over must be a length such as 1h, 30min or 1d.',
  err_number_other_than: '{name} must be a number other than 0, such as 1000.',
  err_entity_id_list_them: '{name} must be an entity ID, or a list of them, such as sensor.heat_pump_electricity.',
  err_add_and_min_divisor_need: '{where}: add and min_divisor need divide_by, the meter to divide by.',
  err_divide_by_works_on_meters: '{where}: divide_by works on meters, not on lists from an attribute.',
  err_min_divisor_zero_more: '{where} min_divisor must be zero or more.',
  err_between_0_1: '{name} must be between 0 and 1, such as 0.3.',
  err_attribute_name_name_time: '{name} must be an attribute name, or { name, time, values } with the keys in each item.',
  err_values_list_key_entries: '{name} values must be a list of { key: ... } entries, one for each value to draw.',
  err_state_colors: '{name} must map states to colours, such as standby: "#888888".',
  err_state_names: '{name} must map states to names, such as defrost: "Defrost".',
  err_list_states: '{name} must be a list of states.',
  err_list: '{name} must be a list.',
  err_is_not_length_span: '{name}: "{text}" is not a length, a span or a preset. Use a number followed by m, h, d, w, mo or y (such as 45m or 6d), a span such as -12h+60h or today+72h, or a preset such as today or last_week.',
  err_share_window_length_m: '{name} must be a share of the window, such as 5%, or a length such as 30m or 1h.',
  err_percentage: '{name} must be a percentage, such as 10.',
  err_true_false: '{name} must be true or false.',
  err_number: '{name} must be a number.',
  err_greater_than: '{name} must be greater than 0.',
  err_one_of: '{name} must be one of: {allowed}.',
  err_effect_packs: 'effects_packs must be a list of at most {max} effects.',
  err_effect_pack: 'Effect {n} of effects_packs does not fit the format: check {where}.',
  err_effect_pack_newer: 'Effect {n} of effects_packs needs a newer version of the card.',
  err_csv_separator_one_character_tab: 'csv_separator must be one character, such as "," or ";" (or "tab").',
} as const;

const STRINGS: Record<string, string> = { ...CARD };

/** The editor adds its English here when it loads. */
export const addEnglish = (table: Record<string, string>): void => void Object.assign(STRINGS, table);

export type StringKey = keyof typeof CARD | keyof typeof EDITOR;
type Vars = Record<string, string | number>;

const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all)) : text);

/** Translations by language code, each a flat table with en.json's keys. */
const TABLES: Record<string, Record<string, string>> = {};

/** Adds a language's strings; the editor adds its own half when it loads. */
export function addStrings(tables: Record<string, Record<string, string>>): void {
  for (const [lang, table] of Object.entries(tables)) TABLES[lang] = { ...TABLES[lang], ...table };
}

/** Codes of the translations loaded, without English. */
export const languages = (): string[] => Object.keys(TABLES);

/** The loaded language for a tag such as de-CH: its own, its base language, or English. */
export function resolveLanguage(tag: string | undefined): string {
  const code = (tag ?? '').toLowerCase();
  const base = code.split('-')[0];
  return TABLES[code] ? code : TABLES[base] ? base : 'en';
}

/** One stretch of a state: its start and end as written, and whether the data holds them. */
export interface Stretch {
  start: string;
  end: string;
  length: number;
  /** The state began before the loaded data, so `start` is where the data begins. */
  startOpen: boolean;
  /** The state lasts past the loaded data, so `end` is where the data ends. */
  endOpen: boolean;
  /** The state still holds now. */
  ongoing: boolean;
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

/** The card's text in one language. Each card holds its own, since two cards on a dashboard can differ. */
export function localizer(tag?: string) {
  const language = resolveLanguage(tag);
  const table = TABLES[language] ?? {};
  const rules = new Intl.PluralRules(language);

  /** A string by key, with the English given for keys made up at run time (the editor's labels). */
  const text = (key: string, english: string, vars?: Vars): string => fill(table[key] ?? english, vars);
  const t = (key: StringKey, vars?: Vars): string => text(key, STRINGS[key], vars);
  /** "{n} days" in the form the language uses for n; a translation without that form gives its _other. */
  const plural = (key: string, n: number, vars?: Vars): string =>
    fill(table[`${key}_${rules.select(n)}`] ?? table[`${key}_other`] ?? STRINGS[`${key}_${n === 1 ? 'one' : 'other'}`], { n, ...vars });

  const presetName = (id: PresetId): string => t(`preset_${id}`);
  /** A rolling length in words: "Past 45 minutes", "Past week", "Next 6 hours". */
  const lengthName = (range: QuickRange): string => plural(`${range.forward ? 'next' : 'past'}_${range.unit}`, range.amount);
  /** "12 hours", "1 day": an amount in words. */
  const amountName = (range: QuickRange): string => plural(`amount_${range.unit}`, range.amount);

  /** "-12h…+48h" and "Today +3d" on a button; whole days from a calendar start count in days. */
  const spanButton = (span: Span): string => {
    if (span.start.kind === 'preset') {
      const days = span.length.unit === 'h' && span.length.amount % 24 === 0 ? `${span.length.amount / 24}d` : span.length.id;
      return `${presetName(span.start.id)} +${days}`;
    }
    const end = spanEnd(span);
    return end ? `-${span.start.back.id}…${end.ahead ? '+' : '-'}${end.range.id}` : span.id;
  };

  /** "12 hours ago to 48 hours ahead", "Today for 3 days". */
  const spanName = (span: Span): string => {
    if (span.start.kind === 'preset') {
      const length =
        span.length.unit === 'h' && span.length.amount % 24 === 0
          ? amountName({ ...span.length, amount: span.length.amount / 24, unit: 'd' })
          : amountName(span.length);
      return t('span_preset', { start: presetName(span.start.id), length });
    }
    const end = spanEnd(span);
    const from = amountName(span.start.back);
    if (!end) return t('span_from', { from, length: amountName(span.length) });
    return t(end.ahead ? 'span_ahead' : 'span_ago', { from, to: amountName(end.range) });
  };

  /** "45 s", "12 min", "1 h 28 min", "3 d 4 h". */
  const durationName = (ms: number): string => {
    const seconds = Math.round(ms / 1000);
    if (seconds < 60) return t('dur_s', { n: Math.max(0, seconds) });
    const minutes = Math.round(ms / MINUTE);
    if (minutes < 60) return t('dur_min', { n: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return minutes % 60 ? `${t('dur_h', { n: hours })} ${t('dur_min', { n: minutes % 60 })}` : t('dur_h', { n: hours });
    return hours % 24 ? `${t('dur_d', { n: Math.floor(hours / 24) })} ${t('dur_h', { n: hours % 24 })}` : t('dur_d', { n: hours / 24 });
  };

  /**
   * A stretch as `show` asks: "06:00 – 06:40 · 40 min", "since 16:40 · 13 min". A start or
   * end the data does not hold reads "until 17:20" or "from 22:10", and the length "over 27 min".
   */
  const stretchLabel = (show: Exclude<StateTimes, 'off'>, s: Stretch): string => {
    const open = s.startOpen || s.endOpen;
    if (show === 'duration') return t(open ? 'stretch_over' : 'stretch_for', { length: durationName(s.length) });
    const times = s.startOpen
      ? s.ongoing ? t('stretch_since_before', { time: s.start }) : s.endOpen ? t('stretch_whole') : t('stretch_until', { time: s.end })
      : s.ongoing ? t('stretch_since', { time: s.start }) : s.endOpen ? t('stretch_from', { time: s.start }) : `${s.start} – ${s.end}`;
    return show === 'both' && !open ? `${times} · ${durationName(s.length)}` : times;
  };

  /** "6 h 20 min in view · 8 times", led by the states counted when they are not the one shown. */
  const totalLabel = (time: number, count: number | undefined, states?: string): string => {
    const times = count === undefined ? '' : ` · ${plural('times', count)}`;
    const body = time > 0 ? `${t('in_view', { length: durationName(time) })}${times}` : t('none_in_view');
    return states ? `${states}: ${body}` : body;
  };

  const buttonLabel = (item: RangeItem): string => {
    if (item.kind === 'span') return spanButton(item.span);
    return item.kind === 'length' ? item.quick.id : presetName(item.id);
  };

  /** Text in the menu: "Past 45 minutes" for lengths, "12 hours ago to 48 hours ahead" for spans, the preset name otherwise. */
  const menuLabel = (item: RangeItem): string => {
    if (item.kind === 'span') return spanName(item.span);
    return item.kind === 'length' ? lengthName(item.quick) : presetName(item.id);
  };

  return {
    language,
    text,
    t,
    plural,
    presetName,
    lengthName,
    durationName,
    stretchLabel,
    totalLabel,
    buttonLabel,
    menuLabel,
    /** A line drawn again from the window before, as the tooltip names it. */
    beforeName: (name: string) => t('before_name', { name }),
    /** A configuration error in this language; any other error as it is. */
    error: (err: unknown): string => (err instanceof ConfigError ? text(err.key, STRINGS[err.key] ?? err.message, err.vars) : err instanceof Error ? err.message : String(err)),
  };
}

export type Localizer = ReturnType<typeof localizer>;

/** A mistake in the card's YAML. Its message is English; `Localizer.error` gives it in the card's language. */
export class ConfigError extends Error {
  constructor(
    public readonly key: string,
    public readonly vars?: Vars,
  ) {
    super(fill(STRINGS[key] ?? key, vars));
  }
}

// shortcut: the editor and its schema share one language, since Home Assistant opens one card editor at a time; hand them a Localizer if that changes.
let current = localizer();
export function setLanguage(tag: string | undefined): void {
  if (resolveLanguage(tag) !== current.language) current = localizer(tag);
}
export const editorLanguage = (): string => current.language;
export const t: Localizer['t'] = (key, vars) => current.t(key, vars);
export const text: Localizer['text'] = (key, english, vars) => current.text(key, english, vars);
export const plural: Localizer['plural'] = (key, n, vars) => current.plural(key, n, vars);
export const menuLabel: Localizer['menuLabel'] = (item) => current.menuLabel(item);

/** "Reset Height to 300 px". */
export const resetName = (label: string, value: string): string => t('reset_to', { label, value });
/** "Default: 300 px. Help text." */
export const defaultLead = (value: string, help?: string) => `${t('default_lead', { value })}${help ? ` ${help}` : ''}`;
/** "3 changed". */
export const changedCount = (n: number) => plural('changed', n);
/** "Style, 3 changed". */
export const tabChanged = (tab: string, n: number) => plural('tab_changed', n, { tab });
/** "3 settings found". */
export const settingsFound = (n: number) => plural('settings_found', n);
/** "7 days, 3 of 8". */
export const orderPosition = (label: string, place: number, total: number) => t('order_position', { label, place, total });
/** "Delete 7 days". */
export const deleteName = (label: string) => t('delete_name', { label });
/** "Move 7 days". */
export const moveName = (label: string) => t('move_name', { label });
