// The debug report: what the card loaded, kept in memory with private text replaced as it is recorded.
// The card and the editor are separate bundles, so the buffer lives on a shared global.
import { unknownKeys } from './config';
import { PRESET_IDS, parseRangeItem } from './time/range';
import { parseQuickRange } from './time/duration';
import type { HomeAssistant } from './ha-types';
import type { LoadInput } from './data/loader';
import type { BucketData, EntityData, Resolution, Series } from './data/types';

/** The most entries the buffer keeps; older ones drop out first. */
export const DEBUG_LIMIT = 300;

export interface DebugEntity {
  id: string;
  /** Rows per source: raw history, statistics, values per period, attribute history. */
  rows: Record<string, number>;
  unit?: string;
  deviceClass?: string;
  stateClass?: string;
  error?: string;
}

export type DebugEntry =
  | {
      time: number;
      kind: 'load';
      source: string;
      resolution: string;
      requests: number;
      requestTypes: string[];
      ms: number;
      hours: number;
      entities: DebugEntity[];
    }
  | { time: number; kind: 'error'; where: string; message: string };

interface Store {
  entries: DebugEntry[];
  /** Real entity IDs and text to their placeholders; only placeholders enter the entries. */
  ids: Map<string, string>;
  texts: Map<string, string>;
  /** What the seasonal effects last decided on this page, each fixed wording with its latest time. */
  effects: Map<string, number>;
}

const KEY = Symbol.for('chart-explorer-card.debug');

function store(): Store {
  const shared = globalThis as unknown as Record<symbol, Store | undefined>;
  const s = (shared[KEY] ??= { entries: [], ids: new Map(), texts: new Map(), effects: new Map() });
  // A copy of the module from before the effects kept no decisions.
  s.effects ??= new Map();
  return s;
}

/** Empties the buffer and the placeholder tables (tests). */
export function resetDebug(): void {
  const s = store();
  s.entries.length = 0;
  s.ids.clear();
  s.texts.clear();
  s.effects.clear();
}

export function debugEntries(): readonly DebugEntry[] {
  return store().entries;
}

function push(entry: DebugEntry): void {
  const { entries } = store();
  entries.push(entry);
  if (entries.length > DEBUG_LIMIT) entries.splice(0, entries.length - DEBUG_LIMIT);
}

// ---- Placeholders ----

const ENTITY_ID = /^([a-z0-9_]+)\.[a-z0-9_]+$/;
/** Entity domains kept in placeholders; any other first part (a host name, an e-mail) is not shown. */
const DOMAINS = new Set(
  (
    'sensor binary_sensor input_number input_boolean input_select input_text input_datetime input_button number counter ' +
    'climate water_heater humidifier fan cover light switch lock valve siren select text button event update weather sun ' +
    'person device_tracker zone media_player vacuum lawn_mower alarm_control_panel camera image calendar todo timer ' +
    'schedule script automation scene remote group date time datetime air_quality'
  ).split(' '),
);
const isEntityId = (s: string) => DOMAINS.has(ENTITY_ID.exec(s)?.[1] ?? '');

/** An entity ID as its domain and a number, `sensor.e1`, the same number each time on this page. */
export function entityPlaceholder(id: string): string {
  const { ids } = store();
  let out = ids.get(id);
  if (!out) {
    const domain = ENTITY_ID.exec(id)?.[1];
    out = `${domain && DOMAINS.has(domain) ? domain : 'entity'}.e${ids.size + 1}`;
    ids.set(id, out);
  }
  return out;
}

/** Any other text as `text1`, `text2` and so on, the same placeholder for the same text. */
function textPlaceholder(text: string): string {
  const { texts } = store();
  let out = texts.get(text);
  if (!out) {
    out = `text${texts.size + 1}`;
    texts.set(text, out);
  }
  return out;
}

// ---- What is kept as written ----

/** Option values from a fixed set. */
const KEYWORDS = new Set<string>([
  'custom:chart-explorer-card',
  ...['auto', 'history', 'statistics', 'mean', 'min', 'max', 'state', 'smooth', 'straight', 'step'],
  ...['solid', 'dashed', 'dotted', 'none', 'above', 'below', 'left', 'right', 'top', 'bottom', 'off', 'center'],
  ...['more_info', 'line_focus', 'value', 'name', 'both', 'dot', 'line', 'bar_bottom', 'spread', 'even'],
  ...['pan', 'zoom', 'area', 'bar', 'pie', 'donut', 'heatmap', 'timeline', 'band', 'linear', 'log'],
  ...['15minute', 'hour', 'day', 'week', 'month', 'quarter', 'year', 'blank', 'previous', 'zero', 'full'],
  ...['numeric_state', 'screen', 'user', 'and', 'or', 'not'],
  ...['santa', 'fireworks'],
  ...PRESET_IDS,
]);

