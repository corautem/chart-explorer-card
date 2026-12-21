import '../src/chart-explorer-card';
import type { CardConfigInput } from '../src/config';
import { englishStrings } from '../src/editor/schema';
import { EDITOR } from '../src/editor/strings';
import { addStrings, CARD } from '../src/localize';
import type { HomeAssistant } from '../src/ha-types';
import { addLoadEntities, addLoadListEntity, addLoadStateEntities, createHass, tickHass } from './fake-hass';

// Query parameters: theme=dark, width=390, delay=ms, fail=1, only=N, live=seconds, lang=en-US
const params = new URLSearchParams(location.search);
const dark = params.get('theme') === 'dark';
// lang=xx: every string of the card and the editor in brackets, so a check can find text that misses the translations.
if (params.get('lang') === 'xx') addStrings({ xx: Object.fromEntries(Object.entries({ ...CARD, ...EDITOR, ...englishStrings() }).map(([key, value]) => [key, `⟦${value}⟧`])) });
document.body.className = dark ? 'dark' : 'light';
if (params.get('width')) document.body.style.setProperty('--slot-width', `${params.get('width')}px`);

// A minimal ha-card, like Home Assistant's own.
customElements.define(
  'ha-card',
  class extends HTMLElement {
    constructor() {
      super();
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>:host{display:block;background:var(--ha-card-background,var(--card-background-color));
        border:1px solid var(--divider-color);border-radius:12px;color:var(--primary-text-color)}</style><slot></slot>`;
    }
  },
);

const ENTITIES = [
  { entity: 'sensor.demo_flow_temperature', name: 'Flow', fill: true },
  { entity: 'sensor.demo_return_temperature', name: 'Return' },
  { entity: 'sensor.demo_outdoor_temperature', name: 'Outdoor' },
  { entity: 'sensor.demo_heat_pump_power', name: 'Power' },
];

const CONFIGS: CardConfigInput[] = [
  { type: 'custom:chart-explorer-card', title: 'Heating', default_range: '24h', entities: ENTITIES },
  {
    type: 'custom:chart-explorer-card',
    title: 'Toolbar at the bottom',
    toolbar_position: 'bottom',
    default_range: 'this_week',
    entities: ENTITIES.slice(0, 3),
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Tooltip, animation, step lines',
    tooltip: true,
    lightweight: false,
    default_range: '6h',
    entities: [
      { entity: 'sensor.demo_heat_pump_power', name: 'Power', curve: 'step' },
      { entity: 'sensor.demo_no_statistics', name: 'No statistics' },
    ],
  },
];

CONFIGS.push(
  {
    type: 'custom:chart-explorer-card',
    title: 'Heat pump status',
    default_range: '24h',
    entities: [
      { entity: 'sensor.demo_flow_temperature', name: 'Flow' },
      { entity: 'binary_sensor.demo_heating', name: 'Heating', type: 'band' },
      { entity: 'sensor.demo_heat_pump_status', name: 'Status' },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'States only',
    default_range: '12h',
    entities: [
      { entity: 'sensor.demo_heat_pump_status', name: 'Status' },
      { entity: 'binary_sensor.demo_heating', name: 'Heating' },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Energy per day',
    chart_type: 'bar',
    default_range: 'this_week',
    entities: [
      { entity: 'sensor.demo_energy', name: 'Heat pump' },
      { entity: 'sensor.demo_hot_water_energy', name: 'Hot water' },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Power, stacked',
    chart_type: 'area',
    default_range: '6h',
    entities: [
      { entity: 'sensor.demo_house_power', name: 'House' },
      { entity: 'sensor.demo_heat_pump_power', name: 'Heat pump' },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Energy and status shares',
    chart_type: 'donut',
    default_range: 'today',
    entities: [
      { entity: 'sensor.demo_energy', name: 'Heat pump' },
      { entity: 'sensor.demo_hot_water_energy', name: 'Hot water' },
      { entity: 'sensor.demo_heat_pump_status', name: 'Status' },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Outdoor temperature by hour',
    chart_type: 'heatmap',
    default_range: '30d',
    entities: [{ entity: 'sensor.demo_outdoor_temperature', name: 'Outdoor' }],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Heat pump status by hour',
    chart_type: 'heatmap',
    default_range: '7d',
    entities: [{ entity: 'sensor.demo_heat_pump_status', name: 'Status' }],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Solar forecast',
    default_range: 'today',
    entities: [
      { entity: 'sensor.demo_solar_power', name: 'Solar power', color: '#f5a623' },
      {
        entity: 'sensor.demo_pv_forecast',
        color: '#9e9e9e',
        attribute: {
          name: 'detailedForecast',
          values: [
            { key: 'pv_estimate', name: 'Forecast', line_style: 'dashed' },
            { key: 'pv_estimate90', name: 'Forecast 90%', line_style: 'none', fill: 'pv_estimate10', show_in_header: false },
          ],
        },
      },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Solar forecast as areas',
    default_range: 'today',
    entities: [
      { entity: 'sensor.demo_solar_power', name: 'Solar power', color: '#f5a623' },
      {
        entity: 'sensor.demo_pv_forecast',
        color: '#9e9e9e',
        attribute: {
          name: 'detailedForecast',
          values: [
            { key: 'pv_estimate', name: 'Forecast', line_style: 'none', fill: 'zero', fill_opacity: 0.35 },
            { key: 'pv_estimate10', name: 'Forecast 10%', color: '#bdbdbd', line_style: 'none', fill: 'zero', fill_opacity: 0.35 },
          ],
        },
      },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Heat pump COP',
    chart_type: 'bar',
    period: 'day',
    default_range: 'this_week',
    entities: [
      { entity: 'sensor.demo_heat_pump_heat_space_heating', divide_by: 'sensor.demo_heat_pump_electricity_space_heating', name: 'Heating' },
      { entity: 'sensor.demo_heat_pump_heat_hot_water', divide_by: 'sensor.demo_heat_pump_electricity_hot_water', name: 'Hot water' },
      {
        entity: 'sensor.demo_heat_pump_heat_space_heating',
        add: ['sensor.demo_heat_pump_heat_hot_water'],
        divide_by: ['sensor.demo_heat_pump_electricity_space_heating', 'sensor.demo_heat_pump_electricity_hot_water'],
        name: 'Both',
      },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'COP so far today',
    default_range: 'today',
    entities: [
      {
        entity: 'sensor.demo_heat_pump_heat_space_heating',
        add: ['sensor.demo_heat_pump_heat_hot_water'],
        divide_by: ['sensor.demo_heat_pump_electricity_space_heating', 'sensor.demo_heat_pump_electricity_hot_water'],
        name: 'COP',
      },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Battery forecast',
    default_range: '-12h+60h',
    presets: ['today', 'tomorrow', '-12h+60h', '-36h+48h', 'today+48h'],
    entities: [
      { entity: 'sensor.demo_battery_stored_energy', name: 'Actual', curve: 'step' },
      {
        entity: 'planner.demo_battery_forecast',
        name: 'Forecast',
        attribute: { name: 'results', values: [{ key: 'value', name: 'Forecast', line_style: 'dashed' }] },
      },
      { entity: 'planner.demo_battery_forecast_8h_ago', name: '8 hours ago', time_shift: '-8h', line_style: 'dotted' },
    ],
  },
  {
    type: 'custom:chart-explorer-card',
    title: 'Energy rates',
    default_range: 'today+72h',
    entities: [
      { entity: 'planner.demo_import_rate', name: 'Import rate', curve: 'step', attribute: { name: 'rates', values: [{ key: 'value', name: 'Import rate' }] } },
      { entity: 'planner.demo_import_rate', name: 'Low threshold', attribute: 'threshold', curve: 'step', line_style: 'dashed' },
      { entity: 'sensor.demo_energy', name: 'Energy so far', show_in_chart: false },
    ],
  },
);

const perf = params.get('perf');
if (perf) {
  // Load check, one configuration for each perf=<name>. The first, perf=1, is eight sensors and a week of raw history (161,280 points).
  const sensors = (count: number, row: (n: number) => Record<string, unknown> = () => ({})) =>
    addLoadEntities(count).map((entity, i) => ({ entity, ...row(i + 1) }));
  const base = (n: number) => (n <= 4 ? 20 + n : 500 * n);
  const cases: Record<string, Partial<CardConfigInput>> = {
    '1': { default_range: '7d', data_source: 'history', entities: sensors(8) },
    average: { default_range: '7d', data_source: 'history', entities: sensors(8, () => ({ average_over: '1h' })) },
    range: { default_range: '30d', data_source: 'statistics', entities: sensors(8, () => ({ show_range: true })) },
    thresholds: {
      default_range: '7d',
      data_source: 'history',
      entities: sensors(8, (n) => ({
        color_thresholds: [
          { value: base(n) + 3, color: '#fb8c00' },
          { value: base(n) + 6, color: '#e53935' },
        ],
      })),
    },
    heatmap: { default_range: '30d', chart_type: 'heatmap', entities: sensors(1) },
    statistics: { default_range: '30d', data_source: 'statistics', entities: sensors(8) },
    timeline: { default_range: '7d', data_source: 'history', entities: addLoadStateEntities(3) },
    entities20: { default_range: '7d', data_source: 'history', entities: sensors(20) },
    attributes: {
      default_range: '7d',
      entities: [{ entity: addLoadListEntity(), attribute: { name: 'slots', values: [{ key: 'a' }, { key: 'b' }, { key: 'c' }] } }],
    },
  };
  CONFIGS.splice(0, CONFIGS.length, {
    type: 'custom:chart-explorer-card',
    title: 'Load check',
    lightweight: params.get('lightweight') !== '0',
    ...(cases[perf] ?? cases['1']),
  } as CardConfigInput);
}

const hassOptions = {
  delay: Number(params.get('delay') ?? 300),
  fail: params.get('fail') === '1',
  dark,
  language: params.get('lang') ?? 'en-GB',
};
let hass: HomeAssistant = createHass(hassOptions);
(window as unknown as { __wsLog: unknown[] }).__wsLog = [];

const only = params.get('only');
// set=<json>: merged into every card's config (and the editor's), so checks and pictures can show settings.
const extra = params.get('set');
if (extra) CONFIGS.forEach((config, i) => (CONFIGS[i] = { ...config, ...JSON.parse(extra) }));
const cards: (HTMLElement & { hass: HomeAssistant; setConfig(c: CardConfigInput): void })[] = [];
CONFIGS.forEach((config, index) => {
  if (only && Number(only) !== index + 1) return;
  const slot = document.createElement('div');
  slot.className = 'slot';
  const card = document.createElement('chart-explorer-card') as (typeof cards)[number];
  card.setConfig(config);
  card.hass = hass;
  slot.appendChild(card);
  document.getElementById('cards')?.appendChild(slot);
  cards.push(card);
});

const log = document.getElementById('log') as HTMLElement;
window.addEventListener('hass-more-info', (event) => {
  log.textContent = `more-info: ${(event as CustomEvent<{ entityId: string }>).detail.entityId}`;
});

// Editor mode: the visual editor beside the first card, with the saved YAML below.
if (params.get('editor')) {
  await import('./ha-stubs');
  await import('../src/editor/editor');
  const cardClass = customElements.get('chart-explorer-card') as unknown as {
    getConfigElement(): Promise<HTMLElement & { hass: HomeAssistant; setConfig(c: CardConfigInput): void }>;
  };
  const editor = await cardClass.getConfigElement();
  editor.hass = hass;
  editor.setConfig(CONFIGS[(Number(only) || 1) - 1]);
  editor.style.cssText = 'display:block;width:480px;padding:12px;border:1px solid var(--divider-color);border-radius:12px;background:var(--card-background-color)';
  const saved = document.createElement('pre');
  saved.id = 'saved-config';
  saved.style.cssText = 'font-size:11px;white-space:pre-wrap';
  // The starting config, so checks can compare against it before any change.
  saved.textContent = JSON.stringify(CONFIGS[(Number(only) || 1) - 1], null, 2);
  // Home Assistant marks the card in the edit dialog the same way.
  if (cards[0]) (cards[0] as unknown as { preview: boolean }).preview = true;
  editor.addEventListener('config-changed', (event) => {
    const config = (event as CustomEvent<{ config: CardConfigInput }>).detail.config;
    cards[0]?.setConfig(config);
    saved.textContent = JSON.stringify(config, null, 2);
  });
  const container = document.getElementById('cards') as HTMLElement;
  container.style.flexDirection = 'row';
  container.style.alignItems = 'flex-start';
  container.prepend(editor);
  document.body.append(saved);
}

const live = Number(params.get('live') ?? 5);
if (live > 0) {
  setInterval(() => {
    hass = tickHass(hass);
    for (const card of cards) card.hass = hass;
  }, live * 1000);
}
