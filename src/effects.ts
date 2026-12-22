/**
 * Seasonal effects: sprites on a canvas under the chart. They read where the
 * lines and bars are and never change the chart or its data. Nothing here
 * loads a file or calls a server; the sprites are SVG path data drawn here, so
 * they look the same on every device.
 */
import { debugEffects } from './debug';
import type { EChartsType } from './chart/echarts';

/** One shape of a sprite: SVG path data with a fill or a stroke colour. */
interface Shape {
  d: string;
  fill?: string;
  stroke?: string;
}
/** A drawing in its own box, facing right, standing on the bottom edge. */
export interface Sprite {
  width: number;
  height: number;
  shapes: Shape[];
}
/**
 * One effect as plain data, the format people share (docs/effects.md). A rider flies in, rides a line or sits
 * on a bar and leaves its drop behind; bursts rise from the highest marks and burst in the colours.
 */
export interface Pack {
  chart_explorer_effect: 1;
  id: string;
  name: string;
  author?: string;
  /** Month-day, or from/to; in the device's own time. None plays every day. */
  dates?: string[];
  kind: 'rider' | 'bursts';
  sprite?: Sprite;
  drop?: Sprite;
  colors?: string[];
  /** A rider tows them on a banner; bursts form them with one more burst. */
  words?: string;
  /** Over the chart, or under its lines and bars. Left out, bursts and effects with words play over it and other riders under it. */
  layer?: 'front' | 'behind';
}

// Drawn in a box 48 wide and 32 high, facing right, standing on y = 32.
const SLED: Shape[] = [
  { d: 'M7 22Q5 12 13 12Q20 12 19 22Z', fill: '#8d6e63' },
  { d: 'M20 22Q20 11 27 11Q34 11 34 22Z', fill: '#d32f2f' },
  { d: 'M20.4 17.5H33.6V19.5H20.4Z', fill: '#263238' },
  { d: 'M24.4 7.5a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0', fill: '#f2c29b' },
  { d: 'M26 8.5Q29.5 16 32.6 8.5Q29.5 10.5 26 8.5Z', fill: '#f5f5f5', stroke: '#b0bec5' },
  { d: 'M24.2 6L21 0.8L32 6Z', fill: '#d32f2f' },
  { d: 'M23.6 5.2H32.4V7H23.6Z', fill: '#f5f5f5', stroke: '#b0bec5' },
  { d: 'M19.7 0.8a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0', fill: '#f5f5f5', stroke: '#b0bec5' },
  { d: 'M6 22H38V26.5H6Z', fill: '#b71c1c' },
  { d: 'M11 26.5V30.5M33 26.5V30.5M4 31H39Q45 31 45 24.5', stroke: '#6d4c41' },
];
// In a box 14 wide and 12 high.
const GIFT: Shape[] = [
  { d: 'M1 4.5H13V12H1Z', fill: '#2e7d32' },
  { d: 'M0 2H14V5H0Z', fill: '#388e3c' },
  { d: 'M6 2H8V12H6Z', fill: '#fdd835' },
  { d: 'M7 2Q3-1.5 3.6 2ZM7 2Q11-1.5 10.4 2Z', fill: '#fdd835' },
];

