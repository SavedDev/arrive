import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { read, write } from './storage';
import { localNotice } from './notifications';
import {
  createReminder,
  isOnLockScreen,
  isOpen,
  isShowing,
  reconcile,
  transition,
  type Reminder,
  type ReminderEvent,
  type ReminderSource,
  bannerCoversArrival,
  arrivedHome,
} from './reminder';
import {
  HOME_PRESET_ID,
  OTHER_PRESET_ID,
  activityShortcuts,
  bannerChoices,
  bannerLabel,
  errorMessage,
} from './domain';
import { hasAccessCached } from './access';
import {
  cancelDepartureCheckIn,
  requestDepartureCheckIn,
  startHomeArrival,
} from './smart-reminders';
import { smsUrl, telUrl } from './send-request';
import { widgetIconAsset } from './widget-icons';
import { sfSymbols } from './sf-symbols';
import {
  initialPreferences,
  initialPresets,
  type Person,
  type Place,
  type Preferences,
  type Preset,
} from './types';
import { accents } from '@/design/theme';
import type { ReminderActivityProps } from '@/widgets/ReminderActivity';

// Connects the reminder state machine to local storage, the Lock Screen Live Activity,
// and local notifications. Everything here stays on the device.

const KEY = 'reminder';
const DISMISSED_KEY = 'reminder-dismissed';
export const DEPARTURE_TITLE = 'Heading somewhere? ❤️';
/** The notification's line, naming who the check-in goes to (or "your person" if no one). */
export const departureBody = (name?: string) =>
  `Remember to let ${name?.trim() || 'your person'} know when you arrive.`;
/** The departure notification's text, for whoever recipientId is (else your default person). */
export async function departureBodyFor(recipientId: string) {
  const [p, people] = await Promise.all([prefs(), read<Person[]>('people', [])]);
  const person =
    people.find((c) => c.id === recipientId) ??
    people.find((c) => c.id === p.defaultRecipient) ??
    people[0];
  return departureBody(person?.name);
}
// Tapping anywhere on the Live Activity opens Home. This URL is fixed for the
// activity's lifetime, so it names no reminder; the current one is read from storage.
const CHECK_IN_URL = 'arrive://check-in?from=reminder';
// The Check In button skips the chooser and opens Messages with the default check-in.
const QUICK_CHECK_IN_URL = 'arrive://check-in?from=reminder&quick=1';
const DISMISS_URL = 'arrive://reminder?action=dismiss';

// ---- Live Activity bridge ---------------------------------------------------------------

type Factory = typeof import('@/widgets/ReminderActivity').default;
type Instance = ReturnType<Factory['start']>;
let factory: Promise<Factory | null> | null = null;

/** For the developer tests: which app, build and iOS this is, and whether widgets are in it. */
function runningOn() {
  const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  return [
    expoGo ? 'running in Expo Go' : 'running in Arrive’s own build',
    `iOS ${Platform.Version}`,
    `widgets module ${requireOptionalNativeModule('ExpoWidgets') ? 'found' : 'missing'}`,
  ].join(', ');
}
/** Live Activities need iOS 16.2+ and a build that includes Arrive's widget extension. */
export const liveActivitiesAvailable =
  Platform.OS === 'ios' &&
  Number.parseFloat(String(Platform.Version)) >= 16.2 &&
  !!requireOptionalNativeModule('ExpoWidgets');

function loadFactory() {
  if (!liveActivitiesAvailable) return Promise.resolve(null);
  // Imported lazily: expo-widgets fails at import time in builds without its native module.
  factory ??= import('@/widgets/ReminderActivity').then((m) => m.default).catch(() => null);
  return factory;
}
async function instances(): Promise<Instance[]> {
  const f = await loadFactory();
  if (!f) return [];
  try {
    return f.getInstances();
  } catch {
    return [];
  }
}
/** Appearance, for a banner the service starts. */
const bannerLook = (p: Preferences) => ({
  design: p.lockScreenStyle === 'glass' ? ('glass' as const) : ('soft' as const),
  mini: p.lockScreenMini,
});
/**
 * The reminder on record is really still on the Lock Screen. Swiping a banner away ends it
 * without telling Arrive, so the record alone can say "showing" for hours after it's gone.
 */