/** Keys inside entries that unknownKeys does not cover: attribute sources and the layout options. */
const OTHER_KEYS = new Set([
  'name', 'time', 'values', 'value', 'low', 'high', 'key', 'color', 'line_style', 'curve', 'width', 'fill', 'fill_opacity', 'show_in_header',
  'columns', 'rows', 'min_columns', 'min_rows', 'max_columns', 'max_rows', 'grid_columns', 'grid_rows', 'column_span',
  'condition', 'conditions', 'entity', 'state', 'state_not', 'above', 'below', 'users', 'media_query', 'attribute',
]);

/** Options whose keys are text the user chose (state names). */
const TEXT_KEYED = new Set(['state_colors', 'state_names']);

/** Units Home Assistant and its integrations use; a unit outside the list becomes a placeholder. */
const UNITS = new Set(
  (
    'W kW MW GW Wh kWh MWh GWh VA kVA var kvar varh kvarh V mV kV A mA Hz kHz MHz GHz % °C °F K ° ' +
    'lx ppm ppb µg/m³ mg/m³ μg/m³ hPa Pa kPa bar mbar psi inHg mmHg mm cm m km in ft yd mi ' +
    'L mL m³ ft³ gal CCF MCF g kg lb oz st s ms min h d w m/s km/h mph kn ' +
    'dB dBm dBA B kB MB GB TB KiB MiB GiB bit/s kbit/s Mbit/s Gbit/s B/s kB/s MB/s ' +
    'mm/h in/h mm/d in/d W/m² BTU/h L/min L/h m³/h gal/min ft³/min µS/cm mS/cm pH UV AQI ' +
    '€ £ $ p ct GBP EUR USD GBP/kWh EUR/kWh USD/kWh p/kWh ct/kWh €/kWh £/kWh $/kWh'
  ).split(' '),
);

const DEVICE_CLASSES = new Set(
  (
    'absolute_humidity apparent_power aqi area atmospheric_pressure battery blood_glucose_concentration carbon_dioxide ' +
    'carbon_monoxide conductivity current data_rate data_size date distance duration energy energy_distance energy_storage ' +
    'enum frequency gas humidity illuminance irradiance moisture monetary nitrogen_dioxide nitrogen_monoxide nitrous_oxide ' +
    'ozone ph pm1 pm10 pm25 pm4 power power_factor precipitation precipitation_intensity pressure reactive_energy ' +
    'reactive_power signal_strength sound_pressure speed sulphur_dioxide temperature timestamp volatile_organic_compounds ' +
    'volatile_organic_compounds_parts voltage volume volume_flow_rate volume_storage water weight wind_direction wind_speed ' +
    'battery_charging cold connectivity door garage_door heat light lock motion moving occupancy opening plug presence ' +
    'problem running safety smoke sound tamper update vibration window'
  ).split(' '),
);

const STATE_CLASSES = new Set(['measurement', 'measurement_angle', 'total', 'total_increasing']);

/** Home Assistant's websocket error codes. */
const ERROR_CODES = new Set([
  'unknown_error', 'not_found', 'invalid_format', 'home_assistant_error', 'timeout', 'unauthorized', 'not_allowed',
  'service_validation_error', 'unknown_command', 'id_reuse', 'not_supported',
]);

/** Words an error message keeps; any other word becomes a placeholder. */
const MESSAGE_WORDS = new Set(
  (
    'a an the and or not no of to in on for from with by at as is are was be been has have had it this that ' +
    'error errors failed failure fail unable cannot could can invalid unknown found missing timeout timed out ' +
    'connection lost closed disconnected socket websocket request response reply message command type id ' +
    'entity entities statistic statistics history recorder attribute attributes state states value values ' +
    'unit units period start end time window data load loading export csv png file null undefined ' +
    'number string object property properties read reading of expected got received too many large ' +
    'network fetch aborted abort permission denied allowed unauthorized supported support format code ' +
    'simulated'
  ).split(' '),
);

const isColour = (s: string) =>
  /^#[0-9a-f]{3,8}$/i.test(s) || /^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/i.test(s) || /^var\(--[a-z0-9-]+\)$/.test(s);

/** Options whose value is always text the user typed. */
const FREE_TEXT = new Set(['name', 'title']);

