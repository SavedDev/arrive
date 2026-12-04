import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Constants from 'expo-constants';
import {
  Bell,
  BellRing,
  Clock,
  Crown,
  HelpCircle,
  FlaskConical,
  MapPin,
  Shield,
  TreePalm,
  Users,
  type LucideIcon,
} from 'lucide-react-native';
import { Avatar, IconButton, Screen, Txt } from '@/components/ui';
import { useApp } from '@/state/app';
import type { SettingsSection } from './[section]';
type Tile = { title: string; icon?: LucideIcon; href: Href };
const section = (id: SettingsSection): Href => ({
  pathname: '/settings/[section]',
  params: { section: id },
});
export default function Settings() {
  const app = useApp(),
    { colors, prefs } = app;
  const person = app.people.find((p) => p.id === prefs.defaultRecipient) || app.people[0];
  const tiles: Tile[] = [
    { title: 'People', icon: person ? undefined : Users, href: '/people' },
    { title: 'Locations', icon: MapPin, href: '/locations' },
    { title: 'Smart Check-In', icon: Bell, href: section('reminders') },
    { title: 'History', icon: Clock, href: '/history' },
    { title: 'Notifications', icon: BellRing, href: section('notifications') },
    { title: 'Vacation mode', icon: TreePalm, href: section('vacation') },
    { title: 'Arrive Plus', icon: Crown, href: '/subscription' },
    { title: 'Privacy & data', icon: Shield, href: section('privacy') },
    { title: 'Help & support', icon: HelpCircle, href: section('support') },
  ];
  return (
    <Screen
      back
      message={{ text: app.error, error: true, onHide: app.dismissError }}
      title="Settings"
      action={
        __DEV__ ? (
          <IconButton
            icon={FlaskConical}
            label="Open developer tests"
            onPress={() => router.push(section('developer'))}
            style={{ backgroundColor: colors.subtle, width: 42, height: 42 }}
          />
        ) : undefined
      }
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {tiles.map((t, i) => {
          const Icon = t.icon;
          // An odd one out at the end runs the full width, its name beside its icon.
          const wide = i === tiles.length - 1 && tiles.length % 2 === 1;
          return (
            <Pressable
              key={t.title}
              accessibilityRole="button"
              accessibilityLabel={t.title}
              onPress={() => router.push(t.href)}
              style={({ pressed }) => ({
                flexBasis: '47%',
                flexGrow: 1,
                minHeight: wide ? undefined : 112,
                padding: 16,
                borderRadius: 22,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
                flexDirection: wide ? 'row' : 'column',
                alignItems: wide ? 'center' : 'stretch',
                justifyContent: wide ? 'flex-start' : 'space-between',
                gap: 14,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              {Icon ? (
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 14,
                    backgroundColor: colors.softGreen,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon size={20} color={colors.green} strokeWidth={1.7} />
                </View>
              ) : (
                <Avatar person={person} size={40} />
              )}
              <Txt weight="rounded" style={{ fontSize: 16, lineHeight: 21 }}>
                {t.title}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <Txt tone="muted" style={{ textAlign: 'center', marginTop: 25, fontSize: 12 }}>
        Arrive {Constants.expoConfig?.version || '1.0.0'} · The fastest way to check in.
      </Txt>
    </Screen>
  );
}
