/** The canonical name of a time zone, or the name as given when the browser does not know it. */
function canonicalZone(zone: string): string {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return zone;
  }
}

/** The device's own time zone, which the card's calendar maths uses. */
export function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * Whether Home Assistant's time zone differs from the device's. Home Assistant
 * builds its day, week and month statistics in its own zone, so they do not
 * line up with the device's days when this is true.
 */
export function zonesDiffer(serverZone: string | undefined, device = deviceZone()): boolean {
  return Boolean(serverZone) && canonicalZone(serverZone as string) !== canonicalZone(device);
}
