import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeSlideIn, ScalePressable } from '@/components/ui/Motion';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { AssistantAction } from '@/lib/assistant';
import { CaseDomain, createCase } from '@/lib/cases';

const domains: { value: CaseDomain; label: string }[] = [
  { value: 'grievance', label: 'Grievance' },
  { value: 'scheme', label: 'Scheme or benefit' },
  { value: 'public_service', label: 'Public service' },
  { value: 'rights', label: 'Rights' },
  { value: 'other', label: 'Other' },
];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function parseStringList(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 10) : [];
  } catch {
    return [];
  }
}

function parseActions(value: string | undefined, sourceIds: string[]): AssistantAction[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 10).filter((item): item is AssistantAction => {
      if (!item || typeof item !== 'object') return false;
      const action = item as Partial<AssistantAction>;
      return typeof action.title === 'string' && action.title.length <= 160
        && typeof action.instructions === 'string' && action.instructions.length <= 600
        && typeof action.condition === 'string' && action.condition.length <= 240
        && Array.isArray(action.source_ids) && action.source_ids.every((id) => typeof id === 'string' && sourceIds.includes(id));
    });
  } catch {
    return [];
  }
}

export default function NewCaseScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    title?: string | string[];
    summary?: string | string[];
    domain?: string | string[];
    actions?: string | string[];
    sourceIds?: string | string[];
  }>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const initialTitle = firstParam(params.title) ?? '';
  const initialSummary = firstParam(params.summary) ?? '';
  const initialDomain = firstParam(params.domain);
  const sourceIds = parseStringList(firstParam(params.sourceIds));
  const actions = parseActions(firstParam(params.actions), sourceIds);
  const [title, setTitle] = useState(initialTitle);
  const [summary, setSummary] = useState(initialSummary);
  const [domain, setDomain] = useState<CaseDomain>(
    domains.find((option) => option.value === initialDomain)?.value ?? 'grievance',
  );
  const [stateCode, setStateCode] = useState('');
  const [district, setDistrict] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function saveCase() {
    if (!session?.user) return;
    if (!title.trim()) return setError('Add a short title for this issue.');
    setError('');
    setBusy(true);
    try {
      const item = await createCase({
        title: title.trim(),
        summary: summary.trim() || null,
        domain,
        state_code: stateCode.trim().toUpperCase() || null,
        district: district.trim() || null,
        source_ids: sourceIds,
        actions,
      });
      router.replace({ pathname: '/cases/[id]', params: { id: item.id } });
    } catch {
      setError('The case could not be saved. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => router.back()} style={styles.back}>
            <Text style={[styles.backText, { color: colors.primary }]}>← Back</Text>
          </Pressable>

          <FadeSlideIn delay={0}>
            <Text style={[styles.eyebrow, { color: colors.primary }]}>CASE WORKSPACE</Text>
            <Text style={[styles.title, { color: colors.ink }]}>Start with what happened.</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>
              Save only what you need to track. You can edit status and notes later.
            </Text>
          </FadeSlideIn>

          {actions.length ? (
            <FadeSlideIn delay={40}>
              <View style={[styles.planNotice, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}>
                <Text style={[styles.planTitle, { color: colors.primary }]}>Source-linked plan included</Text>
                <Text style={[styles.planText, { color: colors.ink }]}>
                  {actions.length} actions and {sourceIds.length} official sources will be saved with this case.
                </Text>
              </View>
            </FadeSlideIn>
          ) : null}

          <FadeSlideIn delay={80}>
            <View
              style={[
                styles.formCard,
                cardShadow(colors, isDark),
                { backgroundColor: colors.surface, borderColor: colors.line },
              ]}
            >
              <Text style={[styles.labelFirst, { color: colors.ink }]}>What is this about?</Text>
              <View style={styles.chips}>
                {domains.map((option) => {
                  const active = domain === option.value;
                  return (
                    <ScalePressable
                      key={option.value}
                      onPress={() => setDomain(option.value)}
                      pressScale={0.95}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.primarySoft : colors.inputBg,
                          borderColor: active ? colors.primary : colors.line,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? colors.primary : colors.muted },
                          active && styles.chipTextSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </ScalePressable>
                  );
                })}
              </View>

              <Text style={[styles.label, { color: colors.ink }]}>Case title</Text>
              <TextInput
                maxLength={160}
                onChangeText={setTitle}
                placeholder="For example: Scholarship payment delayed"
                placeholderTextColor={colors.muted}
                style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.line, color: colors.ink }]}
                value={title}
              />

              <Text style={[styles.label, { color: colors.ink }]}>
                Short summary <Text style={[styles.optional, { color: colors.muted }]}>(optional)</Text>
              </Text>
              <TextInput
                maxLength={4000}
                multiline
                onChangeText={setSummary}
                placeholder="What happened, and what outcome do you want?"
                placeholderTextColor={colors.muted}
                style={[styles.input, styles.multiline, { backgroundColor: colors.inputBg, borderColor: colors.line, color: colors.ink }]}
                textAlignVertical="top"
                value={summary}
              />

              <View style={styles.splitRow}>
                <View style={styles.splitCol}>
                  <Text style={[styles.label, { color: colors.ink }]}>
                    State code <Text style={[styles.optional, { color: colors.muted }]}>(opt)</Text>
                  </Text>
                  <TextInput
                    autoCapitalize="characters"
                    maxLength={8}
                    onChangeText={setStateCode}
                    placeholder="KA"
                    placeholderTextColor={colors.muted}
                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.line, color: colors.ink }]}
                    value={stateCode}
                  />
                </View>
                <View style={styles.splitCol}>
                  <Text style={[styles.label, { color: colors.ink }]}>
                    District <Text style={[styles.optional, { color: colors.muted }]}>(opt)</Text>
                  </Text>
                  <TextInput
                    autoCapitalize="words"
                    maxLength={120}
                    onChangeText={setDistrict}
                    placeholder="District name"
                    placeholderTextColor={colors.muted}
                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.line, color: colors.ink }]}
                    value={district}
                  />
                </View>
              </View>
            </View>
          </FadeSlideIn>

          <FadeSlideIn delay={130}>
            <View style={[styles.privacyNote, { backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }]}>
              <Text style={[styles.privacyTitle, { color: colors.warning }]}>Keep sensitive details out</Text>
              <Text style={[styles.privacyText, { color: colors.warningText }]}>
                Do not store passwords, OTPs, Aadhaar numbers, bank details, or full identity IDs here.
              </Text>
            </View>

            {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

            <ScalePressable
              disabled={busy}
              onPress={saveCase}
              style={[styles.saveButton, { backgroundColor: colors.primary }]}
            >
              {busy ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text style={[styles.saveText, { color: colors.onPrimary }]}>Save case workspace →</Text>
              )}
            </ScalePressable>
          </FadeSlideIn>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: 18, paddingBottom: 32, paddingTop: 10 },
  back: { alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 12 },
  backText: { fontSize: 13, fontWeight: '800' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4, marginTop: 10 },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: -0.5, lineHeight: 33, marginTop: 6 },
  subtitle: { fontSize: 12, lineHeight: 19, marginTop: 6 },
  planNotice: { borderRadius: 14, borderWidth: 1, marginTop: 14, padding: 13 },
  planTitle: { fontSize: 12, fontWeight: '800' },
  planText: { fontSize: 11, lineHeight: 17, marginTop: 4 },
  formCard: { borderRadius: radii.card, borderWidth: 1, marginTop: 14, padding: 16 },
  labelFirst: { fontSize: 12, fontWeight: '800', marginBottom: 8 },
  label: { fontSize: 12, fontWeight: '800', marginBottom: 7, marginTop: 16 },
  optional: { fontSize: 11, fontWeight: '500' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { fontSize: 11, fontWeight: '600' },
  chipTextSelected: { fontWeight: '800' },
  input: { borderRadius: radii.control, borderWidth: 1, fontSize: 14, minHeight: 48, paddingHorizontal: 13, paddingVertical: 11 },
  multiline: { minHeight: 102 },
  splitRow: { flexDirection: 'row', gap: 10 },
  splitCol: { flex: 1 },
  privacyNote: { borderRadius: 14, borderWidth: 1, marginTop: 14, padding: 13 },
  privacyTitle: { fontSize: 12, fontWeight: '800' },
  privacyText: { fontSize: 11, lineHeight: 17, marginTop: 4 },
  error: { fontSize: 12, lineHeight: 18, marginTop: 12 },
  saveButton: { alignItems: 'center', borderRadius: radii.control, height: 50, justifyContent: 'center', marginTop: 16 },
  saveText: { fontSize: 14, fontWeight: '800' },
});
