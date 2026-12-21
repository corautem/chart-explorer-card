import { describe, expect, it } from 'vitest';
import { normalizeConfig, unknownKeys } from '../src/config';
import { rangeItemId } from '../src/time/range';

describe('configuration', () => {
  it('fills in the defaults', () => {
    const c = normalizeConfig({ type: 'custom:chart-explorer-card', entities: ['sensor.a'] });
    expect(c.defaultRange).toEqual({ kind: 'rolling', quick: { id: '24h', amount: 24, unit: 'h' } });
    expect(c.quickRanges.map(rangeItemId)).toEqual(['1h', '6h', '12h', '24h', '7d', '30d', '1y']);
    expect(c.presets).toHaveLength(9);
    expect(c.fadedOpacity).toBe(0.1);
    expect(c.fadeRescale).toBe(false);
    expect(c.lightweight).toBe(true);
    expect(c.animation).toBe(false);
    expect(c.tooltip).toBe(false);
    expect(c.toolbarPosition).toBe('top');
    expect(c.valuesPlacement).toBe('above');
    expect(c.nameAlign).toBe('left');
    expect(c.valuePosition).toBe('above');
    expect(c.valuesColor).toBe('value');
    expect(c.valueSize).toBe(22);
    expect(c.nameSize).toBe(12);
    expect(c.yPadding).toEqual({ top: 0.05, bottom: 0.05 });
    expect(c.xPadding).toEqual({ left: undefined, right: undefined });
    expect(c.valuesAlign).toBe('left');
    expect(c.valuesGap).toBe(18);
    expect(c.showNames).toBe(true);
    expect(c.showRangeLabel).toBe(true);
    expect(c.toolbar).toEqual({ arrows: true, now: true, reset: true, quickRanges: true, presets: true, download: true });
    expect(c.dragAction).toBe('pan');
    expect(c.xAxis).toEqual({ show: true, labelSize: 11, grid: 'none' });
    expect(c.yAxis).toEqual({ show: true, labelSize: 11, units: undefined, zero: false, grid: 'dashed' });
    expect(c.csv).toEqual({ separator: ',', decimal: '.', fill: 'blank' });
    expect(c.entities[0]).toMatchObject({ entity: 'sensor.a', curve: 'smooth', width: 2, showInHeader: true, showUnit: true, showName: true });
  });

  it('keeps y_axis_units unset apart from false, for the card to decide by the number of scales', () => {
    expect(normalizeConfig({ entities: ['sensor.a'] }).yAxis.units).toBeUndefined();
    expect(normalizeConfig({ entities: ['sensor.a'], y_axis_units: false }).yAxis.units).toBe(false);
    expect(normalizeConfig({ entities: ['sensor.a'], y_axis_units: true }).yAxis.units).toBe(true);
  });

  it('turns animation on when lightweight mode is off, unless set', () => {
    expect(normalizeConfig({ entities: ['sensor.a'], lightweight: false }).animation).toBe(true);
    expect(normalizeConfig({ entities: ['sensor.a'], lightweight: false, animation: false }).animation).toBe(false);
    expect(normalizeConfig({ entities: ['sensor.a'], animation: true }).animation).toBe(true);
  });

  it('accepts presets as the default range and custom quick ranges', () => {
    const c = normalizeConfig({ entities: ['sensor.a'], default_range: 'this_week', quick_ranges: ['2h', '3mo'] });
    expect(c.defaultRange).toEqual({ kind: 'calendar', unit: 'week', offset: 0 });
    expect(c.quickRanges.map(rangeItemId)).toEqual(['2h', '3mo']);
  });

  it('lets toolbar buttons and menu entries mix lengths and presets', () => {
    const c = normalizeConfig({ entities: ['sensor.a'], quick_ranges: ['45m', 'today'], presets: ['6d', 'last_week'] });
    expect(c.quickRanges).toEqual([
      { kind: 'length', quick: { id: '45m', amount: 45, unit: 'm' } },
      { kind: 'preset', id: 'today' },
    ]);
    expect(c.presets.map(rangeItemId)).toEqual(['6d', 'last_week']);
    expect(normalizeConfig({ entities: ['sensor.a'], presets: [] }).presets).toEqual([]);
  });

  it('reads the space at the sides of the time axis as a share or a length', () => {
    const right = (value: string | number) => normalizeConfig({ entities: ['sensor.a'], x_padding_right: value }).xPadding.right;
    expect(right('5%')).toEqual({ percent: 5 });
    expect(right(10)).toEqual({ percent: 10 });
    expect(right('30m')).toEqual({ ms: 30 * 60_000 });
    expect(right('none')).toBeUndefined();
    expect(() => right('soon')).toThrow(/x_padding_right/);
    // now_offset is the older name for the space after the end.
    expect(normalizeConfig({ entities: ['sensor.a'], now_offset: '5%' }).xPadding.right).toEqual({ percent: 5 });
  });

  it('reads the space above and below the values; 0 ends the scale at the value', () => {
    const c = normalizeConfig({ entities: ['sensor.a'], y_padding_top: 0, y_padding_bottom: '20%' });
    expect(c.yPadding).toEqual({ top: 0, bottom: 0.2 });
    expect(() => normalizeConfig({ entities: ['sensor.a'], y_padding_top: -1 })).toThrow(/y_padding_top/);
  });

  it('reads a card-wide statistic for long windows', () => {
    expect(normalizeConfig({ entities: ['sensor.a'] }).statistic).toBeUndefined();
    expect(normalizeConfig({ entities: ['sensor.a'], statistic: 'max' }).statistic).toBe('max');
    expect(() => normalizeConfig({ entities: ['sensor.a'], statistic: 'state' as never })).toThrow(/statistic/);
  });

  it('reads grid lines per axis, with grid_style as the older name for horizontal lines', () => {
    const c = normalizeConfig({ entities: ['sensor.a'], x_axis_grid: 'solid', grid_style: 'none' });
    expect(c.xAxis.grid).toBe('solid');
    expect(c.yAxis.grid).toBe('none');
    expect(normalizeConfig({ entities: ['sensor.a'], grid_style: 'none', y_axis_grid: 'dashed' }).yAxis.grid).toBe('dashed');
  });

  it('ignores a fixed range whose maximum is not above its minimum', () => {
    const ok = normalizeConfig({ entities: ['sensor.a'], y_axes: [{ id: 'left', min: 0, max: 60 }] });
    expect(ok.yAxes.left).toEqual({ min: 0, max: 60 });
    const upsideDown = normalizeConfig({ entities: ['sensor.a'], y_axes: [{ id: 'left', min: 60, max: 10 }] });
    expect(upsideDown.yAxes.left).toEqual({});
  });

  it('reads a side per scale, and refuses an unknown side', () => {
    const c = normalizeConfig({ entities: ['sensor.a'], y_axes: [{ id: 'unit:W', side: 'right' }, { id: 'left', side: 'none', min: 60, max: 10 }] });
    expect(c.yAxes['unit:W']).toEqual({ side: 'right' });
    expect(c.yAxes.left).toEqual({ side: 'none' });
    expect(() => normalizeConfig({ entities: ['sensor.a'], y_axes: [{ id: 'left', side: 'top' as 'left' }] })).toThrow('side');
  });

  it('accepts a toolbar that is off and values below the chart', () => {
    const c = normalizeConfig({ entities: ['sensor.a'], toolbar_position: 'off', values_placement: 'below', name_align: 'center' });
    expect([c.toolbarPosition, c.valuesPlacement, c.nameAlign]).toEqual(['off', 'below', 'center']);
  });

  it('reads line types', () => {
    const c = normalizeConfig({ entities: [{ entity: 'sensor.a', line_style: 'dotted' }, 'sensor.b'] });
    expect(c.entities.map((e) => e.lineStyle)).toEqual(['dotted', undefined]);
    expect(() => normalizeConfig({ entities: [{ entity: 'sensor.a', line_style: 'wavy' as never }] })).toThrow(/line_style/);
  });

  it('gives each row a unique key so an entity can appear twice', () => {
    const c = normalizeConfig({ entities: ['sensor.a', { entity: 'sensor.a', name: 'Again' }] });
    expect(c.entities.map((e) => e.key)).toEqual(['0:sensor.a', '1:sensor.a']);
  });

  it('explains mistakes', () => {
    expect(() => normalizeConfig({})).toThrow(/at least one entity/);
    expect(() => normalizeConfig({ entities: ['not an id'] })).toThrow(/entity ID/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], quick_ranges: ['5x'] })).toThrow(/quick_ranges/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], presets: ['someday'] })).toThrow(/presets/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], default_range: 'soon' })).toThrow(/default_range/);
    expect(() => normalizeConfig({ entities: [{ entity: 'sensor.a', curve: 'wiggly' as never }] })).toThrow(/curve/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], csv_separator: ';;' })).toThrow(/csv_separator/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], toolbar_position: 'left' as never })).toThrow(/toolbar_position/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], value_position: 'middle' as never })).toThrow(/value_position/);
    expect(normalizeConfig({ entities: ['sensor.a'], values_color: 'bar_bottom' }).valuesColor).toBe('bar_bottom');
    expect(() => normalizeConfig({ entities: ['sensor.a'], values_color: 'bar_left' as never })).toThrow(/values_color/);
  });

  it('reads "tab" as a tab separator and clamps the faded opacity', () => {
    const c = normalizeConfig({ entities: ['sensor.a'], csv_separator: 'tab', faded_opacity: 3 });
    expect(c.csv.separator).toBe('\t');
    expect(c.fadedOpacity).toBe(1);
  });
});

