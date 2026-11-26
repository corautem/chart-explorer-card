import { describe, expect, it } from 'vitest';
import { donutTotal } from '../src/chart/pie';

const kwh = (drawn: number) => ({ meter: true, unit: 'kWh', drawn });

describe('the donut total', () => {
  it('adds meters in one unit', () => {
    expect(donutTotal([kwh(2), kwh(3.5)], 600, 300, 1)).toMatchObject({ total: 5.5, unit: 'kWh' });
  });

  it('gives one total in the first slice unit for Wh and kWh slices', () => {
    // The card has already brought the Wh value into kWh: 500 Wh is drawn as 0.5.
    const shown = donutTotal([kwh(2), { meter: true, unit: 'Wh', drawn: 0.5 }], 600, 300, 1);
    expect(shown).toMatchObject({ total: 2.5, unit: 'kWh' });
  });

  it('gives none for a slice in another unit family', () => {
    expect(donutTotal([kwh(2), { meter: true, unit: 'm³', drawn: 3 }], 600, 300, 1)).toBeUndefined();
  });

  it('gives none when a slice is not a meter', () => {
    expect(donutTotal([kwh(2), { meter: false, unit: 'kWh', drawn: 3 }], 600, 300, 1)).toBeUndefined();
  });

  it('gives none without slices or without a unit', () => {
    expect(donutTotal([], 600, 300, 1)).toBeUndefined();
    expect(donutTotal([{ meter: true, unit: '', drawn: 1 }], 600, 300, 1)).toBeUndefined();
  });

  it('gives none when the hole is under 30 px', () => {
    expect(donutTotal([kwh(2)], 100, 60, 1)).toBeUndefined();
    expect(donutTotal([kwh(2)], 600, 300, 1)?.hole).toBeGreaterThanOrEqual(30);
  });
});
