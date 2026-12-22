/**
 * Turns the shapes of an SVG drawing into a sprite of the effect format (docs/effects.md): paths only, in a small
 * box, with plain colours. Pure, so it runs in the unit tests; the page hands it the parsed file as plain nodes.
 */
import type { Sprite } from '../../src/effects';

/** x' = a·x + c·y + e and y' = b·x + d·y + f, as in SVG's matrix(a b c d e f). */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
/** A path piece with absolute coordinates. */
export type Seg = ['M' | 'L' | 'C' | 'Q' | 'Z', ...number[]];
/** An element of the file: its tag without a prefix, its attributes and its SVG children. */
export interface Node {
  tag: string;
  attrs: Record<string, string>;
  children: Node[];
}
export interface Imported {
  sprite?: Sprite;
  /** What the reader should know: parts left out, colours replaced, limits passed. */
  notes: string[];
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
/** The matrix that applies n first and m after it. */
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const numbers = (text: string): number[] => (text.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);

export function parseTransform(text: string): Matrix {
  let result = IDENTITY;
  for (const [, name, inside] of text.matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = numbers(inside);
    const turn = ((v[0] ?? 0) * Math.PI) / 180;
    let step: Matrix = IDENTITY;
    if (name === 'matrix' && v.length === 6) step = v as Matrix;
    if (name === 'translate') step = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
    if (name === 'scale') step = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    if (name === 'skewX') step = [1, 0, Math.tan(turn), 1, 0, 0];
    if (name === 'skewY') step = [1, Math.tan(turn), 0, 1, 0, 0];
    if (name === 'rotate') {
      const spin: Matrix = [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0];
      step = multiply(multiply([1, 0, 0, 1, v[1] ?? 0, v[2] ?? 0], spin), [1, 0, 0, 1, -(v[1] ?? 0), -(v[2] ?? 0)]);
    }
    result = multiply(result, step);
  }
  return result;
}

/** An elliptical arc as cubic curves, after the SVG specification's implementation notes. */
function arc(x1: number, y1: number, rx: number, ry: number, degrees: number, large: boolean, sweep: boolean, x2: number, y2: number): Seg[] {
  if (x1 === x2 && y1 === y2) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) return [['L', x2, y2]];
  const phi = (degrees * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy;
  const yp = -sin * dx + cos * dy;
  // Radii too small to reach the end point grow until they do.
  const grow = Math.sqrt((xp * xp) / (rx * rx) + (yp * yp) / (ry * ry));
  if (grow > 1) {
    rx *= grow;
    ry *= grow;
  }
  const below = rx * rx * yp * yp + ry * ry * xp * xp;
  const root = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - below) / below));
  const cxp = (root * rx * yp) / ry;
  const cyp = (-root * ry * xp) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const start = angle(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let span = angle((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && span > 0) span -= 2 * Math.PI;
  if (sweep && span < 0) span += 2 * Math.PI;
  const count = Math.max(1, Math.ceil(Math.abs(span) / (Math.PI / 2) - 1e-9));
  const step = span / count;
  const reach = (4 / 3) * Math.tan(step / 4);
  const at = (t: number): [number, number] => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const slope = (t: number): [number, number] => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  const out: Seg[] = [];
  for (let i = 0; i < count; i++) {
    const a = start + i * step;
    const b = a + step;
    const [ax, ay] = at(a);
    const [sax, say] = slope(a);
    const [bx, by] = i === count - 1 ? [x2, y2] : at(b);
    const [sbx, sby] = slope(b);
    out.push(['C', ax + reach * sax, ay + reach * say, bx - reach * sbx, by - reach * sby, bx, by]);
  }
  return out;
}

/** Path data as absolute moves, lines and curves; throws on text that is not path data, with the pieces before it left in out. */
export function parsePath(d: string, out: Seg[] = []): Seg[] {
  const number = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
  let i = 0;
  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i])) i++;
  };
  const num = (): number => {
    skip();
    number.lastIndex = i;
    const found = number.exec(d);
    if (!found) throw new Error('path');
    i += found[0].length;
    return Number(found[0]);
  };
  // Arc flags may be written without a space after them, as in "a1 1 0 011 1".
  const flag = (): boolean => {
    skip();
    if (d[i] !== '0' && d[i] !== '1') throw new Error('path');
    return d[i++] === '1';
  };
  let cmd = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  // The last control point, which a smooth curve mirrors, and the kind of curve it belongs to.
  let ctrlX = 0;
  let ctrlY = 0;
  let last = '';
  for (;;) {
    skip();
    if (i >= d.length) break;
    if (/[a-zA-Z]/.test(d[i])) cmd = d[i++];
    else if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
    else if (!cmd || cmd === 'Z' || cmd === 'z') throw new Error('path');
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    const kind = cmd.toUpperCase();
    let curve = '';
    if (kind === 'Z') {
      out.push(['Z']);
      x = startX;
      y = startY;
    } else if (kind === 'M') {
      startX = x = ox + num();
      startY = y = oy + num();
      out.push(['M', x, y]);
    } else if (kind === 'L') {
      x = ox + num();
      y = oy + num();
      out.push(['L', x, y]);
    } else if (kind === 'H') {
      x = ox + num();
      out.push(['L', x, y]);
    } else if (kind === 'V') {
      y = oy + num();
      out.push(['L', x, y]);
    } else if (kind === 'C' || kind === 'S') {
      const smooth = kind === 'S';
      const x1 = smooth ? (last === 'C' ? 2 * x - ctrlX : x) : ox + num();
      const y1 = smooth ? (last === 'C' ? 2 * y - ctrlY : y) : oy + num();
      ctrlX = ox + num();
      ctrlY = oy + num();
      x = ox + num();
      y = oy + num();
      out.push(['C', x1, y1, ctrlX, ctrlY, x, y]);
      curve = 'C';
    } else if (kind === 'Q' || kind === 'T') {
      const smooth = kind === 'T';
      ctrlX = smooth ? (last === 'Q' ? 2 * x - ctrlX : x) : ox + num();
      ctrlY = smooth ? (last === 'Q' ? 2 * y - ctrlY : y) : oy + num();
      x = ox + num();
      y = oy + num();
      out.push(['Q', ctrlX, ctrlY, x, y]);
      curve = 'Q';
    } else if (kind === 'A') {
      const rx = num();
      const ry = num();
      const turn = num();
      const large = flag();
      const sweep = flag();
      const ex = ox + num();
      const ey = oy + num();
      out.push(...arc(x, y, rx, ry, turn, large, sweep, ex, ey));
      x = ex;
      y = ey;
    } else {
      throw new Error('path');
    }
    last = curve;
  }
  return out;
}

