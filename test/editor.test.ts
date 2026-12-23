import { describe, expect, it } from 'vitest';
import * as schemas from '../src/editor/schema';
import type { Field } from '../src/editor/schema';
import { entityFromForm, entityToForm, fromForm, rangeLabel, tidyRangeItems, toForm } from '../src/editor/schema';
import type { CardConfigInput } from '../src/config';

const base: CardConfigInput = { type: 'custom:chart-explorer-card', entities: ['sensor.a'] };

describe('editor form data', () => {
  it('shows every setting with its default', () => {
    const form = toForm(base);
    expect(form).toMatchObject({
      default_range: '24h',
      toolbar_position: 'top',
      height: 250,
      value_position: 'above',
      value_size: 22,
      lightweight: true,
      animation: false,
      faded_opacity: 10,
      quick_ranges: ['1h', '6h', '12h', '24h', '7d', '30d', '1y'],
    });
    expect(form.presets).toHaveLength(9);
  });

  it('saves nothing extra when nothing changed', () => {
    expect(fromForm(toForm(base), base, ['sensor.a'])).toEqual(base);
  });

  it('writes changed settings in a readable order and drops defaults', () => {
    const form = { ...toForm(base), height: 300, title: 'Heating', value_position: 'left', faded_opacity: 25, toolbar_position: 'top' };
    const out = fromForm(form, base, ['sensor.a']);
    expect(Object.keys(out)).toEqual(['type', 'title', 'entities', 'height', 'value_position', 'faded_opacity']);
    expect(out.faded_opacity).toBe(0.25);
  });

  it('keeps the entity colour choice and leaves its default out', () => {
    expect(toForm(base).values_color).toBe('value');
    expect(fromForm({ ...toForm(base), values_color: 'bar_bottom' }, base, ['sensor.a']).values_color).toBe('bar_bottom');
    expect(fromForm({ ...toForm(base), values_color: 'value' }, base, ['sensor.a'])).toEqual(base);
  });

  it('keeps options the editor does not show', () => {
    const original = { ...base, some_future_option: 'x' } as CardConfigInput;
    expect(fromForm(toForm(original), original, ['sensor.a'])).toMatchObject({ some_future_option: 'x' });
  });

  it('writes y_axis_units only when the form holds a value, false included', () => {
    expect(toForm(base).y_axis_units).toBeUndefined();
    expect(fromForm(toForm(base), base, ['sensor.a']).y_axis_units).toBeUndefined();
    expect(fromForm({ ...toForm(base), y_axis_units: false }, base, ['sensor.a']).y_axis_units).toBe(false);
    expect(fromForm({ ...toForm(base), y_axis_units: true }, base, ['sensor.a']).y_axis_units).toBe(true);
  });

  it('writes animation only when it differs from what lightweight mode implies', () => {
    const off = { ...toForm(base), lightweight: false, animation: true };
    expect(fromForm(off, base, ['sensor.a'])).toMatchObject({ lightweight: false });
    expect(fromForm(off, base, ['sensor.a']).animation).toBeUndefined();
    const still = { ...toForm(base), lightweight: true, animation: true };
    expect(fromForm(still, base, ['sensor.a']).animation).toBe(true);
  });

  it('keeps toolbar buttons and menu entries in the order shown, without repeats or unknown entries', () => {
    expect(tidyRangeItems(['7d', 'nonsense', 'today', '1h', '7d', '2w', '3mo', '45m'])).toEqual(['45m', '1h', '7d', '2w', '3mo', 'today']);
    const form = { ...toForm(base), quick_ranges: ['30d', 'today', '45m', '30d', 'nonsense'], presets: ['last_week', '6d', 'today'] };
    expect(fromForm(form, base, ['sensor.a'])).toMatchObject({
      quick_ranges: ['30d', 'today', '45m'],
      presets: ['last_week', '6d', 'today'],
    });
  });

  it('writes a range list only when its entries or their order differ from the default, and a rearranged one survives', () => {
    const standard = fromForm({ ...toForm(base), quick_ranges: ['1h', '6h', '12h', '24h', '7d', '30d', '1y'], presets: [...schemas.BASE_FORM.presets as string[]] }, base, ['sensor.a']);
    expect(['quick_ranges' in standard, 'presets' in standard]).toEqual([false, false]);
    const rearranged = { ...base, quick_ranges: ['24h', '1h', '6h', '12h', '7d', '30d', '1y'], presets: ['yesterday', 'today', 'tomorrow', 'this_week', 'last_week', 'this_month', 'last_month', 'this_year', 'last_year'] };
    const saved = fromForm(toForm(rearranged), rearranged, ['sensor.a']);
    expect(saved).toEqual(rearranged);
    expect(fromForm(toForm(saved), saved, ['sensor.a'])).toEqual(rearranged);
  });

  it('puts an entry switched on in its sorted place while the list is in the standard order, and at the end of a rearranged one', () => {
    expect(schemas.insertRangeItem('quick_ranges', ['1h', '24h'], '6h')).toEqual(['1h', '6h', '24h']);
    expect(schemas.insertRangeItem('quick_ranges', ['24h', '1h'], '6h')).toEqual(['24h', '1h', '6h']);
    expect(schemas.insertRangeItem('presets', ['today', 'yesterday', '45m'], 'this_week')).toEqual(['today', 'yesterday', 'this_week', '45m']);
    expect(schemas.insertRangeItem('presets', ['45m', 'today'], 'yesterday')).toEqual(['45m', 'today', 'yesterday']);
  });
  it('remembers custom lengths that are switched off, and drops them once switched on', () => {
    const off = fromForm({ ...toForm(base), unused_quick_ranges: ['45m'], unused_presets: ['6d'] }, base, ['sensor.a']);
    expect(off).toMatchObject({ unused_quick_ranges: ['45m'], unused_presets: ['6d'] });
    expect(toForm(off)).toMatchObject({ unused_quick_ranges: ['45m'], unused_presets: ['6d'] });
    const on = fromForm({ ...toForm(off), quick_ranges: ['45m', '1h'] }, off, ['sensor.a']);
    expect(on.quick_ranges).toEqual(['45m', '1h']);
    expect('unused_quick_ranges' in on).toBe(false);
  });

  it('labels ranges for the editor lists', () => {
    expect(rangeLabel('+1d')).toBe('Next day');
    expect(rangeLabel('+6h')).toBe('Next 6 hours');
    expect(rangeLabel('45m')).toBe('Past 45 minutes');
    expect(rangeLabel('1w')).toBe('Past week');
    expect(rangeLabel('last_week')).toBe('Last week');
  });

  it('moves the older grid_style to the horizontal grid lines', () => {
    const old = { ...base, grid_style: 'solid' as const };
    const out = fromForm(toForm(old), old, ['sensor.a']);
    expect(out).toMatchObject({ y_axis_grid: 'solid' });
    expect('grid_style' in out).toBe(false);
  });

  it('saves the card-wide statistic only when set', () => {
    expect(fromForm(toForm(base), base, ['sensor.a']).statistic).toBeUndefined();
    expect(fromForm({ ...toForm(base), statistic: 'max' }, base, ['sensor.a']).statistic).toBe('max');
  });

  it('saves the space inside the chart only when it differs from the defaults', () => {
    expect(toForm(base)).toMatchObject({ y_padding_top: 5, y_padding_bottom: 5, x_padding_left: 0, x_padding_right: 0 });
    const out = fromForm({ ...toForm(base), y_padding_top: 0, x_padding_right: 10 }, base, ['sensor.a']);
    expect(out).toMatchObject({ y_padding_top: 0, x_padding_right: 10 });
    expect('y_padding_bottom' in out).toBe(false);
  });

  it('turns the older now_offset into the space after the end, but keeps a length set in YAML', () => {
    const percent = { ...base, now_offset: '5%' };
    const moved = fromForm(toForm(percent), percent, ['sensor.a']);
    expect(moved).toMatchObject({ x_padding_right: 5 });
    expect('now_offset' in moved).toBe(false);
    const length = { ...base, x_padding_right: '30m' };
    expect(fromForm(toForm(length), length, ['sensor.a']).x_padding_right).toBe('30m');
  });

  it('saves toolbar switches only when turned off', () => {
    expect(fromForm(toForm(base), base, ['sensor.a'])).toEqual(base);
    const out = fromForm({ ...toForm(base), show_now_button: false, show_reset_button: false, show_download: false }, base, ['sensor.a']);
    expect(out).toMatchObject({ show_now_button: false, show_reset_button: false, show_download: false });
    expect('show_arrows' in out).toBe(false);
  });

  it('keeps fixed ranges from YAML as written', () => {
    const original = { ...base, y_axes: [{ id: 'left', min: 0, max: 60 }] };
    expect(fromForm(toForm(original), original, ['sensor.a']).y_axes).toEqual([{ id: 'left', min: 0, max: 60 }]);
  });

  it('keeps scale: log on an entry when the editor saves', () => {
    const original = { ...base, y_axes: [{ id: 'left', scale: 'log' as const }] };
    expect(fromForm(toForm(original), original, ['sensor.a']).y_axes).toEqual([{ id: 'left', scale: 'log' }]);
    const moved = { ...toForm(original), y_axes: [{ id: 'left', scale: 'log', side: 'right' }] };
    expect(fromForm(moved, original, ['sensor.a']).y_axes).toEqual([{ id: 'left', scale: 'log', side: 'right' }]);
  });

  it('writes the scales the editor changed, without emptied keys or entries', () => {
    const form = { ...toForm(base), y_axes: [{ id: 'left', min: undefined, side: 'right' }, { id: 'right', max: undefined }] };
    expect(fromForm(form, base, ['sensor.a']).y_axes).toEqual([{ id: 'left', side: 'right' }]);
    expect('y_axes' in fromForm({ ...toForm(base), y_axes: [{ id: 'right' }] }, base, ['sensor.a'])).toBe(false);
  });
});

