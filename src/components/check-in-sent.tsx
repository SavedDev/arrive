import { SentArt } from '@/components/sent-art';
import { Button, Txt } from '@/components/ui';
import type { Accent, IconName } from '@/lib/types';
import { useApp } from '@/state/app';
import { Info } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { FullWindowOverlay } from 'react-native-screens';

/** What went, and to whom. */
export type SentCheckIn = { to: string; name: string; icon: IconName; color: Accent };

const listeners = new Set<(sent: SentCheckIn) => void>();
/** Opens "Check-in sent" over whatever's on screen. */
export function showCheckInSent(sent: SentCheckIn) {
  listeners.forEach((fn) => fn(sent));
}
/** Lets Messages finish sliding away first. */
const SETTLE_MS = 400;

/**
 * "Check-in sent", after Messages reports a check-in went. Messages only says you tapped Send,
 * not that the text arrived, so it says so too.
 */
export function CheckInSentPopup() {
  const { colors } = useApp();
  const { width } = useWindowDimensions();
  const [sent, setSent] = useState<SentCheckIn | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (next: SentCheckIn) => {
      clearTimeout(timer);
      timer = setTimeout(() => setSent(next), SETTLE_MS);
    };
    listeners.add(show);
    return () => {
      listeners.delete(show);
      clearTimeout(timer);
    };
  }, []);
  if (!sent) return null;
  const close = () => setSent(null);
  const cardWidth = Math.min(380, width - 48);
  const popup = (
    <Animated.View entering={FadeIn.duration(200)} style={StyleSheet.absoluteFill}>
      {/* A tap outside closes it too. */}
      <Pressable
        accessibilityLabel="Close"
        onPress={close}
        style={{
          flex: 1,
          backgroundColor: 'rgba(20, 30, 25, 0.5)',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 24,
        }}
      >
        <Pressable
          accessibilityViewIsModal
          onPress={() => {}}
          style={{
            width: cardWidth,
            backgroundColor: colors.surface,
            borderRadius: 28,
            padding: 20,
          }}
        >
          <SentArt width={cardWidth - 40} icon={sent.icon} color={sent.color} />
          <Txt
            weight="rounded"
            accessibilityRole="header"
            style={{ fontSize: 24, lineHeight: 31, textAlign: 'center', marginTop: 18 }}
          >
            Check-in sent
          </Txt>
          {/* <Txt
            tone="muted"
            style={{ fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 6 }}
          >
            {`Your ${sent.name} check-in is on its way to ${sent.to}.`}
          </Txt> */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              // justifyContent: 'center',
              gap: 6,
              marginTop: 12,
            }}
          >
            <Info size={13} color={colors.muted} />
            <Txt tone="muted" style={{ fontSize: 12, lineHeight: 16, flexShrink: 1 }}>
              Delivery isn’t verified
            </Txt>
          </View>
          <Button label="Done" onPress={close} style={{ marginTop: 20 }} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
  // iOS: above everything, sheets included (see BannerReadyModal).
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
