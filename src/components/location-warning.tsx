import { Txt } from '@/components/ui';
import { syncGeofences } from '@/lib/location';
import { usePretendAlwaysLocation } from '@/lib/dev-location';
import { useApp } from '@/state/app';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { House, MapPinOff, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform, Pressable, View } from 'react-native';

/**
 * Smart Check-In starts on its own when you leave a place, which needs Always location. When
 * that's off, Home says so plainly and offers the fix. Manual check-ins still work either way.
 */
export function useAlwaysLocationOff() {
  const { prefs } = useApp();
  const [always, setAlways] = useState<boolean | null>(null);
  const refresh = useCallback(() => {
    void Location.getBackgroundPermissionsAsync()
      .then((p) => setAlways(p.granted))
      .catch(() => setAlways(null));
  }, []);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    refresh();
    // Coming back from iOS Settings is when the permission usually changes.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);
  // Local development can act as if it's on (Developer tests).
  const [pretend] = usePretendAlwaysLocation();
  const granted = Platform.OS === 'web' || pretend ? true : always;
  return {
    off: prefs.smartCheckIn && granted === false,
    /** Always location: true or false once known, null until then. The web preview has it. */
    granted,
    refresh,
  };
}

/** Shown only while useAlwaysLocationOff() says so; Home decides. */
export function LocationWarning({ refresh }: { refresh: () => void }) {
  const { places } = useApp();

  async function fix() {
    try {
      const foreground = await Location.requestForegroundPermissionsAsync();
      const background = foreground.granted
        ? await Location.requestBackgroundPermissionsAsync()
        : null;
      // iOS asks for Always only once; after that it can only be changed in Settings.
      if (!background?.granted) await Linking.openSettings();
      else await syncGeofences(places);
    } catch {
      await Linking.openSettings().catch(() => {});
    } finally {
      refresh();
    }
  }

  return (
    <TopBanner
      icon={MapPinOff}
      title="Always location is off"
      subtitle="Arrive won’t remind you when you leave."
      action="Turn on"
      label="Always location is off. Turn it on for Smart Check-In"
      onPress={() => void fix()}
    />
  );
}

/**
 * Home's top banner while there's no Home: without it, Smart Check-In has nowhere to notice
 * you leaving. Opens a new place with Home already chosen.
 */
export function AddHomeBanner() {
  return (
    <TopBanner
      icon={House}
      title="Add your Home"
      subtitle="So Arrive knows when to remind you."
      action="Add"
      label="Add your Home, so Arrive knows when you head out"
      onPress={() => router.push({ pathname: '/location', params: { home: '1' } })}
    />
  );
}

/** One look for both of Home's top banners: only one shows at a time. */
function TopBanner(props: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  action: string;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useApp();
  const Icon = props.icon;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        // It sits above the person card on Home.
        marginBottom: 14,
        padding: 14,
        borderRadius: 20,
        backgroundColor: colors.softOrange,
        borderWidth: 1,
        borderColor: `${colors.orange}55`,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: `${colors.orange}22`,
        }}
      >
        <Icon size={19} color={colors.orange} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt weight="rounded" style={{ fontSize: 15, lineHeight: 21 }}>
          {props.title}
        </Txt>
        {/* One line, shrinking a little on narrow phones rather than wrapping. */}
        <Txt
          tone="muted"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          style={{ fontSize: 12, lineHeight: 17 }}
        >
          {props.subtitle}
        </Txt>
      </View>
      <Txt weight="bold" style={{ fontSize: 13, color: colors.orange }}>
        {props.action}
      </Txt>
    </Pressable>
  );
}
