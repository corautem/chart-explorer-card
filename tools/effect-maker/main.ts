/**
 * The effect maker: a page that builds an effect's text (docs/effects.md) from a form and an SVG drawing, and plays
 * it with the card's own effects code over a made-up chart. It sends nothing anywhere and loads nothing.
 */
import { html, nothing, render, svg } from 'lit';
import { EffectsController, PACKS, PackError, readPack, type Pack, type Scene, type Sprite } from '../../src/effects';
import { convert, flipped, joined, simplified, type Node } from './svg';

type Part = 'sprite' | 'drop';
/** Date boxes need a year; a leap year, so 29 February can be picked. Only month and day are kept. */
const YEAR = '2028-';
const LIMITS = { sprite: { height: 32, room: 3000 }, drop: { height: 12, room: 400 } };

const state = {
  id: 'my-effect',
  name: 'My effect',
  author: '',
  kind: 'rider' as Pack['kind'],
  words: '',
  /** Where it plays: over the chart, under its lines and bars, or as the card decides. */
  layer: '' as '' | NonNullable<Pack['layer']>,
  days: [] as { from: string; to: string }[],
  colors: ['#ffd54f', '#ff7043', '#4fc3f7'],
  sprite: undefined as Sprite | undefined,
  drop: undefined as Sprite | undefined,
  notes: { sprite: [] as string[], drop: [] as string[] },
  /** How much detail the slider takes out of each drawing, 0 to 100. The drawings above stay whole. */
  detail: { sprite: 0, drop: 0 },
  /** The shapes picked in each drawing, by their place in it. */
  picked: { sprite: [] as number[], drop: [] as number[] },
  /** How many times larger each picture is shown. */
  zoom: { sprite: 1, drop: 1 },
  /** Which of the two drawings is on the page. */
  tab: 'sprite' as 'sprite' | 'drop',
  dark: false,
  bars: false,
  pasted: '',
  message: '',
};

// ---- From the form to the effect's text ----

const WHY: Record<string, string> = {
  id: 'Id: lower-case letters and digits, in words joined by -, up to 30 characters. Not off, santa or fireworks.',
  name: 'Name: 1 to 40 characters, without < or >.',
  author: 'Author: up to 40 characters, without < or >.',
  words: 'Words: up to 30 characters, without < or >.',
  sprite: 'The rider has no drawing yet: open an SVG file under the tab The rider. A drawing under What it leaves behind does not count as the rider.',
  'sprite.shapes': 'The drawing has more than 40 shapes, its paths hold more than 3,000 characters, or one path holds more than 2,000. Join or delete shapes, or take out detail with the slider.',
  drop: 'The drop does not fit the format.',
  'drop.shapes': 'The drop has more than 40 shapes, or its paths hold more than 400 characters. Join or delete shapes, or take out detail with the slider.',
  colors: 'Bursts need 1 to 12 colours.',
  dates: 'At most 12 rows of days.',
};

const size = (shapes: Sprite['shapes']) => shapes.reduce((sum, shape) => sum + shape.d.length, 0);
/** Whether the paths are within what the card takes; the number of shapes is another matter, which no slider changes. */
const within = (part: Part, drawn: Sprite) => size(drawn.shapes) <= LIMITS[part].room && drawn.shapes.every((shape) => shape.d.length <= 2000);
const fits = (part: Part, drawn: Sprite) => drawn.shapes.length <= 40 && within(part, drawn);

/** Each drawing at each level is worked out once: the page asks again on every key and every step of the slider. */
const rough = new WeakMap<Sprite, Map<number, Sprite>>();
function simple(whole: Sprite, level: number): Sprite {
  const known = rough.get(whole) ?? new Map<number, Sprite>();
  rough.set(whole, known);
  const drawn = known.get(level) ?? simplified(whole, level);
  known.set(level, drawn);
  return drawn;
}

