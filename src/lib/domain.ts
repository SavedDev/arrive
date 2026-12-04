import type { IconName, Place, Preset, Visit } from './types';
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
/** Home first, then Other, then the rest in your order. */
const builtInRank = (id: string) => (id === HOME_PRESET_ID ? 0 : id === OTHER_PRESET_ID ? 1 : 2);
export const sortedPresets = (p: Preset[]) =>
  [...p].sort((a, b) => builtInRank(a.id) - builtInRank(b.id) || a.order - b.order);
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
/**
 * The check-ins that can be banner tiles, in banner order. Never Home: it shows on the banner
 * only highlighted, when you're heading home or arriving there (see bannerChoices).
 */
export function activityPresets(presets: Preset[], order: string[]) {
  const available = new Map(
    sortedPresets(presets)
      .filter((preset) => preset.id !== HOME_PRESET_ID)
      .map((preset) => [preset.id, preset]),
  );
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

// ---- Home and Other: built in --------------------------------------------------------------

/** Home and Other are always there, keep their names, and can't be removed. */
export const isBuiltIn = (id: string | undefined) =>
  id === HOME_PRESET_ID || id === OTHER_PRESET_ID;
const BUILT_IN_NAMES: Record<string, string> = {
  [HOME_PRESET_ID]: 'Home',
  [OTHER_PRESET_ID]: 'Other',
};
/** Home picks from house icons only. */
export const HOME_ICONS: IconName[] = ['home', 'homeHeart', 'homeWifi', 'apartment', 'castle'];
/** Other picks from "somewhere" icons only. */
export const OTHER_ICONS: IconName[] = ['pin', 'pinCheck', 'navigation', 'flag', 'star'];
/** The icons a check-in may use: Home's and Other's own sets, or undefined for any icon. */
export const builtInIcons = (id: string | undefined) =>
  id === HOME_PRESET_ID ? HOME_ICONS : id === OTHER_PRESET_ID ? OTHER_ICONS : undefined;
/**
 * Puts Home and Other right: back if they were removed, under their own names, with an icon
 * from their own set, and Home never a favorite (it isn't a regular banner tile) and always grey. `defaults`
 * are the built-in check-ins as first installed.
 */
export function withBuiltIns(presets: Preset[], defaults: Preset[]): Preset[] {
  const missing = defaults.filter((d) => isBuiltIn(d.id) && !presets.some((p) => p.id === d.id));
  return [...presets, ...missing].map((p) => {
    const icons = builtInIcons(p.id);
    if (!icons) return p;
    const original = defaults.find((d) => d.id === p.id);
    return {
      ...p,
      name: BUILT_IN_NAMES[p.id],
      icon: icons.includes(p.icon) ? p.icon : (original?.icon ?? icons[0]),
      // Home: never a favorite, and always grey.
      ...(p.id === HOME_PRESET_ID ? { favorite: false, color: 'stone' as const } : {}),
    };
  });
}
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

/** Onboarding asks for at least this many starter check-ins: the banner's fewest favorites. */
export const MIN_STARTERS = MIN_ACTIVITY_SHORTCUTS;
/**
 * Onboarding's starter check-ins: the ones picked join Home, Other and anything you made
 * yourself, and the ones not picked go. The banner is yours: the first four picked, in the
 * order offered, are its favorites, and nothing else is (Other included).
 */
export function withStarters(presets: Preset[], picked: string[], choices: Preset[]): Preset[] {
  const offered = new Set(choices.map((c) => c.id));
  const kept = presets.filter((p) => !offered.has(p.id)).map((p) => ({ ...p, favorite: false }));
  const chosen = choices
    .filter((c) => picked.includes(c.id))
    .map((c, i) => ({
      ...(presets.find((p) => p.id === c.id) ?? c),
      favorite: i < MAX_ACTIVITY_SHORTCUTS,
    }));
  return [...kept, ...chosen].map((p, order) => ({ ...p, order }));
}
