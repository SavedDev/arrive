import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { usePathname } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Check } from 'lucide-react-native';
import { Button, Txt } from '@/components/ui';
import { ReadyArt } from '@/components/ready-art';
import { useAlwaysLocationOff } from '@/components/location-warning';
import { useAccess } from '@/lib/access';
import { firstName } from '@/lib/domain';
import { bannerReady } from '@/lib/smart-checkin';
import { read, write } from '@/lib/storage';
import { useApp } from '@/state/app';

const KEY = 'banner-ready';
/** Whether everything was in place last time Arrive looked, and "Don't show this again". */
type Seen = { wasReady: boolean; hidden: boolean };
/** Screens it waits to leave: the paywall, onboarding, and the reminder itself. */
const NOT_HERE = ['/paywall', '/welcome', '/reminder'];
/** Lets a sheet that just closed (saving Home, adding your person) finish first. */
const SETTLE_MS = 900;

const previewers = new Set<() => void>();
/** Developer tests (local development only): open it now, and forget "Don't show this again". */
export function previewBannerReady() {
  previewers.forEach((fn) => fn());
}

/**
 * "You're all set": opens over whatever's on screen each time everything the Lock Screen
 * banner needs falls into place (your person, Home, Always location, Smart Check-In, Arrive
 * Plus), unless you've asked it not to.
 */
export function BannerReadyModal() {
  const app = useApp();
  const { colors } = app;
  const access = useAccess();
  const { granted } = useAlwaysLocationOff();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const person =
    app.people.find((p) => p.id === app.prefs.defaultRecipient) || app.people[0] || null;
  // Local development leaves Arrive Plus out of it, so the rest can be tested.
  const known = granted !== null && (__DEV__ || access !== 'checking');
  const ready = bannerReady({
    // Vacation mode turns Smart Check-In off and back on; that's a pause, not setting up, so
    // it never counts here (ending it doesn't open "You're all set").
    prefs: { ...app.prefs, smartCheckIn: app.prefs.smartCheckIn || app.prefs.vacationMode },
    // Local development counts a saved Home even with "Remember this place" off, since
    // watching places doesn't work there.
    places: __DEV__ ? app.places.map((p) => ({ ...p, enabled: true })) : app.places,
    people: app.people,
    alwaysLocation: granted === true,
    plus: __DEV__ || access === 'active',
  });

  const [seen, setSeen] = useState<Seen | null>(null);
  const [due, setDue] = useState(false);
  const [open, setOpen] = useState(false);
  const [dontShow, setDontShow] = useState(false);
  useEffect(() => {
    void read<Seen>(KEY, { wasReady: false, hidden: false })
      .then(setSeen)
      .catch(() => setSeen({ wasReady: false, hidden: false }));
  }, []);
  useEffect(() => {
    if (!__DEV__) return;
    const preview = () => {
      setSeen((s) => s && { ...s, hidden: false });
      setDue(true);
      setOpen(true);
    };
    previewers.add(preview);
    return () => {
      previewers.delete(preview);
    };
  }, []);
  // Ready now and not last time: it's due. No longer ready: it isn't.
  if (seen && known && ready !== seen.wasReady) {
    setSeen({ ...seen, wasReady: ready });
    setDue(ready && !seen.hidden);
    setOpen(false);
  }
  useEffect(() => {
    if (seen) void write(KEY, seen).catch(() => {});
  }, [seen]);
  const waiting = NOT_HERE.includes(pathname);
  useEffect(() => {
    if (!due || waiting) return;
    const timer = setTimeout(() => setOpen(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [due, waiting]);

  function close() {
    setDue(false);
    setOpen(false);
    if (dontShow) setSeen((s) => s && { ...s, hidden: true });
  }

  const name = person ? firstName(person.name) : 'your person';
  const cardWidth = Math.min(380, width - 48);
  if (!due || !open) return null;
  const popup = (
    <Animated.View
      entering={FadeIn.duration(220)}
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: 'rgba(20, 30, 25, 0.5)',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 24,
        },
      ]}
    >
      <View
        accessibilityViewIsModal
        style={{
          width: cardWidth,
          backgroundColor: colors.surface,
          borderRadius: 28,
          padding: 20,
        }}
      >
        <ReadyArt width={cardWidth - 40} to={name} />
        <Txt
          weight="rounded"
          accessibilityRole="header"
          style={{ fontSize: 24, lineHeight: 31, textAlign: 'center', marginTop: 18 }}
        >
          You’re all set!
        </Txt>
        <Txt
          tone="muted"
          style={{ fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 6 }}
        >
          Next time you leave Home, your check-ins will appear on your Lock Screen.
        </Txt>
        <Button label="Got it" onPress={close} style={{ marginTop: 22 }} />
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel="Don’t show this again"
          accessibilityState={{ checked: dontShow }}
          aria-checked={dontShow}
          hitSlop={8}
          onPress={() => setDontShow((v) => !v)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'center',
            gap: 9,
            marginTop: 14,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <View
            style={{
              width: 20,
              height: 20,
              borderRadius: 6,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1.5,
              borderColor: dontShow ? colors.green : colors.muted,
              backgroundColor: dontShow ? colors.green : 'transparent',
            }}
          >
            {dontShow && <Check size={13} color={colors.surface} strokeWidth={3} />}
          </View>
          <Txt tone="muted" style={{ fontSize: 13, lineHeight: 18 }}>
            Don’t show this again
          </Txt>
        </Pressable>
      </View>
    </Animated.View>
  );
  // iOS: drawn in its own window above everything, sheets included. A modal presented from
  // under an open sheet can't show, and leaves Arrive stuck.
  if (Platform.OS === 'ios')
    return (
      <FullWindowOverlay unstable_accessibilityContainerViewIsModal>{popup}</FullWindowOverlay>
    );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      {popup}
    </Modal>
  );
}