describe('editor entity data', () => {
  const blue = '#2a78d6';

  it('a plain entity stays a plain ID', () => {
    expect(entityFromForm(entityToForm('sensor.a', blue), 'sensor.a', blue)).toBe('sensor.a');
  });

  it('shows the default colour but saves only a changed one', () => {
    const form = entityToForm('sensor.a', blue);
    expect(form.color).toEqual([42, 120, 214]);
    expect(entityFromForm({ ...form, color: [255, 0, 0] }, 'sensor.a', blue)).toEqual({ entity: 'sensor.a', color: '#ff0000' });
  });

  it('saves the settings that differ from the defaults', () => {
    const form = { ...entityToForm('sensor.a', blue), name: 'Flow', width: 3, curve: 'step', fill: true, show_in_header: false, y_axis: 'right', statistic: 'max' };
    expect(entityFromForm(form, 'sensor.a', blue)).toEqual({
      entity: 'sensor.a',
      name: 'Flow',
      curve: 'step',
      fill: true,
      width: 3,
      y_axis: 'right',
      show_in_header: false,
      statistic: 'max',
    });
  });

  it('saves a line type, and keeps "faded" from YAML though the editor no longer shows it', () => {
    const form = { ...entityToForm({ entity: 'sensor.a', faded: true }, blue), line_style: 'dotted' };
    expect(entityFromForm(form, { entity: 'sensor.a', faded: true }, blue)).toEqual({
      entity: 'sensor.a',
      line_style: 'dotted',
      faded: true,
    });
    expect(entityToForm('sensor.a', blue).line_style).toBe('auto');
  });

  it('saves the unit switch only when it is off', () => {
    expect(entityToForm('sensor.a', blue).show_unit).toBe(true);
    expect(entityFromForm({ ...entityToForm('sensor.a', blue), show_unit: false }, 'sensor.a', blue)).toEqual({
      entity: 'sensor.a',
      show_unit: false,
    });
  });

  it('saves the name switch only when it is off, and the card-wide one the same way', () => {
    expect(entityToForm('sensor.a', blue).show_name).toBe(true);
    expect(entityFromForm({ ...entityToForm('sensor.a', blue), show_name: false }, 'sensor.a', blue)).toEqual({
      entity: 'sensor.a',
      show_name: false,
    });
    const config = { type: 'custom:chart-explorer-card', entities: ['sensor.a'] };
    expect(fromForm({ ...toForm(config), show_names: true }, config, ['sensor.a']).show_names).toBeUndefined();
    expect(fromForm({ ...toForm(config), show_names: false }, config, ['sensor.a']).show_names).toBe(false);
  });

  it('keeps entity options the editor does not show', () => {
    const original = { entity: 'sensor.a', future: 1 } as unknown as { entity: string };
    expect(entityFromForm(entityToForm(original, blue), original, blue)).toEqual({ entity: 'sensor.a', future: 1 });
  });
});

describe('editor range and extremes switches', () => {
  const blue = '#2a78d6';
  const names = (parts: ReturnType<typeof schemas.entityParts>, id: string) =>
    schemas.fieldsOf(parts.sections.find((s) => s.id === id)?.schema ?? []).map((f) => f.name);

  it('shows both off for a plain entity and writes them only when on', () => {
    const form = entityToForm('sensor.demo_power', blue);
    expect(form).toMatchObject({ show_range: false, show_extrema: false });
    expect(entityFromForm(form, 'sensor.demo_power', blue)).toBe('sensor.demo_power');
    expect(entityFromForm({ ...form, show_range: true }, 'sensor.demo_power', blue)).toEqual({ entity: 'sensor.demo_power', show_range: true });
    expect(entityFromForm({ ...form, show_extrema: true }, 'sensor.demo_power', blue)).toEqual({ entity: 'sensor.demo_power', show_extrema: true });
  });

  it('round trips both from YAML, and drops one switched off', () => {
    const item = { entity: 'sensor.demo_power', show_range: true, show_extrema: true };
    expect(entityFromForm(entityToForm(item, blue), item, blue)).toEqual(item);
    expect(entityFromForm({ ...entityToForm(item, blue), show_range: false }, item, blue)).toEqual({ entity: 'sensor.demo_power', show_extrema: true });
  });

  it('puts them in the Line section of line rows, but not of a list, a ratio, bars or strips', () => {
    expect(names(schemas.entityParts('line'), 'e-line')).toEqual(expect.arrayContaining(['show_range', 'show_extrema']));
    const list = schemas.entityParts('line', 'line', [], { attributes: ['forecast'], keys: ['when'], chosen: 'forecast' });
    expect(names(list, 'e-line')).toEqual(['curve', 'width']);
    expect(names(schemas.entityParts('line', 'line', [], undefined, true), 'e-line')).not.toContain('show_range');
    for (const kind of ['bar', 'timeline', 'band']) expect(names(schemas.entityParts(kind), 'e-line')).toEqual([]);
  });

  it('are removed by Reset all and by resetting the field', () => {
    const item = { entity: 'sensor.demo_power', show_range: true, show_extrema: true };
    expect(schemas.resetAll({ type: 'custom:chart-explorer-card', entities: [item] }).entities).toEqual(['sensor.demo_power']);
    expect(schemas.entitySets(item, 'show_extrema')).toBe(true);
    expect(schemas.resetEntity(item, ['show_range'])).toEqual({ entity: 'sensor.demo_power', show_extrema: true });
  });

  it('are found by the search box, with their labels and helper texts', () => {
    for (const name of ['show_range', 'show_extrema']) {
      expect(schemas.LABELS[name]).toBeTruthy();
      expect(schemas.ENTITY_HELPERS[name]).toBeTruthy();
      const hits = schemas.findSettings(schemas.LABELS[name], schemas.BASE_FORM, false);
      expect(hits.some((hit) => hit.field.name === name && hit.entity?.section?.id === 'e-line'), name).toBe(true);
    }
  });
});

