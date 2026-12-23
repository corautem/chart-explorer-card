import { LitElement, html, nothing, type PropertyValues } from 'lit';
import { normalizeConfig, unknownKeys, type ValueAction, type CardConfig, type CardConfigInput, type EntityConfig } from './config';
import type { HassEntity, HomeAssistant, LovelaceGridOptions } from './ha-types';
import { NumberFormatter, decimalsOf, stateToNumber } from './number';
import { DAY, HOUR, MINUTE, sameLength } from './time/duration';
import { TimeFormatter, fromDatetimeLocal, toDatetimeLocal } from './time/format';
import {
  containsNow,
  labelEndIsInclusive,
  nowSpec,
  presetOf,
  rangeItemActive,
  rangeItemSpec,
  resolveWindow,
  stepSpec,
  type RangeItem,
  type RangeSpec,
  type TimeWindow,
} from './time/range';
import { addUnits, followsCalendar, slides, startOfUnit } from './time/range';
import { beforeShift, shownTime, shownTimes, sourceWindow } from './time/shift';
import { zonesDiffer } from './time/zone';
import { heatHourAt, heatHours, localHourStart, mergeHourPeriods, type HeatHour, type HeatPeriod } from './data/heat';
import { resolveWeekStart } from './time/week';
import { MetaCache, WindowCache, cacheKey, canReuse, entityKey, loadWithLead, mergeShifted, rawFrom, refreshFrom, replaceTail, seriesFor, type LoadInput } from './data/loader';
import { bucketAt, bucketPeriodFor, bucketValues, periodEdges, windowValue } from './data/buckets';
import { attributeSeries, drawsHistory, listValueAt, sliceSeries, suggestedListUnit, type AttributeSeries } from './data/attribute';
import { attributeKey } from './data/history';
import { ratioPeriods, runningRatio, windowRatio, type RatioPart, type RatioPeriods } from './data/ratio';
import { inCommonUnits, scaleId, scaleSides, unitFactor } from './units';
import { chooseResolution } from './data/resolution';
import { type Averaged, type Points, appendPoint, averageAt, averageTail, decimate, envelope, extendAverage, holdValues, indexAtOrBefore, stateAt, trimBefore, valueAt } from './data/series';
import type { BucketPeriod, LoadedData, Resolution, Series } from './data/types';
import { init, type EChartsType } from './chart/echarts';
import {
  buildOption,
  focusPatch,
  thresholdPatch,
  placeBars,
  timeLabelHeight,
  stripNames,
  timelineHeight,
  type PlotAxis,
  type PlotBand,
  type PlotBar,
  type PlotInput,
  type PlotSeries,
  type PlotTimelineRow,
} from './chart/timeseries';
import { buildPieOption, donutTotal, pieCentre, type PlotPie } from './chart/pie';
import { buildHeatmapOption, heatColor, valueRange, type HeatCell } from './chart/heatmap';
import { isMissingState, isOnState, isQuietState, ownColor, stateColor } from './chart/states';
import { mainState, periodStates, stateDurations, stateTotal, stretchAt, timelineSegments } from './chart/timeline';
import { inkOn, readableColor, readTheme, seriesColor, shadeColor, withAlpha, type Theme } from './chart/theme';
import { InteractionController, type InteractionHost } from './chart/interaction';
import { browserEffects, EffectsController, readScene, setBrowserEffects, type EffectsHost } from './effects';
import { isStateKind, kindSettled, rowKind, type RowKind } from './rows';
import { buildCsv, buildPieCsv, type CsvColumn, type CsvSlice } from './export/csv';
import { saveFile } from './export/download';
import { exportFileName } from './export/filename';
import { chartPng } from './export/png';
import { ConfigError, localizer, type StringKey } from './localize';
import './lang/card';
import { icon } from './ui/icons';
import { cardStyles } from './ui/styles';
import { version as VERSION } from '../package.json';
import { debugError } from './debug';

// The chart's inner edge and ECharts' gap between numbers and the plot, in pixels.
const GRID_EDGE = 4;
const LABEL_MARGIN = 8;
const MAX_ZOOM_LEVELS = 10;

type Menu = 'presets' | 'export' | 'custom';

interface ZoomLevel {
  spec: RangeSpec;
  data?: LoadedData;
}

interface RowView {
  row: EntityConfig;
  name: string;
  color: string;
  dashed: boolean;
  unit: string;
  decimals?: number;
}

interface Reading {
  text: string;
  unit?: string;
  numeric: boolean;
  title?: string;
  /** Colour of the value when it is not the entity colour: the colour of a state. */
  color?: string;
  /** With state_times: when the state began and ended, and for how long. */
  stretch?: string;
  /** With state_totals: the time spent in the state over the window. */
  total?: string;
}

/** A row's values per period, as bars, pie totals or heatmap cells use them. */
interface RowBuckets {
  t: number[];
  end: number[];
  v: number[];
  meanType: boolean;
}

interface HeatScale {
  min: string;
  max: string;
  from: string;
  to: string;
}

/** A heatmap of an entity with states: the hours, their cells and the states that lead an hour, most hours first. */
interface StateHeat {
  key: string;
  periods: HeatPeriod[];
  cells: HeatCell[];
  states: string[];
}

interface HeatKeyItem {
  label: string;
  /** None for a striped state (unavailable or unknown without a colour). */
  color?: string;
}

interface PieRow {
  row: EntityConfig;
  /** In the entity's own unit, as the values row and the CSV show it. */
  value: number;
  /** In one unit per family (W and kW alike), as the slice is drawn. */
  drawn: number;
  share: number;
}

/** The main plot's bottom edge in canvas pixels, found with the public containPixel (2 px steps); the canvas foot when nothing is found. */
function plotBottom(chart: EChartsType): number {
  const x = chart.getWidth() / 2;
  for (let y = chart.getHeight(); y > 0; y -= 2) if (chart.containPixel({ gridIndex: 0 }, [x, y])) return y;
  return chart.getHeight();
}

export class ChartExplorerCard extends LitElement {
  static override styles = cardStyles;

  private _config?: CardConfig;
  private _dataKey?: string;
  private _hass?: HomeAssistant;
  private _spec?: RangeSpec;
  /** Home Assistant sets this on the card in the edit dialog's preview. Only that card answers the editor's pick button. */
  public preview = false;
  private _picking = false;
  /** The config as written; `_config` adds the rows that `compare` draws from the window before. */
  private _base?: CardConfig;
  private _before?: { shift: number; calendar: boolean };
  /** The card's `language` option; unset follows Home Assistant. */
  private _language?: string;
  private _l = localizer();
  private _window?: TimeWindow;
  private _zoomLevels: ZoomLevel[] = [];
  /** The window shown while a drag or pinch is under way. */
  private _preview?: TimeWindow;
  /** The margin being loaded around a gesture, at most one at a time. */
  private _extLoad?: { window: TimeWindow; resolution: Resolution };
  private _gestureLoading = false;
  private _frame?: number;
  /** Units drawn above each scale's numbers, centred on them. */
  private _unitLabels: { text: string; x: number }[] = [];
  /** The spec the last gesture set, so further gestures do not add more ways back. */
  private _gestureSpec?: RangeSpec;
  private _loaded?: LoadedData;
  /** Bumped whenever the data changes, so memoised series are rebuilt. */
  private _version = 0;
  private get _data(): LoadedData | undefined {
    return this._loaded;
  }
  /** Replacing the data bumps the version; in-place changes (append, trim) bump it themselves. */
  private set _data(data: LoadedData | undefined) {
    this._loaded = data;
    this._version++;
  }
  private _stateHeatMemo?: StateHeat;
  /** Lists read from attributes, kept until the attribute changes. */
  private readonly _attributeMemo = new Map<string, { raw: unknown; series: AttributeSeries }>();
  private readonly _ratioMemo = new Map<string, { version: number; ratio: RatioPeriods }>();
  private readonly _seriesMemo = new Map<string, { version: number; series: Series }>();
  private readonly _averageMemo = new Map<string, { version: number; data: LoadedData | undefined; average: Averaged; series: Series }>();
  private _loading = false;
  private _slow = false;
  private _error?: string;
  private _faded = new Set<string>();
  private _cursor?: number;
  /** The values row's largest height and item widths since the pointer came onto the chart. */
  private _valuesHold?: { height: number; widths: number[] };
  private _menu?: Menu;
  private _customFrom = '';
  private _customTo = '';
  private _customError?: string;
  /** Why the last export failed, shown until a menu opens. */
  private _notice?: string;
  /** 0 full toolbar, 1 two-line label, 2 short name on the menu button, 3 label may be cut short. */
  private _toolbarLevel = 0;
  private readonly _levelWidths: number[] = [];

  private _chart?: EChartsType;
  private _gestures?: InteractionController;
  private _effects?: EffectsController;
  /** The note about seasonal effects, shown with a visit until this browser has answered it. */
  private _effectsNote = false;
  private _effectsNoteTimer?: number;
  private _resizeObserver?: ResizeObserver;
  private _observedToolbar?: Element;
  private _intersection?: IntersectionObserver;
  private _onScreen = true;
  private _hiddenSince?: number;
  private _dirty = false;
  private _lastDraw = 0;
  private _draws = 0;
  private _chartWidth = 0;
  private _drawTimer?: number;
  private _loadTimer?: number;
  /** When the last load was scheduled, to tell one click from a run of them. */
  private _scheduledAt = 0;
  private _slowTimer?: number;
  private _minuteTimer?: number;
  private _minuteAlign?: number;
  private _releaseTimer?: number;
  private _cursorFrame?: number;
  private _focusFrame?: number;
  // A long tap's timer, where the touch began, and whether the long tap already acted (its click is swallowed).
  private _holdTimer?: number;
  private _holdFrom?: { x: number; y: number };
  private _held = false;
  // A line picked out by a click or long tap stays until the next one; a mouse leaving or focus moving does not clear it.
  private _pinned = false;
  /** The input of the time chart on screen, which focus patches; undefined while a pie or heatmap shows. */
  private _drawn?: PlotInput;
  private _requestId = 0;
  private _meta = new MetaCache();
  private readonly _cache = new WindowCache(6);
  private readonly _seen = new Map<string, HassEntity | undefined>();
  private _theme?: Theme;
  private _dark = false;
  private _localeKey?: string;
  private _times = new TimeFormatter('en');
  private _numbers = new NumberFormatter({ language: 'en' });
  private _weekStart = 1;
  /** How each row is drawn, worked out once Home Assistant's states are known. */
  private readonly _kinds = new Map<string, RowKind>();
  private readonly _stateLabels = new Map<string, string>();
  /** State totals per series, by window, end and states counted; see _totalText. */
  private readonly _totals = new WeakMap<Series, Map<string, { time: number; count: number; seen: string[] }>>();
  private readonly _bucketMemo = new Map<string, { version: number; buckets?: RowBuckets }>();
  private readonly _heatHoursMemo = new WeakMap<RowBuckets, HeatHour[]>();
  /** Edges of the plot above the timeline strips, measured after each layout. */
  private _inset?: { left: number; right: number };
  /** Entity names under each pie when there are several. */
  private _pieNames: { text: string; x: number }[] = [];
  /** The total in a donut's hole, when its slices are meters in one unit. */
  private _pieTotal?: { text: string; unit: string; x: number; y: number; size: number };
  /** The row whose value the pointer or keyboard rests on; the chart dims the others. */
  private _focus?: string;
  /** Set while a background reload runs, so another one does not start. */
  private _refreshing = false;

  // ---- Home Assistant card API ----

  public setConfig(input: CardConfigInput): void {
    let base: CardConfig;
    try {
      base = normalizeConfig(input);
    } catch (err) {
      // Home Assistant shows the message on its error card, so it is put in the reader's language here.
      const language = typeof input?.language === 'string' ? input.language : (this._hass?.language ?? document.documentElement.lang);
      throw err instanceof ConfigError ? new Error(localizer(language).error(err)) : err;
    }
    this._language = base.language;
    if (this._hass) this._syncLocale(this._hass);
    else this._l = localizer(base.language ?? document.documentElement.lang);
    const unknown = unknownKeys(input);
    if (unknown.length) console.warn(`chart-explorer-card: ignored unknown options: ${unknown.join(', ')}`);
    const previous = this._config;
    // What decides the data to load: which entities, and the data settings.
    const dataKey = JSON.stringify([
      [...new Set(base.entities.map((row) => row.entity))].sort(),
      base.data,
      base.chartType,
      base.period,
      base.entities.map((row) => row.type),
      base.entities.map((row) => (row.attribute ? [row.attribute.name, row.attribute.value !== undefined] : '')),
      base.entities.map((row) => (row.ratio ? [...row.ratio.add, ...row.ratio.divideBy] : [])),
      base.entities.map((row) => [row.timeShift ?? 0, row.timeShiftCalendar, row.showInChart]),
      base.compare,
      base.stacked,
    ]);
    const sameData = previous !== undefined && dataKey === this._dataKey;
    const config = this._withBefore(base, sameData ? this._before : beforeShift(base.defaultRange));
    this._config = config;
    // A newly chosen effect plays at once, so the editor's preview shows it.
    if (previous && (['effects', 'effectsOnDays', 'effectsRandom', 'effectsEvery', 'effectsDuration', 'effectsSpeed'] as const).some((key) => JSON.stringify(previous[key]) !== JSON.stringify(config[key]))) {
      this._effects?.stop();
      this._effects?.arm(true, true);
    }
    this._dataKey = dataKey;
    if (!config.lineFocus) this._focus = undefined;
    this.style.setProperty('--cec-radius', `${config.cornerRadius}px`);
    this._toolbarLevel = 0;
    this._levelWidths.length = 0;
    this._seriesMemo.clear();
    this._averageMemo.clear();
    this._bucketMemo.clear();
    this._kinds.clear();
    this._inset = undefined;
    this._version++;

    if (sameData) {
      // Only the look changed, as on most edits in the card editor: keep the
      // data, the window and the zoom, and apply the new settings.
      config.entities.forEach((row, i) => {
        if (row.faded !== previous.entities[i]?.faded) {
          if (row.faded) this._faded.add(row.key);
          else this._faded.delete(row.key);
        }
      });
      if (JSON.stringify(config.defaultRange) !== JSON.stringify(previous.defaultRange) && this._hass) {
        this._applySpec(config.defaultRange, true, 0);
      }
      this.requestUpdate();
      this._requestDraw(true);
      return;
    }

    this._faded = new Set(config.entities.filter((row) => row.faded).map((row) => row.key));
    this._zoomLevels = [];
    this._data = undefined;
    this._cache.clear();
    this._meta = new MetaCache();
    this._seen.clear();
    this._error = undefined;
    this._spec = config.defaultRange;
    this._window = undefined;
    if (this._hass) {
      this._statesChanged(this._hass);
      this._applySpec(config.defaultRange, true, 0);
    }
    this.requestUpdate();
  }

  /**
   * The editor is a separate file next to this one, loaded only when the card
   * editor opens. It carries the same ?v= as this file, so both update together.
   */
  public static async getConfigElement(): Promise<HTMLElement> {
    if (!customElements.get('chart-explorer-card-editor')) {
      const here = new URL(import.meta.url);
      await import(/* @vite-ignore */ new URL(`./chart-explorer-card-editor.js${here.search}`, here).href);
    }
    return document.createElement('chart-explorer-card-editor');
  }

  public set hass(hass: HomeAssistant) {
    const back = this._hass?.connected === false && hass.connected === true;
    const first = !this._hass;
    this._hass = hass;
    this._syncLocale(hass);
    const dark = Boolean(hass.themes?.darkMode);
    if (dark !== this._dark) {
      this._dark = dark;
      this._theme = undefined;
      this.requestUpdate();
      if (!first) this._requestDraw(true);
    }
    if (!this._config) return;
    const changed = this._statesChanged(hass);
    if (!this._window) {
      this._applySpec(this._spec ?? this._config.defaultRange, false, 0);
      return;
    }
    // States that changed while the connection was down are only in the recorder.
    if (back && (this._error || containsNow(this._window, Date.now() - MINUTE))) this._scheduleLoad(0, true);
    if (changed.length) {
      this._appendLive(hass, changed);
      // Lists read from attributes, such as forecasts, are redrawn when their entity changes.
      if (this._config.entities.some((row) => row.attribute && changed.includes(row.entity))) this._requestDraw();
      this.requestUpdate();
    }
  }

  public get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  public getCardSize(): number {
    return Math.ceil(((this._config?.height ?? 250) + 110) / 50);
  }

  public getGridOptions(): LovelaceGridOptions {
    return { columns: 12, min_columns: 6, rows: 'auto' };
  }

