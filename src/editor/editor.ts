import { LitElement, css, html, nothing, svg } from 'lit';
import type { AttributeSourceInput, CardConfigInput, ColorThresholdInput, EntityConfigInput, ReferenceLineInput, YAxisInput } from '../config';
import { defaultSide, pickSide, scaleId, scaleSides } from '../units';
import type { HomeAssistant } from '../ha-types';
import { readTheme, readableColor, seriesColor, toRgb } from '../chart/theme';
import { isMissingState, stateColor, type StateColorContext } from '../chart/states';
import { isStateKind, kindSettled, rowKind } from '../rows';
import { automaticValueKey, drawsHistory, hasKnownTimeKey, itemKeys, listAttributes, numberAttributes, numberKeys } from '../data/attribute';
import { DEFAULT_QUICK_RANGES } from '../config';
import { PRESET_IDS, parseSpan } from '../time/range';
import { changedCount, defaultLead, deleteName, moveName, orderPosition, resetName, settingsFound, t, tabChanged } from '../localize';
import { version } from '../../package.json';
import { buildDebugReport } from '../debug';
import {
  ADD_ENTITY_SCHEMA,
  BASE_FORM,
  CARD_COLORS,
  cardColor,
  ENTITY_HELPERS,
  GROUPS,
  sectionSummary,
  HELPERS,
  LABELS,
  TOOLBAR_POSITION_SCHEMA,
  X_AXIS_SCHEMA,
  Y_AXIS_SCHEMA,
  referenceFromForm,
  referenceSchema,
  referenceToForm,
  setThresholdBlend,
  setThresholds,
  thresholdFromForm,
  thresholdBlendSchema,
  thresholdSchema,
  thresholdToForm,
  logScaleAllowed,
  scaleSchema,
  describe,
  entityFromForm,
  entityId,
  entitySets,
  entityParts,
  entityToForm,
  fieldsOf,
  findSettings,
  fromForm,
  groupKeys,
  linkAnimation,
  NO_RESET,
  pickedColor,
  rangeLabel,
  resetEntity,
  resetAll,
  resetKeys,
  SHARED_RESETS,
  stateColorSchema,
  tidyRangeItems,
  insertRangeItem,
  rangeIds,
  toForm,
  type EntityItem,
  type Field,
  type FormData,
  type Group,
  type ListSource,
  type TabId,
  attributeValues,
  attributeValuesSchema,
  valueFieldLabel,
  valuesFromForm,
  valuesToForm,
} from './schema';

type RangeListKey = 'quick_ranges' | 'presets';
type Glyph = 'line' | 'bar' | 'timeline' | 'band' | 'values';

const UNITS: [string, string][] = [
  ['m', 'minutes'],
  ['h', 'hours'],
  ['d', 'days'],
  ['w', 'weeks'],
  ['mo', 'months'],
  ['y', 'years'],
];

// Material Design Icons paths (Apache-2.0).
const ICONS = {
  chart: 'M16,11.78L20.24,4.45L21.97,5.45L16.74,14.5L10.23,10.75L5.46,19H22V21H2V3H4V17.54L9.5,8L16,11.78Z',
  time: 'M12,20A8,8 0 0,0 20,12A8,8 0 0,0 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20M12,2A10,10 0 0,1 22,12A10,10 0 0,1 12,22C6.47,22 2,17.5 2,12A10,10 0 0,1 12,2M12.5,7V12.25L17,14.92L16.25,16.15L11,13V7H12.5Z',
  style:
    'M12,22A10,10 0 0,1 2,12A10,10 0 0,1 12,2C17.5,2 22,6 22,11A6,6 0 0,1 16,17H14.2C13.9,17 13.7,17.2 13.7,17.5C13.7,17.6 13.8,17.7 13.8,17.8C14.2,18.3 14.4,18.9 14.4,19.5C14.5,20.9 13.4,22 12,22M12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20C12.3,20 12.5,19.8 12.5,19.5C12.5,19.3 12.4,19.2 12.4,19.1C12,18.6 11.8,18.1 11.8,17.5C11.8,16.1 12.9,15 14.3,15H16A4,4 0 0,0 20,11C20,7.1 16.4,4 12,4M6.5,10C7.3,10 8,10.7 8,11.5C8,12.3 7.3,13 6.5,13C5.7,13 5,12.3 5,11.5C5,10.7 5.7,10 6.5,10M9.5,6C10.3,6 11,6.7 11,7.5C11,8.3 10.3,9 9.5,9C8.7,9 8,8.3 8,7.5C8,6.7 8.7,6 9.5,6M14.5,6C15.3,6 16,6.7 16,7.5C16,8.3 15.3,9 14.5,9C13.7,9 13,8.3 13,7.5C13,6.7 13.7,6 14.5,6M17.5,10C18.3,10 19,10.7 19,11.5C19,12.3 18.3,13 17.5,13C16.7,13 16,12.3 16,11.5C16,10.7 16.7,10 17.5,10Z',
  data: 'M12,3C7.58,3 4,4.79 4,7V17C4,19.21 7.59,21 12,21C16.41,21 20,19.21 20,17V7C20,4.79 16.42,3 12,3M18,17C18,17.5 15.87,19 12,19C8.13,19 6,17.5 6,17V14.77C7.61,15.55 9.72,16 12,16C14.28,16 16.39,15.55 18,14.77V17M18,12.45C16.7,13.4 14.42,14 12,14C9.58,14 7.3,13.4 6,12.45V9.64C7.47,10.47 9.61,11 12,11C14.39,11 16.53,10.47 18,9.64V12.45M12,9C8.13,9 6,7.5 6,7C6,6.5 8.13,5 12,5C15.87,5 18,6.5 18,7C18,7.5 15.87,9 12,9Z',
  help: 'M15.07,11.25L14.17,12.17C13.45,12.89 13,13.5 13,15H11V14.5C11,13.39 11.45,12.39 12.17,11.67L13.41,10.41C13.78,10.05 14,9.55 14,9C14,7.89 13.1,7 12,7A2,2 0 0,0 10,9H8A4,4 0 0,1 12,5A4,4 0 0,1 16,9C16,9.88 15.64,10.67 15.07,11.25M13,19H11V17H13M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12C22,6.47 17.5,2 12,2Z',
  helpOff: 'M11,18H13V16H11V18M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,6A4,4 0 0,0 8,10H10A2,2 0 0,1 12,8A2,2 0 0,1 14,10C14,12 11,11.75 11,15H13C13,12.75 16,12.5 16,10A4,4 0 0,0 12,6Z',
  magnify:
    'M9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.44,13.73L14.71,14H15.5L20.5,19L19,20.5L14,15.5V14.71L13.73,14.44C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3M9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5Z',
  delete: 'M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z',
  back: 'M20,11V13H8L13.5,18.5L12.08,19.92L4.16,12L12.08,4.08L13.5,5.5L8,11H20Z',
  drag: 'M3,15H21V13H3V15M3,19H21V17H3V19M3,11H21V9H3V11M3,5V7H21V5H3Z',
  expand: 'M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z',
  left: 'M15.41,16.58L10.83,12L15.41,7.41L14,6L8,12L14,18L15.41,16.58Z',
  right: 'M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z',
  download: 'M5,20H19V18H5M19,9H15V3H9V9H5L12,16L19,9Z',
  restart:
    'M12,4C14.1,4 16.1,4.8 17.6,6.3C20.7,9.4 20.7,14.5 17.6,17.6C15.8,19.5 13.3,20.2 10.9,19.9L11.4,17.9C13.1,18.1 14.9,17.5 16.2,16.2C18.5,13.9 18.5,10.1 16.2,7.7C15.1,6.6 13.5,6 12,6V10.6L7,5.6L12,0.6V4M6.3,17.6C3.7,15 3.3,11 5.1,7.9L6.6,9.4C5.5,11.6 5.9,14.4 7.8,16.2C8.3,16.7 8.9,17.1 9.6,17.4L9,19.4C8,19 7.1,18.4 6.3,17.6Z',
  reset: 'M13,3A9,9 0 0,0 4,12H1L4.89,15.89L4.96,16.03L9,12H6A7,7 0 0,1 13,5A7,7 0 0,1 20,12A7,7 0 0,1 13,19C11.07,19 9.32,18.21 8.06,16.94L6.64,18.36C8.27,20 10.5,21 13,21A9,9 0 0,0 22,12A9,9 0 0,0 13,3Z',
  menuDown: 'M7,10L12,15L17,10H7Z',
  check: 'M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z',
  close:
    'M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z',
  // Kinds of row: a line, bars, a timeline strip, a band behind a line, a value only.
  line: 'M3.5,18.49L9.5,12.48L13.5,16.48L22,6.92L20.59,5.51L13.5,13.48L9.5,9.48L2,16.99L3.5,18.49Z',
  bar: 'M22,21H2V3H4V19H6V10H10V19H12V6H16V19H18V14H22V21Z',
  timeline: 'M2,9H8V15H2V9M9.5,9H17V15H9.5V9M18.5,9H22V15H18.5V9Z',
  band: 'M7,3H15V21H7V3Z',
  values:
    'M4,17V9H2V7H6V17H4M22,15C22,16.11 21.1,17 20,17H16V15H20V13H18V11H20V9H16V7H20A2,2 0 0,1 22,9V10.5A1.5,1.5 0 0,1 20.5,12A1.5,1.5 0 0,1 22,13.5V15M14,15V17H8V13C8,11.89 8.9,11 10,11H12V9H8V7H12A2,2 0 0,1 14,9V11C14,12.11 13.1,13 12,13H10V15H14Z',
};

const icon = (name: keyof typeof ICONS) =>
  svg`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${ICONS[name]}></path></svg>`;

/** A row's kind as a glyph; a band is a shaded block with a line across it. */
const glyph = (kind: Glyph, color: string) =>
  kind === 'band'
    ? svg`<svg viewBox="0 0 24 24" aria-hidden="true" style="color:${color}"><path d=${ICONS.band} opacity="0.35"></path><path d=${ICONS.line}></path></svg>`
    : svg`<svg viewBox="0 0 24 24" aria-hidden="true" style="color:${color}"><path d=${ICONS[kind]}></path></svg>`;

/** Selects the form of one field, which a reset focuses. */
const formAt = (key: string) => `ha-form[data-key="${key}"]`;
const ENTITY_ROWS = '.entities .row';

/** A default as its field shows it; "blank" or "none" when it is empty. */
const defaultText = (field: Field, value: unknown) =>
  Array.isArray(value) && !value.length ? t('reset_none') : describe(field, value) || t('reset_blank');

const TABS: { id: TabId; label: string; icon: keyof typeof ICONS }[] = [
  { id: 'chart', label: t('tab_chart'), icon: 'chart' },
  { id: 'time', label: t('tab_time'), icon: 'time' },
  { id: 'style', label: t('tab_style'), icon: 'style' },
  { id: 'data', label: t('tab_data'), icon: 'data' },
];

const GROUP_KEYS = new Map(GROUPS.map((group) => [group.id, groupKeys(group)]));

/** Grey shown in the picker for a state the card draws striped. */
const STRIPED_SWATCH = '#9e9e9e';

/** The colour the picker shows: the state's colour, or grey for one drawn striped. */
const shownColor = (state: string, context: StateColorContext) => stateColor(state, context) ?? STRIPED_SWATCH;

interface CardHelpers {
  createCardElement(config: Record<string, unknown>): Promise<HTMLElement>;
}

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<CardHelpers>;
  }
}

/**
 * Makes sure Home Assistant's form elements are registered. They load on
 * demand; opening a built-in card's editor loads them.
 */
async function loadFormElements(): Promise<void> {
  if (customElements.get('ha-form') && customElements.get('ha-entity-picker')) return;
  try {
    const helpers = await window.loadCardHelpers?.();
    const card = await helpers?.createCardElement({ type: 'entities', entities: [] });
    const editorFactory = (card?.constructor as { getConfigElement?: () => Promise<unknown> } | undefined)
      ?.getConfigElement;
    await editorFactory?.();
  } catch {
    // The editor falls back to a note pointing at the code editor.
  }
}

/** A row being dragged: where it started, where it would land, and how far it moved. */
interface Drag {
  /** Selector of the dragged list's rows, and what moves an item in it. */
  rows: string;
  move: (from: number, to: number) => void;
  from: number;
  to: number;
  pointerId: number;
  startY: number;
  dy: number;
  centres: number[];
  height: number;
}

class ChartExplorerCardEditor extends LitElement {
  static override properties = { hass: { attribute: false } };

