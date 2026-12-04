import { AFTER_VACATION, vacationOver } from './smart-checkin';
import { update } from './storage';
import { initialPreferences, type Preferences } from './types';

/**
 * Ends vacation mode once its days are up, wherever Arrive notices first: on screen, or a
 * background task (noticing you leave a place) while it isn't. Returns the preferences to use.
 */
export async function endVacationIfOver<P extends Preferences>(prefs: P, now = Date.now()) {
  if (!vacationOver(prefs, now)) return prefs;
  await update<Partial<Preferences>>('preferences', initialPreferences, (current) => ({
    ...initialPreferences,
    ...current,
    ...AFTER_VACATION,
  }));
  return { ...prefs, ...AFTER_VACATION };
}