  public static getStubConfig(hass: HomeAssistant): CardConfigInput {
    const numeric = Object.values(hass.states).filter(
      (s): s is HassEntity =>
        Boolean(s?.entity_id.startsWith('sensor.') && s.attributes.unit_of_measurement) &&
        Number.isFinite(Number(s?.state)),
    );
    const temperatures = numeric.filter((s) => s.attributes.device_class === 'temperature');
    const picks = (temperatures.length >= 2 ? temperatures : numeric).slice(0, 2).map((s) => s.entity_id);
    return { type: 'custom:chart-explorer-card', entities: picks.length ? picks : ['sensor.example'] };
  }

  // ---- Lifecycle ----

  override connectedCallback(): void {
    super.connectedCallback();
    clearTimeout(this._releaseTimer);
    document.addEventListener('visibilitychange', this._onVisibility);
    window.addEventListener('chart-explorer-card-pick', this._onPickMode);
    window.addEventListener('chart-explorer-card-effects', this._onEffectsOn);
    this._startMinuteTimer();
    if (this._config && this._hass && this._window && !this._data) this._scheduleLoad(0);
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('visibilitychange', this._onVisibility);
    window.removeEventListener('chart-explorer-card-pick', this._onPickMode);
    window.removeEventListener('chart-explorer-card-effects', this._onEffectsOn);
    this._setPicking(false);
    this._closeMenu();
    this._teardownChart();
    this._stopMinuteTimer();
    clearTimeout(this._loadTimer);
    clearTimeout(this._drawTimer);
    this._drawTimer = undefined;
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    this._frame = undefined;
    this._requestId++;
    // A load cut off here, the range's or a drag's, leaves the previous window's data under the new one; without it, connectedCallback loads again.
    if (this._loading || this._extLoad) {
      this._data = undefined;
    }
    this._setLoading(false);
    // Free the data a minute after the card leaves the page, unless it comes back.
    this._releaseTimer = window.setTimeout(() => {
      this._data = undefined;
      this._zoomLevels = [];
      this._cache.clear();
      this._seriesMemo.clear();
      this._averageMemo.clear();
    }, MINUTE);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this._ensureChart();
    this._observeToolbar();
    this._checkToolbar();
    if (this._menu) this._fitMenu();
    this._holdValues(this._cursor !== undefined);
  }

  /**
   * While the pointer is on the chart, the values row keeps its largest height and
   * each item its largest width, so text that grows and shrinks with the pointer
   * doesn't rewrap the row and move the chart. Both are let go when it leaves.
   */
  private _holdValues(hold: boolean): void {
    if (!hold && !this._valuesHold) return;
    const values = this.renderRoot.querySelector<HTMLElement>('.values');
    const items = values ? [...values.querySelectorAll<HTMLElement>(':scope > .item')] : [];
    if (!hold) {
      this._valuesHold = undefined;
      values?.style.removeProperty('min-height');
      for (const item of items) item.style.removeProperty('min-width');
      return;
    }
    if (!values) return;
    const kept = (this._valuesHold ??= { height: 0, widths: [] });
    items.forEach((item, i) => {
      kept.widths[i] = Math.max(kept.widths[i] ?? 0, item.getBoundingClientRect().width);
      item.style.minWidth = `${kept.widths[i]}px`;
    });
    kept.height = Math.max(kept.height, values.getBoundingClientRect().height);
    values.style.minHeight = `${kept.height}px`;
  }

  /**
   * Keeps an open menu inside the card, so a container that clips the card
   * (such as the editor preview) cannot cut it off. It keeps room for about
   * five entries and scrolls beyond that.
   */
  private _fitMenu(): void {
    const menu = this.renderRoot.querySelector<HTMLElement>('.menu, .popover');
    const card = this.renderRoot.querySelector('ha-card')?.getBoundingClientRect();
    const bar = this.renderRoot.querySelector('.toolbar')?.getBoundingClientRect();
    if (!menu || !card || !bar) return;
    const upwards = this._config?.toolbarPosition === 'bottom';
    const inCard = upwards ? bar.top - card.top : card.bottom - bar.bottom;
    const inView = upwards ? bar.top : window.innerHeight - bar.bottom;
    // Upwards the menu sits 12 px from the toolbar (the bottom toolbar's padding adds to the 6 px gap), so 16 keeps 4 px of air; downwards the gap is 6 px, so 10 does.
    const reserve = upwards ? 16 : 10;
    const room = Math.min(Math.max(inCard - reserve, 220), inView - reserve, 440);
    menu.style.maxHeight = `${Math.max(140, room)}px`;
  }

  private _ensureChart(): void {
    if (this._chart || !this.isConnected) return;
    const container = this.renderRoot.querySelector<HTMLElement>('.chart');
    const surface = this.renderRoot.querySelector<HTMLElement>('.chart-wrap');
    const selection = this.renderRoot.querySelector<HTMLElement>('.selection');
    if (!container || !surface || !selection) return;
    const chart = init(container, undefined, { renderer: 'canvas' });
    this._chart = chart;
    chart.on('updateAxisPointer', (event: unknown) => {
      const axes = (event as { axesInfo?: { axisDim: string; value: number }[] }).axesInfo ?? [];
      const x = axes.find((axis) => axis.axisDim === 'x');
      if (x && this._config?.chartType === 'heatmap') {
        // The cell under the pointer: its day from the x-axis, its hour from the y-axis.
        const y = axes.find((axis) => axis.axisDim === 'y');
        // The hour skipped when clocks go forward has no cell and no reading.
        const day = startOfUnit(Number(x.value), 'day', this._weekStart);
        this._setCursor(y ? localHourStart(day, Math.min(23, Math.max(0, Math.floor(Number(y.value))))) : undefined);
        return;
      }
      this._setCursor(x ? Number(x.value) : undefined);
    });
    // A slice opens the details of its entity.
    chart.on('click', (event: unknown) => {
      const { seriesId, name } = event as { seriesId?: string; name?: string };
      const config = this._config;
      if (!config || (config.chartType !== 'pie' && config.chartType !== 'donut')) return;
      const row =
        seriesId === '__numbers'
          ? config.entities.find((item) => this._view(item).name === name)
          : config.entities.find((item) => item.key === seriesId);
      if (row) this._moreInfo(row);
    });
    chart.getZr().on('globalout', () => this._setCursor(undefined));
    this._gestures = new InteractionController(surface, selection, this._gestureHost);
    const sky = this.renderRoot.querySelector<HTMLCanvasElement>('.effects');
    if (sky) {
      this._effects = new EffectsController(sky, this._effectsHost);
      this._effects.arm();
    }
    this._resizeObserver = new ResizeObserver((entries) => this._onResize(entries));
    this._resizeObserver.observe(container);
    this._observeToolbar();
    this._intersection = new IntersectionObserver((entries) =>
      this._setOnScreen(entries[entries.length - 1]?.isIntersecting ?? true),
    );
    this._intersection.observe(this);
    this._chartWidth = container.clientWidth;
    this._requestDraw(true);
  }

  /** The toolbar element changes when it moves between the top and the bottom. */
  private _observeToolbar(): void {
    const toolbar = this.renderRoot.querySelector('.toolbar-wrap') ?? undefined;
    if (!this._resizeObserver || toolbar === this._observedToolbar) return;
    if (this._observedToolbar) this._resizeObserver.unobserve(this._observedToolbar);
    if (toolbar) this._resizeObserver.observe(toolbar);
    this._observedToolbar = toolbar;
  }

  private _teardownChart(): void {
    this._observedToolbar = undefined;
    this._gestures?.destroy();
    this._gestures = undefined;
    this._effects?.destroy();
    this._effects = undefined;
    // The note goes with the effect it was about: its timer is cleared here, so nothing else would take it away.
    clearTimeout(this._effectsNoteTimer);
    this._effectsNote = false;
    this._resizeObserver?.disconnect();
    this._resizeObserver = undefined;
    this._intersection?.disconnect();
    this._intersection = undefined;
    this._chart?.dispose();
    this._chart = undefined;
    this._drawn = undefined;
  }

  // ---- Locale and live states ----

  private _syncLocale(hass: HomeAssistant): void {
    const locale = hass.locale ?? { language: hass.language ?? 'en' };
    const language = this._language ?? locale.language;
    const key = `${language}|${locale.time_format}|${locale.number_format}|${locale.first_weekday}`;
    if (key === this._localeKey) return;
    this._localeKey = key;
    this._l = localizer(language);
    this._times = new TimeFormatter(language, locale.time_format);
    this._numbers = new NumberFormatter(locale);
    this._stateLabels.clear();
    const weekStart = resolveWeekStart(locale.first_weekday);
    if (weekStart !== this._weekStart) {
      this._weekStart = weekStart;
      if (this._config && this._window && this._spec && followsCalendar(this._spec)) this._applySpec(this._spec, true);
    }
  }

  /** Entities whose state object changed since the last update. */
  private _statesChanged(hass: HomeAssistant): string[] {
    const changed: string[] = [];
    for (const row of this._config?.entities ?? []) {
      const state = hass.states[row.entity];
      if (this._seen.get(row.entity) !== state || !this._seen.has(row.entity)) {
        this._seen.set(row.entity, state);
        changed.push(row.entity);
      }
    }
    return changed;
  }

  /** Adds new states to the data when the window includes the present. */
  private _appendLive(hass: HomeAssistant, ids: string[]): void {
    const data = this._data;
    const w = this._window;
    if (!data || !w) return;
    const now = Date.now();
    if (w.start > now || w.end < now - MINUTE) return;
    let added = false;
    for (const id of ids) {
      const entity = data.entities.get(id);
      const state = hass.states[id];
      if (!entity || !state) continue;
      const time = Date.parse(state.last_changed);
      if (!Number.isFinite(time) || time < w.start) continue;
      if (appendPoint(entity.raw, Math.min(time, now), stateToNumber(state.state), state.state)) added = true;
    }
    for (const row of this._config?.entities ?? []) {
      if (!ids.includes(row.entity) || !row.showInChart || (!row.timeShift && !this._attributeHistory(row))) continue;
      const state = hass.states[row.entity];
      if (!state) continue;
      const shift = row.timeShift ?? 0;
      if (this._attributeHistory(row)) {
        // An attribute's change updates the state's last update, not its last change.
        const series = data.attributes?.get(attributeKey(entityKey(row), (row.attribute as NonNullable<EntityConfig['attribute']>).name));
        const time = Date.parse(state.last_updated);
        if (!series || !Number.isFinite(time)) continue;
        const value = this._attributeNow(row) / (row.multiply ?? 1);
        if (appendPoint(series, shownTime(Math.min(time, now), shift, row.timeShiftCalendar), value)) added = true;
        continue;
      }
      // A shifted row's new state is drawn its shift later (or earlier).
      const entity = data.entities.get(entityKey(row));
      const time = Date.parse(state.last_changed);
      if (!entity || !Number.isFinite(time)) continue;
      if (appendPoint(entity.raw, shownTime(Math.min(time, now), shift, row.timeShiftCalendar), stateToNumber(state.state), state.state)) added = true;
    }
    if (added) {
      this._version++;
      this._requestDraw();
    }
  }

  // ---- The editor's pick button ----

  /** The editor's switch or a card's note turned effects on or off for this browser. */
  private _onEffectsOn = (): void => (browserEffects() === 'off' ? this._effects?.stop() : this._effects?.arm(true));

  private _onPickMode = (event: Event): void => this._setPicking(Boolean((event as CustomEvent<{ on?: boolean }>).detail?.on) && this.preview);

  /** While the editor picks, a click names the part it lands on instead of panning, fading or opening a menu. */
  private _setPicking(on: boolean): void {
    if (on === this._picking) return;
    this._picking = on;
    this.toggleAttribute('picking', on);
    for (const type of ['click', 'pointerdown', 'mousedown', 'touchstart']) {
      if (on) this.addEventListener(type, this._onPick, true);
      else this.removeEventListener(type, this._onPick, true);
    }
  }

  private _onPick = (event: Event): void => {
    event.stopPropagation();
    if (event.type !== 'click') return;
    event.preventDefault();
    window.dispatchEvent(new CustomEvent('chart-explorer-card-picked', { detail: { part: this._partAt(event as MouseEvent) } }));
  };

  /** The part of the card under a click: an editor group's id, or `entity:<index>` for a value. */
  private _partAt(event: MouseEvent): string {
    const path = event.composedPath().filter((node): node is Element => node instanceof Element);
    // A button or value that has settings of its own names their group, or its entity.
    const marked = path.find((el) => el.hasAttribute('data-pick'));
    if (marked) return marked.getAttribute('data-pick') as string;
    for (const [name, part] of [['title', 'title'], ['toolbar-wrap', 'toolbar'], ['values', 'values'], ['axis-unit', 'scales']]) {
      if (path.some((el) => el.classList.contains(name))) return part;
    }
    const chart = this._chart;
    const box = this.renderRoot.querySelector('.chart')?.getBoundingClientRect();
    if (!chart || !box || !this._isTimeChart()) return 'chart';
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    if (chart.containPixel({ gridIndex: 0 }, [x, y])) return 'chart';
    if (chart.containPixel({ gridIndex: 0 }, [chart.getWidth() / 2, y])) return 'scales';
    if (y < plotBottom(chart)) return 'chart';
    return this._config?.entities.some((row) => row.showInChart && this._kind(row) === 'timeline') && y > plotBottom(chart) + 24 ? 'timeline' : 'axes';
  }

  // ---- Choosing the window and loading data ----

  /**
   * With `compare` on, the config plus each line and bar again from the window
   * before: thinner, greyer copies that are ordinary time-shifted rows, so they
   * load, update and draw the way `time_shift` rows do. They stay out of the
   * values row and the CSV. Stacked bars and areas would add the copies to the
   * pile, and pies and heatmaps show one window, so those get none.
   */
  private _withBefore(base: CardConfig, before: { shift: number; calendar: boolean } | undefined): CardConfig {
    this._base = base;
    this._before = before;
    if (!base.compare || !before || (base.chartType !== 'line' && base.chartType !== 'bar')) return base;
    const copies = base.entities.flatMap((row): EntityConfig[] => {
      if (row.timeShift || row.attribute || row.ratio || !row.showInChart) return [];
      // shortcut: a sensor that is unavailable when the window is picked gets no copy until the next window, judge by its history if that is missed.
      const state = this._hass?.states[row.entity];
      const kind = rowKind(row.type, base.chartType, state);
      if (!kindSettled(row.type, state) || (kind !== 'line' && kind !== 'bar') || (kind === 'bar' && base.stacked)) return [];
      return [
        {
          ...row,
          key: `${row.key}@before`,
          before: true,
          type: kind,
          timeShift: before.shift,
          timeShiftCalendar: before.calendar || undefined,
          shade: 1.5,
          baseColor: row.color,
          color: undefined,
          width: row.width * 0.75,
          fill: false,
          showRange: false,
          envelope: false,
          showExtrema: false,
          colorThresholds: undefined,
          showInHeader: false,
        },
      ];
    });
    return copies.length ? { ...base, entities: [...base.entities, ...copies] } : base;
  }

  private _applySpec(spec: RangeSpec, clearZoom: boolean, delay = 300): void {
    if (!this._config) return;
    this._spec = spec;
    // A zoom or pan keeps comparing with the window before the one picked, so it loads nothing new.
    if (this._base?.compare && spec !== this._gestureSpec) {
      const rows = (config: CardConfig) => JSON.stringify(config.entities.filter((row) => row.before).map((row) => [row.key, row.timeShift, row.timeShiftCalendar]));
      const next = this._withBefore(this._base, beforeShift(spec));
      if (rows(next) !== rows(this._config)) {
        this._cache.clear();
        this._seriesMemo.clear();
        this._averageMemo.clear();
        this._bucketMemo.clear();
        this._version++;
      }
      this._config = next;
    }
    this._preview = undefined;
    if (clearZoom) {
      this._zoomLevels = [];
      this._gestureSpec = undefined;
    }
    this._window = resolveWindow(spec, Date.now(), this._weekStart);
    this._menu = undefined;
    this._cursor = undefined;
    this.requestUpdate();
    this._scheduleLoad(delay);
  }

  private _scheduleLoad(delay: number, force = false): void {
    clearTimeout(this._loadTimer);
    // Any reply still on its way is for a window the user has left.
    this._requestId++;
    if (!this._hass || !this._config || !this._window) return;
    const now = Date.now();
    if (!force && this._data && this._covers(this._data, this._window, now)) {
      this._error = undefined;
      this._setLoading(false);
      this.requestUpdate();
      this._requestDraw(true);
      return;
    }
    this._setLoading(true);
    // A single click loads at once; clicks in quick succession wait, so only the last of them loads.
    const wait = now - this._scheduledAt < delay ? delay : 0;
    this._scheduledAt = now;
    this._loadTimer = window.setTimeout(() => void this._load(force), wait);
  }

  /** True when loaded data already has what `w` needs. */
  private _covers(data: LoadedData, w: TimeWindow, now: number): boolean {
    const config = this._config as CardConfig;
    return canReuse(data, w, now, config.data, this._meta.rawSince(now), this._bucketPeriod(w));
  }