describe('editor average field', () => {
  const blue = '#2a78d6';
  const names = (parts: ReturnType<typeof schemas.entityParts>) =>
    schemas.fieldsOf(parts.sections.find((s) => s.id === 'e-data')?.schema ?? []).map((f) => f.name);

  it('writes the length trimmed, and nothing while empty', () => {
    const form = entityToForm('sensor.demo_power', blue);
    expect(form.average_over ?? '').toBe('');
    expect(entityFromForm({ ...form, average_over: ' 1h ' }, 'sensor.demo_power', blue)).toEqual({ entity: 'sensor.demo_power', average_over: '1h' });
    expect(entityFromForm({ ...form, average_over: '  ' }, 'sensor.demo_power', blue)).toBe('sensor.demo_power');
  });

  it('round trips from YAML, and passes on a length the card refuses as typed', () => {
    const item = { entity: 'sensor.demo_power', average_over: '30min' };
    expect(entityFromForm(entityToForm(item, blue), item, blue)).toEqual(item);
    const odd = { entity: 'sensor.demo_power', average_over: 'soon' };
    expect(entityFromForm(entityToForm(odd, blue), odd, blue)).toEqual(odd);
  });

  it('sits after the shift for a line row, and is left out for a list, a ratio, bars and strips', () => {
    expect(names(schemas.entityParts('line'))).toContain('average_over');
    const fields = names(schemas.entityParts('line'));
    expect(fields.indexOf('average_over')).toBe(fields.indexOf('time_shift') + 1);
    expect(names(schemas.entityParts('line', 'line', [], { attributes: ['forecast'], keys: ['when'], chosen: 'forecast' }))).not.toContain('average_over');
    expect(names(schemas.entityParts('line', 'line', [], undefined, true))).not.toContain('average_over');
    for (const kind of ['bar', 'timeline', 'band']) expect(names(schemas.entityParts(kind))).not.toContain('average_over');
  });

  it('survives Reset all, as the shift does, and goes with its own reset', () => {
    const item = { entity: 'sensor.demo_power', average_over: '1h', show_range: true };
    expect(schemas.resetAll({ type: 'custom:chart-explorer-card', entities: [item] }).entities).toEqual([{ entity: 'sensor.demo_power', average_over: '1h' }]);
    expect(schemas.resetEntity(item, ['average_over'])).toEqual({ entity: 'sensor.demo_power', show_range: true });
  });

  it('is found by the search box, and shown in the section summary when set', () => {
    expect(schemas.LABELS.average_over).toBeTruthy();
    expect(schemas.ENTITY_HELPERS.average_over).toBeTruthy();
    const hits = schemas.findSettings(schemas.LABELS.average_over, schemas.BASE_FORM, false);
    expect(hits.some((hit) => hit.field.name === 'average_over' && hit.entity?.section?.id === 'e-data')).toBe(true);
    const section = schemas.entityParts('line').sections.find((s) => s.id === 'e-data')!;
    expect(schemas.sectionSummary(section, { ...entityToForm({ entity: 'sensor.demo_power', average_over: '1h' }, blue) })).toContain('averaged over 1h');
  });
});

