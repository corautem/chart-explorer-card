import type { EntityConfig } from '../config';
import { seriesColor } from './theme';

/** States that mean "nothing is happening"; they get a neutral shade. */
const QUIET = new Set([
  'off',
  'idle',
  'standby',
  'closed',
  'not_home',
  'locked',
  'stopped',
  'paused',
  'docked',
  'disarmed',
  'false',
  'none',
  'inactive',
  'unplugged',
  'below_horizon',
]);

/** States with no reading; timelines leave them empty. */
export const isMissingState = (state: string | undefined) =>
  state === undefined || state === '' || state === 'unavailable' || state === 'unknown';

export const isQuietState = (state: string) => QUIET.has(state.toLowerCase());

/** True when a band shades this state: the row's on_states, or anything not quiet or missing. */
export function isOnState(row: EntityConfig, state: string | undefined): boolean {
  if (isMissingState(state)) return false;
  if (row.onStates) return row.onStates.includes(state as string);
  return !isQuietState(state as string);
}

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** True when a state_colors key fits a state: * stands for any text, and capitals are ignored. */
function fits(key: string, state: string): boolean {
  const parts = key.toLowerCase().split('*');
  const text = state.toLowerCase();
  const first = parts.shift() as string;
  if (!parts.length) return first === text;
  const last = parts.pop() as string;
  if (!text.startsWith(first)) return false;
  let at = first.length;
  for (const part of parts) {
    const found = text.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return text.length - at >= last.length && text.endsWith(last);
}

/**
 * The colour set for a state, if any. The key written exactly as the state
 * wins. Otherwise the key that fits with the most characters besides * wins,
 * so "Heat Eco*" beats "Heat*" in any order. Unavailable and unknown take
 * only their own key, so "*" leaves them striped.
 */
export function ownColor(overrides: Readonly<Record<string, string>>, state: string): string | undefined {
  if (Object.prototype.hasOwnProperty.call(overrides, state) && overrides[state]) return overrides[state];
  if (isMissingState(state)) return undefined;
  let best: string | undefined;
  let size = -1;
  for (const [key, color] of Object.entries(overrides)) {
    const length = key.replaceAll('*', '').length;
    if (color && length > size && fits(key, state)) {
      best = color;
      size = length;
    }
  }
  return best;
}

export interface StateColorContext {
  /** Colours set for states, such as { standby: '#888888' } or { 'Heat*': 'red' }. */
  overrides: Readonly<Record<string, string>>;
  entityColor: string;
  neutral: string;
  dark: boolean;
  /** The entity's list of possible states, when it has one. */
  options?: readonly string[];
}

/**
 * The colour of a state, the same on every device and in every window: a
 * colour set for it wins; "on" uses the entity colour and quiet states a
 * neutral shade; states the entity lists as options take palette colours in
 * that order; other states take a palette colour picked from their name, as
 * Home Assistant's history does. Unavailable and unknown have none unless
 * one is set; timelines draw them striped.
 */
export function stateColor(state: string, context: StateColorContext): string | undefined {
  const own = ownColor(context.overrides, state);
  if (own) return own;
  if (isMissingState(state)) return undefined;
  if (state === 'on') return context.entityColor;
  if (isQuietState(state)) return context.neutral;
  const listed = context.options?.filter((option) => !isQuietState(option) && option !== 'on') ?? [];
  const position = listed.indexOf(state);
  return seriesColor((position >= 0 ? position : hash(state)) % 8, context.dark).color;
}
