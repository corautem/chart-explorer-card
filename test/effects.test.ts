import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/config';
import { buildDebugReport, debugEffects, redactConfig, resetDebug } from '../src/debug';
import { fromForm, toForm } from '../src/editor/schema';
import { onDay, PackError, PACKS, peaks, readPack, santaLegs, type Scene } from '../src/effects';

const at = (month: number, day: number, hour = 12, minute = 0) => new Date(2026, month - 1, day, hour, minute);
const plot = { left: 40, top: 10, right: 440, bottom: 210 };
const half = () => 0.5;

const [santa, fireworks] = PACKS;
const bunny = {
  chart_explorer_effect: 1,
  id: 'spring-hare',
  name: 'Spring hare',
  author: 'A tester',
  dates: ['03-20/04-20', '02-29'],
  kind: 'rider',
  sprite: { width: 40, height: 30, shapes: [{ d: 'M2 30Q20 2 38 30Z', fill: '#8d6e63' }, { d: 'M4 30H36', stroke: '#333' }] },
  drop: { width: 10, height: 12, shapes: [{ d: 'M0 6a5 6 0 1 0 10 0a5 6 0 1 0-10 0', fill: '#fdd835' }] },
};
const sparks = { chart_explorer_effect: 1, id: 'gold-rain', name: 'Gold rain', kind: 'bursts', colors: ['#fdd835', '#fff'] };
/** The field readPack names for a text that breaks the format. */
const refused = (value: unknown): string | undefined => {
  try {
    readPack(value);
    return undefined;
  } catch (error) {
    return error instanceof PackError ? error.where : 'another error';
  }
};

describe('the days of the effects', () => {
  it('Santa from the first minute of 24 December to the last of the 25th, on the device clock', () => {
    expect(onDay(santa, at(12, 23, 23, 59))).toBe(false);
    expect(onDay(santa, at(12, 24, 0, 0))).toBe(true);
    expect(onDay(santa, at(12, 25, 23, 59))).toBe(true);
    expect(onDay(santa, at(12, 26, 0, 0))).toBe(false);
  });

  it('fireworks on 31 December and 1 January, a span over New Year', () => {
    expect(onDay(fireworks, at(12, 30, 23, 59))).toBe(false);
    expect(onDay(fireworks, at(12, 31, 0, 0))).toBe(true);
    expect(onDay(fireworks, at(1, 1, 23, 59))).toBe(true);
    expect(onDay(fireworks, at(1, 2, 0, 0))).toBe(false);
  });

  it('single days and spans together, and every day without dates', () => {
    const hare = readPack(bunny);
    expect([at(3, 19), at(3, 20), at(4, 20), at(4, 21)].map((day) => onDay(hare, day))).toEqual([false, true, true, false]);
    expect(onDay(hare, new Date(2028, 1, 29))).toBe(true);
    expect(onDay(readPack(sparks), at(7, 1))).toBe(true);
  });
});

