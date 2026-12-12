import type { DataSettings, EntityConfig, StatisticKind } from '../config';
import type { HomeAssistant } from '../ha-types';
import { HOUR, MINUTE } from '../time/duration';
import type { TimeWindow } from '../time/range';
import { shownTimes } from '../time/shift';
import { attributeKey, fetchAttributeHistory, fetchHistory, type AttributeRequest } from './history';
import { PERIOD_MS, chooseResolution } from './resolution';
import { concatSeries, emptySeries, indexAtOrAfter, indexAtOrBefore } from './series';
import {
  fetchStatistics,
  fetchStatisticsMeta,
  isMeanType,
  rowTime,
  toColumns,
  type StatisticsMeta,
} from './statistics';
import { loadBuckets } from './buckets';
import type { BucketPeriod, Buckets, EntityData, LoadedData, Resolution, Series, StatColumns } from './types';
import { debugLoaded, debugStart } from '../debug';

/**
 * What the card knows about the recorder: which entities have long-term
 * statistics, and from when raw history exists. Home Assistant does not report
 * how long the recorder keeps raw history, so the card learns it from replies.
 */
export class MetaCache {
  private readonly known = new Map<string, StatisticsMeta | null>();
  private boundary?: { at: number; observed: number };

  private readonly pending = new Map<string, Promise<void>>();

  async ensure(hass: HomeAssistant, ids: string[]): Promise<void> {
    const missing = ids.filter((id) => !this.known.has(id));
    const fresh = missing.filter((id) => !this.pending.has(id));
    if (fresh.length) {
      const request = fetchStatisticsMeta(hass, fresh).then((found) => {
        for (const id of fresh) this.known.set(id, found.get(id) ?? null);
      });
      // Settled either way, so a failed request is asked for again next time.
      const done = () => fresh.forEach((id) => this.pending.delete(id));
      request.then(done, done);
      fresh.forEach((id) => this.pending.set(id, request));
    }
    await Promise.all(new Set(missing.map((id) => this.pending.get(id))));
  }

  get(id: string): StatisticsMeta | undefined {
    return this.known.get(id) ?? undefined;
  }

  /** Raw history was missing before `time` while statistics existed. */
  learnRawSince(time: number, now: number): void {
    if (!this.boundary || time < this.rawSince(now)!) this.boundary = { at: time, observed: now };
  }

  /** The learned start of raw history; it moves forward as the recorder purges. */
  rawSince(now: number): number | undefined {
    return this.boundary ? this.boundary.at + (now - this.boundary.observed) : undefined;
  }
}

/** A few recently loaded past windows, for stepping back and forth without new requests. */
export class WindowCache {
  private readonly entries = new Map<string, LoadedData>();

  constructor(private readonly size: number) {}

  get(key: string): LoadedData | undefined {
    const data = this.entries.get(key);
    if (data) {
      this.entries.delete(key);
      this.entries.set(key, data);
    }
    return data;
  }

  set(key: string, data: LoadedData): void {
    this.entries.delete(key);
    this.entries.set(key, data);
    while (this.entries.size > this.size) {
      this.entries.delete(this.entries.keys().next().value as string);
    }
  }

  clear(): void {
    this.entries.clear();
  }
}

export function cacheKey(resolution: Resolution, window: TimeWindow, period?: BucketPeriod): string {
  return `${resolution}|${period ?? ''}|${window.start}|${window.end}`;
}

export interface LoadInput {
  hass: HomeAssistant;
  entityIds: string[];
  window: TimeWindow;
  now: number;
  settings: DataSettings;
  meta: MetaCache;
  /** Loads at this resolution instead of the one the window would get, for the margin around a gesture. */
  resolution?: Resolution;
  /** Entities drawn as a timeline or band: raw history with the state text. */
  textIds?: string[];
  /** Entities drawn as bars, a pie or a heatmap, and the period of each value. */
  bucketIds?: string[];
  bucketPeriod?: BucketPeriod;
  /** First day of the week (0 Sunday), for weekly periods. */
  weekStart?: number;
  /** Numeric attributes drawn from their recorded history (raw history only, up to raw_max_hours). */
  attributeHistory?: AttributeRequest[];
  /** Home Assistant's time zone differs from the device's: day and week periods come from hourly rows. */
  hourlyDays?: boolean;
}

/** Data that starts later than the window does: older history is gone, or never existed. */
const startsLate = (t: number[], start: number) => !t.length || t[0] > start + MINUTE;

