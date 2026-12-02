import { styles, Txt } from '@/components/ui';
import { errorMessage } from '@/lib/domain';
import { invitationMessage } from '@/lib/invitation';
import { share } from '@/lib/share';
import { useApp } from '@/state/app';
import { ArrowRight } from 'lucide-react-native';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { useId, useState } from 'react';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

/**
 * The "Share Arrive" card on Home and Your person: opens the share sheet with an invitation to
 * install Arrive. A warm yellow, with two phones leaning together.
 */
export function ShareBanner(props: {
  onError: (message: string) => void;
  style?: StyleProp<ViewStyle>;
  /** TEMP (trying it on Home): grey fading to white, with a thin border, instead of the yellow. */
  white?: boolean;
  /** The gradient the other way round: its stronger side on the left. */
  reverse?: boolean;
}) {
  const app = useApp();
  // The card's size, so its gradient is drawn to fit exactly ("100%" doesn't fill it on iOS).
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <Pressable
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
      }}
      accessibilityRole="button"
      accessibilityLabel="Share Arrive"
      onPress={() => {
        void share({
          message: invitationMessage(process.env.EXPO_PUBLIC_INSTALL_URL),
        }).catch((e) => props.onError(errorMessage(e)));
      }}
      style={({ pressed }) => [
        {
          borderRadius: 20,
          // No border, and no flat colour: the gradient (CardFill) is the whole background, so
          // nothing darker can show at its rounded edges.
          ...(props.white && {
            borderWidth: 1,
            borderColor: app.colors.border,
          }),
          paddingHorizontal: 18,
          paddingVertical: 14,
          overflow: 'hidden',
          justifyContent: 'center',
          opacity: pressed ? 0.85 : 1,
        },
        props.style,
      ]}
    >
      <CardFill dark={app.isDark} white={props.white} reverse={props.reverse} {...size} />
      <ShareArt dark={app.isDark} height={size.height} />
      <View style={{ maxWidth: '80%', gap: 2 }}>
        <View style={[styles.row, { gap: 6 }]}>
          <Txt weight="rounded" style={{ fontSize: 17, lineHeight: 22 }}>
            Share Arrive
          </Txt>
          <ArrowRight size={16} color={app.isDark ? '#F2C94C' : '#A8740F'} />
        </View>
        <Txt tone="muted" style={{ fontSize: 12, lineHeight: 17 }}>
          Peace of mind is better shared.
        </Txt>
      </View>
    </Pressable>
  );
}

/** The card's yellow, paler on the left and full on the right, behind the words and art. */
function CardFill({
  dark,
  white = false,
  reverse = false,
  width,
  height,
}: {
  dark: boolean;
  /** Grey on the left, white on the right, instead of the yellow. */
  white?: boolean;
  reverse?: boolean;
  width: number;
  height: number;
}) {
  // Unique per card: on web, two cards with one gradient id would share (or lose) it.
  const id = `share-fill-${useId().replace(/:/g, '')}`;
  const [start, end] = white
    ? dark
      ? ['#34403A', '#22332B']
      : ['#EFF1ED', '#FFFFFF']
    : dark
      ? ['#3F3519', '#5E4C18']
      : ['#FFF8E3', '#FFEAB3'];
  const [from, to] = reverse ? [end, start] : [start, end];
  if (!width || !height) return null;
  // A little past the measured size, whole points: a fractional height drawn a hair short left a
  // thin uncovered strip along the bottom on iPhone. The overflow is clipped by the container.
  const w = Math.ceil(width) + 2;
  const h = Math.ceil(height) + 2;
  return (
    <Svg
      pointerEvents="none"
      width={w}
      height={h}
      style={{ position: 'absolute', top: 0, left: 0 }}
    >
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      {/* Rounded like the card itself. */}
      <Rect x={0} y={0} width={w} height={h} rx={20} fill={`url(#${id})`} />
    </Svg>
  );
}