/** A path as far as it can be read, which is how far a browser draws it: an effect's text may hold one that breaks off. */
function readable(d: string): Seg[] {
  const out: Seg[] = [];
  try {
    parsePath(d, out);
  } catch {
    // The pieces before the fault stay.
  }
  return out;
}

const moved = (segs: Seg[], m: Matrix): Seg[] =>
  segs.map((seg) => {
    const out: Seg = [seg[0]];
    for (let i = 1; i < seg.length; i += 2) {
      const px = seg[i] as number;
      const py = seg[i + 1] as number;
      out.push(m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]);
    }
    return out;
  });

/** The box around the pieces, with curves measured along their course and not at their control points. */
function bounds(segs: Seg[], box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }) {
  let x = 0;
  let y = 0;
  const add = (px: number, py: number) => {
    box.left = Math.min(box.left, px);
    box.right = Math.max(box.right, px);
    box.top = Math.min(box.top, py);
    box.bottom = Math.max(box.bottom, py);
  };
  for (const seg of segs) {
    const p = seg.slice(1) as number[];
    for (let step = 1; step <= 12 && seg[0] !== 'Z'; step++) {
      const t = step / 12;
      const u = 1 - t;
      if (seg[0] === 'C') add(u * u * u * x + 3 * u * u * t * p[0] + 3 * u * t * t * p[2] + t * t * t * p[4], u * u * u * y + 3 * u * u * t * p[1] + 3 * u * t * t * p[3] + t * t * t * p[5]);
      else if (seg[0] === 'Q') add(u * u * x + 2 * u * t * p[0] + t * t * p[2], u * u * y + 2 * u * t * p[1] + t * t * p[3]);
      else add(p[0], p[1]);
    }
    if (seg[0] !== 'Z') [x, y] = p.slice(-2);
  }
  return box;
}

