import { presetIcons } from '@/design/icons';
import { accents } from '@/design/theme';
import { NAME_BLANK } from '@/lib/reminder-runtime';
import type { Preferences, Preset } from '@/lib/types';
import { useApp } from '@/state/app';
import { MessageCircle, Palette, Phone } from 'lucide-react-native';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { Txt } from './ui';
import { Wordmark, WORDMARK } from './wordmark';
import { BrandMark } from './brand-mark';

function DraggableIcon({
  preset,
  index,
  count,
  slotWidth,
  gap,
  glass,
  labels,
  highlight = false,
  draggable = true,
  offset = 0,
  tileHeight = 58,
  slotHeight = 76,
  active,
  activeId,
  target,
  dragOrder,
  heldX,
  orderIds,
  onStart,
  onDrop,
}: {
  preset: Preset;
  index: number;
  count: number;
  slotWidth: number;
  gap: number;
  glass: boolean;
  labels: boolean;
  /** Heading home or arriving there: a grey border, as on the Lock Screen. */
  highlight?: boolean;
  draggable?: boolean;
  /** Extra room before this tile: the divider after a highlighted first tile. */
  offset?: number;
  /** The mini banner's tiles are shorter, in a shorter row. */
  tileHeight?: number;
  slotHeight?: number;
  active: SharedValue<number>;
  activeId: SharedValue<string>;
  target: SharedValue<number>;
  dragOrder: SharedValue<string[]>;
  heldX: SharedValue<number>;
  orderIds: string[];
  onStart: () => void;
  onDrop: (from: number, to: number) => void;
}) {
  const Icon = presetIcons[preset.icon];
  const accent = accents[preset.color] || accents.mint;
  const showLabel = labels && count < 5;
  const slot = slotWidth + gap;
  const pan = Gesture.Pan()
    .enabled(draggable)
    .minDistance(4)
    .onStart(() => {
      active.set(index);
      activeId.set(preset.id);
      target.set(index);
      dragOrder.set(orderIds);
      heldX.set(index * slot);
      scheduleOnRN(onStart);
    })
    .onUpdate((event) => {
      heldX.set(index * slot + event.translationX);
      target.set(Math.max(0, Math.min(count - 1, Math.round(index + event.translationX / slot))));
    })
    .onEnd(() => {
      const destination = target.get();
      heldX.set(
        withTiming(
          destination * slot,
          { duration: 100, easing: Easing.out(Easing.cubic) },
          (finished) => {
            if (finished) scheduleOnRN(onDrop, index, destination);
          },
        ),
      );
    })
    .onFinalize((_event, success) => {
      if (!success && activeId.get() === preset.id) scheduleOnRN(onDrop, index, index);
    });
  const animatedStyle = useAnimatedStyle(() => {
    const held = active.get();
    const heldPreset = activeId.get() === preset.id;
    const originalIndex = dragOrder.get().indexOf(preset.id);
    const restingIndex = originalIndex < 0 ? index : originalIndex;
    let shift = 0;
    if (held >= 0 && !heldPreset) {
      if (restingIndex > held && restingIndex <= target.get()) shift = -slot;
      else if (restingIndex < held && restingIndex >= target.get()) shift = slot;
    }
    return {
      zIndex: heldPreset ? 3 : 1,
      transform: [
        {
          // Straight into place (on first layout too, so they never slide in from the side);
          // they glide only to make room while one is dragged.
          translateX: heldPreset
            ? heldX.get()
            : held >= 0
              ? withTiming(restingIndex * slot + shift + offset, {
                  duration: 105,
                  easing: Easing.out(Easing.cubic),
                })
              : index * slot + offset,
        },
      ],
    };
  });
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        accessibilityRole={draggable ? 'adjustable' : 'image'}
        accessibilityLabel={
          draggable ? `${preset.name}, position ${index + 1} of ${count}` : preset.name
        }
        accessibilityActions={
          draggable
            ? [
                { name: 'decrement', label: 'Move left' },
                { name: 'increment', label: 'Move right' },
              ]
            : []
        }
        onAccessibilityAction={(event) => {
          if (!draggable) return;
          const next = event.nativeEvent.actionName === 'decrement' ? index - 1 : index + 1;
          if (next >= 0 && next < count) {
            onDrop(index, next);
          }
        }}
        style={[
          {
            position: 'absolute',
            left: 0,
            top: 0,
            width: slotWidth,
            height: slotHeight,
          },
          animatedStyle,
        ]}
      >
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
          <View
            style={{
              width: '100%',
              height: tileHeight,
              borderRadius: 15,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: glass ? `${accent.ink}8C` : accent.bg,
              ...(highlight ? { borderWidth: EDGE.width, borderColor: EDGE.color } : {}),
            }}
          >
            <Icon size={glass ? 21 : 20} color={glass ? accent.bg : accent.ink} strokeWidth={1.6} />
            {showLabel && (
              <Txt
                numberOfLines={1}
                adjustsFontSizeToFit
                weight={highlight ? 'bold' : 'medium'}
                style={{
                  color: glass ? '#F0F5ED' : accent.ink,
                  fontSize: 10,
                  lineHeight: 13,
                  marginTop: 3,
                }}
              >
                {preset.name}
              </Txt>
            )}
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * A highlighted tile (Home when you're heading home, or the place you've reached): its own
 * colors (Home's grey), with a grey border and a hairline setting it apart from the others.
 * ReminderActivity.tsx draws the same on the Lock Screen (it can't import, so it repeats EDGE).
 */
const EDGE = { color: '#959B97', width: 2.5 };
/** The hairline between a highlighted first tile and the rest, as on the Lock Screen. */
const DIVIDER_WIDTH = 1;

const CARD_PADDING = 14;
const CARD_BORDER = 1;
/** The mini banner's tile and row heights, its padding, and its logo. */
const MINI = { tile: 44, slot: 48, padding: 10, logo: 22, buttonGap: 4 };
/** The message and call buttons, on both banners. */
const ROUND = { size: 34, icon: 16 };
/**
 * The regular banner card's height, measured whenever one is drawn. The mini one keeps the same
 * room under it, so switching never moves the preview (or Appearance's copy laid over it).
 */
let regularCardHeight = 2 * CARD_PADDING + 2 * CARD_BORDER + 42 + 4 + 76;
/** The panel the preview sits on, around the header and the banner. */
const PANEL_PADDING = 16;
/**
 * The panel's colour: light grey, except behind the light (Soft) banner on the dark page, where
 * it's a lighter charcoal.
 */
const PANEL = {
  grey: { fill: '#EBEDE8', ink: '#22302A', soft: '#5A6760' },
  // On the dark page: lighter than the page, still deep enough for white text.
  charcoal: { fill: '#4B5450', ink: '#FFFFFF', soft: '#FFFFFFEB' },
};

export function ActivityBannerPreview({
  presets,
  design,
  showCall = false,
  showText = false,
  toBottom = false,
  width,
  highlightId,
  mini = false,
  bare = false,
  heading = 'Lock Screen banner preview',
  subheading = 'Drag the icons to reorder them',
  onReorder,
  onAppearance,
  onDragChange = () => {},
}: {
  presets: Preset[];
  design: Preferences['lockScreenStyle'];
  /** The call button beside the banner's title, as in Appearance → Call button. */
  showCall?: boolean;
  /** The message button beside it, as in Appearance → Message button. */
  showText?: boolean;
  /**
   * The last thing on the screen: the panel runs down past the home indicator, its banner kept
   * clear of it.
   */
  toBottom?: boolean;
  /**
   * The preview's width, when it's known before layout (Appearance's copy over Home's preview).
   * The icons then start in their final places instead of settling into them.
   */
  width?: number;
  /** This check-in's tile is highlighted, as when you're heading home. */
  highlightId?: string;
  /** The mini banner: one row, smaller tiles, no labels and no "Check in with" line. */
  mini?: boolean;
  /** Just the banner and its heading, without the panel around them: for inside a form. */
  bare?: boolean;
  heading?: string;
  subheading?: string;
  /** Without it, the icons stay put: a picture of the banner, not a way to reorder it. */
  onReorder?: (ids: string[]) => void;
  /** Without it, there's no Appearance button. */
  onAppearance?: () => void;
  onDragChange?: (dragging: boolean) => void;
}) {
  const { people, prefs, isDark, colors } = useApp();
  const insets = useSafeAreaInsets();
  // As on the Lock Screen: who the check-in goes to, when there's someone to name.
  const person = people.find((c) => c.id === prefs.defaultRecipient)?.name.trim();
  const glass = design === 'glass';
  const panel = isDark && !glass ? PANEL.charcoal : PANEL.grey;
  // The panel's size, so its gradient is drawn to fit exactly ("100%" doesn't fill it on iOS).
  const [panelSize, setPanelSize] = useState({ width: 0, height: 0 });
  const muted = glass ? '#ADBFB1' : '#68766D';
  const [items, setItems] = useState(presets);
  // The icon row sits inside the banner card's border and padding.
  // Known up front when the preview's width is (Appearance's copy), so the icons start in place.
  const rounds = (showText ? 1 : 0) + (showCall ? 1 : 0);
  const roundRoom = rounds ? 8 + rounds * ROUND.size + (rounds - 1) * MINI.buttonGap : 0;
  const [rowWidth, setRowWidth] = useState(
    width
      ? mini
        ? width - 2 * (PANEL_PADDING + CARD_BORDER + MINI.padding) - MINI.logo - 8 - roundRoom
        : width - 2 * (PANEL_PADDING + CARD_BORDER + CARD_PADDING)
      : 0,
  );
  const [miniCardHeight, setMiniCardHeight] = useState(
    2 * MINI.padding + 2 * CARD_BORDER + MINI.slot,
  );
  const itemsRef = useRef(items);
  const draggingRef = useRef(false);
  const pendingReset = useRef(false);
  const active = useSharedValue(-1);
  const activeId = useSharedValue('');
  const target = useSharedValue(-1);
  const dragOrder = useSharedValue<string[]>([]);
  const heldX = useSharedValue(0);
  useEffect(() => {
    if (draggingRef.current) return;
    itemsRef.current = presets;
    setItems(presets);
  }, [presets]);
  const gap = glass ? 5 : 7;
  // A highlighted first tile stands apart: a hairline after it, with a gap on either side.
  const divided = items.length > 1 && items[0].id === highlightId;
  const dividerRoom = divided ? gap + DIVIDER_WIDTH : 0;
  const slotWidth =
    rowWidth && items.length
      ? (rowWidth - gap * (items.length - 1) - dividerRoom) / items.length
      : 60;
  const startDrag = () => {
    draggingRef.current = true;
    onDragChange(true);
  };
  const resetDrag = React.useCallback(() => {
    scheduleOnUI(() => {
      'worklet';
      active.set(-1);
      activeId.set('');
      target.set(-1);
      dragOrder.set([]);
      heldX.set(0);
    });
    draggingRef.current = false;
    onDragChange(false);
  }, [active, activeId, dragOrder, heldX, onDragChange, target]);
  useLayoutEffect(() => {
    if (!pendingReset.current) return;
    pendingReset.current = false;
    // React commits the new order before the UI-thread gesture state is cleared. Waiting two
    // frames prevents the held tile from seeing its old index during that handoff.
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(resetDrag);
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame) cancelAnimationFrame(secondFrame);
    };
  }, [items, resetDrag]);
  const finishDrag = (from: number, to: number) => {
    if (from >= 0 && from !== to) {
      const next = [...itemsRef.current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      itemsRef.current = next;
      pendingReset.current = true;
      setItems(next);
      onReorder?.(next.map((preset) => preset.id));
      return;
    }
    resetDrag();
  };
  // The message and call buttons, as on the Lock Screen.
  const roundButtons = (
    <>
      {showText && (
        <View
          accessibilityLabel="Message button"
          style={{
            width: ROUND.size,
            height: ROUND.size,
            borderRadius: ROUND.size / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: glass ? '#287B5ACC' : '#E4F0E8',
          }}
        >
          <MessageCircle
            size={ROUND.icon}
            color={glass ? '#EAF2E7' : '#287B5A'}
            fill={glass ? '#EAF2E7' : '#287B5A'}
          />
        </View>
      )}
      {showCall && (
        <View
          accessibilityLabel="Call button"
          style={{
            width: ROUND.size,
            height: ROUND.size,
            borderRadius: ROUND.size / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: glass ? '#287B5ACC' : '#E4F0E8',
          }}
        >
          <Phone
            size={ROUND.icon}
            color={glass ? '#EAF2E7' : '#287B5A'}
            fill={glass ? '#EAF2E7' : '#287B5A'}
          />
        </View>
      )}
    </>
  );
  // Your check-ins, in the banner's order (drag to reorder on Home).
  const tilesRow = (
    <View
      onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
      style={{
        position: 'relative',
        height: mini ? MINI.slot : 76,
        flex: mini ? 1 : undefined,
      }}
    >
      {divided && (
        <View
          style={{
            position: 'absolute',
            left: slotWidth + gap,
            top: mini ? 6 : 8,
            width: DIVIDER_WIDTH,
            height: mini ? MINI.slot - 12 : 60,
            backgroundColor: glass ? '#FFFFFF33' : '#29403626',
          }}
        />
      )}
      {items.map((preset, index) => (
        <DraggableIcon
          key={preset.id}
          preset={preset}
          index={index}
          count={items.length}
          slotWidth={slotWidth}
          gap={gap}
          glass={glass}
          labels={!mini}
          tileHeight={mini ? MINI.tile : 58}
          slotHeight={mini ? MINI.slot : 76}
          highlight={preset.id === highlightId}
          draggable={!!onReorder}
          offset={index > 0 ? dividerRoom : 0}
          active={active}
          activeId={activeId}
          target={target}
          dragOrder={dragOrder}
          heldX={heldX}
          orderIds={items.map((item) => item.id)}
          onStart={startDrag}
          onDrop={finishDrag}
        />
      ))}
    </View>
  );
  return (
    <View
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setPanelSize((s) => (s.width === w && s.height === h ? s : { width: w, height: h }));
      }}
      style={{
        marginTop: bare ? 4 : 20,
        padding: bare ? 0 : PANEL_PADDING,
        paddingTop: bare ? 0 : PANEL_PADDING - 2,
        paddingBottom: bare ? 0 : PANEL_PADDING + (toBottom ? insets.bottom : 0),
        // Square: it runs edge to edge across the screen. The grey panel fades into the app's
        // background at the bottom (PanelFill); the charcoal one stays flat.
        backgroundColor: bare || panel === PANEL.grey ? undefined : panel.fill,
        // Clips the gradient, drawn a little past the panel's edges. Bare, there's none, and the
        // banner's shadow shows in full.
        overflow: bare ? 'visible' : 'hidden',
      }}
    >
      {!bare && panel === PANEL.grey && (
        <PanelFill top={panel.fill} bottom={colors.background} {...panelSize} />
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <Txt weight="rounded" style={{ fontSize: 17, color: bare ? colors.text : panel.ink }}>
            {heading}
          </Txt>
          {!!subheading && (
            <Txt style={{ fontSize: 12, color: bare ? colors.muted : panel.soft }}>
              {subheading}
            </Txt>
          )}
        </View>
        {onAppearance && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open banner appearance"
            onPress={onAppearance}
            hitSlop={6}
            style={({ pressed }) => ({ padding: 8, opacity: pressed ? 0.6 : 1 })}
          >
            <Palette size={24} color={panel.ink} />
          </Pressable>
        )}
      </View>
      <View
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (mini) setMiniCardHeight(h);
          else regularCardHeight = h;
        }}
        style={{
          marginTop: 10,
          borderRadius: 28,
          padding: mini ? MINI.padding : CARD_PADDING,
          // Tight under the header: the icon row has a little room of its own above the tiles.
          gap: 4,
          backgroundColor: glass ? '#101A16' : '#FCFCF8',
          borderWidth: CARD_BORDER,
          borderColor: glass ? '#34483C' : '#E8EBE4',
          shadowColor: '#000',
          shadowOpacity: 0.1,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 5 },
        }}
      >
        {mini ? (
          // One row: the mark, your check-ins (no labels), and the round buttons.
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <BrandMark size={MINI.logo} />
            {tilesRow}
            {/* The two buttons close together. */}
            <View style={{ flexDirection: 'row', gap: MINI.buttonGap }}>{roundButtons}</View>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {/* As on the Lock Screen: the logo and name, with the line under it starting where
                  the name starts and tucked up under it. */}
              <View style={{ flex: 1 }}>
                <Wordmark height={30} onDark={glass} />
                {/* Three dots stand in until someone is added. */}
                <Txt
                  numberOfLines={1}
                  style={{
                    color: muted,
                    fontSize: 12,
                    lineHeight: 16,
                    marginTop: -4,
                    marginLeft: 30 * WORDMARK.nameStart,
                  }}
                >
                  Check in with {person || NAME_BLANK}
                </Txt>
              </View>
              {roundButtons}
            </View>
            {tilesRow}
          </>
        )}
      </View>
      {/* Mini keeps the regular banner's room, so the preview's top stays put. */}
      {mini && <View style={{ height: Math.max(0, regularCardHeight - miniCardHeight) }} />}
    </View>
  );
}

/** The grey panel's background: its grey at the top, fading into the app's background. */
function PanelFill({
  top,
  bottom,
  width,
  height,
}: {
  top: string;
  bottom: string;
  width: number;
  height: number;
}) {
  // Unique per panel: Appearance draws a second one over Home's, and web shares gradient ids.
  const id = `preview-panel-${useId().replace(/:/g, '')}`;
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
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={top} />
          <Stop offset="1" stopColor={bottom} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={w} height={h} fill={`url(#${id})`} />
    </Svg>
  );
}
