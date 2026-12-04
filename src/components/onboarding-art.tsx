import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text,
  Image as SvgImage,
} from 'react-native-svg';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { WORDMARK } from '@/components/wordmark';
import { fonts } from '@/design/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const wordmark = require('../../assets/images/arrive-wordmark.png');

/** Arrive's logo and name at (x, y), `h` tall, as in the app and on the Lock Screen. */
function BannerWordmark({ x, y, h }: { x: number; y: number; h: number }) {
  return (
    <SvgImage
      href={wordmark}
      x={x}
      y={y}
      width={h * WORDMARK.aspect}
      height={h}
      preserveAspectRatio="xMinYMid meet"
    />
  );
}

// Onboarding illustrations, drawn in the same soft palette as the rest of Arrive.

/** How much of the reminders step's 320×300 drawing shows: the phone's bottom is cut off. */
const ART_H = 262;

/**
 * A Lock Screen with Arrive's check-in banner (the Live Activity, not a notification): the
 * reminder itself, arriving in a loop. `tap` shows a tap on Gym; `bell` adds a bell that rings
 * as the banner lands, for the reminders step.
 */
export function CheckInArt({
  width = 320,
  tap = true,
  bell = false,
  to = 'Andy',
}: {
  width?: number;
  tap?: boolean;
  bell?: boolean;
  /** Who the banner says you're checking in with, as on the real one. */
  to?: string;
}) {
  // Cropped at 262 of the drawing's 300: the bottom of the phone is cut off.
  const height = (width * ART_H) / 320;
  const clock = useLoop(BANNER_LOOP);
  const arrive = useAnimatedStyle(() => {
    const shown = bannerShown(clock.value);
    return {
      opacity: shown,
      transform: [{ translateY: (1 - shown) * 26 * (width / 320) }, { scale: 0.94 + 0.06 * shown }],
    };
  });
  const ring = useAnimatedStyle(() => ({
    transform: [{ rotate: `${bellSwing(clock.value)}deg` }],
  }));
  // Layers the art's size, each moving about a point of its own (an SVG shape's own transform
  // doesn't animate on every platform; a view's does).
  const layer = (originX: number, originY: number) => ({
    position: 'absolute' as const,
    left: 0,
    top: 0,
    width,
    height,
    transformOrigin: `${(originX / 320) * 100}% ${(originY / ART_H) * 100}%`,
  });
  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height} viewBox={`0 0 320 ${ART_H}`}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#A9BFCF" />
            <Stop offset="0.55" stopColor="#E9D9A8" />
            <Stop offset="1" stopColor="#F4DFA6" />
          </LinearGradient>
          {/* The phone fades into the page instead of ending in a hard edge. */}
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FCFCF8" stopOpacity="0" />
            <Stop offset="1" stopColor="#FCFCF8" stopOpacity="1" />
          </LinearGradient>
        </Defs>
        {/* Clouds and bushes behind the phone */}
        <Path d="M14 140c0-12 10-20 22-18 4-12 22-16 31-5 10-2 18 6 16 16H14z" fill="#DCE5EC" />
        <Path d="M246 158c2-10 12-15 21-11 6-9 22-7 25 4 9 0 15 8 12 15h-58z" fill="#DCE5EC" />
        <Ellipse cx="52" cy="232" rx="50" ry="60" fill="#D6E3C8" />
        <Ellipse cx="270" cy="232" rx="50" ry="60" fill="#D6E3C8" />
        <Path d="M8 288c8-40 34-62 58-66-14 22-14 46-8 66z" fill="#94B58B" />
        <Path d="M312 288c-8-40-34-62-58-66 14 22 14 46 8 66z" fill="#94B58B" />
        {/* Phone */}
        <Rect x="72" y="8" width="176" height="300" rx="36" fill="#9DABA6" />
        <Rect x="79" y="15" width="162" height="290" rx="30" fill="url(#sky)" />
        <Rect x="128" y="15" width="64" height="18" rx="9" fill="#2E3E38" />
        <Path d="M79 150c26-14 52-18 80-10 22-12 52-14 82-2v60H79z" fill="#7FA483" opacity="0.75" />
        <Path d="M79 168c30-10 60-8 92 2 24-6 48-6 70 0v40H79z" fill="#5E8B6C" opacity="0.6" />
        <Text
          x="160"
          y="78"
          fill="#FFFFFF"
          fontSize="40"
          fontFamily={fonts.bold}
          fontWeight="700"
          textAnchor="middle"
        >
          9:41
        </Text>
        <Text
          x="160"
          y="98"
          fill="#FFFFFF"
          fontSize="11"
          fontFamily={fonts.medium}
          textAnchor="middle"
        >
          Mon, Nov 17
        </Text>
        <Rect x="79" y={ART_H - 50} width="162" height="50" fill="url(#fade)" />
        {/* Sparkle */}
        <G stroke="#EDB24E" strokeWidth="4" strokeLinecap="round">
          <Path d="M262 10l3 12" />
          <Path d="M280 22l-8 8" />
          <Path d="M286 42l-12 0" />
        </G>
      </Svg>
      {/* The banner arrives on the Lock Screen: up into place, fading in, as a Live Activity does. */}
      <Animated.View pointerEvents="none" style={[layer(160, 181), arrive]}>
        <Svg width={width} height={height} viewBox={`0 0 320 ${ART_H}`}>
          <G>
            {/* The Smart Check-In banner */}
            <Rect x="58" y="128" width="204" height="106" rx="18" fill="#F3F4EF" opacity="0.97" />
            {/* The logo and name, with the line under it starting where the name starts */}
            <BannerWordmark x={73} y={139} h={22} />
            <Text
              x={73 + 22 * WORDMARK.nameStart}
              y="166"
              fill="#4C5C55"
              fontSize="8.5"
              fontFamily={fonts.body}
            >
              Check in with {to}
            </Text>
            {/* Home */}
            <Rect x="66" y="178" width="56" height="48" rx="10" fill="#E3F1EA" />
            <Path d="M86 196l8-7 8 7v9h-5v-5h-6v5h-5z" fill="#3F6B57" />
            <Text
              x="94"
              y="218"
              fill="#293D36"
              fontSize="8.5"
              fontFamily={fonts.medium}
              textAnchor="middle"
            >
              Home
            </Text>
            {/* Gym, being tapped */}
            <Rect x="132" y="178" width="56" height="48" rx="10" fill="#E2D9F3" />
            <G fill="#7A62B3">
              <Rect x="149" y="193" width="3" height="10" rx="1.2" />
              <Rect x="153" y="191" width="3" height="14" rx="1.2" />
              <Rect x="156" y="196.5" width="8" height="3" rx="1" />
              <Rect x="164" y="191" width="3" height="14" rx="1.2" />
              <Rect x="168" y="193" width="3" height="10" rx="1.2" />
            </G>
            <Text
              x="160"
              y="218"
              fill="#293D36"
              fontSize="8.5"
              fontFamily={fonts.medium}
              textAnchor="middle"
            >
              Gym
            </Text>
            {/* Grocery */}
            <Rect x="198" y="178" width="56" height="48" rx="10" fill="#FAF1DB" />
            <Path
              d="M216 191h4l3 10h11l2.5-7H221"
              stroke="#A68642"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <Circle cx="224" cy="205" r="1.6" fill="#A68642" />
            <Circle cx="233" cy="205" r="1.6" fill="#A68642" />
            <Text
              x="226"
              y="218"
              fill="#293D36"
              fontSize="8.5"
              fontFamily={fonts.medium}
              textAnchor="middle"
            >
              Grocery
            </Text>
            {/* The tap, beside the label so "Gym" stays readable */}
            <G x="12" y="2" opacity={tap ? 1 : 0}>
              <Circle
                cx="171"
                cy="214"
                r="13"
                fill="none"
                stroke="#A9A9A6"
                strokeWidth="1.6"
                opacity="0.6"
              />
              <Circle
                cx="171"
                cy="214"
                r="7.5"
                fill="none"
                stroke="#A9A9A6"
                strokeWidth="1.6"
                opacity="0.8"
              />
              <Path
                d="M168 212c0-2.5 4.5-2.5 4.5 0v11c1.8-1.6 4.4-1.4 5.2.4 1.8-1.2 4.2-.6 4.7 1.2 1.9-.8 4 .3 4 2.4v6.5c0 6-4 10.5-10 10.5h-2.2c-3.2 0-5.6-1.4-7.4-4l-6.2-9.4c-1.4-2.2 1.5-4.6 3.4-2.8l4 3.8z"
                fill="#F6D9C3"
                stroke="#B98C70"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </G>
          </G>
        </Svg>
      </Animated.View>
      {bell && (
        // The bell rings as the banner lands.
        <Animated.View pointerEvents="none" style={[layer(70, 18), ring]}>
          <Svg width={width} height={height} viewBox={`0 0 320 ${ART_H}`}>
            <G>
              <Circle cx="70" cy="40" r="30" fill="#FFFFFF" />
              <Circle cx="70" cy="40" r="25" fill="#EAF2E7" />
              <Path
                d="M60 47h20l-3-4v-7a7 7 0 0 0-14 0v7z M66 50a4 4 0 0 0 8 0"
                stroke="#287B5A"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <Path
                d="M56 24l2 3M52 31l3 1"
                stroke="#287B5A"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </G>
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}

/** Step 3: two people, each with their phone, tapping phones: kept in the loop. */
export function PeopleArt({ width = 240 }: { width?: number }) {
  // 180 tall: the tilted phones' lower corners reach about 175, past the old bottom edge.
  const height = (width * 180) / 240;
  const face = (cx: number, cy: number, hair: string, shirt: string, long: boolean) => (
    <G>
      <Circle cx={cx} cy={cy} r="27" fill="#F8E7D8" />
      <Path d={`M${cx - 20} ${cy + 26}c4-12 36-12 40 0z`} fill={shirt} />
      <Circle cx={cx} cy={cy + 1} r="12" fill="#F3C9A8" />
      {long ? (
        <Path
          d={`M${cx - 13} ${cy + 8}c-4-14 2-24 13-24s17 10 13 24c-2-8-4-12-4-14-6 3-14 3-22 0z`}
          fill={hair}
        />
      ) : (
        <Path d={`M${cx - 12} ${cy - 2}c0-10 6-14 12-14s13 4 12 14c-6-4-18-4-24 0z`} fill={hair} />
      )}
      <Circle cx={cx - 4} cy={cy + 1} r="1.4" fill="#4A3B33" />
      <Circle cx={cx + 4} cy={cy + 1} r="1.4" fill="#4A3B33" />
      <Path
        d={`M${cx - 3} ${cy + 6}c2 2 4 2 6 0`}
        stroke="#B5655A"
        strokeWidth="1.3"
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx={cx - 8} cy={cy + 5} r="2" fill="#EBA2A0" opacity="0.6" />
      <Circle cx={cx + 8} cy={cy + 5} r="2" fill="#EBA2A0" opacity="0.6" />
    </G>
  );
  const phone = (x: number, angle: number, child: React.ReactNode) => (
    <G rotation={angle} origin={`${x + 38}, 105`}>
      <Rect x={x} y="40" width="76" height="128" rx="14" fill="#9DBE95" />
      <Rect x={x + 5} y="45" width="66" height="118" rx="10" fill="#F7F8F1" />
      <Rect x={x + 26} y="50" width="24" height="4" rx="2" fill="#9DBE95" />
      {child}
    </G>
  );
  const clock = useLoop(PEOPLE_LOOP);
  const k = width / 240;
  const left = useAnimatedStyle(() => {
    const b = phonesTouching(clock.value);
    return { transform: [{ translateX: 7 * b * k }, { rotate: `${7 * b}deg` }] };
  });
  const right = useAnimatedStyle(() => {
    const b = phonesTouching(clock.value);
    return { transform: [{ translateX: -7 * b * k }, { rotate: `${-7 * b}deg` }] };
  });
  const heart = useAnimatedStyle(() => ({ transform: [{ scale: heartPop(clock.value) }] }));
  const spark = (side: 1 | -1) => {
    'worklet';
    const pop = heartPop(clock.value) - 1; // 0 at rest, up to 0.3 as the phones touch
    return {
      transform: [{ translateX: -side * pop * 14 * k }, { translateY: -pop * 8 * k }],
      opacity: 0.85 + pop / 2,
    };
  };
  const sparkLeft = useAnimatedStyle(() => spark(1));
  const sparkRight = useAnimatedStyle(() => spark(-1));
  // Each phone, and the heart, in a layer of its own the art's size, turning about its own
  // middle (an SVG shape's own transform doesn't animate on every platform; a view's does).
  const layer = (originX: number, originY: number) => ({
    position: 'absolute' as const,
    left: 0,
    top: 0,
    width,
    height,
    transformOrigin: `${(originX / 240) * 100}% ${(originY / 180) * 100}%`,
  });
  const art = (child: React.ReactNode) => (
    <Svg width={width} height={height} viewBox="0 0 240 180">
      {child}
    </Svg>
  );
  return (
    <View style={{ width, height }}>
      {art(
        <>
          <Circle cx="120" cy="80" r="72" fill="#FBF1E2" />
        </>,
      )}
      {/* The two phones lean in and tap, and the heart between them pops. */}
      <Animated.View pointerEvents="none" style={[layer(74, 105), left]}>
        {art(phone(36, -12, face(74, 104, '#7A4E2E', '#D88E86', true)))}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[layer(166, 105), right]}>
        {art(phone(128, 12, face(166, 104, '#6B4428', '#9DBE95', false)))}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[layer(120, 58), heart]}>
        {art(
          <Path
            d="M120 46c-6-12-24-9-22 5 2 9 13 15 22 22 9-7 20-13 22-22 2-14-16-17-22-5z"
            fill="#E07C70"
          />,
        )}
      </Animated.View>
      {/* Sparkles above the phones' corners, so they're never hidden; they burst out as the
          phones tap. */}
      <Animated.View pointerEvents="none" style={[layer(31, 49), sparkLeft]}>
        {art(
          <G stroke="#EDB24E" strokeWidth="3" strokeLinecap="round">
            <Path d="M18 30l8 6" />
            <Path d="M12 48h9" />
          </G>,
        )}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[layer(209, 49), sparkRight]}>
        {art(
          <G stroke="#EDB24E" strokeWidth="3" strokeLinecap="round">
            <Path d="M222 30l-8 6" />
            <Path d="M228 48h-9" />
          </G>,
        )}
      </Animated.View>
    </View>
  );
}

