import type { ScaleSide } from './config';

/** Units that convert into each other by a factor, so they can share one scale. */
const FAMILIES: Record<string, [family: string, factor: number]> = {
  W: ['power', 1],
  kW: ['power', 1e3],
  MW: ['power', 1e6],
  Wh: ['energy', 1],
  kWh: ['energy', 1e3],
  MWh: ['energy', 1e6],
};

/** Whether two units belong to one family, such as W and kW. */
export function sameFamily(a: string, b: string): boolean {
  return Boolean(FAMILIES[a] && FAMILIES[b] && FAMILIES[a][0] === FAMILIES[b][0]);
}

/**
 * The scale a row draws on when its `y_axis` names none: `left` for the first
 * unit, `right` for the second, `unit:<unit>` after that. Units of one family
 * share the first one's scale. `units` collects the units met so far, in order.
 */
export function scaleId(unit: string, units: string[]): string {
  let u = units.indexOf(unit);
  if (u < 0) u = units.findIndex((other) => sameFamily(other, unit));
  if (u < 0) u = units.push(unit) - 1;
  return u === 0 ? 'left' : u === 1 ? 'right' : `unit:${units[u]}`;
}

/**
 * The side a scale has when none is set: the first unit's scale on the right and
 * the second's on the left (their ids, `left` and `right`, are kept from v0.9.1
 * YAML), the others without numbers.
 */
export const defaultSide = (id: string): ScaleSide => (id === 'left' ? 'right' : id === 'right' ? 'left' : 'none');

/**
 * Where each scale writes its numbers, one scale per side: each on its
 * defaultSide, unless `sideOf` gives a side.
 * A side given there beats the scale that holds it by default; otherwise the
 * first scale keeps it.
 */
export function scaleSides(ids: string[], sideOf: (id: string) => ScaleSide | undefined): ScaleSide[] {
  const out: ScaleSide[] = ids.map(() => 'none');
  const taken = new Set<ScaleSide>(['none']);
  for (const byHand of [true, false]) {
    ids.forEach((id, i) => {
      const set = sideOf(id);
      const side = set ?? defaultSide(id);
      if ((set !== undefined) === byHand && !taken.has(side)) {
        taken.add(side);
        out[i] = side;
      }
    });
  }
  return out;
}

/**
 * The `side` to write for each scale after `chosen` (a scale id, or 'none') is
 * picked for one side, given the sides `now` from scaleSides. The scale that had
 * that side takes the picked scale's old side, so picking the other side's scale
 * swaps them. A side equal to the scale's default is left unset.
 */
export function pickSide(ids: string[], now: ScaleSide[], side: 'left' | 'right', chosen: string): (ScaleSide | undefined)[] {
  const from = now[ids.indexOf(chosen)] ?? 'none';
  return ids.map((id, i) => {
    const want = id === chosen ? side : now[i] === side ? from : now[i];
    return want === defaultSide(id) ? undefined : want;
  });
}

/** What a value in `from` is multiplied by to draw it in `to`: 0.001 from W to kW; 1 when they do not convert. */
export function unitFactor(from: string, to: string): number {
  if (from === to || !sameFamily(from, to)) return 1;
  return FAMILIES[from][1] / FAMILIES[to][1];
}

/**
 * Values brought into one unit per family, the first such unit met (W and kW
 * into the first of them), so that shares of a pie compare like with like.
 * Units outside the families stay as they are.
 */
export function inCommonUnits(items: { value: number; unit: string }[]): number[] {
  const bases: string[] = [];
  return items.map(({ value, unit }) => {
    if (!sameFamily(unit, unit)) return value;
    let base = bases.find((other) => sameFamily(other, unit));
    if (!base) {
      base = unit;
      bases.push(unit);
    }
    return value * unitFactor(unit, base);
  });
}
