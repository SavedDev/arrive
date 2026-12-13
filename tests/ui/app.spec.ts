import { test, expect } from '@playwright/test';
// These tests start as someone who's already set up; onboarding.spec.ts covers a new install.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('arrive:preferences'))
      localStorage.setItem('arrive:preferences', JSON.stringify({ onboardingDone: true }));
  });
});
test('backendless home and native messaging unavailable on web are honest', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  await expect(page.getByText('LAST CHECK-IN')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/home-mobile.png', fullPage: true });
  // Check-ins are sent from the Lock Screen banner; here a tap edits. No hint needed.
  await expect(page.getByText(/to edit$/)).toHaveCount(0);
  // Everyone who reaches Home has Arrive Plus, so it isn't advertised there.
  await expect(page.getByRole('button', { name: 'Open Arrive Plus' })).toHaveCount(0);
  await expect(page.getByText('Check in right from your Lock Screen.')).toHaveCount(0);
  // Sent the way the Lock Screen banner sends it.
  await page.goto('/check-in?preset=gym');
  await expect(page.getByText('Add your person first', { exact: false })).toBeVisible();
  await page.goto('/person');
  await page.getByLabel('Person’s name', { exact: true }).fill('Sarah');
  await page.getByLabel('Phone number', { exact: true }).fill('+1 (312) 555-0123');
  await page.getByRole('button', { name: 'Confirm and save person' }).click();
  await page.goto('/');
  await expect(page.getByText('Sarah', { exact: true })).toBeVisible();
  // Sent the way the Lock Screen banner sends it.
  await page.goto('/check-in?preset=gym');
  await expect(page.getByText(/Messaging is unavailable/)).toBeVisible();
  await page.goto('/history');
  await expect(page.getByText('No check-ins yet!')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Lock Screen preview reorders before the dragged icon is released', async ({ page }) => {
  await page.goto('/');
  const other = page.locator('[aria-label^="Other, position"]');
  const work = page.locator('[aria-label^="Work, position"]');
  await expect(other).toHaveAttribute('aria-label', /position 1 of 3/);
  // The preview sits at the bottom of Home, which can run past a short window.
  await other.scrollIntoViewIfNeeded();
  const from = await other.boundingBox();
  const to = await work.boundingBox();
  expect(from).not.toBeNull();
  expect(to).not.toBeNull();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to!.x + to!.width / 2 + 8, to!.y + to!.height / 2, { steps: 8 });
  // The held item stays under the pointer while its neighbor animates into the open slot.
  await expect
    .poll(async () => (await work.boundingBox())?.x ?? Number.POSITIVE_INFINITY)
    .toBeLessThan((from!.x + to!.x) / 2);
  await page.mouse.up();
  await expect(other).toHaveAttribute('aria-label', /position 2 of 3/);
  await page.reload();
  await expect(other).toHaveAttribute('aria-label', /position 2 of 3/);
});
test('create, customize, persist, favorite and delete a shortcut', async ({ page }) => {
  await page.goto('/preset');
  await page.getByLabel('Name', { exact: true }).fill('Pickleball');
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue(
    "I've arrived at Pickleball! ❤️",
  );
  // Clear empties the suggested message, ready to type your own.
  await page.getByRole('button', { name: 'Clear message', exact: true }).click();
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Clear message', exact: true })).toHaveCount(0);
  await page.getByLabel('Message', { exact: true }).fill('Made it! See you later ❤️');
  await page.getByLabel('Name', { exact: true }).fill('Courts');
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue(
    'Made it! See you later ❤️',
  );
  await page.getByRole('button', { name: 'See more icons', exact: true }).click();
  await expect(page.getByText('Food & drink', { exact: true })).toBeVisible();
  // Searching by keyword narrows the list; clearing it brings the categories back.
  await page.getByLabel('Search icons', { exact: true }).fill('ice cream');
  await expect(page.getByRole('button', { name: 'dessert icon', exact: true })).toBeVisible();
  await expect(page.getByText('Food & drink', { exact: true })).toHaveCount(0);
  await page.getByLabel('Search icons', { exact: true }).fill('zzz');
  await expect(page.getByText(/No icons match/)).toBeVisible();
  await page.getByRole('button', { name: 'Clear search', exact: true }).click();
  await expect(page.getByText('Food & drink', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'pizza icon', exact: true }).click();
  await expect(page.getByRole('button', { name: 'pizza icon', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('button', { name: 'Add check-in', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('arrive:presets') || '[]').find(
            (p: { name: string }) => p.name === 'Courts',
          )?.icon,
      ),
    )
    .toBe('pizza');
  // Home isn't on the grid (it has its own button), so one more check-in makes Courts the 7th.
  await page.evaluate(() => {
    const presets = JSON.parse(localStorage.getItem('arrive:presets') || '[]');
    presets.push({
      id: 'zoo',
      name: 'Zoo',
      icon: 'park',
      color: 'mint',
      message: 'At the zoo!',
      recipientId: '',
      favorite: false,
      order: 3.5,
    });
    localStorage.setItem('arrive:presets', JSON.stringify(presets));
  });
  await page.goto('/');
  // Six check-ins fill a page; a 7th starts page 2, in the first column at the same width.
  await expect(page.getByRole('button', { name: 'Edit Home', exact: true })).toHaveCount(0);
  const first = await page.getByRole('button', { name: 'Edit Other', exact: true }).boundingBox();
  await page.getByRole('button', { name: 'Check-ins page 2 of 2', exact: true }).click();
  const courts = page.getByRole('button', { name: 'Edit Courts', exact: true });
  await expect
    .poll(async () => Math.round((await courts.boundingBox())!.x))
    .toBe(Math.round(first!.x));
  expect(Math.round((await courts.boundingBox())!.width)).toBe(Math.round(first!.width));
  await page.getByRole('button', { name: 'Edit Courts', exact: true }).click();
  // Save waits for a real change; starring saves by itself and doesn't count.
  const save = page.getByRole('button', { name: 'Save check-in', exact: true });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Add to favorites', exact: true }).click();
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Remove from favorites', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('Courts!');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByText('Discard your changes?', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('Courts');
  await page.getByRole('button', { name: 'Add to favorites', exact: true }).click();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Remove from favorites', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Delete check-in', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, delete it', exact: true }).click();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Edit Courts', exact: true })).toHaveCount(0);
});
test('settings sections persist', async ({ page }) => {
  await page.goto('/settings');
  // Arrive Plus is a setting now, in place of Appearance (which opens from Home), with no banner.
  await expect(page.getByRole('button', { name: 'Arrive Plus', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Appearance', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open Arrive Plus' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Set up the Lock Screen widget' })).toHaveCount(0);
  await expect(page.getByLabel('First name')).toHaveCount(0);
  await page.getByRole('button', { name: 'Smart Check-In', exact: true }).click();
  await page.getByRole('button', { name: '10 min', exact: true }).click();
  // Active days: Saturday off, and it stays off.
  await page.getByRole('checkbox', { name: 'Saturday', exact: true }).click();
  await page.goto('/settings/appearance');
  // Labels always show now (they hide on their own when the banner is full).
  await expect(page.getByRole('switch', { name: 'Button labels', exact: true })).toHaveCount(0);
  // With no number to call, the call button stays off, and tapping it says what's missing.
  const callSwitch = page.getByRole('switch', { name: 'Call button', exact: true });
  await expect(callSwitch).not.toBeChecked();
  await expect(callSwitch).toBeDisabled();
  await page.getByRole('button', { name: /Call button unavailable/ }).click();
  await expect(page.getByText(/to use the call button\./)).toBeVisible();
  await expect(page.getByText('Theme', { exact: true })).toHaveCount(0);
  await page.goto('/settings/reminders');
  await page.reload();
  await expect(page.getByRole('button', { name: '10 min', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('checkbox', { name: 'Saturday', exact: true })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(page.getByRole('checkbox', { name: 'Monday', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  // Staying in Arrive after a check-in lives under Smart Check-In, not on Settings itself.
  await page.goto('/settings/reminders');
  const stay = page.getByRole('switch', { name: 'Stay in Arrive after a check-in' });
  await expect(stay).not.toBeChecked();
  await stay.click();
  await expect(stay).toBeChecked();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Stay in Arrive after a check-in' })).toBeChecked();
  // Settings lists Vacation mode, which is how Smart Check-In pauses now.
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: /Vacation mode/ })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Stay in Arrive after a check-in' })).toHaveCount(
    0,
  );
  await page.screenshot({ path: 'test-results/settings-mobile.png', fullPage: true });
  await page.goto('/');
  await page.screenshot({ path: 'test-results/home-mobile-settings.png', fullPage: true });
});
test('save a place from current location without granting monitoring permission', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.88, longitude: -87.63 });
  // With no Home saved, Home asks for it up top, in place of Share Arrive.
  await page.goto('/');
  await expect(page.getByText('Add your Home', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share Arrive' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Add your Home/ }).click();
  // Home's place is always called Home, and is Home's: no name to type, no check-in to choose.
  await expect(page.getByText('Add Home', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Place name', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Choose / })).toHaveCount(0);
  // With no Home saved, Locations offers it first, the same way.
  await page.goto('/locations');
  await page.getByRole('button', { name: 'Add Home', exact: true }).click();
  await expect(page.getByLabel('Place name', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Choose / })).toHaveCount(0);
  await page.goto('/location');
  await expect(page.getByLabel('Latitude')).toHaveCount(0);
  // Every place is remembered: there's no Smart Check-In section or switch. The privacy note
  // stays.
  await expect(page.getByRole('switch', { name: 'Remember this place' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Smart Check-In', exact: true })).toHaveCount(0);
  await expect(page.getByText('Your location is never shared.')).toBeVisible();
  // Choosing a check-in names the place after it, and Other isn't offered for a place.
  await expect(page.getByRole('button', { name: 'Choose Other', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Choose Work', exact: true }).click();
  await expect(page.getByLabel('Place name', { exact: true })).toHaveValue('Work');
  // Choosing Home takes the name away: Home is always Home.
  await page.getByRole('button', { name: 'Choose Home', exact: true }).click();
  await expect(page.getByLabel('Place name', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Choose Gym', exact: true }).click();
  await expect(page.getByLabel('Place name', { exact: true })).toHaveValue('Gym');
  // A name you typed yourself stays.
  await page.getByLabel('Place name', { exact: true }).fill('Mom’s');
  await page.getByRole('button', { name: 'Choose Gym', exact: true }).click();
  await expect(page.getByLabel('Place name', { exact: true })).toHaveValue('Mom’s');
  await page.getByRole('button', { name: 'Choose Home', exact: true }).click();
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(page.getByText('Pinned location', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save location', exact: true }).click();
  await page.goto('/locations');
  await expect(page.getByText(/Not remembered|Remembered/)).toHaveCount(0);
  await expect(page.getByText('Pinned location', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Home', exact: true })).toHaveCount(0);
  // Home has one place: a new place doesn't offer it any more.
  await page.goto('/location');
  await expect(page.getByRole('button', { name: 'Choose Work', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose Home', exact: true })).toHaveCount(0);
  // Home added: the banner goes, and Share Arrive is back.
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Share Arrive' })).toBeVisible();
  await expect(page.getByText('Add your Home', { exact: true })).toHaveCount(0);
  await page.goto('/locations');
  // Editing: titled by the place, Save waits for a change, and closing asks first.
  await page.getByText('Pinned location', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete location', exact: true })).toBeVisible();
  const save = page.getByRole('button', { name: 'Save location', exact: true });
  await expect(save).toBeDisabled();
  // Home's name and check-in can't be changed; where it is can.
  await expect(page.getByLabel('Place name', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Choose / })).toHaveCount(0);
  await context.setGeolocation({ latitude: 41.9, longitude: -87.65 });
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click();
  await expect(save).toBeEnabled();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByText('Discard your changes?', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await expect(save).toBeEnabled();
});
test('check-in links send from Home, and the widget guide returns Home', async ({ page }) => {
  await page.goto('/check-in?preset=coffee');
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  // The link asked to send Coffee; with nobody saved yet, Home explains why it can't.
  await expect(page.getByText('Add your person first', { exact: false })).toBeVisible();
  await page.goto('/widget');
  await expect(page.getByText('Lock screen widget', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
});

test('one person: editing, replacing and removal persist locally', async ({ page }) => {
  await page.goto('/person');
  await page.getByLabel('Person’s name', { exact: true }).fill('Sarah');
  await page.getByLabel('Phone number', { exact: true }).fill('3125550123');
  await page.getByRole('button', { name: 'Confirm and save person' }).click();
  await expect(page.getByText(/Include the country code, for example/)).toBeVisible();
  await page.getByLabel('Phone number', { exact: true }).fill('+1 312 555 0123');
  await page.getByRole('button', { name: 'Confirm and save person' }).click();
  await page.goto('/people');
  await page.reload();
  await expect(
    page.getByText('Gets your check-ins', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByText('+13125550123')).toHaveCount(0);
  await page.getByRole('button', { name: /Sarah/ }).click();
  await page.getByLabel('Person’s name', { exact: true }).fill('Sara');
  await page.getByRole('button', { name: 'Save person', exact: true }).click();
  // Saving goes back to Your person when it's done; leaving before then would be undone by it.
  await expect(page.getByRole('button', { name: 'Edit Sara', exact: true })).toBeVisible();
  await page.goto('/');
  // Sent the way the Lock Screen banner sends it.
  await page.goto('/check-in?preset=gym');
  await expect(page.getByText(/Messaging is unavailable/)).toBeVisible();
  // Arrive keeps one person: adding someone new asks, then replaces them.
  await page.goto('/person');
  await page.getByLabel('Person’s name', { exact: true }).fill('Alex');
  await page.getByLabel('Phone number', { exact: true }).fill('+1 312 555 0199');
  await page.getByRole('button', { name: 'Confirm and save person' }).click();
  await expect(page.getByText('Replace Sara with Alex?', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Yes, replace', exact: true }).click();
  await page.goto('/people');
  await page.reload();
  await expect(page.getByRole('button', { name: /Alex/ })).toBeVisible();
  await expect(page.getByText('Sara', { exact: true })).toHaveCount(0);
  await page.goto('/');
  await expect(page.getByText('Alex', { exact: true })).toBeVisible();
  await page.goto('/people');
  await page.getByRole('button', { name: /Alex/ }).click();
  await page.getByRole('button', { name: 'Remove person', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, remove', exact: true }).click();
  // Back on Your person, a banner says so.
  await expect(page.getByText('Alex was removed.', { exact: true })).toBeVisible();
  await page.goto('/');
  // Sent the way the Lock Screen banner sends it.
  await page.goto('/check-in?preset=gym');
  await expect(page.getByText('Add your person first', { exact: false })).toBeVisible();
});

test('updating keeps only the default person', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    localStorage.setItem('arrive:local-version', '7');
    localStorage.setItem(
      'arrive:people',
      JSON.stringify([
        { id: 'a', name: 'Sam', phone: '+13125550101' },
        { id: 'b', name: 'Jo', phone: '+13125550102' },
        { id: 'c', name: 'Kim', phone: '+13125550103' },
      ]),
    );
    const prefs = JSON.parse(localStorage.getItem('arrive:preferences') || '{}');
    localStorage.setItem('arrive:preferences', JSON.stringify({ ...prefs, defaultRecipient: 'b' }));
  });
  await page.reload();
  await expect(page.getByText('Jo', { exact: true })).toBeVisible();
  await page.goto('/people');
  await expect(page.getByRole('button', { name: /Jo/ })).toBeVisible();
  await expect(page.getByText('Sam', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Kim', { exact: true })).toHaveCount(0);
});

test('QR generation requires consent and invitation setup has no pairing claims', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/share-qr');
  await page.getByLabel('Your name', { exact: true }).fill('Andy');
  await page.getByLabel('Your phone number', { exact: true }).fill('+13125550123');
  await expect(page.getByRole('button', { name: 'Create my QR' })).toBeDisabled();
  await page.getByRole('switch', { name: 'I agree to share my name and number' }).check();
  await page.getByRole('button', { name: 'Create my QR' }).click();
  await expect(page.getByText('Ask your person to scan this in Arrive.')).toBeVisible();
  await page.screenshot({ path: 'test-results/contact-qr.png', fullPage: true });
  await page.getByRole('switch', { name: 'I agree to share my name and number' }).uncheck();
  await expect(page.getByText('Ask your person to scan this in Arrive.')).toHaveCount(0);
  await page.goto('/people');
  await expect(page.getByRole('button', { name: 'Share Arrive' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('history persists, expires at launch and can be cleared', async ({ page }) => {
  await page.goto('/history');
  await expect(page.getByText('No check-ins yet!')).toBeVisible();
  await page.evaluate(() => {
    const draft = {
      recipientName: 'Sarah',
      presetName: 'Gym',
      icon: 'gym',
      color: 'mint',
      preparedText: 'Recent prepared text',
      status: 'sent',
    };
    localStorage.setItem(
      'arrive:history',
      JSON.stringify([
        {
          ...draft,
          id: 'old',
          preparedText: 'Expired text',
          timestamp: new Date(Date.now() - 72 * 3600000 - 1000).toISOString(),
        },
        { ...draft, id: 'sent', timestamp: new Date(Date.now() - 3600000).toISOString() },
        {
          ...draft,
          id: 'unknown',
          presetName: 'Coffee',
          status: 'unknown',
          timestamp: new Date(Date.now() - 1000).toISOString(),
        },
      ]),
    );
  });
  await page.reload();
  await expect(page.getByText('Sent in Messages', { exact: true })).toBeVisible();
  await expect(page.getByText('Opened in Messages, may not have been sent')).toBeVisible();
  await expect(page.getByText('Expired text')).toHaveCount(0);
  const ids = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('arrive:history') || '[]').map((e: { id: string }) => e.id),
  );
  expect(ids).toEqual(['unknown', 'sent']);
  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear history', exact: true }).click();
  await expect(page.getByText('No check-ins yet!')).toBeVisible();
});

test('uncertain arrival chooses no destination', async ({ page }) => {
  await page.goto('/check-in?choose=1');
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  // Nothing is sent: the person picks a destination on Home.
  await expect(page.getByText('Add your person first', { exact: false })).toHaveCount(0);
  await expect(page.getByText(/Messaging is unavailable/)).toHaveCount(0);
});

test('upgrade keeps shortcuts and places but removes obsolete account records', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    localStorage.removeItem('arrive:local-version');
    localStorage.setItem(
      'arrive:preferences',
      JSON.stringify({
        name: 'Andy',
        autoSend: true,
        defaultRecipient: 'old-account',
        confirmations: 'all',
      }),
    );
    localStorage.setItem(
      'arrive:presets',
      JSON.stringify([
        {
          id: 'gym',
          name: 'My gym',
          icon: 'gym',
          color: 'mint',
          message: 'Here!',
          recipientId: 'old-account',
          order: 0,
          favorite: true,
        },
      ]),
    );
    localStorage.setItem(
      'arrive:places',
      JSON.stringify([
        {
          id: 'gym',
          name: 'Gym',
          address: 'Local place',
          latitude: 41,
          longitude: -87,
          radius: 150,
          presetId: 'gym',
          recipientId: 'old-account',
          behavior: 'auto',
          enabled: false,
          departureReminder: false,
        },
      ]),
    );
    localStorage.setItem('arrive:private:old-account:messages', '[{"id":"old-server-message"}]');
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Edit My gym' })).toBeVisible();
  const data = await page.evaluate(() => ({
    prefs: JSON.parse(localStorage.getItem('arrive:preferences')!),
    places: JSON.parse(localStorage.getItem('arrive:places')!),
    private: localStorage.getItem('arrive:private:old-account:messages'),
  }));
  expect(data.prefs.defaultRecipient).toBe('');
  expect(data.prefs.autoSend).toBeUndefined();
  expect(data.places[0].behavior).toBeUndefined();
  expect(data.private).toBeNull();
});

test('Notifications (once Permissions) has a switch for each kind, and they stay', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('arrive:local-version', '10');
    localStorage.setItem('arrive:preferences', JSON.stringify({ onboardingDone: true }));
  });
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Permissions', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  await expect(page.getByText('Notifications are available in the iPhone app.')).toBeVisible();
  const arriving = page.getByRole('switch', { name: 'When you arrive' });
  const fallback = page.getByRole('switch', { name: 'When you leave' });
  await expect(arriving).toBeChecked();
  await expect(fallback).toBeChecked();
  await arriving.uncheck();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'When you arrive' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'When you leave' })).toBeChecked();
});
test('“You’re all set” shows once everything is in place, and can be turned off', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'arrive:people',
      JSON.stringify([{ id: 'a', name: 'Sarah Lee', phone: '+15555550100' }]),
    );
    const home = { id: 'h', name: 'Home', latitude: 40.7, longitude: -74, radius: 150 };
    localStorage.setItem(
      'arrive:places',
      JSON.stringify([
        { ...home, presetId: 'home', recipientId: '', enabled: true, departureReminder: true },
      ]),
    );
  });
  await page.goto('/');
  await expect(page.getByText('You’re all set!')).toBeVisible();
  await expect(page.getByText(/will appear on your Lock Screen/)).toBeVisible();
  await page.getByRole('checkbox', { name: 'Don’t show this again' }).click();
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByText('You’re all set!')).toBeHidden();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('arrive:banner-ready') || '{}')),
  ).toEqual({ wasReady: true, hidden: true });
});
test('Home and Other are built in: fixed names, their own icons, and no delete', async ({
  page,
}) => {
  await page.goto('/preset?id=home');
  await expect(page.getByText('Edit Home', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Locked check-in' })).toHaveCount(0);
  await expect(page.getByText(/Home only appears on your Lock Screen banner/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete check-in' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /favorites/ })).toHaveCount(0);
  await expect(page.getByText('See more icons')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /icon$/ })).toHaveCount(5);
  // No banner preview for Home: it shows on its own, when you get home.
  await expect(page.getByText('On your Lock Screen', { exact: true })).toHaveCount(0);
  await page.goto('/preset?id=elsewhere');
  await expect(page.getByText('Edit Other', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete check-in' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /favorites/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /icon$/ })).toHaveCount(5);
  await expect(page.getByText('On your Lock Screen', { exact: true })).toHaveCount(0);
});
test('vacation mode pauses Smart Check-In for the days picked, and there’s no Smart Check-In switch', async ({
  page,
}) => {
  await page.goto('/settings/reminders');
  await expect(page.getByRole('switch', { name: 'Smart Check-In' })).toHaveCount(0);
  // Leaving places is always on: described, with no switch.
  await expect(page.getByRole('switch', { name: 'Leaving places' })).toHaveCount(0);
  await expect(page.getByText('Leaving places', { exact: true })).toBeVisible();
  await expect(page.getByText('Active days', { exact: true })).toBeVisible();
  await page.goto('/settings/vacation');
  // One switch; how long only once it's on.
  await expect(page.getByRole('switch', { name: 'Pause notifications' })).toHaveCount(0);
  await expect(page.getByText('How long', { exact: true })).toHaveCount(0);
  await page.getByRole('switch', { name: 'Vacation mode' }).click();
  await expect(page.getByRole('switch', { name: 'Vacation mode' })).toBeChecked();
  // A wheel, 1 to 30 days and "Until I turn it off", starting on a week.
  await expect(page.getByLabel('How long', { exact: true })).toHaveAttribute(
    'aria-valuetext',
    '7 days',
  );
  await expect(page.getByText(/^On until /)).toBeVisible();
  const prefs = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('arrive:preferences') || '{}'));
  let saved = await prefs();
  expect(saved.smartCheckIn).toBe(false);
  expect(saved.pausedUntil - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
  // Until turned off.
  await page.getByText('Until I turn it off', { exact: true }).click();
  await expect(page.getByText('On until you turn it off.', { exact: true })).toBeVisible();
  expect((await prefs()).pausedUntil).toBe(0);
  await page.goto('/settings/reminders');
  await expect(page.getByText(/Paused while vacation mode is on/)).toBeVisible();
  // Back from vacation: Smart Check-In is on again.
  await page.goto('/settings/vacation');
  await page.getByRole('switch', { name: 'Vacation mode' }).click();
  saved = await prefs();
  expect(saved.smartCheckIn).toBe(true);
  expect(saved.vacationMode).toBe(false);
});
test('vacation mode ends by itself once its days are up', async ({ page }) => {
  await page.addInitScript(() => {
    const prefs = JSON.parse(localStorage.getItem('arrive:preferences') || '{}');
    if (!prefs.vacationEnded)
      localStorage.setItem(
        'arrive:preferences',
        JSON.stringify({
          ...prefs,
          onboardingDone: true,
          vacationMode: true,
          pausedUntil: Date.now() - 1000,
          smartCheckIn: false,
          vacationEnded: true,
        }),
      );
  });
  await page.goto('/settings/vacation');
  await expect(page.getByRole('switch', { name: 'Vacation mode' })).not.toBeChecked();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('arrive:preferences') || '{}'),
  );
  expect(saved.vacationMode).toBe(false);
  expect(saved.smartCheckIn).toBe(true);
});
test('turning vacation mode off doesn’t open “You’re all set”', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'arrive:people',
      JSON.stringify([{ id: 'a', name: 'Sarah Lee', phone: '+15555550100' }]),
    );
    const home = { id: 'h', name: 'Home', latitude: 40.7, longitude: -74, radius: 150 };
    localStorage.setItem(
      'arrive:places',
      JSON.stringify([
        { ...home, presetId: 'home', recipientId: '', enabled: true, departureReminder: true },
      ]),
    );
    // Already set up, and already told so.
    localStorage.setItem('arrive:banner-ready', JSON.stringify({ wasReady: true, hidden: false }));
  });
  await page.goto('/settings/vacation');
  const vacation = page.getByRole('switch', { name: 'Vacation mode' });
  await vacation.click();
  await expect(vacation).toBeChecked();
  await vacation.click();
  await expect(vacation).not.toBeChecked();
  await page.waitForTimeout(1500);
  await expect(page.getByText('You’re all set!')).toHaveCount(0);
});

test('the banner has no ✕, can be mini, and keeping it after Homebound is a setting', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByText('Lock Screen banner preview', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Dismiss button')).toHaveCount(0);
  await expect(page.getByText('Check in with', { exact: false }).first()).toBeVisible();
  // Mini: one row, no "Check in with" line.
  await page.goto('/settings/appearance');
  const mini = page.getByRole('switch', { name: 'Mini banner' });
  await expect(mini).not.toBeChecked();
  await mini.click();
  await expect(mini).toBeChecked();
  await page.goto('/');
  await expect(page.getByText('Lock Screen banner preview', { exact: true })).toBeVisible();
  await expect(page.getByText(/^Check in with/)).toHaveCount(0);
  // Keep the banner after Homebound: off unless you turn it on.
  await page.goto('/settings/reminders');
  const keep = page.getByRole('switch', { name: 'Keep the banner after Homebound' });
  await expect(keep).not.toBeChecked();
  await keep.click();
  await expect(keep).toBeChecked();
});