/** The least detail to take out that brings a drawing's paths within the card's limits; 100 when nothing does. */
function fitting(part: Part, whole: Sprite): number {
  let low = 0;
  let high = 100;
  // By halves: more taken out is shorter, give or take a step.
  while (low < high) {
    const middle = (low + high) >> 1;
    if (within(part, simple(whole, middle))) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** A drawing as it goes into the effect: with the slider's detail taken out. */
const made = (part: Part) => state[part] && simple(state[part], state.detail[part]);

function result(): { pack?: Pack; error?: string } {
  const day = (value: string) => value.slice(5);
  const dates = state.days.filter((row) => row.from).map((row) => day(row.from) + (row.to && row.to !== row.from ? '/' + day(row.to) : ''));
  try {
    return {
      pack: readPack({
        chart_explorer_effect: 1,
        id: state.id,
        name: state.name,
        ...(state.author.trim() && { author: state.author }),
        ...(dates.length && { dates }),
        kind: state.kind,
        ...(state.kind === 'rider' ? { sprite: made('sprite'), ...(state.drop && { drop: made('drop') }) } : { colors: state.colors }),
        ...(state.words.trim() && { words: state.words }),
        ...(state.layer && { layer: state.layer }),
      }),
    };
  } catch (error) {
    const where = error instanceof PackError ? error.where : 'effect';
    return { error: WHY[where] ?? WHY[where.replace(/\[\d+\].*$/, '')] ?? 'The field ' + where + ' does not fit the format.' };
  }
}

/** An effect's text into the form. */
function load(value: unknown): void {
  const pack = readPack(value);
  mark();
  const row = (entry: string) => {
    const [from, to = ''] = entry.split('/');
    return { from: YEAR + from, to: to && YEAR + to };
  };
  Object.assign(state, {
    id: pack.id,
    name: pack.name,
    author: pack.author ?? '',
    kind: pack.kind,
    words: pack.words ?? '',
    layer: pack.layer ?? '',
    days: (pack.dates ?? []).map(row),
    colors: pack.colors ?? state.colors,
    sprite: pack.sprite,
    drop: pack.drop,
    notes: { sprite: [], drop: [] },
    detail: { sprite: 0, drop: 0 },
    picked: { sprite: [], drop: [] },
    tab: 'sprite',
  });
}

// ---- Reading an SVG file ----

const SVG = 'http://www.w3.org/2000/svg';
const probe = document.createElement('canvas').getContext('2d');
/** Any CSS colour as #rrggbb: the browser reads it, so names and rgb() work. */
function hex(css: string): string | undefined {
  if (!probe) return undefined;
  probe.fillStyle = '#010203';
  probe.fillStyle = css;
  const read = String(probe.fillStyle);
  if (read === '#010203' && css.replace(/\s/g, '').toLowerCase() !== '#010203') return undefined;
  if (read.startsWith('#')) return read;
  const parts = read.match(/[\d.]+/g)?.slice(0, 3).map((value) => Math.round(Number(value)).toString(16).padStart(2, '0'));
  return parts?.length === 3 ? '#' + parts.join('') : undefined;
}

/** What the file's own style sheets set on each element. */
let sheets = new Map<Element, Record<string, string>>();
/** Reads them, and gives the number of rules it could not use. */
function readSheets(file: Document): number {
  sheets = new Map();
  let unread = 0;
  for (const style of file.querySelectorAll('style')) {
    // Read as data by the browser's own CSS reader; the sheet is never put to work on this page.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(style.textContent ?? '');
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSStyleRule)) continue;
      // shortcut: rules count in the order they are written, not by how exact their selector is; weigh selectors if a real file comes out wrong.
      let found: Element[] = [];
      try {
        found = [...file.querySelectorAll(rule.selectorText)];
      } catch {
        // A selector that cannot be run on the file, such as one with a namespace prefix: the drawing still opens, without this rule.
        unread++;
      }
      for (const element of found) {
        const set = sheets.get(element) ?? {};
        for (const key of rule.style) set[key] = rule.style.getPropertyValue(key);
        sheets.set(element, set);
      }
    }
  }
  return unread;
}

const plain = (element: Element): Node => ({
  tag: element.localName,
  // A style sheet wins over an attribute on the shape, so its values take the attribute's place. With the sheet read, the class has done its work.
  attrs: { ...Object.fromEntries([...element.attributes].filter((attr) => !attr.prefix && !(attr.localName === 'class' && sheets.size)).map((attr) => [attr.localName, attr.value])), ...sheets.get(element) },
  children: [...element.children].filter((child) => child.namespaceURI === SVG).map(plain),
});

const UNREADABLE = 'This is not an SVG file the page can read.';