export async function loadWindow(input: LoadInput): Promise<LoadedData> {
  input = debugStart(input);
  const { hass, window, now, settings, meta } = input;
  const textIds = new Set(input.textIds ?? []);
  const ids = [...new Set([...input.entityIds, ...textIds])];
  const resolution = input.resolution ?? chooseResolution(window, settings, meta.rawSince(now), now);
  const until = Math.min(window.end, now);
  const entities = new Map<string, EntityData>();
  const plain = (id: string, raw?: Series): EntityData => ({
    entityId: id,
    raw: raw ?? (textIds.has(id) ? { t: [], v: [], s: [] } : emptySeries()),
    meanType: true,
  });
  // Attributes come only from raw history, and only for the last raw_max_hours: Home Assistant sends every attribute with each change.
  const attributeUntil = Math.min(window.end, now);
  const attributesLoading = input.attributeHistory?.length
    ? fetchAttributeHistory(hass, input.attributeHistory, Math.max(window.start, attributeUntil - settings.rawMaxHours * HOUR), attributeUntil)
    : undefined;
  const bucketsLoading =
    input.bucketIds?.length && input.bucketPeriod
      ? loadBuckets(hass, input.bucketIds, window, now, input.bucketPeriod, meta, input.weekStart, input.hourlyDays)
      : undefined;

  /**
   * Fills the start of the window, where finer data is missing, from hourly
   * statistics, up to where the finer data begins.
   */
  const fillStart = async (missing: string[], finerStart: (id: string) => number | undefined) => {
    await meta.ensure(hass, missing);
    const statIds = missing.filter((id) => meta.get(id));
    if (!statIds.length) return;
    const ends = statIds.map((id) => finerStart(id) ?? until);
    const hourly = await fetchStatistics(hass, statIds, window.start, Math.max(...ends), 'hour');
    statIds.forEach((id, i) => {
      const entity = entities.get(id) as EntityData;
      const info = meta.get(id) as StatisticsMeta;
      const columns = sliceColumns(toColumns(hourly[id]), ends[i]);
      if (!columns.t.length) return;
      entity.stats = entity.stats ? concatColumns(columns, entity.stats) : columns;
      entity.meanType = isMeanType(info);
      entity.statisticsUnit = info.statistics_unit_of_measurement ?? undefined;
      const finer = finerStart(id);
      if (finer !== undefined) meta.learnRawSince(finer, now);
    });
  };

  if (until <= window.start) {
    // A window entirely in the future: nothing recorded yet.
    for (const id of ids) entities.set(id, plain(id));
  } else if (resolution === 'raw') {
    const history = await fetchHistory(hass, ids, window.start, until, textIds);
    for (const id of ids) entities.set(id, plain(id, history.get(id)));
    const missing = ids.filter((id) => startsLate((entities.get(id) as EntityData).raw.t, window.start));
    if (missing.length) await fillStart(missing, (id) => (entities.get(id) as EntityData).raw.t[0]);
  } else {
    await meta.ensure(hass, ids);
    const statIds = ids.filter((id) => meta.get(id));
    const rawIds = ids.filter((id) => !meta.get(id));
    const period = PERIOD_MS[resolution];
    // The newest buckets lag behind the clock; their raw history is fetched
    // alongside the statistics so the line reaches the present in one round trip.
    const guessedTail = resolution === '5minute' || resolution === 'hour';
    const tailFrom = Math.max(window.start, until - 2 * period);
    const [stats, history, tail] = await Promise.all([
      fetchStatistics(hass, statIds, window.start, until, resolution),
      fetchHistory(hass, rawIds, window.start, until, textIds),
      guessedTail ? fetchHistory(hass, statIds, tailFrom, until) : Promise.resolve(new Map<string, Series>()),
    ]);

    for (const id of rawIds) entities.set(id, plain(id, history.get(id)));

    const late: { id: string; from: number }[] = [];
    for (const id of statIds) {
      const columns = toColumns(stats[id]);
      const info = meta.get(id) as StatisticsMeta;
      const data: EntityData = {
        entityId: id,
        raw: emptySeries(),
        stats: columns,
        meanType: isMeanType(info),
        statisticsUnit: info.statistics_unit_of_measurement ?? undefined,
      };
      entities.set(id, data);
      const n = columns.t.length;
      // The raw tail starts where the last row ends: a day row is 23 or 25 hours long at a clock change.
      const lastEnd = n ? rowTime(stats[id]?.[(stats[id]?.length ?? 0) - 1]?.end) : NaN;
      const from = n ? (Number.isFinite(lastEnd) && lastEnd > columns.t[n - 1] ? lastEnd : columns.t[n - 1] + period) : window.start;
      if (from >= until) continue;
      const fetched = tail.get(id);
      if (guessedTail && fetched && from >= tailFrom) data.raw = sliceFrom(fetched, from);
      else late.push({ id, from });
    }

    if (late.length) {
      const from = Math.min(...late.map((item) => item.from));
      const extra = await fetchHistory(hass, late.map((item) => item.id), from, until);
      for (const item of late) {
        const series = extra.get(item.id);
        const data = entities.get(item.id);
        if (series && data) data.raw = sliceFrom(series, item.from);
      }
    }

    // 5-minute statistics are purged with raw history; hourly ones fill in.
    if (resolution === '5minute') {
      const missing = statIds.filter((id) => startsLate((entities.get(id) as EntityData).stats?.t ?? [], window.start));
      if (missing.length) {
        await fillStart(missing, (id) => (entities.get(id) as EntityData).stats?.t[0]);
      }
    }
  }

  const buckets = bucketsLoading ? await bucketsLoading : undefined;
  const attributes = attributesLoading ? await attributesLoading : undefined;
  for (const id of ids) {
    const data = entities.get(id) as EntityData;
    if (data.raw.t.length || data.stats?.t.length || buckets?.entities.get(id)?.buckets.t.length) continue;
    data.error = hass.states[id] ? 'no_history' : 'not_found';
  }
  debugLoaded(input, resolution, entities, buckets, attributes);
  return { window, resolution, loadedAt: now, entities, buckets, attributes };
}