async function stillShowing(r: Reminder) {
  const running = await instances();
  return r.activityId ? running.some((i) => i.getId() === r.activityId) : running.length > 0;
}
/** iOS 17 added buttons that run in the background, so a tap needn't open Arrive. */
const interactiveActivities =
  Platform.OS === 'ios' && Number.parseFloat(String(Platform.Version)) >= 17;
// The local module and exact widget icon catalog arrive in the same native build. Older binaries
// keep using visible SF Symbols until that build is installed.
const exactWidgetIconsAvailable = !!requireOptionalNativeModule('ArriveWidgetStatus');
/**
 * Stands in for the person's name on the banner until someone is added: three dots, a little
 * apart (no-break spaces, so they never wrap).
 */
export const NAME_BLANK = '.\u00A0.\u00A0.';
async function props(r: Reminder): Promise<ReminderActivityProps> {
  const [p, presets, people] = await Promise.all([
    prefs(),
    read<Preset[]>('presets', initialPresets),
    read<Person[]>('people', []),
  ]);
  // Who this check-in goes to: the reminder's person, or else the default one.
  const recipient =
    people.find((c) => c.id === r.recipientId) ?? people.find((c) => c.id === p.defaultRecipient);
  // The call button names the person by their id only; Arrive looks up the number when tapped.
  const callee = p.activityCallButton ? recipient : undefined;
  const texted = p.activityTextButton ? recipient : undefined;
  // Favorites choose the 2–4 shortcuts; the draggable Home preview controls their order.
  const checkedIn = r.source === 'checkedIn';
  // Got home with the banner up: just Home ("I got home"), nothing else.
  const home = arrivedHome(r);
  const coming = !checkedIn && !home && !!r.coming && r.phase !== 'completed';
  const favorites = activityShortcuts(presets, p.activityPresetOrder);
  // Arrived at a saved place while traveling: its check-in goes first, highlighted, and the
  // others stay (it may not be where you're stopping).
  const arrived = r.highlightPresetId
    ? presets.find((preset) => preset.id === r.highlightPresetId)
    : undefined;
  const shown = checkedIn
    ? []
    : home && arrived
      ? [arrived]
      : bannerChoices(favorites, arrived, coming);
  return {
    phase:
      r.phase === 'checkingIn' ? 'checkingIn' : r.phase === 'completed' ? 'completed' : 'active',
    design: p.lockScreenStyle === 'glass' ? 'glass' : 'soft',
    mini: p.lockScreenMini,
    title:
      r.phase === 'completed'
        ? 'Check-in sent ✓'
        : r.phase === 'checkingIn'
          ? 'Opening Messages…'
          : checkedIn
            ? `Checked in${r.atName ? ` at ${r.atName}` : ''} ✓`
            : r.source === 'smart'
              ? 'Went separate ways? Check in.'
              : // After leaving a place too: "Left Home. Where to?" read like Arrive was
                // tracking you. With nobody added yet, a blank stands in for the name.
                `Check in with ${recipient?.name.trim() || NAME_BLANK}`,
    checkInUrl: QUICK_CHECK_IN_URL,
    dismissUrl: DISMISS_URL,
    interactive: interactiveActivities,
    exactIcons: exactWidgetIconsAvailable,
    ...(coming ? { coming: { url: `${QUICK_CHECK_IN_URL}&coming=1` } } : {}),
    ...(checkedIn && r.phase !== 'completed'
      ? {
          departNow: {
            leaving: { url: `${QUICK_CHECK_IN_URL}&leaving=1` },
            ...(r.coming ? { homebound: { url: `${QUICK_CHECK_IN_URL}&coming=1` } } : {}),
          },
        }
      : {}),
    ...(texted && smsUrl(texted.phone)
      ? {
          text: {
            url: `${CHECK_IN_URL}&text=1&recipient=${encodeURIComponent(texted.id)}`,
            name: texted.name,
          },
        }
      : {}),
    ...(callee && telUrl(callee.phone)
      ? {
          call: {
            url: `${CHECK_IN_URL}&call=1&recipient=${encodeURIComponent(callee.id)}`,
            name: callee.name,
          },
        }
      : {}),
    places: shown.map((preset) => ({
      id: preset.id,
      label: bannerLabel(preset.name),
      iconAsset: widgetIconAsset(preset.icon),
      symbol: sfSymbols[preset.icon] ?? 'mappin',
      // Each one opens Messages with that check-in's words and person.
      url: `${QUICK_CHECK_IN_URL}&preset=${encodeURIComponent(preset.id)}`,
      ...(accents[preset.color] ?? accents.mint),
      // Highlighted where you've arrived, but not Home on its own: it's the only one, and
      // says "Arrived" beside its icon.
      ...(preset.id === arrived?.id && !home ? { highlight: true } : {}),
      ...(home ? { caption: 'Arrived' } : {}),
    })),
  };
}
// What Arrive last sent to the Live Activity, so an unchanged redraw can be skipped.
// Stored, because a Lock Screen tap can launch Arrive fresh in the background.
const PUSHED_KEY = 'reminder-activity-pushed';
/** When Homebound was sent: getting home within HEADING_HOME_FOR brings "Made it home?". */
const HEADING_HOME_KEY = 'heading-home';
const HEADING_HOME_FOR = 4 * 60 * 60 * 1000;
/** When Arrive asked the service for "Made it home?", so it can tell that banner when it comes. */
const HOME_PUSH_KEY = 'home-push-requested';
const HOME_PUSH_ADOPT_MS = 30 * 60 * 1000;
/** Arrive just asked the service for "Made it home?": that's the reminder, not a notification. */
export async function homeBannerRequested(now = Date.now()) {
  const at = await read<number>(HOME_PUSH_KEY, 0);
  return !!at && now - at < 10 * 60 * 1000;
}
/** Starts the Live Activity, or reuses the one already showing. Returns its id, or null. */
/** Why the last Live Activity couldn't start or update, for the developer tests to show. */
let activityProblem = '';
export const liveActivityProblem = () => activityProblem;
async function showActivity(r: Reminder): Promise<string | null> {
  const f = await loadFactory();
  if (!f) {
    activityProblem = !liveActivitiesAvailable
      ? `Live Activities aren’t available here (${runningOn()}).`
      : 'The Live Activity layout couldn’t be loaded.';
    return null;
  }
  activityProblem = '';
  const running = await instances();
  const [first, ...extra] = running;
  // One Arrive reminder at a time: reuse the first, end any others.
  await Promise.all(extra.map((i) => i.end('immediate').catch(() => {})));
  try {
    const stale = new Date(r.expiresAt);
    const next = await props(r);
    const json = JSON.stringify(next);
    if (first) {
      // Only redraw when something changed. The Lock Screen buttons edit the activity
      // natively, and tapping one launches Arrive in the background, which reconciles.
      // Pushing the same props again would undo the tap straight away.
      const pushed = `${first.getId()}:${json}`;
      if ((await read<string>(PUSHED_KEY, '')) !== pushed) {
        await first.update(next, stale);
        await write(PUSHED_KEY, pushed);
      }
      return first.getId();
    }
    const id = f.start(next, CHECK_IN_URL, stale).getId();
    await write(PUSHED_KEY, `${id}:${json}`);
    return id;
  } catch (e) {
    // Live Activities are turned off for Arrive in Settings, or iOS refused the request.
    activityProblem = errorMessage(e) || 'iOS refused to start it.';
    return null;
  }
}
async function endActivities(final?: Reminder) {
  const running = await instances();
  const finalProps = final?.phase === 'completed' ? await props(final) : null;
  await Promise.all(
    running.map((i) =>
      finalProps
        ? // Show "Check-in sent" briefly, then leave the Lock Screen.
          i.end({ after: new Date(Date.now() + 4000) }, finalProps).catch(() => {})
        : i.end('immediate').catch(() => {}),
    ),
  );
}