/**
 * Path data in its shortest plain form: each piece from where the last one ended or from the box's corner, whichever
 * is shorter, no letter repeated and no zero before a point. A move is always written from the corner, so two paths
 * can be joined end to end.
 */
function written(segs: Seg[], digits: number): string {
  const scale = 10 ** digits;
  const whole = (value: number) => Math.round(value * scale);
  const text = (units: number) => String(units / scale).replace(/^(-?)0\./, '$1.');
  // Whether the last number written has a point, so that one starting with a point can follow it at once.
  const pointed = (before: string) => /\.\d*$/.test(before);
  // Numbers need a space between them only where they would run into one.
  const row = (list: number[]) => list.map(text).reduce((all, next) => all + (all && !next.startsWith('-') && !(next.startsWith('.') && pointed(all)) ? ' ' : '') + next, '');
  // Kept as pieces: reading the end of one growing text copies all of it, once for every piece.
  const out: string[] = [];
  let letter = '';
  // Where the pen is and where its run began, in the units that are written, so rounding never adds up.
  let at = [0, 0];
  let start = [0, 0];
  for (const seg of segs) {
    if (seg[0] === 'Z') {
      out.push('Z');
      letter = 'Z';
      at = start;
      continue;
    }
    const to = (seg.slice(1) as number[]).map(whole);
    const from = to.map((value, i) => value - at[i % 2]);
    const end = to.slice(-2);
    let choices: [string, number[]][] = [[seg[0], to], [seg[0].toLowerCase(), from]];
    if (seg[0] === 'M') choices = [['M', to]];
    else if (seg[0] === 'L' && end[1] === at[1]) choices = [['H', [to[0]]], ['h', [from[0]]]];
    else if (seg[0] === 'L' && end[0] === at[0]) choices = [['V', [to[1]]], ['v', [from[1]]]];
    let best = '';
    let name = '';
    for (const [code, list] of choices) {
      const numbers = row(list);
      // After a move, more pairs of numbers are lines; elsewhere a letter that repeats is left out.
      const again = code === letter || (code === 'L' && letter === 'M') || (code === 'l' && letter === 'm');
      const piece = again ? (numbers.startsWith('-') || (numbers.startsWith('.') && pointed(out[out.length - 1] ?? '')) ? '' : ' ') + numbers : code + numbers;
      if (!name || piece.length < best.length) [best, name] = [piece, again ? letter : code];
    }
    out.push(best);
    letter = name;
    at = end;
    if (seg[0] === 'M') start = end;
  }
  return out.join('');
}

const size = (attrs: Record<string, string>, key: string): number => parseFloat(attrs[key] ?? '') || 0;

/** The outline of a basic shape as path data; nothing for an element that is not a shape. */
export function shapePath(tag: string, attrs: Record<string, string>): string | undefined {
  if (tag === 'path') return attrs.d ?? '';
  if (tag === 'rect') {
    const x = size(attrs, 'x');
    const y = size(attrs, 'y');
    const w = size(attrs, 'width');
    const h = size(attrs, 'height');
    const rx = Math.min(w / 2, size(attrs, attrs.rx === undefined ? 'ry' : 'rx'));
    const ry = Math.min(h / 2, size(attrs, attrs.ry === undefined ? 'rx' : 'ry'));
    if (!rx || !ry) return 'M' + [x, y] + 'H' + (x + w) + 'V' + (y + h) + 'H' + x + 'Z';
    const corner = (ex: number, ey: number) => 'A' + [rx, ry, 0, 0, 1, ex, ey];
    return 'M' + [x + rx, y] + 'H' + (x + w - rx) + corner(x + w, y + ry) + 'V' + (y + h - ry) + corner(x + w - rx, y + h) + 'H' + (x + rx) + corner(x, y + h - ry) + 'V' + (y + ry) + corner(x + rx, y) + 'Z';
  }
  if (tag === 'circle' || tag === 'ellipse') {
    const cx = size(attrs, 'cx');
    const cy = size(attrs, 'cy');
    const rx = size(attrs, tag === 'circle' ? 'r' : 'rx');
    const ry = size(attrs, tag === 'circle' ? 'r' : 'ry');
    return 'M' + [cx - rx, cy] + 'A' + [rx, ry, 0, 1, 0, cx + rx, cy] + 'A' + [rx, ry, 0, 1, 0, cx - rx, cy] + 'Z';
  }
  if (tag === 'line') return 'M' + [size(attrs, 'x1'), size(attrs, 'y1')] + 'L' + [size(attrs, 'x2'), size(attrs, 'y2')];
  if (tag === 'polyline' || tag === 'polygon') {
    const points = numbers(attrs.points ?? '');
    if (points.length < 4) return '';
    return 'M' + points.slice(0, 2) + 'L' + points.slice(2, points.length - (points.length % 2)).join(' ') + (tag === 'polygon' ? 'Z' : '');
  }
  return undefined;
}

