import { ActivityBannerPreview } from '@/components/activity-banner-preview';
import { LockScreenStylePicker } from '@/components/lock-screen-style';
import {
  Button,
  Chip,
  ConfirmDialog,
  Field,
  Notice,
  PlacesLink,
  Row,
  Screen,
  Section,
  Toggle,
  Txt,
  goBack,
} from '@/components/ui';
import { hasAccessCached } from '@/lib/access';
import { usePretendAlwaysLocation } from '@/lib/dev-location';
import { previewBannerReady } from '@/components/banner-ready';
import { showCheckInSent } from '@/components/check-in-sent';
import { activityShortcuts, errorMessage } from '@/lib/domain';
import { simulatePlaceEvent, testDepartureReminder } from '@/lib/location';
import { cancelReminders, enableNotifications } from '@/lib/notifications';
import {
  afterCheckIn,
  cancelPendingReminder,
  completeReminder,
  dismissReminder,
  expireReminder,
  liveActivityProblem,
  reconcileReminder,
  simulateDeparture,
  startReminder,
  updateTestActivity,
} from '@/lib/reminder-runtime';
import { telUrl } from '@/lib/send-request';
import {
  onVacation,
  separationTriggerOn,
  VACATION_DAYS,
  vacationEnd,
  vacationLength,
} from '@/lib/smart-checkin';
import { WheelPicker } from '@/components/wheel-picker';
import {
  disableSmartReminders,
  disconnectSmartReminders,
  enableSmartReminders,
  getSmartStatus,
  simulateSmartScenario,
  smartRuntimeError,
  updateSmartSettings,
  type SmartStatus,
} from '@/lib/smart-reminders';
import { initialPreferences, type Preferences } from '@/lib/types';
import { fonts } from '@/design/theme';
import { useApp } from '@/state/app';
import { router, useLocalSearchParams } from 'expo-router';
import { Bell, HelpCircle, Mail, Settings2, Shield, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, Pressable, Text, View, type ViewStyle } from 'react-native';
import * as Notifications from 'expo-notifications';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
export type SettingsSection =
  'reminders' | 'notifications' | 'vacation' | 'appearance' | 'privacy' | 'support' | 'developer';
const titles: Record<SettingsSection, string> = {
  reminders: 'Smart Check-In',
  notifications: 'Notifications',
  vacation: 'Vacation mode',
  appearance: 'Appearance',
  privacy: 'Privacy & data',
  support: 'Help & support',
  developer: 'Developer tests',
};
// The week as shown, Monday first. Values are the phone's day numbers (0 = Sunday).
const WEEK = [
  { day: 1, label: 'M', name: 'Monday' },
  { day: 2, label: 'T', name: 'Tuesday' },
  { day: 3, label: 'W', name: 'Wednesday' },
  { day: 4, label: 'T', name: 'Thursday' },
  { day: 5, label: 'F', name: 'Friday' },
  { day: 6, label: 'S', name: 'Saturday' },
  { day: 0, label: 'S', name: 'Sunday' },
];
/**
 * The words behind a Lock Screen button (Leaving or Homebound). Saved when you finish typing; an
 * empty field puts the default back (for Leaving, that's the automatic message).
 */
