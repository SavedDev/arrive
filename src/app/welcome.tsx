import { useAddContact } from '@/components/add-contact';
import { useAlwaysLocationOff } from '@/components/location-warning';
import {
  CheckInArt,
  CheckInFlowArt,
  MessageArt,
  PeopleArt,
  Scribble,
} from '@/components/onboarding-art';
import { HomeArt, SetupArt, StarterArt } from '@/components/starter-art';
import { TIME_SAVED_PERCENT, TimeSavedArt } from '@/components/time-saved-art';
import { Avatar, Button, Field, Screen, Toggle, Txt } from '@/components/ui';
import { presetIcons } from '@/design/icons';
import { accents } from '@/design/theme';
import { errorMessage, HOME_PRESET_ID, MIN_STARTERS, OTHER_PRESET_ID } from '@/lib/domain';
import { enableNotifications } from '@/lib/notifications';
import { STARTER_PICKS, starterChoices, type Person, type Place } from '@/lib/types';
import { useApp } from '@/state/app';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Redirect, router } from 'expo-router';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import {
  Bell,
  Check,
  ChevronRight,
  House,
  Keyboard,
  MapPin,
  ScanLine,
  Sparkles,
  UserRound,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';
/** Every onboarding screen there is. Which of them show, and in what order, is FLOW. */
const [INTRO, TIME, SETUP, PERSON, WORDS, CHECKINS, HOME, REMINDERS] = [0, 1, 2, 3, 4, 5, 6, 7];
/**
 * Onboarding, in order: what Arrive does, the time it saves, what setting up involves, your
 * person, your check-ins, your Home, and Always location (with notifications).
 * "Make it your own" (WORDS, Other's message) is out for now but kept: add WORDS back after
 * PERSON to bring it back.
 */
const FLOW = [INTRO, TIME, SETUP, PERSON, CHECKINS, HOME, REMINDERS];
const STEPS = FLOW.length;
const MESSAGE_MAX = 120;
export default function Welcome() {
  const app = useApp();
  const contact = useAddContact();
  const [at, setAt] = useState(0),
    // Your words are Other's: the check-in for anywhere without one of its own.
    [message, setMessage] = useState(
      () => app.presets.find((p) => p.id === OTHER_PRESET_ID)?.message ?? '',
    ),
    [picked, setPicked] = useState(STARTER_PICKS),
    [error, setError] = useState('');
  const { width } = useWindowDimensions();
  // Arrive keeps one person: picking someone here replaces whoever was picked before.
  const chosen = app.people[0];
  const step = FLOW[at];
  // Onboarding saves one place, Home. Any other place waits for Locations.
  const home = app.places.find((p) => p.presetId === HOME_PRESET_ID);
  // Already set up (an upgrade, or opened from a stale link): straight to Home.
  if (app.prefs.onboardingDone) return <Redirect href="/" />;
  async function next() {
    try {
      setError('');
      if (step === WORDS) {
        if (!message.trim()) throw new Error('Write a message first.');
        const other = app.presets.find((p) => p.id === OTHER_PRESET_ID);
        if (other) await app.savePreset({ ...other, message: message.trim() });
      }
      if (step === CHECKINS) await app.chooseStarters(picked);
      if (at === STEPS - 1) await finish();
      else setAt((a) => a + 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  // Onboarding is the first thing a new install shows; finishing or skipping lands on Home.
  async function finish() {
    await app.updatePrefs({ onboardingDone: true });
    router.replace('/');
  }
  return (
    <Screen
      message={{
        text: error || contact.error,
        error: true,
        onHide: () => {
          setError('');
          contact.clearError();
        },
      }}
      // Back and Continue stay at the bottom while the step scrolls above them.
      footer={
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {at > 0 && (
            <Button
              label="Back"
              variant="secondary"
              onPress={() => setAt((a) => a - 1)}
              style={{ flex: 1 }}
            />
          )}
          <Button
            label={
              (step === PERSON && !app.people.length) || (step === HOME && !home)
                ? 'Skip for now'
                : 'Continue'
            }
            onPress={next}
            style={{ flex: 3 }}
          />
        </View>
      }
    >
      {/* Progress, centred at the top. No Skip: onboarding is short. */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 44,
          marginBottom: 8,
        }}
      >
        <Progress step={at} />
      </View>
      {step === INTRO && (
        <View style={{ alignItems: 'center' }}>
          {/* Lower on the screen, so the step doesn't sit high with empty space below. */}
          <View style={{ marginTop: 56 }}>
            <CheckInFlowArt width={Math.min(350, width - 32)} to="Andy" />
          </View>
          <View style={{ alignItems: 'center', marginTop: 18 }}>
            <Txt weight="display" style={{ fontSize: 40, lineHeight: 48, textAlign: 'center' }}>
              Peace of mind
            </Txt>
            {/* A hand-drawn line under "mind". */}
            <View style={{ marginTop: -6, marginLeft: 150 }}>
              <Scribble width={96} />
            </View>
          </View>
          <Txt
            tone="muted"
            style={{
              textAlign: 'center',
              fontSize: 16,
              lineHeight: 24,
              marginTop: 14,
              marginBottom: 26,
            }}
          >
            Keep the people you love updated with the convenience of your Lock Screen.
          </Txt>
        </View>
      )}
      {step === TIME && (
        <View style={{ alignItems: 'center' }}>
          <View style={{ marginTop: 56 }}>
            <TimeSavedArt width={Math.min(330, width - 32)} />
          </View>
          <View style={{ alignItems: 'center', marginTop: 30 }}>
            <Txt weight="display" style={{ fontSize: 40, lineHeight: 48, textAlign: 'center' }}>
              {TIME_SAVED_PERCENT}% less time
            </Txt>
            {/* A hand-drawn line under the percentage. */}
            <View style={{ marginTop: -6, marginRight: 150 }}>
              <Scribble width={92} />
            </View>
          </View>
          <Txt
            tone="muted"
            style={{
              textAlign: 'center',
              fontSize: 16,
              lineHeight: 24,
              marginTop: 14,
              marginBottom: 26,
            }}
          >
            No finding your person or typing it out. Tap a check-in, then tap Send.
          </Txt>
        </View>
      )}
      {step === SETUP && (
        <View style={{ alignItems: 'center' }}>
          <View style={{ marginTop: 48 }}>
            <SetupArt width={Math.min(300, width - 48)} />
          </View>
          <View style={{ alignItems: 'center', marginTop: 30 }}>
            <Txt
              weight="display"
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ fontSize: 36, lineHeight: 44, textAlign: 'center' }}
            >
              Let’s set you up
            </Txt>
            {/* A hand-drawn line under "set you up". */}
            <View style={{ marginTop: -6, marginLeft: 110 }}>
              <Scribble width={130} />
            </View>
          </View>
          <Txt
            tone="muted"
            style={{
              textAlign: 'center',
              fontSize: 16,
              lineHeight: 24,
              marginTop: 14,
              marginBottom: 26,
            }}
          >
            3 quick steps and Arrive is ready for you.
          </Txt>
        </View>
      )}
      {step === PERSON && (
        <>
          <View style={{ alignItems: 'center' }}>
            <View style={{ marginTop: 40 }}>
              <PeopleArt width={Math.min(250, width - 64)} />
            </View>
            <Txt
              weight="display"
              style={{
                fontSize: 30,
                lineHeight: 37,
                textAlign: 'center',
                marginTop: 14,
                marginBottom: 24,
              }}
            >
              Who do you want to check in with?
            </Txt>
            {/* <Txt
              tone="muted"
              style={{
                textAlign: 'center',
                fontSize: 15,
                lineHeight: 22,
                marginTop: 8,
                marginBottom: 22,
              }}
            >
              Choose one person for your check-ins. They don’t need Arrive to get your texts.
            </Txt> */}
          </View>
          {chosen ? (
            <ChosenPerson
              person={chosen}
              onRemove={() =>
                void app.deletePerson(chosen.id).catch((e) => setError(errorMessage(e)))
              }
            />
          ) : (
            <View style={{ gap: 12 }}>
              <Option
                icon={UserRound}
                title="Choose Contact"
                recommended
                busy={contact.busy}
                onPress={contact.start}
              />
              <Option
                icon={ScanLine}
                tint="peach"
                title="Connect with Arrive"
                subtitle="Use QR for Smart Reminders"
                onPress={() => router.push('/scan')}
              />
              <Option
                icon={Keyboard}
                title="Enter Manually"
                subtitle="Type a phone number"
                onPress={() => router.push('/person')}
              />
            </View>
          )}
          {contact.sheet}
        </>
      )}
      {step === WORDS && (
        <>
          <View style={{ alignItems: 'center' }}>
            <View style={{ marginTop: 40 }}>
              <MessageArt width={Math.min(330, width - 32)} to="Kelly" />
            </View>
            <View style={{ alignItems: 'center', marginTop: 10 }}>
              <Txt weight="display" style={{ fontSize: 36, lineHeight: 44, textAlign: 'center' }}>
                Make it your own.
              </Txt>
              {/* A hand-drawn line under "your". */}
              <View style={{ marginTop: -6, marginLeft: 50 }}>
                <Scribble width={80} />
              </View>
            </View>
            <Txt
              tone="muted"
              style={{
                textAlign: 'center',
                fontSize: 16,
                lineHeight: 24,
                marginTop: 12,
                marginBottom: 22,
              }}
            >
              Set the message for anywhere that doesn’t have a check-in of its own.
            </Txt>
          </View>
          <Field
            label="Other check-in message"
            hideLabel
            multiline
            value={message}
            onChangeText={setMessage}
            maxLength={MESSAGE_MAX}
            style={{ minHeight: 100, textAlignVertical: 'top' }}
          />
          {/* Under the field: the count on the left, Clear on the right. */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: -14,
              marginBottom: 4,
              minHeight: 24,
            }}
          >
            {/* In a touch from the edge. */}
            <Txt tone="muted" style={{ fontSize: 12, marginLeft: 6 }}>
              {message.length} / {MESSAGE_MAX}
            </Txt>
            {!!message && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear Other check-in message"
                hitSlop={12}
                onPress={() => setMessage('')}
              >
                {({ pressed }) => (
                  <Txt
                    tone="green"
                    weight="medium"
                    style={{ fontSize: 13, opacity: pressed ? 0.6 : 1 }}
                  >
                    Clear
                  </Txt>
                )}
              </Pressable>
            )}
          </View>
        </>
      )}
      {step === CHECKINS && (
        <>
          <View style={{ alignItems: 'center' }}>
            <View style={{ marginTop: 12 }}>
              <StarterArt width={Math.min(200, width - 64)} />
            </View>
            <View style={{ alignItems: 'center', marginTop: 18 }}>
              <Txt
                weight="display"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ fontSize: 34, lineHeight: 42, textAlign: 'center' }}
              >
                Your everyday places
              </Txt>
              {/* A hand-drawn line under "places". */}
              <View style={{ marginTop: -6, marginLeft: 170 }}>
                <Scribble width={100} />
              </View>
            </View>
            <Txt
              tone="muted"
              style={{
                textAlign: 'center',
                fontSize: 16,
                lineHeight: 24,
                marginTop: 8,
                marginBottom: 18,
              }}
            >
              Pick at least two places you check in from. The first ones go on your Lock Screen
              banner.
            </Txt>
          </View>
          <StarterPicker
            picked={picked}
            onToggle={(id) => {
              // At least two: the Lock Screen banner always has two check-ins to offer.
              if (picked.includes(id) && picked.length <= MIN_STARTERS) {
                setError(`Pick at least ${MIN_STARTERS} check-ins.`);
                return;
              }
              setError('');
              setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
            }}
          />
        </>
      )}
      {step === HOME && (
        <>
          <View style={{ alignItems: 'center' }}>
            <View style={{ marginTop: 32 }}>
              <HomeArt width={Math.min(320, width - 32)} />
            </View>
            <View style={{ alignItems: 'center', marginTop: 14 }}>
              <Txt weight="display" style={{ fontSize: 36, lineHeight: 44, textAlign: 'center' }}>
                Where’s home?
              </Txt>
              {/* A hand-drawn line under "home". */}
              <View style={{ marginTop: -6, marginLeft: 120 }}>
                <Scribble width={90} />
              </View>
            </View>
            <Txt
              tone="muted"
              style={{
                textAlign: 'center',
                fontSize: 16,
                lineHeight: 24,
                marginTop: 12,
                marginBottom: 22,
              }}
            >
              When you leave Home, check-ins show up on your Lock Screen, ready for wherever you go.
            </Txt>
          </View>
          {home ? (
            <ChosenHome
              place={home}
              onChange={() => router.push({ pathname: '/location', params: { id: home.id } })}
            />
          ) : (
            <Option
              icon={House}
              title="Add Home"
              recommended
              onPress={() =>
                router.push({ pathname: '/location', params: { home: '1', only: '1' } })
              }
            />
          )}
        </>
      )}
      {step === REMINDERS && (
        <>
          <View style={{ alignItems: 'center' }}>
            {/* Smaller than the other steps' art, so both switches fit below without scrolling. */}
            <View style={{ marginTop: 8 }}>
              <CheckInArt width={Math.min(270, width - 32)} tap={false} bell to="Kelly" />
            </View>
            <View style={{ alignItems: 'center', marginTop: 10 }}>
              <Txt
                weight="display"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ fontSize: 30, lineHeight: 38, textAlign: 'center' }}
              >
                Know when you leave.
              </Txt>
              {/* A hand-drawn line under "leave". */}
              <View style={{ marginTop: -6, marginLeft: 196 }}>
                <Scribble width={80} />
              </View>
            </View>
            <Txt
              tone="muted"
              style={{
                textAlign: 'center',
                fontSize: 16,
                lineHeight: 24,
                marginTop: 12,
                marginBottom: 16,
              }}
            >
              Set location to Always, so your check-ins show up on your Lock Screen when you leave.
              Your location is{' '}
              <Txt weight="bold" tone="muted" style={{ fontSize: 16, lineHeight: 24 }}>
                never
              </Txt>{' '}
              shared.
            </Txt>
          </View>
          <AlwaysLocationToggle onError={setError} />
          {/* Notifications too: Arrive also lets you know when you arrive somewhere. */}
          <View style={{ marginTop: 12 }}>
            <NotificationsToggle onError={setError} />
          </View>
        </>
      )}
    </Screen>
  );
}

