import type { FrontendLocale } from './ha-types';

/** Number formatting that follows the Home Assistant profile's number format. */
export class NumberFormatter {
  private readonly locales: string | string[] | undefined;
  private readonly grouping: boolean;
  private readonly cache = new Map<string, Intl.NumberFormat>();

  constructor(locale: FrontendLocale) {
    switch (locale.number_format) {
      case 'comma_decimal':
        this.locales = ['en-US', 'en'];
        break;
      case 'decimal_comma':
        this.locales = ['de', 'es', 'it'];
        break;
      case 'space_comma':
        this.locales = ['fr', 'sv', 'cs'];
        break;
      case 'system':
        this.locales = undefined;
        break;
      default:
        this.locales = locale.language;
    }
    this.grouping = locale.number_format !== 'none';
  }

  /** Formats with a fixed number of decimals, or up to two when `decimals` is unknown. */
  format(value: number, decimals?: number): string {
    // A value that rounds to zero is written 0, never -0.
    if (Math.abs(value) < 0.5 * 10 ** -(decimals ?? 2)) value = 0;
    const key = decimals === undefined ? 'auto' : String(decimals);
    let formatter = this.cache.get(key);
    if (!formatter) {
      formatter = this.create(
        decimals === undefined
          ? { maximumFractionDigits: 2 }
          : { minimumFractionDigits: decimals, maximumFractionDigits: decimals },
      );
      this.cache.set(key, formatter);
    }
    return formatter.format(value);
  }

  /** Short axis labels: 950, 2.34, 1.2K, 3.4M. Below 1000 a label keeps the decimals its tick has, up to 3, so close ticks read differently. */
  compact(value: number): string {
    // shortcut: a tick written in exponent form (1e-7) gets the cap of 3 decimals, upgrade if axes ever span that fine.
    const places = Math.abs(value) < 1000 ? (decimalsOf(String(value)) ?? 3) : -1;
    const decimals = Math.min(places, 3);
    if (Math.abs(value) < (decimals < 0 ? 0.05 : 0.5 * 10 ** -decimals)) value = 0;
    const key = decimals < 0 ? 'compact' : `compact${decimals}`;
    let formatter = this.cache.get(key);
    if (!formatter) {
      formatter = this.create(
        decimals < 0 ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: decimals },
      );
      this.cache.set(key, formatter);
    }
    return formatter.format(value);
  }

  private create(options: Intl.NumberFormatOptions): Intl.NumberFormat {
    try {
      return new Intl.NumberFormat(this.locales, { useGrouping: this.grouping, ...options });
    } catch {
      return new Intl.NumberFormat('en', { useGrouping: this.grouping, ...options });
    }
  }
}

/** Decimal places written in a state string, so "21.50" keeps two. */
export function decimalsOf(state: string): number | undefined {
  const match = /^-?\d+(?:\.(\d+))?$/.exec(state.trim());
  if (!match) return undefined;
  return Math.min(match[1]?.length ?? 0, 6);
}

/** Parses a Home Assistant state into a number; text states become NaN (a gap). */
export function stateToNumber(state: string | undefined | null): number {
  if (state === undefined || state === null || state === '') return NaN;
  const value = Number(state);
  return Number.isFinite(value) ? value : NaN;
}