function importSvg(part: Part, text: string): void {
  state.tab = part;
  // Parsed as a document of its own and read as data: nothing of the file is put into this page.
  const file = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = file.documentElement;
  if (file.querySelector('parsererror') || root.localName !== 'svg') {
    state.notes = { ...state.notes, [part]: [UNREADABLE] };
  } else {
    const unread = readSheets(file);
    const { sprite, notes } = convert(plain(root), hex, LIMITS[part].height, LIMITS[part].room);
    if (unread) notes.push(`${unread === 1 ? 'One rule' : unread + ' rules'} of the file's style sheet could not be read, so some colours may be missing.`);
    if (sprite) {
      mark();
      state[part] = sprite;
      // Opened whole: what to take out is the reader's choice, with the slider or the button beside it.
      state.detail = { ...state.detail, [part]: 0 };
      state.picked = { ...state.picked, [part]: [] };
    }
    // What is over the card's limits is said under the picture, where it follows the slider; said here it would stay after the drawing fits.
    state.notes = { ...state.notes, [part]: notes.filter((text) => !/^(The drawing has|The paths hold|One shape holds)/.test(text)) };
  }
  update();
}

// ---- The preview: a made-up chart, and the card's own effects code over it ----

const stage = document.getElementById('stage') as HTMLElement;
const chart = stage.querySelector('.chart') as HTMLCanvasElement;
let scene: Scene = { plot: { left: 0, top: 0, right: 0, bottom: 0 }, lines: [], bars: [] };
let playing: Pack | undefined;

const controller = new EffectsController(stage.querySelector('.effects') as HTMLCanvasElement, {
  packs: () => (playing ? [playing] : []),
  onDays: () => false,
  random: () => false,
  every: () => 0,
  duration: () => 0.25,
  speed: () => 100,
  ready: () => true,
  visible: () => true,
  scene: () => scene,
  started: () => undefined,
  ended: () => undefined,
});

function drawChart(): void {
  const width = chart.clientWidth;
  const height = chart.clientHeight;
  const ctx = chart.getContext('2d');
  if (!ctx || !width || !height) return;
  const ratio = window.devicePixelRatio || 1;
  chart.width = Math.round(width * ratio);
  chart.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const plot = { left: 16, top: 16, right: width - 16, bottom: height - 20 };
  const span = plot.bottom - plot.top;
  ctx.strokeStyle = state.dark ? 'rgba(225,225,225,0.14)' : 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(plot.left, Math.round(plot.top + (span * i) / 4) + 0.5);
    ctx.lineTo(plot.right, Math.round(plot.top + (span * i) / 4) + 0.5);
    ctx.stroke();
  }
  scene = { plot, lines: [], bars: [] };
  if (state.bars) {
    const count = 12;
    const step = (plot.right - plot.left) / count;
    ctx.fillStyle = '#ef9f27';
    for (let i = 0; i < count; i++) {
      const top = plot.bottom - span * (0.25 + 0.55 * Math.abs(Math.sin(i * 1.7 + 1)));
      ctx.fillRect(plot.left + step * (i + 0.15), top, step * 0.7, plot.bottom - top);
      scene.bars.push([plot.left + step * (i + 0.5), top]);
    }
    return;
  }
  const line: [number, number][] = [];
  for (let x = plot.left; x <= plot.right; x += 4) {
    const t = (x - plot.left) / (plot.right - plot.left);
    line.push([x, plot.top + span * (0.5 - 0.24 * Math.sin(t * 7) - 0.1 * Math.sin(t * 19 + 1))]);
  }
  ctx.beginPath();
  for (const [x, y] of line) ctx.lineTo(x, y);
  ctx.strokeStyle = '#2f7ed8';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineTo(plot.right, plot.bottom);
  ctx.lineTo(plot.left, plot.bottom);
  ctx.fillStyle = 'rgba(47,126,216,0.15)';
  ctx.fill();
  scene.lines.push(line);
}

function play(pack: Pack | undefined): void {
  playing = pack;
  if (pack) controller.test();
  else controller.stop();
}

// ---- The page ----

const set = (change: Partial<typeof state>) => {
  Object.assign(state, change);
  update();
};
const typed = (event: Event) => (event.target as HTMLInputElement).value;
/** A colour box takes six digits only. */
const six = (colour: string) => (colour.length === 4 ? '#' + [...colour.slice(1)].map((digit) => digit + digit).join('') : colour);

