import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  TimeFormatter,
  csvTime,
  fileStamp,
  fromDatetimeLocal,
  isLocalMidnight,
  toDatetimeLocal,
} from '../src/time/format';
import { exportFileName } from '../src/export/filename';
import { localizer, type Stretch } from '../src/localize';

const { durationName, stretchLabel, totalLabel } = localizer();
import { NumberFormatter, decimalsOf, stateToNumber } from '../src/number';

const local = (y: number, m: number, d: number, h = 0, min = 0, s = 0) =>
  new Date(y, m - 1, d, h, min, s).getTime();
const now = local(2026, 10, 30, 14, 25);

describe('range label', () => {
  const fmt = new TimeFormatter('en-GB', '24');
  // The cursor's and a moment's labels read the clock to leave out this year, so the clock is held at `now`: these dates gain a year from 1 January 2027.
  beforeAll(() => {
    vi.useFakeTimers({ now, toFake: ['Date'] });
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  it('matches the agreed format for a calendar week', () => {
    const w = { start: local(2026, 10, 26), end: local(2026, 11, 2) };
    expect(fmt.rangeLabel(w, true, now)).toBe('Mon 26 Oct 00:00 - Sun 1 Nov 23:59');
  });

  it('drops the repeated date within one day', () => {
    const w = { start: local(2026, 10, 30, 8), end: local(2026, 10, 30, 14) };
    expect(fmt.rangeLabel(w, false, now)).toBe('Fri 30 Oct 08:00 - 14:00');
  });

  it('adds the year when it is not this year', () => {
    const w = { start: local(2025, 1, 1), end: local(2026, 1, 1) };
    // British English adds a comma after the weekday when the year is shown.
    expect(fmt.rangeLabel(w, true, now)).toMatch(/^Wed,? 1 Jan 2025 00:00 - Wed,? 31 Dec 2025 23:59$/);
  });

  it('follows a 12-hour setting', () => {
    const twelve = new TimeFormatter('en-GB', '12');
    const w = { start: local(2026, 10, 30, 13), end: local(2026, 10, 30, 15) };
    expect(twelve.rangeLabel(w, false, now)).toMatch(/^Fri 30 Oct 1:00\s?pm - 3:00\s?pm$/i);
  });

  it('writes US English the American way', () => {
    const us = new TimeFormatter('en', 'language');
    const w = { start: local(2026, 10, 27, 20, 5), end: local(2026, 10, 28, 8) };
    // A 12-hour clock without a leading zero, and the weekday before the day on the axis.
    expect(us.rangeLabel(w, false, now)).toMatch(/^Tue, Oct 27 8:05\sPM - Wed, Oct 28 8:00\sAM$/);
    expect(us.hourLabel(6)).toMatch(/^6:00\sAM$/);
    expect(us.axisLabel(local(2026, 10, 27), 24 * 3_600_000)).toBe('Tue 27');
    expect(us.cursorLabel(local(2026, 10, 27, 20, 5, 9), 3_600_000, false)).toMatch(/^Tue, Oct 27 8:05:09\sPM$/);
  });

  it('writes a moment in a stretch with seconds on short windows and the date on another day', () => {
    const hour = 3_600_000;
    const at = local(2026, 10, 30, 14, 25, 30);
    expect(fmt.momentLabel(at, at, hour)).toBe('14:25:30');
    expect(fmt.momentLabel(at, at, 2 * hour)).toBe('14:25:30');
    expect(fmt.momentLabel(at, at, 6 * hour)).toBe('14:25');
    expect(fmt.momentLabel(local(2026, 10, 29, 14, 25), at, 6 * hour)).toBe('Thu 29 Oct 14:25');
  });

  it('keeps the leading zero on a 24-hour clock and other languages as they are', () => {
    expect(new TimeFormatter('en', '24').hourLabel(6)).toBe('06:00');
    expect(new TimeFormatter('de', 'language').axisLabel(local(2026, 10, 27), 24 * 3_600_000)).toBe('Di., 27.');
  });

  it('labels midnight ticks with dates and others with times', () => {
    const day = 24 * 3_600_000;
    expect(fmt.axisLabel(local(2026, 10, 30, 6), day)).toBe('06:00');
    expect(fmt.axisLabel(local(2026, 10, 30), day)).toBe('Fri 30');
    expect(fmt.axisLabel(local(2026, 10, 30), 30 * day)).toBe('30 Oct');
    expect(fmt.axisLabel(local(2026, 11, 1), 365 * day)).toBe('Nov');
    expect(fmt.axisLabel(local(2027, 1, 1), 365 * day)).toBe('2027');
  });
});

describe('machine formats', () => {
  it('CSV times are local YYYY-MM-DD HH:mm:ss', () => {
    expect(csvTime(local(2026, 3, 5, 7, 8, 9))).toBe('2026-03-05 07:08:09');
  });

  it('file stamps', () => {
    expect(fileStamp(local(2026, 10, 30, 9, 5), false)).toBe('2026-10-30');
    expect(fileStamp(local(2026, 10, 30, 9, 5), true)).toBe('2026-10-30_0905');
  });

  it('datetime-local values round-trip', () => {
    const t = local(2026, 10, 30, 23, 45);
    expect(toDatetimeLocal(t)).toBe('2026-10-30T23:45');
    expect(fromDatetimeLocal('2026-10-30T23:45')).toBe(t);
    expect(fromDatetimeLocal('garbage')).toBeUndefined();
  });

  it('detects local midnight', () => {
    expect(isLocalMidnight(local(2026, 10, 30))).toBe(true);
    expect(isLocalMidnight(local(2026, 10, 30, 0, 1))).toBe(false);
  });
});

describe('export file names', () => {
  it('whole days use dates, with the last day as the end', () => {
    const w = { start: local(2026, 10, 26), end: local(2026, 11, 2) };
    expect(exportFileName('Heating', w, 'csv')).toBe('Heating_2026-10-26_2026-11-01.csv');
  });

  it('other windows add the time, and "chart" stands in for a missing title', () => {
    const w = { start: local(2026, 10, 30, 8), end: local(2026, 10, 30, 14, 30) };
    expect(exportFileName(undefined, w, 'png')).toBe('chart_2026-10-30_0800_2026-10-30_1430.png');
  });

  it('replaces characters that file systems reject', () => {
    const w = { start: local(2026, 10, 26), end: local(2026, 10, 27) };
    expect(exportFileName('Flow/Return: "a"?', w, 'csv')).toBe('Flow-Return- -a-_2026-10-26_2026-10-26.csv');
  });
});

describe('numbers', () => {
  it('formats with the profile number format', () => {
    expect(new NumberFormatter({ language: 'en-GB' }).format(1234.5, 1)).toBe('1,234.5');
    expect(new NumberFormatter({ language: 'en-GB', number_format: 'decimal_comma' }).format(1234.5, 1)).toBe('1.234,5');
    expect(new NumberFormatter({ language: 'en-GB', number_format: 'none' }).format(1234.5, 1)).toBe('1234.5');
  });

  it('keeps the decimals written in the state', () => {
    expect(decimalsOf('21.50')).toBe(2);
    expect(decimalsOf('7')).toBe(0);
    expect(decimalsOf('on')).toBeUndefined();
  });

  it('turns text states into gaps', () => {
    expect(stateToNumber('21.5')).toBe(21.5);
    expect(stateToNumber('unavailable')).toBeNaN();
    expect(stateToNumber('')).toBeNaN();
    expect(stateToNumber(undefined)).toBeNaN();
  });
});

describe('state times wording', () => {
  const MIN = 60_000;
  const stretch = (s: Partial<Stretch>): Stretch => ({ start: '06:00', end: '06:40', length: 40 * MIN, startOpen: false, endOpen: false, ongoing: false, ...s });
  const cases: [string, Stretch, string, string, string][] = [
    ['ended', stretch({}), '06:00 – 06:40', 'for 40 min', '06:00 – 06:40 · 40 min'],
    ['ongoing', stretch({ start: '16:40', length: 13 * MIN, ongoing: true }), 'since 16:40', 'for 13 min', 'since 16:40 · 13 min'],
    ['began before the data', stretch({ start: '16:53', end: '17:20', length: 27 * MIN, startOpen: true }), 'until 17:20', 'over 27 min', 'until 17:20'],
    ['lasts past the data', stretch({ start: '22:10', end: '23:59', length: 110 * MIN, endOpen: true }), 'from 22:10', 'over 1 h 50 min', 'from 22:10'],
    ['began before the data and still holds', stretch({ start: '08:00', length: 540 * MIN, startOpen: true, ongoing: true }), 'since before 08:00', 'over 9 h', 'since before 08:00'],
    ['the whole window', stretch({ length: 1440 * MIN, startOpen: true, endOpen: true }), 'whole window', 'over 1 d', 'whole window'],
  ];
  it.each(cases)('%s', (_, s, startEnd, duration, both) => {
    expect(stretchLabel('start_end', s)).toBe(startEnd);
    expect(stretchLabel('duration', s)).toBe(duration);
    expect(stretchLabel('both', s)).toBe(both);
  });

  it('writes lengths and totals', () => {
    expect([durationName(45_000), durationName(12 * MIN), durationName(88 * MIN), durationName(120 * MIN), durationName(76 * 60 * MIN)]).toEqual([
      '45 s',
      '12 min',
      '1 h 28 min',
      '2 h',
      '3 d 4 h',
    ]);
    expect(totalLabel(380 * MIN, undefined)).toBe('6 h 20 min in view');
    expect(totalLabel(380 * MIN, 8)).toBe('6 h 20 min in view · 8 times');
    expect(totalLabel(40 * MIN, 1, 'Heating')).toBe('Heating: 40 min in view · once');
    expect(totalLabel(0, 0, 'Heating')).toBe('Heating: none in view');
  });
});