/** True for a string from a fixed grammar or set: kept as written. */
function keepString(s: string, key: string, colour: boolean): boolean {
  if (KEYWORDS.has(s) || isColour(s)) return true;
  // CSS colour names, such as red, under colour keys only; the browser says which words are colours.
  if ((colour || key === 'color') && /^[a-z]{3,20}$/.test(s) && globalThis.CSS?.supports?.('color', s) === true) return true;
  if (/^[+-]?\d+(\.\d+)?%?$/.test(s)) return true;
  if (parseRangeItem(s) || parseQuickRange(s.replace(/^-/, ''))) return true;
  if (key === 'unit' && UNITS.has(s)) return true;
  if (s.startsWith('unit:') && UNITS.has(s.slice(5))) return true;
  if (key === 'csv_separator' && /^[^\p{L}\p{N}]$/u.test(s)) return true;
  return false;
}

/** Option keys of the card, its entities, scales, reference lines, thresholds and attribute sources. */
function knownKey(key: string): boolean {
  if (OTHER_KEYS.has(key)) return true;
  const probe = { [key]: 0 };
  return [probe, { entities: [probe] }, { entities: [{ color_thresholds: [probe] }] }, { y_axes: [probe] }, { reference_lines: [probe] }].some(
    (config) => unknownKeys(config).length === 0,
  );
}

function redactString(s: string, key: string, colour = false): string {
  if (keepString(s, key, colour)) return s;
  // Under entity keys any ID counts, also one from a domain not listed, so it matches the loads below.
  if (isEntityId(s) || ((key === 'entity' || key === 'entities') && ENTITY_ID.test(s))) return entityPlaceholder(s);
  return textPlaceholder(s);
}

/** The keys of a pasted effect's format (docs/effects.md). */
const PACK_KEYS = new Set(['chart_explorer_effect', 'id', 'name', 'author', 'dates', 'kind', 'sprite', 'drop', 'colors', 'words', 'layer', 'width', 'height', 'shapes', 'd', 'fill', 'stroke']);

/** A pasted effect is its author's text throughout, and a broken one can hold anything: only the shape, the numbers, the kind and the layer stay. */
function redactPack(value: unknown, key = ''): unknown {
  if (typeof value === 'string') return (key === 'kind' && (value === 'rider' || value === 'bursts')) || (key === 'layer' && (value === 'front' || value === 'behind')) ? value : textPlaceholder(value);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
  if (Array.isArray(value)) return value.map((item) => redactPack(item));
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [PACK_KEYS.has(k) ? k : textPlaceholder(k), redactPack(v, k)]));
  return undefined;
}

function redactAny(value: unknown, key: string, colour = false): unknown {
  if (key === 'effects_packs') return redactPack(value);
  // The id of a pasted effect can be any word, also one of the card's own.
  if ((key === 'effects' || key === 'effects_order' || key === 'effects_ticked' || key === 'effects_removed') && typeof value === 'string') return ['off', 'santa', 'fireworks'].includes(value) ? value : textPlaceholder(value);
  // A name written as a number in YAML arrives as a number.
  if (FREE_TEXT.has(key) && (typeof value === 'string' || typeof value === 'number')) return textPlaceholder(String(value));
  if (typeof value === 'string') return redactString(value, key, colour);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
  if (Array.isArray(value)) return value.map((item) => redactAny(item, key, colour));
  if (typeof value === 'object') {
    const textKeyed = TEXT_KEYED.has(key);
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        // A state key keeps its *, so a report still shows which keys are patterns.
        textKeyed ? k.split('*').map((part) => part && textPlaceholder(part)).join('*') : knownKey(k) ? k : textPlaceholder(k),
        redactAny(v, textKeyed ? '' : k, key === 'state_colors'),
      ]),
    );
  }
  return undefined;
}

/**
 * A card configuration with option keys, numbers, booleans and values from a
 * fixed set kept; entity IDs become `sensor.e1`, every other string a placeholder.
 */
export function redactConfig(config: unknown): unknown {
  return redactAny(config, '');
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * An error message with only fixed words and punctuation kept: numbers become
 * `#` (they can be state values or addresses), entity IDs and text already met
 * become their placeholders, other words new ones.
 */
export function redactMessage(text: string): string {
  const known = [...store().texts.keys()].filter((s) => s.length >= 2).sort((a, b) => b.length - a.length);
  const phrases = known.length ? `(?<![\\p{L}\\p{N}_])(?:${known.map(escape).join('|')})(?![\\p{L}\\p{N}_])|` : '';
  const token = new RegExp(`[a-z][a-z0-9+.-]*://\\S+|[a-z0-9_]{2,}\\.[a-z0-9_]+|${phrases}[\\p{L}\\p{N}_]+`, 'giu');
  const lower = new Map(known.map((s) => [s.toLowerCase(), s]));
  return text.slice(0, 500).replace(token, (match) => {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(match)) return 'url';
    if (/^\d+(\.\d+)?$/.test(match)) return '#';
    const seen = lower.get(match.toLowerCase());
    if (seen !== undefined) return textPlaceholder(seen);
    if (isEntityId(match) || store().ids.has(match)) return entityPlaceholder(match);
    if (MESSAGE_WORDS.has(match.toLowerCase()) || ERROR_CODES.has(match)) return match;
    return textPlaceholder(match);
  });
}

