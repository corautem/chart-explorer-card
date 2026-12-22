// Stand-ins for Home Assistant's ha-form and entity picker on the test page, drawn the way
// Home Assistant draws them (filled fields with the label inside, switch rows, sliders with
// a number box, 24 px between fields), so editor pictures look like the real editor.
// Same behaviour as dev/ha-stubs.ts: inputs carry data-field="<name>".

type Schema = {
  name: string;
  type?: string;
  schema?: Schema[];
  selector?: Record<string, Record<string, unknown>>;
};
type Option = string | { value: string; label: string; description?: string; disabled?: boolean; image?: string | { src: string; src_dark?: string } };

const hex = (rgb: unknown) =>
  Array.isArray(rgb) ? `#${rgb.map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : '#000000';
const rgb = (value: string) => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
const optionValue = (o: Option) => (typeof o === 'string' ? o : o.value);
const optionLabel = (o: Option) => (typeof o === 'string' ? o : o.label);

const FORM_CSS = `
:host { display: block; font-family: inherit; }
.root > *:not(:last-child) { margin-bottom: 24px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 24px 8px; }
.field { position: relative; display: block; }
.box { position: relative; display: flex; align-items: center; min-height: 56px; box-sizing: border-box;
  background: rgba(var(--rgb-primary-text-color), 0.05); border-radius: 4px 4px 0 0;
  border-bottom: 1px solid rgba(var(--rgb-primary-text-color), 0.42); padding: 18px 12px 0 16px; }
.box .lab { position: absolute; left: 16px; top: 7px; font-size: 12px; color: var(--secondary-text-color);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; right: 12px; }
.box input, .box select { all: unset; flex: 1; min-width: 0; font-size: 16px; height: 30px; color: var(--primary-text-color); }
.box select { appearance: none; cursor: pointer; }
.box.select::after { content: ''; border: 5px solid transparent; border-top-color: var(--secondary-text-color); margin: 4px 0 0 8px; }
.box .unit { font-size: 16px; color: var(--secondary-text-color); margin-left: 4px; }
.box input[type=color] { width: 40px; flex: 0 0 40px; height: 22px; border-radius: 4px; cursor: pointer; }
.box input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
.box input[type=color]::-webkit-color-swatch { border: none; border-radius: 4px; }
.help { display: block; font-size: 12px; line-height: 16px; color: var(--secondary-text-color); padding: 4px 16px 0; }
.bool { display: flex; align-items: center; gap: 16px; min-height: 40px; font-size: 14px; color: var(--primary-text-color); cursor: pointer; }
.bool .lab { flex: 1; }
.bool input { appearance: none; position: relative; width: 36px; height: 14px; border-radius: 7px; margin: 0 4px;
  background: rgba(var(--rgb-primary-text-color), 0.38); cursor: pointer; flex: none; }