const GROUPS = ['svg', 'g', 'a', 'switch'];
const UNSEEN = ['defs', 'clipPath', 'mask', 'symbol', 'marker', 'pattern', 'linearGradient', 'radialGradient', 'metadata', 'title', 'desc', 'style', 'script', 'filter'];
/** The colour used where the file has one the format cannot hold. */
const GREY = '#888888';

/**
 * The drawing of a parsed SVG file as a sprite: cropped to its shapes, as high as height says, inside the format's
 * limits where it can be. hex turns a CSS colour into #rrggbb, or nothing when it is not a colour.
 */
export function convert(root: Node, hex: (css: string) => string | undefined, height: number, room: number): Imported {
  const notes: string[] = [];
  const note = (text: string) => void (notes.includes(text) || notes.push(text));
  const skipped: Record<string, number> = {};
  const found: { segs: Seg[]; fill?: string; stroke?: string }[] = [];

  const colour = (value: string): string | undefined => {
    const text = value.trim();
    if (text === 'none' || text === 'transparent') return undefined;
    if (text.startsWith('url(')) {
      note('A gradient or pattern became plain grey: the format has plain colours only. Change it in the list of shapes.');
      return GREY;
    }
    const plain = hex(text === 'currentColor' ? 'black' : text);
    if (!plain) note('A colour the page could not read became grey.');
    return plain ?? GREY;
  };

  const walk = (node: Node, matrix: Matrix, fill: string, stroke: string): void => {
    if (UNSEEN.includes(node.tag)) return;
    const style: Record<string, string> = {};
    for (const part of (node.attrs.style ?? '').split(';')) {
      const at = part.indexOf(':');
      if (at > 0) style[part.slice(0, at).trim()] = part.slice(at + 1).trim();
    }
    const get = (key: string): string | undefined => style[key] ?? node.attrs[key];
    if (get('display') === 'none' || get('visibility') === 'hidden') return;
    if (['opacity', 'fill-opacity', 'stroke-opacity'].some((key) => Number(get(key) ?? 1) < 1)) note('See-through colours are drawn solid.');
    if (node.attrs.class) note('Colours that the file sets through a style sheet are not read, so those shapes may come out black. Save the file with the colours on the shapes themselves (in Inkscape: Plain SVG), or change them in the list of shapes.');
    if (node.attrs.transform) matrix = multiply(matrix, parseTransform(node.attrs.transform));
    fill = get('fill') ?? fill;
    stroke = get('stroke') ?? stroke;
    if (GROUPS.includes(node.tag)) {
      for (const child of node.children) walk(child, matrix, fill, stroke);
      return;
    }
    const d = shapePath(node.tag, node.attrs);
    if (d === undefined) {
      skipped[node.tag] = (skipped[node.tag] ?? 0) + 1;
      return;
    }
    let segs: Seg[];
    try {
      segs = moved(parsePath(d), matrix);
    } catch {
      note('A path that could not be read was left out.');
      return;
    }
    // A line has no inside to fill.
    const inside = node.tag === 'line' ? undefined : colour(fill);
    const edge = colour(stroke);
    if (segs.length < 2 || (!inside && !edge)) return;
    found.push({ segs, ...(inside && { fill: inside }), ...(edge && { stroke: edge }) });
  };
  walk(root, IDENTITY, 'black', 'none');

  const left = Object.entries(skipped).map(([tag, count]) => count + ' ' + tag);
  if (left.length) note('Left out, because the format holds paths only: ' + left.join(', ') + '. In a drawing program, turn them into paths first.');
  if (!found.length) {
    note('No shape was found in the file.');
    return { notes };
  }

  const box = found.reduce((sum, shape) => bounds(shape.segs, sum), undefined as ReturnType<typeof bounds> | undefined) as ReturnType<typeof bounds>;
  const wide = Math.max(box.right - box.left, 1e-6);
  const high = Math.max(box.bottom - box.top, 1e-6);
  const scale = Math.min(height / high, 200 / wide);
  const round = (value: number) => Math.min(200, Math.max(4, Math.ceil(value * 10 - 1e-6) / 10));
  const sprite: Sprite = { width: round(wide * scale), height: round(high * scale), shapes: [] };
  // A drawing thinner than the smallest box stands in its middle, on its bottom edge.
  const fit: Matrix = [scale, 0, 0, scale, (sprite.width - wide * scale) / 2 - box.left * scale, sprite.height - high * scale - box.top * scale];
  const shapes = (digits: number) => found.map(({ segs, ...paint }) => ({ d: written(moved(segs, fit), digits), ...paint }));
  const length = (list: Sprite['shapes']) => list.reduce((sum, shape) => sum + shape.d.length, 0);

  // Written with all its detail: the page takes out what the card has no room for, and can give it back.
  sprite.shapes = shapes(1);
  if (sprite.shapes.length > 40) {
    sprite.shapes = joined(sprite.shapes);
    note('Neighbouring shapes with the same colours were joined, because the card takes 40 shapes.');
  }
  if (sprite.shapes.length > 40) note('The drawing has ' + sprite.shapes.length + ' shapes and the card takes 40. Delete some below, or join them in the drawing program.');
  if (length(sprite.shapes) > room) note('The paths hold ' + length(sprite.shapes) + ' characters and the card takes ' + room + '. Simplify the drawing (in Inkscape: Path, Simplify) or delete shapes below.');
  if (sprite.shapes.some((shape) => shape.d.length > 2000)) note('One shape holds more than the 2000 characters the card takes for a path.');
  return { sprite, notes };
}