/** The hand-drawn underline under a key word in a title. */
export function Scribble({ width = 120, color = '#9DBE95' }: { width?: number; color?: string }) {
  return (
    <Svg width={width} height={(width * 14) / 120} viewBox="0 0 120 14">
      <Path
        d="M3 9c26-6 62-8 113-5M14 12c24-3 52-4 86-2"
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

/** Step 3: a default message, written once and ready in Messages for your person. */
export function MessageArt({ width = 320, to = 'Kelly' }: { width?: number; to?: string }) {
  const height = (width * 250) / 320;
  const clock = useLoop(MESSAGE_LOOP);
  const button = useAnimatedStyle(() => ({ transform: [{ scale: sendPressed(clock.value) }] }));
  const ripple = useAnimatedProps(() => sendRing(clock.value));
  const bubble = useAnimatedStyle(() => {
    const shown = bubbleShown(clock.value);
    return {
      opacity: shown,
      transform: [{ translateY: (1 - shown) * 14 * (width / 320) }, { scale: 0.85 + 0.15 * shown }],
    };
  });
  // Layers the art's size, each turning about a point of its own (an SVG shape's own transform
  // doesn't animate on every platform; a view's does).
  const layer = (originX: number, originY: number) => ({
    position: 'absolute' as const,
    left: 0,
    top: 0,
    width,
    height,
    transformOrigin: `${(originX / 320) * 100}% ${(originY / 250) * 100}%`,
  });
  const art = (child: React.ReactNode) => (
    <Svg width={width} height={height} viewBox="0 0 320 250">
      {child}
    </Svg>
  );
  return (
    <View style={{ width, height }}>
      {art(
        <>
          <Path d="M8 250c4-58 50-84 152-84s148 26 152 84z" fill="#DCE8CF" opacity="0.9" />
          {/* Phone, cut off by the page */}
          <G rotation={-6} origin="160, 200">
            <Rect x="70" y="100" width="180" height="170" rx="30" fill="#9DABA6" />
            <Rect x="77" y="107" width="166" height="163" rx="24" fill="#F4F5F1" />
            <Rect x="128" y="107" width="64" height="16" rx="8" fill="#2E3E38" />
            <Text x="94" y="152" fill="#68766D" fontSize="12" fontFamily={fonts.body}>
              To:
            </Text>
            <Rect x="114" y="138" width={20 + to.length * 6.2} height="22" rx="11" fill="#DCE8F7" />
            <Text x="124" y="153" fill="#3B6FB6" fontSize="12" fontFamily={fonts.medium}>
              {to}
            </Text>
            <Path d="M90 168h140" stroke="#E2E5DE" strokeWidth="1" />
            <Rect x="88" y="180" width="118" height="28" rx="14" fill="#E7E9E3" />
            <Text x="98" y="197.5" fill="#293D36" fontSize="9.5" fontFamily={fonts.body}>
              Hey, I’m here now! ❤️
            </Text>
            {/* A ring from the Send button as it's tapped */}
            <AnimatedCircle
              cx="222"
              cy="194"
              fill="none"
              stroke="#3478F6"
              strokeWidth="2"
              animatedProps={ripple}
            />
          </G>
          <G stroke="#5E8B6C" strokeWidth="4" strokeLinecap="round">
            <Path d="M50 96l4 10" />
            <Path d="M34 104l9 8" />
            <Path d="M28 122h11" />
          </G>
        </>,
      )}
      {/* Send, pressed (it sits at 221.0, 187.6 once the phone is turned) */}
      <Animated.View pointerEvents="none" style={[layer(221, 187.6), button]}>
        {art(
          <G rotation={-6} origin="160, 200">
            <Circle cx="222" cy="194" r="11" fill="#3478F6" />
            <Path
              d="M222 199v-10M218 193l4-4 4 4"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </G>,
        )}
      </Animated.View>
      {/* Then the message, as Messages shows it, rising in from its tail */}
      <Animated.View pointerEvents="none" style={[layer(240, 80), bubble]}>
        {art(
          <>
            <G rotation={-4} origin="170, 50">
              <Rect x="58" y="20" width="220" height="54" rx="16" fill="#FFFFFF" />
              <Path d="M232 72l10 14 4-14z" fill="#FFFFFF" />
              <Rect x="68" y="29" width="36" height="36" rx="10" fill="#4FC65A" />
              <Path
                d="M86 37c-7.5 0-12 4.2-12 9 0 2.7 1.5 5 4 6.6l-1.2 4.4 4.8-2.6c1.4.4 2.9.6 4.4.6 7.5 0 12-4.2 12-9s-4.5-9-12-9z"
                fill="#FFFFFF"
              />
              <Text x="114" y="52" fill="#293D36" fontSize="12.5" fontFamily={fonts.medium}>
                Hey, I’m here now! ❤️
              </Text>
            </G>
            <G stroke="#EDB24E" strokeWidth="4" strokeLinecap="round">
              <Path d="M262 6l3 12" />
              <Path d="M284 14l-8 9" />
              <Path d="M292 34l-12 2" />
            </G>
          </>,
        )}
      </Animated.View>
    </View>
  );
}

/**
 * Step 1: tap a place on the Lock Screen banner, and the message to your person is ready in
 * Messages. Two phones, joined by an arrow.
 */
export function CheckInFlowArt({ width = 340, to = 'Andy' }: { width?: number; to?: string }) {
  const height = (width * 270) / 340;
  const clock = useLoop();
  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height} viewBox="0 0 340 270">
        <Defs>
          <LinearGradient id="flowSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#A9BFCF" />
            <Stop offset="0.6" stopColor="#E9D9A8" />
            <Stop offset="1" stopColor="#F6E3AE" />
          </LinearGradient>
        </Defs>
        {/* Backdrop */}
        <Path d="M6 92c0-9 8-15 17-13 3-10 18-12 24-3 8-1 14 6 12 16H6z" fill="#DCE5EC" />
        <Path d="M246 52c2-8 10-12 17-9 5-8 18-6 21 3 8 0 12 7 10 13h-48z" fill="#DCE5EC" />
        <Path d="M300 122c1-6 8-9 13-7 4-5 13-4 15 2 6 0 9 5 8 9h-36z" fill="#DCE5EC" />
        <Path d="M0 262c10-60 50-84 84-80-12 30-10 58-4 80z" fill="#C2D6A7" />
        <Path d="M340 262c-10-60-50-84-84-80 12 30 10 58 4 80z" fill="#C2D6A7" />
        <Ellipse cx="170" cy="262" rx="170" ry="8" fill="#E7EEE0" />

        {/* Lock Screen phone */}
        <Rect x="40" y="18" width="134" height="236" rx="28" fill="#9DABA6" />
        <Rect x="46" y="24" width="122" height="224" rx="23" fill="url(#flowSky)" />
        <Rect x="86" y="24" width="42" height="13" rx="6.5" fill="#2E3E38" />
        <Text
          x="107"
          y="76"
          fill="#FFFFFF"
          fontSize="32"
          fontFamily={fonts.bold}
          fontWeight="700"
          textAnchor="middle"
        >
          9:41
        </Text>
        <Text
          x="107"
          y="92"
          fill="#FFFFFF"
          fontSize="9"
          fontFamily={fonts.medium}
          textAnchor="middle"
        >
          Mon, Nov 17
        </Text>
        {/* The check-in banner, a little wider than the phone so it reads */}
        <Rect x="20" y="114" width="172" height="96" rx="15" fill="#F5F6F1" />
        <Rect x="27" y="121" width="158" height="32" rx="10" fill="#E8EAE4" />
        {/* The logo and name, with the line under it starting where the name starts */}
        <BannerWordmark x={33} y={123} h={20} />
        <Text
          x={33 + 20 * WORDMARK.nameStart}
          y="148"
          fill="#4C5C55"
          fontSize="7.5"
          fontFamily={fonts.body}
        >
          Check in with {to}
        </Text>
        <Rect x="27" y="159" width="48" height="44" rx="9" fill="#E3F1EA" />
        <Path d="M44 175l7-6 7 6v8h-4.5v-4.5h-5v4.5H44z" fill="#3F6B57" />
        <Text
          x="51"
          y="196"
          fill="#293D36"
          fontSize="7.5"
          fontFamily={fonts.medium}
          textAnchor="middle"
        >
          Home
        </Text>
        <Rect x="82" y="159" width="48" height="44" rx="9" fill="#E2D9F3" />
        <G fill="#7A62B3">
          <Rect x="96" y="172" width="2.6" height="9" rx="1" />
          <Rect x="99.6" y="170" width="2.6" height="13" rx="1" />
          <Rect x="102.4" y="175" width="7" height="2.6" rx="1" />
          <Rect x="109.6" y="170" width="2.6" height="13" rx="1" />
          <Rect x="113.2" y="172" width="2.6" height="9" rx="1" />
        </G>
        <Text
          x="106"
          y="196"
          fill="#293D36"
          fontSize="7.5"
          fontFamily={fonts.medium}
          textAnchor="middle"
        >
          Gym
        </Text>
        <Rect x="137" y="159" width="48" height="44" rx="9" fill="#FAF1DB" />
        <Path
          d="M152 171h3.4l2.6 8.5h9.2l2.2-6h-12.6"
          stroke="#A68642"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <Circle cx="159" cy="183" r="1.4" fill="#A68642" />
        <Circle cx="166.5" cy="183" r="1.4" fill="#A68642" />
        <Text
          x="161"
          y="196"
          fill="#293D36"
          fontSize="7.5"
          fontFamily={fonts.medium}
          textAnchor="middle"
        >
          Grocery
        </Text>
        {/* The tap on Gym, beside its label */}
        <G x={FINGER_AT.x} y={FINGER_AT.y}>
          <TapFinger clock={clock} />
        </G>
        {/* Messages phone, with the check-in ready for your person */}
        <G rotation={5} origin="262, 160">
          <Rect x="196" y="76" width="132" height="180" rx="24" fill="#9DABA6" />
          <Rect x="202" y="82" width="120" height="168" rx="19" fill="#FBFBF9" />
          <Rect x="244" y="82" width="36" height="11" rx="5.5" fill="#2E3E38" />
          <Rect x="202" y="82" width="120" height="44" rx="19" fill="#F1F2EE" />
          <Path
            d="M214 104l-4.5-4.5 4.5-4.5"
            stroke="#68766D"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Circle cx="262" cy="102" r="9" fill="#9DBE95" />
          <Circle cx="262" cy="99.5" r="3" fill="#FFFFFF" />
          <Path d="M256.5 107.5c1.4-3.2 9.6-3.2 11 0" fill="#FFFFFF" />
          <Text
            x="262"
            y="120"
            fill="#293D36"
            fontSize="7.5"
            fontFamily={fonts.medium}
            textAnchor="middle"
          >
            {to}
          </Text>
          <Text
            x="262"
            y="140"
            fill="#8A968E"
            fontSize="6.5"
            fontFamily={fonts.body}
            textAnchor="middle"
          >
            Today 9:41 AM
          </Text>
          <Rect x="212" y="148" width="86" height="40" rx="14" fill="#E7E9E3" />
          <Text
            x="221"
            y="164"
            fill="#293D36"
            fontSize="9"
            fontFamily={fonts.bold}
            fontWeight="700"
          >
            I made it to the
          </Text>
          <Text
            x="221"
            y="178"
            fill="#293D36"
            fontSize="9"
            fontFamily={fonts.bold}
            fontWeight="700"
          >
            gym! 💪
          </Text>
          <Circle cx="217" cy="232" r="7" fill="#EEF0EB" />
          <Path
            d="M217 228.5v7M213.5 232h7"
            stroke="#68766D"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <Rect
            x="228"
            y="225"
            width="84"
            height="14"
            rx="7"
            fill="none"
            stroke="#DDE1DA"
            strokeWidth="1"
          />
          <Text x="235" y="234.5" fill="#A2ACA4" fontSize="6.5" fontFamily={fonts.body}>
            Text Message
          </Text>
        </G>

        {/* A smooth arrow in Arrive's green, from the banner up to the message */}
        <DrawnArrow clock={clock} />
        {/* Sparkle */}
        <G stroke="#EDB24E" strokeWidth="3.5" strokeLinecap="round">
          <Path d="M184 6l2.5 10" />
          <Path d="M202 16l-7 7" />
          <Path d="M208 33h-10" />
        </G>
      </Svg>
      {/* The finger, in its own layer so it can move (see TapFinger). */}
      <MovingFinger clock={clock} width={width} height={height} />
    </View>
  );
}