/** Progress through onboarding: a short bar that fills step by step. */
function Progress({ step, count = STEPS }: { step: number; count?: number }) {
  const { colors } = useApp();
  const fill = useAnimatedStyle(() => ({
    width: withTiming(`${((step + 1) / count) * 100}%`, { duration: 250 }),
  }));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step + 1} of ${count}`}
      accessibilityValue={{ min: 1, max: count, now: step + 1 }}
      style={{
        width: 120,
        height: 6,
        borderRadius: 3,
        overflow: 'hidden',
        backgroundColor: colors.softGreen,
      }}
    >
      <Animated.View
        style={[{ height: '100%', borderRadius: 3, backgroundColor: colors.green }, fill]}
      />
    </View>
  );
}

/** One way to add your person: icon, label, and a chevron. The recommended one is tinted. */
function Option({
  icon: Icon,
  title,
  subtitle,
  recommended = false,
  tint = 'mint',
  busy = false,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  recommended?: boolean;
  tint?: 'mint' | 'peach';
  busy?: boolean;
  onPress: () => void;
}) {
  const { colors, isDark } = useApp();
  const accent = accents[tint];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={recommended ? `${title}, recommended` : title}
      accessibilityState={{ busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        minHeight: 78,
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: recommended ? 'transparent' : colors.border,
        backgroundColor: recommended ? colors.softGreen : colors.surface,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <View
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          alignItems: 'center',
          justifyContent: 'center',
          // The recommended card is already green, so its circle is a shade deeper to stand out.
          backgroundColor: recommended
            ? isDark
              ? '#3A5A44'
              : '#D3E6CC'
            : isDark
              ? accent.dark
              : accent.bg,
        }}
      >
        {busy ? (
          <ActivityIndicator color={colors.green} />
        ) : (
          <Icon
            size={21}
            color={tint === 'peach' ? accent.ink : colors.green}
            fill={recommended ? colors.green : 'none'}
            strokeWidth={2}
          />
        )}
      </View>
      <View
        style={{
          width: 1,
          alignSelf: 'stretch',
          backgroundColor: colors.border,
          marginVertical: 6,
        }}
      />
      <View style={{ flex: 1, gap: 5 }}>
        <Txt weight="rounded" style={{ fontSize: 17, lineHeight: 22 }}>
          {title}
        </Txt>
        {recommended ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              alignSelf: 'flex-start',
              gap: 5,
              paddingHorizontal: 10,
              paddingVertical: 3,
              borderRadius: 12,
              backgroundColor: isDark ? colors.subtle : '#DCEBD6',
            }}
          >
            <Sparkles size={11} color={colors.green} />
            <Txt tone="green" weight="medium" style={{ fontSize: 12, lineHeight: 16 }}>
              Recommended
            </Txt>
          </View>
        ) : (
          !!subtitle && (
            <Txt tone="muted" style={{ fontSize: 13, lineHeight: 18 }}>
              {subtitle}
            </Txt>
          )
        )}
      </View>
      <ChevronRight size={20} color={colors.text} />
    </Pressable>
  );
}

/**
 * Always location: what lets Arrive notice you leaving. Turning it on asks iOS (While Using
 * first, then Always). iOS asks only once, so after a no it points to Settings instead.
 */
function AlwaysLocationToggle({ onError }: { onError: (message: string) => void }) {
  const { colors } = useApp();
  const { granted, refresh } = useAlwaysLocationOff();
  const [blocked, setBlocked] = useState(false);
  const on = granted === true;
  async function change(value: boolean) {
    onError('');
    setBlocked(false);
    // Arrive can't take the permission back itself: that's done in Settings.
    if (!value) {
      if (on) await Linking.openSettings().catch(() => {});
      return;
    }
    try {
      const foreground = await Location.requestForegroundPermissionsAsync();
      const background = foreground.granted
        ? await Location.requestBackgroundPermissionsAsync()
        : null;
      if (!background?.granted) setBlocked(true);
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      refresh();
    }
  }
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingHorizontal: 18,
          paddingVertical: 14,
          borderRadius: 20,
          backgroundColor: colors.softGreen,
        }}
      >
        <MapPin size={21} color={colors.green} />
        <Txt weight="rounded" style={{ flex: 1, fontSize: 16 }}>
          Always location
        </Txt>
        <Toggle label="Always location" value={on} onChange={(v) => void change(v)} />
      </View>
      {blocked && !on && (
        <Pressable
          accessibilityRole="button"
          onPress={() => void Linking.openSettings()}
          style={{ marginTop: 10, minHeight: 36, justifyContent: 'center' }}
        >
          <Txt tone="muted" style={{ fontSize: 13, textAlign: 'center' }}>
            Choose Always in{' '}
            <Txt tone="green" weight="medium" style={{ fontSize: 13 }}>
              Settings → Location
            </Txt>
          </Txt>
        </Pressable>
      )}
    </>
  );
}

/**
 * Notifications on or off. Turning it on asks iOS; turning it off just means "not now".
 * iOS only asks once, so if it was declined before, this explains how to turn it on instead.
 */
function NotificationsToggle({ onError }: { onError: (message: string) => void }) {
  const { colors } = useApp();
  const [on, setOn] = useState(false),
    [blocked, setBlocked] = useState(false);
  useEffect(() => {
    void Notifications.getPermissionsAsync()
      .then((p) => setOn(p.granted))
      .catch(() => {});
  }, []);
  async function change(value: boolean) {
    onError('');
    setBlocked(false);
    setOn(value);
    if (!value) return;
    try {
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return;
      if (!current.canAskAgain) {
        setOn(false);
        setBlocked(true);
        return;
      }
      await enableNotifications();
    } catch (e) {
      setOn(false);
      onError(errorMessage(e));
    }
  }
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingHorizontal: 18,
          paddingVertical: 14,
          borderRadius: 20,
          backgroundColor: colors.softGreen,
        }}
      >
        <Bell size={21} color={colors.green} />
        <Txt weight="rounded" style={{ flex: 1, fontSize: 16 }}>
          Enable notifications
        </Txt>
        <Toggle label="Enable notifications" value={on} onChange={(v) => void change(v)} />
      </View>
      {blocked && (
        <Pressable
          accessibilityRole="button"
          onPress={() => void Linking.openSettings()}
          style={{ marginTop: 10, minHeight: 36, justifyContent: 'center' }}
        >
          <Txt tone="muted" style={{ fontSize: 13, textAlign: 'center' }}>
            Notifications are off for Arrive.{' '}
            <Txt tone="green" weight="medium" style={{ fontSize: 13 }}>
              Turn them on in Settings
            </Txt>
          </Txt>
        </Pressable>
      )}
    </>
  );
}

/** Step 2 once someone is chosen: who they are, and Remove to pick again. */
function ChosenPerson({ person, onRemove }: { person: Person; onRemove: () => void }) {
  const { colors } = useApp();
  const phone = parsePhoneNumberFromString(person.phone)?.formatInternational() ?? person.phone;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 16,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <Avatar person={person} size={52} />
      <View style={{ flex: 1 }}>
        <Txt weight="rounded" numberOfLines={1} style={{ fontSize: 18, lineHeight: 24 }}>
          {person.name}
        </Txt>
        <Txt tone="muted" numberOfLines={1} style={{ fontSize: 14, lineHeight: 20 }}>
          {phone}
        </Txt>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove ${person.name}`}
        hitSlop={10}
        onPress={onRemove}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: 'center',
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Txt tone="green" weight="medium" style={{ fontSize: 14 }}>
          Remove
        </Txt>
      </Pressable>
    </View>
  );
}