/**
 * Loads `input` with the lines named in `early` (entity IDs, and `id|name`
 * for attribute histories) starting `lead` before the window, so a moving
 * average over `lead` is whole at the window's left edge. Both parts use the
 * window's own resolution, and the data keeps the window as loaded.
 */
export async function loadWithLead(input: LoadInput, early: Set<string>, lead: number): Promise<LoadedData> {
  const isEarly = (request: AttributeRequest) => early.has(attributeKey(request.id, request.name));
  const ids = input.entityIds.filter((id) => early.has(id));
  const attributes = (input.attributeHistory ?? []).filter(isEarly);
  if (!(lead > 0) || (!ids.length && !attributes.length)) return loadWindow(input);
  const { window, settings, meta, now } = input;
  const resolution = input.resolution ?? chooseResolution(window, settings, meta.rawSince(now), now);
  const text = input.textIds ?? [];
  const [data, before] = await Promise.all([
    loadWindow({
      ...input,
      resolution,
      entityIds: input.entityIds.filter((id) => !ids.includes(id)),
      textIds: text.filter((id) => !ids.includes(id)),
      attributeHistory: (input.attributeHistory ?? []).filter((request) => !isEarly(request)),
    }),
    loadWindow({
      ...input,
      resolution,
      window: { start: window.start - lead, end: window.end },
      entityIds: ids,
      // An entity that is also drawn as a strip keeps its state text.
      textIds: text.filter((id) => ids.includes(id)),
      bucketIds: [],
      attributeHistory: attributes,
    }),
  ]);
  for (const [id, entity] of before.entities) data.entities.set(id, entity);
  for (const [key, series] of before.attributes ?? []) (data.attributes ??= new Map()).set(key, series);
  return data;
}

/** The key a row's data is kept under: its entity, and the time shift when it has one. */
export function entityKey(row: { entity: string; timeShift?: number }): string {
  return row.timeShift ? `${row.entity}@${row.timeShift}` : row.entity;
}

/**
 * Data loaded for a window moved by `shift` (8 hours earlier for -8h), brought
 * back onto the shown window: every time moves by -shift, and the entities are
 * kept under their shifted keys, so one entity can be drawn shifted and not.
 * With `calendar` (a shift written in days or weeks) every time keeps its clock
 * time and moves by whole local days, so a bar still starts at midnight and an
 * hour still shows the same hour of the other day across a clock change.
 */