/** Longer than the arrow's curve, so a dash this long covers all of it. */
const ARROW_LENGTH = 120;
/** One loop of step 1: the finger taps Gym, then the arrow draws to the message and back. */
const LOOP = 2900;
/** Where a still picture (Reduce Motion) sits in the loop: tapped, arrow drawn. */
const STILL = -1;

/** Milliseconds into a loop `length` long, over and over; STILL with Reduce Motion. */
function useLoop(length = LOOP) {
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

/** How much of the arrow is drawn, at `ms` into the loop: out after the tap, held, then back. */
function arrowDrawn(ms: number) {
  'worklet';
  if (ms === STILL) return 1;
  if (ms < 350) return 0;
  if (ms < 1200) return 1 - Math.pow(1 - (ms - 350) / 850, 3);
  if (ms < 2300) return 1;
  if (ms < 2850) return 1 - Math.pow((ms - 2300) / 550, 3);
  return 0;
}

/**
 * The arrow from the banner to the message, drawing itself out and pulling back: the tap
 * becoming a text. Its head appears as the line arrives. Whole with Reduce Motion.
 */
function DrawnArrow({ clock }: { clock: SharedValue<number> }) {
  const line = useAnimatedProps(() => ({
    strokeDashoffset: ARROW_LENGTH * (1 - arrowDrawn(clock.value)),
  }));
  const head = useAnimatedProps(() => ({
    opacity: interpolate(arrowDrawn(clock.value), [0.82, 1], [0, 1], Extrapolation.CLAMP),
  }));
  return (
    <G stroke="#5A605D" strokeWidth={4} strokeLinecap="round" fill="none">
      <AnimatedPath
        d="M150 222C176 242 206 230 212 194"
        strokeDasharray={[ARROW_LENGTH, ARROW_LENGTH]}
        animatedProps={line}
      />
      <AnimatedPath
        d="M204.3 201.1L212 194L217.0 203.2"
        strokeLinejoin="round"
        animatedProps={head}
      />
    </G>
  );
}

/** Where the finger (and its rings) sit: on the Gym check-in, toward its middle. */
const FINGER_AT = { x: -5, y: -1 };
/** The finger's outline, after its starting point (113.5, 190.5) at the fingertip. */
const FINGER =
  'c0-2.1 3.8-2.1 3.8 0v9.3c1.5-1.4 3.7-1.2 4.4.3 1.5-1 3.5-.5 4 1 1.6-.7 3.4.2 3.4 2v5.5c0 5-3.4 8.9-8.5 8.9h-1.9c-2.7 0-4.7-1.2-6.2-3.4l-5.2-8c-1.2-1.9 1.3-3.9 2.9-2.4l3.4 3.2z';
/** How far the finger is lifted off Gym (0 = pressed), at `ms` into the loop. */
function lifted(ms: number) {
  'worklet';
  if (ms === STILL) return 0;
  // Comes down, presses, and lifts away again; then waits for the next loop.
  if (ms < 180) return 1 - ms / 180;
  if (ms < 330) return 0;
  if (ms < 600) return (ms - 330) / 270;
  return 1;
}
/** A ring spreading from the tap, starting `after` ms into the loop: radius and opacity. */
function ring(ms: number, after: number, still: { r: number; opacity: number }) {
  'worklet';
  if (ms === STILL) return still;
  const t = (ms - after) / 650;
  if (t < 0 || t > 1) return { r: 6, opacity: 0 };
  return { r: 6 + 11 * t, opacity: 0.85 * (1 - t) };
}

/**
 * Where the rings spread from: the fingertip once it has lifted (the finger rests 4 right and
 * 9 up from where it pressed, see MovingFinger), since that's when they play.
 */
const TAP_AT = { x: 119.5, y: 182 };
/** Rings spreading from the finger's tap on Gym. Still, mid-tap, with Reduce Motion. */
function TapFinger({ clock }: { clock: SharedValue<number> }) {
  // The rings spread once the finger has tapped and lifted back up (by 600 ms), not before.
  const outer = useAnimatedProps(() => ring(clock.value, 600, { r: 11, opacity: 0.6 }));
  const inner = useAnimatedProps(() => ring(clock.value, 710, { r: 6, opacity: 0.85 }));
  return (
    <>
      <AnimatedCircle
        cx={TAP_AT.x}
        cy={TAP_AT.y}
        fill="none"
        stroke="#B0B0AC"
        strokeWidth="1.4"
        animatedProps={outer}
      />
      <AnimatedCircle
        cx={TAP_AT.x}
        cy={TAP_AT.y}
        fill="none"
        stroke="#B0B0AC"
        strokeWidth="1.4"
        animatedProps={inner}
      />
    </>
  );
}

/**
 * The finger itself, drawn over the art in a layer of its own, the same size, so it can move:
 * down onto Gym, a press, and up and away. (An SVG shape's own position doesn't animate on
 * every platform; a view's does.)
 */
function MovingFinger({
  clock,
  width,
  height,
}: {
  clock: SharedValue<number>;
  width: number;
  height: number;
}) {
  const k = width / 340;
  const move = useAnimatedStyle(() => {
    const up = lifted(clock.value);
    // Lifted up and to the right, away from the tile.
    return { transform: [{ translateX: 4 * up * k }, { translateY: -9 * up * k }] };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: 0, top: 0, width, height }, move]}
    >
      <Svg width={width} height={height} viewBox="0 0 340 270">
        <G x={FINGER_AT.x} y={FINGER_AT.y}>
          <Path
            d={`M113.5 190.5${FINGER}`}
            fill="#F6D9C3"
            stroke="#B98C70"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </G>
      </Svg>
    </Animated.View>
  );
}

