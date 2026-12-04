import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  arrivalDecision,
  activityPresets,
  activityShortcuts,
  distance,
  HOME_ICONS,
  isBuiltIn,
  OTHER_ICONS,
  singleFlight,
  sortedPresets,
  suggestedMessage,
  validCoordinates,
  validatePreset,
  withBuiltIns,
} from '../src/lib/domain';
import { initialPresets, type Place, type Visit } from '../src/lib/types';
const place: Place = {
  id: 'home',
  name: 'Home',
  address: 'Home',
  latitude: 41,
  longitude: -87,
  radius: 150,
  presetId: 'home',
  recipientId: 'person',
  enabled: true,
  departureReminder: true,
};
const now = Date.now();
const visit: Visit = {
  inside: false,
  lastAction: now - 3600000,
  exitedAt: now - 1800000,
  visitId: 'old',
};
const fix = { latitude: 41, longitude: -87, accuracy: 10, timestamp: now, speed: 0 };
test('presets work without physical destinations; validate names and messages', () => {
  initialPresets.forEach(validatePreset);
  assert.throws(() => validatePreset({ name: ' ', message: 'hi' }));
  assert.throws(() => validatePreset({ name: 'Gym', message: ' ' }));
  assert.throws(() => validatePreset({ name: 'Gym', message: 'x'.repeat(501) }));
  assert.equal(suggestedMessage(' Gym '), "I've arrived at Gym! ❤️");
});
test('Home, then Other, come first, and favorites never reorder My check-ins', () => {
  const list = initialPresets.map((p) => ({ ...p, favorite: p.id === 'coffee' }));
  assert.deepEqual(
    sortedPresets(list).map((preset) => preset.id),
    ['home', 'elsewhere', 'work', 'grocery', 'gym', 'coffee'],
  );
});
test('activity order keeps new presets, ignores removed ids, and never offers Home', () => {
  assert.deepEqual(
    activityPresets(initialPresets, ['coffee', 'missing', 'home']).map((preset) => preset.id),
    ['coffee', 'elsewhere', 'work', 'grocery', 'gym'],
  );
});
test('activity shortcuts include every favorite and adapt from two to four, never Home', () => {
  const favorite = (count: number) => {
    const ids = initialPresets.filter((p) => p.id !== 'home').map((p) => p.id);
    return initialPresets.map((preset) => ({
      ...preset,
      favorite: ids.indexOf(preset.id) >= 0 && ids.indexOf(preset.id) < count,
    }));
  };
  assert.deepEqual(
    activityShortcuts(favorite(0), []).map((preset) => preset.id),
    ['elsewhere', 'work'],
  );
  assert.equal(activityShortcuts(favorite(4), []).length, 4);
  assert.equal(activityShortcuts(favorite(5), []).length, 4);
  assert.deepEqual(
    activityShortcuts(favorite(4), ['coffee', 'home', 'gym', 'grocery', 'work']).map(
      (preset) => preset.id,
    ),
    ['gym', 'grocery', 'work', 'elsewhere'],
  );
  // Even a Home saved as a favorite by an older version isn't a regular tile.
  const homeFavorite = initialPresets.map((p) => ({ ...p, favorite: p.id === 'home' }));
  assert.ok(!activityShortcuts(homeFavorite, []).some((p) => p.id === 'home'));
});
test('Home and Other are built in: restored, renamed back, own icons, Home never a favorite', () => {
  const others = initialPresets.filter((p) => p.id !== 'home' && p.id !== 'elsewhere');
  const old = [
    ...others,
    {
      ...initialPresets.find((p) => p.id === 'home')!,
      name: 'Casa',
      icon: 'gym' as const,
      favorite: true,
    },
  ];
  const fixed = withBuiltIns(old, initialPresets);
  const home = fixed.find((p) => p.id === 'home')!;
  const other = fixed.find((p) => p.id === 'elsewhere')!;
  assert.deepEqual(
    [home.name, home.icon, home.favorite, home.color],
    ['Home', 'home', false, 'stone'],
  );
  // Other was removed: it's back, as first installed.
  assert.deepEqual([other.name, other.icon], ['Other', 'pin']);
  assert.equal(fixed.length, initialPresets.length);
  // An icon from its own set is kept; everything else is left alone.
  assert.equal(withBuiltIns([{ ...home, icon: 'castle' }], [])[0].icon, 'castle');
  assert.ok(HOME_ICONS.every((icon) => !OTHER_ICONS.includes(icon)));
  assert.deepEqual(
    withBuiltIns(others, []).map((p) => p.name),
    others.map((p) => p.name),
  );
  assert.equal(isBuiltIn('home') && isBuiltIn('elsewhere') && !isBuiltIn('work'), true);
});
test('a specific arrival reminder requires an isolated place and a fresh precise fix', () => {
  assert.equal(arrivalDecision(place, [place], visit, now, fix), 'ask');
  assert.equal(arrivalDecision({ ...place, enabled: false }, [place], visit, now, fix), 'ignore');
  for (const f of [
    undefined,
    { ...fix, accuracy: 100 },
    { ...fix, accuracy: -1 },
    { ...fix, timestamp: now - 60000 },
    { ...fix, latitude: 41.002 },
  ])
    assert.equal(arrivalDecision(place, [place], visit, now, f), 'ambiguous');
});
test('overlapping places ask even when one center is closer', () => {
  assert.equal(
    arrivalDecision(
      place,
      [place, { ...place, id: 'trampoline', longitude: -87.0005 }],
      visit,
      now,
      fix,
    ),
    'ambiguous',
  );
});
test('duplicate entries, short departures and cooldowns suppress repeated arrivals', () => {
  assert.equal(arrivalDecision(place, [place], { ...visit, inside: true }, now, fix), 'ignore');
  assert.equal(
    arrivalDecision(place, [place], { ...visit, exitedAt: now - 60000 }, now, fix),
    'ignore',
  );
  assert.equal(
    arrivalDecision(place, [place], { ...visit, lastAction: now - 120000 }, now, fix),
    'ignore',
  );
});
test('a fresh visit is eligible after a genuine exit and cooldown', () =>
  assert.equal(arrivalDecision(place, [place], visit, now, fix), 'ask'));