// ---- Local state ----------------------------------------------------------------------

const listeners = new Set<(r: Reminder | null) => void>();
export function subscribeReminder(fn: (r: Reminder | null) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export const readReminder = () => read<Reminder | null>(KEY, null);
/** Whether a traveling banner on the Lock Screen already offers the place you just reached. */
export const bannerOffersArrival = async () =>
  bannerCoversArrival((await instances()).length, await readReminder());
async function save(r: Reminder | null) {
  await write(KEY, r);
  if (r?.phase === 'dismissed') {
    const ids = await read<string[]>(DISMISSED_KEY, []);
    await write(DISMISSED_KEY, [r.id, ...ids.filter((id) => id !== r.id)].slice(0, 30));
  }
  listeners.forEach((fn) => fn(r));
  return r;
}
async function prefs(): Promise<Preferences> {
  return { ...initialPreferences, ...(await read<Partial<Preferences>>('preferences', {})) };
}
async function apply(event: ReminderEvent) {
  const current = await readReminder();
  if (!isOpen(current)) return current;
  return save(transition(current, event, Date.now()));
}

// ---- Public actions -----------------------------------------------------------------------

// Every change runs one at a time. On a cold launch from the Live Activity, the startup
// reconcile and the forwarded send both touch the reminder, and must not overwrite each other.
let queue: Promise<unknown> = Promise.resolve();
function serial<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  return (...args: A): Promise<R> => {
    const run = queue.then(() => fn(...args));
    queue = run.catch(() => {});
    return run;
  };
}