  declare hass?: HomeAssistant;
  private _config?: CardConfigInput;
  private _form: FormData = {};
  private _tab: TabId = 'chart';
  private _editing?: number;
  private _ready = false;
  private _drag?: Drag;
  private _focusHandle?: { rows: string; index: number };
  /** Range lists open as rows to rearrange, and the last move read out in each. */
  private readonly _ordering = new Set<RangeListKey>();
  private _moved: Record<RangeListKey, string> = { quick_ranges: '', presets: '' };
  private _focusTab = false;
  /** The config before Reset all, until the next change in the editor. */
  private _undo?: CardConfigInput;
  private _confirming = false;
  /** What gets focus after the next render: the field a reset put back. */
  private _focusAfter?: string;
  /** Editor narrower than 400px: two columns of picture boxes. */
  private _narrow = false;
  private _resize?: ResizeObserver;
  private _query = '';
  /** Help text shown; kept in this browser, not in the card config. */
  private _help = (() => {
    try {
      return localStorage.getItem('chart-explorer-card-editor-help') !== 'off';
    } catch {
      return true;
    }
  })();
  /** Keys the saved config writes, the same call that saves, so counts match the YAML. */
  private _changedKeys = new Set<string>();
  /** Which foldable groups are open. Values to draw start open, as the list is chosen for them; Bars too. */
  private readonly _open = new Set<string>(['attribute-values', 'bars']);
  /** States each entity had in the last 30 days, and states typed in, for the state colours. */
  private readonly _seenStates = new Map<string, string[]>();
  private readonly _addedStates = new Map<string, string[]>();
  private readonly _fetching = new Set<string>();
  /** The debug report as shown, built once on the first press so the copy matches what was read. */
  private _debugReport?: string;
  private _debugStatus = '';

  public setConfig(config: CardConfigInput): void {
    // A config from outside (the YAML editor) ends Undo; the echo of our own save compares equal.
    if (JSON.stringify(config) !== JSON.stringify(this._config)) this._undo = undefined;
    this._config = config;
    this._form = toForm(config);
    if (this._editing !== undefined && this._editing >= (config.entities?.length ?? 0)) this._editing = undefined;
    this.requestUpdate();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this._ready) {
      void loadFormElements().then(() => {
        this._ready = true;
        this.requestUpdate();
      });
    }
    this._resize ??= new ResizeObserver(([entry]) => {
      const narrow = entry.contentRect.width < 400;
      if (narrow !== this._narrow) {
        this._narrow = narrow;
        // Next frame: a render in this one changes the height and trips the browser's loop error.
        requestAnimationFrame(() => this.requestUpdate());
      }
    });
    this._resize.observe(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
  }

  protected override updated(): void {
    if (this._focusHandle !== undefined) {
      this.renderRoot.querySelectorAll<HTMLElement>(`${this._focusHandle.rows} .handle`)[this._focusHandle.index]?.focus();
      this._focusHandle = undefined;
    }
    if (this._focusAfter) {
      const target = this.renderRoot.querySelector<HTMLElement>(this._focusAfter);
      this._focusAfter = undefined;
      // After the form has drawn its new value; ha-form's own focus() waits for that too.
      void Promise.resolve().then(() => target?.focus());
    }
    if (this._focusTab) {
      this.renderRoot.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus();
      this._focusTab = false;
    }
  }

  private get _entities(): EntityItem[] {
    return this._config?.entities ?? [];
  }

  /** The card's line width, which an entity without its own starts from; 2 when unset or not above 0. */
  private get _lineWidth(): number {
    const width = Number(this._config?.line_width);
    return width > 0 ? width : 2;
  }

  private get _dark(): boolean {
    return Boolean(this.hass?.themes?.darkMode);
  }

  /** Saves the form and entity list as the card config and tells Home Assistant. */
  private _commit(entities: EntityItem[] = this._entities): void {
    if (!this._config) return;
    this._save(fromForm(this._form, this._config, entities));
  }

  /** Reset all at once, or Undo right after it; one button, so focus stays on it. */
  private _resetAllOrUndo(): void {
    if (!this._config) return;
    this._confirming = false;
    const before = this._config;
    this._save(this._undo ?? resetAll(before));
    this._undo = this._undo ? undefined : before;
    // The reset can change the height above; keep the button in sight.
    void this.updateComplete.then(() => {
      const button = this.renderRoot.querySelector<HTMLElement>('.reset-all');
      button?.scrollIntoView({ block: 'nearest' });
      button?.focus();
    });
  }

