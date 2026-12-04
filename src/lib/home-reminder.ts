import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { addHomeTimes, homeMissing, onVacation } from './smart-checkin';
import { read, write } from './storage';
import type { Place, Preferences } from './types';

const DUE_KEY = 'add-home-reminders';
const IDS = ['add-home-1', 'add-home-2'];
export const ADD_HOME_KIND = 'add-home';

/**
 * Keeps the "Add Home" nudges in step: scheduled while Home is missing, gone the moment Home
 * is added. Two at most, ever.
 */
export async function syncAddHomeReminder(
  prefs: Pick<Preferences, 'smartCheckIn' | 'onboardingDone' | 'vacationMode' | 'pausedUntil'>,
  places: Pick<Place, 'presetId'>[],
) {
  if (Platform.OS === 'web') return;
  // Not while vacation mode pauses notifications; they come back when it's off.
  if (!homeMissing(prefs, places) || onVacation(prefs)) {
    await Promise.all(IDS.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
    return;
  }
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  let due = await read<number[]>(DUE_KEY, []);
  if (due.length !== IDS.length) {
    due = addHomeTimes(Date.now());
    await write(DUE_KEY, due);
  }
  const now = Date.now();
  await Promise.all(
    IDS.map((identifier, i) =>
      due[i] <= now
        ? undefined
        : Notifications.scheduleNotificationAsync({
            identifier,
            content: {
              title: 'Add Home to Arrive',
              body: 'So Arrive knows when you head out, and can remind you to check in.',
              data: { kind: ADD_HOME_KIND },
              sound: false,
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: due[i],
              ...(Platform.OS === 'android' ? { channelId: 'check-ins' } : {}),
            },
          }),
    ),
  );
}