describe('card line width', () => {
  const widths = (c: ReturnType<typeof normalizeConfig>) => c.entities.map((e) => e.width);

  it('is the width of every entity without its own', () => {
    expect(widths(normalizeConfig({ line_width: 3, entities: ['sensor.demo_a', { entity: 'sensor.demo_b', width: 1 }] }))).toEqual([3, 1]);
  });

  it('reaches list values through their entity', () => {
    const forecast = { entity: 'sensor.demo_forecast', attribute: { name: 'forecast', values: [{ key: 'a' }, { key: 'b', width: 4 }] } };
    expect(widths(normalizeConfig({ line_width: 3, entities: [forecast] }))).toEqual([3, 4]);
    expect(widths(normalizeConfig({ line_width: 3, entities: [{ ...forecast, width: 1 }] }))).toEqual([1, 4]);
  });

  it('reaches list values whose width or curve is left empty', () => {
    const forecast = (value: object) => ({ entity: 'sensor.demo_forecast', attribute: { name: 'forecast', values: [{ key: 'a', ...value }] } });
    expect(widths(normalizeConfig({ line_width: 3, entities: [forecast({ width: null })] }))).toEqual([3]);
    expect(widths(normalizeConfig({ entities: [{ ...forecast({ width: '' }), width: 1 }] }))).toEqual([1]);
    expect(normalizeConfig({ entities: [{ ...forecast({ curve: null }), curve: 'step' }] }).entities[0].curve).toBe('step');
  });

  it('must be above 0 and stays 2 when unset', () => {
    expect(() => normalizeConfig({ line_width: 0, entities: ['sensor.demo_a'] })).toThrow('line_width must be greater than 0.');
    expect(widths(normalizeConfig({ entities: ['sensor.demo_a', 'sensor.demo_b'] }))).toEqual([2, 2]);
  });
});

