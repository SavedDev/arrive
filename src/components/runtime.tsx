import { initializeNotifications } from '@/lib/notifications';
import { endOldMadeItWatch, syncGeofences } from '@/lib/location';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useApp } from '@/state/app';
import {
  readReminder,
  reconcileReminder,
  subscribeReminder,
  watchActivityButtons,
} from '@/lib/reminder-runtime';
import type { Reminder } from '@/lib/reminder';
import {
  registerPushTokens,
  smartInvitePending,
  syncCheckInSchedule,
  syncSmartRuntime,
  updateSmartSettings,
} from '@/lib/smart-reminders';
import {
  AFTER_VACATION,
  needsSmartService,
  separationTriggerOn,
  vacationOver,
} from '@/lib/smart-checkin';
import { useAccess } from '@/lib/access';
import { ADD_HOME_KIND, syncAddHomeReminder } from '@/lib/home-reminder';
export function Runtime() {
  const { ready, places, presets, people, prefs, setSmartPartner, updatePrefs } = useApp();
  // Keep the Lock Screen reminder's check-in buttons in step with edits.
  useEffect(() => {
    if (ready) void reconcileReminder().catch(() => {});
  }, [ready, presets, people, prefs]);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    initializeNotifications();
    const seen = new Set<string>();
    const handle = (response: Notifications.NotificationResponse | null) => {
      if (!response || response.actionIdentifier === 'DISMISS') return;
      const responseId = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (seen.has(responseId)) return;
      seen.add(responseId);
      const data = response.notification.request.content.data || {};
      if (typeof data.historyId === 'string') router.push('/history');
      else if (data.kind === ADD_HOME_KIND)
        router.push({ pathname: '/location', params: { home: '1' } });
      else
        router.push({
          pathname: '/check-in',
          params: {
            preset: typeof data.presetId === 'string' ? data.presetId : '',
            recipient: typeof data.recipientId === 'string' ? data.recipientId : '',
            choose: data.choose === '1' ? '1' : '',
            quick: response.actionIdentifier === 'CHECK_IN' ? '1' : '',
            from: data.reminder === '1' ? 'reminder' : '',
          },
        });
      void Notifications.clearLastNotificationResponseAsync();
    };
    void Notifications.getLastNotificationResponseAsync().then(handle);
    const listener = Notifications.addNotificationResponseReceivedListener(handle);
    // expo-widgets throws at import time if the binary lacks its native module
    // (Expo Go, or a dev build made before the plugin was added).
    if (Platform.OS === 'ios' && requireOptionalNativeModule('ExpoWidgets'))
      import('@/widgets/CheckInWidget').then((m) => m.default.updateSnapshot({})).catch(() => {});
    // Match the Lock Screen reminder to local state at launch and on every return to the
    // foreground. This is also when a pending departure reminder gets its Live Activity,
    // because iOS only lets apps start one while they're on screen.
    void reconcileReminder().catch(() => {});
    const stopButtons = watchActivityButtons();
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reconcileReminder().catch(() => {});
    });
    // A pending reminder that comes due while Arrive is open starts right on time.
    let due: ReturnType<typeof setTimeout> | undefined;
    const watch = (r: Reminder | null) => {
      clearTimeout(due);
      if (r?.phase === 'scheduled')
        due = setTimeout(
          () => void reconcileReminder().catch(() => {}),
          Math.max(0, r.dueAt - Date.now()) + 500,
        );
    };
    void readReminder().then(watch);
    const unwatch = subscribeReminder(watch);
    return () => {
      listener.remove();
      foreground.remove();
      stopButtons();
      unwatch();
      clearTimeout(due);
    };
  }, []);
  // "Add Home" nudges: scheduled while there's no Home, cancelled once there is. Rechecked on
  // return, since notifications may have been allowed in the meantime.
  const { smartCheckIn, onboardingDone, vacationMode, pausedUntil } = prefs;
  useEffect(() => {
    if (!ready) return;
    const sync = () =>
      void syncAddHomeReminder(
        { smartCheckIn, onboardingDone, vacationMode, pausedUntil },
        places,
      ).catch(() => {});
    sync();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    return () => sub.remove();
  }, [ready, places, smartCheckIn, onboardingDone, vacationMode, pausedUntil]);
  // Vacation mode ends by itself once its days are up: checked at launch, on every return, and
  // right on time while Arrive is open. (Noticing you leave a place checks too, in the
  // background.) Smart Check-In comes back on, and the service is told.
  useEffect(() => {
    if (!ready || !vacationMode) return;
    const end = () => {
      if (!vacationOver({ vacationMode, pausedUntil })) return;
      void updatePrefs(AFTER_VACATION).catch(() => {});
      if (prefs.smartReminders)
        void updateSmartSettings(true, prefs.reminderMinutes).catch(() => {});
    };
    end();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') end();
    });
    const timer = pausedUntil
      ? setTimeout(end, Math.max(0, pausedUntil - Date.now()) + 500)
      : undefined;
    return () => {
      sub.remove();
      clearTimeout(timer);
    };
    // The app's actions are recreated every render; the end time is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, vacationMode, pausedUntil]);
  useEffect(() => {
    if (!ready) return;
    void syncGeofences(places).catch(() => {});
    void endOldMadeItWatch().catch(() => {});
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void syncGeofences(places).catch(() => {});
      }
    });
    return () => sub.remove();
  }, [ready, places]);
  // Smart Check-In: either trigger (leaving a remembered place, going separate ways) starts
  // the Live Activity by push, so this phone registers for pushes and shares its active days.
  // Smart Check-In is part of Arrive Plus: without it, neither trigger runs.
  const plus = useAccess() === 'active';
  const separation = plus && separationTriggerOn(prefs);
  const service = plus && needsSmartService(prefs, places);
  const days = prefs.activeDays.join(',');
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return;
    const sync = () => {
      if (service)
        void Promise.allSettled([registerPushTokens(), syncCheckInSchedule(prefs.activeDays)]);
      // Background location runs only while the server confirms the pair. If the other person
      // disconnected, or an invitation expired unscanned, they stay a normal recipient and
      // leaving remembered places and manual check-ins carry on as before.
      void syncSmartRuntime(separation)
        .then(async (state) => {
          if (state !== 'unpaired' || (await smartInvitePending())) return;
          await setSmartPartner(null);
          await updatePrefs({ smartReminders: false });
        })
        .catch(() => {});
    };
    sync();
    let tokenSubscription: { remove(): void } | undefined;
    if (service && Platform.OS === 'ios' && requireOptionalNativeModule('ExpoWidgets'))
      void import('expo-widgets')
        .then((widgets) => {
          tokenSubscription = widgets.addPushToStartTokenListener((event) => {
            void registerPushTokens(event.activityPushToStartToken).catch(() => {});
          });
        })
        .catch(() => {});
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active' && service) sync();
    });
    return () => {
      foreground.remove();
      tokenSubscription?.remove();
    };
    // The app's actions are recreated every render; resyncing on each would poll the server.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, separation, service, days]);
  return null;
}
