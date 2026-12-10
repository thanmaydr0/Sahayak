import { useEffect, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { radii } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';

export function FadeSlideIn({
  children,
  delay = 0,
  distance = 14,
  style,
}: {
  children: ReactNode;
  delay?: number;
  distance?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(distance);

  useEffect(() => {
    const clampedDelay = Math.min(delay, 320);
    opacity.value = withDelay(
      clampedDelay,
      withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) }),
    );
    translateY.value = withDelay(
      clampedDelay,
      withSpring(0, { damping: 19, stiffness: 195, mass: 0.9 }),
    );
  }, [delay, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
}

export function ScalePressable({
  children,
  onPress,
  onLongPress,
  disabled,
  pressScale = 0.965,
  style,
  containerStyle,
  accessibilityLabel,
  accessibilityRole,
  accessibilityState,
}: {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  pressScale?: number;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
}) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onLongPress={onLongPress}
      onPress={onPress}
      onPressIn={() => {
        if (!disabled) {
          scale.set(withSpring(pressScale, { damping: 16, stiffness: 320, mass: 0.7 }));
        }
      }}
      onPressOut={() => {
        scale.set(withSpring(1, { damping: 15, stiffness: 260, mass: 0.8 }));
      }}
      style={containerStyle}
    >
      <Animated.View style={[animStyle, style, disabled && motionStyles.disabled]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

export function HeroGlowBackdrop() {
  const { colors } = useTheme();
  const driftA = useSharedValue(0);
  const driftB = useSharedValue(0);

  useEffect(() => {
    driftA.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 4200, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 4200, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    driftB.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 5400, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 5400, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(driftA);
      cancelAnimation(driftB);
    };
  }, [driftA, driftB]);

  const orbAStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: driftA.value * 14 - 7 },
      { translateY: driftA.value * -10 + 5 },
      { scale: 1 + driftA.value * 0.08 },
    ],
  }));

  const orbBStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: driftB.value * -12 + 6 },
      { translateY: driftB.value * 10 - 5 },
      { scale: 1 + driftB.value * 0.06 },
    ],
  }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[motionStyles.glowOrbA, { backgroundColor: colors.heroGlowA }, orbAStyle]} />
      <Animated.View style={[motionStyles.glowOrbB, { backgroundColor: colors.heroGlowB }, orbBStyle]} />
    </View>
  );
}

export function AnimatedProgressBar({
  progress,
  height = 5,
  trackColor,
  fillColor,
}: {
  progress: number;
  height?: number;
  trackColor?: string;
  fillColor?: string;
}) {
  const { colors } = useTheme();
  const ratio = useSharedValue(Math.max(0, Math.min(1, progress)));

  useEffect(() => {
    ratio.value = withTiming(Math.max(0, Math.min(1, progress)), {
      duration: 340,
      easing: Easing.out(Easing.cubic),
    });
  }, [progress, ratio]);

  const barStyle = useAnimatedStyle(() => ({
    width: `${Math.round(ratio.value * 100)}%`,
  }));

  return (
    <View
      style={[
        motionStyles.progressTrack,
        { backgroundColor: trackColor ?? colors.line, borderRadius: height, height },
      ]}
    >
      <Animated.View
        style={[
          motionStyles.progressFill,
          { backgroundColor: fillColor ?? colors.primary, borderRadius: height },
          barStyle,
        ]}
      />
    </View>
  );
}

export function ShimmerBlock({
  height = 14,
  width = '100%',
  borderRadius = 10,
  style,
}: {
  height?: number;
  width?: number | `${number}%`;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const pulse = useSharedValue(0.45);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 760, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.45, { duration: 760, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(pulse);
  }, [pulse]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  return (
    <Animated.View
      style={[
        {
          backgroundColor: colors.skeletonHighlight,
          borderRadius,
          height,
          width,
        },
        animStyle,
        style,
      ]}
    />
  );
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        motionStyles.skeletonCard,
        { backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      <View style={motionStyles.skeletonRow}>
        <ShimmerBlock borderRadius={999} height={22} width="42%" />
        <ShimmerBlock borderRadius={999} height={18} width="20%" />
      </View>
      <ShimmerBlock height={18} style={motionStyles.skeletonGap} width="84%" />
      {lines > 2 ? <ShimmerBlock height={13} style={motionStyles.skeletonGapSm} width="64%" /> : null}
      <ShimmerBlock height={36} style={motionStyles.skeletonGap} width="48%" />
    </View>
  );
}

const motionStyles = StyleSheet.create({
  disabled: { opacity: 0.48 },
  glowOrbA: {
    borderRadius: 999,
    height: 190,
    position: 'absolute',
    right: -46,
    top: -54,
    width: 190,
  },
  glowOrbB: {
    borderRadius: 999,
    bottom: -60,
    height: 160,
    left: -40,
    position: 'absolute',
    width: 160,
  },
  progressTrack: { overflow: 'hidden', width: '100%' },
  progressFill: { height: '100%' },
  skeletonCard: {
    borderRadius: radii.card,
    borderWidth: 1,
    marginBottom: 12,
    padding: 18,
  },
  skeletonRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  skeletonGap: { marginTop: 14 },
  skeletonGapSm: { marginTop: 8 },
});