describe('editor colour thresholds', () => {
  const blue = '#2a78d6';
  const item = { entity: 'sensor.demo_temperature', color_thresholds: [{ value: 20, color: '#e53935' }, { value: 25, color: 'orange' }] };
  const lineFields = (parts: ReturnType<typeof schemas.entityParts>) =>
    schemas.fieldsOf(parts.sections.find((s) => s.id === 'e-line')?.schema ?? []).map((f) => f.name);

  it('writes none for an entity without thresholds, and keeps a saved list as it is', () => {
    expect(entityFromForm(entityToForm('sensor.demo_temperature', blue), 'sensor.demo_temperature', blue)).toBe('sensor.demo_temperature');
    expect(entityFromForm(entityToForm(item, blue), item, blue)).toEqual(item);
  });

  it('drops an entry without a number value or a colour, and the key when none is left', () => {
    const form = entityToForm(item, blue);
    const odd = [{ value: 20, color: '#e53935' }, { value: Number.NaN, color: 'red' }, { value: 3, color: '' }, { color: 'red' }];
    expect(entityFromForm({ ...form, color_thresholds: odd }, item, blue)).toEqual({ entity: 'sensor.demo_temperature', color_thresholds: [{ value: 20, color: '#e53935' }] });
    expect(entityFromForm({ ...form, color_thresholds: [] }, item, blue)).toBe('sensor.demo_temperature');
  });

  it('keeps the blend through a form round trip, and drops it without thresholds', () => {
    const blended = { ...item, color_thresholds_blend: 40 };
    const form = entityToForm(blended, blue);
    expect(form.color_thresholds_blend).toBe(40);
    expect(entityFromForm(form, blended, blue)).toEqual(blended);
    expect(entityFromForm({ ...form, color_thresholds_blend: 0 }, blended, blue)).toEqual(item);
    expect(entityFromForm({ ...form, color_thresholds_blend: 150 }, blended, blue)).toEqual({ ...item, color_thresholds_blend: 100 });
    expect(entityFromForm({ ...form, color_thresholds: [] }, blended, blue)).toBe('sensor.demo_temperature');
    expect(entityFromForm(entityToForm(item, blue), item, blue)).toEqual(item);
  });

  it('sets, clears and resets the blend', () => {
    expect(schemas.setThresholdBlend(item, 60)).toEqual({ ...item, color_thresholds_blend: 60 });
    expect(schemas.setThresholdBlend(item, 150)).toEqual({ ...item, color_thresholds_blend: 100 });
    expect(schemas.setThresholdBlend({ ...item, color_thresholds_blend: 60 }, 0)).toEqual(item);
    expect(schemas.setThresholdBlend('sensor.demo_temperature', 60)).toBe('sensor.demo_temperature');
    const blended = { ...item, color_thresholds_blend: 60 };
    expect(schemas.entitySets(blended, 'color_thresholds_blend')).toBe(true);
    expect(schemas.entitySets(item, 'color_thresholds_blend')).toBe(false);
    expect(schemas.resetEntity(blended, ['color_thresholds_blend'])).toEqual(item);
    // Removing the thresholds removes the blend with them.
    expect(schemas.resetEntity(blended, ['color_thresholds'])).toBe('sensor.demo_temperature');
    expect(schemas.setThresholds(blended, [])).toBe('sensor.demo_temperature');
    expect(schemas.setThresholds(blended, [{ value: 1, color: 'red' }])).toEqual({ entity: 'sensor.demo_temperature', color_thresholds: [{ value: 1, color: 'red' }], color_thresholds_blend: 60 });
  });

  it('has a slider from 0 to 100 with a label and a helper', () => {
    const field = schemas.thresholdBlendSchema()[0] as { name: string; selector: { number: Record<string, unknown> } };
    expect(field.name).toBe('color_thresholds_blend');
    expect(field.selector.number).toMatchObject({ min: 0, max: 100, mode: 'slider' });
    expect(schemas.LABELS.color_thresholds_blend).toBeTruthy();
    expect(schemas.ENTITY_HELPERS.color_thresholds_blend).toBeTruthy();
  });

  it('shows a colour in the picker and writes back the written colour until another is picked', () => {
    expect(schemas.thresholdToForm({ value: 20, color: '#e53935' })).toEqual({ value: 20, color: [229, 57, 53] });
    const shown = schemas.thresholdToForm({ value: 20, color: 'orange' });
    expect(schemas.thresholdFromForm(shown, { value: 20, color: 'orange' })).toEqual({ value: 20, color: 'orange' });
    expect(schemas.thresholdFromForm({ ...shown, value: 22 }, { value: 20, color: 'var(--warning-color)' })).toEqual({ value: 22, color: 'var(--warning-color)' });
    expect(schemas.thresholdFromForm({ value: 20, color: [1, 2, 3] }, { value: 20, color: '#e53935' })).toEqual({ value: 20, color: '#010203' });
  });

  it('adds, edits and removes thresholds on an entity, and a removed last one removes the key', () => {
    const added = schemas.setThresholds('sensor.demo_temperature', [{ value: 0, color: '#e53935' }]);
    expect(added).toEqual({ entity: 'sensor.demo_temperature', color_thresholds: [{ value: 0, color: '#e53935' }] });
    expect(schemas.setThresholds({ ...item, name: 'T' }, [{ value: 1, color: 'red' }])).toEqual({ entity: 'sensor.demo_temperature', name: 'T', color_thresholds: [{ value: 1, color: 'red' }] });
    expect(schemas.setThresholds(added, [])).toBe('sensor.demo_temperature');
    expect(schemas.setThresholds({ ...item, name: 'T' }, [])).toEqual({ entity: 'sensor.demo_temperature', name: 'T' });
  });

  it('are in the Line section of a line row, but not of a list or a ratio, which ignore them, or of bars or strips', () => {
    expect(lineFields(schemas.entityParts('line'))).toContain('color_thresholds');
    expect(lineFields(schemas.entityParts('line', 'line', [], undefined, true))).not.toContain('color_thresholds');
    expect(lineFields(schemas.entityParts('line', 'line', [], { attributes: ['forecast'], keys: ['when'], chosen: 'forecast' }))).not.toContain('color_thresholds');
    for (const kind of ['bar', 'timeline', 'band']) expect(lineFields(schemas.entityParts(kind))).not.toContain('color_thresholds');
  });

  it('are removed by Reset all, and by their own reset', () => {
    const config = { type: 'custom:chart-explorer-card', entities: [{ ...item, name: 'T' }] } as CardConfigInput;
    expect(schemas.resetAll(config).entities).toEqual([{ entity: 'sensor.demo_temperature', name: 'T' }]);
    expect(schemas.entitySets(item, 'color_thresholds')).toBe(true);
    expect(schemas.resetEntity(item, ['color_thresholds'])).toBe('sensor.demo_temperature');
  });

  it('are found by the search box, and counted in the Line summary', () => {
    expect(schemas.LABELS.color_thresholds).toBeTruthy();
    expect(schemas.ENTITY_HELPERS.color_thresholds).toBeTruthy();
    const hits = schemas.findSettings(schemas.LABELS.color_thresholds, schemas.BASE_FORM, false);
    expect(hits.some((hit) => hit.field.name === 'color_thresholds' && hit.entity?.section?.id === 'e-line')).toBe(true);
    const blendHits = schemas.findSettings('blend', schemas.BASE_FORM, false);
    expect(blendHits.some((hit) => hit.field.name === 'color_thresholds_blend' && hit.entity?.section?.id === 'e-line')).toBe(true);
    const section = schemas.entityParts('line').sections.find((s) => s.id === 'e-line')!;
    expect(schemas.sectionSummary(section, entityToForm(item, blue))).toContain('2 colour thresholds');
  });
});

describe('editor state names', () => {
  const blue = '#2a78d6';
  const hit = (query: string, name: string) => schemas.findSettings(query, schemas.BASE_FORM, false).find((h) => h.field.name === name);

  it('and the band and strip options are found by the search box, each saying which rows have it', () => {
    expect(hit(schemas.LABELS.on_states, 'on_states')).toMatchObject({ entity: {}, when: 'Shown for bands' });
    for (const name of ['show_state_times', 'total_states']) {
      expect(hit(schemas.LABELS[name], name), name).toMatchObject({ entity: { section: { id: 'e-times' } }, when: 'Shown for timeline strips and bands' });
    }
    expect(schemas.ENTITY_HELPERS.state_names).toBeTruthy();
    expect(hit(schemas.LABELS.state_names, 'state_names')).toMatchObject({ entity: { section: { id: 'state-colors' } }, when: 'Shown for timeline strips and bands' });
    expect(hit(schemas.LABELS.show_range, 'show_range')?.when).toBe('Shown for lines');
    expect(hit(schemas.LABELS.time_shift, 'time_shift')?.when).toBeUndefined();
  });

  it('name the states in the band and totals lists and the Times summary', () => {
    const parts = schemas.entityParts('band', 'line', ['heat', 'defrost'], undefined, false, (s) => (s === 'defrost' ? 'Defrost' : s));
    const all = schemas.fieldsOf([...parts.open, ...parts.sections.flatMap((s) => s.schema)]);
    const labels = (name: string) => all.find((f) => f.name === name)?.selector?.select?.options.map((o) => o.label);
    expect(labels('on_states')).toEqual(['heat', 'Defrost']);
    expect(labels('total_states')).toEqual(['heat', 'Defrost']);
    const times = parts.sections.find((s) => s.id === 'e-times')!;
    expect(schemas.sectionSummary(times, { show_state_times: true, total_states: ['defrost', 'heat'] })).toBe('Shown · total of Defrost, heat');
  });

  it('get a box beside each colour, survive the main form and reset with the colours', () => {
    expect(schemas.fieldsOf(schemas.stateColorSchema(['on'])).map((f) => f.name)).toEqual(['state:on', 'name:on']);
    // A key with * colours many states and names none.
    expect(schemas.fieldsOf(schemas.stateColorSchema(['Heat*'])).map((f) => f.name)).toEqual(['state:Heat*']);
    // States that differ only in a number share one key.
    expect(schemas.numberGroup('Heat 21.5°')).toBe('Heat *°');
    expect(schemas.numberGroup('Heat Comfort/Heating, 22,5°')).toBe('Heat Comfort/Heating, *°');
    expect(schemas.numberGroup('-3.5')).toBe('*');
    expect(schemas.numberGroup('20')).toBe('*');
    expect(schemas.numberGroup('2 of 12')).toBe('* of *');
    expect(schemas.numberGroup('standby')).toBeUndefined();
    expect(schemas.numberGroup('Heat*1')).toBeUndefined();
    const item = { entity: 'switch.a', type: 'timeline' as const, state_names: { on: 'Running' } };
    expect(entityFromForm(entityToForm(item, blue), item, blue)).toEqual(item);
    expect(schemas.resetEntity({ ...item, state_colors: { on: '#ff0000' } }, schemas.SHARED_RESETS['state-colors'])).toEqual({ entity: 'switch.a', type: 'timeline' });
  });
});

