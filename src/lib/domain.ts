import type { Place, Preset, Visit } from './types';
export const suggestedMessage = (name: string) =>
  name.trim() ? `I've arrived at ${name.trim()}! ❤️` : "I've arrived safely! ❤️";
export function validatePreset(p: Pick<Preset, 'name' | 'message'>) {
  // The fields cap their own length, so these speak to what's missing, not to character counts.
  if (!p.name.trim()) throw new Error('Give your check-in a name.');
  if (p.name.trim().length > 40) throw new Error('That name is too long. Try a shorter one.');
  if (!p.message.trim()) throw new Error('Write a message for your check-in.');
  if (p.message.trim().length > 500)
    throw new Error('That message is too long. Try a shorter one.');
}
export const sortedPresets = (p: Preset[]) =>
  [...p].sort(
    (a, b) =>
      Number(b.id === OTHER_PRESET_ID) - Number(a.id === OTHER_PRESET_ID) || a.order - b.order,
  );
export const MIN_ACTIVITY_SHORTCUTS = 2;
export const MAX_ACTIVITY_SHORTCUTS = 4;
/** The most tiles on the Lock Screen banner, Homebound included. At this many, no labels. */
export const MAX_BANNER_TILES = 5;
/** A check-in's name, as typed: short enough to read as a label under its icon. */
export const CHECK_IN_NAME_MAX = 12;
/**
 * The check-ins on the banner: your favourites, with the place you've arrived at first and
 * highlighted. Every favourite stays beside it (it used to keep only as many as there were
 * favourites, so one went missing), up to five tiles with Homebound counted.
 */
export function bannerChoices<T extends { id: string }>(
  favorites: T[],
  arrived: T | undefined,
  coming: boolean,
) {
  const all = arrived ? [arrived, ...favorites.filter((p) => p.id !== arrived.id)] : favorites;
  return all.slice(0, MAX_BANNER_TILES - (coming ? 1 : 0));
}
/** The label under a banner icon. Names from before the limit are cut short to fit. */
export const bannerLabel = (name: string) => {
  const trimmed = name.trim();
  return trimmed.length > CHECK_IN_NAME_MAX
    ? `${trimmed.slice(0, CHECK_IN_NAME_MAX - 1).trimEnd()}…`
    : trimmed;
};
export function activityPresets(presets: Preset[], order: string[]) {
  const available = new Map(sortedPresets(presets).map((preset) => [preset.id, preset]));
  const ordered = order.flatMap((id) => {
    const preset = available.get(id);
    if (!preset) return [];
    available.delete(id);
    return [preset];
  });
  return [...ordered, ...available.values()];
}
/** Favorites choose membership; saved banner order chooses placement. */
export function activityShortcuts(presets: Preset[], order: string[]) {
  const ordered = activityPresets(presets, order);
  const favoriteIds = new Set(
    ordered
      .filter((preset) => preset.favorite)
      .slice(0, MAX_ACTIVITY_SHORTCUTS)
      .map((p) => p.id),
  );
  const count = Math.min(
    MAX_ACTIVITY_SHORTCUTS,
    Math.max(MIN_ACTIVITY_SHORTCUTS, favoriteIds.size),
  );
  const selected = new Set(favoriteIds);
  for (const preset of ordered) {
    if (selected.size >= count) break;
    selected.add(preset.id);
  }
  return ordered.filter((preset) => selected.has(preset.id)).slice(0, MAX_ACTIVITY_SHORTCUTS);
}
export function distance(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const rad = Math.PI / 180;
  const dlat = (b.latitude - a.latitude) * rad,
    dlon = (b.longitude - a.longitude) * rad;
  const x =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dlon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}
export function arrivalDecision(
  place: Place,
  places: Place[],
  visit: Visit | null,
  now: number,
  fix?: {
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: number;
    speed: number | null;
  },
) {
  if (
    !place.enabled ||
    visit?.inside ||
    (visit?.lastAction && now - visit.lastAction < 30 * 60000) ||
    (visit?.exitedAt && now - visit.exitedAt < 10 * 60000)
  )
    return 'ignore';
  const overlaps = places.some(
    (p) => p.enabled && p.id !== place.id && distance(p, place) <= p.radius + place.radius + 50,
  );
  if (overlaps) return 'ambiguous';
  // Never infer a specific destination from a missing, stale or imprecise fix.
  if (
    !fix ||
    fix.accuracy < 0 ||
    fix.accuracy > 50 ||
    now - fix.timestamp > 30000 ||
    fix.timestamp > now + 1000 ||
    distance(fix, place) + fix.accuracy > place.radius
  )
    return 'ambiguous';
  return 'ask';
}
export function validCoordinates(latitude: number, longitude: number) {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}
export function singleFlight<T extends unknown[], R>(fn: (...args: T) => Promise<R>) {
  let pending: Promise<R> | null = null;
  return (...args: T): Promise<R> => {
    if (pending) return pending;
    pending = fn(...args).finally(() => {
      pending = null;
    });
    return pending;
  };
}
export const errorMessage = (e: unknown) =>
  e instanceof Error
    ? e.message
    : typeof e === 'object' && e && 'message' in e
      ? String(e.message)
      : 'Something went wrong. Please try again.';

/** The built-in "Other" check-in: a check-in, not a place, so the Lock Screen never names it. */
export const OTHER_PRESET_ID = 'elsewhere';
/** The Home check-in, which the saved Home place and Homebound point to. */
export const HOME_PRESET_ID = 'home';
/** "Sarah" from "Sarah Lee": for short confirmations. The whole name if it's one word. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
/** The "Leaving" default from before it became automatic, with its place placeholder. */
export const OLD_LEAVING_MESSAGE = 'Leaving [location] now';
/**
 * What "Leaving" sends. Your own words go as written. Without them, Arrive names where you last
 * checked in, in lower case so it reads like a text: "Leaving work now", or "Leaving now" with no
 * place (after Other). A "[location]" kept from an older version is still filled in.
 */
export function leavingText(custom: string, place?: string) {
  const at = place?.trim().toLowerCase();
  const own = custom.trim();
  if (!own) return at ? `Leaving ${at} now` : 'Leaving now';
  return at ? own.replace(/\[location\]/gi, at) : own.replace(/\s*\[location\]/gi, '').trim();
}