/** Neighbours with the same colours as one shape each, which changes nothing in the picture; a path stays within the card's 2,000 characters. */
export function joined(shapes: Sprite['shapes']): Sprite['shapes'] {
  const out: Sprite['shapes'] = [];
  for (const shape of shapes) {
    const before = out[out.length - 1];
    if (before && before.fill === shape.fill && before.stroke === shape.stroke && before.d.length + shape.d.length <= 2000) out[out.length - 1] = { ...before, d: before.d + shape.d };
    else out.push(shape);
  }
  return out;
}

type Point = [number, number];
const away = (p: Point, a: Point, b: Point): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = dx || dy ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

/** Ramer, Douglas and Peucker: the points a course cannot lose without straying more than tol from where it ran. */
function needed(pts: Point[], tol: number): boolean[] {
  const keep = pts.map(() => false);
  keep[0] = keep[pts.length - 1] = true;
  const todo: [number, number][] = [[0, pts.length - 1]];
  for (let span = todo.pop(); span; span = todo.pop()) {
    let most = 0;
    let at = -1;
    for (let i = span[0] + 1; i < span[1]; i++) {
      const far = away(pts[i], pts[span[0]], pts[span[1]]);
      if (far > most) [most, at] = [far, i];
    }
    if (at < 0 || most <= tol) continue;
    keep[at] = true;
    todo.push([span[0], at], [at, span[1]]);
  }
  return keep;
}

const unit = (x: number, y: number): Point => {
  const long = Math.hypot(x, y) || 1;
  return [x / long, y / long];
};
const curve = (c: Point[], t: number): Point => {
  const u = 1 - t;
  return [0, 1].map((k) => u * u * u * c[0][k] + 3 * u * u * t * c[1][k] + 3 * u * t * t * c[2][k] + t * t * t * c[3][k]) as Point;
};

/**
 * Curves through a smooth run of points, after Philip Schneider's "An algorithm for automatically fitting digitized
 * curves" (Graphics Gems, 1990): one curve by least squares, and where it strays more than tol, two halves.
 */
