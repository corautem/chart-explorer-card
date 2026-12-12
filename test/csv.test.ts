import { describe, expect, it } from 'vitest';
import { buildCsv, buildPieCsv } from '../src/export/csv';
import type { CsvSettings } from '../src/config';
import { autumn, hours, midnight } from './clock-changes';

const local = (h: number, min = 0, s = 0) => new Date(2026, 9, 30, h, min, s).getTime();
const settings: CsvSettings = { separator: ',', decimal: '.', fill: 'blank' };

const flow = { header: 'Flow (°C)', t: [local(8), local(9), local(10)], v: [30.5, 31, 32.25] };
const power = { header: 'Power (W)', t: [local(8, 30), local(10)], v: [1200, NaN] };

const lines = (csv: string) => csv.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);

/** The CSV's rows without the last column, `time_utc`, after checking it holds each row's time in UTC. */
const rows = (csv: string) =>
  lines(csv).map((line, i) => {
    const cut = Math.max(line.lastIndexOf(','), line.lastIndexOf(';'));
    const [rest, utc] = [line.slice(0, cut), line.slice(cut + 1)];
    if (i === 0) expect(utc).toBe('time_utc');
    else {
      const [, y, mo, d, h, mi, s] = (/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(line) ?? []).map(Number);
      expect(utc).toBe(new Date(y, mo - 1, d, h, mi, s).toISOString().replace('.000Z', 'Z'));
    }
    return rest;
  });

describe('CSV export', () => {
  it('starts with a BOM, uses CRLF and a time column', () => {
    const csv = buildCsv([flow], local(8), local(12), settings);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(rows(csv)).toEqual(['time,Flow (°C)', '2026-10-30 08:00:00,30.5', '2026-10-30 09:00:00,31', '2026-10-30 10:00:00,32.25']);
  });

  it('one row per timestamp of any column, blank where a column has no point', () => {
    expect(rows(buildCsv([flow, power], local(8), local(12), settings))).toEqual([
      'time,Flow (°C),Power (W)',
      '2026-10-30 08:00:00,30.5,',
      '2026-10-30 08:30:00,,1200',
      '2026-10-30 09:00:00,31,',
      '2026-10-30 10:00:00,32.25,',
    ]);
  });

  it('can repeat the last value instead of leaving cells blank', () => {
    const lines = rows(buildCsv([flow, power], local(8), local(12), { ...settings, fill: 'previous' }));
    expect(lines[2]).toBe('2026-10-30 08:30:00,30.5,1200');
    expect(lines[3]).toBe('2026-10-30 09:00:00,31,1200');
  });

  it('starts with the values carried into the window', () => {
    expect(rows(buildCsv([flow, power], local(9, 15), local(12), settings))).toEqual([
      'time,Flow (°C),Power (W)',
      '2026-10-30 09:15:00,31,1200',
      '2026-10-30 10:00:00,32.25,',
    ]);
  });

  it('leaves out points at or after the window end', () => {
    expect(rows(buildCsv([flow], local(8), local(10), settings))).toHaveLength(3);
  });

  it('supports a semicolon separator with decimal commas', () => {
    const lines = rows(buildCsv([flow], local(8), local(12), { separator: ';', decimal: ',', fill: 'blank' }));
    expect(lines[0]).toBe('time;Flow (°C)');
    expect(lines[3]).toBe('2026-10-30 10:00:00;32,25');
  });

  it('quotes fields that contain the separator or quotes', () => {
    const odd = { header: 'Flow, "main" (°C)', t: [local(8)], v: [1.5] };
    expect(rows(buildCsv([odd], local(8), local(9), { ...settings, decimal: ',' }))).toEqual([
      'time,"Flow, ""main"" (°C)"',
      '2026-10-30 08:00:00,"1,5"',
    ]);
  });

  it('stops spreadsheet programs reading a header as a formula', () => {
    const risky = { header: '=cmd()', t: [local(8)], v: [1] };
    expect(rows(buildCsv([risky], local(8), local(9), settings))[0]).toBe("time,'=cmd()");
  });

  it('drops floating-point noise', () => {
    const noisy = { header: 'x', t: [local(8)], v: [0.1 + 0.2] };
    expect(rows(buildCsv([noisy], local(8), local(9), settings))[1]).toBe('2026-10-30 08:00:00,0.3');
  });
  it('keeps text cells from being read as formulas', () => {
    const mode = { header: 'Mode', t: [local(8), local(9)], v: [NaN, NaN], s: ['=1+1', ''] };
    const level = { header: 'Level', t: [local(8)], v: [-5] };
    expect(rows(buildCsv([mode, level], local(8), local(10), settings))).toEqual([
      'time,Mode,Level',
      "2026-10-30 08:00:00,'=1+1,-5",
      '2026-10-30 09:00:00,,',
    ]);
  });

  it('keeps pie names and units from being read as formulas', () => {
    const csv = buildPieCsv([{ name: '=cmd', value: 2, unit: '@SUM(1)', share: 100 }], settings);
    expect(lines(csv)[1]).toBe("'=cmd,2,'@SUM(1),100");
  });

  it('ends each row with the time in UTC', () => {
    const utc = { header: 'x', t: [Date.UTC(2026, 9, 25, 0, 30)], v: [1] };
    const csv = lines(buildCsv([utc], utc.t[0], utc.t[0] + 1, settings));
    expect(csv[0]).toBe('time,x,time_utc');
    expect(csv[1].endsWith(',1,2026-10-25T00:30:00Z')).toBe(true);
  });

  it.skipIf(!autumn)('tells apart the two rows of the hour repeated when clocks go back', () => {
    const change = autumn?.at ?? 0;
    const t = hours(midnight(change), midnight(change, 1));
    const csv = lines(buildCsv([{ header: 'Energy (kWh)', t, v: t.map((_, i) => i) }], t[0], midnight(change, 1), settings)).slice(1);
    expect(csv).toHaveLength(25);
    const local = csv.map((line) => line.split(',')[0]);
    const utc = csv.map((line) => line.split(',')[2]);
    // The hour before the change and the hour after it read the same on the local clock.
    const twice = local.filter((time, i) => local.indexOf(time) !== i);
    expect(twice).toHaveLength(1);
    expect(new Set(utc).size).toBe(25);
  });
});