describe('editor card line width', () => {
  const blue = '#2a78d6';

  it('saves the card width only when it is not 2', () => {
    const wide = { ...base, line_width: 3 };
    expect(fromForm(toForm(wide), wide, ['sensor.a']).line_width).toBe(3);
    const plain = { ...base, line_width: 2 };
    expect(fromForm(toForm(plain), plain, ['sensor.a'])).not.toHaveProperty('line_width');
  });

  it('starts an entity at the card width and saves none for it', () => {
    const form = entityToForm('sensor.demo_a', blue, 3);
    expect(form.width).toBe(3);
    expect(entityFromForm(form, 'sensor.demo_a', blue, 3)).toBe('sensor.demo_a');
  });

  it("keeps an entity's own width of 2 under a card width of 3", () => {
    const original = { entity: 'sensor.demo_a', width: 2 };
    expect(entityFromForm(entityToForm(original, blue, 3), original, blue, 3)).toEqual({ entity: 'sensor.demo_a', width: 2 });
  });

  it('drops an entity width equal to the card width', () => {
    const original = { entity: 'sensor.demo_a', width: 2 };
    const form = { ...entityToForm(original, blue, 3), width: 3 };
    expect(entityFromForm(form, original, blue, 3)).toBe('sensor.demo_a');
  });
});

describe('editor layout', () => {
  type Field = { name?: string; type?: string; schema?: Field[]; selector?: Record<string, { mode?: string }> };
  // Home Assistant draws these kinds at different heights; a row may only hold one kind.
  const kind = (f: Field) => {
    const selector = f.selector ?? {};
    if ('boolean' in selector) return 'switch';
    if ('number' in selector && selector.number.mode === 'slider') return 'slider';
    if ('select' in selector) return 'dropdown';
    return 'box';
  };
  const forms: Field[][] = [
    ...schemas.GROUPS.map((group) => group.schema(toForm(base), false)),
    schemas.entitySchema(),
    schemas.entitySchema('bar'),
    schemas.entitySchema('timeline', 'timeline'),
    schemas.entitySchema('band', 'timeline', ['on', 'off']),
    schemas.entitySchema('line', 'line', [], { attributes: ['f'], keys: ['t', 'a'], chosen: 'f', showTime: true }),
    schemas.attributeValuesSchema(['a', 'b'], { 'on:a': true, 'fill:a': 'b', 'on:b': true }),
    schemas.entitySchema('bar', 'bar', [], undefined, true),
    schemas.entitySchema('line', 'line', [], { attributes: ['rates'], numbers: ['threshold'], keys: [], chosen: 'threshold', history: true }),
  ] as Field[][];

  it('pairs only fields of the same kind, and never switches or sliders', () => {
    for (const form of forms) {
      for (const row of form.filter((f) => f.type === 'grid')) {
        const kinds = (row.schema ?? []).map(kind);
        expect(kinds.every((k) => k === kinds[0]), kinds.join(' + ')).toBe(true);
        expect(['dropdown', 'box']).toContain(kinds[0]);
      }
    }
  });
});

describe('bar length field', () => {
  const bars = () => schemas.GROUPS.find((g) => g.id === 'bars')!;
  const period = () => schemas.fieldsOf(bars().schema({}, false)).find((f) => f.name === 'period') as unknown as { selector: { select: { options: { value: string }[] } } };

  it('lists the lengths in order, including 15 minutes, quarter and year', () => {
    expect(period().selector.select.options.map((o) => o.value)).toEqual(['auto', '15minute', 'hour', 'day', 'week', 'month', 'quarter', 'year']);
  });

  it('shows and keeps a saved 15 minutes, quarter or year', () => {
    for (const value of ['15minute', 'quarter', 'year']) {
      const saved = { ...base, chart_type: 'bar', period: value } as CardConfigInput;
      const form = toForm(saved);
      expect(form.period).toBe(value);
      expect(fromForm(form, saved, ['sensor.a']).period).toBe(value);
      expect(bars().summary?.(form)).not.toContain('Automatic');
    }
  });
});

describe('editor summaries', () => {
  const data = (kind: string) => schemas.entityParts(kind).sections.find((s) => s.id === 'e-data')!;
  const line = schemas.entityParts('line').sections.find((s) => s.id === 'e-line')!;
  const base = schemas.entityToForm('sensor.demo_power', '#3366cc');

  it('shows the label of a chosen option, not its value', () => {
    const summary = schemas.sectionSummary(data('line'), { ...base, y_axis: 'left', statistic: 'mean' });
    expect(summary).toContain("First unit's scale");
    expect(summary).toContain('average in each period');
    expect(schemas.sectionSummary(line, { ...base, line_style: 'dotted' })).toContain('Dotted');
  });

  it('leaves out settings the section does not have', () => {
    expect(schemas.sectionSummary(data('timeline'), { ...base, y_axis: 'left', statistic: 'mean' })).not.toMatch(/scale|mean|period/);
  });

  it('names the axis grid by its label', () => {
    const axes = schemas.GROUPS.find((g) => g.id === 'axes')!;
    expect(axes.summary!({ ...schemas.BASE_FORM, x_axis_grid: 'solid' })).toContain('Time: 11 px, solid grid');
  });
});

describe('editor groups', () => {
  type Field = { name: string };
  // Keys a group edits that a card with nothing set leaves out of the form.
  const UNSET_AT_DEFAULTS = ['title', 'y_axes', 'reference_lines', 'y_axis_units', ...schemas.CARD_COLORS];
  const keys = schemas.GROUPS.flatMap(schemas.groupKeys);

  it('puts every setting of the form in exactly one group', () => {
    for (const key of Object.keys(schemas.BASE_FORM)) expect(keys.filter((k) => k === key), key).toHaveLength(1);
  });

  it('edits only settings the form has', () => {
    for (const key of keys) expect(key in schemas.BASE_FORM || UNSET_AT_DEFAULTS.includes(key), key).toBe(true);
  });

  it('finds each setting by its label', () => {
    for (const group of schemas.GROUPS) {
      for (const { name } of schemas.fieldsOf(group.schema(schemas.BASE_FORM, false)) as Field[]) {
        const hits = schemas.findSettings(schemas.LABELS[name], schemas.BASE_FORM, false);
        expect(hits.some((hit) => hit.field.name === name && hit.group === group), name).toBe(true);
      }
    }
  });
});

