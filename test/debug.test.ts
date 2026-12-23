import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEBUG_LIMIT,
  browserSummary,
  buildDebugReport,
  debugEntries,
  debugError,
  debugLoaded,
  debugStart,
  redactConfig,
  redactMessage,
  resetDebug,
} from '../src/debug';
import type { LoadInput } from '../src/data/loader';
import { MetaCache } from '../src/data/loader';
import type { EntityData } from '../src/data/types';
import type { HomeAssistant } from '../src/ha-types';

// Node has no CSS.supports; a stand-in that knows a few colour names, as the browser would.
Object.assign(globalThis, { CSS: { supports: (_property: string, value: string) => ['red', 'blue', 'green', 'orange'].includes(value) } });

// Made-up IDs and text; none of these may reach the report.
const SECRETS = [
  'sensor.demo_zebra_power',
  'binary_sensor.demo_okapi_door',
  'sensor.demo_tapir_status',
  'demo_',
  'Narwhal',
  'Zebra',
  'Okapi',
  'Tapir',
  'quokkaForecast',
  'wombat_estimate',
  'quagga_mode',
  'Quagga',
  'zorks',
  'numbat',
  'Wallaby',
];

const CONFIG = {
  type: 'custom:chart-explorer-card',
  title: 'Narwhal card',
  chart_type: 'line',
  default_range: '-12h+60h',
  quick_ranges: ['1h', '24h', 'today'],
  csv_separator: ';',
  y_axes: [{ id: 'unit:kW', scale: 'log' }],
  reference_lines: [{ value: 3, name: 'Numbat limit', color: '#ff0000' }],
  visibility: [{ condition: 'state', entity: 'binary_sensor.demo_okapi_door', state: 'quagga_mode' }],
  entities: [
    'binary_sensor.demo_okapi_door',
    { entity: 'sensor.demo_zebra_power', name: 'Zebra power', unit: 'zorks', time_shift: '-8h', color_thresholds: [{ value: 2, color: 'red' }] },
    {
      entity: 'sensor.demo_tapir_status',
      name: 'Tapir status',
      type: 'timeline',
      state_colors: { quagga_mode: '#00ff00', Okapi: 'blue', 'Gnu*': 'red' },
      state_names: { quagga_mode: 'Wallaby time' },
      on_states: ['quagga_mode'],
    },
    {
      entity: 'sensor.demo_zebra_power',
      attribute: { name: 'quokkaForecast', values: [{ key: 'wombat_estimate', name: 'Quagga estimate', fill: 'zero' }] },
      divide_by: ['sensor.demo_tapir_status'],
    },
  ],
};

const leaks = (text: string) => SECRETS.filter((s) => text.toLowerCase().includes(s.toLowerCase()));

function fakeHass(fail = false): HomeAssistant {
  return {
    states: {
      'sensor.demo_zebra_power': {
        entity_id: 'sensor.demo_zebra_power',
        state: '1',
        attributes: { unit_of_measurement: 'kW', device_class: 'power', state_class: 'measurement', friendly_name: 'Zebra power' },
        last_changed: '',
        last_updated: '',
      },
    },
    locale: { language: 'en-GB' },
    config: { version: '2026.12.0', time_zone: 'Europe/London' },
    callWS: <T,>(msg: Record<string, unknown>) =>
      fail ? Promise.reject({ code: 'not_found', message: `Entity sensor.demo_zebra_power has no attribute quokkaForecast (${String(msg.type)})` }) : Promise.resolve({} as T),
    connection: { subscribeMessage: () => Promise.resolve(() => undefined) },
  };
}

function input(hass: HomeAssistant): LoadInput {
  return {
    hass,
    entityIds: ['sensor.demo_zebra_power'],
    window: { start: 0, end: 24 * 3_600_000 },
    now: 24 * 3_600_000,
    settings: { source: 'auto', rawMaxHours: 72, fiveMinuteMaxDays: 10, hourlyMaxDays: 365 },
    meta: new MetaCache(),
  };
}

const entity = (id: string, n: number): EntityData => ({
  entityId: id,
  raw: { t: Array.from({ length: n }, (_, i) => i), v: Array.from({ length: n }, () => 1) },
  meanType: true,
});