.bool input::after { content: ''; position: absolute; top: -3px; left: -4px; width: 20px; height: 20px; border-radius: 50%;
  background: #fafafa; box-shadow: 0 1px 3px rgba(0,0,0,.4); transition: left .15s; }
.bool input:checked { background: rgba(var(--rgb-primary-color), 0.5); }
.bool input:checked::after { left: 20px; background: var(--primary-color); }
.slider .lab { display: block; font-size: 14px; color: var(--primary-text-color); margin-bottom: 4px; }
.slider .row { display: flex; align-items: center; gap: 12px; }
.slider input[type=range] { flex: 1; accent-color: var(--primary-color); }
.slider .box { min-height: 40px; padding: 0 8px 0 12px; width: 92px; flex: none; }
.multi { display: flex; flex-direction: column; gap: 4px; font-size: 14px; color: var(--primary-text-color); }
.multi .lab { font-size: 12px; color: var(--secondary-text-color); }
.multi label { display: flex; align-items: center; gap: 8px; }
.multi input { accent-color: var(--primary-color); width: 18px; height: 18px; }
/* Select box mode, as ha-select-box draws it. */
.boxes .lab { display: block; font-size: 14px; color: var(--primary-text-color); margin-bottom: 8px; }
.boxes .grid-box { display: grid; gap: 12px; }
.opt { position: relative; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 12px;
  border: 1px solid var(--outline-color, var(--divider-color)); cursor: pointer; overflow: hidden; min-width: 0; }
.opt::before { content: ''; position: absolute; inset: 0; background: var(--primary-color); opacity: 0; pointer-events: none; }
.opt.on::before { opacity: 0.2; }
.opt .head { display: flex; align-items: center; gap: 8px; font-size: 14px; line-height: 20px; color: var(--primary-text-color); min-width: 0; }
.opt .head span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.opt input { appearance: none; flex: none; width: 20px; height: 20px; margin: 0; border-radius: 50%;
  border: 2px solid var(--secondary-text-color); box-sizing: border-box; cursor: pointer; }
.opt input:checked { border-color: var(--primary-color); background: radial-gradient(var(--primary-color) 0 4px, transparent 5px); }
.opt input:focus-visible { outline: 2px solid var(--primary-text-color); outline-offset: 2px; }
.opt img { display: block; margin: 0 auto; max-width: var(--ha-select-box-image-size, 96px); max-height: var(--ha-select-box-image-size, 96px); }
`;

class FakeHaForm extends HTMLElement {
  hass?: { states: Record<string, unknown>; themes?: { darkMode?: boolean } };
  computeLabel?: (s: Schema) => string;
  private helper?: (s: Schema) => string | undefined;
  // As in Home Assistant's form, a new helper function redraws the help texts and leaves the inputs, and the focus, alone.
  set computeHelper(fn: ((s: Schema) => string | undefined) | undefined) {
    this.helper = fn;
    for (const wrap of this.body?.querySelectorAll<HTMLElement>('.field') ?? []) this.help(wrap);
  }
  get computeHelper() {
    return this.helper;
  }

  private help(wrap: HTMLElement) {
    const s = (wrap as unknown as { schema: Schema }).schema;
    const text = this.helper?.(s);
    let small = wrap.querySelector<HTMLElement>(':scope > small.help');
    if (!text) return small?.remove();
    if (!small) {
      small = document.createElement('small');
      small.className = 'help';
      small.dataset.helper = s.name;
      wrap.append(small);
    }
    small.textContent = text;
  }
  private fields: Schema[] = [];
  private queued = false;
  private current: Record<string, unknown> = {};
  // Inputs from an earlier render can still fire "change" when removed; ignore them.
  private generation = 0;
  private body?: HTMLElement;

  set schema(value: Schema[]) {
    const same = JSON.stringify(value ?? []) === JSON.stringify(this.fields);
    this.fields = value ?? [];
    if (!same) this.queue();
  }
  get schema() {
    return this.fields;
  }
  set data(value: Record<string, unknown>) {
    // The same values again keep the inputs, as Home Assistant's form does; a rebuild would drop the focus.
    const same = JSON.stringify(value ?? {}) === JSON.stringify(this.current);
    this.current = value ?? {};
    if (!same) this.queue();
  }
  get data() {
    return this.current;
  }

  private queue() {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.render();
    });
  }

  connectedCallback() {
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: 'open', delegatesFocus: true });
      const style = document.createElement('style');
      style.textContent = FORM_CSS;
      this.body = document.createElement('div');
      this.body.className = 'root';
      root.append(style, this.body);
    }
    this.render();
  }

  private emit(name: string, value: unknown, generation = this.generation) {
    if (generation !== this.generation) return;
    this.current = { ...this.current, [name]: value };
    this.dispatchEvent(new CustomEvent('value-changed', { detail: { value: this.current }, bubbles: true, composed: true }));
  }

  private render() {
    if (!this.isConnected || !this.body) return;
    this.generation++;
    this.body.replaceChildren(...this.fields.map((s) => this.field(s)));
  }

  private field(s: Schema): HTMLElement {
    const gen = this.generation;
    const emit = (name: string, value: unknown) => this.emit(name, value, gen);
    if (s.type === 'grid') {
      const row = document.createElement('div');
      row.className = 'grid';
      row.append(...(s.schema ?? []).map((c) => this.field(c)));
      return row;
    }
    const label = this.computeLabel?.(s) ?? s.name;
    const selector = s.selector ?? {};
    const value = this.current[s.name];
    const wrap = document.createElement('div');
    wrap.className = 'field';
    // As Home Assistant's form does for each field's element.
    (wrap as unknown as { schema: Schema }).schema = s;
    const lab = document.createElement('span');
    lab.className = 'lab';
    lab.textContent = label;
    let input: HTMLElement;
    const number = selector.number as { mode?: string; unit_of_measurement?: string; min?: number; max?: number; step?: number } | undefined;
    if ('boolean' in selector) {
      const row = document.createElement('label');
      row.className = 'bool';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = Boolean(value);
      box.onchange = () => emit(s.name, box.checked);
      row.append(lab, box);
      wrap.append(row);
      input = box;
    } else if (number?.mode === 'slider') {
      wrap.classList.add('slider');
      const row = document.createElement('div');
      row.className = 'row';
      const range = document.createElement('input');
      range.type = 'range';
      Object.assign(range, { min: String(number.min ?? 0), max: String(number.max ?? 100), step: String(number.step ?? 1) });
      range.value = value === undefined || value === null ? String(number.min ?? 0) : String(value);
      const box = document.createElement('div');
      box.className = 'box';
      const text = document.createElement('input');
      text.value = value === undefined || value === null ? '' : String(value);
      const unit = document.createElement('span');
      unit.className = 'unit';
      unit.textContent = number.unit_of_measurement ?? '';
      box.append(text, unit);
      range.oninput = () => (text.value = range.value);
      range.onchange = () => emit(s.name, Number(range.value));
      text.onchange = () => emit(s.name, text.value === '' ? undefined : Number(text.value));
      row.append(range, box);
      wrap.append(lab, row);
      input = range;
    } else if ('select' in selector && selector.select.mode === 'box' && !selector.select.multiple && !selector.select.custom_value) {
      // Columns: min(box_max_columns, options), default 3; the selected box gets a primary overlay, as in Home Assistant.
      const options = (selector.select.options as Option[]) ?? [];
      const columns = Math.min(Number(selector.select.box_max_columns ?? 3), options.length);
      const grid = document.createElement('div');
      grid.className = 'grid-box';
      grid.setAttribute('role', 'radiogroup');
      grid.setAttribute('aria-label', label);
      grid.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
      const group = `box-${Math.random().toString(36).slice(2)}`;
      for (const option of options) {
        const item = document.createElement('label');
        const on = optionValue(option) === value;
        item.className = `opt${on ? ' on' : ''}`;
        const head = document.createElement('div');
        head.className = 'head';
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = group;
        radio.checked = on;
        radio.disabled = typeof option !== 'string' && Boolean(option.disabled);
        radio.onchange = () => {
          // The same values coming back keep these inputs, so the overlay moves here.
          for (const other of grid.children) other.classList.toggle('on', other === item);
          emit(s.name, optionValue(option));
        };
        const text = document.createElement('span');
        text.textContent = optionLabel(option);
        head.append(radio, text);
        item.append(head);
        const description = typeof option === 'string' ? undefined : option.description;
        if (description) {
          const small = document.createElement('small');
          small.textContent = description;
          head.append(small);
        }
        const image = typeof option === 'string' ? undefined : option.image;
        if (image) {
          const img = document.createElement('img');
          img.alt = '';
          img.src = typeof image === 'string' ? image : (this.hass?.themes?.darkMode && image.src_dark) || image.src;
          item.append(img);
        }
        grid.append(item);
      }
      wrap.classList.add('boxes');
      wrap.append(lab, grid);
      input = grid;
    } else if ('select' in selector && selector.select.multiple) {
      const list = document.createElement('div');
      list.className = 'multi';
      list.append(lab);
      const chosen = new Set((value as string[] | undefined) ?? []);
      for (const option of (selector.select.options as Option[]) ?? []) {
        const item = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = optionValue(option);
        box.checked = chosen.has(box.value);
        box.onchange = () => {
          if (box.checked) chosen.add(box.value);
          else chosen.delete(box.value);
          emit(s.name, [...chosen]);
        };
        item.append(box, document.createTextNode(optionLabel(option)));
        list.append(item);
      }
      wrap.append(list);
      input = list;
    } else {
      const box = document.createElement('div');
      box.className = 'box';
      box.append(lab);
      if ('select' in selector) {
        box.classList.add('select');
        const sel = document.createElement('select');
        const options = (selector.select.options as Option[]) ?? [];
        for (const option of options) {
          const o = new Option(optionLabel(option), optionValue(option));
          o.disabled = typeof option !== 'string' && !!option.disabled;
          sel.add(o);
        }
        if (value !== undefined && !options.some((o) => optionValue(o) === value)) sel.add(new Option(String(value), String(value)));
        sel.value = String(value ?? '');
        sel.onchange = () => emit(s.name, sel.value);
        input = sel;
      } else if ('color_rgb' in selector) {
        const col = document.createElement('input');
        col.type = 'color';
        col.value = hex(value);
        col.onchange = () => emit(s.name, rgb(col.value));
        input = col;
      } else if ('entity' in selector) {
        const ent = document.createElement('input');
        const list = document.createElement('datalist');
        list.id = `entities-${Math.random().toString(36).slice(2)}`;
        for (const id of Object.keys(this.hass?.states ?? {})) list.append(new Option(id, id));
        ent.setAttribute('list', list.id);
        const multiple = Boolean((selector.entity as { multiple?: boolean } | null)?.multiple);
        ent.value = multiple ? (Array.isArray(value) ? value.join(', ') : '') : String(value ?? '');
        ent.onchange = () => emit(s.name, multiple ? ent.value.split(',').map((id) => id.trim()).filter(Boolean) : ent.value);
        box.append(list);
        input = ent;
      } else {
        const text = document.createElement('input');
        if (number) text.type = 'number';
        text.value = value === undefined || value === null ? '' : String(value);
        text.onchange = () => emit(s.name, text.value === '' ? undefined : number ? Number(text.value) : text.value);
        input = text;
      }
      box.append(input);
      if (number?.unit_of_measurement) {
        const unit = document.createElement('span');
        unit.className = 'unit';
        unit.textContent = number.unit_of_measurement;
        box.append(unit);
      }
      wrap.append(box);
    }
    input.dataset.field = s.name;
    this.help(wrap);
    return wrap;
  }
}

customElements.define('ha-form', FakeHaForm);
customElements.define('ha-entity-picker', class extends HTMLElement {});

export {};