describe('corner radius', () => {
  it('reads corner_radius: 20 by default, clamped to 0-20, 20 for anything not a number', () => {
    const radius = (value: unknown) => normalizeConfig({ entities: ['sensor.a'], corner_radius: value }).cornerRadius;
    expect(radius(undefined)).toBe(20);
    expect(radius(0)).toBe(0);
    expect(radius(20)).toBe(20);
    expect(radius(-5)).toBe(0);
    expect(radius(40)).toBe(20);
    expect(radius('x')).toBe(20);
  });
});

describe('toolbar and chosen-button settings', () => {
  const read = (extra: Record<string, unknown>) => normalizeConfig({ entities: ['sensor.a'], ...extra });
  it('keeps the capsule, in the theme colours, by default', () => {
    const c = read({});
    expect(c.toolbarBackground).toBe(true);
    expect(c.toolbarColor).toBeUndefined();
  });
  it('reads the switch and takes a colour as text or as the picker writes it', () => {
    expect(read({ toolbar_background: false }).toolbarBackground).toBe(false);
    expect(read({ toolbar_color: '#123456' }).toolbarColor).toBe('#123456');
    expect(read({ toolbar_color: [255, 128, 0] }).toolbarColor).toBe('rgb(255, 128, 0)');
  });
  it('rejects a switch that is not true or false, and drops a colour it cannot read', () => {
    expect(() => read({ toolbar_background: 'no' })).toThrow('toolbar_background must be true or false.');
    expect(read({ toolbar_color: 42 }).toolbarColor).toBeUndefined();
    expect(read({ toolbar_color: '  ' }).toolbarColor).toBeUndefined();
  });
  it('ignores the removed selection_outline and selection_color keys', () => {
    const c = read({ selection_outline: 1, selection_color: [1, 2] });
    expect(c).not.toHaveProperty('selectionOutline');
    expect(c).not.toHaveProperty('selectionColor');
  });
});