/**
 * Called from the background geofence task when someone leaves a place with departure
 * reminders on. iOS won't start a Live Activity from the background, so this schedules the
 * one-time notification and records a pending reminder. The Live Activity starts the next
 * time Arrive is in the foreground (for example, when that notification is tapped).
 */
async function scheduleDepartureReminderNow(input: {
  visitId: string;
  placeId: string;
  placeName: string;
  recipientId: string;
  delayMinutes: number;
  /** Left the spot of the last check-in, so the Live Activity offers "Coming". */
  coming?: boolean;
}) {
  const now = Date.now();
  const dismissed = await read<string[]>(DISMISSED_KEY, []);
  if (dismissed.includes(input.visitId)) return undefined;
  const current = await readReminder();
  // One reminder at a time: a banner already showing stays, but only if it really is still on
  // the Lock Screen. Swiping one away ends it without telling Arrive, so going by the record
  // alone, every departure for hours after would quietly do nothing.
  if (isOnLockScreen(current)) {
    if (await stillShowing(current)) {
      // "Checked in", and now you've left without sending Leaving or Homebound: it becomes the
      // usual banner, with your check-ins. It's already showing, so Arrive can change it from
      // the background (it just can't start one).
      if (current.source === 'checkedIn') {
        const next = createReminder(
          {
            id: input.visitId,
            source: 'departure',
            placeId: input.placeId,
            placeName: input.placeName,
            recipientId: input.recipientId,
          },
          now,
        );
        const activityId = await showActivity(next);
        if (activityId) await save(transition(next, { type: 'activate', activityId }, now));
      }
      return undefined;
    }
    // Swiped away: forget it, and carry on as if nothing were showing.
    await save(transition(current, { type: 'dismiss' }, now));
  }
  // The Live Activity is the reminder. iOS won't let Arrive start one from the background, so
  // the Smart Check-In service starts it by push after the delay. Only if that's impossible
  // (no service, no network, Live Activities off) does one notification stand in for it.
  const delay = input.delayMinutes === 1 || input.delayMinutes === 10 ? input.delayMinutes : 5;
  const viaLiveActivity = await requestDepartureCheckIn(
    input.visitId,
    delay,
    input.coming,
    bannerLook(await prefs()),
  )
    .then(() => true)
    // Kept for Settings, so a reminder that fell back to a notification says why.
    .catch((e) =>
      write('smart-reminders-error', `Leaving a place: ${errorMessage(e)}`).then(
        () => false,
        () => false,
      ),
    );
  // Turned off in Settings → Notifications: no stand-in; the reminder waits for Arrive to open.
  const fallback = !viaLiveActivity && (await prefs()).bannerFallbackNotifications;
  const notificationId = !fallback
    ? undefined
    : await localNotice(
        DEPARTURE_TITLE,
        await departureBodyFor(input.recipientId),
        {
          kind: 'departure',
          placeId: input.placeId,
          recipientId: input.recipientId,
          reminder: '1',
        },
        input.delayMinutes * 60,
        `departure-${input.placeId}`,
      );
  await save(
    createReminder(
      {
        id: input.visitId,
        source: 'departure',
        placeId: input.placeId,
        placeName: input.placeName,
        recipientId: input.recipientId,
        ...(input.coming ? { coming: true } : {}),
        // The service starts this banner by push; Arrive adopts it instead of starting another.
        ...(viaLiveActivity ? { remote: true } : {}),
      },
      now,
      input.delayMinutes * 60000,
    ),
  );
  return notificationId;
}