  /** The period of each bar, pie value or heatmap cell for a window; undefined when nothing needs them. */
  private _bucketPeriod(w: TimeWindow): BucketPeriod | undefined {
    const config = this._config;
    if (!config) return undefined;
    const rows = config.entities.filter((row) => this._usesBuckets(row));
    if (!rows.length) return undefined;
    if (config.chartType === 'heatmap') return 'hour';
    if (config.chartType === 'pie' || config.chartType === 'donut') return w.end - w.start <= 31 * DAY ? 'hour' : 'day';
    return bucketPeriodFor(w, config.period);
  }

  /** What to request for a window, for the given rows: lines, states, values per period and attribute histories. */
  private _loadInput(
    hass: HomeAssistant,
    w: TimeWindow,
    now: number,
    resolution?: Resolution,
    rows: EntityConfig[] = (this._config as CardConfig).entities.filter((row) => !row.timeShift),
  ): LoadInput {
    const config = this._config as CardConfig;
    // Entities shown only in the values row load nothing: they show their current value.
    const drawn = rows.filter((row) => row.showInChart);
    const ids = (keep: (row: EntityConfig) => boolean) => drawn.filter(keep).map((row) => row.entity);
    // A ratio needs every meter it adds up or divides by, per period.
    const bucketIds = drawn
      .filter((row) => this._usesBuckets(row))
      .flatMap((row) => [row.entity, ...(row.ratio ? [...row.ratio.add, ...row.ratio.divideBy] : [])]);
    return {
      hass,
      entityIds: this._isTimeChart() ? ids((row) => !row.attribute && !row.ratio && this._kind(row) === 'line') : [],
      textIds: ids((row) => !row.attribute && isStateKind(this._kind(row))),
      bucketIds: [...new Set(bucketIds)],
      bucketPeriod: this._bucketPeriod(w),
      weekStart: this._weekStart,
      hourlyDays: zonesDiffer(hass.config?.time_zone),
      attributeHistory: this._isTimeChart()
        ? drawn
            .filter((row) => this._attributeHistory(row))
            .map((row) => ({ id: row.entity, name: (row.attribute as NonNullable<EntityConfig['attribute']>).name }))
        : [],
      window: w,
      now,
      settings: config.data,
      meta: this._meta,
      resolution,
    };
  }