describe('value tap and hold actions', () => {
  const read = (extra: Record<string, unknown>) => normalizeConfig({ entities: ['sensor.a'], ...extra });
  it('defaults to more-info on a tap and line focus on a long tap', () => {
    expect(read({}).valueTapAction).toBe('more_info');
    expect(read({}).valueHoldAction).toBe('line_focus');
  });
  it('reads none and the swapped actions', () => {
    expect(read({ value_tap_action: 'none' }).valueTapAction).toBe('none');
    expect(read({ value_tap_action: 'line_focus', value_hold_action: 'more_info' })).toMatchObject({ valueTapAction: 'line_focus', valueHoldAction: 'more_info' });
  });
  it('throws on an unknown action', () => {
    expect(() => read({ value_tap_action: 'open' })).toThrow();
    expect(() => read({ value_hold_action: 1 })).toThrow();
  });
});

describe('unknownKeys', () => {
  it('names misspelt options at the top, in entities and in y_axes entries', () => {
    const raw = {
      type: 'custom:chart-explorer-card',
      titel: 'Demo',
      entities: ['sensor.demo_power', { entity: 'sensor.demo_flow', colour: 'red', color: 'blue' }],
      y_axes: [{ id: 'left', max: 5, color: 'red' }],
    };
    expect(unknownKeys(raw)).toEqual(['titel', 'entities[1].colour', 'y_axes[0].color']);
  });
  it('is empty for a config that only uses options in docs/options.md', () => {
    expect(unknownKeys({ type: 'custom:chart-explorer-card', view_layout: {}, line_width: 2, unused_presets: ['45m'], entities: [{ entity: 'sensor.demo_power', time_shift: '1d' }], y_axes: [{ id: 'left', min: 0, side: 'right', scale: 'log' }], reference_lines: [{ value: 21, name: 'Target', color: '#e53935', line_style: 'dashed', y_axis: 'left' }] })).toEqual([]);
    expect(unknownKeys({ entities: [{ entity: 'sensor.demo_temperature', show_range: true, average_over: '1h', show_extrema: true }] })).toEqual([]);
    expect(unknownKeys({ entities: [], reference_lines: [{ value: 21, colour: 'red' }] })).toEqual(['reference_lines[0].colour']);
    expect(unknownKeys({ entities: [{ entity: 'sensor.demo_temperature', color_thresholds: [{ value: 20, color: 'red' }, { value: 25, colour: 'orange' }] }] })).toEqual(['entities[0].color_thresholds[1].colour']);
    expect(unknownKeys({ entities: [{ entity: 'sensor.demo_temperature', color_thresholds: [{ value: 20, color: 'red' }], color_thresholds_blend: 50 }] })).toEqual([]);
    expect(unknownKeys(null)).toEqual([]);
  });
});

describe('color_thresholds', () => {
  const row = (color_thresholds: unknown) => normalizeConfig({ entities: [{ entity: 'sensor.demo_temperature', color_thresholds }] } as never).entities[0];
  it('is off unless set', () => {
    expect(row(undefined).colorThresholds).toBeUndefined();
    expect(row([]).colorThresholds).toBeUndefined();
  });
  it('reads value and colour and sorts by value', () => {
    expect(row([{ value: 25, color: 'orange' }, { value: '20', color: ' #e53935 ' }]).colorThresholds).toEqual([
      { value: 20, color: '#e53935' },
      { value: 25, color: 'orange' },
    ]);
  });
  it('names what is wrong with an entry', () => {
    expect(() => row('red')).toThrow('Entity 1 color_thresholds must be a list');
    expect(() => row([20])).toThrow('Entity 1 color_thresholds entry 1');
    expect(() => row([{ value: 1, color: 'red' }, { color: 'red' }])).toThrow(/entry 2 value must be a number/);
    expect(() => row([{ value: 'hot', color: 'red' }])).toThrow(/entry 1 value must be a number/);
    expect(() => row([{ value: 1 }])).toThrow(/entry 1 color must be a CSS colour/);
    expect(() => row([{ value: 1, color: 5 }])).toThrow(/entry 1 color must be a CSS colour/);
  });
});

