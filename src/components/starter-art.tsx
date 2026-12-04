import { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  Briefcase,
  Check,
  Coffee,
  Dumbbell,
  House,
  LayoutGrid,
  MapPin,
  School,
  ShoppingBasket,
  UserRound,
  type LucideIcon,
} from 'lucide-react-native';
import { Txt } from '@/components/ui';
import { accents } from '@/design/theme';
import { useApp } from '@/state/app';

const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);

/** Reduce Motion: a still picture, at the end of the story. */
const STILL = -1;

/** Milliseconds into a loop `length` long, over and over; STILL with Reduce Motion. */
function useLoop(length: number) {
  const reduce = useReducedMotion();
  const clock = useSharedValue(STILL);
  useEffect(() => {
    if (reduce) {
      clock.value = STILL;
      return;
    }
    clock.value = 0;
    clock.value = withRepeat(withTiming(length, { duration: length, easing: Easing.linear }), -1);
    return () => cancelAnimation(clock);
  }, [reduce, clock, length]);
  return clock;
}
/** 0 to 1 between `from` and `to` ms, eased out; 1 for the still picture. */
function eased(ms: number, from: number, to: number) {
  'worklet';
  if (ms === STILL) return 1;
  const t = Math.min(1, Math.max(0, (ms - from) / (to - from)));
  return 1 - Math.pow(1 - t, 3);
}
/** 0 to 1 between `from` and `to` ms, easing in and out; 1 for the still picture. */
function smooth(ms: number, from: number, to: number) {
  'worklet';
  if (ms === STILL) return 1;
  const t = Math.min(1, Math.max(0, (ms - from) / (to - from)));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
/** Overshoots a little, then settles. */
function pop(ms: number, from: number, to: number) {
  'worklet';
  if (ms === STILL) return 1;
  const t = Math.min(1, Math.max(0, (ms - from) / (to - from)));
  const c = 1.7;
  return t === 0 ? 0 : 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}
/** Everything fades at the end of the loop, so it can start over. */
function fade(ms: number, from: number, length: number) {
  'worklet';
  if (ms === STILL || ms < from) return 1;
  return Math.max(0, 1 - (ms - from) / (length - from));
}

// ---- Starter check-ins: tiles appear, and a few are picked --------------------------------

const STARTER_LOOP = 4200;
const TILES: { Icon: LucideIcon; accent: keyof typeof accents; picked?: number }[] = [
  { Icon: Briefcase, accent: 'lavender', picked: 1300 },
  { Icon: School, accent: 'peach', picked: 1900 },
  { Icon: Dumbbell, accent: 'mint' },
  { Icon: ShoppingBasket, accent: 'sky', picked: 2500 },
  { Icon: Coffee, accent: 'cream' },
  { Icon: MapPin, accent: 'rose' },
];

function StarterTile({
  clock,
  index,
  size,
  Icon,
  accent,
  picked,
}: {
  clock: SharedValue<number>;
  index: number;
  size: number;
  Icon: LucideIcon;
  accent: keyof typeof accents;
  picked?: number;
}) {
  const { isDark } = useApp();
  const a = accents[accent];
  const shown = useAnimatedStyle(() => {
    const ms = clock.value;
    const v = pop(ms, 120 * index, 120 * index + 420);
    return { opacity: Math.min(1, v) * fade(ms, 3700, STARTER_LOOP), transform: [{ scale: v }] };
  });
  // Picked: eases up to its full color, with a check. Not picked: stays faded, as on the step.
  const tint = useAnimatedStyle(() => ({
    opacity: picked === undefined ? 0.6 : 0.6 + 0.4 * smooth(clock.value, picked, picked + 500),
  }));
  const badge = useAnimatedStyle(() => {
    const v = picked === undefined ? 0 : smooth(clock.value, picked, picked + 500);
    return { opacity: v, transform: [{ scale: 0.6 + 0.4 * v }] };
  });
  return (
    <Animated.View style={[{ width: size, height: size }, shown]}>
      <Animated.View
        style={[
          {
            flex: 1,
            borderRadius: size * 0.3,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: isDark ? a.dark : a.bg,
          },
          tint,
        ]}
      >
        <Icon size={size * 0.4} color={isDark ? a.bg : a.ink} strokeWidth={1.7} />
      </Animated.View>
      {/* The check: white, on a circle in the tile's own ink, as on the step below. */}
      <Animated.View
        style={[
          {
            position: 'absolute',
            top: size * 0.12,
            right: size * 0.12,
            width: size * 0.17,
            height: size * 0.17,
            borderRadius: size * 0.085,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: a.ink,
          },
          badge,
        ]}
      >
        <Check size={size * 0.1} color="#FFFFFF" strokeWidth={3.6} />
      </Animated.View>
    </Animated.View>
  );
}

/** Onboarding's check-ins step: a few everyday places appear, and some get picked. */
export function StarterArt({ width = 300 }: { width?: number }) {
  const clock = useLoop(STARTER_LOOP);
  const gap = 16;
  const size = Math.min(76, (width - gap * 2) / 3);
  return (
    <View
      style={{
        width: size * 3 + gap * 2,
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap,
        alignSelf: 'center',
        paddingTop: 8,
      }}
    >
      {TILES.map((t, index) => (
        <StarterTile key={t.accent} clock={clock} index={index} size={size} {...t} />
      ))}
    </View>
  );
}

// ---- Home: a pin drops on the house, and its circle ripples out ----------------------------

const HOME_LOOP = 3800;
const W = 320;
const H = 210;

function Ripple({ clock, from }: { clock: SharedValue<number>; from: number }) {
  const { colors } = useApp();
  const props = useAnimatedProps(() => {
    const ms = clock.value;
    if (ms === STILL) return { rx: 96, ry: 26, opacity: 0.5 };
    const t = Math.min(1, Math.max(0, (ms - from) / 1200));
    return {
      rx: 40 + 80 * t,
      ry: 11 + 22 * t,
      opacity: t === 0 || t === 1 ? 0 : 0.6 * (1 - t),
    };
  });
  return (
    <AnimatedEllipse
      animatedProps={props}
      cx={160}
      cy={168}
      fill="none"
      stroke={colors.green}
      strokeWidth="2"
      strokeDasharray="6 5"
    />
  );
}

/** Onboarding's Home step: a pin drops onto your house, and Arrive's circle forms around it. */
export function HomeArt({ width = 320 }: { width?: number }) {
  const { colors, isDark } = useApp();
  const clock = useLoop(HOME_LOOP);
  const s = width / W;
  const ground = isDark ? '#2B4332' : '#DDEBD3';
  const bush = isDark ? '#335040' : '#C9DEBC';
  const walls = isDark ? '#4C4226' : '#FBEDC9';
  const roof = isDark ? '#5E9A6C' : '#6E9C78';
  // The pin falls onto the roof with a little bounce, then fades with the rest.
  const pin = useAnimatedStyle(() => {
    const ms = clock.value;
    const drop = pop(ms, 0, 650);
    return {
      opacity: Math.min(1, drop * 3) * fade(ms, 3300, HOME_LOOP),
      transform: [{ translateY: (1 - drop) * -70 * s }],
    };
  });
  // The circle Arrive watches: steady once the pin has landed.
  const zone = useAnimatedProps(() => ({
    opacity: 0.9 * eased(clock.value, 600, 1000) * fade(clock.value, 3300, HOME_LOOP),
  }));
  return (
    <View style={{ width, height: H * s }}>
      <Svg width={width} height={H * s} viewBox={`0 0 ${W} ${H}`}>
        {/* A rounded hill, inside the drawing, so nothing ends in a hard edge. */}
        <Ellipse cx="160" cy="176" rx="150" ry="30" fill={ground} />
        <Circle cx="40" cy="166" r="20" fill={bush} />
        <Circle cx="282" cy="168" r="22" fill={bush} />
        <AnimatedEllipse
          animatedProps={zone}
          cx="160"
          cy="168"
          rx="96"
          ry="26"
          fill={colors.green}
          fillOpacity={0.08}
          stroke={colors.green}
          strokeOpacity={0.5}
          strokeWidth="1.5"
          strokeDasharray="6 5"
        />
        <Ripple clock={clock} from={650} />
        <Ripple clock={clock} from={1450} />
        {/* Home */}
        <Rect x="182" y="86" width="12" height="24" rx="2" fill={roof} />
        <Rect x="124" y="112" width="72" height="60" rx="7" fill={walls} />
        <Path
          d="M115 118L160 78L205 118Z"
          fill={roof}
          stroke={roof}
          strokeWidth="9"
          strokeLinejoin="round"
        />
        <Rect x="133" y="125" width="17" height="15" rx="3" fill="#F2BE4A" />
        <Rect x="158" y="136" width="19" height="36" rx="5" fill={accents.cream.ink} />
        <Circle cx="172" cy="155" r="1.8" fill={walls} />
      </Svg>
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: 160 * s - 22 * s,
            top: 30 * s,
            width: 44 * s,
            height: 52 * s,
            alignItems: 'center',
          },
          pin,
        ]}
      >
        <MapPin size={44 * s} color="#FFFFFF" fill={colors.green} strokeWidth={1.6} />
      </Animated.View>
    </View>
  );
}