  /**
   * Loads a window: the rows as they are, and for each time shift its rows
   * over the window moved by the shift (8 hours earlier for -8h), moved back
   * onto the window shown. Rows with `average_over` also load their span
   * before the window, unless `lead` is false.
   */
  private async _fetch(
    hass: HomeAssistant,
    w: TimeWindow,
    now: number,
    resolution?: Resolution,
    bucketPeriod?: BucketPeriod,
    lead = true,
  ): Promise<LoadedData> {
    const config = this._config as CardConfig;
    // A 24h shift and a 1d shift load apart: one moves by exact hours, the other by calendar days.
    const groups = new Map<string, { shift: number; calendar: boolean; rows: EntityConfig[] }>();
    for (const row of config.entities) {
      if (!row.timeShift || !row.showInChart) continue;
      const calendar = Boolean(row.timeShiftCalendar);
      const key = `${row.timeShift}|${calendar}`;
      const group = groups.get(key) ?? { shift: row.timeShift, calendar, rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    }
    const load = (window: TimeWindow, rows: EntityConfig[]): Promise<LoadedData> => {
      const base = this._loadInput(hass, window, now, resolution, rows);
      const { early, span } = this._early(lead ? rows : []);
      return loadWithLead(bucketPeriod ? { ...base, bucketPeriod } : base, early, span);
    };
    const shifted = [...groups.values()].map(async ({ shift, calendar, rows }) => {
      // shortcut: one entity with both a 24h and a 1d shift shares one `entity@shift` key, so the later group wins.
      const data = await load(sourceWindow(w, shift, calendar), rows);
      return { shift, data, calendar };
    });
    const [data, ...others] = await Promise.all([load(w, config.entities.filter((row) => !row.timeShift)), ...shifted]);
    for (const { shift, data: other, calendar } of others) mergeShifted(data, other, shift, calendar);
    return data;
  }

  /** What `average_over` needs loaded before the window: the lines and attributes of those rows, and the longest span. */
  private _early(rows: EntityConfig[]): { early: Set<string>; span: number } {
    const averaged = rows.filter((row) => row.showInChart && this._averages(row));
    return {
      early: new Set(averaged.map((row) => (row.attribute ? attributeKey(row.entity, row.attribute.name) : row.entity))),
      span: Math.max(0, ...averaged.map((row) => row.averageOver as number)),
    };
  }


  private async _load(force: boolean): Promise<void> {
    const hass = this._hass;
    const config = this._config;
    const w = this._window;
    if (!hass || !config || !w) return;
    const now = Date.now();
    const key = cacheKey(chooseResolution(w, config.data, this._meta.rawSince(now), now), w, this._bucketPeriod(w));
    const cached = force ? undefined : this._cache.get(key);
    if (cached) {
      this._setData(cached);
      return;
    }
    const id = ++this._requestId;
    try {
      const data = await this._fetch(hass, w, now);
      if (id !== this._requestId) return;
      if (w.end < now) this._cache.set(key, data);
      this._setData(data);
    } catch (err) {
      if (id !== this._requestId) return;
      debugError('load', err);
      this._setLoading(false);
      this._error = errorText(err);
      this.requestUpdate();
    }
  }

  /**
   * Reloads the newest periods in the background, without the loading bar:
   * bars, pies and heatmaps include the period in progress, which live states
   * do not update. Older periods stay as loaded.
   */
  private _refresh(): void {
    const hass = this._hass;
    const w = this._window;
    const old = this._data;
    if (!hass || !w || !old || this._refreshing || this._loading || this._preview) return;
    const id = this._requestId;
    const spec = this._spec;
    const from = refreshFrom(old);
    this._refreshing = true;
    // No early span: replaceTail keeps what is loaded before `from` and expects the fresh data to start there.
    this._fetch(hass, { start: from, end: old.window.end }, Date.now(), old.resolution, old.buckets?.period, false)
      .then((fresh) => {
        // Gestures do not change _requestId, and the old period's data must not replace the panned data.
        if (id !== this._requestId || spec !== this._spec || this._preview || this._data !== old) return;
        this._data = replaceTail(old, fresh, from);
        this._error = undefined;
        this.requestUpdate();
        this._requestDraw(true);
      })
      .catch(() => undefined)
      .finally(() => {
        this._refreshing = false;
      });
  }

  /**
   * Makes sure data covers `w` at the resolution it needs, loading it with a
   * margin of half a window on either side so short drags need no new request.
   * Only one such request runs at a time; when it returns, the card checks
   * again where the gesture has got to.
   */
  private _ensureCoverage(w: TimeWindow): void {
    const hass = this._hass;
    const config = this._config;
    if (!hass || !config) return;
    const now = Date.now();
    const rawSince = this._meta.rawSince(now);
    if (this._data && this._covers(this._data, w, now)) {
      if (this._error) {
        this._error = undefined;
        this.requestUpdate();
      }
      return;
    }
    if (this._extLoad) return;
    const resolution = chooseResolution(w, config.data, rawSince, now);
    const half = (w.end - w.start) / 2;
    const window = { start: Math.round(w.start - half), end: Math.round(w.end + half) };
    const id = this._requestId;
    this._extLoad = { window, resolution };
    this._gestureLoading = true;
    this.requestUpdate();
    let ok = false;
    this._fetch(hass, window, now, resolution, this._bucketPeriod(w))
      .then((data) => {
        if (id !== this._requestId) return;
        ok = true;
        this._data = data;
        this._error = undefined;
        this._requestDraw(true);
      })
      .catch((err) => {
        if (id === this._requestId && !this._preview) this._error = errorText(err);
      })
      .finally(() => {
        this._extLoad = undefined;
        this._gestureLoading = false;
        this.requestUpdate();
        const current = this._preview ?? this._window;
        // After a failure nothing has changed, so asking again would repeat without end.
        if (ok && id === this._requestId && current) this._ensureCoverage(current);
      });
  }

  private _requestFrame(): void {
    if (this._frame !== undefined) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = undefined;
      this._draw();
    });
  }

  private _setData(data: LoadedData): void {
    this._data = data;
    this._error = undefined;
    this._setLoading(false);
    this.requestUpdate();
    this._requestDraw(true);
  }

  private _setLoading(on: boolean): void {
    if (on === this._loading) return;
    this._loading = on;
    // shortcut: a visit under way is not stopped by a load, so for its last seconds it can follow the lines as they were; stop it here if that shows.
    this._slow = false;
    clearTimeout(this._slowTimer);
    if (on) {
      this._slowTimer = window.setTimeout(() => {
        this._slow = true;
        this.requestUpdate();
      }, 3000);
    }
    this.requestUpdate();
  }

  private _retry = (): void => {
    this._error = undefined;
    this._scheduleLoad(0, true);
  };

  // ---- Toolbar actions ----

  private _isActive(item: RangeItem): boolean {
    return rangeItemActive(item, this._spec);
  }

  private _step(direction: 1 | -1): void {
    if (this._spec) this._applySpec(stepSpec(this._spec, direction, Date.now(), this._weekStart), true);
  }

  private _goNow = (): void => {
    if (this._spec) this._applySpec(nowSpec(this._spec), true);
  };

  /** True while the card shows the window it opens with. */
  private _atStart(): boolean {
    const spec = this._spec;
    const start = this._config?.defaultRange;
    // Now after a pan writes 24h as 1d, so lengths are compared the way the Presets menu compares them.
    if (spec?.kind === 'rolling' && start?.kind === 'rolling') return sameLength(spec.quick, start.quick);
    return JSON.stringify(spec) === JSON.stringify(start);
  }

  private _resetWindow = (): void => {
    if (this._config && !this._atStart()) this._applySpec(this._config.defaultRange, true, 0);
  };

  private _applyCustom = (): void => {
    const from = fromDatetimeLocal(this._inputValue('#from'));
    const to = fromDatetimeLocal(this._inputValue('#to'));
    if (from === undefined || to === undefined || from >= to) {
      this._customError = this._l.t('invalid_range');
      this.requestUpdate();
      return;
    }
    this._customError = undefined;
    this._applySpec({ kind: 'fixed', start: from, end: to }, true, 0);
  };

  private _inputValue(selector: string): string {
    return this.renderRoot.querySelector<HTMLInputElement>(selector)?.value ?? '';
  }

  private _toggleMenu(menu: Menu): void {
    const next = this._menu === menu ? undefined : menu;
    if (next === 'custom' && this._window) {
      this._customFrom = toDatetimeLocal(this._window.start);
      this._customTo = toDatetimeLocal(this._window.end);
      this._customError = undefined;
    }
    this._menu = next;
    if (next) {
      this._notice = undefined;
      document.addEventListener('pointerdown', this._onOutsidePointer, true);
      document.addEventListener('keydown', this._onKey, true);
    } else {
      this._removeMenuListeners();
    }
    this.requestUpdate();
  }

  private _closeMenu(): void {
    this._removeMenuListeners();
    if (this._menu) {
      this._menu = undefined;
      this.requestUpdate();
    }
  }

  private _removeMenuListeners(): void {
    document.removeEventListener('pointerdown', this._onOutsidePointer, true);
    document.removeEventListener('keydown', this._onKey, true);
  }

  private _onOutsidePointer = (event: PointerEvent): void => {
    const wrap = this.renderRoot.querySelector('.toolbar-wrap');
    if (wrap && !event.composedPath().includes(wrap)) this._closeMenu();
  };

  private _onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') this._closeMenu();
  };

  private readonly _effectsHost: EffectsHost = {
    packs: () => this._config?.effects ?? [],
    onDays: () => this._config?.effectsOnDays ?? true,
    random: () => this._config?.effectsRandom ?? false,
    every: () => this._config?.effectsEvery ?? 5,
    duration: () => this._config?.effectsDuration ?? 0.25,
    speed: () => this._config?.effectsSpeed ?? 100,
    visible: () => this._canDraw(),
    // Not held back by a pending redraw: a sensor that changes every second keeps one pending all the time.
    ready: () => this._canDraw() && !this._loading && !this._preview && Boolean(this._chart && this._data),
    scene: () => readScene(this._chart as EChartsType, this._drawn?.bars),
    started: () => {
      clearTimeout(this._effectsNoteTimer);
      if (browserEffects() !== undefined) return;
      this._effectsNote = true;
      this.requestUpdate();
    },
    // The note outlasts the visit, for a reader who looked up late.
    ended: () => {
      this._effectsNoteTimer = window.setTimeout(() => {
        this._effectsNote = false;
        this.requestUpdate();
      }, 10_000);
    },
  };

  /** Keep: the note stays away. Off: no card in this browser plays effects until the editor's Effects tab turns them on. */
  private _answerEffects(value: 'on' | 'off'): void {
    setBrowserEffects(value);
    this._effectsNote = false;
    // The other cards of the page stop too, and an open editor's switch shows it.
    if (value === 'off') window.dispatchEvent(new CustomEvent('chart-explorer-card-effects'));
    this.requestUpdate();
  }

  private readonly _gestureHost: InteractionHost = {
    chart: () => this._chart,
    axis: () => {
      const w = this._preview ?? this._window;
      return w ? this._axisFor(w) : undefined;
    },
    window: () => this._preview ?? this._window,
    enabled: () =>
      Boolean(this._data) && !this._menu && this._config?.chartType !== 'pie' && this._config?.chartType !== 'donut',
    dragAction: () => this._config?.dragAction ?? 'pan',
    preview: (w) => {
      // Redrawn every frame from the data on hand; data for parts not loaded yet
      // is fetched while the gesture goes on.
      this._preview = w;
      this._effects?.stop();
      this._requestFrame();
      this._ensureCoverage(w);
      this.requestUpdate();
    },
    commit: (w) => {
      this._preview = undefined;
      if (!this._spec) return;
      // A run of gestures keeps one way back: to the window picked before them.
      if (this._spec !== this._gestureSpec) {
        this._zoomLevels.push({ spec: this._spec, data: this._data });
        if (this._zoomLevels.length > MAX_ZOOM_LEVELS) this._zoomLevels.shift();
      }
      this._spec = { kind: 'fixed', start: w.start, end: w.end };
      this._gestureSpec = this._spec;
      this._window = w;
      this._cursor = undefined;
      this.requestUpdate();
      this._requestDraw(true);
      this._ensureCoverage(w);
    },
    back: () => {
      const level = this._zoomLevels.pop();
      if (!level) return;
      const restored = level.data && level.data !== this._data;
      if (level.data) {
        this._data = level.data;
      }
      this._applySpec(level.spec, false, 0);
      // Live data kept from before the zoom missed the states that came in since.
      if (restored && slides(level.spec)) this._scheduleLoad(0, true);
    },
  };

  // ---- Values row ----

  private _view(row: EntityConfig): RowView {
    const state = this._hass?.states[row.entity];
    const palette = seriesColor(row.index, this._dark);
    const name = row.name ?? state?.attributes.friendly_name ?? row.entity;
    return {
      row,
      name: row.before ? this._l.beforeName(name) : name,
      // An entity's second and later values start from its colour, moved towards grey.
      color: row.color ?? (row.shade ? shadeColor(row.baseColor ?? palette.color, row.shade) : palette.color),
      dashed: row.color || row.shade !== undefined ? false : palette.dashed,
      // A list from an attribute has no unit of its own; the entity's unit belongs to its state.
      // A single-number attribute, such as a rate's threshold, is taken to share the entity's unit.
      unit: row.ratio
        ? (row.unit ?? this._ratio(row)?.unit ?? '')
        : this._attributeHistory(row)
        ? (row.unit ?? String(state?.attributes.unit_of_measurement ?? ''))
        : row.attribute
        ? (row.unit ?? suggestedListUnit(state?.attributes.unit_of_measurement, state?.attributes[row.attribute.name]))
        : row.unit ??
        state?.attributes.unit_of_measurement ??
        this._data?.entities.get(entityKey(row))?.statisticsUnit ??
        this._data?.buckets?.entities.get(entityKey(row))?.unit ??
        '',
      decimals: row.ratio
        ? (row.decimals ?? 2)
        : row.attribute || row.multiply !== undefined
        ? row.decimals
        : (row.decimals ??
          this._hass?.entities?.[row.entity]?.display_precision ??
          (state ? decimalsOf(state.state) : undefined)),
    };
  }

  /** color_thresholds with their colours resolved the way the canvas needs them (var() is not read there); undefined when unset or a colour cannot be read. */
  private _thresholds(row: EntityConfig, color: string, drawn: boolean, factor: number): PlotSeries['thresholds'] {
    if (!row.colorThresholds || !drawn) return undefined;
    const base = this._resolveColor(color);
    if (!base) return undefined;
    return { steps: row.colorThresholds.map((step) => ({ value: step.value, color: this._resolveColor(step.color) ?? base })), base, factor, blend: row.colorThresholdsBlend };
  }

  private _series(row: EntityConfig): Series {
    if (this._attributeList(row)) return this._attribute(row);
    if (!this._data) return { t: [], v: [] };
    const memo = this._seriesMemo.get(row.key);
    if (memo && memo.version === this._version) return memo.series;
    let series = row.attribute
      ? (this._data.attributes?.get(attributeKey(entityKey(row), row.attribute.name)) ?? { t: [], v: [] })
      : seriesFor(row, this._data, this._config?.statistic);
    if (row.multiply !== undefined) series = { ...series, v: scaled(series.v, row.multiply) };
    this._seriesMemo.set(row.key, { version: this._version, series });
    return series;
  }

  /** Whether a row draws a moving average: a line row with `average_over`, not a ratio or an attribute list. */
  private _averages(row: EntityConfig): row is EntityConfig & { averageOver: number } {
    return Boolean(row.averageOver) && !row.ratio && !this._attributeList(row) && this._kind(row) === 'line';
  }

  /** The moving average of a line row with `average_over`, kept until the data changes; undefined for other rows. */
  private _averaged(row: EntityConfig): Averaged | undefined {
    if (!this._data || !this._averages(row)) return undefined;
    const memo = this._averageMemo.get(row.key);
    if (memo?.version === this._version) return memo.average;
    const series = this._series(row);
    const average = extendAverage(series, row.averageOver, memo?.data === this._data ? memo.average : undefined);
    // The band keeps the raw lowest and highest values, each held until the next raw point.
    const held = (values: number[] | undefined) => (row.showRange && values ? average.t.map((time) => values[Math.max(0, indexAtOrBefore(series.t, time))]) : undefined);
    const drawn: Series = { t: average.t, v: average.v, min: held(series.min), max: held(series.max) };
    this._averageMemo.set(row.key, { version: this._version, data: this._data, average, series: drawn });
    return average;
  }

  /** What a line draws: the row's series, or its moving average when `average_over` is set. The CSV and the bars keep `_series`. */
  private _lineSeries(row: EntityConfig): Series {
    return this._averaged(row) ? this._averageMemo.get(row.key)!.series : this._series(row);
  }

  /** The value a line shows at `ms`: its moving average there, or the value held. */
  private _lineValue(row: EntityConfig, ms: number): number {
    const average = this._averaged(row);
    return average ? averageAt(this._series(row), average, ms) : valueAt(this._series(row), ms);
  }

  /**
   * Whether a row draws its attribute's recorded history: an attribute named
   * without values, holding a single number rather than a list (a threshold).
   */
  private _attributeHistory(row: EntityConfig): boolean {
    if (!row.attribute) return false;
    return drawsHistory(row.attribute.value !== undefined, this._hass?.states[row.entity]?.attributes[row.attribute.name]);
  }

  /** A list row: values read from a list in the attribute, drawn as the list is now. */
  private _attributeList(row: EntityConfig): boolean {
    return Boolean(row.attribute) && !this._attributeHistory(row);
  }

  /** The attribute's current value as a number, for the values row. */
  private _attributeNow(row: EntityConfig): number {
    const raw = this._hass?.states[row.entity]?.attributes[(row.attribute as NonNullable<EntityConfig['attribute']>).name];
    return (typeof raw === 'number' ? raw : stateToNumber(raw === undefined || raw === null ? '' : String(raw))) * (row.multiply ?? 1);
  }

  /** The latest moment a row has values for: now, moved by its time shift (8 hours ahead for -8h). */
  private _latest(row: EntityConfig, now = Date.now()): number {
    return row.timeShift ? shownTime(now, row.timeShift, row.timeShiftCalendar) : now;
  }

  /**
   * A value from the list in a row's attribute (its own, or `key` for the value
   * its fill reaches up to), read again only when the attribute changes.
   */
  private _attribute(row: EntityConfig, key = row.attribute?.value): AttributeSeries {
    const source = row.attribute as NonNullable<EntityConfig['attribute']>;
    const raw = this._hass?.states[row.entity]?.attributes[source.name];
    const memoKey = `${row.key}|${key ?? ''}`;
    const memo = this._attributeMemo.get(memoKey);
    if (memo && memo.raw === raw) return memo.series;
    const list = attributeSeries(raw, { ...source, value: key });
    const shift = row.timeShift ?? 0;
    const series = {
      t: shift ? shownTimes(list.t, shift, row.timeShiftCalendar) : list.t,
      v: row.multiply === undefined ? list.v : scaled(list.v, row.multiply),
    };
    this._attributeMemo.set(memoKey, { raw, series });
    return series;
  }

  // ---- How rows are drawn ----

  private _kind(row: EntityConfig): RowKind {
    const known = this._kinds.get(row.key);
    if (known) return known;
    if (row.attribute) return 'line';
    // A ratio is a bar per period, or in a line chart the ratio so far.
    if (row.ratio) {
      if (row.type === 'line' || row.type === 'bar') return row.type;
      return this._config?.chartType === 'bar' ? 'bar' : 'line';
    }
    // A sensor that is unavailable or unknown right now is judged by its loaded history.
    const state = this._hass?.states[row.entity];
    const recorded = this._data?.entities.get(row.entity)?.raw.s;
    const kind = rowKind(row.type, this._config?.chartType ?? 'line', state, recorded);
    if (this._hass && kindSettled(row.type, state, recorded)) this._kinds.set(row.key, kind);
    return kind;
  }

  /** Lines, stacked areas and bars share a time axis with the timeline strips; pies and heatmaps do not. */
  private _isTimeChart(): boolean {
    const type = this._config?.chartType;
    return type === 'line' || type === 'area' || type === 'bar';
  }

  /** Rows drawn from values per period: bars, and every number in a pie or heatmap. */
  private _usesBuckets(row: EntityConfig): boolean {
    if (row.attribute) return false;
    // Ratios are drawn on a time axis only: pies and heatmaps leave them out.
    if (row.ratio) return this._isTimeChart();
    const kind = this._kind(row);
    return this._isTimeChart() ? kind === 'bar' : !isStateKind(kind);
  }

  private _buckets(row: EntityConfig): RowBuckets | undefined {
    if (row.ratio) return this._ratioBuckets(row);
    const entry = this._data?.buckets?.entities.get(entityKey(row));
    if (!entry) return undefined;
    const memo = this._bucketMemo.get(row.key);
    if (memo && memo.version === this._version) return memo.buckets;
    const { buckets, meanType } = entry;
    const v = scaled(bucketValues(buckets, meanType, row.statistic ?? this._config?.statistic), row.multiply);
    const result = { t: buckets.t, end: buckets.end, v, meanType };
    this._bucketMemo.set(row.key, { version: this._version, buckets: result });
    return result;
  }

  /** A ratio row's periods: its meters' rises and their ratio, worked out again when the data changes. */
  private _ratio(row: EntityConfig): RatioPeriods | undefined {
    const data = this._data?.buckets;
    const source = row.ratio;
    if (!data || !source) return undefined;
    const memo = this._ratioMemo.get(row.key);
    if (memo && memo.version === this._version) return memo.ratio;
    const part = (id: string): RatioPart => {
      const entry = data.entities.get(id);
      const state = this._hass?.states[id];
      const stateClass = state?.attributes.state_class;
      return {
        id,
        change: entry?.buckets.change ?? [],
        unit: entry?.unit ?? String(state?.attributes.unit_of_measurement ?? ''),
        // A meter has a running total: statistics with a sum, or a total state class.
        meter: entry ? !entry.meanType || stateClass === 'total' || stateClass === 'total_increasing' : false,
        found: Boolean(state),
      };
    };
    const first = data.entities.get(row.entity)?.buckets ?? { t: [], end: [] };
    const ratio = ratioPeriods(
      first.t,
      first.end,
      [row.entity, ...source.add].map(part),
      source.divideBy.map(part),
      source.minDivisor,
    );
    this._ratioMemo.set(row.key, { version: this._version, ratio });
    return ratio;
  }

  /** The values a ratio row draws per period: each period's ratio for bars, the ratio so far for a line. */
  private _ratioBuckets(row: EntityConfig): RowBuckets | undefined {
    const ratio = this._ratio(row);
    const w = this._window;
    if (!ratio || !w) return undefined;
    const v = this._kind(row) === 'line' ? runningRatio(ratio, w.start, Math.min(w.end, Date.now())) : ratio.v;
    return { t: ratio.t, end: ratio.end, v: scaled(v, row.multiply), meanType: true };
  }

  /** Why a ratio row cannot be drawn, naming the meter: missing, or a measurement rather than a meter. */
  private _ratioProblem(row: EntityConfig): string | undefined {
    const problem = this._ratio(row)?.problem;
    if (!problem) return undefined;
    return problem.reason === 'not_found'
      ? this._l.t('ratio_not_found', { id: problem.id })
      : this._l.t('ratio_not_meter', { id: problem.id });
  }

  /** A state as the entity's state_names or Home Assistant shows it, such as "Standby" or "Open". */
  private _stateLabel(row: EntityConfig, state: string): string {
    const own = row.stateNames[state];
    if (own) return own;
    const key = `${row.entity}|${state}`;
    let label = this._stateLabels.get(key);
    if (label === undefined) {
      const stateObj = this._hass?.states[row.entity];
      label = stateObj && this._hass?.formatEntityState ? this._hass.formatEntityState(stateObj, state) : state;
      this._stateLabels.set(key, label);
    }
    return label;
  }

  private _stateColor(row: EntityConfig, state: string): string | undefined {
    const theme = (this._theme ??= readTheme(this, this._dark));
    const options = this._hass?.states[row.entity]?.attributes.options;
    return stateColor(state, {
      overrides: row.stateColors,
      entityColor: this._view(row).color,
      neutral: withAlpha(theme.secondaryText, theme.dark ? 0.35 : 0.3),
      dark: this._dark,
      options: Array.isArray(options) ? options.map(String) : undefined,
    });
  }

  /** The values row writes quiet and missing states in grey, others in their colour; a colour set for a state wins. */
  private _stateTextColor(row: EntityConfig, state: string): string {
    const own = ownColor(row.stateColors, state);
    if (own) return own;
    if (isMissingState(state) || isQuietState(state)) return 'var(--secondary-text-color)';
    return this._stateColor(row, state) ?? 'var(--secondary-text-color)';
  }

  /** Each number's share of the pie: totals for meters, averages (or lowest or highest) for the rest. */
  private _pieRows(): PieRow[] {
    const config = this._config;
    const w = this._window;
    if (!config || !w) return [];
    const until = Math.min(w.end, Date.now());
    const rows: PieRow[] = [];
    for (const row of config.entities) {
      if (isStateKind(this._kind(row)) || row.ratio || !row.showInChart || this._faded.has(row.key)) continue;
      const buckets = this._buckets(row);
      if (!buckets) continue;
      const value = windowValue(buckets, w.start, until, row.statistic ?? config.statistic);
      if (value > 0) rows.push({ row, value, drawn: value, share: 0 });
    }
    // A charger in kW beside sensors in W: compare them in one unit.
    const drawn = inCommonUnits(rows.map((item) => ({ value: item.value, unit: this._view(item.row).unit })));
    rows.forEach((item, i) => (item.drawn = drawn[i]));
    const total = rows.reduce((sum, item) => sum + item.drawn, 0);
    for (const item of rows) item.share = (item.drawn / total) * 100;
    return rows;
  }

  private _reading(view: RowView): Reading {
    const { row } = view;
    const kind = this._kind(row);
    // With the floating tooltip on, it follows the cursor and the row keeps the current values.
    // An entity shown only in the values row keeps its current value too.
    const cursor = this._data && !this._config?.tooltip && row.showInChart ? this._cursor : undefined;
    // Nothing is recorded after the present, or for a shifted row after the present moved by its shift.
    const future = cursor !== undefined && cursor > this._latest(row);
    if (isStateKind(kind)) {
      // A shifted row shows what is drawn at the present: the state from its shift ago.
      const at = cursor ?? (row.timeShift ? Date.now() : undefined);
      if (at !== undefined) {
        if (cursor !== undefined && this._isHeatStates(row)) return this._heatHourReading(row, cursor);
        const state = future ? undefined : stateAt(this._series(row), at);
        if (state === undefined) return { text: '-', numeric: false };
        return { text: this._stateLabel(row, state), numeric: false, color: this._stateTextColor(row, state), stretch: this._stretchText(row, at, 'values'), total: this._totalText(row, at, 'values') };
      }
      const state = this._hass?.states[row.entity];
      if (!state) return { text: 'n/a', numeric: false, title: this._l.t('not_found') };
      return {
        text: this._stateLabel(row, state.state),
        numeric: false,
        title: this._title(row),
        color: this._stateTextColor(row, state.state),
        stretch: this._stretchText(row, undefined, 'values'),
        total: this._totalText(row, undefined, 'values'),
      };
    }
    if (row.ratio) {
      const problem = this._ratioProblem(row);
      if (problem) return { text: 'n/a', numeric: false, title: problem };
      const buckets = this._buckets(row);
      if (cursor !== undefined) return this._numberReading(view, buckets ? bucketAt(buckets, cursor) : NaN);
      // The whole window: the sum of one side's rises over the sum of the other's.
      const ratio = this._ratio(row);
      const w = this._window;
      const value = ratio && w ? windowRatio(ratio, w.start, Math.min(w.end, Date.now())) * (row.multiply ?? 1) : NaN;
      return { ...this._numberReading(view, value), title: this._l.t('ratio_shown') };
    }
    if (this._attributeHistory(row)) {
      // A single-number attribute: its value now, or its recorded value at the cursor.
      if (cursor !== undefined) return this._numberReading(view, future ? NaN : valueAt(this._series(row), cursor));
      return { ...this._numberReading(view, this._attributeNow(row)), title: this._title(row) };
    }
    if (row.attribute) {
      // A forecast has values after the present: the row shows the one now, or at the cursor.
      const reading = this._numberReading(view, listValueAt(this._attribute(row), cursor ?? Date.now()));
      return cursor === undefined ? { ...reading, title: this._title(row) } : reading;
    }
    if (this._usesBuckets(row)) {
      const buckets = this._buckets(row);
      const heat = cursor !== undefined ? this._heatValueAt(row, cursor) : undefined;
      if (heat) {
        const reading = this._numberReading(view, heat.value);
        if (heat.hours < 2 || !Number.isFinite(heat.value)) return reading;
        return { ...reading, unit: reading.unit ? `${reading.unit} · ${heat.hours} hours` : `${heat.hours} hours` };
      }
      if (cursor !== undefined) return this._numberReading(view, buckets ? bucketAt(buckets, cursor) : NaN);
      const type = this._config?.chartType;
      if (type === 'pie' || type === 'donut') {
        const slice = this._pieRows().find((item) => item.row.key === row.key);
        if (!slice) return { text: '-', numeric: false, title: this._title(row) };
        const reading = this._numberReading(view, slice.value);
        const share = `${this._numbers.format(slice.share, 0)} %`;
        return { ...reading, unit: reading.unit ? `${reading.unit} · ${share}` : share, title: this._title(row) };
      }
      // A meter's bars add up: the row shows the total of the bars on screen.
      if (buckets && !buckets.meanType) {
        const total = buckets.v.reduce((sum, value) => (Number.isFinite(value) ? sum + value : sum), 0);
        return { ...this._numberReading(view, total), title: this._l.t('total_shown') };
      }
    }
    if (cursor !== undefined) return this._numberReading(view, future ? NaN : this._lineValue(row, cursor));
    // A shifted row shows what is drawn at the present: the value from its shift ago.
    if (row.timeShift && row.showInChart) return { ...this._numberReading(view, valueAt(this._series(row), Date.now())), title: this._title(row) };
    const state = this._hass?.states[row.entity];
    if (!state) return { text: 'n/a', numeric: false, title: this._l.t('not_found') };
    const title = this._title(row);
    const value = stateToNumber(state.state) * (row.multiply ?? 1);
    if (Number.isNaN(value)) {
      return { text: this._stateLabel(row, state.state), numeric: false, title };
    }
    return { ...this._numberReading(view, value), title };
  }

  private _numberReading(view: RowView, value: number): Reading {
    if (!Number.isFinite(value)) return { text: '-', numeric: false };
    return {
      text: this._numbers.format(value, view.decimals),
      unit: view.row.showUnit ? view.unit : undefined,
      numeric: true,
    };
  }

  /** Hover text for a value: why it is missing, or that a tap opens more-info. */
  private _title(row: EntityConfig): string {
    const ratioProblem = row.ratio && this._ratioProblem(row);
    if (ratioProblem) return ratioProblem;
    const problem = this._data?.entities.get(row.entity)?.error as StringKey | undefined;
    return problem ? this._l.t(problem) : this._l.t('more_info');
  }

  private _moreInfo(row: EntityConfig): void {
    this.dispatchEvent(
      new CustomEvent('hass-more-info', { detail: { entityId: row.entity }, bubbles: true, composed: true }),
    );
  }

  private _toggleFade(row: EntityConfig): void {
    // The copy from the window before fades with its row.
    for (const key of [row.key, `${row.key}@before`]) {
      if (this._faded.has(key)) this._faded.delete(key);
      else this._faded.add(key);
    }
    this.requestUpdate();
    this._requestDraw(true);
  }

  private _focusable(row: EntityConfig): boolean {
    const type = this._config?.chartType;
    return !!this._config?.lineFocus && row.showInChart && type !== 'pie' && type !== 'donut' && type !== 'heatmap';
  }

  private _valueAction(row: EntityConfig, action: ValueAction): void {
    if (action === 'more_info') this._moreInfo(row);
    else if (action === 'line_focus' && this._focusable(row)) this._setFocus(this._pinned && this._focus === row.key ? undefined : row.key, true);
  }

  private _holdCancel(): void {
    clearTimeout(this._holdTimer);
    this._holdTimer = undefined;
  }

  private _holdStart(e: PointerEvent, row: EntityConfig): void {
    this._held = false;
    const action = this._config?.valueHoldAction;
    // Where no line can be picked out, a line_focus hold counts as none.
    if (e.pointerType !== 'touch' || !action || action === 'none' || (action === 'line_focus' && !this._focusable(row))) return;
    this._holdFrom = { x: e.clientX, y: e.clientY };
    this._holdTimer = window.setTimeout(() => {
      this._holdTimer = undefined;
      this._held = true;
      this._valueAction(row, action);
    }, 500);
  }

  private _setFocus(key: string | undefined, pin = false): void {
    // A hover or focus on the pinned line keeps the pin; any other line drops it.
    this._pinned = pin ? key !== undefined : this._pinned && key === this._focus;
    if (key === this._focus) return;
    this._focus = key;
    this.requestUpdate();
    // One opacity patch per frame, outside lightweight mode's wait between draws and without rebuilding data.
    if (this._focusFrame !== undefined) return;
    this._focusFrame = requestAnimationFrame(() => {
      this._focusFrame = undefined;
      if (!this._chart || !this._drawn || this._drawn.focus === this._focus) return;
      this._drawn = { ...this._drawn, focus: this._focus };
      this._chart.setOption(focusPatch(this._drawn));
    });
  }

  private _setCursor(time: number | undefined): void {
    if (time === this._cursor) return;
    // The row as it was before the pointer came on counts too, so coming on doesn't shrink it.
    if (this._cursor === undefined) this._holdValues(true);
    this._cursor = time;
    if (this._cursorFrame !== undefined) return;
    this._cursorFrame = requestAnimationFrame(() => {
      this._cursorFrame = undefined;
      this.requestUpdate();
    });
  }

  // ---- Drawing ----

  private _canDraw(): boolean {
    return this._onScreen && document.visibilityState === 'visible' && this.isConnected;
  }

  /** The animation option, off while the device asks for reduced motion. */
  private _animate(): boolean {
    return Boolean(this._config?.animation) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private _requestDraw(immediate = false): void {
    this._dirty = true;
    if (!this._chart || !this._canDraw()) return;
    if (immediate) {
      clearTimeout(this._drawTimer);
      this._drawTimer = undefined;
      this._draw();
      return;
    }
    if (this._drawTimer !== undefined) return;
    const interval = this._config?.lightweight ? 10_000 : 1_000;
    const wait = Math.max(0, this._lastDraw + interval - Date.now());
    this._drawTimer = window.setTimeout(() => {
      this._drawTimer = undefined;
      this._draw();
    }, wait);
  }

  private _draw(): void {
    const chart = this._chart;
    const config = this._config;
    const w = this._preview ?? this._window;
    if (!chart || !config || !w) return;
    this._dirty = false;
    this._lastDraw = Date.now();
    this._drawn = undefined;
    const theme = (this._theme ??= readTheme(this, this._dark));
    if (config.chartType === 'pie' || config.chartType === 'donut') {
      this._drawPie(chart, config, theme);
      return;
    }
    if (config.chartType === 'heatmap') {
      chart.setOption(this._heatmapOption(chart, config, w, theme), { notMerge: true });
      this._setOverlays([], []);
      return;
    }
    const input = { ...this._plotInput(chart, config, w, theme), draw: ++this._draws };
    chart.setOption(buildOption(input), { notMerge: true });
    this._drawn = input;
    if (input.timeline && input.hasMain) this._alignStrips(chart, input);
    this._applyThresholds(chart, input);
    this._placeUnits(chart, input);
  }

  /**
   * Lines the timeline strips up with the plot above. The plot's edges depend
   * on how wide the value labels are, known only after ECharts lays it out, so
   * the strips move once more when the labels change width.
   */
  private _alignStrips(chart: EChartsType, input: PlotInput): void {
    const left = Number(chart.convertToPixel({ xAxisIndex: 0 }, input.axisStart));
    const right = Number(chart.convertToPixel({ xAxisIndex: 0 }, input.axisEnd));
    if (!Number.isFinite(left) || !Number.isFinite(right)) return;
    const inset = { left: Math.round(left), right: Math.round(chart.getWidth() - right) };
    const used = input.timeline?.inset;
    if (used && used.left === inset.left && used.right === inset.right) return;
    this._inset = inset;
    chart.setOption({ grid: [{}, inset] });
  }

  /** color_thresholds: the gradient comes from where the axes put the values, known only after the layout, so it follows every full draw. */
  private _applyThresholds(chart: EChartsType, input: PlotInput): void {
    const patch = thresholdPatch(input, (axisIndex, value) => Number(chart.convertToPixel({ yAxisIndex: axisIndex }, value)), 0, plotBottom(chart));
    if (patch) chart.setOption(patch);
  }

  private _setOverlays(
    units: ChartExplorerCard['_unitLabels'],
    pies: { text: string; x: number }[],
    total?: ChartExplorerCard['_pieTotal'],
  ): void {
    if (
      JSON.stringify(units) === JSON.stringify(this._unitLabels) &&
      JSON.stringify(pies) === JSON.stringify(this._pieNames) &&
      JSON.stringify(total) === JSON.stringify(this._pieTotal)
    ) {
      return;
    }
    this._unitLabels = units;
    this._pieNames = pies;
    this._pieTotal = total;
    this.requestUpdate();
  }

  /**
   * Centres each scale's unit above its column of numbers. The grid is laid out
   * so the widest number starts at the card's inner edge, which gives the
   * column's width without reading ECharts' internals.
   */
  private _placeUnits(chart: EChartsType, input: PlotInput): void {
    const labels: ChartExplorerCard['_unitLabels'] = [];
    if (input.yAxis.units && input.yAxis.show && input.hasMain) {
      const left = Number(chart.convertToPixel({ xAxisIndex: 0 }, input.axisStart));
      const right = Number(chart.convertToPixel({ xAxisIndex: 0 }, input.axisEnd));
      const width = chart.getWidth();
      for (const axis of input.axes) {
        if (!axis.show || !axis.unit || !Number.isFinite(left) || !Number.isFinite(right)) continue;
        const x =
          axis.position === 'left'
            ? (GRID_EDGE + left - LABEL_MARGIN) / 2
            : (right + LABEL_MARGIN + width - GRID_EDGE) / 2;
        labels.push({ text: axis.unit, x: Math.round(x) });
      }
    }
    this._setOverlays(labels, []);
  }

  private _plotInput(chart: EChartsType, config: CardConfig, w: TimeWindow, theme: Theme): PlotInput {
    const now = Date.now();
    const width = chart.getWidth() || this._chartWidth || 600;
    const columns = Math.max(60, Math.round(width));
    const { axes, ids, axisOf, factorOf } = this._axes(config);
    const axis = this._axisFor(w);
    const extendTo = Math.min(w.end, now);
    const pixel = (w.end - w.start) / columns;
    // Entities shown only in the values row are not drawn.
    const drawn = config.entities.filter((row) => row.showInChart);
    const kinds = drawn.map((row) => this._kind(row));
    const lineRows = drawn.filter((_, i) => kinds[i] === 'line');
    const stacked = config.chartType === 'area';

    let series: PlotSeries[] = lineRows.map((row) => {
      const view = this._view(row);
      let data: Points = { t: [], v: [] };
      let band: PlotSeries['band'];
      if (row.ratio) {
        // The ratio so far, drawn at the end of each period (or at the present, for the one in progress).
        const buckets = this._ratioBuckets(row);
        const until = Date.now();
        if (buckets) data = { t: buckets.end.map((end) => Math.min(end, until)), v: buckets.v };
      } else if (this._attributeList(row)) {
        // A list from an attribute is drawn as it is, into the future, without thinning or holding.
        const list = sliceSeries(this._attribute(row), w.start, w.end);
        data = { t: list.t, v: list.v };
        if (row.fillTo && !stacked) {
          // The same list gives the same times, so the two values pair up point by point.
          const other = sliceSeries(this._attribute(row, row.fillTo), w.start, w.end);
          band = { low: other.v, high: list.v, opacity: row.fillOpacity ?? 0.18 };
        }
      } else if (this._data && !stacked) {
        // A crowded line becomes a band from lowest to highest with the average through it; a step line keeps its exact steps.
        const crowded = row.envelope && row.curve !== 'step' ? envelope(this._lineSeries(row), w.start, w.end, Math.round(columns / 3)) : undefined;
        data = crowded ?? decimate(this._lineSeries(row), w.start, w.end, columns, row.showRange);
        // A moving average is straight between its points, so only held values get the flat hold.
        if (row.curve !== 'step' && !this._averaged(row)) data = holdValues(data, 2 * pixel, rawFrom(row, this._data));
        // Raw history and meters have no min and max, so they get no band.
        if ((row.showRange || crowded) && data.min && data.max) band = { low: data.min, high: data.max, opacity: row.fillOpacity ?? 0.18 };
      }
      // History reaches the present; a shifted row reaches the present moved by its shift.
      if (!stacked && !this._attributeList(row) && !row.ratio) {
        const until = Math.min(w.end, this._latest(row, now));
        const average = this._averaged(row);
        if (average) averageTail(data, this._series(row), average, until, pixel);
        else extendLastValue(data, until);
      }
      const axisIndex = axisOf.get(row.key) ?? 0;
      return {
        key: row.key,
        name: view.name,
        color: view.color,
        curve: row.curve,
        lineStyle: row.lineStyle ?? (view.dashed ? 'dashed' : 'solid'),
        fill: row.fill,
        fillOpacity: row.fillOpacity,
        width: row.width,
        faded: this._faded.has(row.key),
        shifted: Boolean(row.timeShift),
        axisIndex,
        thresholds: this._thresholds(row, view.color, !stacked && row.lineStyle !== 'none', factorOf.get(row.key) ?? 1),
        data,
        band,
        // Ratios cannot be added up, so they never join a stack.
        stack: stacked && !row.ratio ? `stack-${axisIndex}` : undefined,
        extrema:
          row.showExtrema && !row.ratio && !this._attributeList(row) && !stacked
            ? (value) => {
                // Drawn in its scale's unit (kW on a W scale), written in its own, as the tooltip does.
                const text = this._numbers.format(value / (factorOf.get(row.key) ?? 1), view.decimals);
                return view.unit && row.showUnit ? `${text} ${view.unit}` : text;
              }
            : undefined,
      };
    });
    if (stacked && this._data) {
      const members = lineRows.filter((row) => !row.ratio);
      const aligned = this._alignStack(
        series.filter((line) => members.some((row) => row.key === line.key)),
        members,
        w,
        columns,
        extendTo,
      );
      series = series.map((line) => aligned.find((item) => item.key === line.key) ?? line);
    }
    // Rows in W on a kW scale (and the like) are drawn converted.
    series = series.map((line) => {
      const factor = factorOf.get(line.key) ?? 1;
      if (factor === 1) return line;
      const scale = (values: number[]) => values.map((value) => value * factor);
      return {
        ...line,
        data: { t: line.data.t, v: scale(line.data.v) },
        band: line.band && { ...line.band, low: scale(line.band.low), high: scale(line.band.high) },
      };
    });

    const barRows = drawn.filter((_, i) => kinds[i] === 'bar');
    const placed = placeBars(
      barRows.map((row) => {
        const buckets = this._buckets(row) ?? { t: [], end: [], v: [] };
        const factor = factorOf.get(row.key) ?? 1;
        return factor === 1 ? buckets : { ...buckets, v: buckets.v.map((value) => value * factor) };
      }),
      config.stacked ? barRows.map((row) => !row.ratio) : false,
    );
    const bars: PlotBar[] = barRows.map((row, k) => ({
      key: row.key,
      color: this._view(row).color,
      faded: this._faded.has(row.key),
      axisIndex: axisOf.get(row.key) ?? 0,
      bars: placed[k],
    }));

    const until = Math.min(axis.end, now);
    // The axis end trails now by the render delay, so test the window instead of until === now.
    const reachesNow = (row: EntityConfig) => this._window !== undefined && containsNow(this._window, this._latest(row, now) - MINUTE);
    const bands: PlotBand[] = drawn
      .filter((_, i) => kinds[i] === 'band')
      .map((row) => ({
        key: row.key,
        color: this._view(row).color,
        faded: this._faded.has(row.key),
        spans: this._data
          ? timelineSegments(this._series(row), axis.start, until, pixel).filter((segment) => isOnState(row, segment.state))
          : [],
      }));

    const stripRows = drawn.filter((_, i) => kinds[i] === 'timeline');
    const strips: PlotTimelineRow[] = stripRows.map((row) => ({
      key: row.key,
      name: row.showName ? this._view(row).name : '',
      faded: this._faded.has(row.key),
      segments: this._data
        ? timelineSegments(this._series(row), axis.start, until, pixel).map((segment) => ({
            ...segment,
            color: this._stateColor(row, segment.state),
            label: this._stateLabel(row, segment.state),
            // A part cut off by the start or a past end of the axis has no known length.
            duration:
              config.timeline.durations && segment.start > Math.max(axis.start, this._series(row).t[0]) && (segment.end < until || reachesNow(row))
                ? this._l.durationName(segment.end - segment.start)
                : undefined,
          }))
        : [],
    }));

    const length = w.end - w.start;
    const dateOnly = this._data?.resolution === 'day' || this._data?.resolution === 'week';
    return {
      window: w,
      axisStart: axis.start,
      axisEnd: axis.end,
      yPadding: config.yPadding,
      now,
      // The plot's edges are known only once ECharts lays it out, when the labels are placed.
      inPlot: (x: number, y: number) => chart.containPixel({ gridIndex: 0 }, [x, y]),
      series,
      bars,
      bands,
      references: config.referenceLines.map((line, i) => ({
        key: `__ref:${i}`,
        name: line.name,
        color: line.color ?? theme.secondaryText,
        lineStyle: line.lineStyle,
        value: line.value,
        // A scale no entity uses, or none named, is the first one.
        axisIndex: Math.max(0, ids.indexOf(line.yAxis ?? '')),
      })),
      timeline: strips.length
        ? { rows: strips, rowHeight: config.timeline.rowHeight, names: stripNames(config.timeline.names, stripRows), labels: config.timeline.labels, inset: this._inset }
        : undefined,
      hasMain: kinds.some((kind) => kind !== 'timeline'),
      axes,
      theme,
      fadedOpacity: config.fadedOpacity,
      fadeRescale: config.fadeRescale,
      focus: this._focus,
      animation: this._animate() && !this._preview,
      showNowLine: config.showNowLine,
      xAxis: config.xAxis,
      // Unset, the units show once two scales carry one: the numbers alone no longer say which is which.
      yAxis: { ...config.yAxis, units: config.yAxis.units ?? axes.filter((a) => a.show && a.unit).length >= 2 },
      splitNumber: Math.max(2, Math.round(width / 110)),
      cornerRadius: config.cornerRadius,
      axisTime: (ms) => this._times.axisLabel(ms, length),
      cursorTime: (ms) => this._times.cursorLabel(ms, length, dateOnly),
      axisNumber: (value) => this._numbers.compact(value),
    };
  }

  /**
   * Stacked areas need every line to have a point at the same times. Each
   * line's held value is read at the union of their (thinned) timestamps, with
   * an extra time just before each long pause so a held value stays flat.
   */
  private _alignStack(
    series: PlotSeries[],
    rows: EntityConfig[],
    w: TimeWindow,
    columns: number,
    until: number,
  ): PlotSeries[] {
    const pixel = (w.end - w.start) / columns;
    const sources = rows.map((row) => this._lineSeries(row));
    const averages = rows.map((row) => this._averaged(row));
    const times = new Set<number>();
    for (const source of sources) for (const time of decimate(source, w.start, w.end, columns).t) times.add(time);
    if (until > w.start) times.add(until);
    const sorted = [...times].sort((a, b) => a - b);
    const union: number[] = [];
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0 && sorted[i] - sorted[i - 1] > 2 * pixel) union.push(sorted[i] - pixel);
      union.push(sorted[i]);
    }
    return series.map((line, k) => {
      const v = union.map((time) => {
        if (time > until && !rows[k].attribute) return NaN;
        const average = averages[k];
        const value = average ? averageAt(this._series(rows[k]), average, time) : valueAt(sources[k], time);
        return Number.isNaN(value) ? 0 : value;
      });
      return { ...line, data: { t: union, v } };
    });
  }

  /** The heatmap shows the first entity that is not faded, hour by hour. */
  private _heatRow(): EntityConfig | undefined {
    const rows = (this._config?.entities ?? []).filter((row) => !row.attribute && !row.ratio && row.showInChart);
    return rows.find((row) => !this._faded.has(row.key)) ?? rows[0];
  }

  /** The entity with states the heatmap shows, if it shows one. */
  private _isHeatStates(row: EntityConfig): boolean {
    return this._config?.chartType === 'heatmap' && this._heatRow()?.key === row.key && isStateKind(this._kind(row));
  }

  private _heatCells(): HeatCell[] {
    const row = this._heatRow();
    if (row && isStateKind(this._kind(row))) return this._stateHeat(row).cells;
    const buckets = row ? this._buckets(row) : undefined;
    if (!buckets) return [];
    return this._heatHours(buckets).map(({ day, dayEnd, hour, value }) => ({ day, dayEnd, hour, value }));
  }

  /** A row's hours as heatmap cells, worked out once per loaded data. */
  private _heatHours(buckets: RowBuckets): HeatHour[] {
    let hours = this._heatHoursMemo.get(buckets);
    if (!hours) {
      hours = heatHours(buckets);
      this._heatHoursMemo.set(buckets, hours);
    }
    return hours;
  }

  /**
   * A row's value at `time` on a heatmap: its cell's mean, or a meter's rise
   * over the cell, which covers 2 hours where clocks went back.
   */
  private _heatValueAt(row: EntityConfig, time: number): { value: number; hours: number } | undefined {
    if (this._config?.chartType !== 'heatmap') return undefined;
    const buckets = this._usesBuckets(row) ? this._buckets(row) : undefined;
    if (!buckets) return undefined;
    const cell = heatHourAt(this._heatHours(buckets), time);
    return cell ? { value: cell.total ?? cell.value, hours: cell.hours } : { value: NaN, hours: 1 };
  }

  /** Each hour of an entity with states, in the colour of the state that held longest in it. */
  private _stateHeat(row: EntityConfig): StateHeat {
    const w = this._preview ?? this._window;
    const now = Date.now();
    // The hour in progress grows, so the cells are worked out again each minute.
    const key = `${this._version}|${row.key}|${w?.start}|${w?.end}|${Math.floor(now / MINUTE)}|${this._dark}`;
    if (this._stateHeatMemo?.key === key) return this._stateHeatMemo;
    const heat: StateHeat = { key, periods: [], cells: [], states: [] };
    const until = w ? Math.min(w.end, now) : 0;
    if (w && until > w.start) {
      heat.periods = mergeHourPeriods(periodStates(this._series(row), periodEdges(w.start, until, 'hour', this._weekStart), until));
      const hours = new Map<string, number>();
      for (const period of heat.periods) {
        const state = mainState(period.durations);
        if (state === undefined) continue;
        hours.set(state, (hours.get(state) ?? 0) + 1);
        const day = startOfUnit(period.start, 'day', this._weekStart);
        heat.cells.push({
          day,
          dayEnd: addUnits(day, 'day', 1),
          hour: new Date(period.start).getHours(),
          value: period.durations.get(state) ?? 0,
          state,
          color: this._stateColor(row, state),
        });
      }
      heat.states = [...hours].sort((a, b) => b[1] - a[1]).map(([state]) => state);
    }
    this._stateHeatMemo = heat;
    return heat;
  }

  /** The hour containing `time` on a heatmap of states, with the state that held longest in it. */
  private _heatHour(row: EntityConfig, time: number): { period?: HeatPeriod; state?: string } {
    const period = heatHourAt(this._stateHeat(row).periods, time);
    return { period, state: period && mainState(period.durations) };
  }

  /** The hour under the cursor on a heatmap of states: the state that held longest, then the time in each state. */
  private _heatHourReading(row: EntityConfig, time: number): Reading {
    const { period, state } = this._heatHour(row, time);
    if (!period || state === undefined) return { text: '-', numeric: false };
    const parts = [...period.durations]
      .sort((a, b) => b[1] - a[1])
      .map(([item, ms], i) => (i === 0 ? this._minutes(ms) : `${this._stateLabel(row, item)} ${this._minutes(ms)}`));
    if (period.hours > 1) parts.push(`${period.hours} hours`);
    return { text: this._stateLabel(row, state), unit: parts.join(' · '), numeric: false, color: this._stateTextColor(row, state) };
  }

  private _minutes(ms: number): string {
    return ms < MINUTE ? '<1 min' : `${this._numbers.format(Math.round(ms / MINUTE), 0)} min`;
  }

  /** The states of a heatmap of states, for its colour key. */
  private _heatKey(): HeatKeyItem[] | undefined {
    if (this._config?.chartType !== 'heatmap') return undefined;
    const row = this._heatRow();
    if (!row || !isStateKind(this._kind(row))) return undefined;
    const { states } = this._stateHeat(row);
    if (!states.length) return undefined;
    return states.map((state) => ({ label: this._stateLabel(row, state), color: this._stateColor(row, state) }));
  }

  private _heatmapOption(chart: EChartsType, config: CardConfig, w: TimeWindow, theme: Theme): Record<string, unknown> {
    const row = this._heatRow();
    const width = chart.getWidth() || this._chartWidth || 600;
    const axis = this._axisFor(w);
    const length = w.end - w.start;
    return buildHeatmapOption({
      cells: this._heatCells(),
      color: row ? this._view(row).color : theme.primary,
      theme,
      axisStart: axis.start,
      axisEnd: axis.end,
      splitNumber: Math.max(2, Math.round(width / 110)),
      cornerRadius: config.cornerRadius,
      xAxis: config.xAxis,
      yAxis: config.yAxis,
      animation: this._animate() && !this._preview,
      axisTime: (ms) => this._times.axisLabel(ms, length),
      cursorTime: (ms) => this._times.cursorLabel(ms, length, true),
      hourLabel: (hour) => this._times.hourLabel(hour),
    });
  }

  /** One pie for the numbers' totals, and one per entity with states showing the time in each state. */
  private _pies(config: CardConfig): { pies: PlotPie[]; names: string[] } {
    const pies: PlotPie[] = [];
    const names: string[] = [];
    const numbers = this._pieRows();
    if (numbers.length) {
      pies.push({
        key: '__numbers',
        named: false,
        slices: numbers.map((item) => ({ name: this._view(item.row).name, value: item.drawn, color: this._view(item.row).color })),
      });
      names.push('');
    }
    const w = this._window;
    if (!w || !this._data) return { pies, names };
    const until = Math.min(w.end, Date.now());
    for (const row of config.entities) {
      if (!isStateKind(this._kind(row)) || !row.showInChart || this._faded.has(row.key)) continue;
      const slices = [...stateDurations(this._series(row), w.start, until)]
        .filter(([state]) => !isMissingState(state))
        .map(([state, time]) => ({ name: this._stateLabel(row, state), value: time / HOUR, color: this._stateColor(row, state) ?? '' }));
      if (!slices.length) continue;
      pies.push({ key: row.key, named: true, slices });
      names.push(this._view(row).name);
    }
    return { pies, names };
  }

  private _drawPie(chart: EChartsType, config: CardConfig, theme: Theme): void {
    const { pies, names } = this._pies(config);
    chart.setOption(
      buildPieOption({
        pies,
        donut: config.chartType === 'donut',
        theme,
        animation: this._animate(),
        hover: !config.lightweight,
        width: chart.getWidth() || this._chartWidth || 600,
        height: chart.getHeight() || config.height,
        cornerRadius: config.cornerRadius,
      }),
      { notMerge: true },
    );
    const labelled = names.filter(Boolean).length > 0 && pies.length > 1;
    this._setOverlays(
      [],
      labelled ? names.map((text, i) => ({ text, x: pieCentre(i, pies.length) * 100 })) : [],
      config.chartType === 'donut' ? this._donutTotal(chart, config, pies.length) : undefined,
    );
  }

  /** The numbers' total for the hole of the first donut, when they are meters in one unit (kWh and Wh alike). */
  private _donutTotal(chart: EChartsType, config: CardConfig, count: number): ChartExplorerCard['_pieTotal'] {
    const rows = this._pieRows();
    const width = chart.getWidth() || this._chartWidth || 600;
    const height = chart.getHeight() || config.height;
    const shown = donutTotal(
      rows.map((item) => ({ meter: this._buckets(item.row)?.meanType === false, unit: this._view(item.row).unit, drawn: item.drawn })),
      width,
      height,
      count,
    );
    if (!shown) return undefined;
    return {
      text: this._numbers.format(shown.total, this._view(rows[0].row).decimals),
      unit: shown.unit,
      x: pieCentre(0, count) * 100,
      y: count > 1 ? 54 : 50,
      size: Math.round(Math.min(24, shown.hole * 0.42)),
    };
  }

  /** The drawn time axis: the window plus the space set before and after it. */
  private _axisFor(w: TimeWindow): TimeWindow {
    const length = w.end - w.start;
    const room = (space?: { percent?: number; ms?: number }) =>
      space ? (space.ms ?? ((space.percent ?? 0) / 100) * length) : 0;
    const pad = this._config?.xPadding;
    return { start: w.start - room(pad?.left), end: w.end + room(pad?.right) };
  }

  /** One y-axis per unit: the first on the left, the second on the right, others unlabelled. */
  /**
   * One scale per unit, the first on the left and the second on the right. Units
   * of one family, such as W and kW, share a scale in the first one's unit; the
   * others are converted for drawing (`factorOf`), and their values keep their own unit.
   */
  private _axes(config: CardConfig): { axes: PlotAxis[]; ids: string[]; axisOf: Map<string, number>; factorOf: Map<string, number> } {
    const ids: string[] = [];
    const axisUnits: string[] = [];
    const withBars: boolean[] = [];
    const units: string[] = [];
    const axisOf = new Map<string, number>();
    const factorOf = new Map<string, number>();
    for (const row of config.entities) {
      // An entity shown only in the values row adds no scale.
      if (!row.showInChart) continue;
      const kind = this._kind(row);
      if (kind !== 'line' && kind !== 'bar') continue;
      const unit = this._view(row).unit;
      const id = row.yAxis || scaleId(unit, units);
      let index = ids.indexOf(id);
      if (index < 0) {
        index = ids.push(id) - 1;
        axisUnits.push(unit);
        withBars.push(false);
      }
      if (kind === 'bar') withBars[index] = true;
      axisOf.set(row.key, index);
      factorOf.set(row.key, unitFactor(unit, axisUnits[index]));
    }
    if (!ids.length) {
      ids.push('left');
      axisUnits.push('');
      withBars.push(false);
    }
    const sides = scaleSides(ids, (id) => config.yAxes[id]?.side);
    const axes = ids.map((id, i) => ({
      position: sides[i] === 'right' ? ('right' as const) : ('left' as const),
      show: sides[i] !== 'none',
      unit: axisUnits[i],
      min: config.yAxes[id]?.min,
      max: config.yAxes[id]?.max,
      zero: withBars[i],
      log: config.yAxes[id]?.scale === 'log',
    }));
    return { axes, ids, axisOf, factorOf };
  }

  /** A row's value at `ms`, as the tooltip writes it. */
  private _textAt(view: RowView, ms: number): string {
    const { row } = view;
    if (this._isHeatStates(row)) {
      const reading = this._heatHourReading(row, ms);
      return reading.unit ? `${reading.text} ${reading.unit}` : reading.text;
    }
    if (isStateKind(this._kind(row))) {
      const state = ms > this._latest(row) ? undefined : stateAt(this._series(row), ms);
      return state === undefined ? '-' : this._stateLabel(row, state);
    }
    const buckets = this._usesBuckets(row) ? this._buckets(row) : undefined;
    const heat = this._heatValueAt(row, ms);
    const value = heat
      ? heat.value
      : this._attributeList(row)
        ? listValueAt(this._attribute(row), ms)
        : buckets
          ? bucketAt(buckets, ms)
          : ms > this._latest(row)
            ? NaN
            : this._lineValue(row, ms);
    if (!Number.isFinite(value)) return '-';
    const number = this._numbers.format(value, view.decimals);
    const text = view.unit && view.row.showUnit ? `${number} ${view.unit}` : number;
    // The hour repeated when clocks go back is one heatmap cell over two hours.
    return heat && heat.hours > 1 ? `${text} · ${heat.hours} hours` : text;
  }

  /** Whether state times and totals show for this row in the values row or the tooltip. */
  private _timesShown(row: EntityConfig, where: 'values' | 'tooltip'): boolean {
    const config = this._config;
    if (!config || !row.showStateTimes || !isStateKind(this._kind(row))) return false;
    const type = config.chartType;
    const placement = config.stateTimes.placement;
    return type !== 'pie' && type !== 'donut' && type !== 'heatmap' && (placement === 'values_and_tooltip' || placement === where);
  }

  /** With state_times, the stretch of the state at `ms`, or of the current state without `ms`. */
  private _stretchText(row: EntityConfig, ms: number | undefined, where: 'values' | 'tooltip'): string | undefined {
    const show = this._config?.stateTimes.show;
    if (show === undefined || show === 'off' || !this._timesShown(row, where)) return undefined;
    const now = Date.now();
    const live = this._hass?.states[row.entity];
    // Home Assistant knows when the current state began, also when that is before the loaded data.
    const since = live && !row.timeShift && !row.attribute ? Date.parse(live.last_changed) : NaN;
    const latest = this._latest(row, now);
    // A rolling window's end moves once a minute, so that minute counts as the present.
    const reachesNow = this._window !== undefined && containsNow(this._window, latest - MINUTE);
    // The current state: from the loaded data, as drawn, when the window reaches the present.
    if (ms === undefined && reachesNow) ms = latest;
    const length = this._window ? this._window.end - this._window.start : Infinity;
    const day = ms ?? now;
    const time = (at: number) => this._times.momentLabel(at, day, length);
    if (ms === undefined) {
      if (!Number.isFinite(since)) return undefined;
      return this._l.stretchLabel(show, { start: time(since), end: '', length: now - since, startOpen: false, endOpen: false, ongoing: true });
    }
    const series = this._series(row);
    const stretch = stretchAt(series, ms);
    if (!stretch) return undefined;
    const ongoing = stretch.end === undefined && reachesNow;
    const known = ongoing && stretch.first && live?.state === stateAt(series, ms) && since <= stretch.start;
    const start = known ? since : stretch.start;
    const end = stretch.end ?? (ongoing ? latest : Math.min(this._window?.end ?? latest, latest));
    return this._l.stretchLabel(show, {
      start: time(start),
      end: time(end),
      length: end - start,
      startOpen: stretch.first && !known,
      endOpen: stretch.end === undefined && !ongoing,
      ongoing,
    });
  }

  /**
   * With state_totals, the time in the window spent in the state at `ms` (the
   * current state without it), in a band's shaded states, or in the entity's total_states.
   */
  private _totalText(row: EntityConfig, ms: number | undefined, where: 'values' | 'tooltip'): string | undefined {
    const totals = this._config?.stateTimes.totals;
    if (totals === undefined || totals === 'off' || !this._timesShown(row, where) || !this._window || !this._data) return undefined;
    const series = this._series(row);
    const latest = this._latest(row, Date.now());
    const chosen = row.totalStates;
    const band = !chosen && this._kind(row) === 'band';
    const state = chosen || band ? undefined : stateAt(series, Math.min(ms ?? latest, latest));
    if (!chosen && !band && state === undefined) return undefined;
    const match = chosen ? (s: string) => chosen.includes(s) : band ? (s: string) => isOnState(row, s) : (s: string) => s === state;
    // Whole seconds, so pointer moves over a live window reuse the sum.
    const end = Math.floor(Math.min(this._window.end, latest) / 1000) * 1000;
    const key = `${this._window.start}|${end}|${series.t.length}|${chosen ? `in:${JSON.stringify(chosen)}` : band ? 'band' : `is:${state}`}`;
    let cache = this._totals.get(series);
    if (!cache || cache.size > 50) this._totals.set(series, (cache = new Map()));
    let total = cache.get(key);
    if (!total) cache.set(key, (total = stateTotal(series, this._window.start, end, match)));
    const names = chosen ?? (band ? total.seen : []);
    return this._l.totalLabel(total.time, totals === 'time_count' ? total.count : undefined, names.map((s) => this._stateLabel(row, s)).join(', ') || undefined);
  }

  /** The tooltip's colour key: the state's colour for timelines and bands, otherwise the entity colour. */
  private _keyColor(view: RowView, ms: number): string {
    if (!isStateKind(this._kind(view.row))) return view.color;
    const state = this._isHeatStates(view.row) ? this._heatHour(view.row, ms).state : stateAt(this._series(view.row), ms);
    return (state && this._stateColor(view.row, state)) ?? 'transparent';
  }

  private _hasVisibleData(): boolean {
    const w = this._window;
    const config = this._config;
    if (!w || !config) return false;
    if (config.chartType === 'pie' || config.chartType === 'donut') return this._pies(config).pies.length > 0;
    if (config.chartType === 'heatmap') return this._heatCells().length > 0;
    return config.entities.some((row) => {
      if (!row.showInChart) return false;
      if (this._usesBuckets(row)) return this._buckets(row)?.v.some((value) => Number.isFinite(value)) ?? false;
      const series = this._series(row);
      const i = indexAtOrBefore(series.t, w.end);
      if (i < 0) return false;
      const present = series.s ? !isMissingState(series.s[i]) : !Number.isNaN(series.v[i]);
      return series.t[i] >= w.start || (present && w.start <= Date.now());
    });
  }

  /** The heatmap's colour key: lowest and highest value with their colours. */
  private _heatScale(config: CardConfig, theme: Theme): HeatScale | undefined {
    if (config.chartType !== 'heatmap') return undefined;
    const row = this._heatRow();
    if (!row || isStateKind(this._kind(row))) return undefined;
    const cells = this._heatCells();
    if (!cells.length) return undefined;
    const view = this._view(row);
    const { min, max } = valueRange(cells);
    const unit = view.unit ? ` ${view.unit}` : '';
    return {
      min: `${this._numbers.format(min, view.decimals)}${unit}`,
      max: `${this._numbers.format(max, view.decimals)}${unit}`,
      from: heatColor(0, view.color, theme.background),
      to: heatColor(1, view.color, theme.background),
    };
  }

  /** Height of the chart canvas: the plot, plus the timeline strips under it. */
  private _chartHeight(config: CardConfig): number {
    if (!this._isTimeChart()) return config.height;
    const rows = config.entities.filter((row) => row.showInChart);
    const kinds = rows.map((row) => this._kind(row));
    const stripRows = rows.filter((_, i) => kinds[i] === 'timeline');
    if (!stripRows.length) return config.height;
    const stripHeight = timelineHeight(stripRows.length, config.timeline.rowHeight, stripNames(config.timeline.names, stripRows));
    const hasMain = kinds.some((kind) => kind !== 'timeline');
    return hasMain ? config.height + stripHeight + 6 : stripHeight + timeLabelHeight(config.xAxis) + 8;
  }

  private _onResize(entries: ResizeObserverEntry[]): void {
    for (const entry of entries) {
      if ((entry.target as HTMLElement).classList.contains('chart')) {
        this._chart?.resize();
        this._effects?.stop(true);
        // A height change moves the y-axis without a full draw, and the color_thresholds gradient is in pixels.
        if (this._chart && this._drawn) this._applyThresholds(this._chart, this._drawn);
        const width = entry.contentRect.width;
        if (Math.abs(width - this._chartWidth) > this._chartWidth * 0.1) {
          this._chartWidth = width;
          // On the next frame, as the toolbar check below: a draw that moves the unit labels starts a render, and that render may change the toolbar's height.
          requestAnimationFrame(() => this._requestDraw(true));
        }
      } else {
        // On the next frame: a toolbar that changes height inside the observer's own pass makes the browser report a ResizeObserver loop.
        requestAnimationFrame(() => this._checkToolbar());
      }
    }
  }

  /**
   * Keeps the toolbar on one row. When it does not fit, the label first goes
   * onto two lines, then the menu button names the window briefly ("24h"
   * instead of "Past 24 hours"), then the reset button goes and the label takes
   * the room left. Each step remembers the width it needed, to step back. If
   * that room is under 9 em or cuts a date, the label moves to a row of its
   * own under the buttons instead.
   */
  private _checkToolbar(): void {
    const bar = this.renderRoot.querySelector<HTMLElement>('.toolbar');
    if (!bar || !bar.clientWidth) return;
    const available = bar.clientWidth;
    if (bar.scrollWidth > available + 1 && this._toolbarLevel < 3) {
      this._levelWidths[this._toolbarLevel] = bar.scrollWidth;
      this._toolbarLevel++;
      this.requestUpdate();
    } else if (this._toolbarLevel === 3 && this._labelShortBy(bar) > 0) {
      this._levelWidths[3] = available + this._labelShortBy(bar);
      this._toolbarLevel = 4;
      this.requestUpdate();
    } else if (
      this._toolbarLevel > 0 &&
      available >= (this._levelWidths[this._toolbarLevel - 1] ?? Number.POSITIVE_INFINITY)
    ) {
      this._toolbarLevel--;
      this.requestUpdate();
    }
  }

  /** How many pixels the label lacks to reach 9 em and to show its longest date whole. */
  private _labelShortBy(bar: HTMLElement): number {
    const label = bar.querySelector<HTMLElement>('.label');
    if (!label) return 0;
    const cut = Math.max(0, ...[...label.children].map((line) => line.scrollWidth - line.clientWidth));
    return Math.max(9 * parseFloat(getComputedStyle(label).fontSize) - label.clientWidth, cut);
  }

  // ---- Visibility and the minute clock ----

  private _onVisibility = (): void => {
    if (document.visibilityState === 'visible') this._resume();
    else this._hiddenSince ??= Date.now();
  };

  private _setOnScreen(visible: boolean): void {
    if (visible === this._onScreen) return;
    this._onScreen = visible;
    if (visible) this._resume();
    else this._hiddenSince ??= Date.now();
  }

  private _resume(): void {
    if (!this._canDraw()) return;
    const hiddenFor = this._hiddenSince === undefined ? 0 : Date.now() - this._hiddenSince;
    this._hiddenSince = undefined;
    const now = Date.now();
    const spec = this._spec;
    // Decide on the window the tick moves to, and reload before the tick, whose period refresh the reload would drop.
    const w = spec && slides(spec) ? resolveWindow(spec, now, this._weekStart) : this._window;
    const reload = hiddenFor > 5 * MINUTE && w !== undefined && containsNow(w, now - MINUTE);
    if (reload) this._scheduleLoad(0, true);
    this._tick();
    if (!reload && this._dirty) this._requestDraw(true);
  }

  private _startMinuteTimer(): void {
    this._stopMinuteTimer();
    this._minuteAlign = window.setTimeout(
      () => {
        this._tick();
        this._minuteTimer = window.setInterval(() => this._tick(), MINUTE);
      },
      MINUTE - (Date.now() % MINUTE) + 50,
    );
  }

  private _stopMinuteTimer(): void {
    clearTimeout(this._minuteAlign);
    clearInterval(this._minuteTimer);
  }

  /** Once a minute: rolling windows and spans slide, a new day starts "today", the now line moves. */
  private _tick(): void {
    const spec = this._spec;
    const w = this._window;
    if (!spec || !w || !this._config || !this._hass) return;
    const now = Date.now();
    if (slides(spec)) {
      this._window = resolveWindow(spec, now, this._weekStart);
      if (this._data && !this._loading) {
        // A moving average needs its span before the window's left edge, so that much stays.
        const keep = this._window.start - this._early(this._config.entities).span;
        for (const entity of this._data.entities.values()) trimBefore(entity.raw, keep);
        for (const series of this._data.attributes?.values() ?? []) trimBefore(series, keep);
        this._version++;
      }
      this._refreshPeriods(now);
      this.requestUpdate();
      this._requestDraw();
      return;
    }
    if (followsCalendar(spec) && resolveWindow(spec, now, this._weekStart).start !== w.start) {
      this._applySpec(spec, true, 0);
      return;
    }
    if (containsNow(w, now)) {
      this._refreshPeriods(now);
      this._requestDraw();
    }
  }

  /** Bars, pies and heatmaps reload the period in progress every few minutes. */
  private _refreshPeriods(now: number): void {
    // Not while unseen: _resume calls _tick when the card shows again, and the refresh runs then if due.
    if (!this._canDraw()) return;
    const data = this._data;
    if (!data?.buckets) return;
    const every = this._config?.lightweight ? 5 * MINUTE : MINUTE;
    if (now - data.loadedAt >= every) this._refresh();
  }

  // ---- Export ----

  private _exportCsv = async (): Promise<void> => {
    this._closeMenu();
    const config = this._config;
    const w = this._window;
    if (!config || !w || !this._data) return;
    try {
      const text = this._csvText(config, w);
      await saveFile(new Blob([text], { type: 'text/csv;charset=utf-8' }), exportFileName(config.title, w, 'csv'));
    } catch (err) {
      console.error('chart-explorer-card: CSV export failed', err);
      debugError('CSV export', err);
      this._notice = `${this._l.t('export_failed')} ${errorText(err)}`;
      this.requestUpdate();
    }
  };

  /**
   * What is shown, as CSV: lines and states as their recorded points, bars and
   * heatmap cells one row per period, a pie one row per slice.
   */
  private _csvText(config: CardConfig, w: TimeWindow): string {
    const header = (view: RowView, unit = true) => (unit && view.unit ? `${view.name} (${view.unit})` : view.name);
    if (config.chartType === 'pie' || config.chartType === 'donut') {
      const slices: CsvSlice[] = this._pieRows().map((item) => {
        const view = this._view(item.row);
        return { name: view.name, value: item.value, unit: view.unit, share: item.share };
      });
      const until = Math.min(w.end, Date.now());
      for (const row of config.entities) {
        if (!isStateKind(this._kind(row)) || !row.showInChart || this._faded.has(row.key)) continue;
        const durations = [...stateDurations(this._series(row), w.start, until)].filter(([state]) => !isMissingState(state));
        const total = durations.reduce((sum, [, time]) => sum + time, 0);
        for (const [state, time] of durations) {
          slices.push({
            name: `${this._view(row).name}: ${this._stateLabel(row, state)}`,
            value: Math.round((time / HOUR) * 1000) / 1000,
            unit: 'h',
            share: (time / total) * 100,
          });
        }
      }
      return buildPieCsv(slices, config.csv);
    }
    const heatRow = config.chartType === 'heatmap' ? this._heatRow() : undefined;
    if (heatRow && isStateKind(this._kind(heatRow))) return this._stateHeatCsv(config, heatRow);
    const now = Date.now();
    let start = w.start;
    let end = w.end <= now && w.end > now - MINUTE ? now + 1 : w.end;
    const rows =
      config.chartType === 'heatmap'
        ? [this._heatRow()].filter((row): row is EntityConfig => Boolean(row))
        : config.entities.filter((row) => row.showInChart && !row.before && !this._faded.has(row.key));
    const columns: CsvColumn[] = rows.map((row): CsvColumn => {
      const view = this._view(row);
      if (row.attribute) {
        const list = this._attribute(row);
        return { header: header(view), t: list.t, v: list.v };
      }
      const buckets = this._usesBuckets(row) ? this._buckets(row) : undefined;
      if (buckets) {
        // Whole periods, including the parts before the window starts and after it ends.
        if (buckets.t.length) {
          start = Math.min(start, buckets.t[0]);
          end = Math.max(end, buckets.end[buckets.end.length - 1]);
        }
        return { header: header(view), t: buckets.t, v: buckets.v };
      }
      const series = this._series(row);
      if (isStateKind(this._kind(row))) return { header: header(view, false), t: series.t, v: series.v, s: series.s };
      return { header: header(view), t: series.t, v: series.v };
    });
    return buildCsv(columns, start, end, config.csv);
  }

  /** A heatmap of states, one row per hour: the state that held longest, then the minutes in each state. */
  private _stateHeatCsv(config: CardConfig, row: EntityConfig): string {
    const { periods } = this._stateHeat(row);
    const name = this._view(row).name;
    const t = periods.map((period) => period.start);
    const totals = new Map<string, number>();
    for (const period of periods) {
      for (const [state, time] of period.durations) totals.set(state, (totals.get(state) ?? 0) + time);
    }
    const columns: CsvColumn[] = [
      { header: name, t, v: [], s: periods.map((period) => this._stateLabel(row, mainState(period.durations) ?? '')) },
      ...[...totals]
        .sort((a, b) => b[1] - a[1])
        .map(([state]) => ({
          header: `${name}: ${this._stateLabel(row, state)} (min)`,
          t,
          v: periods.map((period) => Math.round(((period.durations.get(state) ?? 0) / MINUTE) * 10) / 10),
        })),
    ];
    const last = periods[periods.length - 1];
    return buildCsv(columns, t[0] ?? 0, last ? last.end : 0, config.csv);
  }

  private _exportPng = async (): Promise<void> => {
    this._closeMenu();
    const chart = this._chart;
    const config = this._config;
    const w = this._window;
    const spec = this._spec;
    if (!chart || !config || !w || !spec) return;
    this._setFocus(undefined); // a dimmed line must not reach the file
    this._draw();
    const theme = this._theme ?? readTheme(this, this._dark);
    try {
      const blob = await chartPng(chart, {
        title: config.title,
        range: this._times.rangeLabel(w, labelEndIsInclusive(spec), Date.now()),
        legend: [
          ...config.entities.map((row) => {
            const view = this._view(row);
            return { name: view.name, color: view.color, faded: this._faded.has(row.key) };
          }),
          ...(this._heatKey() ?? []).map((item) => ({ name: item.label, color: item.color ?? '', faded: false, square: true })),
        ],
        theme,
        fadedOpacity: config.fadedOpacity,
        units: this._unitLabels,
        unitSize: config.yAxis.labelSize,
        total: this._pieTotal && {
          text: this._pieTotal.text,
          unit: this._pieTotal.unit,
          label: this._l.t('total'),
          x: (this._pieTotal.x / 100) * chart.getWidth(),
          y: (this._pieTotal.y / 100) * chart.getHeight(),
          size: this._pieTotal.size,
        },
        scale: this._heatScale(config, theme),
      });
      await saveFile(blob, exportFileName(config.title, w, 'png'));
    } catch (err) {
      console.error('chart-explorer-card: PNG export failed', err);
      debugError('PNG export', err);
      this._notice = `${this._l.t('export_failed')} ${errorText(err)}`;
      this.requestUpdate();
    }
  };

  // ---- Rendering ----

  protected override render() {
    const config = this._config;
    if (!config) return nothing;
    const bottom = config.toolbarPosition === 'bottom';
    const show = config.toolbar;
    const anyControl =
      show.arrows || show.now || show.reset || show.presets || show.download || config.showRangeLabel;
    const toolbar = anyControl && config.toolbarPosition !== 'off' ? this._renderToolbar(config) : nothing;
    const values = this._renderValues(config);
    const below = config.valuesPlacement === 'below';
    return html`
      <ha-card
        class=${[bottom ? 'bottom' : '', this._dark ? 'dark' : '', this._animate() ? 'animate' : ''].join(' ').trim()}
        style=${`--chart-height:${this._chartHeight(config)}px`}
      >
        ${config.title ? html`<div class="title">${config.title}</div>` : nothing}
        ${this._notice ? html`<div class="notice" role="alert">${this._notice}</div>` : nothing}
        ${bottom ? nothing : toolbar} ${below ? nothing : values}
        <div class="chart-wrap drag-${config.dragAction}">
          ${this._loading || this._gestureLoading
            ? html`<div class="loading-bar" role="progressbar" aria-label=${this._l.t('loading')}></div>`
            : nothing}
          <canvas class="effects" aria-hidden="true"></canvas>
          <div class="chart ${this._loading && this._data ? 'dim' : ''}" role="img" aria-label=${this._chartLabel(config)}></div>
          <div class="selection"></div>
          ${this._effectsNote
            ? html`<div class="effects-note" role="status" @pointerdown=${(event: Event) => event.stopPropagation()}>
                <span>${this._l.t('effects_note')}</span>
                <button @click=${() => this._answerEffects('on')}>${this._l.t('effects_keep')}</button>
                <button @click=${() => this._answerEffects('off')}>${this._l.t('effects_turn_off')}</button>
              </div>`
            : nothing}
          ${this._unitLabels.map(
            (unit) => html`<span
              class="axis-unit"
              style=${`left:${unit.x}px;font-size:${config.yAxis.labelSize}px`}
              >${unit.text}</span
            >`,
          )}
          ${this._pieNames.map(
            (name) => html`<span class="pie-name" style=${`left:${name.x}%`}>${name.text}</span>`,
          )}
          ${this._pieTotal
            ? html`<div
                class="pie-total"
                style=${`left:${this._pieTotal.x}%;top:${this._pieTotal.y}%;--total-size:${this._pieTotal.size}px`}
              >
                <b>${this._pieTotal.text}<small>${this._pieTotal.unit}</small></b><span>${this._l.t('total')}</span>
              </div>`
            : nothing}
          ${this._renderTooltip(config)} ${this._renderMessage()}
        </div>
        ${this._renderHeatScale(config)}
        ${below ? values : nothing} ${bottom ? toolbar : nothing}
      </ha-card>
    `;
  }

  /** A setting's colour as the browser reads it: var() resolved, undefined when it is not a colour. */
  private _resolveColor(value: string | undefined): string | undefined {
    if (!value || !CSS.supports('color', value)) return undefined;
    this.style.setProperty('--cec-probe', value);
    return getComputedStyle(this).getPropertyValue('--cec-probe').trim() || undefined;
  }

  /** toolbar_color on the toolbar alone. */
  private _toolbarStyle(config: CardConfig): string {
    const parts: string[] = [];
    const toolbarColor = this._resolveColor(config.toolbarColor);
    if (config.toolbarBackground && toolbarColor) {
      const theme = this._theme ?? readTheme(this, this._dark);
      const ink = inkOn(toolbarColor, theme.text, theme.background);
      parts.push(`background:${toolbarColor}`, `--primary-text-color:${ink}`, `--cec-hover:${withAlpha(ink, 0.12)}`);
    }
    return parts.join(';');
  }

  /** Text alternative for the canvas: title, range and the names the values row shows. */
  private _chartLabel(config: CardConfig): string {
    const shown = this._preview ?? this._window;
    const inclusive = !this._preview && this._spec ? labelEndIsInclusive(this._spec) : false;
    const [from, to] = shown ? this._times.rangeParts(shown, inclusive, Date.now()) : ['', ''];
    const names = config.entities.filter((row) => row.showInHeader).map((row) => this._view(row).name);
    return [config.title, from && `${from} - ${to}`, names.join(', ')].filter(Boolean).join('. ');
  }

  private _renderToolbar(config: CardConfig) {
    const spec = this._spec;
    const w = this._window;
    // While a drag or pinch is under way the label follows it.
    const shown = this._preview ?? w;
    const inclusive = !this._preview && spec ? labelEndIsInclusive(spec) : false;
    const [from, to] = shown ? this._times.rangeParts(shown, inclusive, Date.now()) : ['', ''];
    const level = this._toolbarLevel;
    const show = config.toolbar;
    // The reset button gives way before the dates are cut short.
    const reset = show.reset && level < 3;
    // The menu holds the quick ranges and the entries, which may list lengths and presets alike;
    // its button names the window picked from either.
    const activeMenuItem = [...(show.quickRanges ? config.quickRanges : []), ...config.presets].find((item) =>
      this._isActive(item),
    );
    const activePreset = spec ? presetOf(spec) : undefined;
    const itemName = level >= 2 ? this._l.buttonLabel : this._l.menuLabel;
    const menuText = activeMenuItem ? itemName(activeMenuItem) : activePreset ? this._l.presetName(activePreset) : this._l.t('presets');
    const classes = `toolbar${level >= 1 ? ' stacked' : ''}${level === 3 ? ' shrink' : ''}${level >= 4 ? ' wrap' : ''}${config.toolbarBackground ? '' : ' no-track'}`;
    return html`
      <div class="toolbar-wrap">
        <div class=${classes} style=${this._toolbarStyle(config)}>
          ${show.arrows
            ? html`<button class="icon-button" title=${this._l.t('previous')} aria-label=${this._l.t('previous')} @click=${() => this._step(-1)}>
                ${icon('chevronLeft')}
              </button>`
            : nothing}
          ${show.now
            ? html`<button
                class="now ${w && containsNow(w, Date.now() - MINUTE) ? 'live' : ''}"
                title=${this._l.t('now_hint')}
                @click=${this._goNow}
              >
                ${this._l.t('now')}
              </button>`
            : nothing}
          ${show.arrows
            ? html`<button class="icon-button" title=${this._l.t('next')} aria-label=${this._l.t('next')} @click=${() => this._step(1)}>
                ${icon('chevronRight')}
              </button>`
            : nothing}
          ${reset
            ? html`<button
                class="icon-button"
                title=${this._l.t('reset_hint')}
                aria-label=${this._l.t('reset_hint')}
                aria-disabled=${this._atStart() ? 'true' : 'false'}
                @click=${this._resetWindow}
              >
                ${icon('restart')}
              </button>`
            : nothing}
          ${config.showRangeLabel
            ? html`<button class="label" data-pick="start" title=${this._l.t('edit_range')} @click=${() => this._toggleMenu('custom')}>
                <span>${from} -</span> <span>${to}</span>
              </button>`
            : html`<span class="label placeholder" aria-hidden="true"><span>${from} -</span> <span>${to}</span></span>`}
          ${show.presets
            ? html`<button
                class="with-icon ${activeMenuItem || activePreset ? 'active' : ''}"
                data-pick="toolbar-buttons"
                aria-expanded=${this._menu === 'presets' ? 'true' : 'false'}
                @click=${() => this._toggleMenu('presets')}
              >
                ${menuText}${icon('menuDown')}
              </button>`
            : nothing}
          ${show.download
            ? html`<button
                class="icon-button"
                data-pick="csv"
                title=${this._l.t('download')}
                aria-label=${this._l.t('download')}
                ?disabled=${!this._data}
                aria-expanded=${this._menu === 'export' ? 'true' : 'false'}
                @click=${() => this._toggleMenu('export')}
              >
                ${icon('download')}
              </button>`
            : nothing}
        </div>
        ${this._menu === 'presets' ? this._renderPresetMenu(config) : nothing}
        ${this._menu === 'export' ? this._renderExportMenu() : nothing}
        ${this._menu === 'custom' ? this._renderCustom() : nothing}
      </div>
    `;
  }

  /** A quick range at the top of the Presets menu, such as "24h". */
  private _renderButton(item: RangeItem) {
    const active = this._isActive(item);
    return html`<button
      class=${active ? 'active' : ''}
      aria-pressed=${active ? 'true' : 'false'}
      @click=${() => this._applySpec(rangeItemSpec(item), true)}
    >
      ${active ? icon('check') : nothing}${this._l.buttonLabel(item)}
    </button>`;
  }

  private _renderPresetMenu(config: CardConfig) {
    return html`
      <div class="menu">
        ${config.toolbar.quickRanges && config.quickRanges.length
          ? html`<div class="menu-top">
              <div class="section">${this._l.t('quick_ranges')}</div>
              <div class="chips" role="group" aria-label=${this._l.t('quick_ranges')}>${config.quickRanges.map((item) => this._renderButton(item))}</div>
            </div>`
          : nothing}
        <div class="menu-list" role="group" aria-label=${this._l.t('presets')}>
          ${config.presets.map(
            (item) => {
              const active = this._isActive(item);
              return html`<button
                aria-pressed=${active ? 'true' : 'false'}
                class=${active ? 'active' : ''}
                @click=${() => this._applySpec(rangeItemSpec(item), true)}
              >
                ${this._l.menuLabel(item)}${active ? icon('check') : nothing}
              </button>`;
            },
          )}
        </div>
        <div class="menu-bottom">
          <button @click=${() => this._toggleMenu('custom')}>${this._l.t('custom')}</button>
        </div>
      </div>
    `;
  }

  private _renderExportMenu() {
    return html`
      <div class="menu">
        <button @click=${this._exportCsv}>${this._l.t('download_csv')}</button>
        <button @click=${this._exportPng}>${this._l.t('download_png')}</button>
      </div>
    `;
  }

  private _renderCustom() {
    return html`
      <div class="popover" role="dialog" aria-label=${this._l.t('custom_range')}>
        <label>${this._l.t('from')}<input id="from" type="datetime-local" .value=${this._customFrom} /></label>
        <label>${this._l.t('to')}<input id="to" type="datetime-local" .value=${this._customTo} /></label>
        ${this._customError ? html`<div class="error">${this._customError}</div>` : nothing}
        <div class="actions">
          <button @click=${() => this._closeMenu()}>${this._l.t('cancel')}</button>
          <button class="active" @click=${this._applyCustom}>${this._l.t('apply')}</button>
        </div>
      </div>
    `;
  }

  private _renderValues(config: CardConfig) {
    const rows = config.entities.filter((row) => row.showInHeader);
    if (!rows.length) return nothing;
    return html`<div
      class="values pos-${config.valuePosition} color-${config.valuesColor} align-${config.valuesAlign} name-${config.nameAlign} ${config.valuesPlacement}"
      style=${`--value-size:${config.valueSize}px;--name-size:${config.nameSize}px;--values-gap:${config.valuesGap}px`}
    >
      ${rows.map((row) => this._renderValue(row))}
    </div>`;
  }

  private _renderValue(row: EntityConfig) {
    const view = this._view(row);
    const faded = this._faded.has(row.key);
    const reading = this._reading(view);
    // Without its name, the value's hover text says whose value it is; the screen-reader label always does.
    const named = row.showName && this._config?.showNames !== false;
    const title = reading.title ?? this._l.t('more_info');
    const theme = (this._theme ??= readTheme(this, this._dark));
    const valueColor = readableColor(view.color, theme.text, theme.background);
    // Resting on a value picks out its line: a mouse pointer or the keyboard, not a tap; a long tap does too.
    // With line_focus off, the hover and focus listeners are left off; the hold's stay.
    const focusable = this._focusable(row);
    const hold = this._config?.valueHoldAction;
    const holdable = hold !== 'none' && !(hold === 'line_focus' && !focusable);
    const on = <E extends Event>(handler: (e: E) => void) => (focusable ? handler : nothing);
    return html`
      <div
        class="item ${faded ? 'faded' : ''} ${this._focus === row.key ? 'focus' : ''} ${holdable ? 'holdable' : ''}"
        data-pick=${`entity:${parseInt(row.key, 10)}`}
        style=${`--item-color:${view.color};--value-color:${valueColor}`}
        @pointerenter=${on((e: PointerEvent) => e.pointerType === 'mouse' && this._setFocus(row.key))}
        @pointerleave=${on((e: PointerEvent) => e.pointerType === 'mouse' && !this._pinned && this._setFocus(undefined))}
        @focusin=${on((e: FocusEvent) => (e.target as Element).matches(':focus-visible') && this._setFocus(row.key))}
        @focusout=${on((e: FocusEvent) => {
          // Tab from the value to its own name keeps the line picked out.
          if (!this._pinned && !(e.currentTarget as Element).contains(e.relatedTarget as Node | null)) this._setFocus(undefined);
        })}
      >
        <button
          class="value ${reading.numeric ? '' : 'text'}"
          style=${reading.color ? `color:${reading.color}` : nothing}
          title=${named ? title : `${view.name}: ${title}`}
          aria-label=${`${view.name} ${reading.text}${reading.unit ? ` ${reading.unit}` : ''}${reading.stretch ? `, ${reading.stretch}` : ''}${reading.total ? `, ${reading.total}` : ''}`}
          @pointerdown=${(e: PointerEvent) => this._holdStart(e, row)}
          @pointermove=${(e: PointerEvent) => {
            const from = this._holdFrom;
            if (this._holdTimer !== undefined && from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) this._holdCancel();
          }}
          @pointerup=${() => this._holdCancel()}
          @pointercancel=${() => this._holdCancel()}
          @keydown=${() => (this._held = false)}
          @contextmenu=${(e: Event) => (this._held || this._holdTimer !== undefined) && e.preventDefault()}
          @click=${() => {
            if (this._held) this._held = false;
            else this._valueAction(row, this._config?.valueTapAction ?? 'more_info');
          }}
        >
          ${reading.text}${reading.unit ? html`<span class="unit">${reading.unit}</span>` : nothing}
        </button>
        ${named
          ? html`<button
              class="name"
              title=${this._l.t('fade')}
              aria-label=${`${view.name}: ${this._l.t('fade')}`}
              aria-pressed=${faded ? 'true' : 'false'}
              @click=${() => this._toggleFade(row)}
            >
              ${view.name}
            </button>`
          : nothing}
        ${reading.stretch || reading.total
          ? // Under the value and the name; the value's label already reads them out.
            html`<div class="times" aria-hidden="true">
              ${reading.stretch ? html`<span class="stretch">${reading.stretch}</span>` : nothing}${reading.total
                ? html`<span class="stretch">${reading.total}</span>`
                : nothing}
            </div>`
          : nothing}
      </div>
    `;
  }

  private _renderHeatScale(config: CardConfig) {
    const states = this._heatKey();
    if (states) {
      return html`<div class="heat-scale states">
        ${states.map(
          (item) => html`<span class="state-key"
            ><i class=${item.color ? '' : 'striped'} style=${item.color ? `background:${item.color}` : nothing}></i
            >${item.label}</span
          >`,
        )}
      </div>`;
    }
    const scale = this._theme ? this._heatScale(config, this._theme) : undefined;
    if (!scale) return nothing;
    return html`<div class="heat-scale">
      <span>${scale.min}</span><i style=${`background:linear-gradient(90deg,${scale.from},${scale.to})`}></i
      ><span>${scale.max}</span>
    </div>`;
  }

  /** The optional floating box (`tooltip: true`) beside the cursor line. */
  private _renderTooltip(config: CardConfig) {
    const time = this._cursor;
    const chart = this._chart;
    if (!config.tooltip || time === undefined || !chart || !this._data) return nothing;
    const x = Number(chart.convertToPixel({ xAxisIndex: 0 }, time));
    if (!Number.isFinite(x)) return nothing;
    const onLeft = x > chart.getWidth() / 2;
    // Only lines drawn at the cursor: a forecast for another day or a measurement in the future would add a dash.
    const rows = config.entities
      .filter((row) => row.showInChart && !this._faded.has(row.key))
      .map((row) => {
        const view = this._view(row);
        return { view, text: this._textAt(view, time), stretch: this._stretchText(row, time, 'tooltip'), total: this._totalText(row, time, 'tooltip') };
      })
      .filter(({ text }) => text !== '-');
    const length = (this._window?.end ?? 0) - (this._window?.start ?? 0);
    const dateOnly = this._data.resolution === 'day' || this._data.resolution === 'week';
    return html`<div
      class="tooltip"
      style=${onLeft ? `right:${chart.getWidth() - x + 12}px` : `left:${x + 12}px`}
    >
      <div class="tooltip-time">${this._times.cursorLabel(time, length, dateOnly)}</div>
      ${rows.map(
        ({ view, text, stretch, total }) => html`<div class="tooltip-row">
            <span class="key" style=${`background:${this._keyColor(view, time)}`}></span
            ><span class="tooltip-name">${view.name}</span><b>${text}</b>
          </div>
          ${stretch ? html`<div class="tooltip-stretch">${stretch}</div>` : nothing}
          ${total ? html`<div class="tooltip-stretch">${total}</div>` : nothing}`,
      )}
    </div>`;
  }

  private _renderMessage() {
    if (this._error) {
      return html`<div class="message">
        ${icon('alert')}
        <span>${this._l.t('load_failed')}</span>
        <small>${this._error}</small>
        <button @click=${this._retry}>${this._l.t('retry')}</button>
      </div>`;
    }
    if (this._loading && this._slow) return html`<div class="message">${this._l.t('loading')}</div>`;
    if (!this._loading && this._data && !this._hasVisibleData()) {
      // A ratio that cannot be worked out says why, instead of "No data for this range".
      const problem = this._config?.entities.map((row) => (row.ratio ? this._ratioProblem(row) : undefined)).find(Boolean);
      return html`<div class="message">${icon('chartLine')}<span>${problem ?? this._l.t('no_data')}</span></div>`;
    }
    return nothing;
  }
}