describe('color_thresholds_blend', () => {
  const row = (color_thresholds_blend: unknown) => normalizeConfig({ entities: [{ entity: 'sensor.demo_temperature', color_thresholds_blend }] } as never).entities[0];
  it('is off unless set, and 0 is off', () => {
    expect(row(undefined).colorThresholdsBlend).toBeUndefined();
    expect(row(0).colorThresholdsBlend).toBeUndefined();
  });
  it('reads 0 to 100', () => {
    expect(row(50).colorThresholdsBlend).toBe(50);
    expect(row(100).colorThresholdsBlend).toBe(100);
    expect(row(12.5).colorThresholdsBlend).toBe(12.5);
  });
  it('names a value outside 0 to 100 or not a number', () => {
    for (const bad of [-1, 101, 'half', {}]) {
      expect(() => row(bad), String(bad)).toThrow('Entity 1 color_thresholds_blend must be');
    }
    expect(() => row(-1)).toThrow('from 0 to 100');
  });
});

describe('y_axes scale', () => {
  const axes = (y_axes: unknown, extra: object = {}) => normalizeConfig({ entities: ['sensor.a'], y_axes, ...extra } as never);

  it('is linear unless set, and log is read per scale', () => {
    expect(axes([{ id: 'left' }]).yAxes.left.scale).toBeUndefined();
    expect(axes([{ id: 'left', scale: 'linear' }]).yAxes.left.scale).toBeUndefined();
    expect(axes([{ id: 'left', scale: 'log' }]).yAxes.left.scale).toBe('log');
    expect(() => axes([{ id: 'left', scale: 'sqrt' }])).toThrow('scale');
  });

  it('refuses stacked bars and stacked areas on a log scale, in plain words', () => {
    const log = [{ id: 'left', scale: 'log' }];
    expect(() => axes(log, { stacked: true })).toThrow(/log/);
    expect(() => axes(log, { chart_type: 'area' })).toThrow(/log/);
    expect(axes([{ id: 'left' }], { stacked: true }).stacked).toBe(true);
    expect(axes([{ id: 'left' }], { compare: true }).compare).toBe(true);
    expect(axes([{ id: 'left' }]).compare).toBe(false);
  });
});

describe('show_extrema', () => {
  const row = (e: object) => normalizeConfig({ entities: [{ entity: 'sensor.demo_power', ...e }] } as never).entities[0];
  it('is off unless set', () => {
    expect(row({}).showExtrema).toBe(false);
    expect(row({ show_extrema: true }).showExtrema).toBe(true);
    expect(() => row({ show_extrema: 'yes' })).toThrow('show_extrema');
  });
});

describe('show_range', () => {
  const row = (extra: object) => normalizeConfig({ type: 'custom:chart-explorer-card', entities: [{ entity: 'sensor.demo_temperature', ...extra }] }).entities[0];

  it('is off unless set', () => {
    expect(row({}).showRange).toBe(false);
    expect(row({ show_range: true }).showRange).toBe(true);
    expect(() => row({ show_range: 'yes' })).toThrow('show_range');
  });
});

describe('reference lines', () => {
  const base = { type: 'custom:chart-explorer-card', entities: ['sensor.demo_power'] };
  const lines = (reference_lines: unknown) => normalizeConfig({ ...base, reference_lines }).referenceLines;

  it('are off unless set', () => {
    expect(normalizeConfig(base).referenceLines).toEqual([]);
  });

  it('read value, name, colour, line type and scale, with a dashed line by default', () => {
    expect(lines([{ value: 21, name: 'Target', color: '#e53935', line_style: 'dotted', y_axis: 'right' }, { value: '-3.5' }])).toEqual([
      { value: 21, name: 'Target', color: '#e53935', lineStyle: 'dotted', yAxis: 'right' },
      { value: -3.5, name: undefined, color: undefined, lineStyle: 'dashed', yAxis: undefined },
    ]);
  });

  it('name what is wrong with a line', () => {
    expect(() => lines('21')).toThrow('reference_lines must be a list');
    expect(() => lines([21])).toThrow('Reference line 1');
    expect(() => lines([{ value: 1 }, { name: 'Target' }])).toThrow(/Reference line 2.*value.*number/);
    expect(() => lines([{ value: 'high' }])).toThrow(/Reference line 1.*value.*number/);
    expect(() => lines([{ value: 1, line_style: 'none' }])).toThrow(/Reference line 1 line_style must be one of: solid, dashed, dotted/);
  });
});