function ButtonMessage(props: {
  label: string;
  value: string;
  fallback: string;
  note: string;
  placeholder?: string;
  onSave: (message: string) => void;
}) {
  const [text, setText] = useState(props.value);
  const save = () => {
    const next = text.trim() || props.fallback;
    setText(next);
    if (next !== props.value) props.onSave(next);
  };
  return (
    <View style={{ marginTop: 6, marginBottom: 10 }}>
      <Field
        label={props.label}
        value={text}
        placeholder={props.placeholder}
        maxLength={500}
        onChangeText={setText}
        onEndEditing={save}
        onBlur={save}
        returnKeyType="done"
      />
      <Txt tone="muted" style={{ fontSize: 12, lineHeight: 17, marginTop: -12 }}>
        {props.note}
      </Txt>
    </View>
  );
}
function DayPicker({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) {
  const { colors } = useApp();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {WEEK.map(({ day, label, name }) => {
        const on = days.includes(day);
        return (
          <Pressable
            key={day}
            accessibilityRole="checkbox"
            accessibilityLabel={name}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            onPress={() =>
              onChange(on ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b))
            }
            style={({ pressed }) => ({
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? colors.green : colors.subtle,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Txt weight="bold" style={{ fontSize: 14, color: on ? '#FFFFFF' : colors.muted }}>
              {label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
export default function SettingsSheet() {
  // Home opens Appearance from the top, leaving its Lock Screen banner preview in view below,
  // and says how much room there is above that preview and where the preview sits on screen.
  const { section, from, room, px, py, pw, p0 } = useLocalSearchParams<{
    section: SettingsSection;
    from?: 'top';
    room?: string;
    px?: string;
    p0?: string;
    py?: string;
    pw?: string;
  }>();
  const app = useApp(),
    { prefs } = app;
  const [error, setError] = useState(''),
    [note, setNote] = useState(''),
    [confirmClear, setConfirmClear] = useState(false),
    [busy, setBusy] = useState(false);
  const [pretendAlways, setPretendAlways] = usePretendAlwaysLocation();
  const [smartStatus, setSmartStatus] = useState<SmartStatus | null>(null);
  // The phone's notification permission, shown (and asked for) in Notifications.
  const [allowed, setAllowed] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const refreshAllowed = () =>
    Platform.OS === 'web'
      ? Promise.resolve()
      : Notifications.getPermissionsAsync()
          .then(({ status }) =>
            setAllowed(
              status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined',
            ),
          )
          .catch(() => {});
  useEffect(() => {
    if (section !== 'notifications') return;
    void refreshAllowed();
    // Back from the phone's settings: show what changed there.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshAllowed();
    });
    return () => sub.remove();
  }, [section]);
  // Smart Reminders only apply to someone who also has Arrive and has been paired.
  const partner = app.people.find((p) => p.smartPaired);
  const separation = separationTriggerOn(prefs);
  const remembered = app.places.filter((p) => p.enabled).length;
  const fitContent = section !== 'developer' && section !== 'reminders';
  // Vacation mode: Smart Check-In is on unless it pauses the banner, and the service (which
  // judges going separate ways) and any pending reminder are told, as the old switch did.
  async function setVacation(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch };
    const banners = !onVacation(next);
    await app.updatePrefs({ ...patch, smartCheckIn: banners });
    if (banners === prefs.smartCheckIn) return;
    if (prefs.smartReminders && partner) await updateSmartSettings(banners, prefs.reminderMinutes);
    if (!banners) await Promise.all([cancelReminders(), cancelPendingReminder()]);
  }
  const refreshSmart = async () => {
    if (!process.env.EXPO_PUBLIC_SMART_REMINDERS_URL) return;
    const [status, runtimeError] = await Promise.all([getSmartStatus(), smartRuntimeError()]);
    setSmartStatus(status);
    if (runtimeError) setError(runtimeError);
  };
  useEffect(() => {
    if (
      section !== 'reminders' ||
      !prefs.smartReminders ||
      !process.env.EXPO_PUBLIC_SMART_REMINDERS_URL
    )
      return;
    let active = true;
    void Promise.all([getSmartStatus(), smartRuntimeError()])
      .then(([status, runtimeError]) => {
        if (!active) return;
        setSmartStatus(status);
        if (runtimeError) setError(runtimeError);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [section, prefs.smartReminders]);
  // Developer test: says whether the Live Activity really started, and why not if it didn't.
  async function startTest(coming: boolean) {
    // Reminder work runs one task at a time; a stuck earlier one would otherwise look like nothing.
    const where = await Promise.race([
      startReminder('test', coming),
      new Promise<never>((_, reject) =>
        setTimeout(
          () =>
            reject(
              new Error(
                'Still waiting after 15 seconds: an earlier reminder task hasn’t finished.',
              ),
            ),
          15_000,
        ),
      ),
    ]);
    if (where === 'lockScreen')
      return `Started${coming ? ' with Homebound' : ''}. Lock your phone to see it.${
        (await hasAccessCached())
          ? ''
          : ' Arrive Plus isn’t active, so it ends when Arrive reopens.'
      }`;
    throw new Error(
      `The Live Activity didn’t start: ${liveActivityProblem() || 'no reason given.'} A fallback notification is set for ${Math.max(1, prefs.reminderMinutes)} min.`,
    );
  }
  async function run(fn: () => Promise<unknown>) {
    setError('');
    setNote('');
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const title = titles[section] || 'Settings';
  // The banner's call and message buttons reach your person, so they need one with a number.
  const callee = app.people[0];
  const canCall = !!callee && !!telUrl(callee.phone);
  const needsNumber = (button: string) =>
    !callee
      ? `Add your person to use the ${button}.`
      : !canCall
        ? `Add a phone number for ${callee.name} to use the ${button}.`
        : '';
  const callUnavailable = needsNumber('call button');
  const textUnavailable = needsNumber('message button');
  const [toast, setToast] = useState('');
  // A copy of Home's banner preview, drawn exactly over it and above the dimmed backdrop, so
  // changes show at full brightness as they're made.
  const bannerCopy =
    section === 'appearance' && py && px && pw ? (
      <Glide
        from={p0 ? Number(p0) - Number(py) : 0}
        style={{ position: 'absolute', left: Number(px), top: Number(py), width: Number(pw) }}
      >
        <ActivityBannerPreview
          presets={activityShortcuts(app.presets, prefs.activityPresetOrder)}
          design={prefs.lockScreenStyle}
          mini={prefs.lockScreenMini}
          // As on Home: shown before anyone's added, so the copy matches what's under it.
          showCall={prefs.activityCallButton && (!callee || canCall)}
          showText={prefs.activityTextButton && (!callee || canCall)}
          toBottom
          width={Number(pw)}
          onReorder={() => {}}
          onAppearance={() => {}}
          onDragChange={() => {}}
        />
      </Glide>
    ) : undefined;
  return (
    <Screen
      modal
      overlaySheet={Platform.OS !== 'web'}
      sheetFrom={from === 'top' ? 'top' : 'bottom'}
      sheetMaxHeight={room ? Number(room) : undefined}
      aboveBackdrop={bannerCopy}
      message={{
        text: error || toast || note,
        error: !!(error || toast),
        onHide: () => {
          setError('');
          setToast('');
          setNote('');
        },
      }}
      fitContent={Platform.OS !== 'web' && fitContent}
      title={title}
    >
      {section === 'reminders' && (
        <>
          {/* There's no switch: Smart Check-In is always on, unless vacation mode pauses it. */}
          {onVacation(prefs) && <Notice text="Paused while vacation mode is on." />}
          {/* Arrive keeps one person, so there's no one to choose here. */}
          <Txt weight="medium" style={{ fontSize: 13, marginTop: 6, marginBottom: 9 }}>
            Active days
          </Txt>
          <DayPicker
            days={prefs.activeDays}
            onChange={(activeDays) => run(() => app.updatePrefs({ activeDays }))}
          />
          <Txt weight="medium" style={{ fontSize: 13, marginTop: 18, marginBottom: 9 }}>
            Show after
          </Txt>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {([1, 5, 10] as const).map((n) => (
              <Chip
                key={n}
                label={`${n} min`}
                active={prefs.reminderMinutes === n}
                onPress={() =>
                  run(async () => {
                    await app.updatePrefs({ reminderMinutes: n });
                    if (separation) await updateSmartSettings(true, n);
                  })
                }
              />
            ))}
          </View>
          <Section title="Triggers" />
          {Platform.OS === 'ios' && (
            <Row
              title="Going separate ways"
              subtitle={
                partner
                  ? `When you and ${partner.name} clearly head different ways, anywhere.`
                  : 'For someone who also uses Arrive. Pair when you share your QR from People.'
              }
              right={
                <Toggle
                  label="Going separate ways"
                  disabled={!partner && !prefs.smartReminders}
                  value={prefs.smartReminders}
                  onChange={(value) =>
                    run(async () => {
                      if (value) await enableSmartReminders(prefs.reminderMinutes);
                      else await disableSmartReminders(prefs.reminderMinutes);
                      await app.updatePrefs({ smartReminders: value });
                      if (value) await refreshSmart();
                      else setSmartStatus(null);
                    })
                  }
                />
              }
            />
          )}
          {separation && (
            <>
              <Notice
                text={
                  smartStatus?.pair
                    ? `Paired${partner ? ` with ${partner.name}` : ''} · current signal: ${smartStatus.pair.proximityState || 'unknown'}. Only each phone's latest location is kept, never a history.`
                    : 'Waiting for your person to scan your invitation. Nothing is uploaded until they do.'
                }
              />
              {smartStatus?.pair && (
                <Button
                  label="Disconnect"
                  variant="secondary"
                  onPress={() =>
                    run(async () => {
                      await disconnectSmartReminders();
                      // They stay in People as a normal recipient.
                      await app.setSmartPartner(null);
                      await app.updatePrefs({ smartReminders: false });
                      setSmartStatus(null);
                    })
                  }
                />
              )}
            </>
          )}
          {/* Leaving places is always on: there's no switch, just what it does. */}
          <Row
            title="Leaving places"
            subtitle={
              <>
                Reminds you to check in {prefs.reminderMinutes} min after you leave{' '}
                {remembered > 1 ? `one of your ${remembered} ` : remembered ? 'your ' : 'a '}
                <PlacesLink>{remembered > 1 ? 'saved places' : 'saved place'}</PlacesLink> or the
                spot where you last checked in.
              </>
            }
          />
          <ButtonMessage
            label="“Leaving” message"
            value={prefs.leavingMessage}
            fallback={initialPreferences.leavingMessage}
            placeholder="Leaving work now"
            note="Sent from your Lock Screen when you leave somewhere you checked in. Leave it empty and Arrive names that place for you, like “Leaving work now”. Anything you write is sent as written."
            onSave={(leavingMessage) => run(() => app.updatePrefs({ leavingMessage }))}
          />
          <ButtonMessage
            label="“Homebound” message"
            value={prefs.comingMessage}
            fallback={initialPreferences.comingMessage}
            note="Sent from your Lock Screen when you're heading home. It shows only when you've saved Home and aren't there."
            onSave={(comingMessage) => run(() => app.updatePrefs({ comingMessage }))}
          />
          <Row
            title="Keep the banner after Homebound"
            subtitle="Shows your check-ins after you send Homebound. Either way, Home shows when you get there."
            right={
              <Toggle
                label="Keep the banner after Homebound"
                value={prefs.keepBannerAfterHomebound}
                onChange={(keepBannerAfterHomebound) =>
                  run(() => app.updatePrefs({ keepBannerAfterHomebound }))
                }
              />
            }
          />
          {/* What happens once a check-in is sent: on to Messages, or stay here. */}
          <Row
            title="Stay in Arrive after a check-in"
            subtitle="Shows a confirmation instead of opening Messages."
            right={
              <Toggle
                label="Stay in Arrive after a check-in"
                value={prefs.stayInArriveAfterCheckIn}
                onChange={(stayInArriveAfterCheckIn) =>
                  run(() => app.updatePrefs({ stayInArriveAfterCheckIn }))
                }
              />
            }
          />
          <Txt
            tone="muted"
            style={{ textAlign: 'center', fontSize: 11, lineHeight: 18, marginTop: 22 }}
          >
            Your location is never shared.
            {prefs.smartReminders &&
              ' Smart Reminders sends only your latest location to Arrive’s service, to tell when you and your person go separate ways. They never see it.'}
          </Txt>
        </>
      )}
      {section === 'developer' && __DEV__ && (
        <>
          <Txt weight="medium" style={{ fontSize: 13, marginTop: 14, marginBottom: 9 }}>
            Developer tests
          </Txt>
          <Row
            title="Act as if Always location is on"
            subtitle="Hides “Always location is off” and counts it as on. Your phone’s setting doesn’t change."
            right={
              <Toggle
                label="Act as if Always location is on"
                value={pretendAlways}
                onChange={setPretendAlways}
              />
            }
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(
              [
                ['Start Live Activity', () => startTest(false), ''],
                ['Start with Homebound', () => startTest(true), ''],
                ['Update', () => updateTestActivity(), 'Updated the Live Activity.'],
                [
                  'Checked in (simulated)',
                  async () => {
                    const preset = app.presets.find((x) => x.id === 'work') ?? app.presets[0];
                    await afterCheckIn({ kind: 'arrival', presetId: preset.id, name: preset.name });
                    return `As if you sent your ${preset.name} check-in. Lock your phone to see Leaving and Homebound.`;
                  },
                  '',
                ],
                [
                  'Leaving (simulated)',
                  async () => {
                    await afterCheckIn({ kind: 'leaving' });
                    return 'As if you sent Leaving. Lock your phone to see your check-ins.';
                  },
                  '',
                ],
                [
                  'Arrive at a place',
                  async () => {
                    const name = await simulatePlaceEvent('enter');
                    return `Arrived at ${name}. A traveling banner puts it first now; the notification shows in 10 seconds.`;
                  },
                  '',
                ],
                [
                  'Leave a place',
                  async () => {
                    const name = await simulatePlaceEvent('exit');
                    return `Left ${name}. Smart Check-In shows in ${prefs.reminderMinutes} min, unless a banner is already up.`;
                  },
                  '',
                ],
                ['Expire now', () => expireReminder(), 'Expired, as if its time had run out.'],
                ['Complete', () => completeReminder(), 'Completed. It ends in a few seconds.'],
                ['Dismiss', () => dismissReminder(), 'Dismissed.'],
                [
                  'Simulate departure',
                  () => simulateDeparture(10),
                  'In 10 seconds a reminder is due. Open Arrive to see it start.',
                ],
                [
                  'Fallback notification',
                  () => testDepartureReminder(prefs.defaultRecipient),
                  'Lock your phone now. The fallback notification appears in 10 seconds.',
                ],
                ['Open from Live Activity', async () => router.push('/check-in?from=reminder'), ''],
                ['Paywall with trial', async () => router.push('/paywall?preview=trial'), ''],
                [
                  'Show “Check-in sent”',
                  async () =>
                    showCheckInSent({ to: 'Sarah', name: 'Gym', icon: 'gym', color: 'mint' }),
                  '',
                ],
                [
                  'Show “You’re all set”',
                  async () => previewBannerReady(),
                  'Opened, and “Don’t show this again” is cleared.',
                ],
              ] as const
            ).map(([label, fn, done]) => (
              <Chip
                key={label}
                label={label}
                onPress={() =>
                  run(async () => {
                    setNote('Working…');
                    const said = await fn();
                    setNote(typeof said === 'string' ? said : done);
                  })
                }
              />
            ))}
          </View>
          {prefs.smartReminders && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {(
                [
                  ['Smart: together', 'together'],
                  ['Smart: one moves', 'oneMovingAway'],
                  ['Smart: leave together', 'bothLeavingTogether'],
                  ['Smart: later diverge', 'laterDiverging'],
                  ['Smart: stale fix', 'stale'],
                  ['Smart: poor accuracy', 'poorAccuracy'],
                  ['Smart: reunion', 'reunion'],
                  ['Smart: separation confirmed', 'separationConfirmed'],
                  ['Smart: reminder due', 'reminderDue'],
                  ['Smart: push-to-start', 'pushToStart'],
                ] as const
              ).map(([label, scenario]) => (
                <Chip
                  key={scenario}
                  label={label}
                  onPress={() =>
                    run(async () => {
                      const result = await simulateSmartScenario(scenario);
                      setNote(
                        `${label} → ${result.state}${result.scheduled ? ' · reminder queued' : ''}`,
                      );
                      await refreshSmart();
                    })
                  }
                />
              ))}
            </View>
          )}
        </>
      )}
      {section === 'vacation' && (
        <>
          <Row
            title="Vacation mode"
            subtitle={
              onVacation(prefs)
                ? prefs.pausedUntil
                  ? `On until ${new Date(prefs.pausedUntil).toLocaleString(undefined, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}.`
                  : 'On until you turn it off.'
                : 'Pause Lock Screen banners and notifications while you’re away.'
            }
            right={
              <Toggle
                label="Vacation mode"
                value={prefs.vacationMode}
                onChange={(vacationMode) =>
                  run(() =>
                    setVacation({
                      vacationMode,
                      pausedUntil: vacationMode ? vacationEnd(prefs.vacationDays, Date.now()) : 0,
                    }),
                  )
                }
              />
            }
          />
          {/* How long: picked while it's on, counted from the moment it's picked. */}
          {prefs.vacationMode && (
            <>
              <Txt weight="medium" style={{ fontSize: 13, marginTop: 6, marginBottom: 9 }}>
                How long
              </Txt>
              <WheelPicker
                label="How long"
                items={VACATION_DAYS.map((days) => ({ value: days, label: vacationLength(days) }))}
                value={prefs.vacationDays}
                onChange={(days) =>
                  run(() =>
                    setVacation({ vacationDays: days, pausedUntil: vacationEnd(days, Date.now()) }),
                  )
                }
              />
            </>
          )}
        </>
      )}
      {section === 'notifications' && (
        <>
          {/* Only while they're off: without them, none of the ones below can show. */}
          {allowed !== 'granted' && (
            <Row
              title="Notifications are off"
              subtitle={
                Platform.OS === 'web'
                  ? 'Notifications are available in the iPhone app.'
                  : allowed === 'denied'
                    ? 'Tap to turn them on in your phone’s settings.'
                    : 'Tap to allow them.'
              }
              icon={Bell}
              onPress={
                Platform.OS === 'web'
                  ? undefined
                  : () =>
                      run(async () => {
                        try {
                          if (allowed === 'undetermined') await enableNotifications();
                          else await Linking.openSettings();
                        } finally {
                          await refreshAllowed();
                        }
                      })
              }
            />
          )}
          <Row
            title="Open phone settings"
            subtitle="Location and contacts access too"
            icon={Settings2}
            onPress={() => run(() => Linking.openSettings())}
          />
          <Section title="Notify me" />
          <Row
            compact
            title="When you arrive"
            subtitle={
              <>
                A reminder to text{' '}
                {callee?.name.trim() ? (
                  <Text style={{ fontFamily: fonts.bold }}>{callee.name.trim()}</Text>
                ) : (
                  'your person'
                )}{' '}
                when you get home, or to one of your <PlacesLink>places</PlacesLink>
              </>
            }
            right={
              <Toggle
                label="When you arrive"
                value={prefs.arrivalNotifications}
                onChange={(arrivalNotifications) =>
                  run(() => app.updatePrefs({ arrivalNotifications }))
                }
              />
            }
          />
          <Row
            compact
            title="When you leave"
            subtitle="A reminder to check in, if your Lock Screen banner doesn’t show up"
            right={
              <Toggle
                label="When you leave"
                value={prefs.bannerFallbackNotifications}
                onChange={(bannerFallbackNotifications) =>
                  run(async () => {
                    await app.updatePrefs({ bannerFallbackNotifications });
                    // One already waiting goes too.
                    if (!bannerFallbackNotifications) await cancelReminders();
                  })
                }
              />
            }
          />
        </>
      )}
      {section === 'appearance' && (
        <>
          <Txt weight="medium" style={{ fontSize: 13, marginBottom: 9 }}>
            Lock Screen design
          </Txt>
          <LockScreenStylePicker
            value={prefs.lockScreenStyle}
            onChange={(style) =>
              run(async () => {
                await app.updatePrefs({ lockScreenStyle: style });
                // Restyles a Smart Check-In that's already showing.
                await reconcileReminder();
              })
            }
          />
          {/* Room between the design picker and the switches below it. */}
          <View style={{ height: 14 }} />
          <Row
            compact
            title="Mini banner"
            subtitle="Smaller buttons and no labels, to take up less of your Lock Screen"
            right={
              <Toggle
                label="Mini banner"
                value={prefs.lockScreenMini}
                onChange={(lockScreenMini) =>
                  run(async () => {
                    await app.updatePrefs({ lockScreenMini });
                    // Redraws a banner that's already showing.
                    await reconcileReminder();
                  })
                }
              />
            }
          />
          <Row
            compact
            title="Call button"
            subtitle="Call your person from the banner"
            right={
              // Off and greyed out until there's a number to call. A disabled switch swallows
              // taps on iOS, so a cover over it hears the tap and says what's missing.
              <View>
                <Toggle
                  label="Call button"
                  disabled={!!callUnavailable}
                  value={prefs.activityCallButton && !callUnavailable}
                  onChange={(activityCallButton) =>
                    run(async () => {
                      await app.updatePrefs({ activityCallButton });
                      await reconcileReminder();
                    })
                  }
                />
                {!!callUnavailable && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Call button unavailable. ${callUnavailable}`}
                    onPress={() => setToast(callUnavailable)}
                    style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
                  />
                )}
              </View>
            }
          />
          <Row
            compact
            title="Message button"
            subtitle="Text your person from the banner"
            right={
              <View>
                <Toggle
                  label="Message button"
                  disabled={!!textUnavailable}
                  value={prefs.activityTextButton && !textUnavailable}
                  onChange={(activityTextButton) =>
                    run(async () => {
                      await app.updatePrefs({ activityTextButton });
                      await reconcileReminder();
                    })
                  }
                />
                {!!textUnavailable && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Message button unavailable. ${textUnavailable}`}
                    onPress={() => setToast(textUnavailable)}
                    style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
                  />
                )}
              </View>
            }
          />
        </>
      )}
      {section === 'privacy' && (
        <>
          <Txt tone="muted" style={{ fontSize: 13, lineHeight: 20 }}>
            Your person, check-ins, places, preferences, and recent history are stored only on this
            device. There is no Arrive account or cloud recovery. Smart Check-In sends the
            Cloudflare service only anonymous requests to start it after you leave a remembered
            place (never where), and, if you pair with someone, each paired phone&apos;s latest
            location. Deleting the app or losing this device can lose local data.
          </Txt>
          <Row
            title="Privacy & permissions"
            icon={Shield}
            onPress={() => router.push('/privacy')}
          />
          <Row title="Clear app data" icon={Trash2} danger onPress={() => setConfirmClear(true)} />
          <ConfirmDialog
            visible={confirmClear}
            title="Clear all app data?"
            message="This permanently clears all saved people, places, check-ins, preferences, and history on this device. It does not cancel an App Store or Play subscription."
            confirmLabel="Yes, clear everything"
            cancelLabel="Keep my data"
            busy={busy}
            onCancel={() => setConfirmClear(false)}
            onConfirm={() => {
              setBusy(true);
              void run(async () => {
                await app.clearAppData();
                setConfirmClear(false);
                // Starting over: close Settings and go through onboarding like a new install.
                if (router.canDismiss()) router.dismissAll();
                router.replace('/welcome');
              }).finally(() => setBusy(false));
            }}
          />
        </>
      )}
      {section === 'support' && (
        <>
          <Row title="Help & FAQ" icon={HelpCircle} onPress={() => router.push('/help')} />
          <Row
            title="Contact support"
            icon={Mail}
            subtitle={
              process.env.EXPO_PUBLIC_SUPPORT_EMAIL
                ? undefined
                : 'Support address not configured in this build'
            }
            onPress={
              process.env.EXPO_PUBLIC_SUPPORT_EMAIL
                ? () =>
                    run(() => Linking.openURL(`mailto:${process.env.EXPO_PUBLIC_SUPPORT_EMAIL}`))
                : undefined
            }
          />
        </>
      )}
      {!titles[section] && <Button label="Back to settings" variant="ghost" onPress={goBack} />}
    </Screen>
  );
}

/**
 * Moves its content from `from` points away to where it's placed, in step with Home scrolling
 * the banner preview into view, so the copy and the real preview move as one.
 */
function Glide({
  from,
  style,
  children,
}: {
  from: number;
  style: ViewStyle;
  children: React.ReactNode;
}) {
  const offset = useSharedValue(from);
  useEffect(() => {
    // About as long as iOS takes to scroll a page by code.
    offset.set(withTiming(0, { duration: 300, easing: Easing.inOut(Easing.ease) }));
  }, [offset]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  return <Animated.View style={[style, moving]}>{children}</Animated.View>;
}