/** The person came back before the delay passed, so the pending reminder is withdrawn. */
async function cancelScheduledReminderNow(placeId: string) {
  const current = await readReminder();
  if (current?.phase === 'scheduled' && current.placeId === placeId) {
    await apply({ type: 'cancel' });
    await cancelDepartureCheckIn().catch(() => {});
  }
}

/**
 * Starts a reminder right now, from the foreground (developer tests).
 * Shows it on the Lock Screen when possible; otherwise falls back to a notification later.
 */
async function startReminderNow(source: ReminderSource = 'manual', coming = false) {
  const p = await prefs();
  const now = Date.now();
  const reminder = createReminder(
    {
      id: `${source}-${now}`,
      source,
      recipientId: p.defaultRecipient,
      ...(coming ? { coming: true } : {}),
    },
    now,
  );
  const activityId = await showActivity(reminder);
  if (activityId) {
    await save(transition(reminder, { type: 'activate', activityId }, now));
    return 'lockScreen' as const;
  }
  // No Live Activity: a single notification after the usual delay stands in for it.
  await localNotice(
    DEPARTURE_TITLE,
    await departureBodyFor(p.defaultRecipient),
    { kind: 'departure', placeId: '', recipientId: p.defaultRecipient, reminder: '1' },
    Math.max(60, p.reminderMinutes * 60),
    'departure-manual',
  );
  await save(reminder);
  return 'notification' as const;
}

/**
 * Brings the Live Activity in line with the stored reminder. Runs at launch and whenever
 * Arrive returns to the foreground, so relaunches and restarts never create duplicates.
 */
async function reconcileReminderNow() {
  // Without Arrive Plus there's no Lock Screen reminder; end any that's still showing.
  if (!(await hasAccessCached())) {
    await endActivities();
    const r = await readReminder();
    if (isOpen(r)) await save(transition(r, { type: 'dismiss' }, Date.now()));
    return r;
  }
  const p = await prefs();
  const running = await instances();
  let current = await readReminder();
  // A Smart Check-In the service started by push isn't in local state yet. Adopt it as this
  // phone's reminder, so it gets the usual check-ins, design and endings, instead of being
  // tidied away as a stray. (An activity Arrive itself just ended is still listed for a few
  // seconds, so only one it hasn't seen counts.)
  if (p.smartCheckIn && !isOpen(current)) {
    const pushed = running.find((i) => i.getId() !== current?.activityId);
    const id = pushed && `smart-${pushed.getId()}`;
    if (pushed && id && !(await read<string[]>(DISMISSED_KEY, [])).includes(id)) {
      const partner = (await read<Person[]>('people', [])).find((x) => x.smartPaired);
      const now = Date.now();
      // The one Arrive asked for on getting home: it stays just Home.
      const home = now - (await read<number>(HOME_PUSH_KEY, 0)) < HOME_PUSH_ADOPT_MS;
      if (home) await write(HOME_PUSH_KEY, 0);
      current = await save(
        transition(
          createReminder(
            {
              id,
              source: 'smart',
              recipientId: partner?.id || p.defaultRecipient,
              ...(home ? { highlightPresetId: HOME_PRESET_ID, arrived: true } : {}),
            },
            now,
          ),
          { type: 'activate', activityId: pushed.getId() },
          now,
        ),
      );
    }
  }
  const { reminder, action } = reconcile(current, Date.now(), {
    running: running.length,
    supported: liveActivitiesAvailable,
    // The Live Activity is the reminder; a notification stands in only where it can't run.
    enabled: true,
  });
  if (action === 'endAll') await endActivities();
  let next = reminder;
  if ((action === 'start' || action === 'update') && reminder) {
    const activityId = await showActivity(reminder);
    if (activityId) next = transition(reminder, { type: 'activate', activityId }, Date.now());
  }
  if (next !== current) await save(next);
  return next;
}