export function mergeShifted(into: LoadedData, shifted: LoadedData, shift: number, calendar = false): void {
  const move = (t: number[]) => shownTimes(t, shift, calendar);
  for (const [id, entity] of shifted.entities) {
    into.entities.set(`${id}@${shift}`, {
      ...entity,
      raw: { ...entity.raw, t: move(entity.raw.t) },
      stats: entity.stats && { ...entity.stats, t: move(entity.stats.t) },
    });
  }
  if (shifted.buckets) {
    into.buckets ??= { period: shifted.buckets.period, entities: new Map() };
    for (const [id, entry] of shifted.buckets.entities) {
      into.buckets.entities.set(`${id}@${shift}`, {
        ...entry,
        buckets: moveBuckets(entry.buckets, shift, calendar),
      });
    }
  }
  for (const [key, series] of shifted.attributes ?? []) {
    const [id, name] = [key.slice(0, key.indexOf('|')), key.slice(key.indexOf('|') + 1)];
    into.attributes ??= new Map();
    into.attributes.set(`${id}@${shift}|${name}`, { ...series, t: move(series.t) });
  }
}

/**
 * Buckets moved by a time shift. Moved by calendar days, the two hours of the
 * hour repeated when clocks go back land on one hour (and the hour before a
 * skipped one on the next), so periods that now start together become one:
 * a meter's rises added, the mean weighted by each period's length.
 */
function moveBuckets(buckets: Buckets, shift: number, calendar: boolean): Buckets {
  const t = shownTimes(buckets.t, shift, calendar);
  const end = shownTimes(buckets.end, shift, calendar);
  const out: Buckets = { t: [], end: [], mean: [], min: [], max: [], change: [] };
  const weights: number[] = [];
  t.forEach((start, i) => {
    const k = out.t.length - 1;
    const weight = Number.isFinite(buckets.mean[i]) ? buckets.end[i] - buckets.t[i] : 0;
    if (k < 0 || start !== out.t[k]) {
      out.t.push(start);
      out.end.push(end[i]);
      out.mean.push(buckets.mean[i]);
      out.min.push(buckets.min[i]);
      out.max.push(buckets.max[i]);
      out.change.push(buckets.change[i]);
      weights.push(weight);
      return;
    }
    out.end[k] = Math.max(out.end[k], end[i]);
    if (weight > 0) {
      out.mean[k] = weights[k] > 0 ? (out.mean[k] * weights[k] + buckets.mean[i] * weight) / (weights[k] + weight) : buckets.mean[i];
      weights[k] += weight;
    }
    if (Number.isFinite(buckets.min[i]) && !(out.min[k] <= buckets.min[i])) out.min[k] = buckets.min[i];
    if (Number.isFinite(buckets.max[i]) && !(out.max[k] >= buckets.max[i])) out.max[k] = buckets.max[i];
    if (Number.isFinite(buckets.change[i])) out.change[k] = (Number.isFinite(out.change[k]) ? out.change[k] : 0) + buckets.change[i];
  });
  return out;
}

/**
 * Where a background refresh starts loading: the start of the period before
 * the newest one, so the hour just ended, whose statistics Home Assistant
 * writes a few minutes late, is loaded again with the period in progress.
 */
export function refreshFrom(data: LoadedData): number {
  let from = data.window.start;
  for (const { buckets } of data.buckets?.entities.values() ?? []) {
    const n = buckets.t.length;
    if (n >= 2) from = Math.max(from, buckets.t[n - 2]);
  }
  // A line drawn from statistics continues in raw history after its last bucket; reloading from where that starts keeps both in time order.
  if (data.resolution !== 'raw') {
    for (const entity of data.entities.values()) {
      if (entity.stats?.t.length && entity.raw.t.length) from = Math.min(from, entity.raw.t[0]);
    }
  }
  return Math.max(from, data.window.start);
}

/** `a` before `from`, then `b` (loaded from `from` on). */
function joinSeries(a: Series, b: Series, from: number): Series {
  const n = indexAtOrAfter(a.t, from);
  const out: Series = { t: a.t.slice(0, n).concat(b.t), v: a.v.slice(0, n).concat(b.v) };
  if (a.s || b.s) out.s = (a.s ?? a.v.map(() => '')).slice(0, n).concat(b.s ?? b.v.map(() => ''));
  if (a.min || b.min) out.min = (a.min ?? a.v).slice(0, n).concat(b.min ?? b.v);
  if (a.max || b.max) out.max = (a.max ?? a.v).slice(0, n).concat(b.max ?? b.v);
  return out;
}

function joinBuckets(a: Buckets, b: Buckets, from: number): Buckets {
  const n = indexAtOrAfter(a.t, from);
  const cut = (key: keyof Buckets) => a[key].slice(0, n).concat(b[key]);
  return { t: cut('t'), end: cut('end'), mean: cut('mean'), min: cut('min'), max: cut('max'), change: cut('change') };
}

/**
 * Data from a background refresh that loaded only from `from` on, joined to
 * the data already shown: everything before `from` stays, everything from
 * `from` on comes from `fresh`, so the period in progress is replaced, not
 * counted twice, and a period that has just begun is added.
 */
