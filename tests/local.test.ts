import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createComposer, historyForResult } from '../src/lib/composer';
import { decodePerson, encodePerson, normalizePhone } from '../src/lib/people';
import { recentHistory, latestSent, HISTORY_TTL } from '../src/lib/history';
import { invitationMessage } from '../src/lib/invitation';
import type { HistoryEntry } from '../src/lib/types';
const now = Date.parse('2026-09-22T18:00:00Z');
const draft = {
  id: 'one',
  recipientName: 'Sarah',
  presetName: 'Gym',
  icon: 'gym',
  color: 'mint',
  preparedText: 'Arrived!',
  timestamp: new Date(now).toISOString(),
} as const;
test('phone numbers are normalized, validated and never guessed from a region', () => {
  assert.equal(normalizePhone('+1 (312) 555-0123'), '+13125550123');
  for (const bad of ['3125550123', '+123', '+13125550123;evil', '+13125550123 ext 4'])
    assert.throws(() => normalizePhone(bad));
});
test('QR round trip contains only a version and chosen name/phone', () => {
  const raw = encodePerson({ name: ' Sarah ', phone: '+1 (312) 555-0123' });
  assert.deepEqual(JSON.parse(raw), { version: 1, name: 'Sarah', phone: '+13125550123' });
  assert.deepEqual(decodePerson(raw), { name: 'Sarah', phone: '+13125550123' });
});
test('Smart Reminder QR adds only a temporary anonymous pairing token', () => {
  const token = 'a'.repeat(43);
  const raw = encodePerson({ name: 'Sarah', phone: '+13125550123' }, token);
  assert.deepEqual(JSON.parse(raw), {
    version: 2,
    name: 'Sarah',
    phone: '+13125550123',
    pairToken: token,
  });
  assert.deepEqual(decodePerson(raw), {
    name: 'Sarah',
    phone: '+13125550123',
    pairToken: token,
  });
});
test('QR import rejects malformed, oversized, unsupported and unexpected data', () => {
  for (const raw of [
    'https://example.com',
    '[]',
    'null',
    'x'.repeat(513),
    JSON.stringify({ version: 2, name: 'Sarah', phone: '+13125550123' }),
    JSON.stringify({ version: 1, name: 'Sarah', phone: 'bad' }),
    JSON.stringify({ version: 1, name: 'Sarah', phone: '+13125550123', redirect: 'evil' }),
    JSON.stringify({ version: 1, name: '\nSarah', phone: '+13125550123' }).replace(
      '\\nSarah',
      'Sarah\\nEvil',
    ),
  ])
    assert.throws(() => decodePerson(raw));
});
test('composer uses normalized phone and prepared text and suppresses concurrent opens', async () => {
  let opens = 0;
  let finish!: (value: { result: 'sent' }) => void;
  const send = createComposer({
    isAvailableAsync: async () => true,
    sendSMSAsync: async (phones, message) => {
      opens++;
      assert.deepEqual(phones, ['+13125550123']);
      assert.equal(message, 'Arrived!');
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  });
  const a = send('+1 (312) 555-0123', ' Arrived! '),
    b = send('+13125550123', 'Arrived!');
  assert.equal(a, b);
  await Promise.resolve();
  assert.equal(opens, 1);
  finish({ result: 'sent' });
  assert.equal(await a, 'sent');
});
test('unsupported messaging never opens or records a success', async () => {
  const send = createComposer({
    isAvailableAsync: async () => false,
    sendSMSAsync: async () => {
      throw new Error('must not open');
    },
  });
  await assert.rejects(send('+13125550123', 'Hi'), /unavailable/);
});
test('cancelled attempts are excluded; unknown attempts never become successful history', () => {
  assert.equal(historyForResult('cancelled', draft), null);
  const unknown = historyForResult('unknown', draft)!;
  assert.equal(unknown.status, 'unknown');
  assert.equal(latestSent([unknown], now), undefined);
  assert.equal(historyForResult('sent', draft)?.status, 'sent');
});
test('history strictly expires at 72 hours in UTC, orders newest first and rejects invalid dates', () => {
  const entry = (id: string, age: number, status: 'sent' | 'unknown' = 'sent'): HistoryEntry => ({
    ...draft,
    id,
    status,
    timestamp: new Date(now - age).toISOString(),
  });
  const list = [
    entry('old', HISTORY_TTL),
    entry('recent', 1000),
    entry('unknown', 0, 'unknown'),
    entry('keep', HISTORY_TTL - 1),
    entry('future', -1),
    { ...draft, id: 'invalid', status: 'sent' as const, timestamp: 'bad' },
  ];
  assert.deepEqual(
    recentHistory(list, now).map((e) => e.id),
    ['unknown', 'recent', 'keep'],
  );
  assert.equal(latestSent(list, now)?.id, 'recent');
  assert.equal(list.length, 6);
});
test('invitations accurately describe installed-app links and reject URL payloads', () => {
  assert.match(invitationMessage(), /only if you already have/);
  assert.match(invitationMessage('https://example.com/arrive'), /https:\/\/example.com\/arrive/);
  for (const url of [
    'https://example.com/?phone=123',
    'https://example.com/#phone=123',
    'http://example.com',
    'https://name:password@example.com',
  ]) {
    const message = invitationMessage(url);
    assert.match(message, /arrive:\/\/people/);
    assert.ok(!message.includes(url));
  }
});

import {
  CHECKING_IN_TIMEOUT,
  REMINDER_LIFETIME,
  createReminder,
  reconcile,
  transition,
} from '../src/lib/reminder';
const on = { running: 0, supported: true, enabled: true };
test('a departure reminder waits out its delay, then asks to start one Live Activity', () => {
  const r = createReminder(
    { id: 'visit-1', source: 'departure', placeName: 'Home' },
    now,
    5 * 60000,
  );
  assert.equal(r.phase, 'scheduled');
  assert.equal(reconcile(r, now + 60000, on).action, 'none');
  const due = reconcile(r, now + 5 * 60000, on);
  assert.equal(due.action, 'start');
  assert.equal(due.reminder?.phase, 'active');
  const shown = transition(due.reminder!, { type: 'activate', activityId: 'a1' }, now);
  assert.equal(reconcile(shown, now + 6 * 60000, { ...on, running: 1 }).action, 'update');
});
test('cancelling Messages keeps the reminder; only a confirmed send completes it', () => {
  const active = createReminder({ id: 'm', source: 'manual' }, now);
  const checking = transition(active, { type: 'checkIn' }, now);
  assert.equal(checking.phase, 'checkingIn');
  assert.equal(transition(checking, { type: 'cancelCheckIn' }, now).phase, 'active');
  const done = transition(checking, { type: 'complete' }, now);
  assert.equal(done.phase, 'completed');
  assert.equal(transition(done, { type: 'activate' }, now).phase, 'completed');
});
test('dismissed and expired reminders end any Live Activity and never restart', () => {
  const shown = transition(
    createReminder({ id: 'd', source: 'manual' }, now),
    { type: 'activate', activityId: 'a' },
    now,
  );
  const dismissed = transition(shown, { type: 'dismiss' }, now);
  assert.deepEqual(reconcile(dismissed, now, { ...on, running: 1 }).action, 'endAll');
  assert.equal(reconcile(dismissed, now, on).action, 'none');
  const late = reconcile(shown, now + REMINDER_LIFETIME + 1, { ...on, running: 1 });
  assert.equal(late.reminder?.phase, 'expired');
  assert.equal(late.action, 'endAll');
});
test('a Live Activity removed from the Lock Screen counts as dismissed', () => {
  const shown = transition(
    createReminder({ id: 'r', source: 'manual' }, now),
    { type: 'activate', activityId: 'a' },
    now,
  );
  const gone = reconcile(shown, now + 1000, on);
  assert.equal(gone.reminder?.phase, 'dismissed');
  assert.equal(gone.action, 'none');
});
test('without Live Activities the reminder still activates, with no activity calls', () => {
  const r = createReminder({ id: 'n', source: 'departure' }, now, 60000);
  const due = reconcile(r, now + 60000, { running: 0, supported: false, enabled: true });
  assert.equal(due.reminder?.phase, 'active');
  assert.equal(due.action, 'none');
  const off = reconcile(r, now + 60000, { running: 1, supported: true, enabled: false });
  assert.equal(off.action, 'endAll');
});
test('a stuck check-in returns to active, and coming back withdraws only a pending reminder', () => {
  const checking = transition(
    createReminder({ id: 's', source: 'manual' }, now),
    { type: 'checkIn' },
    now,
  );
  assert.equal(
    reconcile(checking, now + CHECKING_IN_TIMEOUT + 1, { ...on, running: 1 }).reminder?.phase,
    'active',
  );
  const pending = createReminder({ id: 'p', source: 'departure', placeId: 'home' }, now, 60000);
  assert.equal(transition(pending, { type: 'cancel' }, now).phase, 'inactive');
  assert.equal(transition(checking, { type: 'cancel' }, now).phase, 'checkingIn');
});

test('check-in links become send requests; other links are left alone', async () => {
  const { checkInLinkQuery, sendRequestFromQuery } = await import('../src/lib/send-request');
  const place = checkInLinkQuery('arrive://check-in?from=reminder&quick=1&preset=gym');
  assert.deepEqual(sendRequestFromQuery(place!), {
    presetId: 'gym',
    useDefault: false,
    recipientId: undefined,
    fromReminder: true,
  });
  // The widget and the banner itself name no check-in: Home just opens.
  assert.deepEqual(sendRequestFromQuery(checkInLinkQuery('arrive://check-in')!), {
    presetId: '',
    useDefault: false,
    recipientId: undefined,
    fromReminder: false,
  });
  // "Check In" with no places sends the default check-in.
  assert.equal(
    sendRequestFromQuery(checkInLinkQuery('arrive://check-in?from=reminder&quick=1')!).useDefault,
    true,
  );
  // An uncertain arrival never picks a destination.
  assert.equal(
    sendRequestFromQuery(checkInLinkQuery('/check-in?choose=1&preset=gym')!).presetId,
    '',
  );
  assert.equal(checkInLinkQuery('check-in?preset=my%20gym&recipient=a+b')!.preset, 'my gym');
  assert.equal(checkInLinkQuery('check-in?preset=my%20gym&recipient=a+b')!.recipient, 'a b');
  assert.equal(checkInLinkQuery('check-in?preset=%E0%A4%A')!.preset, undefined);
  for (const other of [
    'arrive://reminder?action=dismiss',
    '/widget',
    'arrive://',
    '',
    'https://x.y/check-in-now',
  ])
    assert.equal(checkInLinkQuery(other), null);
});

test('Smart Check-In: one schedule and switch for both triggers', async () => {
  const { activeOn, daysMask, departureTriggerOn, needsSmartService, separationTriggerOn } =
    await import('../src/lib/smart-checkin');
  const weekdays = { smartCheckIn: true, activeDays: [1, 2, 3, 4, 5] };
  const monday = new Date(2026, 8, 28, 9, 0);
  const saturday = new Date(2026, 9, 3, 9, 0);
  assert.equal(activeOn(weekdays, monday), true);
  // Saturday is off: a trigger that day does nothing.
  assert.equal(activeOn(weekdays, saturday), false);
  assert.equal(activeOn({ ...weekdays, smartCheckIn: false }, monday), false);
  assert.equal(daysMask([0, 1, 2, 3, 4, 5, 6]), 127);
  assert.equal(daysMask([1, 5]), 0b100010);
  assert.equal(daysMask([7, -1]), 0);
  const on = { smartCheckIn: true, departureReminders: true, smartReminders: false };
  assert.equal(departureTriggerOn(on, [{ enabled: true }]), true);
  // No remembered place, nothing to leave.
  assert.equal(departureTriggerOn(on, [{ enabled: false }]), false);
  assert.equal(separationTriggerOn(on), false);
  assert.equal(separationTriggerOn({ ...on, smartReminders: true }), true);
  // Turning Smart Check-In off silences both triggers and stops using the service.
  const off = { ...on, smartCheckIn: false, smartReminders: true };
  assert.equal(needsSmartService(off, [{ enabled: true }]), false);
  assert.equal(needsSmartService(on, []), false);
});

test('temporary anchor: a good fix, a drift-proof radius, once per exit', async () => {
  const { ANCHOR_SETTLE_MS, acceptableFix, anchorExitCounts, anchorRadius, insideRememberedPlace } =
    await import('../src/lib/anchor');
  assert.equal(acceptableFix(20), true);
  // A rough fix isn't a place to anchor to.
  assert.equal(acceptableFix(120), false);
  assert.equal(acceptableFix(null), false);
  // Never smaller than iOS can reliably watch, and wider for a looser fix.
  assert.equal(anchorRadius(5), 150);
  assert.equal(anchorRadius(60), 230);
  assert.equal(anchorRadius(10_000), 400);
  const gym = { id: 'a', latitude: 41.88, longitude: -87.63, radius: 150, createdAt: 0 };
  // Drift right after checking in isn't leaving.
  assert.equal(anchorExitCounts(gym, ANCHOR_SETTLE_MS - 1), false);
  assert.equal(anchorExitCounts(gym, ANCHOR_SETTLE_MS + 1), true);
  // A repeated exit event for the same anchor starts nothing new.
  assert.equal(anchorExitCounts({ ...gym, exitedAt: 1 }, ANCHOR_SETTLE_MS + 1), false);
  assert.equal(anchorExitCounts(null, ANCHOR_SETTLE_MS + 1), false);
  // Checking in at a remembered Home needs no second, overlapping region.
  const home = { latitude: 41.9, longitude: -87.65, radius: 150, enabled: true };
  assert.equal(insideRememberedPlace({ latitude: 41.9001, longitude: -87.65 }, 150, [home]), true);
  assert.equal(insideRememberedPlace(gym, 150, [home]), false);
  assert.equal(
    insideRememberedPlace({ latitude: 41.9001, longitude: -87.65 }, 150, [
      { ...home, enabled: false },
    ]),
    false,
  );
});

test('"Coming" links are their own request, never the Home check-in', async () => {
  const { checkInLinkQuery, sendRequestFromQuery } = await import('../src/lib/send-request');
  const coming = sendRequestFromQuery(
    checkInLinkQuery('arrive://check-in?from=reminder&quick=1&coming=1')!,
  );
  assert.equal(coming.coming, true);
  assert.equal(coming.presetId, '');
  // It doesn't fall back to the default check-in.
  assert.equal(coming.useDefault, false);
  const home = sendRequestFromQuery(
    checkInLinkQuery('arrive://check-in?from=reminder&quick=1&preset=home')!,
  );
  assert.equal(home.coming, undefined);
  assert.equal(home.presetId, 'home');
});

test('the banner call button asks to call a person and never sends a check-in', async () => {
  const { checkInLinkQuery, sendRequestFromQuery, telUrl } =
    await import('../src/lib/send-request');
  const call = sendRequestFromQuery(
    checkInLinkQuery('arrive://check-in?from=reminder&call=1&recipient=p1')!,
  );
  assert.deepEqual(call, { presetId: '', call: true, recipientId: 'p1', fromReminder: true });
  assert.equal(telUrl('+1 (555) 010-2030'), 'tel:+15550102030');
  assert.equal(telUrl(''), null);
  const { initialPreferences } = await import('../src/lib/types');
  // On unless someone turns it off in Appearance.
  assert.equal(initialPreferences.activityCallButton, true);
});

test('the banner message button opens Messages empty and is never a check-in', async () => {
  const { checkInLinkQuery, sendRequestFromQuery, smsUrl } =
    await import('../src/lib/send-request');
  const text = sendRequestFromQuery(
    checkInLinkQuery('arrive://check-in?from=reminder&text=1&recipient=p1')!,
  );
  // No check-in named and no default to fall back on: nothing is sent or recorded.
  assert.deepEqual(text, { presetId: '', text: true, recipientId: 'p1', fromReminder: true });
  assert.equal(smsUrl('+1 (555) 010-2030'), 'sms:+15550102030');
  assert.equal(smsUrl(''), null);
  const { initialPreferences } = await import('../src/lib/types');
  assert.equal(initialPreferences.activityTextButton, true);
});

test('every check-in icon has a Lock Screen image of the same Lucide glyph', async () => {
  const fs = await import('node:fs');
  const { iconNames } = await import('../src/lib/types');
  const { widgetIconAsset } = await import('../src/lib/widget-icons');
  // What the app draws: the Lucide component each icon name uses.
  const icons = fs.readFileSync('src/design/icons.tsx', 'utf8');
  const appIcon = Object.fromEntries(
    [...icons.matchAll(/^\s+(\w+): (\w+),$/gm)].map(([, name, component]) => [name, component]),
  );
  // Lucide exports one icon under several names; resolve each to its glyph file.
  const lucide = fs.readFileSync(
    'node_modules/lucide-react-native/dist/esm/lucide-react-native.mjs',
    'utf8',
  );
  const glyph = (component: string) =>
    lucide.match(
      new RegExp(`default as ${component}\\b[^;]*?from '\\./icons/([\\w-]+)\\.mjs'`),
    )?.[1];
  // What the banner draws: images exported from these glyphs by scripts/create-widget-icons.cjs.
  const exported: Record<string, string> = JSON.parse(
    fs.readFileSync('assets/widgets/preset-icons.json', 'utf8'),
  );
  assert.deepEqual(Object.keys(exported).sort(), [...iconNames].sort());
  for (const name of iconNames) {
    assert.ok(appIcon[name], `${name} has no icon in the app`);
    assert.equal(exported[name], glyph(appIcon[name]), `${name} differs on the Lock Screen`);
    for (const suffix of ['', '@2x', '@3x'])
      assert.ok(fs.existsSync(`assets/widgets/preset-${name}${suffix}.png`), `${name}${suffix}`);
    assert.equal(widgetIconAsset(name), `ArrivePreset${name[0].toUpperCase()}${name.slice(1)}`);
  }
});

test('icon search finds icons by name or keyword, best match first', async () => {
  const { iconKeywords, searchIcons } = await import('../src/lib/icon-keywords');
  const { iconNames } = await import('../src/lib/types');
  // Every icon is searchable.
  assert.deepEqual(Object.keys(iconKeywords).sort(), [...iconNames].sort());
  assert.equal(searchIcons('coffee')[0], 'coffee');
  assert.ok(searchIcons('cafe').includes('coffee'));
  // Accents and capitals don't matter.
  assert.ok(searchIcons('CAFÉ').includes('coffee'));
  // Starts of words match, including inside phrases like "ice cream".
  assert.ok(searchIcons('ice').includes('dessert'));
  assert.ok(searchIcons('cream').includes('dessert'));
  assert.ok(searchIcons('vet').includes('pet'));
  // Every word typed has to match.
  assert.deepEqual(searchIcons('dog park'), ['dog']);
  assert.deepEqual(searchIcons('zzz'), []);
  assert.deepEqual(searchIcons('   '), []);
  // A name match ranks above a keyword match.
  assert.equal(searchIcons('school')[0], 'school');
});

test('paywall wording comes from the store’s offer', async () => {
  const { cachedAccessValid, trialLabel, yearlySavings } = await import('../src/lib/paywall');
  const free = { price: 0, cycles: 1 };
  assert.equal(
    trialLabel({ ...free, periodUnit: 'DAY', periodNumberOfUnits: 7 }),
    '7-day free trial',
  );
  assert.equal(
    trialLabel({ ...free, periodUnit: 'WEEK', periodNumberOfUnits: 1 }),
    '7-day free trial',
  );
  assert.equal(
    trialLabel({ ...free, periodUnit: 'MONTH', periodNumberOfUnits: 1 }),
    '1-month free trial',
  );
  // A paid intro price, or none, is not a free trial.
  assert.equal(
    trialLabel({ price: 0.99, cycles: 1, periodUnit: 'MONTH', periodNumberOfUnits: 1 }),
    null,
  );
  assert.equal(trialLabel(null), null);
  // $1.99/mo vs $19.99/yr: 16% less than paying monthly.
  assert.equal(yearlySavings(1.99, 19.99), 16);
  assert.equal(yearlySavings(1.99, 30), null);
  assert.equal(yearlySavings(0, 19.99), null);
  // The cached entitlement counts only while active and unexpired.
  const now = Date.parse('2026-11-15T12:00:00Z');
  assert.equal(cachedAccessValid({ active: true, expiresAt: now + 1 }, now), true);
  assert.equal(cachedAccessValid({ active: true, expiresAt: now - 1 }, now), false);
  assert.equal(cachedAccessValid({ active: true, expiresAt: null }, now), true);
  assert.equal(cachedAccessValid({ active: false, expiresAt: null }, now), false);
  assert.equal(cachedAccessValid(null, now), false);
  // Past its renewal date but set to renew: still counts for a week, until Arrive can ask.
  const { RENEWAL_GRACE_MS } = await import('../src/lib/paywall');
  const renewing = { active: true, expiresAt: now - 1, willRenew: true };
  assert.equal(cachedAccessValid(renewing, now), true);
  assert.equal(cachedAccessValid(renewing, now + RENEWAL_GRACE_MS), false);
  assert.equal(cachedAccessValid({ ...renewing, willRenew: false }, now), false);
  assert.equal(cachedAccessValid({ ...renewing, active: false }, now), false);
});

test('a departure the service starts by push never gets a second banner from Arrive', async () => {
  const { CHECKED_IN_LIFETIME, isOnLockScreen } = await import('../src/lib/reminder');
  const remote = createReminder(
    { id: 'push-1', source: 'departure', remote: true },
    now,
    5 * 60000,
  );
  // Due, but the push hasn't landed: wait, don't start one.
  const waiting = reconcile(remote, now + 5 * 60000, on);
  assert.equal(waiting.action, 'none');
  assert.equal(waiting.reminder?.phase, 'active');
  // Not on the Lock Screen yet, so it doesn't block anything else.
  assert.equal(isOnLockScreen(waiting.reminder), false);
  // The pushed banner is there: adopt and restyle it.
  assert.equal(
    reconcile(waiting.reminder, now + 6 * 60000, { ...on, running: 1 }).action,
    'update',
  );
  // "Checked in" lasts a whole stay.
  const checkedIn = createReminder({ id: 'c', source: 'checkedIn', atName: 'Work' }, now);
  assert.equal(checkedIn.expiresAt - now, CHECKED_IN_LIFETIME);
});

test('Leaving names where you checked in, and drops the placeholder when there is none', async () => {
  const { leavingText } = await import('../src/lib/domain');
  // Empty: Arrive names the place itself, or leaves it out (after Other).
  assert.equal(leavingText('', 'Work'), 'Leaving work now');
  assert.equal(leavingText('  ', 'Grocery Store'), 'Leaving grocery store now');
  assert.equal(leavingText('', ''), 'Leaving now');
  assert.equal(leavingText('', undefined), 'Leaving now');
  // Your own words go as written.
  assert.equal(leavingText('Off to see you ❤️', 'Work'), 'Off to see you ❤️');
  // A placeholder kept from an older version still fills in.
  assert.equal(leavingText('Leaving [location] now', 'Work'), 'Leaving work now');
  assert.equal(leavingText('On my way from [Location]', undefined), 'On my way from');
  assert.equal(leavingText('Heading out ❤️', 'Gym'), 'Heading out ❤️');
});

test('Leaving links are their own request too', async () => {
  const { checkInLinkQuery, sendRequestFromQuery } = await import('../src/lib/send-request');
  const leaving = sendRequestFromQuery(
    checkInLinkQuery('arrive://check-in?from=reminder&quick=1&leaving=1')!,
  );
  assert.equal(leaving.leaving, true);
  assert.equal(leaving.useDefault, false);
  assert.equal(leaving.coming, undefined);
});

test('arriving at a saved place: one notification, not when passing by, settling or too soon', async () => {
  const { ARRIVAL_COOLDOWN_MS, MONITORING_SETTLE_MS, arrivalDecision, arrivalNotice } =
    await import('../src/lib/smart-checkin');
  const work = { id: 'work', radius: 150 };
  const t = 10 * 60 * 60_000;
  const decide = (current: Parameters<typeof arrivalDecision>[0]['current'], at = t) =>
    arrivalDecision({ place: work, current, monitoringStartedAt: 0, now: at });
  assert.equal(decide(null), 'notify');
  // Monitoring just (re)started: iOS reports places you're already in. Not an arrival.
  assert.equal(
    arrivalDecision({ place: work, current: null, monitoringStartedAt: t - 1000, now: t }),
    'skip',
  );
  assert.equal(
    arrivalDecision({
      place: work,
      current: null,
      monitoringStartedAt: t - MONITORING_SETTLE_MS,
      now: t,
    }),
    'notify',
  );
  // One shown a minute ago: cooldown. Long ago: fine.
  assert.equal(decide({ placeId: 'gym', radius: 100, dueAt: t - 60_000 }), 'skip');
  assert.equal(decide({ placeId: 'gym', radius: 100, dueAt: t - ARRIVAL_COOLDOWN_MS }), 'notify');
  // Overlapping places, one still waiting: the smaller place wins, the bigger one doesn't.
  assert.equal(decide({ placeId: 'campus', radius: 400, dueAt: t + 60_000 }), 'notify');
  assert.equal(decide({ placeId: 'desk', radius: 80, dueAt: t + 60_000 }), 'skip');
  assert.equal(decide({ placeId: 'work', radius: 150, dueAt: t + 60_000 }), 'skip');
  assert.deepEqual(arrivalNotice('Sarah', 'Work', false), {
    title: 'Let Sarah know you made it to Work',
  });
  assert.deepEqual(arrivalNotice('Sarah', 'Home', true), {
    title: 'Let Sarah know you’re home',
  });
});

test('arriving: a notification only once the traveling banner is gone', async () => {
  const { bannerCoversArrival, createReminder, transition } = await import('../src/lib/reminder');
  const now = 1_000_000;
  const travel = transition(
    createReminder({ id: 'a', source: 'smart', recipientId: 'p' }, now),
    { type: 'activate', activityId: 'x' },
    now,
  );
  // The banner is up and moves Home first: no notification.
  assert.equal(bannerCoversArrival(1, travel), true);
  // One the service pushed that Arrive hasn't adopted yet still counts.
  assert.equal(bannerCoversArrival(1, null), true);
  // Dismissed (nothing on the Lock Screen any more), or it ended: notify.
  assert.equal(bannerCoversArrival(0, transition(travel, { type: 'dismiss' }, now)), false);
  assert.equal(bannerCoversArrival(0, null), false);
  // A "checked in" banner doesn't offer arrivals: notify.
  const checkedIn = transition(
    createReminder({ id: 'b', source: 'checkedIn', recipientId: 'p' }, now),
    { type: 'activate', activityId: 'y' },
    now,
  );
  assert.equal(bannerCoversArrival(1, checkedIn), false);
});
test('Home asks to be added only while Smart Check-In is on and there is no Home', async () => {
  const { homeMissing, addHomeTimes } = await import('../src/lib/smart-checkin');
  const on = { onboardingDone: true, smartCheckIn: true };
  assert.equal(homeMissing(on, []), true);
  assert.equal(homeMissing(on, [{ presetId: 'work' }]), true);
  assert.equal(homeMissing(on, [{ presetId: 'home' }]), false);
  assert.equal(homeMissing({ ...on, smartCheckIn: false }, []), false);
  assert.equal(homeMissing({ ...on, onboardingDone: false }, []), false);
  // 6 PM the next day, then 6 PM three days later.
  const from = new Date(2026, 11, 2, 21, 30).getTime();
  assert.deepEqual(addHomeTimes(from), [
    new Date(2026, 11, 3, 18).getTime(),
    new Date(2026, 11, 6, 18).getTime(),
  ]);
});
test('the "all set" modal waits for a person, a watched Home, Always location and Plus', async () => {
  const { bannerReady } = await import('../src/lib/smart-checkin');
  const all = {
    prefs: { onboardingDone: true, smartCheckIn: true, departureReminders: true },
    places: [{ presetId: 'home', enabled: true }],
    people: [{}],
    alwaysLocation: true,
    plus: true,
  };
  assert.equal(bannerReady(all), true);
  assert.equal(bannerReady({ ...all, people: [] }), false);
  assert.equal(bannerReady({ ...all, places: [] }), false);
  assert.equal(bannerReady({ ...all, places: [{ presetId: 'work', enabled: true }] }), false);
  assert.equal(bannerReady({ ...all, places: [{ presetId: 'home', enabled: false }] }), false);
  assert.equal(bannerReady({ ...all, alwaysLocation: false }), false);
  assert.equal(bannerReady({ ...all, plus: false }), false);
  assert.equal(bannerReady({ ...all, prefs: { ...all.prefs, smartCheckIn: false } }), false);
  assert.equal(bannerReady({ ...all, prefs: { ...all.prefs, departureReminders: false } }), false);
  assert.equal(bannerReady({ ...all, prefs: { ...all.prefs, onboardingDone: false } }), false);
});
test('confirmations use just the first name', async () => {
  const { firstName } = await import('../src/lib/domain');
  assert.equal(firstName('Sarah Lee'), 'Sarah');
  assert.equal(firstName('  Mom  '), 'Mom');
  assert.equal(firstName('Mary Ann Smith'), 'Mary');
});
test('the banner keeps every favourite beside the highlighted Home, five tiles at most', async () => {
  const { bannerChoices, bannerLabel } = await import('../src/lib/domain');
  const p = (id: string) => ({ id });
  const home = p('home');
  // Three favourites and Home highlighted: all four show (it used to drop one).
  assert.deepEqual(
    bannerChoices([p('work'), p('gym'), p('coffee')], home, false).map((x) => x.id),
    ['home', 'work', 'gym', 'coffee'],
  );
  // Four favourites and Home: five tiles.
  assert.equal(bannerChoices([p('a'), p('b'), p('c'), p('d')], home, false).length, 5);
  // Home already a favourite: it moves to the front, not twice.
  assert.deepEqual(
    bannerChoices([p('work'), home], home, false).map((x) => x.id),
    ['home', 'work'],
  );
  // Homebound takes one of the five.
  assert.equal(bannerChoices([p('a'), p('b'), p('c'), p('d')], home, true).length, 4);
  // Long names are cut short under the icon.
  assert.equal(bannerLabel('Pickleball'), 'Pickleball');
  assert.equal(bannerLabel('Grandma and Grandpa'), 'Grandma and…');
  assert.equal(bannerLabel('Grandma and Grandpa').length, 12);
  assert.equal(bannerLabel('Coffee shops'), 'Coffee shops');
});
test('vacation mode lasts the days picked, then ends by itself', async () => {
  const { onVacation, vacationOver, vacationEnd, opensMessagesAfterCheckIn } =
    await import('../src/lib/smart-checkin');
  const now = new Date(2026, 11, 4, 9).getTime();
  const day = 86_400_000;
  assert.equal(vacationEnd(3, now), now + 3 * day);
  assert.equal(vacationEnd(0, now), 0);
  const threeDays = { vacationMode: true, pausedUntil: vacationEnd(3, now) };
  assert.equal(onVacation(threeDays, now + day), true);
  assert.equal(vacationOver(threeDays, now + day), false);
  // Its days are up: no longer on vacation, and it's time to end it.
  assert.equal(onVacation(threeDays, now + 3 * day), false);
  assert.equal(vacationOver(threeDays, now + 3 * day), true);
  // Until turned off: never over by itself.
  const untilOff = { vacationMode: true, pausedUntil: 0 };
  assert.equal(onVacation(untilOff, now + 365 * day), true);
  assert.equal(vacationOver(untilOff, now + 365 * day), false);
  assert.equal(onVacation({ vacationMode: false, pausedUntil: 0 }, now), false);
  // Opening Messages after a check-in is its own setting, not part of vacation mode.
  assert.equal(opensMessagesAfterCheckIn({ stayInArriveAfterCheckIn: false }), true);
  assert.equal(opensMessagesAfterCheckIn({ stayInArriveAfterCheckIn: true }), false);
});
test('getting home with the banner up offers only Home; heading home doesn’t', async () => {
  const { arrivedHome } = await import('../src/lib/reminder');
  // Arrive noticed you get home while the banner was up.
  assert.equal(
    arrivedHome({ source: 'departure', arrived: true, highlightPresetId: 'home' }),
    true,
  );
  assert.equal(arrivedHome({ source: 'travel', arrived: true, highlightPresetId: 'home' }), true);
  // After tapping Homebound: Home is first, but you're not there yet.
  assert.equal(arrivedHome({ source: 'travel', highlightPresetId: 'home' }), false);
  // Arriving somewhere else keeps every check-in.
  assert.equal(arrivedHome({ source: 'travel', arrived: true, highlightPresetId: 'work' }), false);
  // A "checked in" banner is left alone.
  assert.equal(
    arrivedHome({ source: 'checkedIn', arrived: true, highlightPresetId: 'home' }),
    false,
  );
});