/** Withdraws a reminder that hasn't shown yet (departure reminders were turned off). */
async function cancelPendingReminderNow() {
  const current = await readReminder();
  if (current?.phase === 'scheduled') await apply({ type: 'cancel' });
  // A departure waiting on the service is withdrawn too.
  await cancelDepartureCheckIn().catch(() => {});
}
/** Messages is opening for a check-in from the reminder. */
async function markCheckingInNow() {
  const r = await apply({ type: 'checkIn' });
  if (isShowing(r)) await showActivity(r);
  return r;
}
/** Messages closed without a confirmed send. The reminder stays on the Lock Screen. */
async function cancelCheckingInNow() {
  const r = await apply({ type: 'cancelCheckIn' });
  if (isShowing(r) && r.activityId) await showActivity(r);
}
/** Messages reported a send. Ends the reminder and its Live Activity. */
async function completeReminderNow() {
  // Checked in before a departure's Smart Check-In showed: it has nothing left to remind about.
  const pending = await readReminder();
  if (pending?.phase === 'scheduled') {
    await apply({ type: 'cancel' });
    if (pending.placeId)
      await Notifications.cancelScheduledNotificationAsync(`departure-${pending.placeId}`).catch(
        () => {},
      );
    await cancelDepartureCheckIn().catch(() => {});
  }
  const r = await apply({ type: 'complete' });
  await endActivities(r?.phase === 'completed' ? r : undefined);
  await Notifications.cancelScheduledNotificationAsync('departure-manual').catch(() => {});
}
/** The person said "not now". This event won't remind them again. */
async function dismissReminderNow() {
  const r = await readReminder();
  await apply({ type: 'dismiss' });
  await endActivities();
  if (r?.placeId)
    await Notifications.cancelScheduledNotificationAsync(`departure-${r.placeId}`).catch(() => {});
  await Notifications.cancelScheduledNotificationAsync('departure-manual').catch(() => {});
}

// ---- After a check-in --------------------------------------------------------------------

/**
 * Homebound is offered only when there's a saved Home, the check-in wasn't Home, and you're not
 * at Home right now.
 */
async function homeboundOffered(presetId: string) {
  if (presetId === HOME_PRESET_ID) return false;
  const home = (await read<Place[]>('places', [])).find((p) => p.presetId === HOME_PRESET_ID);
  if (!home) return false;
  return !(await read<{ inside?: boolean } | null>(`visit:${home.id}`, null))?.inside;
}
/** Withdraws a departure reminder still waiting, here and on the service. */
async function withdrawPending() {
  const pending = await readReminder();
  if (pending?.phase !== 'scheduled') return;
  await save(transition(pending, { type: 'cancel' }, Date.now()));
  if (pending.placeId)
    await Notifications.cancelScheduledNotificationAsync(`departure-${pending.placeId}`).catch(
      () => {},
    );
  await cancelDepartureCheckIn().catch(() => {});
}

/**
 * A check-in went out. It replaces whatever reminder came before, on the one Lock Screen banner:
 * - an arrival ("Made it to work") → "Checked in at Work", with Leaving and Homebound;
 * - Home → none: you're home, so the banner shows "Check-in sent" and goes;
 * - Leaving → your check-ins, ready for when you get there;
 * - Homebound → none, unless "Keep the banner after Homebound" keeps your check-ins up. Either
 *   way, getting home brings just Home (see highlightArrivalNow).
 * It stays until the next check-in, or it expires. Without Smart Check-In or Live
 * Activities, the reminder simply completes, as before.
 */
