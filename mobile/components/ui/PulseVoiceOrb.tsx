import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/contexts/ThemeContext';

export type VoiceOrbState = 'idle' | 'listening' | 'recording' | 'speaking' | 'thinking';

export function PulseVoiceOrb({
  state,
  size = 64,
}: {
  state: VoiceOrbState;
  size?: number;
}) {
  const { colors } = useTheme();
  const ring1 = useSharedValue(0);
  const ring2 = useSharedValue(0);
  const bar1 = useSharedValue(0.35);
  const bar2 = useSharedValue(0.75);
  const bar3 = useSharedValue(0.45);
  const bar4 = useSharedValue(0.8);
  const bar5 = useSharedValue(0.38);

  useEffect(() => {
    cancelAnimation(ring1);
    cancelAnimation(ring2);
    cancelAnimation(bar1);
    cancelAnimation(bar2);
    cancelAnimation(bar3);
    cancelAnimation(bar4);
    cancelAnimation(bar5);

    if (state === 'idle') {
      ring1.value = withTiming(0.15, { duration: 400 });
      ring2.value = withTiming(0, { duration: 400 });
      bar1.value = withTiming(0.28, { duration: 300 });
      bar2.value = withTiming(0.55, { duration: 300 });
      bar3.value = withTiming(0.8, { duration: 300 });
      bar4.value = withTiming(0.55, { duration: 300 });
      bar5.value = withTiming(0.28, { duration: 300 });
      return;
    }

    const ringDur = state === 'recording' ? 1100 : state === 'speaking' ? 1300 : 1800;
    ring1.value = 0;
    ring2.value = 0;
    ring1.value = withRepeat(withTiming(1, { duration: ringDur, easing: Easing.out(Easing.quad) }), -1, false);
    ring2.value = withDelay(
      ringDur / 2,
      withRepeat(withTiming(1, { duration: ringDur, easing: Easing.out(Easing.quad) }), -1, false),
    );

    const speed = state === 'speaking' ? 230 : state === 'recording' ? 180 : state === 'thinking' ? 290 : 420;
    const minH = state === 'listening' ? 0.25 : 0.28;
    const maxH = state === 'listening' ? 0.65 : 1;

    const animateBar = (sv: typeof bar1, offsetDelay: number, peak: number) => {
      sv.value = withDelay(
        offsetDelay,
        withRepeat(
          withSequence(
            withTiming(peak, { duration: speed, easing: Easing.inOut(Easing.ease) }),
            withTiming(minH, { duration: speed, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          false,
        ),
      );
    };

    animateBar(bar1, 0, maxH * 0.72);
    animateBar(bar2, 70, maxH * 0.94);
    animateBar(bar3, 140, maxH);
    animateBar(bar4, 90, maxH * 0.88);
    animateBar(bar5, 25, maxH * 0.66);

    return () => {
      cancelAnimation(ring1);
      cancelAnimation(ring2);
      cancelAnimation(bar1);
      cancelAnimation(bar2);
      cancelAnimation(bar3);
      cancelAnimation(bar4);
      cancelAnimation(bar5);
    };
  }, [bar1, bar2, bar3, bar4, bar5, ring1, ring2, state]);

  const coreBg = state === 'speaking'
    ? colors.accent
    : state === 'thinking'
      ? colors.primaryBright
      : state === 'idle'
        ? colors.surfaceMuted
        : colors.primary;

  const haloColor = state === 'speaking' ? colors.accent : colors.primary;
  const barColor = state === 'speaking'
    ? colors.accentInk
    : state === 'idle'
      ? colors.primary
      : colors.onPrimary;

  const ring1Style = useAnimatedStyle(() => ({
    opacity: state === 'idle' ? 0 : (1 - ring1.value) * 0.42,
    transform: [{ scale: 1 + ring1.value * 0.55 }],
  }));

  const ring2Style = useAnimatedStyle(() => ({
    opacity: state === 'idle' ? 0 : (1 - ring2.value) * 0.34,
    transform: [{ scale: 1 + ring2.value * 0.55 }],
  }));

  const barMaxPx = Math.max(14, Math.round(size * 0.44));
  const b1Style = useAnimatedStyle(() => ({ height: Math.max(4, bar1.value * barMaxPx) }));
  const b2Style = useAnimatedStyle(() => ({ height: Math.max(4, bar2.value * barMaxPx) }));
  const b3Style = useAnimatedStyle(() => ({ height: Math.max(4, bar3.value * barMaxPx) }));
  const b4Style = useAnimatedStyle(() => ({ height: Math.max(4, bar4.value * barMaxPx) }));
  const b5Style = useAnimatedStyle(() => ({ height: Math.max(4, bar5.value * barMaxPx) }));

  const barWidth = size >= 54 ? 3.5 : 2.5;
  const barGap = size >= 54 ? 4 : 2.5;

  return (
    <View style={[styles.wrap, { height: size, width: size }]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.halo,
          { backgroundColor: haloColor, borderRadius: size, height: size, width: size },
          ring1Style,
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.halo,
          { backgroundColor: haloColor, borderRadius: size, height: size, width: size },
          ring2Style,
        ]}
      />
      <View
        style={[
          styles.core,
          {
            backgroundColor: coreBg,
            borderColor: state === 'idle' ? colors.line : 'transparent',
            borderRadius: size / 2,
            borderWidth: state === 'idle' ? 1 : 0,
            height: size,
            width: size,
          },
        ]}
      >
        <View style={[styles.eqRow, { gap: barGap }]}>
          <Animated.View style={[styles.bar, { backgroundColor: barColor, width: barWidth }, b1Style]} />
          <Animated.View style={[styles.bar, { backgroundColor: barColor, width: barWidth }, b2Style]} />
          <Animated.View style={[styles.bar, { backgroundColor: barColor, width: barWidth }, b3Style]} />
          {size >= 44 ? (
            <>
              <Animated.View style={[styles.bar, { backgroundColor: barColor, width: barWidth }, b4Style]} />
              <Animated.View style={[styles.bar, { backgroundColor: barColor, width: barWidth }, b5Style]} />
            </>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute' },
  core: { alignItems: 'center', justifyContent: 'center' },
  eqRow: { alignItems: 'center', flexDirection: 'row' },
  bar: { borderRadius: 4 },
});