describe('editor card colours and shape', () => {
  const NEW_KEYS = ['corner_radius', 'line_focus', 'toolbar_background', 'toolbar_color', 'value_tap_action', 'value_hold_action'];
  const plain: CardConfigInput = { type: 'custom:chart-explorer-card', entities: ['sensor.demo_power'] };

  it('adds none of the new settings to a config that has none', () => {
    const out = fromForm(toForm(plain), plain, plain.entities as string[]) as Record<string, unknown>;
    for (const key of NEW_KEYS) expect(out, key).not.toHaveProperty(key);
  });

  it('writes a picked colour and leaves the colour in use unwritten', () => {
    expect(schemas.cardColor([255, 255, 255], undefined, '#ffffff')).toBeUndefined();
    expect(schemas.cardColor([17, 34, 51], undefined, '#ffffff')).toBe('#112233');
    expect(schemas.cardColor([255, 0, 0], '#F00', '#ffffff')).toBe('#F00');
    const form = { ...toForm(plain), toolbar_color: '#112233', corner_radius: 8, line_focus: false };
    const out = fromForm(form, plain, plain.entities as string[]) as Record<string, unknown>;
    expect(out).toMatchObject({ toolbar_color: '#112233', corner_radius: 8, line_focus: false });
  });

  it('keeps colours written as RGB in YAML', () => {
    const rgb: CardConfigInput = { ...plain, toolbar_color: [10, 20, 30] };
    expect(fromForm(toForm(rgb), rgb, plain.entities as string[])).toMatchObject({ toolbar_color: [10, 20, 30] });
    expect(schemas.cardColor([10, 20, 30], [10, 20, 30], '#03a9f4')).toEqual([10, 20, 30]);
  });
});