  /** Reset all asks first; the box takes focus on Cancel, the safe choice. */
  private _askResetAll(): void {
    this._confirming = true;
    this.requestUpdate();
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('.reset-confirm .cancel')?.focus());
  }

  private _cancelResetAll(): void {
    this._confirming = false;
    this.requestUpdate();
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('.reset-all')?.focus());
  }

  private _toggleHelp(): void {
    this._help = !this._help;
    try {
      localStorage.setItem('chart-explorer-card-editor-help', this._help ? 'on' : 'off');
    } catch {
      // storage blocked: the choice lasts until the editor closes
    }
    this.requestUpdate();
  }

  private _save(config: CardConfigInput): void {
    this._config = config;
    this._form = toForm(config);
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }));
    this.requestUpdate();
  }

  private _changed(keys: string[] = []): string[] {
    return keys.filter((key) => this._changedKeys.has(key));
  }

  /** Puts settings back to their defaults (fromForm then leaves them out) and focuses what `focus` selects. */
  private _reset(keys: string[], focus?: string): void {
    if (!this._config) return;
    ({ form: this._form, config: this._config } = resetKeys(this._form, this._config, keys));
    this._focusAfter = focus;
    this._commit();
  }

  private _patch(values: FormData): void {
    this._form = { ...this._form, ...values };
    this._commit();
  }

  private _label = (schema: { name: string }) => LABELS[schema.name] ?? schema.name;

  /** The helper text, led by the default when the saved config sets another value. */
  private _helper = (schema: Field) => {
    if (schema.name === 'fade_rescale' && this._form.y_axis_zero) return t('fade_rescale_off');
    if (schema.name === 'state_times_placement' && this._form.state_times_placement === 'tooltip' && !this._form.tooltip) return t('state_times_tooltip_off');
    const help = this._help ? HELPERS[schema.name] : undefined;
    const base = BASE_FORM[schema.name];
    if (!this._changedKeys.has(schema.name) || base === undefined) return help;
    return defaultLead(describe(schema, base), help);
  };

  private _onSettings = (event: CustomEvent<{ value: FormData }>): void => {
    event.stopPropagation();
    const next = { ...this._form, ...event.detail.value };
    const shown = this._shownColors();
    for (const key of CARD_COLORS) {
      const rgb = event.detail.value[key];
      if (Array.isArray(rgb)) next[key] = cardColor(rgb, this._form[key], shown[key]);
    }
    this._form = linkAnimation(this._form, next, this._config ?? {});
    this._commit();
  };

  /** The colour the card uses where none is set: the card background for the capsule. */
  private _shownColors(): Record<string, string> {
    const theme = readTheme(this, this._dark);
    return { toolbar_color: theme.background };
  }

  /** What a card setting goes back to, as its field shows it. */
  private _defaultText(field: Field): string {
    if (field.name === 'toolbar_color') return t('reset_card_background');
    return defaultText(field, field.name === 'animation' ? !this._form.lightweight : BASE_FORM[field.name]);
  }

  private _settingsForm(schema: unknown[], data: FormData = this._form) {
    return this._fields(schema, (field) => {
      const key = field.name;
      const form = html`<ha-form
        data-key=${key}
        .hass=${this.hass}
        .data=${data}
        .schema=${[field]}
        .disabled=${key === 'fade_rescale' && !!this._form.y_axis_zero}
        .computeLabel=${this._label}
        .computeHelper=${this._helper}
        @value-changed=${this._onSettings}
      ></ha-form>`;
      if (!this._changedKeys.has(key) || NO_RESET.includes(key)) return this._gutter(form);
      return this._gutter(form, resetName(this._label(field), this._defaultText(field)), () => this._reset([key], formAt(key)));
    });
  }

  /** One ha-form per field, so each has its own gutter; fields in a grid row sit side by side. */
  private _fields(schema: unknown[], cell: (field: Field) => unknown) {
    const row = (item: Field) => (item.type === 'grid' ? html`<div class="pair">${(item.schema ?? []).map(cell)}</div>` : cell(item));
    return html`<div class="fields">${(schema as Field[]).map(row)}</div>`;
  }

  /** A setting behind a gutter on its starting side, which holds the reset button while the setting differs from its default. */
  private _gutter(content: unknown, label?: string, reset?: () => void) {
    return html`<div class="field">
      <span class="gutter">
        ${reset ? html`<button class="field-reset" aria-label=${label ?? nothing} title=${label ?? nothing} @click=${reset}>${icon('reset')}</button>` : nothing}
      </span>
      <div class="field-body">${content}</div>
    </div>`;
  }

  private _select(tab: TabId): void {
    this._tab = tab;
    this._editing = undefined;
    this.requestUpdate();
  }

  /** Left, Right, Home and End move between the tabs (roving tabindex). */
  private _tabKey(event: KeyboardEvent, index: number): void {
    const n = TABS.length;
    const keys: Record<string, number> = { ArrowRight: (index + 1) % n, ArrowLeft: (index + n - 1) % n, Home: 0, End: n - 1 };
    const to = keys[event.key];
    if (to === undefined) return;
    event.preventDefault();
    this._focusTab = true;
    this._select(TABS[to].id);
  }

  protected override render() {
    if (!this._config) return nothing;
    if (!this._ready) return html`<div class="note">Loading…</div>`;
    if (!customElements.get('ha-form')) {
      return html`<div class="note">This editor needs Home Assistant's form elements. Use the code editor instead.</div>`;
    }
    this._changedKeys = new Set(Object.keys(fromForm(this._form, this._config, this._entities)));
    const searching = this._query.trim().length >= 2;
    const resettable = this._undo || JSON.stringify(resetAll(this._config)) !== JSON.stringify(this._config);
    return html`
      <div class="search-row">
      <div class="search" role="search">
        ${icon('magnify')}
        <input
          type="search"
          placeholder=${t('find_setting')}
          aria-label=${t('find_setting')}
          .value=${this._query}
          @input=${(event: Event) => {
            this._query = (event.target as HTMLInputElement).value;
            this.requestUpdate();
          }}
          @keydown=${(event: KeyboardEvent) => {
            if (event.key !== 'Escape' || !this._query) return;
            event.preventDefault();
            event.stopPropagation();
            this._query = '';
            this.requestUpdate();
          }}
        />
      </div>
      <button
        class="help-toggle"
        aria-pressed=${this._help ? 'true' : 'false'}
        aria-label=${t('help_text')}
        title=${t('help_text')}
        @click=${() => this._toggleHelp()}
      >
        ${icon(this._help ? 'help' : 'helpOff')}
      </button>
      </div>
      <div class="tabs" role="tablist" aria-label="Settings">
        ${TABS.map((tab, index) => {
          const selected = this._tab === tab.id && !searching;
          const count = GROUPS.filter((g) => g.tab === tab.id).reduce((sum, g) => sum + this._changed(GROUP_KEYS.get(g.id)).length, 0);
          return html`<button
            role="tab"
            id="tab-${tab.id}"
            aria-selected=${selected ? 'true' : 'false'}
            aria-controls="panel"
            aria-label=${count ? tabChanged(tab.label, count) : nothing}
            tabindex=${this._tab === tab.id ? '0' : '-1'}
            @click=${() => {
              this._query = '';
              this._select(tab.id);
            }}
            @keydown=${(event: KeyboardEvent) => this._tabKey(event, index)}
          >
            ${icon(tab.icon)}<span>${tab.label}</span>${count
              ? html`<span class="tab-count" aria-hidden="true">${count}</span>`
              : nothing}
          </button>`;
        })}
      </div>
      <div class="live" role="status">${searching ? this._foundText() : this._undo ? t('reset_all_done') : ''}</div>
      <div class="panel" id="panel" @focusin=${this._onFocusIn} role=${searching ? nothing : 'tabpanel'} aria-labelledby=${searching ? nothing : `tab-${this._tab}`}>
        ${searching ? this._renderSearch() : this._renderTab()}
      </div>
      ${this._renderResetAll(resettable && this._tab === 'data' && !searching)}
    `;
  }

  /** On the Data tab only, the last element; a first press asks. Undo stays until the editor closes. */
  private _renderResetAll(shown: boolean) {
    if (!shown) {
      this._confirming = false;
      return nothing;
    }
    if (this._confirming) {
      return html`<div
        class="reset-confirm"
        role="alertdialog"
        aria-labelledby="reset-confirm-text"
        @keydown=${(event: KeyboardEvent) => {
          if (event.key !== 'Escape') return;
          event.preventDefault(); // else Home Assistant's dialog takes the Escape as its own
          event.stopPropagation();
          this._cancelResetAll();
        }}
      >
        <p id="reset-confirm-text">${t('reset_all_confirm')}</p>
        <button @click=${() => this._resetAllOrUndo()}>${t('reset_all')}</button>
        <button class="cancel" @click=${() => this._cancelResetAll()}>${t('cancel')}</button>
      </div>`;
    }
    return html`<button class="reset-all" @click=${() => (this._undo ? this._resetAllOrUndo() : this._askResetAll())}>${t(this._undo ? 'undo' : 'reset_all')}</button>`;
  }

  private _renderTab() {
    if (this._tab === 'chart' && this._editing !== undefined) return this._renderEntityEditor(this._editing);
    const groups = GROUPS.filter((group) => group.tab === this._tab).map(
      (group) => html`${group.id === 'title' ? this._renderEntityList() : nothing}${this._renderGroup(group)}`,
    );
    // After an update the browser can keep running the old file until it reloads; this says which one it runs.
    return this._tab === 'data' ? html`${groups}${this._renderDebug()}` : groups;
  }

  /** The version line, and the debug report: the first press shows it, Copy then copies exactly the text shown. */
  private _renderDebug() {
    const report = this._debugReport;
    return html`<div class="version-row">
        <p class="version">Chart Explorer Card ${version}</p>
        ${report === undefined ? html`<button class="debug-report" @click=${() => this._showDebug()}>Copy debug report</button>` : nothing}
      </div>
      ${report === undefined
        ? nothing
        : html`<div class="debug">
            <textarea class="debug-text" readonly rows="12" spellcheck="false" aria-label="Debug report" .value=${report}></textarea>
            <p class="note">Entity IDs, names, titles and other free text are replaced; option values such as colours, ranges and units stay. Read the report before you share it.</p>
            <div class="debug-actions">
              <button class="debug-copy" @click=${() => void this._copyDebug()}>Copy</button>
              <button class="debug-close" @click=${() => this._closeDebug()}>Close</button>
            </div>
            <p class="note debug-status" role="status">${this._debugStatus}</p>
          </div>`}`;
  }

  private _showDebug(): void {
    this._debugReport = buildDebugReport({
      version,
      hass: this.hass,
      config: this._config,
      userAgent: navigator.userAgent,
      deviceZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    this._debugStatus = '';
    this._focusAfter = '.debug-copy';
    this.requestUpdate();
  }

  /** The clipboard first; where the browser blocks it (Home Assistant over plain http), the selected text and the copy command. */
  private async _copyDebug(): Promise<void> {
    const text = this._debugReport ?? '';
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const area = this.renderRoot.querySelector<HTMLTextAreaElement>('.debug-text');
      area?.focus();
      area?.select();
      try {
        copied = Boolean(area) && document.execCommand('copy');
      } catch {
        copied = false;
      }
    }
    this._debugStatus = copied ? 'Debug report copied.' : 'This browser blocks copying here. The text is selected: press Ctrl+C, or Cmd+C on a Mac.';
    this.requestUpdate();
  }

  private _closeDebug(): void {
    this._debugReport = undefined;
    this._debugStatus = '';
    this._focusAfter = '.debug-report';
    this.requestUpdate();
  }

  /**
   * A field that gains focus under a stuck group heading is scrolled into view.
   * The inputs sit in ha-form's shadow roots, out of reach of CSS scroll-margin;
   * the check waits a frame, as the browser scrolls to the focused input after this event.
   */
  private readonly _onFocusIn = (event: FocusEvent) => {
    const target = event.target as HTMLElement;
    const top = target.closest('.group')?.querySelector('.group-top');
    if (!top || top.contains(target)) return;
    requestAnimationFrame(() => {
      if (target.getBoundingClientRect().top < top.getBoundingClientRect().bottom) target.scrollIntoView({ block: 'center' });
    });
  };

  /** A heading is stuck when its group's top has scrolled above it, past the top of the scrolling area. */
  private _stuck(group: Element | null): boolean {
    const top = group?.querySelector('.group-top');
    return Boolean(group && top && group.getBoundingClientRect().top < top.getBoundingClientRect().top - 2);
  }

  private _renderGroup(group: Group) {
    if (group.id === 'bars' && !this._barsShown()) return nothing;
    if (!group.fold) return html`<div class="block" data-block=${group.id}>${this._groupContent(group)}</div>`;
    const keys = GROUP_KEYS.get(group.id) ?? [];
    // Switched-off custom entries stay through a reset, so they alone do not offer one.
    const resettable = this._changed(keys).some((key) => !key.startsWith('unused_'));
    const reset = resettable ? () => this._reset(keys, `#head-${group.id}`) : undefined;
    return this._group(group.id, group.title, () => this._groupContent(group), group.summary?.(this._form), this._changed(keys).length, reset);
  }

  /** The form with the colour picker's value as RGB, the colour in use when none is set. */
  private _colourData(): FormData {
    const shown = this._shownColors();
    const rgb = (key: string) => {
      const value = this._form[key];
      return Array.isArray(value) ? value : toRgb(typeof value === 'string' ? value : shown[key]) ?? toRgb(shown[key]);
    };
    return { ...this._form, toolbar_color: rgb('toolbar_color') };
  }

  private _groupContent(group: Group) {
    const form = () => this._settingsForm(group.schema(this._form, this._narrow));
    switch (group.id) {
      case 'toolbar':
        return this._renderToolbarPicker();
      case 'toolbar-buttons':
        return html`${form()}${this._renderRangeList('quick_ranges')}`;
      case 'menu-entries':
        return this._renderRangeList('presets');
      case 'shape': {
        return this._settingsForm(group.schema(this._form, this._narrow), this._colourData());
      }
      case 'axes':
        return html`<h4>${t('time_axis')}</h4>${this._settingsForm(X_AXIS_SCHEMA)}<h4>${t('value_axis')}</h4>${this._settingsForm(Y_AXIS_SCHEMA)}`;
      case 'scales':
        return this._renderScales();
      case 'reference-lines':
        return this._renderReferenceLines();
      case 'data':
        return html`${this._help ? html`<p class="note">${t('data_note')}</p>` : nothing}
          ${form()}`;
      default:
        return form();
    }
  }

  private _scaleEntries(): YAxisInput[] {
    return Array.isArray(this._form.y_axes) ? (this._form.y_axes as YAxisInput[]) : [];
  }

  /** The chart's scales, by the card's rule (scaleId). */
  private _scales(): { id: string; unit: string }[] {
    const units: string[] = [];
    const scales: { id: string; unit: string }[] = [];
    this._entities.forEach((item) => {
      const e = typeof item === 'string' ? undefined : item;
      const unit = e?.unit ?? String(this.hass?.states[entityId(item)]?.attributes.unit_of_measurement ?? '');
      const kind = this._glyphKind(item);
      if (kind ? kind !== 'line' && kind !== 'bar' : !unit) return;
      const id = e?.y_axis || scaleId(unit, units);
      if (!scales.some((s) => s.id === id)) scales.push({ id, unit });
    });
    return scales;
  }

  /** The scales as select options; a scale an entity named itself shows that name beside its unit. */
  private _scaleOptions(): [string, string][] {
    return this._scales().map((s): [string, string] => [s.id, !s.unit ? s.id : /^(left|right|unit:)/.test(s.id) ? s.unit : `${s.unit} (${s.id})`]);
  }

  /** The saved lines, one row of fields each, with a button to remove it and one to add another. */
  private _renderReferenceLines() {
    const lines = Array.isArray(this._form.reference_lines) ? (this._form.reference_lines as ReferenceLineInput[]) : [];
    const automatic = readTheme(this, this._dark).secondaryText;
    const schema = referenceSchema(this._scaleOptions());
    const set = (next: ReferenceLineInput[]) => this._patch({ reference_lines: next });
    return html`${lines.map(
      (line, index) => html`<div class="ref-line" data-line=${index}>
        <ha-form
          .hass=${this.hass}
          .data=${referenceToForm(line, automatic)}
          .schema=${schema}
          .computeLabel=${(field: { name: string }) => LABELS[`reference_${field.name}`] ?? field.name}
          .computeHelper=${(field: { name: string }) => (this._help ? HELPERS[`reference_${field.name}`] : undefined)}
          @value-changed=${(event: CustomEvent<{ value: FormData }>) => {
            event.stopPropagation();
            // A cleared number box gives no number: the line keeps its value.
            const value = Number.isFinite(event.detail.value.value) ? event.detail.value.value : line.value;
            set(lines.map((was, i) => (i === index ? referenceFromForm({ ...event.detail.value, value }, was, automatic) : was)));
          }}
        ></ha-form>
        <button class="icon remove-reference" title="Remove" aria-label="Remove reference line ${index + 1}" @click=${() => set(lines.filter((_, i) => i !== index))}>
          ${icon('delete')}
        </button>
      </div>`,
    )}
    <div class="add-state">
      <button class="add-reference" @click=${() => set([...lines, { value: 0 }])}>Add a reference line</button>
    </div>`;
  }

  /** For each side, the scale shown there and that scale's range, written to its `y_axes` entry. */
  private _renderScales() {
    const entries = this._scaleEntries();
    const ids = this._scales().map((scale) => scale.id);
    const sides = scaleSides(ids, (id) => entries.find((e) => e.id === id)?.side);
    const options = this._scaleOptions();
    // Said once, under the first side that would offer the choice.
    const noteSide = this._help && !logScaleAllowed(this._form) ? (['right', 'left'] as const).find((side) => ids[sides.indexOf(side)] !== undefined) : undefined;
    return (['right', 'left'] as const).map((side, index) => {
      const holder: string | undefined = ids[sides.indexOf(side)];
      const entry: Partial<YAxisInput> = (holder && entries.find((e) => e.id === holder)) || {};
      const byDefault = ids.find((id) => defaultSide(id) === side) ?? 'none';
      const title = side === 'left' ? t('left_side') : t('right_side');
      const data: FormData = { scale_unit: holder ?? 'none', scale_min: entry.min, scale_max: entry.max, scale_type: entry.scale ?? 'linear' };
      const cell = (field: Field) => {
        const key = field.name.replace('scale_', '') as 'unit' | 'min' | 'max' | 'type';
        const form = html`<ha-form
          .hass=${this.hass}
          .data=${data}
          .schema=${[field]}
          .computeLabel=${this._label}
          .computeHelper=${index === 0 ? this._helper : undefined}
          @value-changed=${(event: CustomEvent<{ value: FormData }>) => {
            event.stopPropagation();
            const value = event.detail.value[field.name];
            if (key === 'unit') this._setSide(side, String(value));
            else if (key === 'type') holder && this._setScale(holder, 'scale', value === 'log' ? 'log' : undefined);
            // A cleared number box gives no number: the scale fits the values again.
            else if (holder) this._setScale(holder, key, Number.isFinite(value) ? value : undefined);
          }}
        ></ha-form>`;
        const set = key === 'unit' ? data.scale_unit !== byDefault : key === 'type' ? entry.scale === 'log' : entry[key] !== undefined;
        if (!set) return this._gutter(form);
        const reset = () => (key === 'unit' ? this._setSide(side, byDefault) : holder && this._setScale(holder, key === 'type' ? 'scale' : key, undefined));
        return this._gutter(form, resetName(`${title} ${this._label(field)}`, t('reset_automatic')), reset);
      };
      const note = side === noteSide ? html`<p class="note field-note">${t('log_hidden_note')}</p>` : nothing;
      return html`<h4>${title}</h4>${this._fields(scaleSchema(options, holder !== undefined, logScaleAllowed(this._form)), cell)}${note}`;
    });
  }

  /** Shows `chosen` (a scale id, or 'none') on `side`, writing only the sides that differ from the defaults. */
  private _setSide(side: 'left' | 'right', chosen: string): void {
    const ids = this._scales().map((scale) => scale.id);
    const entries = [...this._scaleEntries()];
    const now = scaleSides(ids, (id) => entries.find((e) => e.id === id)?.side);
    pickSide(ids, now, side, chosen).forEach((value, i) => {
      const at = entries.findIndex((e) => e.id === ids[i]);
      if (at >= 0) entries[at] = { ...entries[at], side: value };
      else if (value) entries.push({ id: ids[i], side: value });
    });
    this._patch({ y_axes: entries });
  }

  private _setScale(id: string, key: keyof YAxisInput, value: unknown): void {
    const entries = [...this._scaleEntries()];
    const at = entries.findIndex((e) => e.id === id);
    const entry = { ...(entries[at] ?? { id }), [key]: value };
    if (at < 0) entries.push(entry);
    else entries[at] = entry;
    this._patch({ y_axes: entries });
  }

  /**
   * A group of settings that folds away: its title, a line with its current
   * values and a count of changed settings, and in the gutter before it a
   * reset for all of them while `reset` is given.
   */
  private _group(id: string, title: string, content: () => unknown, summary?: string, changed = 0, reset?: () => void) {
    const open = this._open.has(id);
    return html`
      <div class="group ${open ? 'open' : ''}" data-group=${id}>
        <div class="group-top">
        <span class="gutter">
          ${reset
            ? html`<button class="field-reset group-reset" aria-label=${resetName(title, t('reset_defaults'))} title=${resetName(title, t('reset_defaults'))} @click=${reset}>
                ${icon('reset')}
              </button>`
            : nothing}
        </span>
        <button
          class="group-head"
          id="head-${id}"
          aria-expanded=${open ? 'true' : 'false'}
          aria-controls="body-${id}"
          @click=${(event: Event) => {
            // While stuck, a click brings back the start of the group and leaves it open.
            const group = (event.currentTarget as HTMLElement).closest('.group');
            if (open && this._stuck(group)) return group?.scrollIntoView({ block: 'start' });
            if (open) this._open.delete(id);
            else this._open.add(id);
            this.requestUpdate();
          }}
        >
          <span class="group-text">
            <span class="group-title">${title}</span>
            ${summary ? html`<span class="group-summary">${summary}</span>` : nothing}
          </span>
          ${changed ? html`<span class="pill">${changedCount(changed)}</span>` : html`<span></span>`} ${icon('expand')}
        </button>
        </div>
        ${open
          ? html`<div class="group-body" id="body-${id}" role="region" aria-labelledby="head-${id}">
              ${content()}
            </div>`
          : nothing}
      </div>
    `;
  }

  // ---- Toolbar picker ----

  /**
   * Toolbar position as pictures, then the toolbar itself in the card's order,
   * each part switching its setting. Quick ranges live in the Presets menu, so
   * they never show as buttons here.
   */
  private _renderToolbarPicker() {
    const f = this._form;
    const off = f.toolbar_position === 'off';
    const part = (key: string, cls: string, content: unknown) => {
      const shown = f[key] !== false;
      const label = LABELS[key];
      return html`<button
        class="part ${cls}"
        aria-pressed=${shown ? 'true' : 'false'}
        aria-label=${label}
        title=${`${label}: ${shown ? t('shown') : t('hidden')}`}
        aria-disabled=${off ? 'true' : 'false'}
        @click=${() => !off && this._patch({ [key]: !shown })}
      >
        ${content}
      </button>`;
    };
    const arrows = f.show_arrows !== false;
    const parts = SHARED_RESETS['toolbar-parts'];
    const reset = this._changed(parts).length ? () => this._reset(parts, '.mock .part') : undefined;
    return html`
      ${this._settingsForm(TOOLBAR_POSITION_SCHEMA)}
      <div class="mock-title beside">${t('toolbar_parts')}</div>
      ${this._gutter(html`<div class="mock ${off ? 'off' : ''}" role="group" aria-label=${t('toolbar_parts')}>
        ${part('show_arrows', 'icon-part', icon('left'))}
        ${part('show_now_button', '', t('now'))}
        <button
          class="part icon-part"
          aria-hidden="true"
          tabindex="-1"
          aria-pressed=${arrows ? 'true' : 'false'}
          @click=${() => !off && this._patch({ show_arrows: !arrows })}
        >
          ${icon('right')}
        </button>
        ${part('show_reset_button', 'icon-part', icon('restart'))}
        ${part('show_range_label', 'label', html`<span>${LABELS.show_range_label}</span>`)}
        ${part('show_presets_menu', 'presets', html`<span>${rangeLabel(String(f.default_range))}</span>${icon('menuDown')}`)}
        ${part('show_download', 'icon-part', icon('download'))}
      </div>`, resetName(t('toolbar_parts'), t('reset_all_shown')), reset)}
      ${off || this._help ? html`<div class="caption beside">${off ? t('toolbar_off') : t('toolbar_tap')}</div>` : nothing}
    `;
  }

  // ---- Search ----

  private _goTo(group: Group): void {
    this._query = '';
    this._tab = group.tab;
    this._editing = undefined;
    if (group.fold) this._open.add(group.id);
    // The crumb goes away with the results; focus would fall to the page.
    if (group.fold) this._focusAfter = `#head-${group.id}`;
    else this._focusTab = true;
    this.requestUpdate();
  }

  /** An entity setting opens the first entity's page, with the section that holds it unfolded. */
  private _goToEntity(section?: string): void {
    this._query = '';
    this._tab = 'chart';
    this._editing = 0;
    if (section) this._open.add(section);
    this._focusAfter = section ? `#head-${section}` : 'button[aria-label="All entities"]';
    this.requestUpdate();
  }

  private _hits() {
    return findSettings(this._query, this._form, this._narrow, this._barsShown());
  }

  /** The live region keeps one element, so a screen reader reads each new count. */
  private _foundText(): string {
    const n = this._hits().length;
    return n === 0 ? t('no_settings_found') : settingsFound(n);
  }

  private _barsShown(): boolean {
    return this._form.chart_type === 'bar' || this._entities.some((item) => typeof item !== 'string' && item.type === 'bar');
  }

  private _renderSearch() {
    const hits = this._hits();
    const tabName = (tab: TabId) => TABS.find((t) => t.id === tab)?.label;
    return html`
      ${hits.map((hit) =>
        hit.group
          ? html`<div class="hit">
              <button class="crumb" @click=${() => this._goTo(hit.group as Group)}>
                ${tabName(hit.group.tab)} › ${hit.group.title} · <code>${hit.field.name}</code>
              </button>
              ${hit.when ? html`<div class="when">${hit.when}</div>` : nothing}
              ${hit.pointer ? html`<div class="pointer">${this._label(hit.field)}</div>` : this._settingsForm([hit.field], this._colourData())}
            </div>`
          : html`<div class="hit">
              <button class="crumb" ?disabled=${!this._entities.length} @click=${() => this._goToEntity(hit.entity?.section?.id)}>
                ${t('entity_page')}${hit.entity?.section ? ` › ${hit.entity.section.title}` : ''} · <code>${hit.field.name}</code>
              </button>
              ${hit.when ? html`<div class="when">${hit.when}</div>` : nothing}
              <div class="pointer">${this._label(hit.field)}</div>
            </div>`,
      )}
    `;
  }

  // ---- Quick ranges and menu entries ----

  private _lists(key: RangeListKey) {
    const unusedKey = key === 'quick_ranges' ? 'unused_quick_ranges' : 'unused_presets';
    const defaults: readonly string[] = key === 'quick_ranges' ? DEFAULT_QUICK_RANGES : PRESET_IDS;
    const selected = rangeIds(this._form[key]);
    const unused = tidyRangeItems(this._form[unusedKey]).filter((id) => !selected.includes(id));
    const custom = tidyRangeItems([...selected.filter((id) => !defaults.includes(id)), ...unused]);
    return { unusedKey, defaults, selected, unused, custom };
  }

  private _saveLists(key: RangeListKey, selected: string[], unused: string[]): void {
    const { unusedKey } = this._lists(key);
    this._form = { ...this._form, [key]: selected, [unusedKey]: tidyRangeItems(unused) };
    this._commit();
  }

  /** Standard entries switch on and off; custom ones too, and switched off they wait in the unused list. */
  private _toggleRange(key: RangeListKey, id: string): void {
    const { defaults, selected, unused } = this._lists(key);
    if (selected.includes(id)) {
      this._saveLists(key, selected.filter((x) => x !== id), defaults.includes(id) ? unused : [...unused, id]);
    } else {
      this._saveLists(key, insertRangeItem(key, selected, id), unused.filter((x) => x !== id));
    }
  }

  private _moveRange(key: RangeListKey, from: number, to: number): void {
    const { selected, unused } = this._lists(key);
    const [id] = selected.splice(from, 1);
    selected.splice(to, 0, id);
    this._moved = { ...this._moved, [key]: orderPosition(rangeLabel(id), to + 1, selected.length) };
    this._saveLists(key, selected, unused);
  }

  private _toggleOrder(key: RangeListKey): void {
    if (!this._ordering.delete(key)) this._ordering.add(key);
    this._moved = { ...this._moved, [key]: '' };
    this.requestUpdate();
  }

  private _deleteRange(key: RangeListKey, id: string): void {
    const { selected, unused } = this._lists(key);
    this._saveLists(key, selected.filter((x) => x !== id), unused.filter((x) => x !== id));
  }

  private _addLength(key: RangeListKey, event: Event): void {
    const row = (event.currentTarget as HTMLElement).closest('.add-range');
    const amountInput = row?.querySelector<HTMLInputElement>('.amount');
    const unit = row?.querySelector<HTMLSelectElement>('.unit')?.value ?? 'h';
    const ahead = row?.querySelector<HTMLSelectElement>('.direction')?.value === 'next';
    const amount = Number(amountInput?.value);
    if (!Number.isInteger(amount) || amount < 1) {
      amountInput?.focus();
      return;
    }
    if (amountInput) amountInput.value = '';
    const id = tidyRangeItems([`${ahead ? '+' : ''}${amount}${unit}`])[0];
    const { selected, unused } = this._lists(key);
    if (!id || selected.includes(id)) return;
    this._saveLists(key, insertRangeItem(key, selected, id), unused.filter((x) => x !== id));
  }

  /** Adds a span typed as -12h+60h or today+72h; anything else is refused and the box stays for a fix. */
  private _addSpan(key: RangeListKey, event: Event): void {
    const input = (event.currentTarget as HTMLElement).closest('.add-span')?.querySelector<HTMLInputElement>('.span-text');
    const span = parseSpan(input?.value ?? '');
    if (!input || !span) {
      input?.classList.add('invalid');
      input?.focus();
      return;
    }
    input.classList.remove('invalid');
    input.value = '';
    const { selected, unused } = this._lists(key);
    if (selected.includes(span.id)) return;
    this._saveLists(key, insertRangeItem(key, selected, span.id), unused.filter((x) => x !== span.id));
  }

  /** Change order under a list; open, its entries as rows with drag handles, and Done. */
  private _renderOrder(key: RangeListKey, selected: string[]) {
    if (selected.length < 2) return nothing;
    const open = this._ordering.has(key);
    const rows = `.range-list[data-list="${key}"] .order-row`;
    const move = (from: number, to: number) => this._moveRange(key, from, to);
    return html`
      ${open
        ? html`<div class="order beside ${this._drag?.rows === rows ? 'dragging' : ''}">
              ${selected.map((id, index) => {
                const on = this._handleEvents(index, rows, selected.length, move);
                const label = rangeLabel(id);
                return html`<div class="row order-row ${this._drag?.rows === rows && this._drag.from === index ? 'lifted' : ''}" style=${this._rowShift(index, rows)}>
                  <span
                    class="handle"
                    role="button"
                    tabindex="0"
                    title=${t('drag_reorder')}
                    aria-label=${moveName(label)}
                    @pointerdown=${on.down}
                    @pointermove=${on.move}
                    @pointerup=${on.up}
                    @pointercancel=${on.up}
                    @keydown=${on.key}
                  >
                    ${icon('drag')}
                  </span>
                  <span class="row-name">${label}</span>
                </div>`;
              })}
            </div>
            <div class="live beside" role="status">${this._moved[key]}</div>`
        : nothing}
      <button class="order-toggle beside" aria-expanded=${open ? 'true' : 'false'} @click=${() => this._toggleOrder(key)}>
        ${t(open ? 'order_done' : 'change_order')}
      </button>
    `;
  }

  /**
   * A list's standard entries as buttons that switch on and off, then custom
   * lengths in another shade, which switch too and can be deleted, then the row
   * that adds a length.
   */
  private _renderRangeList(key: RangeListKey) {
    const { defaults, selected, custom } = this._lists(key);
    const title = key === 'quick_ranges' ? 'Quick ranges' : 'Menu entries';
    const reset = this._changedKeys.has(key) ? () => this._reset(SHARED_RESETS[key], `.range-list[data-list="${key}"] .toggle-main`) : undefined;
    const chip = (id: string, isCustom: boolean) => {
      const on = selected.includes(id);
      const label = rangeLabel(id);
      return html`<span class="toggle ${on ? 'on' : ''} ${isCustom ? 'custom' : ''}">
        <button
          class="toggle-main"
          aria-pressed=${on ? 'true' : 'false'}
          title=${on ? t('chip_shown') : t('chip_hidden')}
          @click=${() => this._toggleRange(key, id)}
        >
          ${on ? icon('check') : nothing}${label}
        </button>
        ${isCustom
          ? html`<button class="chip-remove" title=${t('chip_delete')} aria-label=${deleteName(label)} @click=${() => this._deleteRange(key, id)}>
              ${icon('close')}
            </button>`
          : nothing}
      </span>`;
    };
    return html`
      <div class="range-list" data-list=${key}>
        ${this._help
          ? html`<div class="list-help beside">
              ${key === 'quick_ranges' ? t('list_help_quick') : t('list_help_menu')}
              ${t('list_help_custom')}
            </div>`
          : nothing}
        ${this._gutter(
          html`<div class="chips">${defaults.map((id) => chip(id, false))}${custom.map((id) => chip(id, true))}</div>`,
          resetName(title, t('reset_standard_list')),
          reset,
        )}
        ${this._renderOrder(key, selected)}
        <div class="add-range beside">
          ${key === 'presets'
            ? html`<select class="direction" aria-label="Past or next">
                <option value="past">Past</option>
                <option value="next">Next</option>
              </select>`
            : html`<span class="past">Past</span>`}
          <input class="amount" type="number" min="1" step="1" placeholder="45" aria-label="Length" />
          <select class="unit" aria-label="Unit">
            ${UNITS.map(([value, label]) => html`<option value=${value} ?selected=${value === 'm'}>${label}</option>`)}
          </select>
          <button class="add-length" @click=${(event: Event) => this._addLength(key, event)}>Add length</button>
        </div>
        <div class="add-range add-span beside">
          <input class="span-text" type="text" placeholder="-12h+60h or today+72h" aria-label="Span to add" />
          <button class="add-span-button" @click=${(event: Event) => this._addSpan(key, event)}>Add span</button>
        </div>
      </div>
    `;
  }

  // ---- Entities ----

  private _onAdd = (event: CustomEvent<{ value: FormData }>): void => {
    event.stopPropagation();
    const id = event.detail.value?.entity;
    if (typeof id !== 'string' || !id) return;
    this._commit([...this._entities, id]);
  };

  private _onEntity(event: CustomEvent<{ value: FormData }>, index: number): void {
    event.stopPropagation();
    const entities = [...this._entities];
    entities[index] = entityFromForm(event.detail.value, entities[index], seriesColor(index, this._dark).color, this._lineWidth);
    this._commit(entities);
  }

  private _moveTo(from: number, to: number): void {
    const entities = [...this._entities];
    const [item] = entities.splice(from, 1);
    entities.splice(to, 0, item);
    this._commit(entities);
  }

  private _remove(index: number): void {
    const entities = [...this._entities];
    entities.splice(index, 1);
    this._editing = undefined;
    this._commit(entities);
  }

  private _edit(index: number): void {
    this._editing = index;
    this.requestUpdate();
  }

  private _closeEditor = (): void => {
    this._editing = undefined;
    this.requestUpdate();
  };

  private _displayName(item: EntityItem): string {
    const id = entityId(item);
    const name = typeof item === 'string' ? undefined : item.name;
    return name ?? this.hass?.states[id]?.attributes.friendly_name ?? id;
  }

  // Dragging works with mouse and touch through pointer events; the handle
  // also moves its row with the arrow keys.
  private _dragStart(event: PointerEvent, index: number, rows: string, move: Drag['move']): void {
    if (event.button !== 0) return;
    const rects = [...this.renderRoot.querySelectorAll<HTMLElement>(rows)].map((row) => row.getBoundingClientRect());
    this._drag = {
      rows,
      move,
      from: index,
      to: index,
      pointerId: event.pointerId,
      startY: event.clientY,
      dy: 0,
      centres: rects.map((rect) => rect.top + rect.height / 2),
      height: rects[index]?.height ?? 0,
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
    this.requestUpdate();
  }

  private _dragMove(event: PointerEvent): void {
    const drag = this._drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.dy = event.clientY - drag.startY;
    const centre = drag.centres[drag.from] + drag.dy;
    drag.to = drag.centres.filter((other, i) => i !== drag.from && other < centre).length;
    this.requestUpdate();
  }

  private _dragEnd(event: PointerEvent): void {
    const drag = this._drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    this._drag = undefined;
    if (drag.to !== drag.from) drag.move(drag.from, drag.to);
    else this.requestUpdate();
  }

  private _handleKey(event: KeyboardEvent, index: number, rows: string, length: number, move: Drag['move']): void {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    const to = index + by;
    if (!by || to < 0 || to >= length) return;
    event.preventDefault();
    this._focusHandle = { rows, index: to };
    move(index, to);
  }

  /** The pointer and key handlers of a drag handle in the list whose rows `rows` selects. */
  private _handleEvents(index: number, rows: string, length: number, move: Drag['move']) {
    return {
      down: (event: PointerEvent) => this._dragStart(event, index, rows, move),
      move: (event: PointerEvent) => this._dragMove(event),
      up: (event: PointerEvent) => this._dragEnd(event),
      key: (event: KeyboardEvent) => this._handleKey(event, index, rows, length, move),
    };
  }

  /** How far a row shifts while another is dragged past it. */
  private _rowShift(index: number, rows: string): string {
    const drag = this._drag;
    if (!drag || drag.rows !== rows) return '';
    if (index === drag.from) return `transform:translateY(${drag.dy}px)`;
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return `transform:translateY(${-drag.height}px)`;
    if (drag.to < drag.from && index >= drag.to && index < drag.from) return `transform:translateY(${drag.height}px)`;
    return 'transform:none';
  }

  /** What the entity's current state reads, as Home Assistant shows it, with its unit. */
  private _reading(id: string): string {
    const stateObj = this.hass?.states[id];
    if (!stateObj) return '';
    const unit = stateObj.attributes.unit_of_measurement;
    const text = this.hass?.formatEntityState?.(stateObj) ?? stateObj.state;
    return typeof unit === 'string' && unit && !text.includes(unit) ? `${text} ${unit}` : text;
  }

  /** The row's kind for its glyph; undefined while it is still only a guess, so the list never loads history. */
  private _glyphKind(item: EntityItem): Glyph | undefined {
    const e = typeof item === 'string' ? undefined : item;
    const stateObj = this.hass?.states[entityId(item)];
    if (!stateObj) return undefined;
    if (e?.show_in_chart === false) return 'values';
    if (e?.attribute) return 'line';
    const chartType = (this._form.chart_type as CardConfigInput['chart_type']) ?? 'line';
    const divideBy = e?.divide_by;
    if (Array.isArray(divideBy) ? divideBy.length : divideBy) return e?.type === 'line' || e?.type === 'bar' ? e.type : chartType === 'bar' ? 'bar' : 'line';
    const recorded = this._seenStates.get(entityId(item));
    return kindSettled(e?.type, stateObj, recorded) ? rowKind(e?.type, chartType, stateObj, recorded) : undefined;
  }

  /** The entity's colour, made readable against the editor background, for glyphs. */
  private _inkColor(item: EntityItem, index: number, theme = readTheme(this, this._dark)): string {
    const color = (typeof item === 'string' ? undefined : item.color) ?? seriesColor(index, this._dark).color;
    return readableColor(color, theme.text, theme.background);
  }

  private _renderEntityList() {
    const entities = this._entities;
    const theme = readTheme(this, this._dark);
    return html`
      <div class="block">
        <h3>Entities</h3>
        <div class="add">
          <ha-form
            .hass=${this.hass}
            .data=${{ entity: '' }}
            .schema=${ADD_ENTITY_SCHEMA}
            .computeLabel=${() => 'Add an entity'}
            @value-changed=${this._onAdd}
          ></ha-form>
        </div>
        <div class="entities ${this._drag?.rows === ENTITY_ROWS ? 'dragging' : ''}">
          ${entities.length
            ? entities.map((item, index) => this._renderEntityRow(item, index, theme))
            : html`<div class="note">No entities yet. Search for one above.</div>`}
        </div>
        ${entities.length > 1 && this._help ? html`<p class="note">Drag the handle to reorder, or focus it and use the arrow keys.</p>` : nothing}
      </div>
    `;
  }

  private _renderEntityRow(item: EntityItem, index: number, theme: ReturnType<typeof readTheme>) {
    const e = typeof item === 'string' ? undefined : item;
    const id = entityId(item);
    const name = this._displayName(item);
    const lifted = this._drag?.rows === ENTITY_ROWS && this._drag.from === index;
    const kind = this._glyphKind(item);
    const on = this._handleEvents(index, ENTITY_ROWS, this._entities.length, (from, to) => this._moveTo(from, to));
    const chips = [
      ...(e?.show_in_chart === false ? [[t('values_only'), '']] : []),
      ...(e?.show_in_header === false ? [[t('chart_only'), '']] : []),
      ...(this.hass && !this.hass.states[id] ? [[t('not_found'), 'missing']] : []),
    ];
    return html`
      <div class="row ${lifted ? 'lifted' : ''}" style=${this._rowShift(index, ENTITY_ROWS)}>
        <span
          class="handle"
          role="button"
          tabindex="0"
          title="Drag to reorder"
          aria-label="Reorder ${name}"
          @pointerdown=${on.down}
          @pointermove=${on.move}
          @pointerup=${on.up}
          @pointercancel=${on.up}
          @keydown=${on.key}
        >
          ${icon('drag')}
        </span>
        <span class="glyph">
          ${kind
            ? glyph(kind, this._inkColor(item, index, theme))
            : html`<span class="swatch" style=${`background:${e?.color ?? seriesColor(index, this._dark).color}`}></span>`}
        </span>
        <button class="row-text" title="Edit ${name}" @click=${() => this._edit(index)}>
          <span class="row-name">${name}</span>
          <span class="row-id">${id}</span>
          ${chips.length ? html`<span class="row-chips">${chips.map(([text, cls]) => html`<span class="row-chip ${cls}">${text}</span>`)}</span>` : nothing}
        </button>
        <span class="row-value">${this._reading(id)}</span>
        <button class="icon" title="Remove" aria-label="Remove ${name}" @click=${() => this._remove(index)}>${icon('delete')}</button>
        <span class="chevron" aria-hidden="true" @click=${() => this._edit(index)}>${icon('right')}</span>
      </div>
    `;
  }

  private _entityForm(schema: unknown[], data: FormData, item: EntityItem, index: number) {
    const saved = typeof item === 'string' ? {} : item;
    const base = entityToForm(entityId(item), seriesColor(index, this._dark).color, this._lineWidth);
    // Changed fields lead with their default, as on the card settings.
    const helper = (field: Field) => {
      const help = this._help ? (ENTITY_HELPERS[field.name] ?? HELPERS[field.name]) : undefined;
      const value = base[field.name];
      if (field.name === 'entity' || !(field.name in saved) || value === undefined || Array.isArray(value)) return help;
      return defaultLead(describe(field, value), help);
    };
    const special: Record<string, string> = {
      name: t('reset_entity_name'),
      color: t('reset_entity_colour'),
      unit: t('reset_entity_unit'),
      decimals: t('reset_entity_precision'),
    };
    return this._fields(schema, (field) => {
      const key = field.name;
      if (key === 'color_thresholds') return this._renderThresholds(item, index);
      const form = html`<ha-form
        data-key=${key}
        .hass=${this.hass}
        .data=${data}
        .schema=${[field]}
        .computeLabel=${this._label}
        .computeHelper=${helper}
        @value-changed=${(event: CustomEvent<{ value: FormData }>) => this._onEntity(event, index)}
      ></ha-form>`;
      if (NO_RESET.includes(key) || !entitySets(item, key)) return this._gutter(form);
      const label = resetName(this._label(field), special[key] ?? defaultText(field, base[key]));
      return this._gutter(form, label, () => this._resetEntity(index, [key], formAt(key)));
    });
  }

  /** The entity's colour thresholds, one row of fields each, with a button to remove it and one to add another. */
  private _renderThresholds(item: EntityItem, index: number) {
    const steps = typeof item === 'string' || !Array.isArray(item.color_thresholds) ? [] : item.color_thresholds;
    const schema = thresholdSchema();
    const set = (next: ColorThresholdInput[]) => {
      const entities = [...this._entities];
      entities[index] = setThresholds(item, next);
      this._commit(entities);
    };
    const rows = html`<h4>${LABELS.color_thresholds}</h4>
      ${this._help ? html`<p class="note">${ENTITY_HELPERS.color_thresholds}</p>` : nothing}
      ${steps.map(
        (step, i) => html`<div class="ref-line" data-threshold=${i}>
          <ha-form
            .hass=${this.hass}
            .data=${thresholdToForm(step)}
            .schema=${schema}
            .computeLabel=${(field: { name: string }) => LABELS[`threshold_${field.name}`] ?? field.name}
            @value-changed=${(event: CustomEvent<{ value: FormData }>) => {
              event.stopPropagation();
              // A cleared number box gives no number: the threshold keeps its value.
              const value = Number.isFinite(event.detail.value.value) ? event.detail.value.value : step.value;
              set(steps.map((was, k) => (k === i ? thresholdFromForm({ ...event.detail.value, value }, was) : was)));
            }}
          ></ha-form>
          <button class="icon remove-threshold" title="Remove" aria-label="Remove colour threshold ${i + 1}" @click=${() => set(steps.filter((_, k) => k !== i))}>
            ${icon('delete')}
          </button>
        </div>`,
      )}
      <div class="add-state">
        <button class="add-threshold" @click=${() => set([...steps, { value: 0, color: '#e53935' }])}>Add a colour threshold</button>
      </div>`;
    const list = entitySets(item, 'color_thresholds')
      ? this._gutter(rows, resetName(LABELS.color_thresholds, t('reset_none')), () => this._resetEntity(index, ['color_thresholds'], '.add-threshold'))
      : this._gutter(rows);
    if (!steps.length) return list;
    // The blend means something only with thresholds; it sits under the list with its own reset.
    const blend = html`<ha-form
      data-key="color_thresholds_blend"
      .hass=${this.hass}
      .data=${{ color_thresholds_blend: typeof item === 'string' ? 0 : (item.color_thresholds_blend ?? 0) }}
      .schema=${thresholdBlendSchema()}
      .computeLabel=${(field: { name: string }) => LABELS[field.name] ?? field.name}
      .computeHelper=${(field: { name: string }) => (this._help ? ENTITY_HELPERS[field.name] : undefined)}
      @value-changed=${(event: CustomEvent<{ value: FormData }>) => {
        event.stopPropagation();
        const value = Number(event.detail.value.color_thresholds_blend);
        const entities = [...this._entities];
        entities[index] = setThresholdBlend(item, Number.isFinite(value) ? value : 0);
        this._commit(entities);
      }}
    ></ha-form>`;
    const reset = entitySets(item, 'color_thresholds_blend')
      ? this._gutter(blend, resetName(LABELS.color_thresholds_blend, '0 %'), () => this._resetEntity(index, ['color_thresholds_blend'], formAt('color_thresholds_blend')))
      : this._gutter(blend);
    return html`${list}${reset}`;
  }

  /** Puts an entity's fields back to their defaults and focuses what `focus` selects. */
  private _resetEntity(index: number, names: string[], focus?: string): void {
    const entities = [...this._entities];
    entities[index] = resetEntity(entities[index], names);
    this._focusAfter = focus;
    this._commit(entities);
  }

  private _renderEntityEditor(index: number) {
    const item = this._entities[index];
    if (item === undefined) return this._renderEntityList();
    const defaultColor = seriesColor(index, this._dark).color;
    const id = entityId(item);
    const type = typeof item === 'string' ? undefined : item.type;
    const chartType = (this._form.chart_type as CardConfigInput['chart_type']) ?? 'line';
    const stateObj = this.hass?.states[id];
    // A list from one of the entity's attributes, such as a forecast, is drawn as a line.
    const source = typeof item === 'string' ? undefined : item.attribute;
    const chosen = (typeof source === 'string' ? source : source?.name) ?? '';
    const raw = chosen ? stateObj?.attributes[chosen] : undefined;
    // A named attribute without values that holds a single number is drawn from its history.
    const history = Boolean(chosen) && drawsHistory(Boolean(typeof source === 'object' && source?.values?.length), raw);
    const list: ListSource = {
      attributes: listAttributes(stateObj?.attributes),
      numbers: numberAttributes(stateObj?.attributes),
      keys: itemKeys(raw),
      chosen,
      history,
      showTime: Boolean(chosen) && !history && (!hasKnownTimeKey(raw) || typeof source === 'object' && Boolean(source?.time)),
    };
    // States recorded in the last 30 days decide for a sensor that is unavailable or unknown right now.
    const recorded = this._seenStates.get(id);
    // A meter divided by others is a ratio: bars, or a line of the ratio so far.
    const divideBy = typeof item === 'string' ? undefined : item.divide_by;
    const ratio = Array.isArray(divideBy) ? divideBy.length > 0 : Boolean(divideBy);
    const ratioKind = type === 'line' || type === 'bar' ? type : chartType === 'bar' ? 'bar' : 'line';
    const kind = chosen ? 'line' : ratio ? ratioKind : rowKind(type, chartType, stateObj, recorded);
    const autoKind = rowKind('auto', chartType, stateObj, recorded);
    if (!chosen && !kindSettled('auto', stateObj, recorded) && !this._seenStates.has(id) && !this._fetching.has(id)) this._fetchStates(id);
    const states = isStateKind(kind) ? this._knownStates(item) : [];
    const { open, sections } = entityParts(kind, ratio ? (chartType === 'bar' ? 'bar' : 'line') : autoKind, states, list, ratio, (state) => this._shownName(item, state));
    const data = entityToForm(item, defaultColor, this._lineWidth);
    const name = this._displayName(item);
    const reading = this._reading(id);
    const step = (to: number, dir: 'left' | 'right', label: string) => {
      const other = this._entities[to];
      return html`<button
        class="icon"
        ?disabled=${other === undefined}
        aria-label=${other === undefined ? label : `${label}: ${this._displayName(other)}`}
        title=${other === undefined ? label : `${label}: ${this._displayName(other)}`}
        @click=${() => this._edit(to)}
      >
        ${icon(dir)}
      </button>`;
    };
    const glyphKind: Glyph = typeof item !== 'string' && item.show_in_chart === false ? 'values' : kind;
    return html`
      <div class="edit-head">
        <button class="icon" aria-label="All entities" title="All entities" @click=${this._closeEditor}>${icon('back')}</button>
        <span class="badge">${glyph(glyphKind, this._inkColor(item, index))}</span>
        <div class="edit-text">
          <div class="edit-title">${name}</div>
          <div class="edit-sub">${id}${reading ? ` · ${reading}` : ''}</div>
        </div>
        <div class="steppers">${step(index - 1, 'left', t('prev_entity'))}${step(index + 1, 'right', t('next_entity'))}</div>
      </div>
      ${this._entityForm(open, data, item, index)}
      <div class="sections">
        ${sections.map((section) => {
          const keys = fieldsOf(section.schema).map((field) => field.name).filter((key) => entitySets(item, key));
          return this._group(
            section.id,
            section.title,
            () => this._entityForm(section.schema, data, item, index),
            sectionSummary(section, data),
            keys.length,
            keys.length ? () => this._resetEntity(index, keys, `#head-${section.id}`) : undefined,
          );
        })}
        ${chosen && !history ? this._renderAttributeValues(item, index, raw) : nothing}
        ${isStateKind(kind) ? this._renderStateColors(item, index, states) : nothing}
      </div>
      <div class="edit-actions">
        <button class="danger" @click=${() => this._remove(index)}>${icon('delete')}<span>Remove this entity</span></button>
      </div>
    `;
  }

  /**
   * States the entity can have, in the order the editor lists them: the
   * entity's own list of states (if it has one) in that order; then states it
   * is in now, states with a colour or a band setting, states recorded in the
   * last 30 days and states added by hand, A to Z by the name shown; then
   * Unavailable and Unknown, which are striped until they get a colour.
   */
  private _knownStates(item: EntityItem): string[] {
    const id = entityId(item);
    const e = typeof item === 'string' ? undefined : item;
    const stateObj = this.hass?.states[id];
    const options = Array.isArray(stateObj?.attributes.options) ? (stateObj?.attributes.options as unknown[]).map(String) : [];
    const found = new Set<string>();
    if (stateObj) found.add(stateObj.state);
    for (const state of Object.keys(e?.state_colors ?? {})) found.add(state);
    for (const state of e?.on_states ?? []) found.add(state);
    for (const state of Object.keys(e?.state_names ?? {})) found.add(state);
    for (const state of this._seenStates.get(id) ?? []) found.add(state);
    for (const state of this._addedStates.get(id) ?? []) found.add(state);
    if (!this._seenStates.has(id) && !this._fetching.has(id)) this._fetchStates(id);
    const label = (state: string) => this._stateName(id, state);
    const others = [...found]
      .filter((state) => !isMissingState(state) && !options.includes(state))
      .sort((a, b) => label(a).localeCompare(label(b)));
    // A sensor with free text could have hundreds; the first 40 are plenty to pick colours for.
    return [...options.filter((state) => !isMissingState(state)), ...others].slice(0, 40).concat(['unavailable', 'unknown']);
  }

  /** A state as Home Assistant shows it, such as "Standby". */
  private _stateName(id: string, state: string): string {
    const stateObj = this.hass?.states[id];
    return stateObj && this.hass?.formatEntityState ? this.hass.formatEntityState(stateObj, state) : state;
  }

  /** A state as the card shows it: the entity's own name for it, or Home Assistant's. */
  private _shownName(item: EntityItem, state: string): string {
    return (typeof item === 'string' ? undefined : item.state_names?.[state]) || this._stateName(entityId(item), state);
  }

  /** Adds a state typed by hand, so it can get a colour before it has happened. */
  private _addState(id: string, event: Event): void {
    const input = (event.currentTarget as HTMLElement).closest('.add-state')?.querySelector<HTMLInputElement>('input');
    const state = input?.value.trim();
    if (!input || !state) {
      input?.focus();
      return;
    }
    input.value = '';
    const added = this._addedStates.get(id) ?? [];
    if (!added.includes(state)) this._addedStates.set(id, [...added, state]);
    this.requestUpdate();
  }

  private _fetchStates(id: string): void {
    const hass = this.hass;
    if (!hass) return;
    this._fetching.add(id);
    const now = Date.now();
    hass
      .callWS<Record<string, { s: string }[] | undefined>>({
        type: 'history/history_during_period',
        start_time: new Date(now - 30 * 86_400_000).toISOString(),
        end_time: new Date(now).toISOString(),
        entity_ids: [id],
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: true,
      })
      .then((reply) => this._seenStates.set(id, [...new Set((reply?.[id] ?? []).map((row) => row.s))]))
      .catch(() => this._seenStates.set(id, []))
      .finally(() => {
        this._fetching.delete(id);
        this.requestUpdate();
      });
  }

  private _colorContext(item: EntityItem, index: number, overrides: Record<string, string>): StateColorContext {
    const e = typeof item === 'string' ? undefined : item;
    const options = this.hass?.states[entityId(item)]?.attributes.options;
    return {
      overrides,
      entityColor: e?.color ?? seriesColor(index, this._dark).color,
      // The card draws quiet states in a see-through grey; the picker shows it solid.
      neutral: this._dark ? '#5f5f5f' : '#bdbdbd',
      dark: this._dark,
      options: Array.isArray(options) ? options.map(String) : undefined,
    };
  }

  /** The numbers in a list's items, each switched on to draw it, with its name, colour, line type and fill. */
  private _renderAttributeValues(item: EntityItem, index: number, raw: unknown) {
    const e: EntityConfigInput = typeof item === 'string' ? { entity: item } : item;
    const values = attributeValues(e, automaticValueKey(raw));
    const found = numberKeys(raw);
    // Values set before for keys the list lacks right now stay listed, so they can be switched off.
    const keys = [...found, ...values.map((value) => value.key).filter((key) => !found.includes(key))];
    const entityColor = e.color ?? seriesColor(index, this._dark).color;
    const form = valuesToForm(values, keys, entityColor);
    const friendly = this.hass?.states[e.entity]?.attributes.friendly_name;
    const defaultName = (key: string) => (values.length <= 1 ? (e.name ?? String(friendly ?? e.entity)) : key);
    const helper = (schema: { name: string }) => {
      if (!this._help) return undefined;
      const [field, key] = schema.name.split(/:(.*)/s);
      if (field === 'name') return `Leave empty for "${defaultName(key)}".`;
      if (field === 'opacity') return form[`fill:${key}`] === 'zero' ? 'Leave empty for a fill that fades downwards.' : 'Leave empty for 18 %.';
      return undefined;
    };
    const content = keys.length
      ? html`
          ${this._help
            ? html`<p class="list-help beside">
                Each number in the list's items can be drawn as a line of its own. To shade a range, such as from pv_estimate10 to
                pv_estimate90, fill one value up to the other and set its line type to None.
              </p>`
            : nothing}
          ${this._gutter(
            html`<ha-form
            data-key="attribute-values"
            .hass=${this.hass}
            .data=${form}
            .schema=${attributeValuesSchema(keys, form)}
            .computeLabel=${(schema: { name: string }) => valueFieldLabel(schema.name)}
            .computeHelper=${helper}
            @value-changed=${(event: CustomEvent<{ value: FormData }>) => this._onAttributeValues(event, index, keys, raw)}
          ></ha-form>`,
            resetName('Values to draw', t('reset_automatic')),
            entitySets(item, 'attribute_values') ? () => this._resetEntity(index, SHARED_RESETS['attribute-values'], formAt('attribute-values')) : undefined,
          )}
        `
      : html`<p class="list-help">The list's items hold no numbers right now.</p>`;
    const changed = entitySets(item, 'attribute_values');
    const reset = () => this._resetEntity(index, SHARED_RESETS['attribute-values'], '#head-attribute-values');
    return this._group('attribute-values', 'Values to draw', () => content, undefined, changed ? 1 : 0, changed ? reset : undefined);
  }

  private _onAttributeValues(event: CustomEvent<{ value: FormData }>, index: number, keys: string[], raw: unknown): void {
    event.stopPropagation();
    const entities = [...this._entities];
    const item = entities[index];
    const e: EntityConfigInput = typeof item === 'string' ? { entity: item } : { ...item };
    const entityColor = e.color ?? seriesColor(index, this._dark).color;
    const values = valuesFromForm(event.detail.value, keys, attributeValues(e, automaticValueKey(raw)), entityColor);
    const source: AttributeSourceInput = typeof e.attribute === 'string' ? { name: e.attribute } : { ...(e.attribute as AttributeSourceInput) };
    // The values list replaces the older value, low and high, and the line and fill settings that went with them.
    delete source.value;
    delete source.low;
    delete source.high;
    delete e.line_style;
    delete e.fill;
    delete e.fill_opacity;
    entities[index] = { ...e, attribute: { ...source, values } };
    this._commit(entities);
  }

  private _renderStateColors(item: EntityItem, index: number, states: string[]) {
    const id = entityId(item);
    const overrides = (typeof item === 'string' ? undefined : item.state_colors) ?? {};
    const names = (typeof item === 'string' ? undefined : item.state_names) ?? {};
    const count = Object.keys(overrides).length + Object.keys(names).length;
    const context = this._colorContext(item, index, overrides);
    const data: FormData = {};
    for (const state of states) {
      data[`state:${state}`] = toRgb(shownColor(state, context));
      data[`name:${state}`] = names[state] ?? '';
    }
    const label = (schema: { name: string }) => {
      if (schema.name.startsWith('name:')) return `${this._stateName(id, schema.name.slice('name:'.length))} shown as`;
      const state = schema.name.slice('state:'.length);
      const name = this._stateName(id, state);
      return isMissingState(state) && !overrides[state] ? `${name} (striped)` : name;
    };
    const content = html`
      ${this._help
        ? html`<p class="list-help beside">
            Each state keeps its colour. Quiet states such as off and standby are grey until you pick a colour; other states
            get one from their name. Listed first are the entity's own states if it has a list, then the states recorded in
            the last 30 days, A to Z, then Unavailable and Unknown. A name typed beside a state shows instead of Home Assistant's
            name on this card; leave it empty to keep Home Assistant's.
          </p>`
        : nothing}
      ${this._gutter(
        html`<ha-form
          data-key="state-colors"
          .hass=${this.hass}
          .data=${data}
          .schema=${stateColorSchema(states)}
          .computeLabel=${label}
          @value-changed=${(event: CustomEvent<{ value: FormData }>) => this._onStateColors(event, index, states)}
        ></ha-form>`,
        resetName('State colours and names', t('reset_automatic_colours')),
        count ? () => this._resetEntity(index, SHARED_RESETS['state-colors'], formAt('state-colors')) : undefined,
      )}
      <div class="add-state beside">
        <input type="text" aria-label="State to add" placeholder="Another state, as recorded (such as defrost)" />
        <button @click=${(event: Event) => this._addState(id, event)}>Add</button>
      </div>
    `;
    const reset = () => this._resetEntity(index, SHARED_RESETS['state-colors'], '#head-state-colors');
    return this._group('state-colors', 'State colours and names', () => content, undefined, count, count ? reset : undefined);
  }

  /** Saves only the colours that differ from the automatic ones. */
  private _onStateColors(event: CustomEvent<{ value: FormData }>, index: number, states: string[]): void {
    event.stopPropagation();
    const entities = [...this._entities];
    const item = entities[index];
    const e: EntityConfigInput = typeof item === 'string' ? { entity: item } : { ...item };
    const automatic = this._colorContext(item, index, {});
    const colors: Record<string, string> = {};
    for (const [state, color] of Object.entries(e.state_colors ?? {})) if (!states.includes(state)) colors[state] = color;
    for (const state of states) {
      const rgb = event.detail.value[`state:${state}`];
      if (!Array.isArray(rgb)) continue;
      const color = pickedColor(rgb as number[], e.state_colors?.[state], shownColor(state, automatic));
      if (color) colors[state] = color;
    }
    if (Object.keys(colors).length) e.state_colors = colors;
    else delete e.state_colors;
    const names: Record<string, string> = {};
    for (const [state, name] of Object.entries(e.state_names ?? {})) if (!states.includes(state)) names[state] = name;
    for (const state of states) {
      const name = event.detail.value[`name:${state}`];
      // Kept as typed, spaces included, so a name can be typed word by word.
      if (typeof name === 'string' && name.trim()) names[state] = name;
    }
    if (Object.keys(names).length) e.state_names = names;
    else delete e.state_names;
    entities[index] = Object.keys(e).length === 1 ? e.entity : e;
    this._commit(entities);
  }


  static override styles = css`
    :host {
      display: block;
      --cec-tint: rgba(var(--rgb-primary-color, 3, 169, 244), 0.2);
      --cec-hover: rgba(var(--rgb-primary-text-color, 33, 33, 33), 0.07);
      --cec-track: rgba(var(--rgb-primary-text-color, 33, 33, 33), 0.05);
      --cec-pill: var(--ha-border-radius-pill, 9999px);
      --cec-fast: var(--ha-animation-duration-fast, 150ms);
      color: var(--primary-text-color);
    }
    button {
      font: inherit;
      color: inherit;
    }
    button:focus-visible,
    .handle:focus-visible,
    select:focus-visible,
    textarea:focus-visible,
    input:focus-visible {
      outline: 2px solid var(--primary-text-color);
      outline-offset: 2px;
    }
    svg {
      width: 20px;
      height: 20px;
      fill: currentColor;
      flex: none;
    }

    /* Search, with the help button beside it */
    .search-row {
      display: flex;
      gap: 8px;
      margin-bottom: var(--ha-space-3, 12px);
    }
    .search {
      position: relative;
      flex: 1;
      min-width: 0;
    }
    .help-toggle,
    .reset-all,
    .reset-confirm button,
    .debug button,
    .debug-report,
    .order-toggle {
      flex: none;
      height: 40px;
      padding: 0 16px;
      font: inherit;
      font-size: 14px;
      color: var(--primary-text-color);
      background: none;
      border: 1px solid var(--divider-color);
      border-radius: var(--cec-pill);
      cursor: pointer;
    }
    .order-toggle {
      height: 32px;
      margin-bottom: var(--ha-space-3, 12px);
    }
    .order {
      position: relative;
      margin-bottom: var(--ha-space-2, 8px);
    }
    .row.order-row {
      grid-template-columns: 32px minmax(0, 1fr);
      min-height: 44px;
    }
    .help-toggle {
      width: 40px;
      padding: 0;
      display: grid;
      place-items: center;
    }
    .reset-all,
    .reset-confirm {
      margin-top: var(--ha-space-4, 16px);
    }
    .version-row,
    .debug-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ha-space-2, 8px);
    }
    .version-row .version {
      flex: 1;
    }
    .debug-report,
    .debug button {
      height: 32px;
    }
    .debug-text {
      box-sizing: border-box;
      width: 100%;
      margin-top: var(--ha-space-2, 8px);
      padding: 8px;
      font-family: var(--ha-font-family-code, monospace);
      font-size: 12px;
      color: var(--primary-text-color);
      background: var(--cec-track);
      border: 1px solid var(--divider-color);
      border-radius: 8px;
      resize: vertical;
    }
    .reset-confirm {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ha-space-2, 8px);
    }
    .reset-confirm p {
      flex: 1 0 100%;
      margin: 0;
      font-size: 14px;
    }
    .help-toggle:hover,
    .reset-all:hover,
    .reset-confirm button:hover,
    .order-toggle:hover {
      background: var(--cec-hover);
    }
    .search svg {
      position: absolute;
      inset-inline-start: 12px;
      top: 10px;
      color: var(--secondary-text-color);
      pointer-events: none;
    }
    .search input {
      box-sizing: border-box;
      width: 100%;
      height: 40px;
      padding-block: 0;
      padding-inline: 40px 12px;
      font: inherit;
      font-size: 14px;
      color: var(--primary-text-color);
      background: none;
      border: 1px solid var(--divider-color);
      border-radius: var(--cec-pill);
    }
    .search input::placeholder {
      color: var(--secondary-text-color);
    }

    /* Tabs: the card's capsule */
    .tabs {
      display: flex;
      gap: 2px;
      padding: 2px;
      margin-bottom: var(--ha-space-4, 16px);
      border-radius: var(--cec-pill);
      background: var(--cec-track);
      container-type: inline-size;
    }
    .tabs [role='tab'] {
      flex: 1 1 0;
      min-width: 0;
      height: 36px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--ha-space-2, 8px);
      padding: 0 12px;
      font-size: var(--ha-font-size-m, 14px);
      font-weight: 500;
      line-height: 20px;
      white-space: nowrap;
      color: var(--secondary-text-color);
      background: none;
      border: 0;
      border-radius: var(--cec-pill);
      cursor: pointer;
    }
    .tabs [role='tab']:hover {
      background: var(--cec-hover);
    }
    .tabs [role='tab'][aria-selected='true'] {
      color: var(--primary-text-color);
      background: var(--cec-tint);
    }
    .tabs svg {
      width: 18px;
      height: 18px;
    }
    .tab-count,
    .pill {
      height: 20px;
      min-width: 20px;
      box-sizing: border-box;
      padding: 0 6px;
      border-radius: var(--cec-pill);
      font-size: 12px;
      font-weight: 500;
      line-height: 20px;
      text-align: center;
      color: var(--primary-text-color);
      background: var(--cec-tint);
    }
    .pill {
      padding: 0 8px;
      white-space: nowrap;
    }
    @container (max-width: 439px) {
      .tabs svg {
        display: none;
      }
      .tabs [role='tab'] {
        padding: 0 8px;
        gap: var(--ha-space-1, 4px);
      }
    }

    /* Blocks, headings, notes */
    .block {
      margin-bottom: var(--ha-space-4, 16px);
    }
    h3 {
      margin: 0 0 var(--ha-space-2, 8px);
      font-size: 14px;
      font-weight: 500;
      line-height: 20px;
    }
    h4 {
      margin: 12px 0 4px;
      font-size: 12px;
      font-weight: 500;
      color: var(--secondary-text-color);
    }
    h4:first-child {
      margin-top: 4px;
    }
    .note,
    .list-help,
    .caption,
    .version {
      color: var(--secondary-text-color);
      font-size: 12px;
      line-height: 16px;
      margin: 4px 0 8px;
    }

    /* Foldable groups */
    .group {
      border: 1px solid var(--divider-color);
      border-radius: var(--ha-border-radius-lg, 12px);
      margin-bottom: var(--ha-space-2, 8px);
    }
    /* Headings stay at the top of the dialog while their group scrolls under them, on the dialog's own background. */
    .group-top {
      position: sticky;
      top: 0;
      z-index: 3;
      display: grid;
      grid-template-columns: 24px minmax(0, 1fr);
      padding-inline-start: 8px;
      background: var(--ha-dialog-surface-background, var(--mdc-theme-surface, var(--card-background-color, #fff)));
      border-radius: calc(var(--ha-border-radius-lg, 12px) - 1px);
    }
    .group.open .group-top {
      border-radius: calc(var(--ha-border-radius-lg, 12px) - 1px) calc(var(--ha-border-radius-lg, 12px) - 1px) 0 0;
    }
    .group-top .gutter {
      padding-top: 16px;
    }
    .group-head {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto 20px;
      column-gap: var(--ha-space-2, 8px);
      align-items: center;
      box-sizing: border-box;
      width: 100%;
      min-height: 56px;
      padding: 10px 12px;
      text-align: start;
      background: none;
      border: 0;
      border-radius: calc(var(--ha-border-radius-lg, 12px) - 1px);
      cursor: pointer;
    }
    .group-head:hover {
      background: var(--cec-hover);
    }
    .group.open .group-head {
      border-bottom: 1px solid var(--divider-color);
      border-radius: calc(var(--ha-border-radius-lg, 12px) - 1px) calc(var(--ha-border-radius-lg, 12px) - 1px) 0 0;
    }
    .group-head > svg {
      color: var(--secondary-text-color);
      transition: transform var(--cec-fast) ease;
    }
    .group.open .group-head > svg {
      transform: rotate(180deg);
    }
    .group-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .group-title {
      font-size: 14px;
      font-weight: 500;
      line-height: 20px;
    }
    .group-summary {
      font-size: 12px;
      line-height: 16px;
      color: var(--secondary-text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .group-body {
      padding: 12px;
    }
    /* A note under fields lines up with the fields, after their reset gutter. */
    .field-note {
      margin-inline-start: calc(24px + var(--ha-space-1, 4px));
    }

    /* Fields, each with a gutter on its starting side for its reset button */
    .fields {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-6, 24px);
    }
    .fields + .fields,
    .fields + .range-list {
      margin-top: var(--ha-space-6, 24px);
    }
    .pair {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: var(--ha-space-6, 24px) var(--ha-space-2, 8px);
    }
    .field {
      display: grid;
      grid-template-columns: 24px minmax(0, 1fr);
      column-gap: var(--ha-space-1, 4px);
      align-items: start;
    }
    .gutter {
      width: 24px;
      min-height: 24px;
      padding-top: 16px;
    }
    .field-body {
      min-width: 0;
    }
    .field-reset {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      padding: 0;
      color: var(--secondary-text-color);
      background: none;
      border: 0;
      border-radius: 50%;
      cursor: pointer;
    }
    .field-reset:hover {
      color: var(--primary-text-color);
      background: var(--cec-hover);
    }
    .field-reset svg {
      width: 18px;
      height: 18px;
    }
    /* Text that goes with a row of fields lines up with the fields, past the gutter. */
    .beside {
      margin-inline-start: 28px;
    }

    /* Toolbar picker: the card's capsule toolbar */
    .mock-title {
      margin-block: var(--ha-space-4, 16px) var(--ha-space-2, 8px);
      font-size: 14px;
    }
    .mock {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border-radius: var(--cec-pill);
      background: var(--cec-track);
    }
    .mock .part {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 2px;
      flex: none;
      box-sizing: border-box;
      height: 30px;
      padding: 0 10px;
      font-size: 13px;
      white-space: nowrap;
      color: var(--primary-text-color);
      background: none;
      border: 1px solid transparent;
      border-radius: var(--cec-pill);
      cursor: pointer;
    }
    .mock .part:hover {
      background: var(--cec-hover);
    }
    .mock .part[aria-pressed='false'] {
      color: var(--secondary-text-color);
      border: 1px dashed var(--divider-color);
    }
    .mock .icon-part {
      width: 30px;
      padding: 0;
    }
    .mock .part svg {
      width: 18px;
      height: 18px;
    }
    .mock .presets {
      padding: 0 4px 0 10px;
    }
    .mock .label {
      flex: 1 1 auto;
      min-width: 48px;
    }
    .mock .label span,
    .mock .presets span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mock.off .part {
      opacity: 0.45;
      cursor: default;
    }
    .caption {
      margin-top: 6px;
    }

    /* Search results */
    .live,
    .when {
      font-size: 12px;
      color: var(--secondary-text-color);
      margin-bottom: var(--ha-space-2, 8px);
    }
    .live:empty {
      margin: 0;
    }
    .hit {
      padding: 12px;
      margin-bottom: var(--ha-space-2, 8px);
      border: 1px solid var(--divider-color);
      border-radius: var(--ha-border-radius-lg, 12px);
    }
    .crumb {
      display: block;
      margin: 0 0 var(--ha-space-2, 8px);
      padding: 0;
      font-size: 12px;
      line-height: 16px;
      color: var(--secondary-text-color);
      background: none;
      border: 0;
      text-align: start;
    }
    button.crumb {
      cursor: pointer;
    }
    button.crumb:hover {
      color: var(--primary-text-color);
      text-decoration: underline;
    }
    code {
      font-family: var(--ha-font-family-code, monospace);
      font-size: 11px;
    }
    .pointer {
      font-size: 14px;
    }

    /* Entity list */
    .add {
      margin-bottom: var(--ha-space-2, 8px);
    }
    .entities {
      position: relative;
    }
    .row {
      display: grid;
      grid-template-columns: 32px 24px minmax(0, 1fr) auto 36px 20px;
      align-items: center;
      column-gap: var(--ha-space-2, 8px);
      min-height: 56px;
      border-bottom: 1px solid var(--divider-color);
      background: var(--card-background-color, var(--primary-background-color));
      transition: transform var(--cec-fast) ease;
      position: relative;
    }
    .row.lifted {
      transition: none;
      z-index: 2;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
      border-radius: var(--ha-border-radius-md, 8px);
    }
    .handle {
      width: 32px;
      height: 36px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--secondary-text-color);
      cursor: grab;
      touch-action: none;
      border-radius: var(--ha-border-radius-md, 8px);
    }
    .dragging .handle {
      cursor: grabbing;
    }
    .glyph {
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .glyph svg {
      width: 24px;
      height: 24px;
    }
    .swatch {
      width: 14px;
      height: 14px;
      border-radius: 50%;
    }
    .row-text {
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      padding: 8px 0;
      background: none;
      border: 0;
      text-align: start;
      cursor: pointer;
    }
    .row-name,
    .row-id {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .row-name {
      font-size: 14px;
      font-weight: 500;
      line-height: 20px;
    }
    .row-id {
      font-size: 12px;
      line-height: 16px;
      color: var(--secondary-text-color);
    }
    .row-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-top: 4px;
    }
    .row-chip {
      height: 20px;
      padding: 0 8px;
      border: 1px solid var(--divider-color);
      border-radius: var(--cec-pill);
      font-size: 12px;
      line-height: 18px;
    }
    .row-chip.missing {
      border-color: transparent;
      background: rgba(var(--rgb-warning-color, 255, 166, 0), 0.22);
    }
    .row-value {
      font-size: 14px;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .chevron {
      display: inline-flex;
      color: var(--secondary-text-color);
      cursor: pointer;
    }
    button.icon {
      width: 36px;
      height: 36px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      background: none;
      border: 0;
      border-radius: 50%;
      color: var(--secondary-text-color);
      cursor: pointer;
    }
    button.icon:hover:not(:disabled) {
      background: var(--cec-hover);
      color: var(--primary-text-color);
    }
    button.icon:disabled {
      opacity: 0.38;
      cursor: default;
    }

    /* Entity page */
    .edit-head {
      display: grid;
      grid-template-columns: 36px 40px minmax(0, 1fr) auto;
      column-gap: var(--ha-space-2, 8px);
      align-items: center;
      padding-bottom: var(--ha-space-3, 12px);
      margin-bottom: var(--ha-space-4, 16px);
      border-bottom: 1px solid var(--divider-color);
    }
    .badge {
      width: 40px;
      height: 40px;
      box-sizing: border-box;
      display: grid;
      place-items: center;
      border: 1px solid var(--divider-color);
      border-radius: var(--ha-border-radius-md, 8px);
    }
    .badge svg {
      width: 24px;
      height: 24px;
    }
    .edit-text {
      min-width: 0;
    }
    .edit-title {
      font-size: 16px;
      font-weight: 500;
      line-height: 24px;
    }
    .edit-sub {
      font-size: 12px;
      line-height: 16px;
      color: var(--secondary-text-color);
      font-variant-numeric: tabular-nums;
    }
    .edit-title,
    .edit-sub {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .steppers {
      display: flex;
    }
    .sections {
      margin-top: var(--ha-space-4, 16px);
    }
    .edit-actions {
      margin-top: var(--ha-space-4, 16px);
      display: flex;
      justify-content: flex-end;
    }
    .danger {
      display: inline-flex;
      align-items: center;
      gap: var(--ha-space-2, 8px);
      height: 36px;
      padding: 0 16px 0 12px;
      font-size: 14px;
      background: none;
      border: 1px solid var(--error-color, #db4437);
      border-radius: var(--cec-pill);
      cursor: pointer;
    }
    .danger svg {
      color: var(--error-color, #db4437);
    }
    .danger:hover {
      background: rgba(var(--rgb-error-color, 219, 68, 55), 0.08);
    }

    /* Quick ranges and menu entries */
    .range-list {
      margin-top: var(--ha-space-3, 12px);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: var(--ha-space-3, 12px);
    }
    .toggle {
      display: inline-flex;
      align-items: center;
      height: 32px;
      box-sizing: border-box;
      border-radius: var(--cec-pill);
      border: 1px solid var(--divider-color);
    }
    .toggle.on {
      border-color: transparent;
      background: var(--cec-tint);
    }
    /* Lengths you added: an amber shade, so they stand apart from the standard ones. */
    .toggle.custom {
      border-color: rgba(var(--rgb-warning-color, 255, 166, 0), 0.6);
    }
    .toggle.custom.on {
      border-color: transparent;
      background: rgba(var(--rgb-warning-color, 255, 166, 0), 0.22);
    }
    .toggle-main {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 100%;
      font-size: 13px;
      padding: 0 12px;
      border: 0;
      border-radius: var(--cec-pill);
      background: none;
      cursor: pointer;
    }
    .toggle:not(.on) .toggle-main:hover {
      background: var(--cec-hover);
    }
    .toggle.custom .toggle-main {
      padding-right: 2px;
    }
    .toggle-main svg {
      width: 16px;
      height: 16px;
      margin-left: -4px;
    }
    .chip-remove {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      margin-right: 4px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: none;
      color: var(--secondary-text-color);
      cursor: pointer;
    }
    .chip-remove svg {
      width: 16px;
      height: 16px;
    }
    .past {
      font-size: 14px;
    }
    .add-range {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ha-space-2, 8px);
      align-items: center;
    }
    .add-range input,
    .add-range select,
    .add-range button,
    .add-state input,
    .add-state button {
      font: inherit;
      font-size: 14px;
      height: 36px;
      box-sizing: border-box;
      border: 1px solid var(--divider-color);
      border-radius: var(--ha-border-radius-md, 8px);
      background: var(--card-background-color, transparent);
      color: var(--primary-text-color);
      padding: 0 8px;
    }
    .add-range button,
    .add-state button {
      padding: 0 14px;
      border-radius: var(--cec-pill);
      background: none;
      cursor: pointer;
    }
    .add-range button:hover,
    .add-state button:hover {
      background: var(--cec-hover);
    }
    .add-range .amount {
      width: 72px;
    }
    .add-span {
      margin-top: var(--ha-space-2, 8px);
    }
    .add-range .span-text {
      width: 190px;
    }
    .add-range .span-text.invalid {
      border-color: var(--error-color, #db4437);
    }
    .ref-line {
      display: flex;
      align-items: flex-start;
      gap: var(--ha-space-2, 8px);
      padding-bottom: var(--ha-space-2, 8px);
      border-bottom: 1px solid var(--divider-color);
    }
    .ref-line ha-form {
      flex: 1;
      min-width: 0;
    }
    .add-state {
      display: flex;
      gap: var(--ha-space-2, 8px);
      margin-top: var(--ha-space-2, 8px);
    }
    .add-state input {
      flex: 1;
      min-width: 0;
    }

    @media (prefers-reduced-motion: reduce) {
      .row,
      .group-head > svg {
        transition: none;
      }
    }
  `;
}

if (!customElements.get('chart-explorer-card-editor')) {
  customElements.define('chart-explorer-card-editor', ChartExplorerCardEditor);
}
