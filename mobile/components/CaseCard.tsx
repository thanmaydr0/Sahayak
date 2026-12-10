import { StyleSheet, Text, View } from 'react-native';

import { ScalePressable } from '@/components/ui/Motion';
import { cardShadow, radii } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import type { CitizenCase } from '@/lib/cases';

const statusLabels: Record<CitizenCase['status'], string> = {
  draft: 'Draft',
  active: 'In progress',
  waiting: 'Waiting',
  resolved: 'Resolved',
  closed: 'Closed',
};

const domainLabels: Record<CitizenCase['domain'], string> = {
  scheme: 'Scheme or benefit',
  rights: 'Rights',
  public_service: 'Public service',
  grievance: 'Grievance',
  other: 'Other',
};

export function CaseCard({ item, onPress }: { item: CitizenCase; onPress: () => void }) {
  const { colors, isDark } = useTheme();

  const statusTone = item.status === 'resolved' || item.status === 'active'
    ? { bg: colors.primarySoft, fg: colors.primary }
    : item.status === 'waiting' || item.status === 'draft'
      ? { bg: colors.warningSoft, fg: colors.warning }
      : { bg: colors.surfaceMuted, fg: colors.muted };

  return (
    <ScalePressable
      accessibilityRole="button"
      onPress={onPress}
      pressScale={0.975}
      style={[
        styles.card,
        cardShadow(colors, isDark),
        { backgroundColor: colors.surface, borderColor: colors.line },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.domainWrap}>
          <View style={[styles.domainDot, { backgroundColor: colors.primary }]} />
          <Text style={[styles.domain, { color: colors.muted }]}>{domainLabels[item.domain]}</Text>
        </View>
        <View style={[styles.status, { backgroundColor: statusTone.bg }]}>
          <Text style={[styles.statusText, { color: statusTone.fg }]}>{statusLabels[item.status]}</Text>
        </View>
      </View>

      <Text style={[styles.title, { color: colors.ink }]}>{item.title}</Text>
      {item.summary ? (
        <Text numberOfLines={2} style={[styles.summary, { color: colors.muted }]}>
          {item.summary}
        </Text>
      ) : null}

      <View style={[styles.footerRow, { borderTopColor: colors.line }]}>
        <Text style={[styles.date, { color: colors.muted }]}>
          Updated {new Date(item.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
        </Text>
        <Text style={[styles.chevron, { color: colors.primary }]}>Open workspace ›</Text>
      </View>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.card,
    borderWidth: 1,
    marginBottom: 12,
    padding: 17,
  },
  topRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  domainWrap: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  domainDot: { borderRadius: 3, height: 6, width: 6 },
  domain: { fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
  status: { borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 5 },
  statusText: { fontSize: 10, fontWeight: '800' },
  title: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2, lineHeight: 22, marginTop: 12 },
  summary: { fontSize: 12, lineHeight: 18, marginTop: 6 },
  footerRow: {
    alignItems: 'center',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 10,
  },
  date: { fontSize: 11, fontWeight: '600' },
  chevron: { fontSize: 11, fontWeight: '800' },
});