// ---- Undo: the drawings as they were before each change ----

type Step = Pick<typeof state, 'kind' | 'sprite' | 'drop' | 'detail' | 'notes' | 'tab'>;
const past: Step[] = [];
const future: Step[] = [];
/** The drag under way: a slider or a colour box reports every value it passes, and one drag is one step back. */
let gesture = '';
const step = (): Step => ({ kind: state.kind, sprite: state.sprite, drop: state.drop, detail: state.detail, notes: state.notes, tab: state.tab });
/** Called before every change to a drawing. */
function mark(drag = ''): void {
  if (drag && drag === gesture) return;
  gesture = drag;
  past.push(step());
  if (past.length > 200) past.shift();
  future.length = 0;
}
function travel(from: Step[], to: Step[]): void {
  const before = from.pop();
  if (!before) return;
  to.push(step());
  gesture = '';
  set({ ...before, picked: { sprite: [], drop: [] } });
}
const undo = () => travel(past, future);
const redo = () => travel(future, past);

/** The drawing without the picked shapes. */
function cut(part: Part): void {
  const sprite = state[part];
  const picked = state.picked[part];
  if (!sprite || !picked.length) return;
  mark();
  const shapes = sprite.shapes.filter((_, at) => !picked.includes(at));
  set({ [part]: shapes.length ? { ...sprite, shapes } : undefined, picked: { ...state.picked, [part]: [] } });
}

window.addEventListener('keydown', (event) => {
  // A text field keeps its own undo and its own Delete key.
  if ((event.target as Element).matches?.('input:not([type]), input[type="date"], textarea')) return;
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
    event.preventDefault();
    if (key === 'y' || event.shiftKey) redo();
    else undo();
  } else if (key === 'delete' || key === 'backspace') {
    // Only the drawing on the page: the other one is out of sight.
    cut(state.tab);
  } else if (key === 'escape') set({ picked: { ...state.picked, [state.tab]: [] } });
});

/** A file into a drawing. One too large to be a drawing, such as a video dropped by mistake, is not read, and one the reader gives up on is refused in words. */
function openFile(part: Part, file: File): void {
  const refuse = (why: string) => set({ tab: part, notes: { ...state.notes, [part]: [why] } });
  if (file.size > 5_000_000) return refuse('This file is larger than 5 MB, more than the page opens.');
  void file.text().then((text) => importSvg(part, text)).catch(() => refuse(UNREADABLE));
}

/** A file dropped on a drawing's panel; anywhere else on the page it is taken as the rider's drawing. */
function dropped(part: Part, event: DragEvent): void {
  event.preventDefault();
  event.stopPropagation();
  const file = event.dataTransfer?.files[0];
  if (!file) return;
  if (state.kind !== 'rider') set({ kind: 'rider' });
  openFile(part, file);
}
// Without this the browser leaves the page to show a dropped file.
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => dropped('sprite', event));

function chosen(part: Part, event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) openFile(part, file);
}