/** An error, Home Assistant's `{ code, message }` or an Error, as redacted text. */
function errorMessage(err: unknown): string {
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
  const raw = err instanceof Error ? err.message : err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  return [ERROR_CODES.has(code) ? code : '', redactMessage(raw)].filter(Boolean).join(': ');
}

// ---- Recording ----

interface Track {
  started: number;
  requests: number;
  types: Set<string>;
}

const tracks = new WeakMap<object, Track>();

/** Records an error from `where` (a fixed label in the code), redacted. Never throws. */
export function debugError(where: string, err: unknown): void {
  try {
    push({ time: Date.now(), kind: 'error', where, message: errorMessage(err) });
  } catch {
    // The report is an aid; it must never break the card.
  }
}

/** The load input with its requests counted and timed; the input itself if anything goes wrong. */
export function debugStart(input: LoadInput): LoadInput {
  try {
    const original = input.hass;
    const track: Track = { started: performance.now(), requests: 0, types: new Set() };
    const hass = Object.create(original, {
      callWS: {
        value: <T>(msg: Record<string, unknown>): Promise<T> => {
          track.requests++;
          const type = /^[a-z0-9_/]+$/.test(String(msg.type)) ? String(msg.type) : 'other';
          track.types.add(type);
          return original.callWS<T>(msg).catch((err: unknown) => {
            debugError(`request ${type}`, err);
            throw err;
          });
        },
      },
    }) as HomeAssistant;
    const out = { ...input, hass };
    tracks.set(out, track);
    return out;
  } catch {
    return input;
  }
}

const rowCount = (series?: Pick<Series, 't'>) => series?.t.length ?? 0;

/** Records a finished load: per entity the rows per source, unit, device and state class, and any error. Never throws. */
export function debugLoaded(input: LoadInput, resolution: Resolution, entities: Map<string, EntityData>, buckets?: BucketData, attributes?: Map<string, Series>): void {
  try {
    const track = tracks.get(input);
    const ids = new Set([...entities.keys(), ...(buckets?.entities.keys() ?? [])]);
    const list: DebugEntity[] = [...ids].map((id) => {
      const data = entities.get(id);
      const attrs = input.hass.states[id]?.attributes ?? {};
      const rows: Record<string, number> = {};
      if (data?.raw.t.length) rows.history = data.raw.t.length;
      if (data?.stats?.t.length) rows.statistics = data.stats.t.length;
      const periods = rowCount(buckets?.entities.get(id)?.buckets);
      if (periods) rows.periods = periods;
      const unit = String(attrs.unit_of_measurement ?? data?.statisticsUnit ?? buckets?.entities.get(id)?.unit ?? '');
      const deviceClass = String(attrs.device_class ?? '');
      const stateClass = String(attrs.state_class ?? '');
      return {
        id: entityPlaceholder(id),
        rows,
        unit: unit ? (UNITS.has(unit) ? unit : textPlaceholder(unit)) : undefined,
        deviceClass: deviceClass ? (DEVICE_CLASSES.has(deviceClass) ? deviceClass : 'other') : undefined,
        stateClass: stateClass ? (STATE_CLASSES.has(stateClass) ? stateClass : 'other') : undefined,
        error: data?.error && /^[a-z_]+$/.test(data.error) ? data.error : undefined,
      };
    });
    for (const [key, series] of attributes ?? []) {
      const at = key.indexOf('|');
      list.push({ id: `${entityPlaceholder(key.slice(0, at))} attribute ${textPlaceholder(key.slice(at + 1))}`, rows: { attribute: rowCount(series) } });
    }
    push({
      time: Date.now(),
      kind: 'load',
      source: KEYWORDS.has(input.settings.source) ? input.settings.source : 'other',
      resolution,
      requests: track?.requests ?? 0,
      requestTypes: [...(track?.types ?? [])],
      ms: track ? Math.round(performance.now() - track.started) : 0,
      hours: Math.round(((input.window.end - input.window.start) / 3_600_000) * 100) / 100,
      entities: list,
    });
  } catch {
    // The report is an aid; it must never break a load.
  }
}