describe('a pasted effect', () => {
  it('is built again from the fields of the format', () => {
    expect(readPack(bunny)).toEqual(bunny);
    expect(readPack(sparks)).toEqual(sparks);
    expect(readPack(JSON.parse(JSON.stringify(PACKS[0]).replace('"santa"', '"santa-two"'))).sprite).toEqual(santa.sprite);
  });

  it('is refused with the field that does not fit', () => {
    const shape = (extra: object) => ({ ...bunny, sprite: { ...bunny.sprite, shapes: [{ d: 'M0 0H4', fill: '#000', ...extra }] } });
    const cases: [unknown, string][] = [
      ['text', 'effect'],
      [[bunny], 'effect'],
      [{ ...bunny, onload: 'x' }, 'effect'],
      [{ ...bunny, __proto__: null, constructor: 1 }, 'effect'],
      // A pasted __proto__ is a key of its own, as JSON.parse makes it.
      [JSON.parse(JSON.stringify(bunny).replace('{', '{"__proto__":{"kind":"bursts"},')), 'effect'],
      // More path than a drawing may hold, in one shape or over several.
      [{ ...bunny, sprite: { ...bunny.sprite, shapes: [0, 1].map(() => ({ d: 'M0 0' + 'h1'.repeat(800), fill: '#000' })) } }, 'sprite.shapes'],
      [{ ...bunny, drop: { width: 8, height: 8, shapes: [{ d: 'M0 0' + 'h1'.repeat(200), fill: '#000' }] } }, 'drop.shapes'],
      [{ ...bunny, chart_explorer_effect: 2 }, 'chart_explorer_effect'],
      [{ ...bunny, id: 'Spring Hare' }, 'id'],
      [{ ...bunny, id: 'santa' }, 'id'],
      [{ ...bunny, id: 'off' }, 'id'],
      [{ ...bunny, id: 'a'.repeat(31) }, 'id'],
      [{ ...bunny, name: '' }, 'name'],
      [{ ...bunny, name: '   ' }, 'name'],
      [{ ...bunny, name: '<img src=x onerror=alert(1)>' }, 'name'],
      [{ ...bunny, name: 'a'.repeat(41) }, 'name'],
      [{ ...bunny, author: 7 }, 'author'],
      [{ ...bunny, dates: [] }, 'dates'],
      [{ ...bunny, dates: '12-24' }, 'dates'],
      [{ ...bunny, dates: ['12-24', '02-30'] }, 'dates[1]'],
      [{ ...bunny, dates: ['13-01'] }, 'dates[0]'],
      [{ ...bunny, dates: ['12-24/12-25/12-26'] }, 'dates[0]'],
      [{ ...bunny, dates: Array(13).fill('12-24') }, 'dates'],
      [{ ...bunny, kind: 'script' }, 'kind'],
      [{ ...bunny, colors: ['#fff'] }, 'colors'],
      [{ ...sparks, sprite: bunny.sprite }, 'sprite'],
      [{ ...sparks, colors: ['red'] }, 'colors[0]'],
      [{ ...sparks, colors: ['#fff', 'url(https://example.com/a)'] }, 'colors[1]'],
      [{ ...sparks, colors: [] }, 'colors'],
      [{ ...bunny, sprite: undefined }, 'sprite'],
      [{ ...bunny, sprite: { ...bunny.sprite, href: 'https://example.com/a.svg' } }, 'sprite'],
      [{ ...bunny, sprite: { ...bunny.sprite, width: 2000 } }, 'sprite.width'],
      [{ ...bunny, sprite: { ...bunny.sprite, height: '30' } }, 'sprite.height'],
      [{ ...bunny, sprite: { ...bunny.sprite, shapes: Array(41).fill(bunny.sprite.shapes[0]) } }, 'sprite.shapes'],
      [shape({ d: 'M0 0H4" onload="x' }), 'sprite.shapes[0].d'],
      [shape({ d: 'url(https://example.com)' }), 'sprite.shapes[0].d'],
      [shape({ d: `M${'1 '.repeat(1001)}` }), 'sprite.shapes[0].d'],
      [shape({ fill: 'javascript:alert(1)' }), 'sprite.shapes[0].fill'],
      [shape({ stroke: 'var(--x)' }), 'sprite.shapes[0].stroke'],
      [shape({ fill: undefined }), 'sprite.shapes[0]'],
      [shape({ class: 'x' }), 'sprite.shapes[0]'],
      [{ ...bunny, drop: { ...bunny.drop, shapes: 'M0 0' } }, 'drop.shapes'],
    ];
    for (const [value, where] of cases) expect(refused(value), JSON.stringify(value).slice(0, 80)).toBe(where);
  });
});

describe("Santa's route", () => {
  const line = Array.from({ length: 41 }, (_, i): [number, number] => [40 + i * 10, 100 + (i % 2) * 6]);

  it('flies straight through a chart with no lines or bars', () => {
    const legs = santaLegs({ plot, lines: [], bars: [] }, 480, 1, half);
    expect(legs).toHaveLength(1);
    expect(legs[0].pts[0][0]).toBeLessThan(0);
    expect(legs[0].pts[2][0]).toBeGreaterThan(480);
  });

  it('rides about a third of a line, on its points, in the direction of travel', () => {
    for (const dir of [1, -1] as const) {
      const [arrive, ride, leave] = santaLegs({ plot, lines: [line], bars: [] }, 480, dir, half);
      expect(ride.ride).toBe(true);
      expect(arrive.pts.at(-1)).toEqual(ride.pts[0]);
      expect(leave.pts[0]).toEqual(ride.pts.at(-1));
      const xs = ride.pts.map((point) => point[0]);
      expect(xs).toEqual([...xs].sort((a, b) => dir * (a - b)));
      expect(Math.abs(xs.at(-1)! - xs[0])).toBeGreaterThanOrEqual(400 * 0.35);
      expect(Math.abs(xs.at(-1)! - xs[0])).toBeLessThan(400 * 0.5);
      for (const point of ride.pts) expect(line).toContainEqual(point);
    }
  });

  it('sits on a bar top and leaves from it', () => {
    const [arrive, leave] = santaLegs({ plot, lines: [], bars: [[120, 60]] }, 480, 1, half);
    expect(arrive.pts.at(-1)).toEqual([120, 60]);
    expect(arrive.sit).toBeGreaterThan(0);
    expect(leave.pts[0]).toEqual([120, 60]);
  });
});