function drawing(part: Part, hint: string) {
  const whole = state[part];
  const sprite = made(part);
  const picked = state.picked[part];
  const level = state.detail[part];
  const room = LIMITS[part].room;
  const pick = (list: number[]) => set({ picked: { ...state.picked, [part]: list } });
  const toggle = (i: number) => pick(picked.includes(i) ? picked.filter((at) => at !== i) : [...picked, i]);
  // Every change is made to the whole drawing; the slider's work is done again on what comes out.
  const change = (shapes: Sprite['shapes'], drag = '') => {
    mark(drag);
    set({ [part]: shapes.length && whole ? { ...whole, shapes } : undefined, picked: { ...state.picked, [part]: shapes.length === whole?.shapes.length ? picked : [] } });
  };
  const rest = () => (gesture = '');
  const detail = (value: number, drag = '') => {
    mark(drag);
    set({ detail: { ...state.detail, [part]: value } });
  };
  const fit = () => whole && detail(fitting(part, whole));
  const join = () => {
    if (!whole) return;
    const first = Math.min(...picked);
    const d = whole.shapes.filter((_, at) => picked.includes(at)).map((shape) => shape.d).join('');
    change(whole.shapes.map((shape, at) => (at === first ? { ...shape, d } : shape)).filter((_, at) => at === first || !picked.includes(at)));
  };
  const colours = new Map<string, number[]>();
  whole?.shapes.forEach((shape, at) => {
    for (const colour of new Set([shape.fill, shape.stroke])) if (colour) colours.set(colour, [...(colours.get(colour) ?? []), at]);
  });
  const neighbours = whole ? whole.shapes.length - joined(whole.shapes).length : 0;
  const lead = whole?.shapes[picked[0]];
  const zoom = state.zoom[part];
  const zoomed = (times: number) => set({ zoom: { ...state.zoom, [part]: Math.min(8, Math.max(1, times)) } });
  const tall = (part === 'sprite' ? 220 : 100) * zoom;
  return html`
    <section @drop=${(event: DragEvent) => dropped(part, event)}>
      <div class="head">
        <h2><b>2</b>The drawing</h2>
        <div class="seg" role="tablist">
          ${(['sprite', 'drop'] as Part[]).map(
            (tab) => html`<button role="tab" aria-selected=${tab === part} @click=${() => set({ tab })}>${tab === 'sprite' ? 'The rider' : 'What it leaves behind'}${state[tab] ? ' ✓' : ''}</button>`,
          )}
        </div>
      </div>
      <p class="hint">${hint}</p>
      <div class="tools">
        <label class="button">Open an SVG file<input type="file" id=${part + '-file'} accept=".svg,image/svg+xml" @change=${(event: Event) => chosen(part, event)} /></label>
        <span class="seg">
          <button class="undo" ?disabled=${!past.length} @click=${undo} title="Ctrl+Z">Undo</button>
          <button class="redo" ?disabled=${!future.length} @click=${redo} title="Ctrl+Y">Redo</button>
        </span>
        ${whole
          ? html`<span class="seg">
                <button id=${part + '-out'} ?disabled=${zoom <= 1} @click=${() => zoomed(zoom / 2)} aria-label="Show the picture smaller">Smaller</button>
                <button id=${part + '-in'} ?disabled=${zoom >= 8} @click=${() => zoomed(zoom * 2)} aria-label="Show the picture larger">Larger</button>
                <button ?disabled=${zoom === 1} @click=${() => zoomed(1)}>Normal size</button>
              </span>
              <button
                @click=${() => {
                  mark();
                  set({ [part]: flipped(whole) });
                }}
              >
                Turn it to face the other way
              </button>
              <button
                @click=${() => {
                  mark();
                  set({ [part]: undefined, notes: { ...state.notes, [part]: [] }, picked: { ...state.picked, [part]: [] } });
                }}
              >
                Remove
              </button>`
          : html`<span class="hint">or drop the file anywhere on this panel</span>`}
      </div>
      ${state.notes[part].map((text) => html`<p class="note">${text}</p>`)}
      ${whole && sprite
        ? html`
            <div class="board">
            <div class="drawing">
              <div class="view" tabindex=${zoom > 1 ? 0 : -1}>
              <svg viewBox="-3 -3 ${sprite.width + 6} ${sprite.height + 6}" style="height:${tall}px;width:${(tall * (sprite.width + 6)) / (sprite.height + 6)}px" role="img" aria-label="The drawing in its box" @click=${() => picked.length && pick([])}>
                <rect width=${sprite.width} height=${sprite.height} class="box" />
                ${sprite.shapes.map((shape, i) => {
                  const click = (event: Event) => {
                    event.stopPropagation();
                    toggle(i);
                  };
                  // A thin outline is hard to hit, so it takes clicks on a wider course that is not seen.
                  return svg`<path class="shape" d=${shape.d} fill=${shape.fill ?? 'none'} stroke=${shape.stroke ?? 'none'} stroke-width=${shape.fill ? 0.5 : 1.6} stroke-linejoin="round" stroke-linecap="round" @click=${click} />
                    ${shape.fill ? nothing : svg`<path class="shape" d=${shape.d} fill="none" stroke="transparent" stroke-width="4" pointer-events="stroke" @click=${click} />`}`;
                })}
                ${level ? whole.shapes.map((shape) => svg`<path class="before" d=${shape.d} />`) : nothing}
                ${picked.map((at) => (sprite.shapes[at] ? svg`<path class="on" d=${sprite.shapes[at].d} />` : nothing))}
                <line x1="0" x2=${sprite.width} y1=${sprite.height} y2=${sprite.height} class="ground" />
              </svg>
              </div>
              ${zoom > 1 ? html`<p class="hint">${zoom} times the normal size. Scroll inside the picture to move over it.</p>` : nothing}
              <div class="meter" aria-hidden="true"><i class=${fits(part, sprite) ? '' : 'full'} style="width:${Math.min(100, (size(sprite.shapes) / room) * 100)}%"></i></div>
              <p class="hint" id=${part + '-size'}>
                Box ${sprite.width} by ${sprite.height}. ${sprite.shapes.length} of 40 shapes, ${size(sprite.shapes).toLocaleString('en-GB')} of ${room.toLocaleString('en-GB')} characters of
                path${level ? ' (' + size(whole.shapes).toLocaleString('en-GB') + ' with all its detail; the thin white line shows it)' : ''}. The green line is the edge that sits on the chart's line or bar.
              </p>
            <div class="row">
              <label>Take out detail <input type="range" id=${part + '-detail'} min="0" max="100" .value=${String(level)} @input=${(event: Event) => detail(Number(typed(event)), 'detail' + part)} @change=${rest} /></label>
              ${within(part, sprite) ? nothing : html`<button id=${part + '-fit'} @click=${fit}>Take out just enough to fit the card</button>`}
            </div>
            ${fits(part, sprite) ? (level ? html`<p class="hint fits">It fits the card now.</p>` : nothing) : html`<p class="note over">Too much for the card: ${sprite.shapes.length > 40 ? 'more than 40 shapes. Join or delete some.' : 'move the slider to the right, press the button beside it, or delete shapes.'}</p>`}
            </div>
            <div class="layers">
            <h3>Colours and shapes</h3>
            <div class="row">
              ${[...colours].map(([colour, shapes]) => {
                const all = shapes.every((at) => picked.includes(at));
                return html`<button class="chip" style="background:${colour}" aria-pressed=${all} aria-label="Pick the ${shapes.length} shapes coloured ${colour}" title="Pick the ${shapes.length} shapes coloured ${colour}" @click=${() => pick(all ? picked.filter((at) => !shapes.includes(at)) : [...new Set([...picked, ...shapes])])}></button>`;
              })}
              ${neighbours ? html`<button @click=${() => change(joined(whole.shapes))}>Join neighbours of one colour: ${neighbours} fewer ${neighbours === 1 ? 'shape' : 'shapes'}, same picture</button>` : nothing}
            </div>
            ${picked.length && lead
              ? html`<div class="row chosen">
                  <strong>${picked.length} picked</strong>
                  <button id=${part + '-cut'} @click=${() => cut(part)} title="Delete key">Delete</button>
                  ${picked.length > 1 ? html`<button id=${part + '-join'} @click=${join}>Join into one shape</button>` : nothing}
                  <label
                    >Paint
                    <input
                      type="color"
                      .value=${six(lead.fill ?? lead.stroke ?? '#000000')}
                      @input=${(event: Event) => change(whole.shapes.map((shape, at) => (picked.includes(at) ? { ...shape, [shape.fill ? 'fill' : 'stroke']: typed(event) } : shape)), 'paint' + part)}
                      @change=${rest}
                  /></label>
                  <button @click=${() => pick([])}>Pick none</button>
                </div>`
              : html`<p class="hint">Click a shape in the picture, or a colour, to pick it. Picked shapes can be deleted, painted or joined into one.</p>`}
            <ol class="shapes">
              ${whole.shapes.map((shape, i) => {
                const paint = (key: 'fill' | 'stroke', event: Event) => change(whole.shapes.map((other, at) => (at === i ? { ...other, [key]: typed(event) } : other)), key + part + i);
                return html`<li class=${picked.includes(i) ? 'on' : ''}>
                  <input type="checkbox" .checked=${picked.includes(i)} @change=${() => toggle(i)} aria-label="Pick shape ${i + 1}" />
                  ${shape.fill ? html`<label>Inside <input type="color" .value=${six(shape.fill)} @input=${(event: Event) => paint('fill', event)} @change=${rest} /></label>` : nothing}
                  ${shape.stroke ? html`<label>Outline <input type="color" .value=${six(shape.stroke)} @input=${(event: Event) => paint('stroke', event)} @change=${rest} /></label>` : nothing}
                  <button @click=${() => change(whole.shapes.filter((_, at) => at !== i))} aria-label="Delete shape ${i + 1}">Delete</button>
                </li>`;
              })}
            </ol>
            </div>
            </div>
          `
        : nothing}
    </section>
  `;
}