/** Values multiplied by an entity's `multiply`, or as they are without one. */
function scaled(values: number[], factor: number | undefined): number[] {
  return factor === undefined ? values : values.map((value) => value * factor);
}

/** Continues the last value to `until`: a Home Assistant state holds until it changes. */
function extendLastValue(data: Points, until: number): void {
  const n = data.t.length;
  if (!n || data.t[n - 1] >= until || Number.isNaN(data.v[n - 1])) return;
  data.t.push(until);
  data.v.push(data.v[n - 1]);
  data.min?.push(data.min[n - 1]);
  data.max?.push(data.max[n - 1]);
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message);
  return String(err);
}

declare global {
  interface Window {
    customCards?: { type: string; name: string; description: string; preview?: boolean }[];
  }
}

if (!customElements.get('chart-explorer-card')) {
  customElements.define('chart-explorer-card', ChartExplorerCard);
  window.customCards = window.customCards ?? [];
  window.customCards.push({
    type: 'chart-explorer-card',
    name: 'Chart Explorer Card',
    description: 'Time-series chart with a time-range toolbar, drag zoom, and CSV and PNG export.',
    preview: true,
  });
  console.info(
    `%c CHART-EXPLORER-CARD %c ${VERSION} `,
    'color:#fff;background:#2a78d6;font-weight:600;border-radius:3px 0 0 3px',
    'color:#2a78d6;background:#e8f0fb;border-radius:0 3px 3px 0',
  );
}