test('coordinates and distances are validated', () => {
  assert.equal(distance(place, place), 0);
  assert.ok(distance(place, { ...place, latitude: 42 }) > 110000);
  assert.equal(validCoordinates(91, 0), false);
  assert.equal(validCoordinates(NaN, 0), false);
  assert.equal(validCoordinates(0, 0), true);
});
test('rapid send requests share a single pending operation', async () => {
  let sends = 0;
  let resolve!: (n: number) => void;
  const send = singleFlight(async () => {
    sends++;
    return new Promise<number>((r) => {
      resolve = r;
    });
  });
  const first = send();
  const second = send();
  assert.equal(first, second);
  assert.equal(sends, 1);
  resolve(1);
  assert.equal(await first, 1);
});
test('a failed operation remains retryable', async () => {
  let count = 0;
  const send = singleFlight(async () => {
    if (++count === 1) throw new Error('offline');
    return 'accepted';
  });
  await assert.rejects(send(), /offline/);
  assert.equal(await send(), 'accepted');
});
test('onboarding keeps the starter check-ins picked, as favorites up to the banner’s four', async () => {
  const { withStarters } = await import('../src/lib/domain');
  const { starterChoices, STARTER_PICKS } = await import('../src/lib/types');
  const ids = (picked: string[]) =>
    withStarters(initialPresets, picked, starterChoices).map((p) => p.id);
  // The defaults not picked go; Home and Other always stay.
  assert.deepEqual(ids(STARTER_PICKS), ['elsewhere', 'home', 'work', 'grocery']);
  assert.deepEqual(ids([]), ['elsewhere', 'home']);
  // Offered order, whatever order they were tapped in.
  assert.deepEqual(ids(['school', 'gym']), ['elsewhere', 'home', 'school', 'gym']);
  // The banner's favorites are the first four picked, in the order offered; Other isn't one.
  const all = withStarters(
    initialPresets,
    starterChoices.map((c) => c.id),
    starterChoices,
  );
  assert.deepEqual(
    all.filter((p) => p.favorite).map((p) => p.id),
    starterChoices.slice(0, 4).map((c) => c.id),
  );
  assert.deepEqual(
    withStarters(initialPresets, ['park', 'school'], starterChoices)
      .filter((p) => p.favorite)
      .map((p) => p.id),
    ['school', 'park'],
  );
  assert.deepEqual(
    all.map((p) => p.order),
    all.map((_, i) => i),
  );
});