// ---- The report ----

/** Browser name and major version and the OS family, from a user agent; never the device model. */
export function browserSummary(ua: string): string {
  const major = (re: RegExp) => re.exec(ua)?.[1];
  const browsers: [string, RegExp][] = [
    ['Edge', /Edg(?:e|A|iOS)?\/(\d+)/],
    ['Opera', /OPR\/(\d+)/],
    ['Samsung Internet', /SamsungBrowser\/(\d+)/],
    ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
    ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
    ['Safari', /Version\/(\d+)[^ ]* (?:Mobile\/\S+ )?Safari\//],
  ];
  const found = browsers.find(([, re]) => re.test(ua));
  const browser = found ? `${found[0]} ${major(found[1])}` : /AppleWebKit\//.test(ua) ? 'WebKit' : 'unknown browser';
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(ua)
      ? 'iOS'
      : /CrOS/.test(ua)
        ? 'ChromeOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Macintosh|Mac OS X/.test(ua)
            ? 'macOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'unknown OS';
  return `${browser} on ${os}${/Home ?Assistant\//i.test(ua) ? ', Home Assistant app' : ''}`;
}

/** A zone as its offsets from UTC in January and July: what a clock-change bug needs, without the city in its name. */
export function zoneOffsets(zone: unknown): string {
  if (typeof zone !== 'string') return 'unknown';
  try {
    const format = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' });
    const year = new Date().getUTCFullYear();
    const at = (month: number) =>
      (format.formatToParts(new Date(Date.UTC(year, month, 15))).find((part) => part.type === 'timeZoneName')?.value ?? '').replace('GMT', 'UTC');
    const [january, july] = [at(0), at(6)];
    return january === july ? `${january} all year` : `${january} in January, ${july} in July`;
  } catch {
    return 'unknown';
  }
}

/** One decision of the seasonal effects, in fixed words only. */
export function debugEffects(decision: string): void {
  store().effects.set(decision, Date.now());
}

function entryLines(entry: DebugEntry): string[] {
  const at = new Date(entry.time).toISOString();
  if (entry.kind === 'error') return [`${at} error in ${entry.where}: ${entry.message}`];
  const head = `${at} load: data_source ${entry.source}, resolution ${entry.resolution}, ${entry.hours} h window, ${entry.requests} requests (${entry.requestTypes.join(', ') || 'none'}), ${entry.ms} ms`;
  return [
    head,
    ...entry.entities.map((e) => {
      const rows = Object.entries(e.rows).map(([source, n]) => `${source} ${n} rows`).join(', ') || 'no rows';
      const parts = [rows, e.unit && `unit ${e.unit}`, e.deviceClass && `device class ${e.deviceClass}`, e.stateClass && `state class ${e.stateClass}`, e.error && `error ${e.error}`];
      return `  ${e.id}: ${parts.filter(Boolean).join('; ')}`;
    }),
  ];
}

/** The report the editor shows and copies. */
export function buildDebugReport(options: { version: string; hass?: HomeAssistant; config?: unknown; userAgent?: string; deviceZone?: string; effects?: string }): string {
  const { hass } = options;
  const haVersion = hass?.config?.version;
  const lines = [
    'Chart Explorer Card debug report',
    `Card version: ${options.version}`,
    `Home Assistant version: ${typeof haVersion === 'string' && /^[0-9a-z.]+$/i.test(haVersion) ? haVersion : 'unknown'}`,
    `Browser: ${browserSummary(options.userAgent ?? '')}`,
    `Device time zone: ${zoneOffsets(options.deviceZone)}`,
    `Home Assistant time zone: ${hass?.config?.time_zone === options.deviceZone ? 'same as the device' : zoneOffsets(hass?.config?.time_zone)}`,
    `Effects: ${options.effects ?? 'unknown'}`,
    `Effects on this page: ${[...store().effects].map(([decision, time]) => `${decision} (${new Date(time).toISOString().slice(11, 19)})`).join('; ') || 'nothing yet'}`,
    '',
    'Card configuration (entity IDs and text replaced):',
    JSON.stringify(redactConfig(options.config ?? {}), null, 2),
    '',
  ];
  const entries = store().entries;
  lines.push(entries.length ? `Events on this page, oldest first (${entries.length}):` : 'No loads recorded on this page yet.');
  for (const entry of entries) lines.push(...entryLines(entry));
  return lines.join('\n');
}
