import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedProgressBar, FadeSlideIn, ScalePressable, SkeletonCard } from '@/components/ui/Motion';
import { cardShadow, radii } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { AssistantSource } from '@/lib/assistant';
import {
  addCaseNote,
  CaseAction,
  CaseEvent,
  CaseStatus,
  CitizenCase,
  getCase,
  getCaseActions,
  getCaseEvents,
  getOfficialSources,
  setCaseActionStatus,
  updateCaseStatus,
} from '@/lib/cases';

const statuses: { value: CaseStatus; label: string }[] = [
  { value: 'active', label: 'In progress' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

const actorLabels: Record<CaseEvent['actor_kind'], string> = {
  user_confirmed: 'You confirmed',
  system_observed: 'System observed',
  assistant_generated: 'Assistant suggested',
};

export default function CaseDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, isDark } = useTheme();
  const caseId = Array.isArray(id) ? id[0] : id;
  const [item, setItem] = useState<CitizenCase | null>(null);
  const [events, setEvents] = useState<CaseEvent[]>([]);
  const [actions, setActions] = useState<CaseAction[]>([]);
  const [sources, setSources] = useState<AssistantSource[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!caseId) throw new Error('This case could not be found.');
    const [nextCase, nextEvents, nextActions] = await Promise.all([
      getCase(caseId),
      getCaseEvents(caseId),
      getCaseActions(caseId),
    ]);
    const nextSources = await getOfficialSources(nextCase.source_ids);
    setItem(nextCase);
    setEvents(nextEvents);
    setActions(nextActions);
    setSources(nextSources);
  }, [caseId]);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(refresh)
      .then(() => { if (active) setError(''); })
      .catch(() => { if (active) setError('This case could not be loaded. It may have been removed or offline.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  async function changeStatus(status: CaseStatus) {
    if (!item || item.status === status) return;
    setBusy(true);
    setError('');
    try {
      const updated = await updateCaseStatus(item, status);
      setItem(updated);
      setEvents(await getCaseEvents(item.id));
    } catch {
      setError('The case status could not be updated. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function saveNote() {
    if (!item || !note.trim()) return;
    setBusy(true);
    setError('');
    try {
      await addCaseNote(item, note.trim());
      setNote('');
      setEvents(await getCaseEvents(item.id));
    } catch {
      setError('The note could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleAction(action: CaseAction) {
    setBusy(true);
    setError('');
    try {
      const updated = await setCaseActionStatus(action.id, action.status !== 'completed');
      setActions((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
      setEvents(await getCaseEvents(updated.case_id));
    } catch {
      setError('That action could not be updated. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const currentSourceIds = new Set(sources.map((source) => source.source_id));
  const sourceLinkedPlanCurrent = !!item
    && (item.source_ids.length === 0 || item.source_ids.every((sourceId) => currentSourceIds.has(sourceId)));
  const completedActions = actions.filter((action) => action.status === 'completed').length;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.back}>
          <Text style={[styles.backText, { color: colors.primary }]}>← Back to cases</Text>
        </Pressable>

        {loading ? (
          <>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={4} />
          </>
        ) : null}

        {error && !item ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        {item ? (
          <>
            <FadeSlideIn delay={0}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>CASE WORKSPACE</Text>
              <Text style={[styles.title, { color: colors.ink }]}>{item.title}</Text>
              <Text style={[styles.created, { color: colors.muted }]}>
                Created {new Date(item.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                {item.state_code || item.district ? ` · ${[item.district, item.state_code].filter(Boolean).join(', ')}` : ''}
              </Text>
              {item.summary ? <Text style={[styles.summary, { color: colors.inkSecondary }]}>{item.summary}</Text> : null}
            </FadeSlideIn>

            <FadeSlideIn delay={55}>
              <View
                style={[
                  styles.section,
                  cardShadow(colors, isDark),
                  { backgroundColor: colors.surface, borderColor: colors.line },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: colors.ink }]}>Case status</Text>
                <View style={styles.statuses}>
                  {statuses.map((status) => {
                    const selected = item.status === status.value;
                    return (
                      <ScalePressable
                        key={status.value}
                        disabled={busy}
                        onPress={() => void changeStatus(status.value)}
                        pressScale={0.95}
                        style={[
                          styles.statusChip,
                          {
                            backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                            borderColor: selected ? colors.primary : colors.line,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusText,
                            { color: selected ? colors.primary : colors.muted },
                            selected && styles.statusTextSelected,
                          ]}
                        >
                          {status.label}
                        </Text>
                      </ScalePressable>
                    );
                  })}
                </View>
              </View>
            </FadeSlideIn>

            {actions.length ? (
              <FadeSlideIn delay={95}>
                <View
                  style={[
                    styles.section,
                    cardShadow(colors, isDark),
                    { backgroundColor: colors.surface, borderColor: colors.line },
                  ]}
                >
                  <View style={styles.timelineHead}>
                    <Text style={[styles.sectionTitle, { color: colors.ink }]}>Action plan</Text>
                    <Text style={[styles.eventCount, { color: colors.primary }]}>
                      {completedActions}/{actions.length} done
                    </Text>
                  </View>
                  <View style={styles.actionProgress}>
                    <AnimatedProgressBar height={5} progress={completedActions / actions.length} />
                  </View>

                  {!sourceLinkedPlanCurrent ? (
                    <Text style={[styles.staleNotice, { backgroundColor: colors.warningSoft, color: colors.warningText }]}>
                      The official source review is out of date. Recheck portal links before using these saved steps.
                    </Text>
                  ) : (
                    actions.map((action) => {
                      const done = action.status === 'completed';
                      return (
                        <View key={action.id} style={[styles.actionRow, { borderTopColor: colors.line }]}>
                          <ScalePressable
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: done, disabled: busy }}
                            disabled={busy}
                            onPress={() => void toggleAction(action)}
                            pressScale={0.9}
                            style={[
                              styles.actionCheck,
                              {
                                backgroundColor: done ? colors.primary : 'transparent',
                                borderColor: done ? colors.primary : colors.lineStrong,
                              },
                            ]}
                          >
                            <Text style={[styles.actionCheckText, { color: colors.onPrimary }]}>
                              {done ? '✓' : ''}
                            </Text>
                          </ScalePressable>
                          <View style={styles.actionCopy}>
                            <Text
                              style={[
                                styles.actionTitle,
                                { color: done ? colors.muted : colors.ink },
                                done && styles.actionTitleDone,
                              ]}
                            >
                              {action.title}
                            </Text>
                            <Text style={[styles.actionCondition, { color: colors.primary }]}>{action.condition}</Text>
                            <Text style={[styles.actionInstructions, { color: colors.muted }]}>
                              {action.instructions}
                            </Text>
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>
              </FadeSlideIn>
            ) : null}

            {sources.length ? (
              <FadeSlideIn delay={130}>
                <View
                  style={[
                    styles.section,
                    cardShadow(colors, isDark),
                    { backgroundColor: colors.surface, borderColor: colors.line },
                  ]}
                >
                  <Text style={[styles.sectionTitle, { color: colors.ink }]}>Official sources</Text>
                  {sources.map((source) => (
                    <ScalePressable
                      key={source.source_id}
                      onPress={() => void Linking.openURL(source.canonical_url)}
                      style={[styles.officialSource, { borderTopColor: colors.line }]}
                    >
                      <Text style={[styles.officialSourceTitle, { color: colors.primary }]}>{source.title} ↗</Text>
                      <Text style={[styles.sectionHint, { color: colors.muted }]}>
                        {source.authority} · reviewed {new Date(source.retrieved_at).toLocaleDateString()}
                      </Text>
                    </ScalePressable>
                  ))}
                </View>
              </FadeSlideIn>
            ) : null}

            <FadeSlideIn delay={160}>
              <View
                style={[
                  styles.section,
                  cardShadow(colors, isDark),
                  { backgroundColor: colors.surface, borderColor: colors.line },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: colors.ink }]}>Add a note</Text>
                <Text style={[styles.sectionHint, { color: colors.muted }]}>
                  Notes save directly to your timeline. Leave out passwords, OTPs, and ID numbers.
                </Text>
                <TextInput
                  maxLength={500}
                  multiline
                  onChangeText={setNote}
                  placeholder="What did you confirm or submit?"
                  placeholderTextColor={colors.muted}
                  style={[styles.noteInput, { backgroundColor: colors.inputBg, borderColor: colors.line, color: colors.ink }]}
                  textAlignVertical="top"
                  value={note}
                />
                <ScalePressable
                  disabled={busy || !note.trim()}
                  onPress={() => void saveNote()}
                  style={[styles.noteButton, { backgroundColor: colors.primarySoft }]}
                >
                  <Text style={[styles.noteButtonText, { color: colors.primary }]}>Add to timeline →</Text>
                </ScalePressable>
              </View>
            </FadeSlideIn>

            <FadeSlideIn delay={190}>
              <View
                style={[
                  styles.section,
                  cardShadow(colors, isDark),
                  { backgroundColor: colors.surface, borderColor: colors.line },
                ]}
              >
                <View style={styles.timelineHead}>
                  <Text style={[styles.sectionTitle, { color: colors.ink }]}>Timeline</Text>
                  <Text style={[styles.eventCount, { color: colors.muted }]}>
                    {events.length} {events.length === 1 ? 'event' : 'events'}
                  </Text>
                </View>
                {events.length ? (
                  events.map((event, index) => (
                    <View key={event.id} style={styles.eventRow}>
                      <View style={styles.eventRail}>
                        <View
                          style={[
                            styles.eventDot,
                            { backgroundColor: index === 0 ? colors.primary : colors.lineStrong },
                          ]}
                        />
                        {index < events.length - 1 ? (
                          <View style={[styles.eventLine, { backgroundColor: colors.line }]} />
                        ) : null}
                      </View>
                      <View style={styles.eventContent}>
                        <View style={styles.eventMeta}>
                          <Text style={[styles.actor, { color: colors.primary }]}>{actorLabels[event.actor_kind]}</Text>
                          <Text style={[styles.eventDate, { color: colors.muted }]}>
                            {new Date(event.occurred_at).toLocaleString()}
                          </Text>
                        </View>
                        <Text style={[styles.eventSummary, { color: colors.ink }]}>{event.summary}</Text>
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={[styles.sectionHint, { color: colors.muted }]}>
                    Actions you confirm will appear here.
                  </Text>
                )}
              </View>

              <View style={[styles.sourceNotice, { backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }]}>
                <Text style={[styles.sourceNoticeTitle, { color: colors.warning }]}>Source status</Text>
                <Text style={[styles.sourceNoticeText, { color: colors.warningText }]}>
                  {item.source_ids.length && !sourceLinkedPlanCurrent
                    ? 'Saved source-linked steps need review before use.'
                    : item.source_ids.length
                      ? 'Saved source routes are current. Portal visits are never treated as proof of submission or payment.'
                      : 'No official guidance is linked to this case yet.'}
                </Text>
              </View>
            </FadeSlideIn>
          </>
        ) : null}

        {error && item ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 34 },
  back: { alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 10 },
  backText: { fontSize: 13, fontWeight: '800' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4, marginTop: 10 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.4, lineHeight: 32, marginTop: 6 },
  created: { fontSize: 11, fontWeight: '600', marginTop: 7 },
  summary: { fontSize: 14, lineHeight: 21, marginTop: 13 },
  section: { borderRadius: radii.card, borderWidth: 1, marginTop: 14, padding: 16 },
  sectionTitle: { fontSize: 14, fontWeight: '800' },
  sectionHint: { fontSize: 11, lineHeight: 17, marginTop: 5 },
  actionProgress: { marginBottom: 12, marginTop: 8 },
  actionRow: { alignItems: 'flex-start', borderTopWidth: 1, flexDirection: 'row', gap: 11, paddingVertical: 13 },
  actionCheck: { alignItems: 'center', borderRadius: 8, borderWidth: 1.5, height: 24, justifyContent: 'center', marginTop: 2, width: 24 },
  actionCheckText: { fontSize: 13, fontWeight: '900' },
  actionCopy: { flex: 1 },
  actionTitle: { fontSize: 13, fontWeight: '800' },
  actionTitleDone: { textDecorationLine: 'line-through' },
  actionCondition: { fontSize: 10, fontWeight: '700', marginTop: 4 },
  actionInstructions: { fontSize: 11, lineHeight: 17, marginTop: 5 },
  officialSource: { borderTopWidth: 1, marginTop: 10, paddingTop: 10 },
  officialSourceTitle: { fontSize: 12, fontWeight: '800' },
  staleNotice: { borderRadius: 10, fontSize: 11, lineHeight: 16, marginBottom: 8, padding: 10 },
  statuses: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
  statusChip: { borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  statusText: { fontSize: 11, fontWeight: '700' },
  statusTextSelected: { fontWeight: '800' },
  noteInput: { borderRadius: 12, borderWidth: 1, fontSize: 13, lineHeight: 18, marginTop: 12, minHeight: 80, padding: 12 },
  noteButton: { alignSelf: 'flex-start', borderRadius: 11, marginTop: 10, paddingHorizontal: 14, paddingVertical: 10 },
  noteButtonText: { fontSize: 12, fontWeight: '800' },
  timelineHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  eventCount: { fontSize: 11, fontWeight: '800' },
  eventRow: { flexDirection: 'row', minHeight: 62 },
  eventRail: { alignItems: 'center', marginRight: 12, width: 15 },
  eventDot: { borderRadius: 5, height: 10, marginTop: 3, width: 10 },
  eventLine: { flex: 1, marginVertical: 4, width: 1.5 },
  eventContent: { flex: 1, paddingBottom: 15 },
  eventMeta: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  actor: { fontSize: 10, fontWeight: '800' },
  eventDate: { fontSize: 10 },
  eventSummary: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  sourceNotice: { borderRadius: radii.control, borderWidth: 1, marginTop: 14, padding: 14 },
  sourceNoticeTitle: { fontSize: 12, fontWeight: '800' },
  sourceNoticeText: { fontSize: 11, lineHeight: 17, marginTop: 4 },
  error: { fontSize: 12, lineHeight: 18, marginTop: 12 },
});