async function afterCheckInNow(
  sent: { kind: 'arrival'; presetId: string; name: string } | { kind: 'leaving' | 'homebound' },
) {
  await withdrawPending();
  await Notifications.cancelScheduledNotificationAsync('departure-manual').catch(() => {});
  const p = await prefs();
  const now = Date.now();
  if (!liveActivitiesAvailable || !p.smartCheckIn || !(await hasAccessCached())) {
    const r = await apply({ type: 'complete' });
    await endActivities(r?.phase === 'completed' ? r : undefined);
    return;
  }
  // Heading home: remembered, so getting there brings "Made it home?" even with no banner up.
  // Home itself means you're there.
  if (sent.kind === 'homebound') await write(HEADING_HOME_KEY, now);
  if (sent.kind === 'arrival' && sent.presetId === HOME_PRESET_ID) await write(HEADING_HOME_KEY, 0);
  // Homebound, with the banner not kept: it goes until you get home.
  if (sent.kind === 'homebound' && !p.keepBannerAfterHomebound) {
    const done = transition(
      createReminder(
        { id: `travel-${now}`, source: 'travel', recipientId: p.defaultRecipient },
        now,
      ),
      { type: 'complete' },
      now,
    );
    await save(done);
    await endActivities(done);
    return;
  }
  // Home: the day's done. Recorded as a finished check-in, so getting home a moment later
  // doesn’t also ask "Let Sarah know you’re home".
  if (sent.kind === 'arrival' && sent.presetId === HOME_PRESET_ID) {
    const done = transition(
      createReminder(
        {
          id: `checkedIn-${now}`,
          source: 'checkedIn',
          recipientId: p.defaultRecipient,
          atPresetId: sent.presetId,
          atName: sent.name,
        },
        now,
      ),
      { type: 'complete' },
      now,
    );
    await save(done);
    await endActivities(done);
    return;
  }
  const next: Reminder =
    sent.kind === 'arrival'
      ? createReminder(
          {
            id: `checkedIn-${now}`,
            source: 'checkedIn',
            recipientId: p.defaultRecipient,
            atPresetId: sent.presetId,
            // "Other" isn't a place: the banner says "Checked in ✓" and Leaving says "Leaving now".
            ...(sent.presetId === OTHER_PRESET_ID ? {} : { atName: sent.name }),
            ...((await homeboundOffered(sent.presetId)) ? { coming: true } : {}),
          },
          now,
        )
      : // Leaving, or Homebound with the banner kept: your usual check-ins.
        createReminder(
          { id: `travel-${now}`, source: 'travel', recipientId: p.defaultRecipient },
          now,
        );
  // Reuses the banner already showing (one Arrive banner at a time), or starts it.
  const activityId = await showActivity(next);
  await save(
    activityId
      ? transition(next, { type: 'activate', activityId }, now)
      : transition(next, { type: 'complete' }, now),
  );
}

/**
 * Entered a saved place (from the background geofence task). A traveling banner keeps all its
 * check-ins, with this place's first and highlighted. A "checked in" banner is left alone:
 * being near a place isn't the same as being there. Never starts a banner (iOS doesn't allow
 * that from the background, and a dismissed one should stay gone).
 */
