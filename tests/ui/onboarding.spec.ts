import { test, expect, type Page } from '@playwright/test';

/** Goes through onboarding without choosing anyone, to Home. (There's no Skip.) */
async function finishOnboarding(page: Page) {
  for (const name of ['Continue', 'Continue', 'Continue', 'Skip for now', 'Continue'])
    await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Skip for now', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
}

test('a new install starts with onboarding, and finishing it lands on Home', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Peace of mind', { exact: true })).toBeVisible();
  await expect(page.getByText('New here? Make yourself at home')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  // The time Arrive saves, to scale.
  await expect(page.getByRole('progressbar', { name: 'Step 2 of 7' })).toBeVisible();
  // Just the bar: no step count written out.
  await expect(page.getByText(/\d OF \d/)).toHaveCount(0);
  await expect(page.getByText('75% less time', { exact: true })).toBeVisible();
  // Back returns to the previous step instead of leaving onboarding.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('Peace of mind', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  // What setting up involves, before asking for anything.
  await expect(page.getByText('Let’s set you up', { exact: true })).toBeVisible();
  await expect(page.getByText('Your person', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Skip for now', exact: true }).click();
  // "Make it your own" is out for now: straight on to the check-ins.
  // Starter check-ins: Work and Grocery come picked; School is a tap away.
  await expect(page.getByText('Your everyday places', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Work' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Grocery' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Gym' })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'School' }).click();
  await page.getByRole('checkbox', { name: 'Grocery' }).click();
  // Two at least: the last two can't be unpicked.
  await page.getByRole('checkbox', { name: 'Work' }).click();
  await expect(page.getByRole('checkbox', { name: 'Work' })).toBeChecked();
  await expect(page.getByText('Pick at least 2 check-ins.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  // Home: one place, skippable.
  await expect(page.getByText('Where’s home?', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Home, recommended' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip for now', exact: true }).click();
  // Last: Always location, with notifications below it.
  await expect(page.getByRole('progressbar', { name: 'Step 7 of 7' })).toBeVisible();
  await expect(page.getByText('Know when you leave.', { exact: true })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Always location' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Enable notifications' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  // The picked ones, with Home and Other; the rest aren't added.
  const names = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('arrive:presets') || '[]').map((p: { name: string }) => p.name),
  );
  expect([...names].sort()).toEqual(['Home', 'Other', 'School', 'Work']);
  // The picks are the banner's favorites, in the order offered.
  const favorites = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('arrive:presets') || '[]')
      .filter((p: { favorite: boolean }) => p.favorite)
      .map((p: { name: string }) => p.name),
  );
  expect(favorites).toEqual(['Work', 'School']);
  // Done for good.
  await page.reload();
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
});

test('onboarding has no Skip, and finishing it is for good', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Peace of mind', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip setup', exact: true })).toHaveCount(0);
  await finishOnboarding(page);
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Peace of mind', { exact: true })).toHaveCount(0);
});

test('someone upgrading with saved check-ins never sees onboarding', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('arrive:local-version', '6');
    localStorage.setItem('arrive:preferences', JSON.stringify({ defaultMessage: 'Hi' }));
  });
  await page.goto('/');
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
});

test('deleting all data starts onboarding again', async ({ page }) => {
  await page.goto('/');
  await finishOnboarding(page);
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  await page.goto('/settings');
  await page.goto('/settings/privacy');
  await page.getByRole('button', { name: 'Clear app data', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, clear everything', exact: true }).click();
  await expect(page.getByText('Peace of mind', { exact: true })).toBeVisible();
  // And it stays that way: the cleared app is a new install.
  await page.goto('/');
  await expect(page.getByText('Peace of mind', { exact: true })).toBeVisible();
  // Finishing onboarding after a clear lands on Home (it once crashed on a missing setting).
  await finishOnboarding(page);
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  const prefs = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('arrive:preferences') || '{}'),
  );
  expect(Array.isArray(prefs.activeDays)).toBe(true);
});

test('“Make it your own” is out of onboarding for now', async ({ page }) => {
  await page.goto('/');
  await finishOnboarding(page);
  await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
  // Other keeps its own words.
  const other = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('arrive:presets') || '[]').find(
        (p: { id: string }) => p.id === 'elsewhere',
      )?.message,
  );
  expect(other).toBe("I've arrived safely! ❤️");
});

test('choosing your person shows them in place of the options, and Remove brings them back', async ({
  page,
}) => {
  await page.goto('/');
  for (const name of ['Continue', 'Continue', 'Continue'])
    await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'Enter Manually', exact: true }).click();
  await page.getByLabel('Person’s name', { exact: true }).fill('Kelly');
  await page.getByLabel('Phone number', { exact: true }).fill('+1 312 555 0123');
  await page.getByRole('button', { name: 'Confirm and save person' }).click();
  await expect(page.getByRole('progressbar', { name: 'Step 4 of 7' })).toBeVisible();
  await expect(page.getByText('+1 312 555 0123', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enter Manually', exact: true })).toHaveCount(0);
  await expect(page.getByText(/saved on this device|was added/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove Kelly', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Enter Manually', exact: true })).toBeVisible();
});

test('updating makes the old Leaving default automatic, and keeps your own words', async ({
  page,
}) => {
  const upgrade = async (leavingMessage: string) => {
    await page.goto('/');
    await page.evaluate((message) => {
      localStorage.clear();
      localStorage.setItem('arrive:local-version', '9');
      localStorage.setItem(
        'arrive:preferences',
        JSON.stringify({ defaultMessage: 'Hi', onboardingDone: true, leavingMessage: message }),
      );
    }, leavingMessage);
    await page.goto('/');
    await expect(page.getByText('My check-ins', { exact: true })).toBeVisible();
    return page.evaluate(
      () => JSON.parse(localStorage.getItem('arrive:preferences') || '{}').leavingMessage,
    );
  };
  expect(await upgrade('Leaving [location] now')).toBe('');
  expect(await upgrade('Off to see you ❤️')).toBe('Off to see you ❤️');
});