function fitted(pts: Point[], left: Point, right: Point, tol: number, out: Seg[]): void {
  const first = pts[0];
  const last = pts[pts.length - 1];
  const reach = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const emit = (c: Point[]) => void out.push(['C', c[1][0], c[1][1], c[2][0], c[2][1], c[3][0], c[3][1]]);
  const arms = (a: number, b: number): Point[] => [first, [first[0] + left[0] * a, first[1] + left[1] * a], [last[0] + right[0] * b, last[1] + right[1] * b], last];
  if (pts.length < 3) return emit(arms(reach / 3, reach / 3));
  // Each point's place along the curve, at first by the way walked to it.
  let along = [0];
  for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  along = along.map((walked) => walked / (along[along.length - 1] || 1));
  let split = pts.length >> 1;
  for (let round = 0; round < 5; round++) {
    let c00 = 0;
    let c01 = 0;
    let c11 = 0;
    let x0 = 0;
    let x1 = 0;
    pts.forEach((p, i) => {
      const t = along[i];
      const u = 1 - t;
      const b1 = 3 * u * u * t;
      const b2 = 3 * u * t * t;
      const ends = u * u * u + b1;
      const rest: Point = [p[0] - first[0] * ends - last[0] * (1 - ends), p[1] - first[1] * ends - last[1] * (1 - ends)];
      c00 += b1 * b1;
      c01 += b1 * b2 * (left[0] * right[0] + left[1] * right[1]);
      c11 += b2 * b2;
      x0 += b1 * (left[0] * rest[0] + left[1] * rest[1]);
      x1 += b2 * (right[0] * rest[0] + right[1] * rest[1]);
    });
    const det = c00 * c11 - c01 * c01;
    let a = det ? (x0 * c11 - x1 * c01) / det : 0;
    let b = det ? (c00 * x1 - c01 * x0) / det : 0;
    // Arms that point backwards or have no length make loops; a third of the way is the safe choice.
    if (a < reach * 1e-6 || b < reach * 1e-6) a = b = reach / 3;
    const c = arms(a, b);
    let most = 0;
    pts.forEach((p, i) => {
      const q = curve(c, along[i]);
      const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (far > most && i > 0 && i < pts.length - 1) [most, split] = [far, i];
    });
    if (most <= tol) return emit(c);
    if (most > tol * 4) break;
    // Newton's step: each point's place moves to where the curve passes nearest to it.
    along = along.map((t, i) => {
      const u = 1 - t;
      const q = curve(c, t);
      const d1 = [0, 1].map((k) => 3 * (u * u * (c[1][k] - c[0][k]) + 2 * u * t * (c[2][k] - c[1][k]) + t * t * (c[3][k] - c[2][k])));
      const d2 = [0, 1].map((k) => 6 * (u * (c[2][k] - 2 * c[1][k] + c[0][k]) + t * (c[3][k] - 2 * c[2][k] + c[1][k])));
      const top = (q[0] - pts[i][0]) * d1[0] + (q[1] - pts[i][1]) * d1[1];
      const under = d1[0] * d1[0] + d1[1] * d1[1] + (q[0] - pts[i][0]) * d2[0] + (q[1] - pts[i][1]) * d2[1];
      return under ? Math.min(1, Math.max(0, t - top / under)) : t;
    });
  }
  const through = unit(pts[split - 1][0] - pts[split + 1][0], pts[split - 1][1] - pts[split + 1][1]);
  fitted(pts.slice(0, split + 1), left, through, tol, out);
  fitted(pts.slice(split), [-through[0], -through[1]], right, tol, out);
}

/**
 * One run of a path, from its move on, drawn again with as few lines and curves as stay within tol of it. Corners
 * larger than tol stay corners; between them the course is smooth.
 */
