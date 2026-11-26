// Small sketches for the editor's picture pickers, as SVG data URIs. Home Assistant's
// select box takes images, not live colours, so each one comes in a light and a dark variant.

const COLOURS = {
  light: { a: '#2a78d6', b: '#eb6834', text: '#212121', grey: '#727272', ramp: ['#d4e4f7', '#86b2ea', '#2a78d6'] },
  dark: { a: '#3987e5', b: '#d95926', text: '#e1e1e1', grey: '#9b9b9b', ramp: ['#1f3a5c', '#2f63a3', '#3987e5'] },
};
type Colours = (typeof COLOURS)['light'];

const uri = (w: number, h: number, body: string) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}' fill='none' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${body}</svg>`,
  );

/** Sectors of a disc as dashes of one thick circle; `r` is the dash radius, `w` the ring width. */
const sectors = (c: Colours, r: number, w: number) => {
  const len = 2 * Math.PI * r;
  let at = 0;
  return [0.5, 0.3, 0.2]
    .map((share, i) => {
      const dash = `<circle cx='42' cy='18' r='${r}' stroke='${[c.a, c.b, c.grey][i]}' stroke-width='${w}' stroke-linecap='butt' stroke-dasharray='${share * len - 1} ${len}' stroke-dashoffset='${-at}' transform='rotate(-90 42 18)'/>`;
      at += share * len;
      return dash;
    })
    .join('');
};

const CHART: Record<string, (c: Colours) => string> = {
  line: (c) => `<path d='M2 26 14 18 26 22 38 10 50 14 62 6 82 12' stroke='${c.a}'/><path d='M2 32 16 28 30 30 44 24 58 27 82 20' stroke='${c.b}'/>`,
  area: (c) =>
    `<path d='M2 34V26L16 24 30 27 44 20 58 23 82 16V34Z' fill='${c.b}' fill-opacity='.5'/><path d='M2 26 16 24 30 27 44 20 58 23 82 16' stroke='${c.b}'/>` +
    `<path d='M2 26 16 24 30 27 44 20 58 23 82 16 82 6 58 12 44 8 30 15 16 10 2 14Z' fill='${c.a}' fill-opacity='.5'/><path d='M2 14 16 10 30 15 44 8 58 12 82 6' stroke='${c.a}'/>`,
  bar: (c) => [14, 22, 10, 26, 18, 30, 20].map((h, i) => `<rect x='${3 + i * 12}' y='${34 - h}' width='6' height='${h}' rx='1' fill='${c.a}'/>`).join(''),
  pie: (c) => sectors(c, 8, 16),
  donut: (c) => sectors(c, (16 + 16 * 0.62) / 2, 16 * 0.38), // DONUT_HOLE in src/chart/pie.ts
  heatmap: (c) => {
    let cells = '';
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 12; col++) {
        const step = (row * 5 + col * 3 + (col > 5 ? 1 : 0)) % 3;
        cells += `<rect x='${0.5 + col * 7}' y='${4.5 + row * 7}' width='6' height='6' rx='1' fill='${c.ramp[step]}'/>`;
      }
    return cells;
  },
};

export const chartThumb = (type: string, dark: boolean) => uri(84, 36, CHART[type](dark ? COLOURS.dark : COLOURS.light));

// A value is an 18×7 bar, a name a 14×3 bar; `pair` draws one at (x, y) with the value's and the name's colour.
const value = (x: number, y: number, fill: string) => `<rect x='${x}' y='${y}' width='18' height='7' rx='2' fill='${fill}'/>`;
const name = (x: number, y: number, fill: string) => `<rect x='${x}' y='${y}' width='14' height='3' rx='1.5' fill='${fill}'/>`;

const COLOR: Record<string, (c: Colours) => string> = {
  value: (c) => value(17, 6, c.a) + name(17, 15, c.grey),
  name: (c) => value(17, 6, c.text) + name(17, 15, c.a),
  both: (c) => value(17, 6, c.a) + name(17, 15, c.a),
  dot: (c) => value(20, 6, c.text) + `<circle cx='15.5' cy='16.5' r='2.5' fill='${c.a}'/>` + name(20, 15, c.grey),
  line: (c) => value(22, 6, c.text) + `<rect x='13' y='15.5' width='6' height='2' rx='1' fill='${c.a}'/>` + name(22, 15, c.grey),
  bar_bottom: (c) => value(15, 4, c.text) + name(15, 13, c.grey) + `<rect x='15' y='19' width='22' height='2' rx='1' fill='${c.a}'/>`,
};

const POSITION: Record<string, (c: Colours) => string> = {
  above: (c) => value(17, 6, c.a) + name(17, 15, c.grey),
  below: (c) => name(17, 6, c.grey) + value(17, 11, c.a),
  left: (c) => value(8, 8.5, c.a) + name(30, 10.5, c.grey),
  right: (c) => name(8, 10.5, c.grey) + value(26, 8.5, c.a),
};

// Three small pairs (10 wide) inside two edge marks.
const ALIGN_X: Record<string, number[]> = {
  left: [3, 15, 27],
  center: [9, 21, 33],
  right: [15, 27, 39],
  spread: [3, 21, 39],
  even: [6.5, 21, 35.5],
};
const align = (xs: number[]) => (c: Colours) =>
  `<path d='M1 4V20M51 4V20' stroke='${c.grey}' stroke-width='1' stroke-dasharray='2 2'/>` +
  xs.map((x) => `<rect x='${x}' y='8' width='10' height='5' rx='1.5' fill='${c.a}'/><rect x='${x}' y='15' width='8' height='2' rx='1' fill='${c.grey}'/>`).join('');

export type ValuesPicker = 'color' | 'position' | 'align';

export function valuesThumb(picker: ValuesPicker, option: string, dark: boolean): string {
  const draw = picker === 'color' ? COLOR[option] : picker === 'position' ? POSITION[option] : align(ALIGN_X[option]);
  return uri(52, 24, draw(dark ? COLOURS.dark : COLOURS.light));
}

/** A card outline with its toolbar at the top, at the bottom, or none. */
export function toolbarThumb(position: string, dark: boolean): string {
  const c = dark ? COLOURS.dark : COLOURS.light;
  const bar = (y: number) => `<rect x='8' y='${y}' width='36' height='5' rx='2.5' fill='${c.a}'/>`;
  const top = position === 'top' ? 12 : 7;
  const bottom = position === 'bottom' ? 23 : 28;
  const line = `<path d='M8 ${bottom} 18 ${top + 4} 28 ${bottom - 4} 44 ${top}' stroke='${c.grey}' stroke-width='1.5'/>`;
  return uri(
    52,
    36,
    `<rect x='2' y='1' width='48' height='34' rx='5' stroke='${c.grey}' stroke-width='1'/>` +
      (position === 'top' ? bar(4) : position === 'bottom' ? bar(27) : '') +
      line,
  );
}

/** Options for a select box with a sketch each. */
export const boxOptions = (options: [string, string][], thumb: (value: string, dark: boolean) => string) =>
  options.map(([value, label]) => ({ value, label, image: { src: thumb(value, false), src_dark: thumb(value, true) } }));