async function highlightArrivalNow(presetId: string) {
  const current = await readReminder();
  // Really on the Lock Screen, not just on record (a swiped-away one isn't).
  const showing =
    isOnLockScreen(current) && current.source !== 'checkedIn' && (await stillShowing(current));
  // Got home after Homebound with no banner up (not kept, or dismissed): Arrive can't start one
  // from the background, so the service starts "Made it home?" with just Home.
  if (presetId === HOME_PRESET_ID) {
    const heading = await read<number>(HEADING_HOME_KEY, 0);
    if (heading) await write(HEADING_HOME_KEY, 0);
    if (!showing && heading && Date.now() - heading < HEADING_HOME_FOR) {
      const p = await prefs();
      if (liveActivitiesAvailable && p.smartCheckIn && (await hasAccessCached())) {
        await write(HOME_PUSH_KEY, Date.now());
        await startHomeArrival(bannerLook(p)).catch(() => write(HOME_PUSH_KEY, 0));
      }
      return;
    }
  }
  if (!showing) return;
  if (current.highlightPresetId === presetId && current.arrived) return;
  const next: Reminder = {
    ...current,
    highlightPresetId: presetId,
    arrived: true,
    updatedAt: Date.now(),
  };
  await save(next);
  await showActivity(next);
}

// ---- Development only ---------------------------------------------------------------------

/** Simulates leaving a place: a reminder becomes due after a few seconds. */
async function simulateDepartureNow(seconds = 10) {
  const p = await prefs();
  const now = Date.now();
  await localNotice(
    DEPARTURE_TITLE,
    await departureBodyFor(p.defaultRecipient),
    { kind: 'departure', placeId: '', recipientId: p.defaultRecipient, reminder: '1' },
    seconds,
    'departure-test',
  );
  await save(
    createReminder(
      {
        id: `test-${now}`,
        source: 'test',
        placeName: 'Test place',
        recipientId: p.defaultRecipient,
      },
      now,
      seconds * 1000,
    ),
  );
}
/** Pushes a visible change to the running Live Activity. */
async function updateTestActivityNow() {
  const [first] = await instances();
  if (!first) throw new Error('No Arrive Live Activity is running. Start one first.');
  await first.update({
    ...(await props(
      (await readReminder()) || createReminder({ id: 'x', source: 'test' }, Date.now()),
    )),
    title: `Updated ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}`,
  });
}

/**
 * ✕ on the Lock Screen while Arrive is running. The patched expo-widgets intent already
 * ended the activity natively; this records the dismissal right away (and ends it here too,
 * in case the native step didn't run).
 */
async function handleActivityButtonNow(target: string) {
  if (target === 'end') await dismissReminderNow();
}
/** Starts listening for Lock Screen button taps. Returns a function that stops. */
export function watchActivityButtons() {
  if (!liveActivitiesAvailable) return () => {};
  let stop: (() => void) | undefined;
  let stopped = false;
  // Imported lazily for the same reason as the factory.
  void import('expo-widgets')
    .then(({ addUserInteractionListener }) => {
      if (stopped) return;
      const sub = addUserInteractionListener((e) => {
        // A Live Activity button reports the activity's id as its source, not its name.
        // Arrive has one Live Activity and the Lock Screen widget has no buttons, so any
        // of these targets is the reminder's.
        if (e.target === 'end') void handleActivityButton(e.target).catch(() => {});
      });
      stop = () => sub.remove();
    })
    .catch(() => {});
  return () => {
    stopped = true;
    stop?.();
  };
}
const handleActivityButton = serial(handleActivityButtonNow);

export const scheduleDepartureReminder = serial(scheduleDepartureReminderNow);
export const cancelPendingReminder = serial(cancelPendingReminderNow);
export const cancelScheduledReminder = serial(cancelScheduledReminderNow);
export const startReminder = serial(startReminderNow);
export const reconcileReminder = serial(reconcileReminderNow);
export const markCheckingIn = serial(markCheckingInNow);
export const cancelCheckingIn = serial(cancelCheckingInNow);
export const completeReminder = serial(completeReminderNow);
export const dismissReminder = serial(dismissReminderNow);
export const simulateDeparture = serial(simulateDepartureNow);
export const updateTestActivity = serial(updateTestActivityNow);
export const afterCheckIn = serial(afterCheckInNow);
export const highlightArrival = serial(highlightArrivalNow);
/** Developer test: the reminder runs out now, as if its time had passed. */
export const expireReminder = serial(async () => {
  const r = await readReminder();
  if (!isOpen(r)) throw new Error('No reminder is open. Start one first.');
  await save({ ...r, expiresAt: Date.now() - 1 });
  return reconcileReminderNow();
});
