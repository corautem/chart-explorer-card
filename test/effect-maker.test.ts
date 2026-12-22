import { describe, expect, it } from 'vitest';
import { readPack } from '../src/effects';
import { convert, flipped, joined, parsePath, simplified, parseTransform, shapePath, type Node } from '../tools/effect-maker/svg';

const node = (tag: string, attrs: Record<string, string> = {}, children: Node[] = []): Node => ({ tag, attrs, children });
// Stands in for the browser, which reads any CSS colour.
const hex = (css: string) => ({ black: '#000000', red: '#ff0000', 'rgb(0, 128, 0)': '#008000' })[css] ?? (/^#[0-9a-f]{6}$/.test(css) ? css : undefined);
const rounded = (d: string) => parsePath(d).map((seg) => seg.map((value) => (typeof value === 'number' ? Math.round(value * 100) / 100 : value)));

describe('parsePath', () => {
  it('makes relative, horizontal and vertical pieces absolute', () => {
    expect(parsePath('m1 2 3 4h5v-1z')).toEqual([['M', 1, 2], ['L', 4, 6], ['L', 9, 6], ['L', 9, 5], ['Z']]);
  });
  it('mirrors the control point of smooth curves', () => {
    expect(parsePath('M0 0C1 1 2 1 3 0S5-1 6 0')[2]).toEqual(['C', 4, -1, 5, -1, 6, 0]);
    expect(parsePath('M0 0Q1 1 2 0T4 0')[2]).toEqual(['Q', 3, -1, 4, 0]);
  });
  it('turns a half circle into two curves that pass through its top', () => {
    const segs = rounded('M0 0A5 5 0 0 1 10 0');
    expect(segs).toHaveLength(3);
    expect(segs[1].slice(-2)).toEqual([5, -5]);
    expect(segs[2].slice(-2)).toEqual([10, 0]);
  });
  it('reads arc flags written without spaces', () => {
    expect(rounded('M0 0a5 5 0 0110 0').at(-1)?.slice(-2)).toEqual([10, 0]);
  });
  it('refuses text that is not path data', () => {
    expect(() => parsePath('M0 0L1')).toThrow();
    expect(() => parsePath('1 2')).toThrow();
  });
});

describe('parseTransform', () => {
  it('applies a list from right to left, as SVG does', () => {
    expect(parseTransform('translate(10,20) scale(2)')).toEqual([2, 0, 0, 2, 10, 20]);
    expect(parseTransform('rotate(90)').map((value) => Math.round(value))).toEqual([0, 1, -1, 0, 0, 0]);
  });
});

describe('shapePath', () => {
  it('writes the basic shapes as paths and nothing for other elements', () => {
    expect(shapePath('rect', { x: '1', y: '2', width: '3', height: '4' })).toBe('M1,2H4V6H1Z');
    expect(shapePath('polygon', { points: '0,0 4,0 2,3' })).toBe('M0,0L4 0 2 3Z');
    expect(shapePath('line', { x1: '0', y1: '1', x2: '2', y2: '3' })).toBe('M0,1L2,3');
    expect(shapePath('text', {})).toBeUndefined();
  });
});

describe('convert', () => {
  // The way Inkscape saves a layer: a translated group, colours in style, and a page far larger than the drawing.
  const file = node('svg', { viewBox: '0 0 210 297' }, [
    node('defs', {}, [node('rect', { width: '500', height: '500' })]),
    node('g', { transform: 'translate(100,50)' }, [
      node('rect', { x: '0', y: '0', width: '40', height: '20', style: 'fill:#00ff00;stroke:none' }),
      node('circle', { cx: '20', cy: '10', r: '5', fill: 'red', stroke: 'rgb(0, 128, 0)' }),
      node('path', { d: 'M0 0L40 20', style: 'fill:none;stroke:#0000ff' }),
      node('rect', { width: '900', height: '900', style: 'display:none' }),
      node('text', {}),
    ]),
  ]);

  it('crops to the drawing, scales it to the height asked for and keeps the colours', () => {
    const { sprite, notes } = convert(file, hex, 32, 3000);
    expect(sprite).toMatchObject({ width: 64, height: 32 });
    expect(sprite?.shapes).toEqual([
      // Written the shortest way: across, down and back, and closed.
      { d: 'M0 0H64V32H0Z', fill: '#00ff00' },
      { d: expect.stringMatching(/^M24 16c/i), fill: '#ff0000', stroke: '#008000' },
      { d: 'M0 0 64 32', stroke: '#0000ff' },
    ]);
    expect(notes).toEqual(['Left out, because the format holds paths only: 1 text. In a drawing program, turn them into paths first.']);
  });

  it('gives a sprite the card accepts', () => {
    const { sprite } = convert(file, hex, 32, 3000);
    expect(readPack({ chart_explorer_effect: 1, id: 'made', name: 'Made', kind: 'rider', sprite }).sprite).toEqual(sprite);
  });

  it('keeps a wide drawing inside the largest box and a thin one inside the smallest', () => {
    expect(convert(node('svg', {}, [node('rect', { width: '1000', height: '10' })]), hex, 32, 3000).sprite).toMatchObject({ width: 200, height: 4 });
    const thin = convert(node('svg', {}, [node('rect', { width: '1', height: '100' })]), hex, 32, 3000).sprite;
    expect(thin).toMatchObject({ width: 4, height: 32 });
    expect(rounded(thin?.shapes[0].d ?? '')).toEqual(rounded('M1.8 0L2.2 0L2.2 32L1.8 32Z'));
  });

  it('replaces what the format cannot hold and says so', () => {
    const { sprite, notes } = convert(node('svg', {}, [node('rect', { width: '4', height: '4', fill: 'url(#sky)', opacity: '0.5' })]), hex, 12, 400);
    expect(sprite?.shapes[0].fill).toBe('#888888');
    expect(notes).toHaveLength(2);
  });

  it('says that colours from a style sheet are not read', () => {
    const { sprite, notes } = convert(node('svg', {}, [node('style'), node('rect', { class: 'st0', width: '4', height: '4' })]), hex, 12, 400);
    expect(sprite?.shapes[0].fill).toBe('#000000');
    expect(notes[0]).toContain('style sheet');
  });

  it('joins to stay inside the limits, keeps the detail and says what is still over them', () => {
    const many = node('svg', {}, Array.from({ length: 50 }, (_, i) => node('rect', { x: String(i * 3.33), width: '2.51', height: '9.17' })));
    const tight = convert(many, hex, 32, 3000);
    expect(tight.sprite?.shapes.length).toBeLessThanOrEqual(40);
    expect(tight.notes.join(' ')).toContain('joined');
    const over = convert(many, hex, 12, 400);
    expect(over.sprite?.shapes[0].d).toContain('.');
    expect(over.notes.join(' ')).toContain('the card takes 400');
  });

  it('answers an empty file with a note and no sprite', () => {
    expect(convert(node('svg'), hex, 32, 3000)).toEqual({ notes: ['No shape was found in the file.'] });
  });
});

describe('flipped', () => {
  it('mirrors the drawing inside its box', () => {
    expect(flipped({ width: 10, height: 4, shapes: [{ d: 'M0 0L4 0L0 4Z', fill: '#000000' }] }).shapes[0].d).toBe('M10 0H6l4 4Z');
  });
  it('keeps two numbers apart when only an earlier one has a point', () => {
    // H1 and H.5 run together would read as one line to 1.5.
    expect(flipped({ width: 4, height: 4, shapes: [{ d: 'M1 .5H3H3.5', stroke: '#000000' }] }).shapes[0].d).toBe('M3 .5H1 .5');
  });
  it('reads a path that breaks off as far as a browser draws it', () => {
    const broken = { width: 4, height: 4, shapes: [{ d: 'M1 2L3 2L', stroke: '#000000' }, { d: 'L', stroke: '#000000' }] };
    expect(flipped(broken).shapes.map((shape) => shape.d)).toEqual(['M3 2H1', 'L']);
    expect(simplified(broken, 50).shapes.map((shape) => shape.d)).toEqual(['M1 2H3', 'L']);
  });
});

describe('simplified', () => {
  // A ring of 120 corners that wobble a little, with a speck inside it, and a curve.
  const ring = 'M' + Array.from({ length: 120 }, (_, i) => (16 + (12 + (i % 2) * 0.3) * Math.cos(i / 19.1)).toFixed(1) + ' ' + (16 + (12 + (i % 2) * 0.3) * Math.sin(i / 19.1)).toFixed(1)).join('L') + 'Z';
  const sprite = { width: 32, height: 32, shapes: [{ d: ring + 'M16 16L16.3 16L16.3 16.3Z', fill: '#ff0000' }, { d: 'M2 30C2 20 30 20 30 30', stroke: '#000000' }] };

  it('gives the sprite itself at level 0', () => {
    expect(simplified(sprite, 0)).toBe(sprite);
  });

  it('shortens the paths more at each level, keeps them closed and keeps every shape', () => {
    const sizes = [0, 30, 60, 100].map((level) => simplified(sprite, level).shapes[0].d.length);
    expect(sizes[1]).toBeLessThan(sizes[0]);
    expect(sizes[2]).toBeLessThan(sizes[1]);
    expect(sizes[3]).toBeLessThanOrEqual(sizes[2]);
    const rough = simplified(sprite, 100);
    expect(rough.shapes).toHaveLength(2);
    // The speck is gone and the ring is still a closed shape with corners.
    expect(rough.shapes[0].d.match(/M/g)).toHaveLength(1);
    expect(rough.shapes[0].d.endsWith('Z')).toBe(true);
    expect(parsePath(rough.shapes[0].d).length).toBeGreaterThan(4);
    expect(() => readPack({ chart_explorer_effect: 1, id: 'ring', name: 'Ring', kind: 'rider', sprite: rough })).not.toThrow();
  });

  it('leaves a curve between two corners that stay as a curve', () => {
    expect(rounded(simplified(sprite, 60).shapes[1].d)).toEqual(rounded(sprite.shapes[1].d));
  });

  it('never makes a path longer', () => {
    const short = { width: 32, height: 32, shapes: [{ d: 'm2 2h9v9h-9z', fill: '#ff0000' }] };
    const made = simplified(short, 10).shapes[0].d;
    expect(made.length).toBeLessThanOrEqual(short.shapes[0].d.length);
    expect(rounded(made)).toEqual(rounded(short.shapes[0].d));
  });

  it('draws a round outline of 300 corners again as a few curves that stay on it', () => {
    const round = { width: 32, height: 32, shapes: [{ d: 'M' + Array.from({ length: 300 }, (_, i) => (16 + 14 * Math.cos(i / 47.75)).toFixed(2) + ' ' + (16 + 14 * Math.sin(i / 47.75)).toFixed(2)).join('L') + 'Z', fill: '#ff0000' }] };
    const segs = parsePath(simplified(round, 30).shapes[0].d);
    const curves = segs.filter((seg) => seg[0] === 'C');
    expect(curves.length).toBeGreaterThanOrEqual(2);
    expect(curves.length).toBeLessThan(12);
    expect(segs.filter((seg) => seg[0] === 'L')).toHaveLength(0);
    // Every curve's end is on the circle, within the 0.36 units that level 30 takes out and the rounding.
    for (const seg of curves) expect(Math.abs(Math.hypot((seg[5] as number) - 16, (seg[6] as number) - 16) - 14)).toBeLessThan(0.5);
  });

  it('keeps the corners of a square whose sides wobble', () => {
    const side = (ax: number, ay: number, bx: number, by: number) => Array.from({ length: 20 }, (_, i) => [ax + ((bx - ax) * (i + 1)) / 20 + (i < 19 ? 0.1 * (i % 2) : 0), ay + ((by - ay) * (i + 1)) / 20 + (i < 19 ? 0.1 * (i % 2) : 0)].map((value) => value.toFixed(2)).join(' '));
    const square = { width: 32, height: 32, shapes: [{ d: 'M2 2L' + [...side(2, 2, 30, 2), ...side(30, 2, 30, 30), ...side(30, 30, 2, 30), ...side(2, 30, 2, 2)].join('L') + 'Z', fill: '#ff0000' }] };
    const made = simplified(square, 40).shapes[0].d;
    expect(rounded(made)).toEqual(rounded('M2 2L30 2L30 30L2 30Z'));
  });
});

describe('joined', () => {
  it('joins neighbours with the same colours and leaves the others', () => {
    const shapes = [{ d: 'M0 0L1 1', stroke: '#000000' }, { d: 'M2 2L3 3', stroke: '#000000' }, { d: 'M0 0L4 4L0 4Z', fill: '#ff0000' }, { d: 'M5 5L6 6', stroke: '#000000' }];
    expect(joined(shapes).map((shape) => shape.d)).toEqual(['M0 0L1 1M2 2L3 3', 'M0 0L4 4L0 4Z', 'M5 5L6 6']);
    expect(shapes[0].d).toBe('M0 0L1 1');
  });
});