export function replaceTail(old: LoadedData, fresh: LoadedData, from: number): LoadedData {
  const entities = new Map(old.entities);
  for (const [id, entity] of fresh.entities) {
    const before = old.entities.get(id);
    if (!before) continue;
    const stats = before.stats
      ? concatColumns(sliceColumns(before.stats, from), entity.stats ?? toColumns(undefined))
      : entity.stats;
    const raw = joinSeries(before.raw, entity.raw, from);
    const has = raw.t.length > 0 || (stats?.t.length ?? 0) > 0;
    entities.set(id, { ...entity, raw, stats, error: has ? undefined : entity.error });
  }
  let buckets = old.buckets;
  if (old.buckets && fresh.buckets) {
    buckets = { period: old.buckets.period, entities: new Map(old.buckets.entities) };
    for (const [id, entry] of fresh.buckets.entities) {
      const before = old.buckets.entities.get(id);
      if (before) buckets.entities.set(id, { ...entry, buckets: joinBuckets(before.buckets, entry.buckets, from) });
    }
  }
  let attributes = old.attributes;
  if (old.attributes && fresh.attributes) {
    attributes = new Map(old.attributes);
    for (const [key, series] of fresh.attributes) {
      const before = old.attributes.get(key);
      if (before) attributes.set(key, joinSeries(before, series, from));
    }
  }
  return { ...old, loadedAt: fresh.loadedAt, entities, buckets, attributes };
}

/** The points from `time` on, with the value at `time` as the first point. */
function sliceFrom(series: Series, time: number): Series {
  const from = Math.max(0, indexAtOrBefore(series.t, time));
  const t = series.t.slice(from);
  const v = series.v.slice(from);
  if (t.length && t[0] < time) t[0] = time;
  return { t, v };
}

/** Buckets that start before `end`. */
function sliceColumns(columns: StatColumns, end: number): StatColumns {
  let n = 0;
  while (n < columns.t.length && columns.t[n] < end) n++;
  return {
    t: columns.t.slice(0, n),
    mean: columns.mean.slice(0, n),
    min: columns.min.slice(0, n),
    max: columns.max.slice(0, n),
    state: columns.state.slice(0, n),
  };
}

function concatColumns(a: StatColumns, b: StatColumns): StatColumns {
  return {
    t: a.t.concat(b.t),
    mean: a.mean.concat(b.mean),
    min: a.min.concat(b.min),
    max: a.max.concat(b.max),
    state: a.state.concat(b.state),
  };
}

/**
 * The series one card row draws: statistics (if any) followed by raw history.
 * The entity's own statistic wins; the card-wide one applies where it fits, so
 * meters keep their reading whatever the card asks for.
 */
export function seriesFor(row: EntityConfig, data: LoadedData, cardStatistic?: StatisticKind): Series {
  const entity = data.entities.get(entityKey(row));
  if (!entity) return emptySeries();
  if (!entity.stats) return entity.raw;
  const fitting = !entity.meanType ? 'state' : cardStatistic && cardStatistic !== 'state' ? cardStatistic : 'mean';
  const kind = row.statistic ?? fitting;
  const base: Series = { t: entity.stats.t, v: entity.stats[kind] };
  if (kind === 'mean') {
    base.min = entity.stats.min;
    base.max = entity.stats.max;
  }
  return concatSeries(base, entity.raw, kind === 'mean');
}

/** Where a row's raw history starts: everywhere for raw data, after the last bucket with statistics. */
export function rawFrom(row: EntityConfig, data: LoadedData): number {
  const stats = data.entities.get(entityKey(row))?.stats;
  if (!stats?.t.length) return Number.NEGATIVE_INFINITY;
  return stats.t[stats.t.length - 1] + 1;
}

/** True when loaded data already covers `window` at the resolution it needs (zooming in). */
export function canReuse(
  data: LoadedData,
  window: TimeWindow,
  now: number,
  settings: DataSettings,
  rawSince?: number,
  bucketPeriod?: BucketPeriod,
): boolean {
  if (chooseResolution(window, settings, rawSince, now) !== data.resolution) return false;
  if (bucketPeriod !== data.buckets?.period) return false;
  if (window.start < data.window.start) return false;
  if (window.end <= data.window.end) return true;
  // A live window keeps growing with appended states.
  const wasLive = data.window.end >= data.loadedAt - MINUTE;
  return wasLive && window.end <= now + MINUTE;
}