let text = '';
function view() {
  const { pack, error } = result();
  text = pack ? JSON.stringify(pack, null, 2) : '';
  const rider = state.kind === 'rider';
  const days = (i: number, key: 'from' | 'to', event: Event) => set({ days: state.days.map((other, at) => (at === i ? { ...other, [key]: typed(event) } : other)) });
  return html`
    <div class="form">
      <section>
        <div class="head">
          <h2><b>1</b>The effect</h2>
          <div class="seg">
            <label><input type="radio" name="kind" .checked=${rider} @change=${() => set({ kind: 'rider' })} /> A rider</label>
            <label><input type="radio" name="kind" id="bursts" .checked=${!rider} @change=${() => set({ kind: 'bursts' })} /> Bursts</label>
          </div>
        </div>
        <p class="hint">${rider ? 'A rider is a drawing that travels over the chart.' : 'Bursts are fireworks in your colours.'}</p>
        <div class="fields">
        <label>Name, shown in the card's list <input id="name" .value=${state.name} maxlength="40" @input=${(event: Event) => set({ name: typed(event) })} /></label>
        <label>Id, such as paper-boat <input id="id" .value=${state.id} maxlength="30" @input=${(event: Event) => set({ id: typed(event) })} /></label>
        <label>Author, if you want one shown <input .value=${state.author} maxlength="40" @input=${(event: Event) => set({ author: typed(event) })} /></label>
        <label
          >Words, if it should carry a greeting
          <input id="words" .value=${state.words} maxlength="30" placeholder=${rider ? 'towed on a banner' : 'formed by one more burst'} @input=${(event: Event) => set({ words: typed(event) })}
        /></label>
        <label class="wide"
          >Where it plays
          <select id="layer" .value=${state.layer} @change=${(event: Event) => set({ layer: typed(event) as typeof state.layer })}>
            <option value="">The card decides: ${rider && !state.words.trim() ? 'behind' : 'in front'}</option>
            <option value="front">In front of the chart</option>
            <option value="behind">Behind the lines and bars</option>
          </select></label
        >
        </div>
        <h3>Days</h3>
        <p class="hint">${state.days.length ? 'Only the day and the month count; the year is ignored. Leave the second box empty for a single day.' : 'No days: the effect plays every day.'}</p>
        ${state.days.map(
          (row, i) => html`<div class="row">
            <label>From <input type="date" .value=${row.from} @input=${(event: Event) => days(i, 'from', event)} /></label>
            <label>to <input type="date" .value=${row.to} @input=${(event: Event) => days(i, 'to', event)} /></label>
            <button @click=${() => set({ days: state.days.filter((_, at) => at !== i) })}>Remove</button>
          </div>`,
        )}
        ${state.days.length < 12 ? html`<button id="add-days" @click=${() => set({ days: [...state.days, { from: YEAR + '12-24', to: '' }] })}>Add days</button>` : nothing}
      </section>

      ${rider
        ? state.tab === 'sprite'
          ? drawing('sprite', 'Draw it facing right, with the part that touches the line at the bottom. The page crops the file to the drawing and sizes it; the card decides how thick outlines are.')
          : drawing('drop', 'A second, small drawing that the rider leaves on the chart along the way, as Santa leaves presents. It is optional, and without a drawing for the rider there is no effect. It has to be simple: 400 characters of path.')
        : html`<section>
            <h2><b>2</b>Colours</h2>
            <div class="row">
              ${state.colors.map(
                (colour, i) => html`<span class="swatch"
                  ><input type="color" .value=${six(colour)} aria-label="Colour ${i + 1}" @input=${(event: Event) => set({ colors: state.colors.map((other, at) => (at === i ? typed(event) : other)) })} />
                  ${state.colors.length > 1 ? html`<button @click=${() => set({ colors: state.colors.filter((_, at) => at !== i) })} aria-label="Remove colour ${i + 1}">×</button>` : nothing}</span
                >`,
              )}
              ${state.colors.length < 12 ? html`<button @click=${() => set({ colors: [...state.colors, '#ffffff'] })}>Add a colour</button>` : nothing}
            </div>
          </section>`}

      <details>
        <summary>Start from an effect that exists</summary>
        <p class="hint">Paste an effect's text to change it here, or take one of the card's own.</p>
        <textarea rows="4" .value=${state.pasted} @input=${(event: Event) => (state.pasted = typed(event))} aria-label="An effect's text"></textarea>
        <div class="row">
          <button @click=${() => open(() => JSON.parse(state.pasted))}>Open this text</button>
          ${PACKS.map((builtin) => html`<button @click=${() => open(() => ({ ...builtin, id: 'my-' + builtin.id }))}>${builtin.name}</button>`)}
        </div>
        ${state.message ? html`<p class="note">${state.message}</p>` : nothing}
      </details>
    </div>

    <div class="side">
      <section class="plays">
        <h2>How it plays</h2>
        <div class="row">
          <button id="play" @click=${() => play(pack)} ?disabled=${!pack}>Play again</button>
          <label><input type="checkbox" id="bars" .checked=${state.bars} @change=${() => set({ bars: !state.bars })} /> Bars</label>
          <label><input type="checkbox" id="dark" .checked=${state.dark} @change=${() => set({ dark: !state.dark })} /> Dark</label>
        </div>
        <div id="home"></div>
        <p class="hint">A made-up chart. The effect is played by the card's own code, so it looks as it will on a dashboard. It plays again and again, from a side picked at random.</p>
      </section>
      <section>
        <h2><b>3</b>The effect's text</h2>
        ${error ? html`<p class="note" id="problem">${error}</p>` : html`<p class="hint">Copy it, then paste it under Add an effect in the Effects tab of the card's editor.</p>`}
        <textarea id="text" rows=${text ? 12 : 3} readonly .value=${text} aria-label="The effect's text"></textarea>
        <div class="row">
          <button class="main" id="copy" ?disabled=${!pack} @click=${copy}>Copy</button>
          <button ?disabled=${!pack} @click=${save}>Save as a file</button>
          <span id="done" role="status"></span>
        </div>
      </section>
    </div>
  `;
}

function open(read: () => unknown): void {
  try {
    load(read());
    state.message = '';
  } catch (error) {
    state.message = error instanceof PackError ? 'The text does not fit the format at: ' + error.where : 'The text is not JSON.';
  }
  update();
}

const done = (words: string) => ((document.getElementById('done') as HTMLElement).textContent = words);

async function copy(): Promise<void> {
  let copied = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // A page opened from disk may not be given the clipboard; the old way still works there.
    (document.getElementById('text') as HTMLTextAreaElement).select();
    copied = document.execCommand('copy');
  }
  done(copied ? 'Copied.' : 'The browser did not allow it. The text is selected: copy it with Ctrl+C.');
}

function save(): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = state.id + '.json';
  link.click();
  URL.revokeObjectURL(link.href);
  done('Saved.');
}

const page = document.getElementById('page') as HTMLElement;
let shown = '';
let soon = 0;
let look = '';
function update(): void {
  render(view(), page);
  // The chart keeps its place in the page's own markup, so a new drawing of the form never rebuilds it.
  const home = document.getElementById('home') as HTMLElement;
  if (stage.parentElement !== home) home.append(stage);
  document.body.classList.toggle('dark', state.dark);
  const now = String(state.dark) + state.bars;
  if (now !== look) drawChart();
  // Plays again only when the effect or the chart under it changed, not on every key in a field that is wrong.
  if (text + now !== shown) {
    done('');
    // After a short rest, so a slider on its way shows the drawing change and not the effect starting over.
    window.clearTimeout(soon);
    const pack = text ? (JSON.parse(text) as Pack) : undefined;
    if (pack) soon = window.setTimeout(() => play(pack), 250);
    else play(undefined);
  }
  shown = text + now;
  look = now;
}

update();
document.getElementById('asleep')?.remove();
new ResizeObserver(() => {
  drawChart();
  if (playing) controller.test();
}).observe(chart);
