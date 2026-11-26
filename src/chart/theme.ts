export interface Theme {
  dark: boolean;
  text: string;
  secondaryText: string;
  divider: string;
  background: string;
  primary: string;
  fontFamily: string;
}

/** Reads the Home Assistant theme variables the canvas cannot read itself. */
export function readTheme(element: Element, dark: boolean): Theme {
  const style = getComputedStyle(element);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    dark,
    text: read('--primary-text-color', dark ? '#e1e1e1' : '#212121'),
    secondaryText: read('--secondary-text-color', dark ? '#9b9b9b' : '#727272'),
    divider: read('--divider-color', dark ? 'rgba(225, 225, 225, 0.12)' : 'rgba(0, 0, 0, 0.12)'),
    background:
      read('--ha-card-background', '') || read('--card-background-color', dark ? '#1c1c1c' : '#ffffff'),
    primary: read('--primary-color', '#03a9f4'),
    fontFamily: style.fontFamily || 'system-ui, sans-serif',
  };
}

// Default series colours: eight hues in an order chosen so neighbours stay
// apart for colour-blind readers, with separate steps for light and dark themes.
const LIGHT = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const DARK = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'];

/** Colour for the n-th entity; from the ninth on, hues repeat with dashed lines. */
export function seriesColor(index: number, dark: boolean): { color: string; dashed: boolean } {
  const list = dark ? DARK : LIGHT;
  return { color: list[index % list.length], dashed: index >= list.length };
}

let probe: CanvasRenderingContext2D | null | undefined;

/** Any CSS colour as [red, green, blue], or undefined when it cannot be read. */
export function toRgb(color: string): [number, number, number] | undefined {
  let hex = color.trim();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) {
    if (probe === undefined) {
      probe = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    }
    if (!probe) return undefined;
    probe.fillStyle = '#000000';
    probe.fillStyle = color;
    const normalised = String(probe.fillStyle);
    const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(normalised);
    if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    hex = normalised;
  }
  if (hex.length === 4) hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return undefined;
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** The text colour or the background, whichever contrasts more on a colour; the text colour on a tie or an unreadable colour. */
export function inkOn(color: string, text: string, background: string): string {
  const base = toRgb(color);
  const a = toRgb(text);
  const b = toRgb(background);
  if (!base || !a || !b) return text;
  const ratio = (rgb: [number, number, number]) => {
    const [hi, lo] = [luminance(rgb), luminance(base)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  return ratio(b) > ratio(a) ? background : text;
}

/**
 * The colour, mixed with the text colour in 1 % steps only as far as needed to read at 4.5:1
 * on the background: text needs that (WCAG 1.4.3), and the series colours are chosen for lines.
 */
export function readableColor(color: string, text: string, background: string): string {
  const own = toRgb(color);
  const ink = toRgb(text);
  const back = toRgb(background);
  if (!own || !ink || !back) return color;
  const bg = luminance(back);
  const reads = (rgb: [number, number, number]) => {
    const l = luminance(rgb);
    return (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05) >= 4.5;
  };
  if (reads(own)) return color;
  for (let p = 99; p >= 0; p--) {
    const mix = own.map((c, i) => Math.round((c * p + ink[i] * (100 - p)) / 100)) as [number, number, number];
    if (reads(mix)) return `rgb(${mix.join(', ')})`;
  }
  return color;
}

/** Any CSS colour with transparency added, for fills. */
export function withAlpha(color: string, alpha: number): string {
  const rgb = toRgb(color);
  return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})` : color;
}

/**
 * The default colour of an entity's second, third... value: its own colour
 * moved towards grey, a third of the way for each step, so they read as one family.
 */
export function shadeColor(color: string, step: number): string {
  const rgb = toRgb(color);
  if (!rgb || step <= 0) return color;
  const k = Math.min(0.75, step / 3);
  return toHex(rgb.map((c) => c + (158 - c) * k));
}

export function toHex(rgb: readonly number[]): string {
  return `#${rgb.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;
}
