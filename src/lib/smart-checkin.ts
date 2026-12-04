import { HOME_PRESET_ID } from './domain';
import type { Place, Preferences } from './types';

// Smart Check-In: one reminder, the Live Activity, started by either trigger (going separate
// ways from a paired person, or leaving a remembered place) on the chosen days, after the
// chosen delay. Manual check-ins ignore all of this and always work.

/** Days as the phone numbers them: 0 = Sunday … 6 = Saturday. */
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
/** The same days as a bitmask, bit 0 = Sunday, as the Smart Check-In service stores them. */
export const daysMask = (days: number[]) =>
  days.reduce((mask, day) => (day >= 0 && day <= 6 ? mask | (1 << day) : mask), 0);

type Schedule = Pick<Preferences, 'smartCheckIn' | 'activeDays'>;
/** Whether Smart Check-In may start at `at`, by the phone's own calendar. */
export const activeOn = (prefs: Schedule, at: number | Date) =>
  prefs.smartCheckIn && prefs.activeDays.includes(new Date(at).getDay());

type Triggers = Pick<Preferences, 'smartCheckIn' | 'departureReminders' | 'smartReminders'>;
/** Leaving a remembered place is a trigger, and there's a place to leave. */
export const departureTriggerOn = (prefs: Triggers, places: Pick<Place, 'enabled'>[]) =>
  prefs.smartCheckIn && prefs.departureReminders && places.some((p) => p.enabled);
/** Going separate ways is a trigger. Pairing itself is checked with the service. */
export const separationTriggerOn = (prefs: Triggers) => prefs.smartCheckIn && prefs.smartReminders;
/** Either trigger needs this phone registered for Live Activity pushes. */
export const needsSmartService = (prefs: Triggers, places: Pick<Place, 'enabled'>[]) =>
  departureTriggerOn(prefs, places) || separationTriggerOn(prefs);

// ---- Arriving at a saved place ---------------------------------------------------------------

/** Stay this long inside a saved place before "Let Sarah know you made it": not just passing. */
export const ARRIVAL_DWELL_MS = 2 * 60_000;
/** After one arrival notification, none for this long, wherever you are. */
export const ARRIVAL_COOLDOWN_MS = 30 * 60_000;
/**
 * When monitoring (re)starts, iOS reports every place you're already inside as an entry. Those
 * aren't arrivals, so entries this soon after a (re)start don't notify.
 */
export const MONITORING_SETTLE_MS = 60_000;
/** The arrival notification set (or recently shown) for a saved place. */
export type ArrivalNotice = { placeId: string; radius: number; dueAt: number };
/**
 * Entered a saved place: notify (after the dwell), or not. Overlapping places keep one
 * notification, for the smaller (more specific) place.
 */
export function arrivalDecision(input: {
  place: { id: string; radius: number };
  current: ArrivalNotice | null;
  monitoringStartedAt: number;
  now: number;
}): 'notify' | 'skip' {
  const { place, current, now } = input;
  if (now - input.monitoringStartedAt < MONITORING_SETTLE_MS) return 'skip';
  if (!current) return 'notify';
  // Already shown: wait out the cooldown.
  if (current.dueAt <= now) return now - current.dueAt < ARRIVAL_COOLDOWN_MS ? 'skip' : 'notify';
  // One is waiting for its dwell: a different, smaller place replaces it.
  return current.placeId !== place.id && place.radius < current.radius ? 'notify' : 'skip';
}
/** "Let Sarah know you made it to Work", or "Let Sarah know you're home". */
export const arrivalNotice = (personName: string, placeName: string, home: boolean) => {
  const person = personName.trim() || 'your person';
  return {
    title: home
      ? `Let ${person} know you’re home`
      : `Let ${person} know you made it to ${placeName.trim()}`,
  };
};

// ---- No Home yet ---------------------------------------------------------------------------

/** A place saved as Home: what Smart Check-In needs to know when you leave and get back. */
export const hasHome = (places: Pick<Place, 'presetId'>[]) =>
  places.some((p) => p.presetId === HOME_PRESET_ID);

/** Home asks you to add it while Smart Check-In is on and there's no Home yet. */
export const homeMissing = (
  prefs: Pick<Preferences, 'smartCheckIn' | 'onboardingDone'>,
  places: Pick<Place, 'presetId'>[],
) => prefs.onboardingDone && prefs.smartCheckIn && !hasHome(places);

/**
 * The two "Add Home" nudges: 6 PM the day after Arrive first noticed there's no Home, and
 * 6 PM three days after that. Worked out once, so reopening Arrive never pushes them later.
 */
export function addHomeTimes(from: number) {
  const at = (days: number) => {
    const d = new Date(from);
    d.setDate(d.getDate() + days);
    d.setHours(18, 0, 0, 0);
    return d.getTime();
  };
  return [at(1), at(4)];
}

// ---- Ready for the Lock Screen banner -------------------------------------------------------

/** A Home Smart Check-In watches: saved, and turned on. */
export const homeOn = (places: Pick<Place, 'presetId' | 'enabled'>[]) =>
  places.some((p) => p.presetId === HOME_PRESET_ID && p.enabled);

/**
 * Everything the "you left Home" banner needs: Smart Check-In and its leaving trigger on, a
 * person to check in with, a Home it watches, Always location, and Arrive Plus.
 */
export const bannerReady = (s: {
  prefs: Pick<Preferences, 'onboardingDone' | 'smartCheckIn' | 'departureReminders'>;
  places: Pick<Place, 'presetId' | 'enabled'>[];
  people: unknown[];
  alwaysLocation: boolean;
  plus: boolean;
}) =>
  s.prefs.onboardingDone &&
  s.prefs.smartCheckIn &&
  s.prefs.departureReminders &&
  s.plus &&
  s.alwaysLocation &&
  s.people.length > 0 &&
  homeOn(s.places);

// ---- Vacation mode ----------------------------------------------------------------------------

/** The lengths vacation mode offers, in days: 1 to 30, then 0, until you turn it off. */
export const VACATION_DAYS = [...Array.from({ length: 30 }, (_, i) => i + 1), 0];
/** "1 day", "12 days", or "Until I turn it off". */
export const vacationLength = (days: number) =>
  days === 0 ? 'Until I turn it off' : `${days} ${days === 1 ? 'day' : 'days'}`;
/** When vacation mode turned on at `from` for `days` ends; 0 when it lasts until turned off. */
export const vacationEnd = (days: number, from: number) =>
  days > 0 ? from + days * 86_400_000 : 0;
/**
 * On vacation right now: turned on, and its days (if it has any) aren't up. While it is, the
 * Lock Screen banner and notifications are paused.
 */
export const onVacation = (
  p: Pick<Preferences, 'vacationMode' | 'pausedUntil'>,
  now = Date.now(),
) => p.vacationMode && (!p.pausedUntil || now < p.pausedUntil);
/** Turned on, but its days are up: time for it to end. */
export const vacationOver = (
  p: Pick<Preferences, 'vacationMode' | 'pausedUntil'>,
  now = Date.now(),
) => p.vacationMode && !onVacation(p, now);
/** What ending vacation mode saves: off, and Smart Check-In back on. */
export const AFTER_VACATION = { vacationMode: false, pausedUntil: 0, smartCheckIn: true } as const;
/** After a check-in, Messages opens, unless you'd rather stay in Arrive (a general setting). */
export const opensMessagesAfterCheckIn = (p: Pick<Preferences, 'stayInArriveAfterCheckIn'>) =>
  !p.stayInArriveAfterCheckIn;