/** A 4-point sparkle centred on x, y. */
const sparkle = (x: number, y: number, s: number) =>
  `M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`;

/** The card's art: a sun, and two phones leaning together on green hills, a heart above. */
function ShareArt({ dark, height }: { dark: boolean; height: number }) {
  const c = dark
    ? {
        frame: '#7FA678',
        screen: '#EEF1EA',
        ray: '#E8BC52',
        hillBack: '#356F4B',
        hillFront: '#3F8058',
      }
    : {
        frame: '#9DBE95',
        screen: '#FBFBF7',
        ray: '#D99A1E',
        hillBack: '#C4E3BA',
        hillFront: '#A9D69D',
      };
  // One phone, its middle at (cx, 44), turned `angle` degrees, with a person on its screen.
  const phone = (cx: number, angle: number, hair: string, shirt: string) => (
    <G rotation={angle} origin={`${cx}, 44`}>
      <Rect x={cx - 13} y={20} width={26} height={48} rx={6} fill={c.frame} />
      <Rect x={cx - 10.5} y={22.5} width={21} height={43} rx={4.5} fill={c.screen} />
      <Rect x={cx - 4} y={24.5} width={8} height={1.8} rx={0.9} fill={c.frame} />
      {/* The person: shoulders, face and hair */}
      <Circle cx={cx} cy={42} r={7.5} fill="#F8E7D8" />
      <Path d={`M${cx - 5.5} 49c1.2-3.6 9.8-3.6 11 0z`} fill={shirt} />
      <Circle cx={cx} cy={41.5} r={3.4} fill="#F3C9A8" />
      <Path
        d={`M${cx - 3.5} 40.6c0-3 1.8-4.1 3.5-4.1s3.6 1.1 3.5 4.1c-1.8-1.1-5.2-1.1-7 0z`}
        fill={hair}
      />
    </G>
  );
  return (
    <View
      pointerEvents="none"
      // Clipped to the card's rounded shape, so the hills never spill past its edges.
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        borderRadius: 20,
        overflow: 'hidden',
      }}
    >
      <Svg
        width={118}
        // The card's measured height ("100%" isn't the card's height on iOS).
        height={height || 72}
        viewBox="0 0 118 72"
        preserveAspectRatio="xMaxYMax meet"
        style={{ position: 'absolute', right: 0, bottom: 0 }}
      >
        {/* The sun, to the left of the phones, with all eight rays clear of them and the hills */}
        <G stroke={c.ray} strokeWidth={2} strokeLinecap="round">
          <Path d="M29.5 25.0L33.0 25.0M25.8 33.8L28.3 36.3M17.0 37.5L17.0 41.0M8.2 33.8L5.7 36.3M4.5 25.0L1.0 25.0M8.2 16.2L5.7 13.7M17.0 12.5L17.0 9.0M25.8 16.2L28.3 13.7" />
        </G>
        <Circle cx={17} cy={25} r={9} fill="#F4CD68" />
        {/* Rolling green hills behind */}
        <Path d="M0 72C22 58 48 52 80 55S112 60 118 58V72Z" fill={c.hillBack} />
        {/* Two phones, leaning in until they touch */}
        {phone(60, -11, '#7A4E2E', '#D88E86')}
        {phone(85, 11, '#6B4428', '#9DBE95')}
        {/* The front hill, over the phones' feet */}
        <Path d="M34 72C58 64 86 63 118 67V72Z" fill={c.hillFront} />
        {/* A heart between them, just above */}
        <Path
          d="M72.5 13.5c-1.6-3.2-6.4-2.4-5.9 1.3.5 2.4 3.5 4 5.9 5.9 2.4-1.9 5.4-3.5 5.9-5.9.5-3.7-4.3-4.5-5.9-1.3z"
          fill="#E07C70"
        />
        {/* Sparkles */}
        <Path d={sparkle(42, 10, 3.2)} fill={c.ray} />
        <Path d={sparkle(102, 14, 3)} fill={c.ray} />
      </Svg>
    </View>
  );
}
