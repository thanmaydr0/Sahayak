import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CaseCard } from '@/components/CaseCard';
import { FadeSlideIn, ScalePressable, SkeletonCard } from '@/components/ui/Motion';
import { cardShadow, radii } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { CitizenCase, listCases } from '@/lib/cases';

export default function CasesScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const [cases, setCases] = useState<CitizenCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    listCases()
      .then((items) => { if (active) { setCases(items); setError(''); } })
      .catch(() => { if (active) setError('Your cases could not be loaded. Check your connection and try again.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []));

  const activeCount = cases.filter((c) => c.status === 'active' || c.status === 'waiting').length;
  const resolvedCount = cases.filter((c) => c.status === 'resolved').length;

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <FadeSlideIn delay={0}>
          <View style={styles.headingRow}>
            <View style={styles.headingCopy}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>YOUR WORKSPACE</Text>
              <Text style={[styles.title, { color: colors.ink }]}>Cases</Text>
              <Text style={[styles.subtitle, { color: colors.muted }]}>
                Save issues, action plans, and timeline milestones.
              </Text>
            </View>
            <ScalePressable
              accessibilityLabel="Create new case"
              onPress={() => router.push('/cases/new')}
              pressScale={0.92}
              style={[styles.addButton, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.addText, { color: colors.onPrimary }]}>＋</Text>
            </ScalePressable>
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={55}>
          <View style={styles.metricsRow}>
            <View style={[styles.metricTile, { backgroundColor: colors.surface, borderColor: colors.line }]}>
              <Text style={[styles.metricNum, { color: colors.ink }]}>{activeCount}</Text>
              <Text style={[styles.metricLabel, { color: colors.muted }]}>In progress</Text>
            </View>
            <View style={[styles.metricTile, { backgroundColor: colors.surface, borderColor: colors.line }]}>
              <Text style={[styles.metricNum, { color: colors.primary }]}>{resolvedCount}</Text>
              <Text style={[styles.metricLabel, { color: colors.muted }]}>Resolved</Text>
            </View>
            <ScalePressable
              containerStyle={styles.metricAskFlex}
              onPress={() => router.push('/(tabs)/assistant')}
              style={[
                styles.metricTile,
                { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
              ]}
            >
              <Text style={[styles.askMiniTitle, { color: colors.primary }]}>Ask AI ✳</Text>
              <Text style={[styles.askMiniSub, { color: colors.primary }]}>Build a plan →</Text>
            </ScalePressable>
          </View>
        </FadeSlideIn>

        {loading ? (
          <>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </>
        ) : null}

        {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        {!loading && !error && cases.length === 0 ? (
          <FadeSlideIn delay={90}>
            <View
              style={[
                styles.emptyCard,
                cardShadow(colors, isDark),
                { backgroundColor: colors.surface, borderColor: colors.line },
              ]}
            >
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>No cases yet</Text>
              <Text style={[styles.emptyBody, { color: colors.muted }]}>
                Create a case to save notes, portal actions, and your progress timeline in one place.
              </Text>
              <ScalePressable
                onPress={() => router.push('/cases/new')}
                style={[styles.createButton, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.createText, { color: colors.onPrimary }]}>Create a case</Text>
              </ScalePressable>
            </View>
          </FadeSlideIn>
        ) : null}

        {!loading && !error
          ? cases.map((item, idx) => (
              <FadeSlideIn key={item.id} delay={80 + Math.min(idx, 6) * 45}>
                <CaseCard
                  item={item}
                  onPress={() => router.push({ pathname: '/cases/[id]', params: { id: item.id } })}
                />
              </FadeSlideIn>
            ))
          : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 42 },
  headingRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  headingCopy: { flex: 1, paddingRight: 10 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginTop: 4 },
  subtitle: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  addButton: { alignItems: 'center', borderRadius: 15, height: 44, justifyContent: 'center', width: 44 },
  addText: { fontSize: 24, fontWeight: '700', lineHeight: 27 },
  metricsRow: { flexDirection: 'row', gap: 9, marginBottom: 18 },
  metricTile: { borderRadius: 16, borderWidth: 1, flex: 1, paddingHorizontal: 12, paddingVertical: 11 },
  metricAskFlex: { flex: 1.35 },
  metricNum: { fontSize: 20, fontWeight: '800' },
  metricLabel: { fontSize: 10, fontWeight: '700', marginTop: 2 },
  askMiniTitle: { fontSize: 13, fontWeight: '800' },
  askMiniSub: { fontSize: 11, fontWeight: '700', marginTop: 4 },
  error: { fontSize: 13, lineHeight: 19 },
  emptyCard: { alignItems: 'center', borderRadius: radii.card, borderWidth: 1, padding: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptyBody: { fontSize: 12, lineHeight: 18, marginTop: 8, textAlign: 'center' },
  createButton: { borderRadius: 13, marginTop: 18, paddingHorizontal: 20, paddingVertical: 12 },
  createText: { fontSize: 13, fontWeight: '800' },
});
