import { useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedProgressBar, FadeSlideIn, ScalePressable } from '@/components/ui/Motion';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  AssistantTurn,
  type AssistantTopicDomain,
  type AssistantTrustTier,
  sendAssistantTurn,
} from '@/lib/assistant';
import { CaseDomain } from '@/lib/cases';

const DOMAIN_CHIPS: { id: AssistantTopicDomain | 'all'; label: string }[] = [
  { id: 'all', label: 'Any Question' },
  { id: 'scholarship', label: 'Scholarships' },
  { id: 'govt_internship', label: 'Govt Internships' },
  { id: 'private_opportunity', label: 'Startups & Jobs' },
  { id: 'higher_studies', label: 'Masters Abroad' },
  { id: 'healthcare', label: 'Healthcare' },
  { id: 'sports', label: 'Sports' },
  { id: 'domain_news', label: 'Tech & Field News' },
];

const STARTER_PROMPTS = [
  'Which govt & AICTE internships fit my branch?',
  'Scholarships for single girl child / only child',
  'Fully funded Master’s in Germany or Europe (DAAD / Erasmus)',
  'How do Ayushman Bharat & ABHA cover college students?',
  'Khelo India & state sports scholarships eligibility',
  'My NSP scholarship payment has not arrived',
];

const TRUST_BADGE_MAP: Record<AssistantTrustTier, { label: string; tone: 'primary' | 'warning' }> = {
  reviewed_workflow: { label: 'Reviewed Official Route', tone: 'primary' },
  official_source: { label: 'Verified Official Source', tone: 'primary' },
  web_researched: { label: 'Web Researched · Verify Link', tone: 'warning' },
  general_guidance: { label: 'Student Guidance · Confirm Portal', tone: 'warning' },
};

const domainLabels: Record<AssistantTurn['domain'], string> = {
  scheme: 'Scheme or benefit',
  rights: 'Rights',
  public_service: 'Public service',
  grievance: 'Grievance',
  other: 'Multi-domain advice',
};

