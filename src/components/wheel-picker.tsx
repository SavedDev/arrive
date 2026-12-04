import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Txt } from '@/components/ui';
import { useApp } from '@/state/app';

/** Each row's height, and how many show at once (the middle one is the choice). */
const ROW = 40;
const VISIBLE = 5;
/** Settled this long after the last scroll: the choice is made. */
const SETTLE_MS = 160;

/**
 * A wheel to scroll through and stop on a choice, like the phone's own. The middle row is
 * the one chosen; tapping another row scrolls it there. Swipe up or down with VoiceOver.
 */
export function WheelPicker<T extends string | number>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors } = useApp();
  const scroll = useRef<ScrollViewInstance>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chosen = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );
  // The row in the middle right now, while scrolling; the choice once it settles.
  const [middle, setMiddle] = useState(chosen);
  useEffect(() => () => clearTimeout(settle.current), []);
  const rowAt = (y: number) => Math.min(items.length - 1, Math.max(0, Math.round(y / ROW)));
  const choose = (index: number) => {
    if (items[index] && items[index].value !== value) onChange(items[index].value);
  };
  const scrollTo = (index: number, animated = true) =>
    scroll.current?.scrollTo({ y: index * ROW, animated });
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: items[chosen]?.label }}
      aria-valuetext={items[chosen]?.label}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const next = chosen + (e.nativeEvent.actionName === 'increment' ? 1 : -1);
        if (next < 0 || next >= items.length) return;
        scrollTo(next);
        choose(next);
      }}
      style={{ height: ROW * VISIBLE }}
    >
      {/* The band the choice sits in. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: ROW * Math.floor(VISIBLE / 2),
          height: ROW,
          borderRadius: 12,
          backgroundColor: colors.softGreen,
        }}
      />
      <ScrollView
        ref={scroll}
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        scrollEventThrottle={16}
        // Starts on the current choice.
        onLayout={() => scrollTo(chosen, false)}
        contentContainerStyle={{ paddingVertical: ROW * Math.floor(VISIBLE / 2) }}
        onScroll={(e) => {
          const index = rowAt(e.nativeEvent.contentOffset.y);
          if (index !== middle) {
            setMiddle(index);
            if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
          }
          clearTimeout(settle.current);
          settle.current = setTimeout(() => choose(index), SETTLE_MS);
        }}
      >
        {items.map((item, index) => {
          const away = Math.abs(index - middle);
          return (
            <Pressable
              key={String(item.value)}
              accessibilityElementsHidden
              importantForAccessibility="no"
              onPress={() => scrollTo(index)}
              style={{ height: ROW, alignItems: 'center', justifyContent: 'center' }}
            >
              <Txt
                weight={away === 0 ? 'rounded' : undefined}
                tone={away === 0 ? undefined : 'muted'}
                style={{
                  fontSize: away === 0 ? 19 : 16,
                  lineHeight: 24,
                  opacity: away === 0 ? 1 : away === 1 ? 0.7 : 0.35,
                }}
              >
                {item.label}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