describe('where fireworks rise', () => {
  it('from the highest marks, or the bottom of an empty plot', () => {
    const scene: Scene = { plot, lines: [[[50, 200], [60, 190], [70, 30]]], bars: [[300, 20], [320, 180]] };
    expect(peaks(scene, 2, () => 0)).toEqual([[300, 20], [300, 20]]);
    expect(peaks(scene, 2, () => 0.99)).toEqual([[70, 30], [70, 30]]);
    for (const [x, y] of peaks({ plot, lines: [], bars: [] }, 4)) {
      expect(y).toBe(plot.bottom);
      expect(x).toBeGreaterThan(plot.left);
      expect(x).toBeLessThan(plot.right);
    }
  });
});

describe('the effects in the debug report', () => {
  it('keeps the fixed choices readable, replaces anything else, and lists the decisions', () => {
    resetDebug();
    expect(redactConfig({ effects: ['santa', 'fireworks'], effects_on_days: false, effects_speed: 150, effects_every: 2 })).toEqual({ effects: ['santa', 'fireworks'], effects_on_days: false, effects_speed: 150, effects_every: 2 });
    expect(redactConfig({ effects: 'Okapi' })).toEqual({ effects: 'text1' });
    // A pasted effect keeps its numbers and colours; its id, names and path data are replaced.
    const redacted = JSON.stringify(redactConfig({ effects: ['spring-hare'], effects_packs: [bunny] }));
    for (const secret of ['spring-hare', 'Spring hare', 'A tester', 'M2 30', '03-20']) expect(redacted).not.toContain(secret);
    expect(redacted).toContain('#8d6e63');
    debugEffects('playing santa');
    const report = buildDebugReport({ version: '1.0.0', deviceZone: 'Etc/GMT-2', effects: 'browser switch on, device asks for reduced motion: no' });
    expect(report).toContain('Device time zone: UTC+02:00 all year');
    expect(report).toContain('Home Assistant time zone: unknown');
    expect(report).toContain('Effects: browser switch on, device asks for reduced motion: no');
    expect(report).toMatch(/Effects on this page: playing santa \(\d\d:\d\d:\d\d\)/);
    resetDebug();
  });
});

