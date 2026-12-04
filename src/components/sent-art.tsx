import { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Check } from 'lucide-react-native';
import { presetIcons } from '@/design/icons';
import { accents } from '@/design/theme';
import type { Accent, IconName } from '@/lib/types';
import { useApp } from '@/state/app';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// "Check-in sent": a green check pops in, rings and confetti burst out, and the check-in's own
// icon lands beside it. Plays once. Drawn on a 320×150 canvas, scaled to `width`.
const W = 320;
const H = 150;
const CX = 160;
const CY = 75;
const R = 34;
/** How long it all takes; Reduce Motion shows the last frame straight away. */
const END = 1400;

/** 0 to 1 between `from` and `to` ms. */
function between(ms: number, from: number, to: number) {
  'worklet';
  return Math.min(1, Math.max(0, (ms - from) / (to - from)));
}
/** Overshoots a little, then settles: the pop. */
function backOut(t: number) {
  'worklet';
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}

const CONFETTI: { angle: number; color: string; size: number }[] = [
  { angle: -80, color: accents.peach.ink, size: 4 },
  { angle: -40, color: '#F2BE4A', size: 3 },
  { angle: -5, color: accents.sky.ink, size: 4.5 },
  { angle: 30, color: accents.rose.ink, size: 3 },
  { angle: 70, color: accents.lavender.ink, size: 4 },
  { angle: 110, color: '#F2BE4A', size: 3.5 },
  { angle: 150, color: accents.mint.ink, size: 4 },
  { angle: 185, color: accents.peach.ink, size: 3 },
  { angle: 220, color: accents.sky.ink, size: 4 },
  { angle: 255, color: accents.rose.ink, size: 3.5 },
];

function Confetti({
  clock,
  angle,
  color,
  size,
}: {
  clock: SharedValue<number>;
  angle: number;
  color: string;
  size: number;
}) {
  const props = useAnimatedProps(() => {
    const t = between(clock.value, 200, 1050);
    const out = 1 - Math.pow(1 - t, 3);
    const distance = R + 8 + 58 * out;
    const rad = (angle * Math.PI) / 180;
    return {
      cx: CX + Math.cos(rad) * distance,
      cy: CY + Math.sin(rad) * distance * 0.8,
      r: size * (1 - 0.4 * t),
      opacity: t === 0 || t === 1 ? 0 : 1 - t * t,
    };
  });
  return <AnimatedCircle animatedProps={props} fill={color} />;
}

function Ring({ clock, from }: { clock: SharedValue<number>; from: number }) {
  const { colors } = useApp();
  const props = useAnimatedProps(() => {
    const t = between(clock.value, from, from + 900);
    return {
      r: R + 44 * (1 - Math.pow(1 - t, 2)),
      opacity: t === 0 || t === 1 ? 0 : 0.35 * (1 - t),
    };
  });
  return (
    <AnimatedCircle
      animatedProps={props}
      cx={CX}
      cy={CY}
      fill="none"
      stroke={colors.green}
      strokeWidth="2"
    />
  );
}

export function SentArt({ width, icon, color }: { width: number; icon: IconName; color: Accent }) {
  const { colors, isDark } = useApp();
  const s = width / W;
  const reduce = useReducedMotion();
  const clock = useSharedValue(reduce ? END : 0);
  useEffect(() => {
    if (reduce) {
      clock.value = END;
      return;
    }
    clock.value = 0;
    clock.value = withTiming(END, { duration: END, easing: Easing.linear });
  }, [reduce, clock]);

  const disc = useAnimatedProps(() => ({ r: R * backOut(between(clock.value, 0, 380)) }));
  // The check pops in once the disc has: a view, so it scales the same on every platform.
  const tick = useAnimatedStyle(() => {
    const t = between(clock.value, 260, 600);
    return { opacity: t > 0 ? 1 : 0, transform: [{ scale: t > 0 ? backOut(t) : 0.4 }] };
  });
  const badge = useAnimatedStyle(() => {
    const t = between(clock.value, 560, 900);
    return { opacity: t > 0 ? 1 : 0, transform: [{ scale: t > 0 ? backOut(t) : 0 }] };
  });

  const Icon = presetIcons[icon];
  const accent = accents[color] ?? accents.mint;
  const badgeSize = 34 * s;
  return (
    <View
      style={{
        width,
        height: H * s,
        borderRadius: 22 * s,
        overflow: 'hidden',
        backgroundColor: isDark ? '#1D2D25' : '#F1F6EC',
      }}
    >
      <Svg width={width} height={H * s} viewBox={`0 0 ${W} ${H}`}>
        <Ring clock={clock} from={150} />
        <Ring clock={clock} from={380} />
        {CONFETTI.map((c) => (
          <Confetti key={c.angle} clock={clock} {...c} />
        ))}
        <AnimatedCircle animatedProps={disc} cx={CX} cy={CY} fill={colors.green} />
      </Svg>
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: CX * s - 20 * s,
            top: CY * s - 20 * s,
            width: 40 * s,
            height: 40 * s,
            alignItems: 'center',
            justifyContent: 'center',
          },
          tick,
        ]}
      >
        <Check size={38 * s} color={isDark ? colors.surface : '#FFFFFF'} strokeWidth={3.4} />
      </Animated.View>
      {/* The check-in that went, as its own little tile, landing at the check's corner. */}
      {Icon && (
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: (CX + R * 0.62) * s - badgeSize / 2 + 6 * s,
              top: (CY + R * 0.62) * s - badgeSize / 2 + 4 * s,
              width: badgeSize,
              height: badgeSize,
              borderRadius: 11 * s,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: isDark ? accent.dark : accent.bg,
              borderWidth: 2.5,
              borderColor: isDark ? '#1D2D25' : '#F1F6EC',
            },
            badge,
          ]}
        >
          <Icon size={17 * s} color={isDark ? accent.bg : accent.ink} strokeWidth={1.8} />
        </Animated.View>
      )}
    </View>
  );
}