/**
 * The starter check-ins: tap to pick or unpick. Just a choice here; editing waits for Home.
 */
function StarterPicker({ picked, onToggle }: { picked: string[]; onToggle: (id: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {starterChoices.map((p) => (
        <StarterChoice
          key={p.id}
          preset={p}
          on={picked.includes(p.id)}
          onPress={() => onToggle(p.id)}
        />
      ))}
    </View>
  );
}

/** How faded a starter that isn't picked is. */
const UNPICKED = 0.6;
/** One starter: its own color when picked, faded when not, easing between the two. */
function StarterChoice({
  preset,
  on,
  onPress,
}: {
  preset: (typeof starterChoices)[number];
  on: boolean;
  onPress: () => void;
}) {
  const { isDark } = useApp();
  const Icon = presetIcons[preset.icon];
  const accent = accents[preset.color];
  const ink = isDark ? accent.bg : accent.ink;
  // Moves the moment it's tapped and settles gently: no slow start, so it never feels late.
  const ease = { duration: 180, easing: Easing.out(Easing.cubic) };
  const tile = useAnimatedStyle(() => ({ opacity: withTiming(on ? 1 : UNPICKED, ease) }));
  const check = useAnimatedStyle(() => ({
    opacity: withTiming(on ? 1 : 0, ease),
    transform: [{ scale: withTiming(on ? 1 : 0.6, ease) }],
  }));
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={preset.name}
      accessibilityState={{ checked: on }}
      aria-checked={on}
      onPress={onPress}
      style={({ pressed }) => ({ width: '31%', flexGrow: 1, opacity: pressed ? 0.85 : 1 })}
    >
      <Animated.View
        style={[
          {
            height: 92,
            borderRadius: 20,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: isDark ? accent.dark : accent.bg,
          },
          tile,
        ]}
      >
        <Icon size={24} color={ink} strokeWidth={1.7} />
        <Txt weight="medium" numberOfLines={1} style={{ fontSize: 14, lineHeight: 18, color: ink }}>
          {preset.name}
        </Txt>
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: 9,
              right: 9,
              width: 17,
              height: 17,
              borderRadius: 8.5,
              alignItems: 'center',
              justifyContent: 'center',
              // In the tile's own ink, so each check belongs to its tile.
              backgroundColor: accent.ink,
            },
            check,
          ]}
        >
          <Check size={10} color="#FFFFFF" strokeWidth={3.4} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

/** The Home step once Home is saved: where it is, and Change to move it. */
function ChosenHome({ place, onChange }: { place: Place; onChange: () => void }) {
  const { colors } = useApp();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 16,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.softGreen,
        }}
      >
        <House size={24} color={colors.green} strokeWidth={1.8} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt weight="rounded" numberOfLines={1} style={{ fontSize: 18, lineHeight: 24 }}>
          Home
        </Txt>
        <Txt tone="muted" numberOfLines={1} style={{ fontSize: 14, lineHeight: 20 }}>
          {place.address}
        </Txt>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Change Home"
        hitSlop={10}
        onPress={onChange}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: 'center',
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Txt tone="green" weight="medium" style={{ fontSize: 14 }}>
          Change
        </Txt>
      </Pressable>
    </View>
  );
}
