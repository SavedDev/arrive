import { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Briefcase, Dumbbell, Heart, House, type LucideIcon } from 'lucide-react-native';
import { Txt } from '@/components/ui';
import { Wordmark, WORDMARK } from '@/components/wordmark';
import { accents } from '@/design/theme';
import { useApp } from '@/state/app';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// "You're all set": you walk out of Home's circle, and the check-in banner pops up.
// Drawn on a 320×190 canvas, scaled to `width`.
const W = 320;
const H = 190;
const LOOP = 4600;
/** Reduce Motion: a still picture, out the door with the banner showing. */
const STILL = -1;
/** The banner's logo height, on the 320-wide canvas. */
const LOGO_H = 22;

// The walk from the front door, along the ground, out to the right.
const P0 = { x: 90, y: 156 };
const P1 = { x: 186, y: 194 };
const P2 = { x: 292, y: 150 };
const WALK = `M${P0.x} ${P0.y}Q${P1.x} ${P1.y} ${P2.x} ${P2.y}`;

/** How far along the walk, 0 to 1: a pause at the door, then out, easing in and out. */
function walked(ms: number) {
  'worklet';
  if (ms === STILL || ms >= 2900) return 1;
  if (ms < 500) return 0;
  const u = (ms - 500) / 2400;
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}
function along(t: number) {
  'worklet';
  const u = 1 - t;
  return {
    x: u * u * P0.x + 2 * u * t * P1.x + t * t * P2.x,
    y: u * u * P0.y + 2 * u * t * P1.y + t * t * P2.y,
  };
}
/** Everything fades out at the end of the loop, so it can start over at the door. */
function fadeOut(ms: number) {
  'worklet';
  if (ms === STILL || ms < 4100) return 1;
  return Math.max(0, 1 - (ms - 4100) / 400);
}
/** The banner pops up just after you cross out of Home's circle. */
function bannerIn(ms: number) {
  'worklet';
  if (ms === STILL) return 1;
  if (ms < 1450) return 0;
  const k = Math.min(1, (ms - 1450) / 420);
  return (1 - Math.pow(1 - k, 3)) * fadeOut(ms);
}

const TILES: { Icon: LucideIcon; accent: keyof typeof accents }[] = [
  { Icon: House, accent: 'mint' },
  { Icon: Briefcase, accent: 'sky' },
  { Icon: Dumbbell, accent: 'peach' },
  { Icon: Heart, accent: 'rose' },
];

export function ReadyArt({ width, to }: { width: number; to: string }) {
  const { colors, isDark } = useApp();
  const s = width / W;
  const height = H * s;
  const reduce = useReducedMotion();
  const clock = useSharedValue(STILL);
  useEffect(() => {
    if (reduce) {
      clock.value = STILL;
      return;
    }
    clock.value = 0;
    clock.value = withRepeat(withTiming(LOOP, { duration: LOOP, easing: Easing.linear }), -1);
    return () => cancelAnimation(clock);
  }, [reduce, clock]);

  const you = useAnimatedProps(() => {
    const at = along(walked(clock.value));
    const ms = clock.value;
    return { cx: at.x, cy: at.y, opacity: ms === STILL ? 1 : Math.min(1, ms / 250) * fadeOut(ms) };
  });
  // A ripple where you leave Home's circle: the moment Arrive notices.
  const ripple = useAnimatedProps(() => {
    const ms = clock.value;
    const at = along(walked(ms));
    const k = ms === STILL || ms < 1300 || ms > 1950 ? 1 : (ms - 1300) / 650;
    return { cx: at.x, cy: at.y, r: 9 + 22 * k, opacity: 0.5 * (1 - k) };
  });
  const banner = useAnimatedStyle(() => {
    const v = bannerIn(clock.value);
    return { opacity: v, transform: [{ translateY: (1 - v) * -12 * s }, { scale: 0.9 + 0.1 * v }] };
  });

  const panel = isDark ? '#1D2D25' : '#F1F6EC';
  const ground = isDark ? '#2B4332' : '#DDEBD3';
  const bush = isDark ? '#335040' : '#C9DEBC';
  const walls = isDark ? '#4C4226' : '#FBEDC9';
  const roof = isDark ? '#5E9A6C' : '#6E9C78';
  const trail = isDark ? '#3E5A49' : '#C5D6BC';
  return (
    <View
      style={{ width, height, borderRadius: 22 * s, overflow: 'hidden', backgroundColor: panel }}
    >
      <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`}>
        <Ellipse cx="160" cy="182" rx="190" ry="40" fill={ground} />
        <Circle cx="20" cy="150" r="22" fill={bush} />
        <Circle cx="306" cy="168" r="24" fill={bush} />
        {/* Home's circle: leave it and the banner starts. */}
        <Ellipse
          cx="80"
          cy="154"
          rx="64"
          ry="20"
          fill={colors.green}
          fillOpacity={0.08}
          stroke={colors.green}
          strokeOpacity={0.45}
          strokeWidth="1.5"
          strokeDasharray="5 5"
        />
        {/* Home */}
        <Rect x="98" y="70" width="11" height="22" rx="2" fill={roof} />
        <Rect x="50" y="96" width="62" height="58" rx="6" fill={walls} />
        <Path
          d="M42 102L81 66L120 102Z"
          fill={roof}
          stroke={roof}
          strokeWidth="8"
          strokeLinejoin="round"
        />
        <Rect x="57" y="108" width="15" height="13" rx="3" fill="#F2BE4A" />
        <Rect x="80" y="120" width="17" height="34" rx="5" fill={accents.cream.ink} />
        <Circle cx="93" cy="138" r="1.6" fill={walls} />
        {/* The way out */}
        <Path
          d={WALK}
          fill="none"
          stroke={trail}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="1 9"
        />
        <G>
          <AnimatedCircle
            animatedProps={ripple}
            fill="none"
            stroke={colors.green}
            strokeWidth="2"
          />
          <AnimatedCircle
            animatedProps={you}
            r="8"
            fill={colors.green}
            stroke={isDark ? colors.surface : '#FFFFFF'}
            strokeWidth="3"
          />
        </G>
      </Svg>
      {/* The Lock Screen banner, in miniature */}
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: 146 * s,
            top: 14 * s,
            width: 160 * s,
            padding: 8 * s,
            borderRadius: 16 * s,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            boxShadow: '0 4px 14px rgba(20, 40, 30, 0.14)',
            transformOrigin: 'top right',
          },
          banner,
        ]}
      >
        {/* As on the Lock Screen: Arrive's logo and name, with the line under it starting
            where the name starts. */}
        <Wordmark height={LOGO_H * s} onDark={isDark} />
        <Txt
          tone="muted"
          numberOfLines={1}
          style={{
            fontSize: 9.5 * s,
            lineHeight: 13 * s,
            marginTop: -3 * s,
            marginLeft: LOGO_H * s * WORDMARK.nameStart,
          }}
        >{`Check in with ${to}`}</Txt>
        <View style={{ flexDirection: 'row', gap: 5 * s, marginTop: 7 * s }}>
          {TILES.map(({ Icon, accent }) => (
            <View
              key={accent}
              style={{
                flex: 1,
                height: 26 * s,
                borderRadius: 8 * s,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: isDark ? accents[accent].dark : accents[accent].bg,
              }}
            >
              <Icon size={13 * s} color={accents[accent].ink} strokeWidth={2} />
            </View>
          ))}
        </View>
      </Animated.View>
    </View>
  );
}