describe('debug report', () => {
  beforeEach(() => resetDebug());

  it('keeps option keys, numbers and fixed values, and replaces IDs, names, attribute names and state names', () => {
    const out = redactConfig(CONFIG) as typeof CONFIG;
    const text = JSON.stringify(out);
    expect(leaks(text)).toEqual([]);
    expect(out.type).toBe('custom:chart-explorer-card');
    expect(out.chart_type).toBe('line');
    expect(out.default_range).toBe('-12h+60h');
    expect(out.quick_ranges).toEqual(['1h', '24h', 'today']);
    expect(out.csv_separator).toBe(';');
    expect(out.y_axes).toEqual([{ id: 'unit:kW', scale: 'log' }]);
    expect(out.reference_lines[0]).toMatchObject({ value: 3, color: '#ff0000' });
    // The same entity gets the same placeholder everywhere.
    expect(out.entities[0]).toBe('binary_sensor.e1');
    const zebra = out.entities[1] as Record<string, unknown>;
    expect(zebra).toMatchObject({ entity: 'sensor.e2', time_shift: '-8h', color_thresholds: [{ value: 2, color: 'red' }] });
    expect(zebra.unit).toMatch(/^text\d+$/);
    expect((out.entities[3] as Record<string, unknown>).entity).toBe('sensor.e2');
    const tapir = out.entities[2] as { state_colors: Record<string, string>; state_names: Record<string, string>; on_states: string[] };
    expect(Object.values(tapir.state_colors)).toEqual(['#00ff00', 'blue', 'red']);
    // A key with * keeps the *, with its text replaced.
    expect(Object.keys(tapir.state_colors)[2]).toMatch(/^text\d+\*$/);
    expect(tapir.on_states[0]).toBe(Object.keys(tapir.state_colors)[0]);
    // A state's own name is text the user typed, like the state itself.
    expect(Object.keys(tapir.state_names)).toEqual([tapir.on_states[0]]);
    expect(Object.values(tapir.state_names)[0]).toMatch(/^text\d+$/);
    expect(out.visibility[0].condition).toBe('state');
  });

  it('replaces unknown keys too', () => {
    expect(JSON.stringify(redactConfig({ numbat_option: 1, entities: [{ entity: 'sensor.demo_x', Zebra: true }] }))).not.toMatch(/numbat|Zebra|demo_/);
  });

  it('passes error messages through the same replacement', () => {
    redactConfig(CONFIG);
    const message = redactMessage('Unable to load Zebra power from sensor.demo_zebra_power: attribute quokkaForecast not found at https://numbat.example/api, code 404');
    expect(leaks(message)).toEqual([]);
    expect(message).toContain('sensor.e2');
    expect(message).toContain('not found');
    expect(message).toContain('code #');
    expect(message).not.toContain('example');
    // A known word that is also an entity ID's domain leaves the ID whole.
    redactConfig({ title: 'Sensor' });
    expect(redactMessage('sensor.demo_zebra_power and Sensor')).toMatch(/^sensor\.e2 and text\d+$/);
  });

  it('replaces numbers, addresses, host names and typed text that look like fixed values', () => {
    const message = redactMessage('Unable to connect to 203.0.113.7:8124 at quokka01.lan, invalid state 23.5 for sensor.demo_zebra_power, mail numbat.wombat@example.com');
    expect(message).not.toMatch(/203|113|8124|23\.5|quokka|lan\b|numbat|wombat|example/);
    expect(message).toMatch(/sensor\.e\d+/);
    expect(message).toContain('to #.#:# at');
    const out = redactConfig({ title: 'numbat.wombat', entities: [{ entity: 'sensor.demo_x', name: '07700900123', color: 'quokka' }, { entity: 'plant.demo_fern', name: 7700900124 }] }) as { title: string; entities: Record<string, string>[] };
    expect(JSON.stringify(out)).not.toMatch(/numbat|wombat|07700900123|7700900124|quokka|fern/);
    // An entity from a domain not listed keeps one placeholder in the config and in messages.
    expect(out.entities[1].entity).toMatch(/^entity\.e\d+$/);
    expect(redactMessage('plant.demo_fern failed')).toBe(`${out.entities[1].entity} failed`);
    expect(out.title).toMatch(/^text\d+$/);
    expect(out.entities[0].entity).toMatch(/^sensor\.e\d+$/);
  });

  it('records each load with its requests, rows, unit and classes, and its errors redacted', async () => {
    const tracked = debugStart(input(fakeHass()));
    await tracked.hass.callWS({ type: 'recorder/statistics_during_period' });
    await tracked.hass.callWS({ type: 'history/history_during_period' });
    expect(tracked.hass.states['sensor.demo_zebra_power']?.state).toBe('1');
    debugLoaded(tracked, 'raw', new Map([['sensor.demo_zebra_power', entity('sensor.demo_zebra_power', 5)]]), undefined, new Map([['sensor.demo_zebra_power|quokkaForecast', { t: [1, 2], v: [1, 2] }]]));
    const failing = debugStart(input(fakeHass(true)));
    await expect(failing.hass.callWS({ type: 'history/history_during_period' })).rejects.toMatchObject({ code: 'not_found' });
    debugError('load', new Error('No data for Okapi'));
    const [load, request, error] = debugEntries();
    expect(load).toMatchObject({ kind: 'load', source: 'auto', resolution: 'raw', requests: 2, hours: 24 });
    expect(load.kind === 'load' && load.entities[0]).toMatchObject({ rows: { history: 5 }, unit: 'kW', deviceClass: 'power', stateClass: 'measurement' });
    expect(request).toMatchObject({ kind: 'error', where: 'request history/history_during_period' });
    expect(error).toMatchObject({ kind: 'error', where: 'load' });
    const report = buildDebugReport({
      version: '0.9.3',
      hass: fakeHass(),
      config: CONFIG,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      deviceZone: 'Europe/London',
    });
    expect(leaks(report)).toEqual([]);
    expect(report).toContain('Card version: 0.9.3');
    expect(report).toContain('Home Assistant version: 2026.12.0');
    expect(report).toContain('Browser: Chrome 131 on Windows');
    // Offsets only: a zone's name carries a city.
    expect(report).toContain('Device time zone: UTC+00:00 in January, UTC+01:00 in July');
    expect(report).toContain('Home Assistant time zone: same as the device');
    expect(report).not.toMatch(/time zone: [A-Za-z]+\//);
    expect(report).toContain('Effects: unknown');
    expect(report).toContain('Effects on this page: nothing yet');
    expect(report).toMatch(/load: data_source auto, resolution raw, 24 h window, 2 requests/);
    expect(report).toMatch(/sensor\.e\d+: history 5 rows; unit kW; device class power; state class measurement/);
  });

  it('leaves a load alone when the input cannot be wrapped', () => {
    const odd = { ...input(fakeHass()), hass: 5 } as unknown as LoadInput;
    expect(debugStart(odd)).toBe(odd);
    expect(() => debugLoaded(odd, 'raw', new Map())).not.toThrow();
  });

  it('keeps only the last entries', () => {
    for (let i = 0; i < DEBUG_LIMIT + 25; i++) debugError(`where ${i}`, 'failed');
    const entries = debugEntries();
    expect(entries).toHaveLength(DEBUG_LIMIT);
    expect(entries[0]).toMatchObject({ where: 'where 25' });
    expect(entries[DEBUG_LIMIT - 1]).toMatchObject({ where: `where ${DEBUG_LIMIT + 24}` });
  });

  it('shares the buffer between two copies of the module, as the card and editor bundles are', async () => {
    debugError('load', 'failed');
    vi.resetModules();
    const other = await import('../src/debug');
    expect(other.debugEntries()).toHaveLength(1);
  });

  it('reduces a user agent to browser, major version and OS family', () => {
    const cases: [string, string][] = [
      // Home Assistant's Android app: a WebView with Version/4.0 and the phone model.
      [
        'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0.6668.100 Mobile Safari/537.36 Home Assistant/2024.9.4-12345 (Android 14; Pixel 8 Pro)',
        'Chrome 129 on Android, Home Assistant app',
      ],
      // Home Assistant's iOS app: no Version/.
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Home Assistant/2024.8 (io.robbie.HomeAssistant; build:2024.123; iOS 17.6.0)',
        'WebKit on iOS, Home Assistant app',
      ],
      ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', 'Safari 18 on macOS'],
      ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', 'Safari 18 on iOS'],
      ['Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', 'Firefox 133 on Linux'],
      ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70', 'Edge 131 on Windows'],
      ['Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36', 'Samsung Internet 26 on Android'],
      ['', 'unknown browser on unknown OS'],
    ];
    for (const [ua, want] of cases) expect(browserSummary(ua)).toBe(want);
    expect(browserSummary(cases[0][0])).not.toMatch(/Pixel|Build/);
  });
});