/** The built-in effects, in the same format as a pasted one. */
export const PACKS: readonly Pack[] = [
  { chart_explorer_effect: 1, id: 'santa', name: 'Santa', dates: ['12-24/12-25'], kind: 'rider', sprite: { width: 48, height: 32, shapes: SLED }, drop: { width: 14, height: 12, shapes: GIFT }, words: 'Merry Christmas' },
  { chart_explorer_effect: 1, id: 'fireworks', name: 'Fireworks', dates: ['12-31/01-01'], kind: 'bursts', colors: ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'], words: 'Happy New Year' },
];
/** Each item of effects_packs as its effect, or as the error naming what does not fit; an id used twice counts, since the list could only ever play the first. */
export function readPacks(items: readonly unknown[]): (Pack | PackError)[] {
  const ids = new Set<string>();
  return items.map((item) => {
    try {
      const pack = readPack(item);
      if (ids.has(pack.id)) throw new PackError('id');
      ids.add(pack.id);
      return pack;
    } catch (error) {
      return error instanceof PackError ? error : new PackError('effect');
    }
  });
}
/** Pasted effects one card keeps. */
export const PACK_LIMIT = 10;
/** Characters of a pasted effect's text; the built-in Santa is about 1,100. */
export const PACK_TEXT_LIMIT = 20_000;

/** True on the effect's days, by the device's clock; a from/to pair may run over New Year. */
export function onDay(pack: Pack, now: Date): boolean {
  if (!pack.dates) return true;
  const day = (now.getMonth() + 1) * 100 + now.getDate();
  return pack.dates.some((entry) => {
    const [from, to = from] = entry.split('/').map((part) => Number(part.replace('-', '')));
    return from <= to ? day >= from && day <= to : day >= from || day <= to;
  });
}

/** A pasted effect that breaks the format; `where` is the field, in the format's own fixed words; `newer` marks an effect of a later format. */
export class PackError extends Error {
  constructor(public readonly where: string, public readonly newer = false) {
    super(`effect: ${where}`);
  }
}

const COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
// SVG path commands and numbers only: nothing in a path can name a file, an address or a script.
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/;
const NAME = /^[^\x00-\x1f\x7f<>]+$/;
/** Characters of path in one drawing, all shapes together; the built-in sled has 332 and its present 75. */
const SPRITE_ROOM = 3000;
const DROP_ROOM = 400;
/** Characters of the words: a banner of this length still fits a narrow card. */
const WORDS_ROOM = 30;
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * A pasted effect checked and built again from the fields of the format, so nothing else in the text is kept.
 * Throws a PackError naming the first field that does not fit. The text is data only: it is never run,
 * loaded from an address or written as HTML.
 */
export function readPack(value: unknown): Pack {
  const fail = (where: string): never => {
    throw new PackError(where);
  };
  /** An object with no key the format does not have. */
  const object = (item: unknown, where: string, keys: string[]): Record<string, unknown> => {
    if (typeof item !== 'object' || item === null || Array.isArray(item) || Object.keys(item).some((key) => !keys.includes(key))) return fail(where);
    return item as Record<string, unknown>;
  };
  const text = (item: unknown, where: string, max: number, pattern: RegExp): string => (typeof item === 'string' && item.length <= max && pattern.test(item) ? item : fail(where));
  const list = (item: unknown, where: string, max: number): unknown[] => (Array.isArray(item) && item.length > 0 && item.length <= max ? item : fail(where));
  const size = (item: unknown, where: string): number => (typeof item === 'number' && item >= 4 && item <= 200 ? item : fail(where));
  const day = (item: string): boolean => {
    const [, month, date] = /^(\d\d)-(\d\d)$/.exec(item) ?? [];
    return Number(date) >= 1 && Number(date) <= (DAYS[Number(month) - 1] ?? 0);
  };
  const sprite = (item: unknown, where: string, room: number): Sprite => {
    const box = object(item, where, ['width', 'height', 'shapes']);
    // Every shape is drawn again on each frame, the drop once for each present lying on the chart.
    if (Array.isArray(box.shapes) && box.shapes.reduce((sum: number, shape) => sum + (typeof shape?.d === 'string' ? shape.d.length : 0), 0) > room) return fail(`${where}.shapes`);
    return {
      width: size(box.width, `${where}.width`),
      height: size(box.height, `${where}.height`),
      shapes: list(box.shapes, `${where}.shapes`, 40).map((entry, i) => {
        const at = `${where}.shapes[${i}]`;
        const shape = object(entry, at, ['d', 'fill', 'stroke']);
        if (shape.fill === undefined && shape.stroke === undefined) return fail(at);
        return {
          d: text(shape.d, `${at}.d`, 2000, PATH),
          ...(shape.fill !== undefined && { fill: text(shape.fill, `${at}.fill`, 7, COLOUR) }),
          ...(shape.stroke !== undefined && { stroke: text(shape.stroke, `${at}.stroke`, 7, COLOUR) }),
        };
      }),
    };
  };

  // A later format has a higher number and may have fields this one does not know, so the number is read before the fields.
  const format = (value as { chart_explorer_effect?: unknown } | null)?.chart_explorer_effect;
  if (typeof format === 'number' && format > 1) throw new PackError('chart_explorer_effect', true);
  const raw = object(value, 'effect', ['chart_explorer_effect', 'id', 'name', 'author', 'dates', 'kind', 'sprite', 'drop', 'colors', 'words', 'layer']);
  if (raw.chart_explorer_effect !== 1) fail('chart_explorer_effect');
  const id = text(raw.id, 'id', 30, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  // The built-in names, and off, the word the effects option reads on its own.
  if (['off', ...PACKS.map((pack) => pack.id)].includes(id)) fail('id');
  const kind = raw.kind === 'rider' || raw.kind === 'bursts' ? raw.kind : fail('kind');
  for (const key of kind === 'rider' ? ['colors'] : ['sprite', 'drop']) if (raw[key] !== undefined) fail(key);
  return {
    chart_explorer_effect: 1,
    id,
    name: text(raw.name, 'name', 40, NAME).trim() || fail('name'),
    ...(raw.author !== undefined && { author: text(raw.author, 'author', 40, NAME).trim() || fail('author') }),
    ...(raw.dates !== undefined && {
      dates: list(raw.dates, 'dates', 12).map((entry, i) => (typeof entry === 'string' && entry.split('/').length <= 2 && entry.split('/').every(day) ? entry : fail(`dates[${i}]`))),
    }),
    kind,
    ...(kind === 'rider' && { sprite: sprite(raw.sprite, 'sprite', SPRITE_ROOM) }),
    ...(kind === 'rider' && raw.drop !== undefined && { drop: sprite(raw.drop, 'drop', DROP_ROOM) }),
    ...(kind === 'bursts' && { colors: list(raw.colors, 'colors', 12).map((entry, i) => text(entry, `colors[${i}]`, 7, COLOUR)) }),
    ...(raw.words !== undefined && { words: text(raw.words, 'words', WORDS_ROOM, NAME).trim() || fail('words') }),
    ...(raw.layer !== undefined && { layer: raw.layer === 'front' || raw.layer === 'behind' ? raw.layer : fail('layer') }),
  };
}

// ---- The switch for this browser, kept outside the card config ----

const STORE = 'chart-explorer-card-effects';
/** Where the choice is held while storage is blocked: on the window, which the card's file and the editor's share. */
const unsaved = globalThis as { [STORE]?: 'on' | 'off' };

/** "off" stops every card's effects in this browser; "on" means the note about them was answered. */
export function browserEffects(): 'on' | 'off' | undefined {
  try {
    const saved = localStorage.getItem(STORE);
    if (saved === 'on' || saved === 'off') return saved;
  } catch {
    // Storage blocked: the choice made on this page, if any.
  }
  return unsaved[STORE];
}

export function setBrowserEffects(value: 'on' | 'off'): void {
  try {
    localStorage.setItem(STORE, value);
    delete unsaved[STORE];
  } catch {
    // Storage blocked: the choice holds until the page is reloaded, and the note shows again at the next visit.
    unsaved[STORE] = value;
  }
}

// ---- Where the chart's marks are ----

type Point = [x: number, y: number];
export interface Scene {
  plot: { left: number; top: number; right: number; bottom: number };
  /** Each line as its points from left to right, split where it has gaps. */
  lines: Point[][];
  /** The top middle of each bar; of the whole stack when bars are stacked. */
  bars: Point[];
}

interface Internals {
  getModel(): {
    getComponent(type: string, index: number): { coordinateSystem?: { getRect(): { x: number; y: number; width: number; height: number } } } | undefined;
    getSeries(): {
      id: string;
      subType: string;
      getData(): {
        count(): number;
        getLayout(key: string): ArrayLike<number> | undefined;
      };
    }[];
  };
}

/** A drawn bar: its time span, its top value and the scale it is measured on. */
interface DrawnBars {
  axisIndex: number;
  bars: { start: number; end: number; high: number }[];
}

/**
 * The main plot with its lines and bar tops in canvas pixels; a pie or heatmap gives the whole canvas and no marks.
 * The card draws its bars itself, so their tops come from its own list.
 */
export function readScene(chart: EChartsType, drawn: readonly DrawnBars[] = []): Scene {
  const scene: Scene = { plot: { left: 0, top: 0, right: chart.getWidth(), bottom: chart.getHeight() }, lines: [], bars: [] };
  try {
    // shortcut: getModel and the layouts are ECharts internals (6.1.0, pinned), so any surprise leaves the sprites flying only. Upgrade when ECharts gives series pixels through a public call.
    const model = (chart as unknown as Internals).getModel();
    const rect = model.getComponent('grid', 0)?.coordinateSystem?.getRect();
    if (!rect) return scene;
    const plot = { left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height };
    const inside = (x: number, y: number) => x >= plot.left && x <= plot.right && y >= plot.top - 1 && y <= plot.bottom + 1;
    const tops = new Map<number, number>();
    const lines: Point[][] = [];
    for (const series of model.getSeries()) {
      // Ids with two underscores are the card's helpers, such as the now line.
      if (series.subType !== 'line' || series.id.startsWith('__')) continue;
      {
        const flat = series.getData().getLayout('points') ?? [];
        let run: Point[] = [];
        for (let i = 0; i + 1 < flat.length; i += 2) {
          if (Number.isFinite(flat[i]) && Number.isFinite(flat[i + 1]) && inside(flat[i], flat[i + 1])) run.push([flat[i], flat[i + 1]]);
          else {
            if (run.length > 1) lines.push(run);
            run = [];
          }
        }
        if (run.length > 1) lines.push(run);
      }
    }
    for (const row of drawn) {
      for (const bar of row.bars) {
        const x = Math.round(Number(chart.convertToPixel({ xAxisIndex: 0 }, (bar.start + bar.end) / 2)));
        const top = Number(chart.convertToPixel({ yAxisIndex: row.axisIndex }, bar.high));
        // A bar under 2 px is no place to land.
        if (inside(x, top) && top < plot.bottom - 2) tops.set(x, Math.min(top, tops.get(x) ?? Infinity));
      }
    }
    return { plot, lines, bars: [...tops] };
  } catch {
    return scene;
  }
}

// ---- The animations: each returns a step that draws one frame and says whether more follow ----

type Step = (ctx: CanvasRenderingContext2D, dt: number) => boolean;
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const between = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Draws a sprite with its foot at the origin; the paths are parsed once per sprite. */
const parsed = new WeakMap<Sprite, Path2D[]>();
function draw(ctx: CanvasRenderingContext2D, sprite: Sprite, scale: number): void {
  let paths = parsed.get(sprite);
  if (!paths) parsed.set(sprite, (paths = sprite.shapes.map((shape) => new Path2D(shape.d))));
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-sprite.width / 2, -sprite.height);
  // A drawing stays in its box, with room for an outline on the edge, so a pasted one cannot cover the chart.
  ctx.beginPath();
  ctx.rect(-2, -2, sprite.width + 4, sprite.height + 4);
  ctx.clip();
  ctx.lineCap = 'round';
  sprite.shapes.forEach((shape, i) => {
    if (shape.fill) {
      ctx.fillStyle = shape.fill;
      ctx.fill(paths[i]);
    }
    if (shape.stroke) {
      ctx.lineWidth = shape.fill ? 0.5 : 1.6;
      ctx.strokeStyle = shape.stroke;
      ctx.stroke(paths[i]);
    }
  });
  ctx.restore();
}

interface Leg {
  pts: Point[];
  /** On a line: the sled keeps to it and takes its slope. */
  ride?: boolean;
  /** Seconds to sit at the end, leaving a present there. */
  sit?: number;
}

/** One visit: in from a side, along a line or onto a bar when the chart has them, and out at the other side, tail further out there for what is pulled behind. */
export function santaLegs(scene: Scene, width: number, dir: 1 | -1, random = Math.random, out = 60, tail = 0): Leg[] {
  const { plot } = scene;
  const w = plot.right - plot.left;
  const h = plot.bottom - plot.top;
  const edge = (side: number, far = out): Point => [side < 0 ? -far : width + far, plot.top + (0.1 + 0.5 * random()) * h];
  const via = (a: Point, b: Point): Point => [a[0] + (b[0] - a[0]) * (0.35 + 0.3 * random()), plot.top + (0.05 + 0.4 * random()) * h];
  const from = edge(-dir);
  const to = edge(dir, out + tail);
  const stops: Leg[] = [];
  if (scene.lines.length) {
    const line = scene.lines[Math.floor(random() * scene.lines.length)];
    // The ridge of the line, one point for every 8 px: a noisy line would shake the sled.
    const ridge = new Map<number, Point>();
    for (const point of line) {
      const slot = Math.round(point[0] / 8);
      if (point[1] < (ridge.get(slot)?.[1] ?? Infinity)) ridge.set(slot, point);
    }
    const pts = dir > 0 ? [...ridge.values()] : [...ridge.values()].reverse();
    // A stretch of about a third of the plot, starting in its first half.
    const first = Math.floor(random() * pts.length * 0.5);
    let last = first;
    while (last < pts.length - 1 && Math.abs(pts[last][0] - pts[first][0]) < w * 0.35) last++;
    if (last > first) stops.push({ pts: pts.slice(first, last + 1), ride: true });
  }
  if (scene.bars.length) stops.push({ pts: [scene.bars[Math.floor(random() * scene.bars.length)]], sit: 2.5 });
  if (!stops.length) return [{ pts: [from, via(from, to), to] }];
  const stop = stops[Math.floor(random() * stops.length)];
  const a = stop.pts[0];
  const b = stop.pts[stop.pts.length - 1];
  return [{ pts: [from, via(from, a), a], sit: stop.sit }, ...(stop.ride ? [stop] : []), { pts: [b, via(b, to), to] }];
}

/** A present: it falls from where the sled let go of it to its floor. */
interface Gift {
  x: number;
  y: number;
  floor: number;
}

function rider(scene: Scene, width: number, height: number, sprite: Sprite, drop: Sprite | undefined, gifts: Gift[], words?: string): Step {
  const dir = Math.random() < 0.5 ? 1 : -1;
  // Every sprite is drawn at the same height on screen, whatever the size of its box.
  const scale = clamp(height * 0.15, 22, 40) / sprite.height;
  const letters = clamp(height * 0.06, 10, 16);
  // The way out is longer by the banner, taken at its widest, so the words are off the card before the pass ends. The way in is not: the banner follows the sprite, and a longer one would start the pass with seconds of nothing.
  const legs = santaLegs(scene, width, dir, Math.random, Math.max(60, sprite.width * scale), words ? (words.length * 0.75 + 2) * letters : 0);
  const pace = clamp((scene.plot.right - scene.plot.left) * 0.22, 70, 170);
  // A new distance to the next present after each one, so they do not land in a row of equal steps.
  const spacing = () => between(50, 130);
  let gap = spacing();
  let sinceGift = 0;
  let leg = 0;
  let seg = 0;
  let along = 0;
  let sitting = 0;
  let time = 0;
  let angle = 0;
  const pos: Point = [...legs[0].pts[0]];

  const leave = (x: number, y: number, floor = y) => {
    if (!drop) return;
    gifts.push({ x, y, floor });
    // The oldest go first, so a long play does not fill the chart.
    if (gifts.length > 30) gifts.shift();
    sinceGift = 0;
    gap = spacing();
  };
  const gift = (ctx: CanvasRenderingContext2D, present: Gift, dt: number) => {
    present.y = Math.min(present.floor, present.y + 220 * dt);
    ctx.save();
    ctx.translate(present.x, present.y);
    if (drop) draw(ctx, drop, scale * 1.1);
    ctx.restore();
  };

  let font: string | undefined;
  /** The words on a banner waving behind the sprite: never mirrored, so they read the same both ways. */
  const banner = (ctx: CanvasRenderingContext2D, y: number) => {
    if (!words) return;
    // A canvas does not take the card's font by itself.
    font ??= `600 ${letters}px ${getComputedStyle(ctx.canvas).fontFamily || 'sans-serif'}`;
    ctx.save();
    ctx.translate(pos[0], y - sprite.height * scale * 0.45);
    ctx.font = font;
    const long = ctx.measureText(words).width + letters;
    const half = sprite.width * scale * 0.5;
    const near = -dir * (half + letters);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#8d6e63';
    ctx.beginPath();
    ctx.moveTo(-dir * half * 0.8, 0);
    ctx.lineTo(near, 0);
    ctx.stroke();
    // Its own plate, so the words read on a light and on a dark card.
    ctx.lineWidth = 1.5;
    ctx.fillStyle = '#fffdf5';
    ctx.strokeStyle = '#b71c1c';
    const left = dir > 0 ? near - long : near;
    // The cloth ripples away from the rope, where it is held still.
    const wave = (x: number) => Math.sin(time * 5 - Math.abs(x - near) / (letters * 2)) * letters * 0.2 * Math.min(1, Math.abs(x - near) / (letters * 2));
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) ctx.lineTo(left + (long * i) / 20, wave(left + (long * i) / 20) - letters * 0.85);
    for (let i = 20; i >= 0; i--) ctx.lineTo(left + (long * i) / 20, wave(left + (long * i) / 20) + letters * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b71c1c';
    ctx.textBaseline = 'middle';
    // Letter by letter, so each one rides the wave under it.
    let x = left + letters / 2;
    for (const letter of words) {
      const wide = ctx.measureText(letter).width;
      ctx.fillText(letter, x, wave(x + wide / 2) + letters * 0.05);
      x += wide;
    }
    ctx.restore();
  };

  return (ctx, dt) => {
    time += dt;
    for (const present of gifts) gift(ctx, present, dt);
    const current = legs[leg];
    if (!current) return false;
    if (sitting > 0) {
      sitting -= dt;
    } else {
      const a = current.pts[seg];
      const b = current.pts[seg + 1] ?? a;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const slope = length ? (b[1] - a[1]) / length : 0;
      // On a line the sled gathers speed downhill and loses it uphill.
      const moved = dt * pace * (current.ride ? 0.75 * (1 + 0.7 * slope) : 1);
      along += moved;
      sinceGift += moved;
      // Presents along the line it rides; over a chart with nothing to land on they drop to the foot of the plot.
      const over = pos[0] > scene.plot.left + 20 && pos[0] < scene.plot.right - 20;
      if (current.ride && sinceGift > gap) leave(pos[0], pos[1]);
      else if (legs.length === 1 && over && sinceGift > gap + 30) leave(pos[0], pos[1], scene.plot.bottom);
      if (along >= length) {
        along -= length;
        seg++;
        if (seg >= current.pts.length - 1) {
          if (current.sit) {
            sitting = current.sit;
            leave(b[0], b[1]);
          }
          leg++;
          seg = 0;
          along = 0;
        }
      }
      const at = legs[leg]?.pts[seg];
      const next = legs[leg]?.pts[seg + 1];
      if (at && next) {
        const part = Math.hypot(next[0] - at[0], next[1] - at[1]);
        const share = part ? Math.min(1, along / part) : 0;
        const target: Point = [at[0] + (next[0] - at[0]) * share, at[1] + (next[1] - at[1]) * share];
        // In the air the sled eases towards its path, which rounds the corners; on a line it holds to it.
        const ease = legs[leg].ride ? 1 : 1 - Math.exp(-dt * 5);
        const tilt = clamp(Math.atan2(next[1] - at[1], Math.abs(next[0] - at[0])), -0.6, 0.6);
        angle += (tilt - angle) * (1 - Math.exp(-dt * 6));
        pos[0] += (target[0] - pos[0]) * ease;
        pos[1] += (target[1] - pos[1]) * ease;
      }
    }
    const flying = sitting <= 0 && !legs[leg]?.ride;
    const y = pos[1] + (flying ? Math.sin(time * 3) * 3 : 0);
    banner(ctx, y);
    ctx.save();
    ctx.translate(pos[0], y);
    ctx.scale(dir, 1);
    ctx.rotate(sitting > 0 ? 0 : angle);
    draw(ctx, sprite, scale);
    ctx.restore();
    if (leg < legs.length) return true;
    // The presents stay for a while after the sled has gone.
    ctx.clearRect(0, 0, width, height);
    for (const present of gifts) gift(ctx, present, 1);
    return false;
  };
}

/** The highest marks of the chart, for rockets to start from; spots along the foot of the plot when it has none. */
export function peaks(scene: Scene, count: number, random = Math.random): Point[] {
  const marks = [...scene.bars, ...scene.lines.flat()].sort((a, b) => a[1] - b[1]);
  const top = marks.slice(0, Math.max(count, Math.ceil(marks.length * 0.15)));
  const { plot } = scene;
  return Array.from({ length: count }, (): Point =>
    top.length ? top[Math.floor(random() * top.length)] : [plot.left + (0.1 + 0.8 * random()) * (plot.right - plot.left), plot.bottom],
  );
}

/** The words as spots for sparks to fly to, in one or two lines sized to the plot; each spot with its line, and the size of a spark. */
function wordSpots(scene: Scene, words: string): { spots: [x: number, y: number, line: number][]; size: number } {
  const { plot } = scene;
  const w = Math.floor(plot.right - plot.left);
  const h = Math.floor(plot.bottom - plot.top);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const off = canvas.getContext('2d');
  if (!off) return { spots: [], size: 0 };
  // Two lines, parted at the space nearest the middle.
  const cut = [...words.matchAll(/ /g)].map((space) => space.index).sort((a, b) => Math.abs(a - words.length / 2) - Math.abs(b - words.length / 2))[0];
  const lines = cut === undefined ? [words] : [words.slice(0, cut), words.slice(cut + 1)];
  off.font = 'bold 100px sans-serif';
  const widest = Math.max(1, ...lines.map((line) => off.measureText(line).width));
  const px = Math.min(64, (w * 86) / widest, (h * 0.6) / (lines.length * 1.15));
  off.font = `bold ${px}px sans-serif`;
  off.textAlign = 'center';
  off.textBaseline = 'middle';
  const first = h * 0.42 - (lines.length - 1) * px * 0.575;
  lines.forEach((line, i) => off.fillText(line, w / 2, first + i * px * 1.15));
  const data = off.getImageData(0, 0, canvas.width, canvas.height).data;
  const gap = Math.max(2, Math.round(px / 19));
  const spots: [number, number, number][] = [];
  for (let y = 0; y < canvas.height; y += gap) for (let x = 0; x < canvas.width; x += gap) if (data[(y * canvas.width + x) * 4 + 3] > 128) spots.push([plot.left + x, plot.top + y, y > first + px * 0.575 ? 1 : 0]);
  // Every spot is drawn on each frame.
  const keep = Math.ceil(spots.length / 900);
  return { spots: spots.filter((_, i) => i % keep === 0), size: gap * 0.55 };
}

function bursts(scene: Scene, colors: readonly string[], words?: string): Step {
  const h = scene.plot.bottom - scene.plot.top;
  // The burst of the words rises from the middle while the others still go up around it.
  const middle: Point = [(scene.plot.left + scene.plot.right) / 2, scene.plot.top + h * 0.42];
  let word = words ? -2.5 : Infinity;
  let made: ReturnType<typeof wordSpots> | undefined;
  const rockets = peaks(scene, 6).map(([x, y], i) => ({ x, y, burst: Math.max(45, y - between(0.2, 0.55) * h), wait: i * 0.9 + between(0, 0.5), color: pick(colors) }));
  const sparks: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];
  const dot = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  return (ctx, dt) => {
    for (const rocket of rockets) {
      if ((rocket.wait -= dt) > 0 || rocket.y === -1) continue;
      rocket.y -= dt * Math.max(120, h * 0.9);
      if (rocket.y > rocket.burst) {
        ctx.fillStyle = rocket.color;
        dot(ctx, rocket.x, rocket.y, 2);
        continue;
      }
      for (let i = 0; i < 36; i++) {
        const turn = (i / 36) * Math.PI * 2;
        const speed = between(45, 130);
        sparks.push({ x: rocket.x, y: rocket.burst, vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed, life: between(0.8, 1.3), color: rocket.color });
      }
      rocket.y = -1;
    }
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (const spark of sparks) {
      spark.life -= dt;
      spark.vy += 70 * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      if (spark.life <= 0) continue;
      ctx.globalAlpha = Math.min(1, spark.life * 1.5);
      ctx.strokeStyle = spark.color;
      ctx.beginPath();
      ctx.moveTo(spark.x - spark.vx * 0.07, spark.y - spark.vy * 0.07);
      ctx.lineTo(spark.x, spark.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (words) {
      word += dt;
      // 0.7 s up, 0.7 s out to the letters, 3.5 s to read them, then they fall.
      const out = word - 0.7;
      if (word >= 0 && out < 0) {
        ctx.fillStyle = colors[0];
        dot(ctx, middle[0], scene.plot.bottom - (scene.plot.bottom - middle[1]) * (word / 0.7), 2.5);
      } else if (out >= 0) {
        made ??= wordSpots(scene, words);
        const spread = 1 - (1 - Math.min(1, out / 0.7)) ** 3;
        made.spots.forEach(([x, y, line], i) => {
          const fall = Math.max(0, out - 4.2 - (i % 7) * 0.1);
          const alpha = clamp(1.3 - fall * 1.1, 0, 1) * (0.75 + 0.25 * Math.sin(word * 12 + x));
          if (alpha <= 0) return;
          ctx.globalAlpha = alpha;
          // The second line in a colour from the middle of the list, to part it from the first.
          ctx.fillStyle = colors[(line * Math.ceil(colors.length / 2)) % colors.length];
          dot(ctx, middle[0] + (x - middle[0]) * spread, middle[1] + (y - middle[1]) * spread + 60 * fall * fall, made!.size);
        });
        ctx.globalAlpha = 1;
      }
    }
    return word < 7 || rockets.some((rocket) => rocket.y !== -1) || sparks.some((spark) => spark.life > 0);
  };
}

// ---- One card at a time, each on its own timer, taking turns ----

/** The card whose effect is playing; the others wait, so a dashboard of charts shows one effect at a time. */
let playing: EffectsController | undefined;
/** Every card's controller, oldest first. */
const all = new Set<EffectsController>();

/**
 * The editor's Play now button: the newest card that can play does, whatever the date, the timers and the browser switch.
 * shortcut: the newest card is taken for the editor's preview, which is made after the dashboard's cards; give the event a card to name if that ever picks wrong.
 */
export function playNow(): void {
  [...all].reverse().find((controller) => controller.canTest())?.test();
}
globalThis.window?.addEventListener('chart-explorer-card-effects-test', playNow);

export interface EffectsHost {
  /** The ticked effects in their order; none is off. */
  packs(): readonly Pack[];
  /** Each effect only on its own days. */
  onDays(): boolean;
  /** A random one of the effects at each start; otherwise each in its turn. */
  random(): boolean;
  /** Minutes from one start to the next. */
  every(): number;
  /** Minutes an effect keeps playing. */
  duration(): number;
  /** Per cent of the normal speed. */
  speed(): number;
  /** On screen, drawn, and not loading or being dragged. */
  ready(): boolean;
  /** On screen, in a tab that shows. */
  visible(): boolean;
  scene(): Scene;
  started(): void;
  ended(): void;
}

export class EffectsController {
  private _timer?: number;
  private _frame?: number;
  private _wipe?: number;
  private _eager = false;
  /** Set by the reader's own act, a setting changed or Play now: this card may end another card's effect. */
  private _takes = false;
  private _test = false;
  /** When this card last started an effect. */
  private _started = -Infinity;
  /** Starts so far, which gives each effect of the list its turn. */
  private _turn = 0;

  constructor(
    private readonly _canvas: HTMLCanvasElement,
    private readonly _host: EffectsHost,
  ) {}

  /** Waits for the next visit; with soon, after a change of mode, without the gap since the last one. */
  arm(soon = false, takes = false): void {
    all.add(this);
    this._eager ||= soon;
    this._takes ||= takes;
    this._wait(soon ? 600 : between(2000, 4000));
  }

  /**
   * Ends a visit at once and wipes the canvas: its positions no longer fit the chart.
   * With again, for a resize, it plays again at once; otherwise the card waits its time.
   */
  stop(again = false): void {
    clearTimeout(this._wipe);
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    const was = this._frame !== undefined;
    this._frame = undefined;
    if (playing === this) playing = undefined;
    this._canvas.getContext('2d')?.clearRect(0, 0, this._canvas.width, this._canvas.height);
    if (!was) return;
    debugEffects(again ? 'effect cut short by a resize, plays again' : 'effect stopped early');
    if (again) this._eager = true;
    this._host.ended();
    this._wait(between(1500, 3000));
  }

  canTest(): boolean {
    return this._host.packs().length > 0 && this._host.ready();
  }

  test(): void {
    this.stop();
    clearTimeout(this._timer);
    this._test = true;
    this._tick();
  }

  /** The effects that may play today. */
  private _today(): readonly Pack[] {
    const packs = this._host.packs();
    const now = new Date();
    return this._host.onDays() ? packs.filter((pack) => onDay(pack, now)) : packs;
  }

  /** Could start now: has an effect for the date, is drawn, and its time since the last start has passed. */
  private _due(now: number): boolean {
    return this._today().length > 0 && this._host.ready() && now - this._started >= this._host.every() * 60_000;
  }

  destroy(): void {
    all.delete(this);
    this.stop();
    clearTimeout(this._timer);
    this._timer = undefined;
  }

  private _wait(ms: number): void {
    clearTimeout(this._timer);
    this._timer = window.setTimeout(() => this._tick(), ms);
  }

  private _tick(): void {
    this._timer = undefined;
    const ticked = this._host.packs();
    const test = this._test;
    this._test = false;
    this._eager ||= test;
    this._takes ||= test;
    // Nothing to wait for: the card arms again when its mode changes.
    if (!ticked.length) return debugEffects('off for a card');
    if (!test && browserEffects() === 'off') return debugEffects('off in this browser');
    if (!test && matchMedia('(prefers-reduced-motion: reduce)').matches) return debugEffects('device asks for reduced motion');
    // Play now on a day without an effect shows the first of the list.
    const today = this._today();
    const list = today.length || !test ? today : ticked.slice(0, 1);
    if (!list.length) {
      debugEffects('no effect on this date');
      return this._wait(10 * 60_000);
    }
    const now = performance.now();
    if (this._takes && this._host.ready() && playing !== this) playing?.stop();
    const wait = !this._host.ready()
      ? 'waiting: chart loading, hidden or being dragged'
      : playing
        ? 'waiting: another card is playing'
        : this._eager
          ? undefined
          : !this._due(now)
            ? 'waiting: time between effects'
            : [...all].some((other) => other !== this && other._started < this._started && other._due(now))
              ? 'waiting: a card that played longer ago goes first'
              : undefined;
    if (wait) {
      debugEffects(wait);
      return this._wait(between(3000, 5000));
    }
    this._eager = false;
    this._takes = false;
    // Stamped when the turn is taken, so a card that then cannot draw does not hold up the others.
    this._started = now;
    const random = this._host.random();
    // The turn passes on only once the effect has started.
    if (this._play(random ? pick(list) : list[this._turn % list.length]) && !random) this._turn++;
  }

  /** False when the canvas has no size yet; the effect then tries again shortly. */
  private _play(pack: Pack): boolean {
    const canvas = this._canvas;
    const ctx = canvas.getContext('2d');
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!ctx || !width || !height) {
      this._wait(5000);
      return false;
    }
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    let scene = this._host.scene();
    // Unless the effect says where it plays: words must read on any chart, and bursts would not show behind a filled one.
    canvas.classList.toggle('front', pack.layer ? pack.layer === 'front' : pack.kind === 'bursts' || Boolean(pack.words));
    const gifts: Gift[] = [];
    const pass = () => (pack.sprite ? rider(scene, width, height, pack.sprite, pack.drop, gifts, pack.words) : bursts(scene, pack.colors ?? ['#fdd835'], pack.words));
    // The debug report holds fixed words only, so a pasted effect goes unnamed.
    const label = PACKS.includes(pack) ? pack.id : 'a pasted effect';
    let step = pass();
    clearTimeout(this._wipe);
    playing = this;
    debugEffects(`playing ${label}`);
    const rate = this._host.speed() / 100;
    this._host.started();
    let last = performance.now();
    this._started = last;
    const until = last + this._host.duration() * 60_000;
    const loop = (now: number): void => {
      const dt = Math.min(0.05, (now - last) / 1000) * rate;
      last = now;
      ctx.clearRect(0, 0, width, height);
      if (step(ctx, dt)) {
        this._frame = requestAnimationFrame(loop);
        return;
      }
      // Another pass while a good part of one still fits, and somebody can see it.
      if (now + 4000 < until && this._host.visible()) {
        // The chart may have redrawn since the last pass.
        scene = this._host.scene();
        step = pass();
        this._frame = requestAnimationFrame(loop);
        return;
      }
      this._frame = undefined;
      playing = undefined;
      debugEffects(`finished ${label}`);
      this._host.ended();
      // What stays on the canvas, the presents, goes before the chart under it has moved far.
      this._wipe = window.setTimeout(() => ctx.clearRect(0, 0, width, height), 20_000);
      this._wait(between(1000, 2000));
    };
    this._frame = requestAnimationFrame(loop);
    return true;
  }
}