describe('editor resets', () => {
  type Field = { name: string; selector?: { select?: { options: { value: unknown }[] } } };
  const B = schemas.BASE_FORM;
  const SHOW_ALL = { ...B, show_names: true, value_position: 'above', data_source: 'auto' };
  const FIELDS = schemas.GROUPS.flatMap((g) => schemas.fieldsOf(g.schema(SHOW_ALL, false)) as Field[]);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  /** A card that sets every setting the form has to something other than its default. */
  function everyKeySet(): CardConfigInput {
    const c: Record<string, unknown> = { type: 'custom:chart-explorer-card', entities: ['sensor.a'] };
    for (const f of FIELDS) {
      const d = B[f.name];
      const options = f.selector?.select?.options;
      c[f.name] = options ? options.find((o) => o.value !== d)?.value : typeof d === 'boolean' ? !d : typeof d === 'number' ? d + 1 : 'Text';
    }
    return Object.assign(c, {
      quick_ranges: ['45m', '1h'],
      unused_quick_ranges: ['2h'],
      presets: ['today', '+3h'],
      unused_presets: ['+5h'],
      toolbar_color: '#123456',
      faded_opacity: 0.5,
      animation: false,
      effects: ['fireworks', 'gold-rain'],
      effects_order: ['fireworks', 'gold-rain', 'santa'],
      effects_ticked: ['santa'],
      effects_removed: ['santa'],
      effects_packs: [{ chart_explorer_effect: 1, id: 'gold-rain', name: 'Gold rain', kind: 'bursts', colors: ['#fd0'] }],
    }) as CardConfigInput;
  }
  const entities = ['sensor.a'];
  const shown = (form: schemas.FormData, config: CardConfigInput) => toForm(fromForm(form, config, entities));
  const UNUSED: Record<string, string> = { quick_ranges: 'unused_quick_ranges', presets: 'unused_presets' };

  it('starts the reset tests from a card where every setting differs', () => {
    const form = toForm(everyKeySet());
    for (const key of Object.keys(B)) if (key !== 'animation') expect(same(form[key], B[key]), key).toBe(false);
  });

  it('resetting one setting puts it back and leaves every other one as it was', () => {
    const config = everyKeySet();
    const form = toForm(config);
    const before = shown(form, config);
    for (const key of Object.keys(B)) {
      // Switched-off entries and pasted effects stay through a reset.
      if (key.startsWith('unused_') || key === 'effects_packs') continue;
      const reset = schemas.resetKeys(form, config, [key]);
      const after = shown(reset.form, reset.config);
      const changed = Object.keys(B).filter((k) => !same(before[k], after[k]) && k !== UNUSED[key]);
      expect(changed, key).toEqual([key]);
      expect(after[key], key).toEqual(key === 'animation' ? !after.lightweight : B[key]);
      expect(key in fromForm(reset.form, reset.config, entities), key).toBe(false);
    }
  });

  it('a reset range list keeps its custom entries, switched off', () => {
    const config = everyKeySet();
    const reset = schemas.resetKeys(toForm(config), config, ['quick_ranges', 'presets']);
    const saved = fromForm(reset.form, reset.config, entities);
    expect([saved.quick_ranges, saved.presets]).toEqual([undefined, undefined]);
    expect([(saved as any).unused_quick_ranges, (saved as any).unused_presets].map((list) => [...(list ?? [])].sort())).toEqual([['2h', '45m'], ['+3h', '+5h']]);
  });

  it('every reset of the effect list brings back a built-in effect taken off it', () => {
    const config: CardConfigInput = { ...base, effects: ['fireworks'], effects_removed: ['santa'] };
    for (const keys of [schemas.SHARED_RESETS.effects, schemas.groupKeys(schemas.GROUPS.find((g) => g.id === 'effects')!)]) {
      const reset = schemas.resetKeys(toForm(config), config, keys);
      expect([reset.form.effects, reset.form.effects_removed]).toEqual([['santa', 'fireworks'], []]);
      expect(fromForm(reset.form, reset.config, entities)).toEqual(base);
    }
  });

  it('a card holding only pasted effects counts as plain, so the ready-made charts stay on offer', () => {
    const card = { ...base, effects_packs: everyKeySet().effects_packs } as CardConfigInput;
    expect(schemas.sameCard(schemas.resetAll(card), card)).toBe(true);
  });

  it('shows an empty effects key and a bare off the way the card reads them', () => {
    const [empty, off] = [null, false].map((effects) => ({ ...base, effects }) as unknown as CardConfigInput);
    expect([toForm(empty).effects, toForm(off).effects]).toEqual([['santa', 'fireworks'], 'off']);
    // The next save writes what is shown: nothing for the default list, and off as the word.
    expect(fromForm(toForm(empty), empty, entities)).toEqual(base);
    expect(fromForm(toForm(off), off, entities).effects).toBe('off');
  });

  it('resetting the space after the end drops a length written in YAML, and its older name', () => {
    for (const config of [{ ...base, x_padding_right: '30m' }, { ...base, now_offset: '30m' }] as CardConfigInput[]) {
      const reset = schemas.resetKeys(toForm(config), config, ['x_padding_right']);
      expect(fromForm(reset.form, reset.config, ['sensor.a'])).toEqual(base);
    }
  });

  it('from lightweight off, resetting lightweight saves neither it nor animation', () => {
    const config: CardConfigInput = { ...base, lightweight: false };
    const reset = schemas.resetKeys(toForm(config), config, ['lightweight']);
    expect(fromForm(reset.form, reset.config, ['sensor.a'])).toEqual(base);
  });

  it('from lightweight off and animation off, resetting animation keeps lightweight off and saves no animation', () => {
    const config: CardConfigInput = { ...base, lightweight: false, animation: false };
    const reset = schemas.resetKeys(toForm(config), config, ['animation']);
    expect(fromForm(reset.form, reset.config, ['sensor.a'])).toEqual({ ...base, lightweight: false });
  });

  it('switching lightweight mode carries animation along until the config sets it', () => {
    const form = toForm(base);
    expect(schemas.linkAnimation(form, { ...form, lightweight: false }, base).animation).toBe(true);
    expect(schemas.linkAnimation(form, { ...form, lightweight: false }, { ...base, animation: false }).animation).toBe(false);
  });

  it('a group reset puts back exactly its own settings, and keeps custom range entries switched off', () => {
    const config = everyKeySet();
    const form = toForm(config);
    const before = fromForm(form, config, entities) as Record<string, unknown>;
    for (const group of schemas.GROUPS) {
      const keys = schemas.groupKeys(group);
      const reset = schemas.resetKeys(form, config, keys);
      const after = fromForm(reset.form, reset.config, entities) as Record<string, unknown>;
      const differ = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !same(before[k], after[k]));
      const kept = (k: string) => k.startsWith('unused_') || k === 'effects_packs';
      const allowed = keys.filter((k) => !kept(k));
      const unused = keys.filter(kept);
      expect(differ.filter((k) => !allowed.includes(k) && !unused.includes(k)), group.id).toEqual([]);
      for (const key of allowed) expect(key in after, `${group.id}: ${key}`).toBe(false);
      for (const key of unused) expect(after[key], `${group.id}: ${key}`).toEqual(expect.arrayContaining(before[key] as unknown[]));
    }
    const ranges = (id: string) => schemas.resetKeys(form, config, schemas.groupKeys(schemas.GROUPS.find((g) => g.id === id)!));
    expect((fromForm(ranges('toolbar-buttons').form, config, entities) as any).unused_quick_ranges).toContain('45m');
    expect((fromForm(ranges('menu-entries').form, config, entities) as any).unused_presets).toContain('+3h');
  });

  const ENTITY_KINDS = [
    schemas.entityParts('line'),
    schemas.entityParts('bar', 'bar'),
    schemas.entityParts('timeline', 'timeline'),
    schemas.entityParts('band', 'line', ['on']),
    schemas.entityParts('line', 'line', [], { attributes: ['forecast'], keys: ['when', 'v'], chosen: 'forecast', showTime: true }),
    schemas.entityParts('bar', 'bar', [], undefined, true),
  ];
  const ENTITY_NAMES = [...new Set(ENTITY_KINDS.flatMap(({ open, sections }) => schemas.fieldsOf([...open, ...sections.flatMap((s) => s.schema)]).map((f) => f.name)))];

  it('gives every setting a reset button, apart from a named few', () => {
    const shared = Object.values(schemas.SHARED_RESETS).flat();
    const fields = FIELDS.map((f) => f.name).filter((name) => !schemas.NO_RESET.includes(name));
    for (const key of Object.keys(B)) expect(fields.includes(key) || shared.includes(key), key).toBe(true);
    expect(ENTITY_NAMES.filter((name) => schemas.NO_RESET.includes(name)).sort()).toEqual(['attribute_name', 'entity']);
  });

  it('writes the state times settings only when they differ from the defaults, and sums them up', () => {
    const form = toForm(base);
    expect([form.state_times, form.state_totals, form.state_times_placement, form.timeline_durations]).toEqual(['off', 'off', 'values_and_tooltip', false]);
    const group = schemas.GROUPS.find((g) => g.id === 'state-times')!;
    expect(group.summary?.(form)).toBe('Off');
    const changed = { ...form, state_times: 'both', state_times_placement: 'tooltip', timeline_durations: true };
    const out = fromForm(changed, base, ['sensor.a']);
    expect(out).toMatchObject({ state_times: 'both', state_times_placement: 'tooltip', timeline_durations: true });
    expect('state_totals' in out).toBe(false);
    expect(group.summary?.(changed)).toBe('Start, end and duration · tooltip only · durations in strips');
    const entity = entityFromForm({ ...entityToForm('sensor.a', '#000000'), show_state_times: false, total_states: ['heating'] }, 'sensor.a', '#000000');
    expect(entity).toEqual({ entity: 'sensor.a', show_state_times: false, total_states: ['heating'] });
  });

  it("resetting an entity's field puts it back and leaves its other fields as they were", () => {
    const full = {
      entity: 'sensor.a',
      attribute: { name: 'forecast', time: 'when' },
      name: 'A',
      color: '#123456',
      type: 'bar',
      on_states: ['on'],
      show_state_times: false,
      total_states: ['on'],
      curve: 'step',
      line_style: 'dashed',
      width: 3,
      fill: true,
      fill_opacity: 0.3,
      show_in_chart: false,
      show_in_header: false,
      show_name: false,
      show_unit: false,
      unit: 'W',
      decimals: 1,
      multiply: 2,
      y_axis: 'right',
      statistic: 'max',
      time_shift: '1d',
      average_over: '1h',
      show_range: true,
      envelope: true,
      show_extrema: true,
      color_thresholds: [{ value: 20, color: '#e53935' }],
      divide_by: 'sensor.b',
      add: 'sensor.c',
      min_divisor: 1,
    } as schemas.EntityItem;
    const before = entityToForm(full, '#000000');
    const plain = entityToForm('sensor.a', '#000000');
    for (const name of ENTITY_NAMES.filter((n) => !schemas.NO_RESET.includes(n))) {
      expect(schemas.entitySets(full, name), name).toBe(true);
      const after = entityToForm(schemas.resetEntity(full, [name]), '#000000');
      const gone = name === 'divide_by' ? ['divide_by', 'add', 'min_divisor'] : [name];
      for (const key of ENTITY_NAMES) expect(after[key], `${name}: ${key}`).toEqual(gone.includes(key) ? plain[key] : before[key]);
    }
    expect(schemas.resetEntity({ entity: 'sensor.a', name: 'A' }, ['name'])).toBe('sensor.a');
    expect(schemas.resetEntity({ entity: 'sensor.a', attribute: { name: 'forecast', values: [{ key: 'v' }] } }, ['attribute_values'])).toEqual({ entity: 'sensor.a', attribute: 'forecast' });
  });
  it("Reset all keeps the title, the entities with their data and Home Assistant's keys, and drops every other setting", () => {
    const ha = {
      grid_options: { columns: 12, rows: 4 },
      view_layout: { position: 'main' },
      layout_options: { grid_columns: 4 },
      visibility: [{ condition: 'screen', media_query: '(min-width: 0px)' }],
      disabled: true,
    };
    const kept = {
      entity: 'sensor.a',
      name: 'A',
      attribute: { name: 'forecast', time: 'when', values: [{ key: 'v', color: '#111111', width: 3 }] },
      statistic: 'max',
      unit: 'W',
      multiply: 2,
      divide_by: 'sensor.b',
      add: ['sensor.c'],
      min_divisor: 1,
      time_shift: '1d',
      average_over: '1h',
    };
    const looks = {
      color: '#123456',
      type: 'bar',
      on_states: ['on'],
      curve: 'step',
      line_style: 'dashed',
      width: 3,
      fill: true,
      fill_opacity: 0.3,
      show_in_chart: false,
      show_in_header: false,
      show_name: false,
      show_unit: false,
      decimals: 1,
      y_axis: 'right',
      color_thresholds: [{ value: 20, color: 'orange' }],
      faded: true,
      state_colors: { on: '#00ff00' },
      state_names: { on: 'Running' },
    };
    const config = {
      ...everyKeySet(),
      ...ha,
      title: 'Heating',
      now_offset: '30m',
      grid_style: 'dashed',
      statistic: 'max',
      y_axes: [{ id: 'right', min: 0 }],
      entities: [{ ...kept, ...looks }, { entity: 'sensor.d', color: '#222222' }, 'sensor.e'],
    } as CardConfigInput;
    const copy = structuredClone(config);
    // Pasted effects stay, unticked: the list that names them as played goes with the other settings.
    expect(schemas.resetAll(config)).toStrictEqual({ type: 'custom:chart-explorer-card', title: 'Heating', ...ha, entities: [kept, 'sensor.d', 'sensor.e'], effects_packs: config.effects_packs });
    expect(config).toStrictEqual(copy);
  });
});