/** One loop of step 3: the phones tap, then rest. */
const PEOPLE_LOOP = 2400;
/** How far the two phones have leaned in to each other (1 = touching), `ms` into the loop. */
function phonesTouching(ms: number) {
  'worklet';
  if (ms === STILL) return 0;
  const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  if (ms < 340) return ease(ms / 340);
  if (ms < 440) return 1;
  if (ms < 800) return 1 - ease((ms - 440) / 360);
  return 0;
}
/** The heart's size as the phones touch: a quick pop, then back. */
function heartPop(ms: number) {
  'worklet';
  if (ms === STILL || ms < 300 || ms > 760) return 1;
  return 1 + 0.3 * Math.sin((Math.PI * (ms - 300)) / 460);
}

/** One loop of step 4: Send is tapped, the message appears, holds, and goes. */
const MESSAGE_LOOP = 3400;
/** The Send button's size: pressed in, then a little bounce back. */
function sendPressed(ms: number) {
  'worklet';
  if (ms === STILL || ms < 400) return 1;
  if (ms < 520) return 1 - 0.22 * ((ms - 400) / 120);
  if (ms < 700) return 0.78 + 0.3 * ((ms - 520) / 180);
  if (ms < 820) return 1.08 - 0.08 * ((ms - 700) / 120);
  return 1;
}
/** A ring spreading from Send as it's tapped. */
function sendRing(ms: number) {
  'worklet';
  const t = (ms - 520) / 600;
  if (ms === STILL || t < 0 || t > 1) return { r: 11, opacity: 0 };
  return { r: 11 + 12 * t, opacity: 0.6 * (1 - t) };
}
/** How far the message has appeared (1 = fully), after Send. Shown, still, with Reduce Motion. */
function bubbleShown(ms: number) {
  'worklet';
  if (ms === STILL) return 1;
  const ease = (t: number) => 1 - Math.pow(1 - t, 3);
  if (ms < 650) return 0;
  if (ms < 1000) return ease((ms - 650) / 350);
  if (ms < 2800) return 1;
  if (ms < 3150) return 1 - (ms - 2800) / 350;
  return 0;
}

/** One loop of the reminders step: the banner arrives, stays, and goes. */
const BANNER_LOOP = 3800;
/** How far the banner has arrived (1 = in place). In place, still, with Reduce Motion. */
function bannerShown(ms: number) {
  'worklet';
  if (ms === STILL) return 1;
  const ease = (t: number) => 1 - Math.pow(1 - t, 3);
  if (ms < 300) return 0;
  if (ms < 800) return ease((ms - 300) / 500);
  if (ms < 3150) return 1;
  if (ms < 3500) return 1 - (ms - 3150) / 350;
  return 0;
}
/** The bell's swing in degrees as the banner lands: a few quick, fading rings. */
function bellSwing(ms: number) {
  'worklet';
  if (ms === STILL || ms < 700 || ms > 1400) return 0;
  const t = (ms - 700) / 700;
  return 16 * (1 - t) * Math.sin(t * Math.PI * 6);
}
