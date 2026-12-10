import { Redirect, Tabs, router } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ColorValue } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { ScalePressable } from '@/components/ui/Motion';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { getScholarshipProfile } from '@/lib/scholarships';

type CustomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const LEFT_TAB_NAMES = ['index', 'scholarships'] as const;
const RIGHT_TAB_NAMES = ['cases', 'profile'] as const;

function TabGlyph({ color, symbol }: { color: ColorValue; symbol: string }) {
  return <Text style={[styles.glyph, { color }]}>{symbol}</Text>;
}

function SpeakDockPop({ focused, onPress }: { focused: boolean; onPress: () => void }) {
  const { colors, isDark } = useTheme();
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1900, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 1900, easing: Easing.in(Easing.quad) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(pulse);
  }, [pulse]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.24 - pulse.value * 0.14,
    transform: [{ scale: 1 + pulse.value * 0.14 }],
  }));

  return (
    <View style={styles.speakSlot}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.speakHalo,
          { backgroundColor: focused ? colors.accent : colors.primary },
          haloStyle,
        ]}
      />
      <ScalePressable
        accessibilityLabel="Speak with Sahayak personal voice counselor"
        accessibilityRole="button"
        accessibilityState={focused ? { selected: true } : {}}
        onPress={onPress}
        pressScale={0.93}
        style={[
          styles.speakPopButton,
          cardShadow(colors, isDark),
          {
            backgroundColor: focused ? colors.primaryDark : colors.primary,
            borderColor: focused ? colors.accent : colors.surface,
          },
        ]}
      >
        <View style={styles.speakWaveRow}>
          <View style={[styles.speakWaveBar, styles.speakWaveShort, { backgroundColor: colors.onPrimary }]} />
          <View style={[styles.speakWaveBar, styles.speakWaveTall, { backgroundColor: colors.onPrimary }]} />
          <View style={[styles.speakWaveBar, styles.speakWaveMedium, { backgroundColor: colors.onPrimary }]} />
        </View>
        <Text style={[styles.speakLabel, { color: colors.onPrimary }]}>Speak</Text>
      </ScalePressable>
    </View>
  );
}

function CustomTabBar({ state, descriptors, emitter, navigateToTab, insets }: CustomTabBarProps) {
  const { colors } = useTheme();
  const bottomInset = Math.max(insets.bottom, 8);

  const renderTab = (name: string) => {
    const routeIndex = state.routes.findIndex((route) => route.name === name);
    if (routeIndex === -1) return null;

    const route = state.routes[routeIndex];
    const options = descriptors[route.key]?.options;
    const isFocused = state.index === routeIndex;
    const color = isFocused ? colors.primary : colors.muted;
    const label = typeof options?.title === 'string' ? options.title : route.name;

    const handlePress = () => {
      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!isFocused && !event.defaultPrevented) {
        navigateToTab(route.key);
      }
    };

    const handleLongPress = () => {
      emitter.emit({
        type: 'tabLongPress',
        target: route.key,
      });
    };

    return (
      <Pressable
        key={route.key}
        accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
        accessibilityRole="button"
        accessibilityState={isFocused ? { selected: true } : {}}
        onLongPress={handleLongPress}
        onPress={handlePress}
        style={({ pressed }) => [styles.tabItem, pressed && styles.pressed]}
      >
        <View
          style={[
            styles.tabPill,
            isFocused && { backgroundColor: colors.primarySoft },
          ]}
        >
          {options?.tabBarIcon ? options.tabBarIcon({ focused: isFocused, color, size: 20 }) : null}
        </View>
        <Text numberOfLines={1} style={[styles.label, { color }, isFocused && styles.labelActive]}>
          {label}
        </Text>
      </Pressable>
    );
  };

  const voiceRoute = state.routes.find((route) => route.name === 'voice');
  const isVoiceFocused = Boolean(voiceRoute && state.routes[state.index]?.key === voiceRoute.key);

  return (
    <View style={[styles.barWrapper, { backgroundColor: colors.background }]}>
      <View
        pointerEvents="none"
        style={[
          styles.barSurface,
          { backgroundColor: colors.surface, borderTopColor: colors.line },
        ]}
      />
      <View style={[styles.barRow, { paddingBottom: bottomInset }]}>
        {LEFT_TAB_NAMES.map(renderTab)}
        <SpeakDockPop
          focused={isVoiceFocused}
          onPress={() => {
            if (voiceRoute) navigateToTab(voiceRoute.key);
            else router.push('/(tabs)/voice');
          }}
        />
        {RIGHT_TAB_NAMES.map(renderTab)}
      </View>
    </View>
  );
}

export default function TabLayout() {
  const { session, isLoading } = useAuth();
  const { colors } = useTheme();
  const [profileResult, setProfileResult] = useState<{ userId: string; hasProfile: boolean } | null>(null);
  const userId = session?.user.id;

  useEffect(() => {
    let active = true;
    if (!userId) return () => { active = false; };
    getScholarshipProfile(userId)
      .then((profile) => { if (active) setProfileResult({ userId, hasProfile: Boolean(profile) }); })
      .catch(() => { if (active) setProfileResult({ userId, hasProfile: false }); });
    return () => { active = false; };
  }, [userId]);

  if (isLoading) return null;
  if (!session) return <Redirect href="/sign-in" />;
  if (!profileResult || profileResult.userId !== session.user.id) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }
  if (!profileResult.hasProfile) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <TabGlyph color={color} symbol="⌂" /> }} />
      <Tabs.Screen name="scholarships" options={{ title: 'Explore', tabBarIcon: ({ color }) => <TabGlyph color={color} symbol="◇" /> }} />
      <Tabs.Screen name="voice" options={{ title: 'Speak' }} />
      <Tabs.Screen name="cases" options={{ title: 'Cases', tabBarIcon: ({ color }) => <TabGlyph color={color} symbol="▤" /> }} />
      <Tabs.Screen name="assistant" options={{ title: 'Ask', tabBarIcon: ({ color }) => <TabGlyph color={color} symbol="✳" /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color }) => <TabGlyph color={color} symbol="◉" /> }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  barWrapper: { position: 'relative' },
  barSurface: {
    borderTopWidth: 1,
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 15,
  },
  barRow: { alignItems: 'flex-end', flexDirection: 'row', paddingHorizontal: 6 },
  tabItem: { alignItems: 'center', flex: 1, gap: 2, justifyContent: 'center', paddingTop: 20 },
  tabPill: { alignItems: 'center', borderRadius: 12, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 2 },
  speakSlot: { alignItems: 'center', flex: 1.2, justifyContent: 'flex-end', paddingBottom: 3, position: 'relative' },
  speakHalo: {
    borderRadius: radii.pill,
    height: 48,
    position: 'absolute',
    width: 106,
  },
  speakPopButton: {
    alignItems: 'center',
    borderRadius: radii.pill,
    borderWidth: 3,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  speakWaveRow: { alignItems: 'center', flexDirection: 'row', gap: 2.5, height: 16 },
  speakWaveBar: { borderRadius: 2, width: 2.5 },
  speakWaveShort: { height: 7 },
  speakWaveMedium: { height: 11 },
  speakWaveTall: { height: 15 },
  speakLabel: { fontSize: 13, fontWeight: '800', letterSpacing: 0.2 },
  loading: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  label: { fontSize: 10, fontWeight: '600' },
  labelActive: { fontWeight: '800' },
  glyph: { fontSize: 19, fontWeight: '700', height: 22, textAlign: 'center', width: 24 },
  pressed: { opacity: 0.72 },
});