describe('editor reference lines', () => {
  const plain: CardConfigInput = { type: 'custom:chart-explorer-card', entities: ['sensor.demo_power'] };
  const lines = [{ value: 21, name: 'Target', color: '#e53935', line_style: 'dotted', y_axis: 'right' }, { value: 5 }];
  const save = (config: CardConfigInput) => fromForm(toForm(config), config, ['sensor.demo_power']) as Record<string, unknown>;

  it('keeps the lines through a save, and writes none for a card without them', () => {
    expect(save({ ...plain, reference_lines: lines } as CardConfigInput).reference_lines).toEqual(lines);
    expect(save(plain)).not.toHaveProperty('reference_lines');
  });

  it('writes a line as the form shows it, leaving out what is automatic or blank', () => {
    const form = { ...toForm(plain), reference_lines: [{ value: 21, name: '', color: undefined, line_style: 'dashed', y_axis: 'auto' }, { name: 'No value' }] };
    expect(fromForm(form, plain, ['sensor.demo_power']).reference_lines).toEqual([{ value: 21 }]);
  });

  it('shows a line in the picker and writes back only a colour the user picked', () => {
    const data = schemas.referenceToForm({ value: 21, color: '#e53935' }, '#727272');
    expect(data).toMatchObject({ value: 21, color: [229, 57, 53], line_style: 'dashed', y_axis: 'auto' });
    expect(schemas.referenceToForm({ value: 21 }, '#727272').color).toEqual([114, 114, 114]);
    expect(schemas.referenceFromForm(schemas.referenceToForm({ value: 21 }, '#727272'), { value: 21 }, '#727272')).toEqual({ value: 21 });
    expect(schemas.referenceFromForm({ ...data, color: [1, 2, 3], y_axis: 'right', line_style: 'solid', name: 'Max' }, { value: 21 }, '#727272')).toEqual({
      value: 21,
      name: 'Max',
      color: '#010203',
      line_style: 'solid',
      y_axis: 'right',
    });
  });

  it('is dropped by Reset all and by resetting the group', () => {
    const config = { ...plain, height: 300, reference_lines: lines } as CardConfigInput;
    expect(schemas.resetAll(config)).toEqual(plain);
    const reset = schemas.resetKeys(toForm(config), config, ['reference_lines']);
    expect(fromForm(reset.form, reset.config, ['sensor.demo_power'])).toEqual({ ...plain, height: 300 });
  });

  it('has a group on the Style tab, after Scales', () => {
    const style = schemas.GROUPS.filter((g) => g.tab === 'style').map((g) => g.id);
    expect(style.indexOf('reference-lines')).toBe(style.indexOf('scales') + 1);
    const group = schemas.GROUPS.find((g) => g.id === 'reference-lines')!;
    expect(group.summary?.({ reference_lines: lines })).toBe('2 lines');
    expect(group.summary?.({})).toBe('None');
  });
});

describe('editor scale choice', () => {
  const scales: [string, string][] = [['left', 'W'], ['right', '°C']];
  const names = (list: unknown[]) => schemas.fieldsOf(list).map((f) => f.name);

  it('offers Linear or Log for a side that shows a scale, unless the card refuses log', () => {
    expect(names(schemas.scaleSchema(scales, true, true))).toContain('scale_type');
    const field = schemas.fieldsOf(schemas.scaleSchema(scales, true, true)).find((f) => f.name === 'scale_type') as Field;
    expect(field.selector?.select?.options.map((o) => o.value)).toEqual(['linear', 'log']);
    expect(names(schemas.scaleSchema(scales, true, false))).not.toContain('scale_type');
    expect(names(schemas.scaleSchema(scales, false, true))).not.toContain('scale_type');
    expect(schemas.logScaleAllowed({})).toBe(true);
    expect(schemas.logScaleAllowed({ stacked: true })).toBe(false);
    expect(schemas.logScaleAllowed({ chart_type: 'area' })).toBe(false);
    expect(schemas.logScaleAllowed({ chart_type: 'bar', stacked: false })).toBe(true);
  });

  it('has a label and a helper, and the search box points to it', () => {
    expect(schemas.LABELS.scale_type).toBeTruthy();
    expect(schemas.HELPERS.scale_type).toBeTruthy();
    const hits = schemas.findSettings(schemas.LABELS.scale_type, schemas.BASE_FORM, false);
    expect(hits.some((hit) => hit.field.name === 'scale_type' && hit.group?.id === 'scales' && hit.pointer)).toBe(true);
  });
});

describe('ready-made looks', () => {
  const bare = { type: 'custom:chart-explorer-card', entities: ['sensor.made_up_a', { entity: 'binary_sensor.made_up_b' }] };
  const list = [{ period_start: '2026-01-01T00:00:00+00:00', estimate: 1.5 }];
  const states = [{ state: '1.5', attributes: { unit_of_measurement: 'kW', slots: list } }, { state: 'on', attributes: {} }];

  it('every look gives a config the card accepts and the form keeps', async () => {
    const { LOOKS, applyLook, sameCard, toForm, fromForm, resetAll } = await import('../src/editor/schema');
    const { normalizeConfig } = await import('../src/config');
    for (const look of LOOKS) {
      const config = applyLook(bare, look, states);
      expect(() => normalizeConfig(config), look.id).not.toThrow();
      const saved = fromForm(toForm(config), config, config.entities ?? []);
      for (const [key, value] of Object.entries(look.card)) expect((saved as Record<string, unknown>)[key], look.id + ' ' + key).toEqual(value);
      expect(resetAll(config), look.id).not.toEqual(config);
      // The editor finds the chosen look again by writing each one over the plain card.
      expect(sameCard(applyLook(resetAll(config), look, states.slice(0, config.entities?.length)), config), look.id).toBe(true);
    }
  });

  it('writes what each harder chart takes on the entities', async () => {
    const { LOOKS, applyLook } = await import('../src/editor/schema');
    const made = (id: string) => applyLook(bare, LOOKS.find((look) => look.id === id)!, states).entities;
    expect(made('forecast')).toEqual([{ entity: 'sensor.made_up_a', attribute: { name: 'slots', values: [{ key: 'estimate', line_style: 'dashed' }] } }, { entity: 'binary_sensor.made_up_b' }]);
    expect(made('status')).toEqual(['sensor.made_up_a', { entity: 'binary_sensor.made_up_b', type: 'band' }]);
    expect(made('ratio')).toEqual([{ entity: 'sensor.made_up_a', divide_by: 'binary_sensor.made_up_b' }]);
    expect(made('clean')).toEqual([{ entity: 'sensor.made_up_a', fill: true }, { entity: 'binary_sensor.made_up_b', fill: true }]);
  });

  it('suggests a look from the kind of entities', async () => {
    const { suggestLook } = await import('../src/editor/schema');
    const sensor = (attributes: Record<string, unknown>, state = '1.5') => ({ state, attributes: { unit_of_measurement: 'x', ...attributes } });
    expect(suggestLook([sensor({ device_class: 'energy' }), sensor({ state_class: 'total_increasing' })])).toBe('bars');
    expect(suggestLook(states)).toBe('forecast');
    expect(suggestLook([sensor({ device_class: 'temperature' }), states[1]])).toBe('status');
    expect(suggestLook([sensor({ device_class: 'temperature' }), sensor({ device_class: 'power' })])).toBeUndefined();
    expect(suggestLook([undefined])).toBeUndefined();
  });
});