function redrawn(run: Seg[], tol: number): Seg[] {
  const closed = run[run.length - 1][0] === 'Z';
  let pts: Point[] = [];
  // The points where the course turns sharply, as the file drew it.
  let corners: boolean[] = [];
  let heading: Point | undefined;
  const walk = (p: Point, joint: boolean): void => {
    const before = pts[pts.length - 1];
    if (before && Math.hypot(p[0] - before[0], p[1] - before[1]) < 1e-6) return;
    if (before) {
      const now = unit(p[0] - before[0], p[1] - before[1]);
      if (joint && heading && now[0] * heading[0] + now[1] * heading[1] < 0.87) corners[pts.length - 1] = true;
      heading = now;
    }
    pts.push(p);
    corners.push(false);
  };
  for (const seg of run) {
    if (seg[0] === 'Z') continue;
    const p = seg.slice(1) as number[];
    const from = pts[pts.length - 1];
    if (!from || seg[0] === 'L' || seg[0] === 'M') walk([p[0], p[1]], true);
    else
      for (let step = 1; step <= 8; step++) {
        const t = step / 8;
        const c: Point[] = seg[0] === 'C' ? [from, [p[0], p[1]], [p[2], p[3]], [p[4], p[5]]] : [from, [from[0] + ((p[0] - from[0]) * 2) / 3, from[1] + ((p[1] - from[1]) * 2) / 3], [p[2] + ((p[0] - p[2]) * 2) / 3, p[3] + ((p[1] - p[3]) * 2) / 3], [p[2], p[3]]];
        walk(curve(c, t), step === 1);
      }
  }
  if (pts.length < 3) return run;
  if (closed) {
    // Back to the start, and the start itself may be a corner.
    walk(pts[0], true);
    if (pts.length > 1 && Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) > 1e-6) pts.push(pts[0]), corners.push(false);
    const out = unit(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    corners[0] = !!heading && out[0] * heading[0] + out[1] * heading[1] < 0.87;
    // A closed run starts at a corner when it has one, so the join does not fall in the middle of a smooth stretch.
    const turn = corners[0] ? 0 : corners.indexOf(true);
    if (turn > 0) {
      pts = [...pts.slice(turn, -1), ...pts.slice(0, turn + 1)];
      corners = [...corners.slice(turn, -1), ...corners.slice(0, turn + 1)];
    }
  }
  const keep = needed(pts, tol);
  const out: Seg[] = [['M', pts[0][0], pts[0][1]]];
  let from = 0;
  for (let i = 1; i < pts.length; i++) {
    if (i < pts.length - 1 && !(corners[i] && keep[i])) continue;
    const stretch = pts.slice(from, i + 1);
    if (stretch.every((p) => away(p, pts[from], pts[i]) <= tol / 2)) out.push(['L', pts[i][0], pts[i][1]]);
    else fitted(stretch, unit(stretch[1][0] - stretch[0][0], stretch[1][1] - stretch[0][1]), unit(stretch[stretch.length - 2][0] - pts[i][0], stretch[stretch.length - 2][1] - pts[i][1]), tol, out);
    from = i;
  }
  if (closed) {
    // The closing itself draws a last straight stretch.
    if (out.length > 2 && out[out.length - 1][0] === 'L') out.pop();
    out.push(['Z']);
  }
  return out;
}

/**
 * The sprite with less detail, for the card's limits: level 0 is the sprite itself and 100 the roughest. Each
 * outline is drawn again with fewer curves, and parts of a shape smaller than what is taken out go. A shape never
 * goes as a whole.
 */
export function simplified(sprite: Sprite, level: number): Sprite {
  if (level <= 0) return sprite;
  const tol = ((level / 100) ** 2 * sprite.height) / 8;
  const shapes = sprite.shapes.map((shape) => {
    const runs: Seg[][] = [];
    for (const seg of readable(shape.d)) {
      if (seg[0] === 'M' || !runs.length) runs.push([]);
      runs[runs.length - 1].push(seg);
    }
    const span = (run: Seg[]) => {
      const box = bounds(run);
      return Math.max(box.right - box.left, box.bottom - box.top);
    };
    const spans = runs.map(span);
    // Not Math.max(...spans): a shape of very many pieces is more arguments than a call takes.
    const widest = spans.reduce((best, wide, at) => (wide > spans[best] ? at : best), 0);
    const d = written(
      runs.filter((run, i) => i === widest || (run.length > 1 && spans[i] > tol)).flatMap((run) => (run.length > 2 && !run.slice(0, -1).some((seg) => seg[0] === 'Z') ? redrawn(run, tol) : run)),
      1,
    );
    // Never longer than it was, and never empty.
    return d && d.length < shape.d.length ? { ...shape, d } : shape;
  });
  return { ...sprite, shapes };
}

/** The same sprite facing the other way. */
export function flipped(sprite: Sprite): Sprite {
  return { ...sprite, shapes: sprite.shapes.map((shape) => ({ ...shape, d: written(moved(readable(shape.d), [-1, 0, 0, 1, sprite.width, 0]), 1) || shape.d })) };
}