export default function AssistantScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const [selectedDomain, setSelectedDomain] = useState<AssistantTopicDomain | 'all'>('all');
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<AssistantTurn | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function startCaseFromMessage(text: string, domain: CaseDomain, response: AssistantTurn) {
    const firstLine = text.trim().split(/\r?\n/, 1)[0].trim();
    const title = response.workflow_title?.slice(0, 160) || firstLine.slice(0, 160) || 'New student plan';
    const refNotes = response.external_references.length
      ? `\n\nReference links:\n${response.external_references.map((r) => `- ${r.title}: ${r.url}`).join('\n')}`
      : '';
    const summary = `${text.trim()}\n\n${response.message}${refNotes}`.slice(0, 3800);
    router.push({
      pathname: '/cases/new',
      params: {
        title,
        summary,
        domain,
        actions: JSON.stringify(response.actions),
        sourceIds: JSON.stringify(response.sources.map((source) => source.source_id)),
        workflowId: response.workflow_id ?? '',
      },
    });
  }

  function openVoiceWithContext(promptText?: string) {
    router.push({
      pathname: '/(tabs)/voice',
      params: promptText?.trim() ? { initialPrompt: promptText.trim() } : {},
    });
  }

  function openExternalReference(url: string, title: string, authority: string) {
    router.push({
      pathname: '/browser',
      params: {
        url,
        title,
        programName: title,
        authority,
      },
    });
  }

  async function send(overridePrompt?: string) {
    const trimmed = (overridePrompt ?? message).trim();
    if (!trimmed || !session) return;
    setError('');
    setResult(null);
    setBusy(true);
    try {
      const response = await sendAssistantTurn(trimmed, session.access_token, {
        domainHint: selectedDomain === 'all' ? undefined : selectedDomain,
      });
      setSubmittedMessage(trimmed);
      setResult(response);
      if (!overridePrompt) setMessage('');
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'The assistant is unavailable right now.');
    } finally {
      setBusy(false);
    }
  }

  const badgeMeta = result ? TRUST_BADGE_MAP[result.trust_tier] : null;

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <FadeSlideIn delay={0}>
          <View style={styles.headerRow}>
            <View style={styles.flex}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>MULTI-DOMAIN ADVISOR</Text>
              <Text style={[styles.title, { color: colors.ink }]}>Ask Sahayak anything</Text>
            </View>
            <ScalePressable
              onPress={() => openVoiceWithContext(message)}
              style={[styles.voicePill, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}
            >
              <Text style={[styles.voicePillText, { color: colors.primary }]}>🎙 Speak Live</Text>
            </ScalePressable>
          </View>
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            Scholarships, govt & startup internships, foreign Master&apos;s, healthcare, sports grants, or your engineering branch questions — tailored to your profile.
          </Text>
        </FadeSlideIn>

        <FadeSlideIn delay={40}>
          <ScrollView
            contentContainerStyle={styles.chipScroll}
            horizontal
            showsHorizontalScrollIndicator={false}
          >
            {DOMAIN_CHIPS.map((chip) => {
              const active = selectedDomain === chip.id;
              return (
                <ScalePressable
                  key={chip.id}
                  onPress={() => setSelectedDomain(chip.id)}
                  pressScale={0.95}
                  style={[
                    styles.domainChip,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.surface,
                      borderColor: active ? colors.primary : colors.line,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.domainChipText,
                      { color: active ? colors.primary : colors.muted },
                      active && styles.domainChipTextActive,
                    ]}
                  >
                    {chip.label}
                  </Text>
                </ScalePressable>
              );
            })}
          </ScrollView>
        </FadeSlideIn>

        <FadeSlideIn delay={75}>
          <View
            style={[
              styles.inputCard,
              cardShadow(colors, isDark),
              { backgroundColor: colors.surface, borderColor: colors.line },
            ]}
          >
            <TextInput
              accessibilityLabel="Ask across scholarships, internships, abroad Masters, healthcare, or sports"
              maxLength={5000}
              multiline
              onChangeText={setMessage}
              placeholder="Ask anything — e.g. Which govt or startup internships fit a 3rd-year CSE student?"
              placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.ink }]}
              textAlignVertical="top"
              value={message}
            />
            <AnimatedProgressBar height={3} progress={Math.min(1, message.length / 500)} />
            <View style={[styles.sendRow, { borderTopColor: colors.line }]}>
              <ScalePressable
                onPress={() => openVoiceWithContext(message)}
                style={[styles.micBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}
              >
                <Text style={[styles.micBtnText, { color: colors.ink }]}>🎙 Switch to Voice</Text>
              </ScalePressable>
              <ScalePressable
                disabled={busy || !message.trim()}
                onPress={() => void send()}
                style={[styles.sendButton, { backgroundColor: message.trim() ? colors.primary : colors.surfaceMuted }]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={[styles.sendText, { color: message.trim() ? colors.onPrimary : colors.muted }]}>
                    Ask ↗
                  </Text>
                )}
              </ScalePressable>
            </View>
          </View>
        </FadeSlideIn>

        {!result ? (
          <FadeSlideIn delay={110}>
            <Text style={[styles.starterHeading, { color: colors.muted }]}>TRY ASKING</Text>
            <View style={styles.starterGrid}>
              {STARTER_PROMPTS.map((prompt) => (
                <ScalePressable
                  key={prompt}
                  onPress={() => {
                    setMessage(prompt);
                    void send(prompt);
                  }}
                  style={[styles.starterChip, { backgroundColor: colors.surface, borderColor: colors.line }]}
                >
                  <Text style={[styles.starterText, { color: colors.inkSecondary }]}>{prompt}</Text>
                </ScalePressable>
              ))}
            </View>
          </FadeSlideIn>
        ) : null}

        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        {result ? (
          <FadeSlideIn delay={30}>
            <View
              style={[
                styles.resultCard,
                cardShadow(colors, isDark),
                { backgroundColor: colors.surface, borderColor: colors.line },
              ]}
            >
              <View style={styles.resultHeading}>
                <View style={styles.flex}>
                  <Text style={[styles.resultEyebrow, { color: colors.muted }]}>
                    {result.topic_domain.replace(/_/g, ' ').toUpperCase()}
                  </Text>
                  <Text style={[styles.domain, { color: colors.ink }]}>{domainLabels[result.domain]}</Text>
                </View>
                {badgeMeta ? (
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: badgeMeta.tone === 'primary' ? colors.primarySoft : colors.warningSoft,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        { color: badgeMeta.tone === 'primary' ? colors.primary : colors.warning },
                      ]}
                    >
                      {badgeMeta.label}
                    </Text>
                  </View>
                ) : null}
              </View>

              {result.workflow_title ? (
                <Text style={[styles.workflowTitle, { color: colors.ink }]}>{result.workflow_title}</Text>
              ) : null}
              <Text style={[styles.resultMessage, { color: colors.inkSecondary }]}>{result.message}</Text>

              {result.actions.length ? (
                <View style={styles.actionList}>
                  {result.actions.map((action, index) => (
                    <View
                      key={`${action.title}-${index}`}
                      style={[styles.actionCard, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}
                    >
                      <View style={[styles.actionBadge, { backgroundColor: colors.primarySoft }]}>
                        <Text style={[styles.actionNumber, { color: colors.primary }]}>{index + 1}</Text>
                      </View>
                      <View style={styles.actionCopy}>
                        <Text style={[styles.actionTitle, { color: colors.ink }]}>{action.title}</Text>
                        <Text style={[styles.actionWhen, { color: colors.primary }]}>{action.condition}</Text>
                        <Text style={[styles.actionInstructions, { color: colors.muted }]}>
                          {action.instructions}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}

              {result.external_references.length ? (
                <View style={styles.sources}>
                  <Text style={[styles.sourcesHeading, { color: colors.ink }]}>Recommended portals & resources</Text>
                  {result.external_references.map((ref) => (
                    <View
                      key={ref.url}
                      style={[styles.sourceCard, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}
                    >
                      <View style={styles.refTopRow}>
                        <Text style={[styles.sourceTitle, { color: colors.primary, flex: 1 }]}>{ref.title}</Text>
                        <Text style={[styles.refTrust, { color: colors.muted }]}>{ref.trust_label}</Text>
                      </View>
                      <Text style={[styles.sourceAuthority, { color: colors.muted }]}>{ref.authority}</Text>
                      {ref.snippet ? (
                        <Text style={[styles.sourceMeta, { color: colors.inkSecondary }]} numberOfLines={2}>
                          {ref.snippet}
                        </Text>
                      ) : null}
                      <View style={styles.resultFooterActions}>
                        <ScalePressable
                          onPress={() => openExternalReference(ref.url, ref.title, ref.authority)}
                          style={[styles.caseButton, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                        >
                          <Text style={[styles.caseButtonText, { color: colors.onPrimary }]}>In-App →</Text>
                        </ScalePressable>
                        <ScalePressable
                          onPress={() => void Linking.openURL(ref.url)}
                          style={[styles.caseButton, { backgroundColor: colors.surface, borderColor: colors.line }]}
                        >
                          <Text style={[styles.caseButtonText, { color: colors.ink }]}>External ↗</Text>
                        </ScalePressable>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}

              {result.sources.length ? (
                <View style={styles.sources}>
                  <Text style={[styles.sourcesHeading, { color: colors.ink }]}>Official reviewed sources</Text>
                  {result.sources.map((source) => (
                    <ScalePressable
                      key={source.source_id}
                      onPress={() => void Linking.openURL(source.canonical_url)}
                      style={[styles.sourceCard, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}
                    >
                      <Text style={[styles.sourceTitle, { color: colors.primary }]}>{source.title} ↗</Text>
                      <Text style={[styles.sourceAuthority, { color: colors.muted }]}>{source.authority}</Text>
                    </ScalePressable>
                  ))}
                </View>
              ) : null}

              {result.follow_up_prompts.length ? (
                <View style={styles.followRow}>
                  {result.follow_up_prompts.map((chip) => (
                    <ScalePressable
                      key={chip}
                      onPress={() => void send(chip)}
                      style={[styles.followChip, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}
                    >
                      <Text style={[styles.followChipText, { color: colors.primary }]}>{chip}</Text>
                    </ScalePressable>
                  ))}
                </View>
              ) : null}

              <Text style={[styles.sourceNote, { color: colors.muted }]}>{result.verification_notice}</Text>

              <View style={styles.resultFooterActions}>
                <ScalePressable
                  onPress={() => startCaseFromMessage(submittedMessage, result.domain, result)}
                  style={[styles.caseButton, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}
                >
                  <Text style={[styles.caseButtonText, { color: colors.primary }]}>Save plan as case →</Text>
                </ScalePressable>
                <ScalePressable
                  onPress={() => openVoiceWithContext(submittedMessage)}
                  style={[styles.caseButton, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}
                >
                  <Text style={[styles.caseButtonText, { color: colors.ink }]}>Discuss by voice 🎙</Text>
                </ScalePressable>
              </View>
            </View>
          </FadeSlideIn>
        ) : null}

        <FadeSlideIn delay={140}>
          <View style={[styles.privacyCard, { backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }]}>
            <Text style={[styles.privacyTitle, { color: colors.warning }]}>Privacy reminder</Text>
            <Text style={[styles.privacyText, { color: colors.warningText }]}>
              Never include passwords, OTPs, Aadhaar numbers, or bank account numbers in chat.
            </Text>
          </View>
        </FadeSlideIn>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 42 },
  headerRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: -0.5, marginTop: 4 },
  subtitle: { fontSize: 12, lineHeight: 19, marginTop: 6 },
  voicePill: { borderRadius: radii.pill, borderWidth: 1, marginTop: 6, paddingHorizontal: 12, paddingVertical: 8 },
  voicePillText: { fontSize: 11, fontWeight: '800' },
  chipScroll: { gap: 7, marginTop: 14, paddingBottom: 2 },
  domainChip: { borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  domainChipText: { fontSize: 11, fontWeight: '700' },
  domainChipTextActive: { fontWeight: '800' },
  inputCard: { borderRadius: radii.card, borderWidth: 1, marginTop: 12, padding: 14 },
  input: { fontSize: 14, lineHeight: 21, minHeight: 104, paddingBottom: 10 },
  sendRow: { alignItems: 'center', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 11 },
  micBtn: { borderRadius: 11, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 9 },
  micBtnText: { fontSize: 11, fontWeight: '800' },
  sendButton: { alignItems: 'center', borderRadius: 12, justifyContent: 'center', minHeight: 40, minWidth: 82, paddingHorizontal: 16 },
  sendText: { fontSize: 13, fontWeight: '800' },
  starterHeading: { fontSize: 10, fontWeight: '800', letterSpacing: 1.1, marginTop: 18 },
  starterGrid: { gap: 8, marginTop: 9 },
  starterChip: { borderRadius: 14, borderWidth: 1, padding: 12 },
  starterText: { fontSize: 12, fontWeight: '700', lineHeight: 17 },
  error: { fontSize: 12, lineHeight: 18, marginTop: 12 },
  resultCard: { borderRadius: radii.card, borderWidth: 1, marginTop: 16, padding: 17 },
  resultHeading: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  resultEyebrow: { fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  domain: { fontSize: 16, fontWeight: '800', marginTop: 3 },
  statusPill: { borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 5 },
  statusPillText: { fontSize: 10, fontWeight: '800' },
  workflowTitle: { fontSize: 15, fontWeight: '800', marginTop: 14 },
  resultMessage: { fontSize: 13, lineHeight: 20, marginTop: 10 },
  actionList: { gap: 9, marginTop: 12 },
  actionCard: { borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 11, padding: 12 },
  actionBadge: { alignItems: 'center', borderRadius: 12, height: 24, justifyContent: 'center', width: 24 },
  actionNumber: { fontSize: 11, fontWeight: '800' },
  actionCopy: { flex: 1 },
  actionTitle: { fontSize: 12, fontWeight: '800' },
  actionWhen: { fontSize: 10, fontWeight: '700', marginTop: 4 },
  actionInstructions: { fontSize: 11, lineHeight: 17, marginTop: 4 },
  sources: { gap: 7, marginTop: 15 },
  sourcesHeading: { fontSize: 11, fontWeight: '800' },
  sourceCard: { borderRadius: 12, borderWidth: 1, marginTop: 3, padding: 11 },
  refTopRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  refTrust: { fontSize: 9, fontWeight: '800' },
  sourceTitle: { fontSize: 12, fontWeight: '800' },
  sourceAuthority: { fontSize: 10, marginTop: 3 },
  sourceMeta: { fontSize: 11, lineHeight: 16, marginTop: 5 },
  followRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 14 },
  followChip: { borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 7 },
  followChipText: { fontSize: 11, fontWeight: '700' },
  sourceNote: { fontSize: 10, lineHeight: 15, marginTop: 13 },
  resultFooterActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  caseButton: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 11 },
  caseButtonText: { fontSize: 12, fontWeight: '800' },
  privacyCard: { borderRadius: radii.control, borderWidth: 1, marginTop: 16, padding: 13 },
  privacyTitle: { fontSize: 12, fontWeight: '800' },
  privacyText: { fontSize: 11, lineHeight: 17, marginTop: 4 },
});