describe('the effects setting', () => {
  it('never starts again before the duration is over, and takes the speed in per cent', () => {
    const made = normalizeConfig({ entities: ['sensor.a'] });
    expect([made.effectsDuration, made.effectsEvery, made.effectsSpeed]).toEqual([0.25, 5, 100]);
    expect(normalizeConfig({ entities: ['sensor.a'], effects_every: 0.1 }).effectsEvery).toBe(0.25);
    expect(normalizeConfig({ entities: ['sensor.a'], effects_duration: 5, effects_every: 4 }).effectsEvery).toBe(5);
    expect(normalizeConfig({ entities: ['sensor.a'], effects_speed: 5 }).effectsSpeed).toBe(25);
    expect(normalizeConfig({ entities: ['sensor.a'], effects_speed: 9000 }).effectsSpeed).toBe(400);
    expect(normalizeConfig({ entities: ['sensor.a'], effects_speed: 'fast' as never }).effectsSpeed).toBe(160);
    expect(() => normalizeConfig({ entities: ['sensor.a'], effects_speed: 'warp' as never })).toThrow(/effects_speed/);
  });

  it('keeps off through the editor, and drops the list when it is the default again', () => {
    const off = { entities: ['sensor.a'], effects: 'off' as const };
    expect(fromForm(toForm(off), off, ['sensor.a']).effects).toBe('off');
    expect(fromForm({ ...toForm(off), effects: ['santa', 'fireworks'] }, off, ['sensor.a']).effects).toBeUndefined();
  });

  it('plays Santa and fireworks on their days unless set, and refuses an effect it does not know', () => {
    const made = normalizeConfig({ entities: ['sensor.a'] });
    expect([made.effects, made.effectsOnDays, made.effectsRandom]).toEqual([[santa, fireworks], true, false]);
    expect(normalizeConfig({ entities: ['sensor.a'], effects: 'off' }).effects).toEqual([]);
    expect(normalizeConfig({ entities: ['sensor.a'], effects: false as never }).effects).toEqual([]);
    expect(normalizeConfig({ entities: ['sensor.a'], effects: ['fireworks', 'santa', 'fireworks'] }).effects).toEqual([fireworks, santa]);
    expect(() => normalizeConfig({ entities: ['sensor.a'], effects: ['snow'] })).toThrow(/effects must be one of: off, santa, fireworks\./);
    expect(() => normalizeConfig({ entities: ['sensor.a'], effects: 7 as never })).toThrow(/effects/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], effects_random: 'yes' as never })).toThrow(/effects_random/);
  });

  it('takes pasted effects by their id, and refuses a card whose pasted effect breaks the format', () => {
    const made = normalizeConfig({ entities: ['sensor.a'], effects: ['spring-hare', 'santa'], effects_packs: [bunny], effects_on_days: false, effects_random: true });
    expect(made.effects.map((pack) => pack.id)).toEqual(['spring-hare', 'santa']);
    expect([made.effectsOnDays, made.effectsRandom]).toEqual([false, true]);
    expect(() => normalizeConfig({ entities: ['sensor.a'], effects: ['spring-hare'] })).toThrow(/effects must be one of/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], effects_packs: [bunny, { ...sparks, colors: ['red'] }] })).toThrow('Effect 2 of effects_packs does not fit the format: check colors[0].');
    expect(() => normalizeConfig({ entities: ['sensor.a'], effects_packs: Array(11).fill(sparks) })).toThrow(/at most 10/);
    expect(() => normalizeConfig({ entities: ['sensor.a'], effects_packs: [sparks, sparks] })).toThrow('Effect 2 of effects_packs does not fit the format: check id.');
    expect(() => normalizeConfig({ entities: ['sensor.a'], effects_packs: 'x' as never })).toThrow(/effects_packs/);
  });

  it('still reads the single words of the test builds', () => {
    expect(normalizeConfig({ entities: ['sensor.a'], effects: 'seasonal' }).effects).toEqual([santa, fireworks]);
    const one = normalizeConfig({ entities: ['sensor.a'], effects: 'santa' });
    expect([one.effects, one.effectsOnDays]).toEqual([[santa], false]);
    const form = toForm({ entities: ['sensor.a'], effects: 'fireworks' });
    expect([form.effects, form.effects_on_days]).toEqual([['fireworks'], false]);
    expect(fromForm(form, { entities: ['sensor.a'], effects: 'fireworks' }, ['sensor.a'])).toMatchObject({ effects: ['fireworks'], effects_on_days: false });
  });

  it('is written by the editor only when it differs from the default', () => {
    const base = { entities: ['sensor.a'] };
    expect(toForm(base).effects).toEqual(['santa', 'fireworks']);
    const out = fromForm({ ...toForm(base), effects: ['fireworks', 'spring-hare'], effects_packs: [bunny], effects_random: true }, base, ['sensor.a']);
    expect(out).toMatchObject({ effects: ['fireworks', 'spring-hare'], effects_packs: [bunny], effects_random: true });
    expect('effects_on_days' in out).toBe(false);
    const plain = fromForm(toForm(base), base, ['sensor.a']);
    expect(['effects', 'effects_packs', 'effects_random'].some((key) => key in plain)).toBe(false);
  });

  it('reads every example of docs/effects.md', () => {
    const page = readFileSync(new URL('../docs/effects.md', import.meta.url), 'utf8');
    const examples = [...page.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
    expect(examples.map((example) => readPack(example).id)).toEqual(['gold-rain', 'paper-boat']);
  });
});
