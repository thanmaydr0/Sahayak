import { StyleSheet, Text, View } from 'react-native';

import { ScalePressable } from '@/components/ui/Motion';
import { radii } from '@/constants/theme';
import { useTheme, type ThemePreference } from '@/contexts/ThemeContext';

export function ThemeTogglePill({ compact = false }: { compact?: boolean }) {
  const { colors, isDark, toggleTheme } = useTheme();

  return (
    <ScalePressable
      accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      accessibilityRole="button"
      onPress={toggleTheme}
      pressScale={0.93}
      style={[
        styles.pill,
        compact && styles.pillCompact,
        {
          backgroundColor: colors.surface,
          borderColor: colors.line,
        },
      ]}
    >
      <Text style={[styles.icon, { color: isDark ? colors.accent : colors.primary }]}>
        {isDark ? '☾' : '☀'}
      </Text>
      {!compact ? (
        <Text style={[styles.label, { color: colors.ink }]}>
          {isDark ? 'Dark' : 'Light'}
        </Text>
      ) : null}
    </ScalePressable>
  );
}

const MODE_OPTIONS: { id: ThemePreference; label: string; glyph: string }[] = [
  { id: 'system', label: 'System', glyph: '◐' },
  { id: 'light', label: 'Light', glyph: '☀' },
  { id: 'dark', label: 'Dark', glyph: '☾' },
];

export function ThemeModeSelector() {
  const { colors, mode, setMode } = useTheme();

  return (
    <View style={[styles.segTrack, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}>
      {MODE_OPTIONS.map((option) => {
        const active = mode === option.id;
        return (
          <ScalePressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            containerStyle={styles.segFlex}
            onPress={() => setMode(option.id)}
            pressScale={0.95}
            style={[
              styles.segItem,
              active && {
                backgroundColor: colors.surface,
                borderColor: colors.primaryBorder,
                borderWidth: 1,
              },
            ]}
          >
            <Text style={[styles.segGlyph, { color: active ? colors.primary : colors.muted }]}>
              {option.glyph}
            </Text>
            <Text style={[styles.segLabel, { color: active ? colors.ink : colors.muted }]}>
              {option.label}
            </Text>
          </ScalePressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignItems: 'center',
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    height: 36,
    paddingHorizontal: 11,
  },
  pillCompact: {
    justifyContent: 'center',
    paddingHorizontal: 0,
    width: 36,
  },
  icon: { fontSize: 15, fontWeight: '800' },
  label: { fontSize: 11, fontWeight: '800' },
  segTrack: {
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    padding: 4,
  },
  segFlex: { flex: 1 },
  segItem: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    gap: 5,
    justifyContent: 'center',
    paddingVertical: 9,
  },
  segGlyph: { fontSize: 13, fontWeight: '800' },
  segLabel: { fontSize: 12, fontWeight: '800' },
});