// ---- Setting up: what's next, one card at a time ------------------------------------------

const SETUP_LOOP = 4600;
const SETUP_ROWS: { Icon: LucideIcon; label: string; accent: keyof typeof accents }[] = [
  { Icon: UserRound, label: 'Your person', accent: 'mint' },
  { Icon: LayoutGrid, label: 'Your places', accent: 'peach' },
  { Icon: House, label: 'Your Home', accent: 'stone' },
];

function SetupRow({
  clock,
  index,
  Icon,
  label,
  accent,
}: {
  clock: SharedValue<number>;
  index: number;
  Icon: LucideIcon;
  label: string;
  accent: keyof typeof accents;
}) {
  const { colors, isDark } = useApp();
  const a = accents[accent];
  // Each card rises in, one after another; then each is checked off in turn.
  const card = useAnimatedStyle(() => {
    const v = smooth(clock.value, 260 * index, 260 * index + 520);
    return {
      opacity: v * fade(clock.value, 4000, SETUP_LOOP),
      transform: [{ translateY: (1 - v) * 18 }],
    };
  });
  const tick = useAnimatedStyle(() => {
    const at = 1500 + 450 * index;
    const v = pop(clock.value, at, at + 380);
    return { opacity: v > 0 ? 1 : 0, transform: [{ scale: v }] };
  });
  return (
    <Animated.View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          height: 62,
          paddingHorizontal: 14,
          borderRadius: 20,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          boxShadow: '0 3px 10px rgba(20, 40, 30, 0.06)',
        },
        card,
      ]}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 13,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isDark ? a.dark : a.bg,
        }}
      >
        <Icon size={19} color={isDark ? a.bg : a.ink} strokeWidth={1.9} />
      </View>
      <Txt weight="rounded" style={{ flex: 1, fontSize: 16, lineHeight: 22 }}>
        {label}
      </Txt>
      <Animated.View
        style={[
          {
            width: 24,
            height: 24,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.green,
          },
          tick,
        ]}
      >
        <Check size={14} color="#FFFFFF" strokeWidth={3} />
      </Animated.View>
    </Animated.View>
  );
}

/** Onboarding's setting-up step: the three things ahead appear, and are checked off. */
export function SetupArt({ width = 300 }: { width?: number }) {
  const clock = useLoop(SETUP_LOOP);
  return (
    <View style={{ width, gap: 12, alignSelf: 'center' }}>
      {SETUP_ROWS.map((row, index) => (
        <SetupRow key={row.label} clock={clock} index={index} {...row} />
      ))}
    </View>
  );
}
