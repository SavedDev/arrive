import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Txt } from '@/components/ui';
import { useApp } from '@/state/app';

/**
 * Rough seconds for a typical check-in, by hand and with Arrive. By hand: open Messages, find
 * the person, type a short message (about six words, at a typical 30–35 words a minute on a
 * phone), and send. With Arrive: tap the check-in on the Lock Screen; Arrive opens (usually after
 * Face ID) and puts the message in Messages, ready; then tap Send.
 */
const BY_HAND = [
  // First at the bottom, as the bar grows.
  { label: 'Open Messages', seconds: 3 },
  { label: 'Find your person', seconds: 4 },
  { label: 'Type it out', seconds: 11 },
  { label: 'Send', seconds: 2 },
];
const WITH_ARRIVE = [{ label: 'Tap, then Send', seconds: 5 }];
const total = (steps: { seconds: number }[]) => steps.reduce((sum, s) => sum + s.seconds, 0);
export const SECONDS_BY_HAND = total(BY_HAND);
export const SECONDS_WITH_ARRIVE = total(WITH_ARRIVE);
/** How much less time a check-in takes with Arrive, as a whole percent (75). */
export const TIME_SAVED_PERCENT = Math.round((1 - SECONDS_WITH_ARRIVE / SECONDS_BY_HAND) * 100);

/** The tallest bar's height: the time a check-in takes by hand. */
const PLOT = 230;
/** Between the bars. */
const GAP = 22;
/** The space between a bar's sections; the page shows through. */
const SEAM = 2;

/**
 * Step 2: a check-in by hand and with Arrive, as two wide bars on one baseline, to scale. The
 * regular text's bar is split into its steps, each as tall as it takes, so you can see where the
 * time goes; Arrive's is one short block. They grow up from the baseline as the step opens (not
 * with Reduce Motion).
 */
export function TimeSavedArt({ width = 320 }: { width?: number }) {
  const { colors, isDark } = useApp();
  const barWidth = Math.min(140, (width - GAP) / 2);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`A regular text takes about ${SECONDS_BY_HAND} seconds: open Messages, find your person, type it out, and send. With Arrive, about ${SECONDS_WITH_ARRIVE}: tap, then Send.`}
      style={{ width, alignItems: 'center' }}
    >
      {/* The bars, standing on one baseline. Tall enough for the tallest, so nothing below
          moves as they grow. */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          justifyContent: 'center',
          gap: GAP,
          alignSelf: 'stretch',
          height: PLOT + 40,
          borderBottomWidth: 1.5,
          borderColor: colors.border,
        }}
      >
        <Bar
          steps={BY_HAND}
          width={barWidth}
          // A neutral grey: the usual way, set back from Arrive's green.
          fill={isDark ? '#4F5E55' : '#C9D0C9'}
          ink={colors.text}
        />
        <Bar
          steps={WITH_ARRIVE}
          width={barWidth}
          fill={colors.green}
          ink={isDark ? '#16261D' : '#FFFFFF'}
          strong
          delay={200}
        />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: GAP, marginTop: 10 }}>
        <Txt
          weight="medium"
          tone="muted"
          style={{ width: barWidth, textAlign: 'center', fontSize: 14 }}
        >
          Regular text
        </Txt>
        <Txt weight="bold" style={{ width: barWidth, textAlign: 'center', fontSize: 14 }}>
          With Arrive
        </Txt>
      </View>
    </View>
  );
}

function Bar({
  steps,
  width,
  fill,
  ink,
  strong = false,
  delay = 0,
}: {
  steps: { label: string; seconds: number }[];
  width: number;
  fill: string;
  ink: string;
  strong?: boolean;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  const seconds = total(steps);
  const target = (PLOT * seconds) / SECONDS_BY_HAND;
  const shown = useSharedValue(reduce ? target : 0);
  useEffect(() => {
    if (reduce) {
      shown.value = target;
      return;
    }
    shown.value = 0;
    shown.value = withDelay(
      150 + delay,
      withTiming(target, { duration: 800, easing: Easing.out(Easing.cubic) }),
    );
  }, [reduce, target, delay, shown]);
  const grow = useAnimatedStyle(() => ({ height: shown.value }));
  return (
    <View style={{ width, alignItems: 'center' }}>
      {/* Its time, right above it, in text colours (the bar carries the colour). "~": estimates. */}
      <Txt weight="display" style={{ fontSize: 22, lineHeight: 28, marginBottom: 6 }}>
        ~{seconds}s
      </Txt>
      {/* Revealed from the bottom up: the sections sit at full size, and the window grows. */}
      <Animated.View
        style={[
          {
            width,
            overflow: 'hidden',
            justifyContent: 'flex-end',
            borderTopLeftRadius: 14,
            borderTopRightRadius: 14,
          },
          grow,
        ]}
      >
        <View style={{ height: target, flexDirection: 'column-reverse', gap: SEAM }}>
          {steps.map((step) => (
            <View
              key={step.label}
              style={{
                flex: step.seconds,
                // Room for its label at full size, even for a 2-second step like Send.
                minHeight: 30,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 8,
                backgroundColor: fill,
              }}
            >
              <Txt
                weight={strong ? 'bold' : 'medium'}
                numberOfLines={1}
                style={{ color: ink, fontSize: strong ? 14 : 12.5, textAlign: 'center' }}
              >
                {step.label}
              </Txt>
            </View>
          ))}
        </View>
      </Animated.View>
    </View>
  );
}
