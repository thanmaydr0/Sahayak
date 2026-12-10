import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useConversation } from '@elevenlabs/react-native';

import {
  FadeSlideIn,
  HeroGlowBackdrop,
  ScalePressable,
  SkeletonCard,
} from '@/components/ui/Motion';
import { PulseVoiceOrb, type VoiceOrbState } from '@/components/ui/PulseVoiceOrb';
import { ThemeTogglePill } from '@/components/ui/ThemeTogglePill';
import {
  VoiceAudioBridge,
  type BridgeListeningState,
  type VoiceAudioBridgeHandle,
} from '@/components/VoiceAudioBridge';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  buildBaselineDossiers,
  fetchCounselorBriefing,
  formatCounselorDossierContext,
  formatCounselorPersonaContext,
  mergeCounselorSchemes,
  researchScholarshipTopic,
  shouldAutoResearchTranscript,
  type CounselorScheme,
} from '@/lib/counselorResearch';
import {
  ACADEMIC_BRANCH_OPTIONS,
  getScholarshipProfile,
  listScholarshipPrograms,
  matchScholarships,
  type ScholarshipProfile,
} from '@/lib/scholarships';
import { supabase } from '@/lib/supabase';
import {
  runVoiceTurn,
  VOICE_TIER_OPTIONS,
  type VoiceResultCard,
  type VoiceTier,
} from '@/lib/voiceAgent';
import {
  listSavedOpportunities,
  makeWishlistKey,
  removeFromWishlist,
  saveToWishlist,
} from '@/lib/wishlist';

const VOICE_QUICK_INTENTS = [
  'What scholarships & single-child aid fit me?',
  'Best govt & startup internships for my branch',
  'Funded Masters abroad options (DAAD, Erasmus)',
  'Ayushman Bharat health cover & Khelo India',
];

const LIVE_IDLE_TIMEOUT_MS = 45_000;

export default function PersonalVoiceCounselorTab() {
  const router = useRouter();
  const params = useLocalSearchParams<{ initialPrompt?: string | string[] }>();
  const initialPrompt = Array.isArray(params.initialPrompt) ? params.initialPrompt[0] : params.initialPrompt;
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const userId = session?.user.id;

  const bridgeRef = useRef<VoiceAudioBridgeHandle>(null);
  const activeSessionRef = useRef(false);
  const isConnectedRef = useRef(false);
  const autoStartedRef = useRef(false);
  const handledPromptRef = useRef('');
  const voiceTierRef = useRef<VoiceTier>('free');
  const isAdultRef = useRef(false);
  const profileRef = useRef<ScholarshipProfile | null>(null);
  const schemesRef = useRef<CounselorScheme[]>([]);
  const briefRef = useRef('');
  const researchedQueriesRef = useRef(new Set<string>());
  const liveIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endSessionRef = useRef<(() => void) | null>(null);
  const sendContextualUpdateRef = useRef<
    ((text: string, options?: { contextId?: string }) => void) | null
  >(null);

  const [profileState, setProfileState] = useState<{ userId: string; profile: ScholarshipProfile | null } | null>(null);
  const [schemes, setSchemes] = useState<CounselorScheme[]>([]);
  const [liveResults, setLiveResults] = useState<VoiceResultCard[]>([]);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [researchBrief, setResearchBrief] = useState('');
  const [researching, setResearching] = useState(false);
  const [statusNote, setStatusNote] = useState('Loading your personal profile context…');
  const [latestAnswerHeadline, setLatestAnswerHeadline] = useState('');
  const [followUpChips, setFollowUpChips] = useState<string[]>([]);
  const [voiceTier, setVoiceTier] = useState<VoiceTier>('free');
  const [bridgeState, setBridgeState] = useState<BridgeListeningState>('idle');
  const [turnBusy, setTurnBusy] = useState(false);
  const [startingLiveCall, setStartingLiveCall] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [creditBadge, setCreditBadge] = useState('Personal Context Only · Free Voice');

  const studentProfile = profileState && profileState.userId === userId ? profileState.profile : null;
  const isProfileLoading = Boolean(userId && (!profileState || profileState.userId !== userId));
  const isAdult = studentProfile?.age_band === '18_plus';

  useLayoutEffect(() => {
    voiceTierRef.current = voiceTier;
    isAdultRef.current = isAdult;
    profileRef.current = studentProfile;
    schemesRef.current = schemes;
    briefRef.current = researchBrief;
  }, [voiceTier, isAdult, studentProfile, schemes, researchBrief]);

  const clearTimers = useCallback(() => {
    if (liveIdleTimerRef.current) {
      clearTimeout(liveIdleTimerRef.current);
      liveIdleTimerRef.current = null;
    }
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }, []);

  const resetLiveIdleTimer = useCallback(() => {
    if (liveIdleTimerRef.current) clearTimeout(liveIdleTimerRef.current);
    if (!isConnectedRef.current || voiceTierRef.current !== 'elevenlabs_live') return;
    liveIdleTimerRef.current = setTimeout(() => {
      liveIdleTimerRef.current = null;
      if (activeSessionRef.current) {
        endSessionRef.current?.();
        setCreditBadge('Live Call paused after 45s idle');
      }
    }, LIVE_IDLE_TIMEOUT_MS);
  }, []);

  const safeSendContext = useCallback((text: string, contextId: string) => {
    if (!isConnectedRef.current || !sendContextualUpdateRef.current || !text.trim()) return;
    try {
      sendContextualUpdateRef.current(text, { contextId });
    } catch {
      // Ignore transient disconnect races.
    }
  }, []);

  const runLiveTopicResearch = useCallback(
    async (query: string) => {
      const cleanedKey = query.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      researchedQueriesRef.current.add(cleanedKey);
      setResearching(true);
      setStatusNote(`Searching live opportunities & rules for "${query}"…`);
      try {
        const result = await researchScholarshipTopic(query, profileRef.current, schemesRef.current);
        if (result.schemes.length > 0) {
          const merged = mergeCounselorSchemes(result.schemes, schemesRef.current);
          schemesRef.current = merged;
          briefRef.current = result.counselorBrief;
          setSchemes(merged);
          setResearchBrief(result.counselorBrief);
          setStatusNote(`Found ${merged.length} tailored matches for your profile.`);
          if (voiceTierRef.current === 'elevenlabs_live' && isConnectedRef.current) {
            safeSendContext(
              formatCounselorDossierContext(
                result.schemes.slice(0, 4),
                result.counselorBrief,
                `[LIVE PERSONALIZED RESEARCH FOR: ${query}]`,
              ),
              'sahayak-personal-voice-research',
            );
          }
        }
      } catch {
        // Keep currently loaded results cleanly.
      } finally {
        setResearching(false);
      }
    },
    [safeSendContext],
  );

  const conversation = useConversation({
    onConnect: () => {
      isConnectedRef.current = true;
      setStartingLiveCall(false);
      setVoiceError('');
      setCreditBadge('Live Call active · Personal Profile Mode');
      resetLiveIdleTimer();
      safeSendContext(formatCounselorPersonaContext(profileRef.current), 'sahayak-personal-persona');
      if (schemesRef.current.length > 0 || briefRef.current) {
        safeSendContext(
          formatCounselorDossierContext(schemesRef.current.slice(0, 4), briefRef.current),
          'sahayak-personal-dossier',
        );
      }
    },
    onDisconnect: (details) => {
      isConnectedRef.current = false;
      setStartingLiveCall(false);
      if (liveIdleTimerRef.current) {
        clearTimeout(liveIdleTimerRef.current);
        liveIdleTimerRef.current = null;
      }
      if (details.reason === 'error') {
        setVoiceError(details.message || 'Live voice session disconnected.');
      }
    },
    onError: (msg) => {
      isConnectedRef.current = false;
      setStartingLiveCall(false);
      setVoiceError(msg || 'Could not start Live Call right now.');
    },
    onMessage: (payload) => {
      resetLiveIdleTimer();
      const text = payload.message?.trim();
      if (!text) return;
      if (payload.role === 'agent') {
        setLatestAnswerHeadline(text.slice(0, 260));
      } else if (payload.role === 'user') {
        const researchQuery = shouldAutoResearchTranscript(text, researchedQueriesRef.current);
        if (researchQuery) {
          void runLiveTopicResearch(researchQuery);
        }
      }
    },
    onInterruption: () => {
      resetLiveIdleTimer();
    },
  });

  const {
    status: conversationStatus,
    isSpeaking: isLiveSpeaking,
    isMuted,
    startSession,
    endSession,
    setMuted,
    sendContextualUpdate,
    sendUserMessage,
  } = conversation;

  useLayoutEffect(() => {
    sendContextualUpdateRef.current = sendContextualUpdate;
    endSessionRef.current = endSession;
  }, [endSession, sendContextualUpdate]);

  useEffect(() => {
    const connected = conversationStatus === 'connected';
    isConnectedRef.current = connected;
    activeSessionRef.current = connected || conversationStatus === 'connecting';
    if (!activeSessionRef.current) setStartingLiveCall(false);
  }, [conversationStatus]);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!userId) return () => { active = false; };

    Promise.all([getScholarshipProfile(userId), listScholarshipPrograms(), listSavedOpportunities(userId)])
      .then(async ([profile, programs, saved]) => {
        if (!active) return;
        setProfileState({ userId, profile });
        setSavedKeys(new Set(saved.map((item) => item.item_key)));

        if (!profile) {
          setStatusNote('Complete your student profile to unlock personalized counseling.');
          return;
        }
        if (profile.age_band !== '18_plus') {
          setStatusNote('Voice mode is disabled for under-18 accounts to keep personal info on-device.');
          return;
        }

        setResearching(true);
        const matched = matchScholarships(programs, profile);
        const baseline = buildBaselineDossiers(matched);
        schemesRef.current = baseline;
        setSchemes(baseline);
        setStatusNote(`Personalized for ${profile.domicile_state || 'India'} · Ready to listen`);

        try {
          const briefing = await fetchCounselorBriefing(profile);
          if (!active) return;
          const merged = mergeCounselorSchemes(briefing.schemes, baseline);
          schemesRef.current = merged;
          briefRef.current = briefing.counselorBrief;
          setSchemes(merged);
          setResearchBrief(briefing.counselorBrief);
        } catch {
          // Baseline dossiers ready cleanly.
        } finally {
          if (active) setResearching(false);
        }
      })
      .catch(() => {
        if (active) {
          setProfileState({ userId, profile: null });
          setResearching(false);
        }
      });

    return () => {
      active = false;
      bridgeRef.current?.stopListening();
      bridgeRef.current?.stopPlayback();
      clearTimers();
    };
  }, [clearTimers, userId]));

  const executePersonalVoiceTurn = useCallback(
    async (input: { audioBase64?: string; audioMime?: string; text?: string }, autoResumeAfterSpeak: boolean) => {
      if (!isAdultRef.current) return;
      const tier = voiceTierRef.current === 'elevenlabs_flash' ? 'elevenlabs_flash' : 'free';
      setTurnBusy(true);
      setVoiceError('');

      try {
        const result = await runVoiceTurn({
          mode: 'counselor',
          tier,
          audioBase64: input.audioBase64,
          audioMime: input.audioMime,
          text: input.text,
          studentContext: formatCounselorPersonaContext(profileRef.current),
          // Strictly NO webpage DOM snapshot passed here — personalized context only.
          screenContext: '',
          researchContext: formatCounselorDossierContext(schemesRef.current.slice(0, 6), briefRef.current),
          history: [],
        });

        if (result.emptyAudio) {
          if (autoResumeAfterSpeak) {
            void bridgeRef.current?.startListening(true);
          }
          return;
        }

        setLatestAnswerHeadline(result.displayReply || result.spokenReply);
        if (Array.isArray(result.results) && result.results.length > 0) {
          setLiveResults(result.results);
        }
        setFollowUpChips(result.followUps);
        setCreditBadge(
          result.estimatedElevenLabsCredits > 0
            ? `HD Flash · ~${result.estimatedElevenLabsCredits} cr`
            : 'Personal Context · 0 ElevenLabs credits',
        );

        const researchQuery = result.transcript
          ? shouldAutoResearchTranscript(result.transcript, researchedQueriesRef.current)
          : null;
        if (researchQuery) {
          void runLiveTopicResearch(researchQuery);
        }

        bridgeRef.current?.playAudio(result.audioChunks, result.spokenReply, autoResumeAfterSpeak);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not complete voice turn.';
        setVoiceError(message);
        if (autoResumeAfterSpeak) {
          resumeTimerRef.current = setTimeout(() => {
            void bridgeRef.current?.startListening(true);
          }, 1200);
        }
      } finally {
        setTurnBusy(false);
      }
    },
    [runLiveTopicResearch],
  );

  useEffect(() => {
    if (!isProfileLoading && isAdult) {
      if (initialPrompt && handledPromptRef.current !== initialPrompt) {
        handledPromptRef.current = initialPrompt;
        void executePersonalVoiceTurn({ text: initialPrompt.trim() }, true);
      } else if (!autoStartedRef.current) {
        autoStartedRef.current = true;
        void bridgeRef.current?.startListening(true);
      }
    }
  }, [executePersonalVoiceTurn, initialPrompt, isAdult, isProfileLoading]);

  const handleSpeechCaptured = useCallback(
    (audioBase64: string, mimeType: string) => {
      if (voiceTierRef.current === 'elevenlabs_live') return;
      void executePersonalVoiceTurn({ audioBase64, audioMime: mimeType }, true);
    },
    [executePersonalVoiceTurn],
  );

  const handlePlaybackEnded = useCallback((autoResume: boolean) => {
    if (autoResume && voiceTierRef.current !== 'elevenlabs_live' && isAdultRef.current) {
      resumeTimerRef.current = setTimeout(() => {
        void bridgeRef.current?.startListening(true);
      }, 280);
    }
  }, []);

  const handleBridgeError = useCallback((msg: string) => {
    setVoiceError(msg);
  }, []);

  async function toggleLiveCall() {
    if (voiceTier !== 'elevenlabs_live' || !isAdult) return;
    if (conversationStatus === 'connected' || conversationStatus === 'connecting') {
      clearTimers();
      endSession();
      return;
    }
    setStartingLiveCall(true);
    setVoiceError('');
    try {
      const { data, error } = await supabase.functions.invoke<{ token?: string; detail?: string }>('elevenlabs-session');
      if (error || !data?.token) {
        throw new Error(data?.detail || 'Live Call could not obtain a voice session token.');
      }
      await startSession({ conversationToken: data.token });
    } catch (err) {
      setStartingLiveCall(false);
      setVoiceError(err instanceof Error ? err.message : 'Could not start Live Call.');
    }
  }

  function selectVoiceTier(nextTier: VoiceTier) {
    if (nextTier === voiceTier) return;
    clearTimers();
    setVoiceError('');
    bridgeRef.current?.stopListening();
    bridgeRef.current?.stopPlayback();
    if (activeSessionRef.current && nextTier !== 'elevenlabs_live') {
      endSession();
    }
    setVoiceTier(nextTier);
    if (nextTier === 'free') {
      setCreditBadge('Personal Context · 0 ElevenLabs credits');
      if (isAdult) void bridgeRef.current?.startListening(true);
    } else if (nextTier === 'elevenlabs_flash') {
      setCreditBadge('HD Flash · ~92% fewer credits');
      if (isAdult) void bridgeRef.current?.startListening(true);
    } else {
      setCreditBadge('Live Call · tap Start Call');
    }
  }

  function handleOrbPress() {
    if (!isAdult || isProfileLoading) return;
    if (voiceTier === 'elevenlabs_live') {
      if (conversationStatus === 'connected') setMuted(!isMuted);
      else void toggleLiveCall();
      return;
    }
    setVoiceError('');
    if (bridgeState === 'speaking') {
      bridgeRef.current?.stopPlayback();
      void bridgeRef.current?.startListening(true);
      return;
    }
    if (bridgeState === 'recording') {
      bridgeRef.current?.commitTurn();
      return;
    }
    if (bridgeState === 'listening') {
      bridgeRef.current?.stopListening();
      return;
    }
    if (!turnBusy) {
      void bridgeRef.current?.startListening(true);
    }
  }

  async function toggleSaveCard(item: {
    title: string;
    organization: string;
    kind: string;
    officialUrl: string;
    applicationUrl?: string | null;
    guidelineUrl?: string | null;
    summary: string;
    benefit?: string | null;
    deadline?: string | null;
  }) {
    if (!userId) return;
    const key = makeWishlistKey(item.officialUrl, item.title);
    const next = new Set(savedKeys);
    if (next.has(key)) {
      next.delete(key);
      setSavedKeys(next);
      await removeFromWishlist(userId, key);
    } else {
      next.add(key);
      setSavedKeys(next);
      await saveToWishlist(userId, {
        item_key: key,
        item_kind: (item.kind as 'scholarship') || 'scholarship',
        title: item.title,
        organization: item.organization,
        official_url: item.officialUrl,
        application_url: item.applicationUrl || null,
        guideline_url: item.guidelineUrl || null,
        summary: item.summary,
        benefit_or_stipend: item.benefit || null,
        deadline_date: item.deadline || null,
      });
    }
  }

  function openChecklist(item: {
    title: string;
    organization: string;
    kind: string;
    officialUrl: string;
    applicationUrl?: string | null;
    guidelineUrl?: string | null;
    summary: string;
  }) {
    bridgeRef.current?.stopListening();
    bridgeRef.current?.stopPlayback();
    if (activeSessionRef.current) endSession();

    router.push({
      pathname: '/prepare',
      params: {
        title: item.title,
        organization: item.organization,
        kind: item.kind,
        officialUrl: item.officialUrl,
        applicationUrl: item.applicationUrl || '',
        guidelineUrl: item.guidelineUrl || '',
        summary: item.summary.slice(0, 600),
      },
    });
  }

  function triggerSpokenPrompt(prompt: string) {
    if (!isAdult || isProfileLoading) return;
    setVoiceError('');
    if (voiceTier === 'elevenlabs_live' && conversationStatus === 'connected') {
      resetLiveIdleTimer();
      sendUserMessage(prompt);
      const q = shouldAutoResearchTranscript(prompt, researchedQueriesRef.current);
      if (q) void runLiveTopicResearch(q);
      return;
    }
    bridgeRef.current?.stopListening();
    void executePersonalVoiceTurn({ text: prompt }, true);
  }

  const isLiveMode = voiceTier === 'elevenlabs_live';
  const liveConnected = conversationStatus === 'connected';
  const liveBusy = startingLiveCall || conversationStatus === 'connecting';

  const orbState: VoiceOrbState = isLiveMode
    ? isLiveSpeaking
      ? 'speaking'
      : liveBusy
        ? 'thinking'
        : liveConnected && !isMuted
          ? 'listening'
          : 'idle'
    : turnBusy
      ? 'thinking'
      : bridgeState;

  const orbLabel = !isAdult && !isProfileLoading
    ? 'Voice requires 18+ profile'
    : orbState === 'speaking'
      ? 'Speaking answer… tap to interrupt'
      : orbState === 'thinking'
        ? 'Finding personalized matches…'
        : orbState === 'recording'
          ? 'Listening closely… tap when done'
          : orbState === 'listening'
            ? 'Listening… ask naturally'
            : 'Tap orb to speak';

  const branchLabel = ACADEMIC_BRANCH_OPTIONS.find((b) => b.value === studentProfile?.academic_branch)?.shortLabel;

  // Combine live voice-triggered result cards first, then baseline dossier cards
  const displayedCards = liveResults.length
    ? liveResults.map((r) => ({
        title: r.title,
        organization: r.organization,
        kind: r.kind,
        benefit: r.benefit_or_stipend,
        deadline: r.deadline,
        officialUrl: r.official_url,
        applicationUrl: r.application_url,
        guidelineUrl: r.guideline_url,
        summary: r.summary,
        tag: r.match_reason,
      }))
    : schemes.slice(0, 6).map((s) => ({
        title: s.name,
        organization: s.authority,
        kind: 'scholarship',
        benefit: s.exact_benefit,
        deadline: s.exact_deadline,
        officialUrl: s.official_url,
        applicationUrl: s.application_url,
        guidelineUrl: s.guideline_url,
        summary: s.eligibility_details,
        tag: 'Personalized fit',
      }));

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <VoiceAudioBridge
        ref={bridgeRef}
        onBridgeError={handleBridgeError}
        onPlaybackEnded={handlePlaybackEnded}
        onSpeechCaptured={handleSpeechCaptured}
        onStateChange={setBridgeState}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <FadeSlideIn delay={0}>
          <View style={styles.headerRow}>
            <View style={styles.flex}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>SAHAYAK VOICE COUNSELOR</Text>
              <Text style={[styles.title, { color: colors.ink }]}>Speak naturally</Text>
              <Text style={[styles.subtitle, { color: colors.muted }]}>
                Uses your {branchLabel || 'student'} profile directly — separate from browser tabs.
              </Text>
            </View>
            <ThemeTogglePill compact />
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={45}>
          <View
            style={[
              styles.assistantStage,
              cardShadow(colors, isDark),
              { backgroundColor: colors.heroBg, borderColor: colors.heroBorder },
            ]}
          >
            <HeroGlowBackdrop />
            <View style={[styles.contextBadge, { backgroundColor: colors.heroSurface }]}>
              <Text style={[styles.contextBadgeText, { color: colors.heroSubtext }]}>
                {creditBadge}
              </Text>
            </View>

            <ScalePressable
              accessibilityLabel="Activate or pause Sahayak voice assistant"
              onPress={handleOrbPress}
              style={styles.orbButton}
            >
              <PulseVoiceOrb size={96} state={orbState} />
            </ScalePressable>

            <Text style={[styles.orbStateText, { color: colors.heroText }]}>{orbLabel}</Text>
            <Text style={[styles.orbStatusSub, { color: colors.heroSubtext }]}>
              {researching ? 'Gathering live matched opportunities…' : statusNote}
            </Text>

            {latestAnswerHeadline ? (
              <View style={[styles.answerBubble, { backgroundColor: colors.heroSurface, borderColor: colors.heroBorder }]}>
                <Text style={[styles.answerLabel, { color: colors.accent }]}>SPOKEN RESPONSE</Text>
                <Text style={[styles.answerText, { color: colors.heroText }]}>{latestAnswerHeadline}</Text>
              </View>
            ) : null}

            <View style={styles.tierRow}>
              {VOICE_TIER_OPTIONS.map((opt) => {
                const selected = voiceTier === opt.id;
                return (
                  <ScalePressable
                    key={opt.id}
                    onPress={() => selectVoiceTier(opt.id)}
                    style={[
                      styles.tierPill,
                      {
                        backgroundColor: selected ? colors.accent : 'rgba(255,255,255,0.12)',
                      },
                    ]}
                  >
                    <Text style={[styles.tierLabel, { color: selected ? colors.accentInk : colors.heroText }]}>
                      {opt.label}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          </View>
        </FadeSlideIn>

        {voiceError ? (
          <View style={[styles.errorCard, { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder }]}>
            <Text style={[styles.errorText, { color: colors.danger }]}>{voiceError}</Text>
          </View>
        ) : null}

        <FadeSlideIn delay={80}>
          <Text style={[styles.sectionLabel, { color: colors.muted }]}>TRY ASKING ALOUD OR TAPPING</Text>
          <ScrollView contentContainerStyle={styles.promptsRow} horizontal showsHorizontalScrollIndicator={false}>
            {(followUpChips.length ? followUpChips : VOICE_QUICK_INTENTS).map((prompt) => (
              <ScalePressable
                key={prompt}
                onPress={() => triggerSpokenPrompt(prompt)}
                style={[styles.promptChip, { backgroundColor: colors.surface, borderColor: colors.line }]}
              >
                <Text style={[styles.promptChipText, { color: colors.inkSecondary }]}>{prompt}</Text>
              </ScalePressable>
            ))}
          </ScrollView>
        </FadeSlideIn>

        <FadeSlideIn delay={110}>
          <View style={styles.resultsHeader}>
            <View>
              <Text style={[styles.resultsTitle, { color: colors.ink }]}>
                {liveResults.length ? 'Live Results Found for You' : 'Matched for Your Profile'}
              </Text>
              <Text style={[styles.resultsSub, { color: colors.muted }]}>
                Review AI requirements checklist or save for later before applying
              </Text>
            </View>
            {researching ? <ActivityIndicator color={colors.primary} size="small" /> : null}
          </View>

          {isProfileLoading ? (
            <>
              <SkeletonCard lines={3} />
              <SkeletonCard lines={3} />
            </>
          ) : null}

          {displayedCards.map((card, index) => {
            const key = makeWishlistKey(card.officialUrl, card.title);
            const isSaved = savedKeys.has(key);
            return (
              <FadeSlideIn key={`${key}-${index}`} delay={Math.min(index, 5) * 35}>
                <View
                  style={[
                    styles.resultCard,
                    cardShadow(colors, isDark),
                    { backgroundColor: colors.surface, borderColor: colors.line },
                  ]}
                >
                  <View style={styles.cardTopRow}>
                    <View style={[styles.matchTag, { backgroundColor: colors.primarySoft }]}>
                      <Text style={[styles.matchTagText, { color: colors.primary }]}>{card.tag}</Text>
                    </View>
                    <ScalePressable
                      onPress={() => void toggleSaveCard(card)}
                      style={[styles.saveBadge, { backgroundColor: colors.surfaceMuted }]}
                    >
                      <Text style={[styles.saveBadgeText, { color: isSaved ? colors.primary : colors.muted }]}>
                        {isSaved ? '★ Saved' : '☆ Save'}
                      </Text>
                    </ScalePressable>
                  </View>

                  <Text style={[styles.cardTitle, { color: colors.ink }]}>{card.title}</Text>
                  <Text style={[styles.cardOrg, { color: colors.primary }]}>{card.organization}</Text>

                  {card.benefit ? (
                    <Text style={[styles.benefitText, { color: colors.warningText }]}>
                      {card.benefit}
                    </Text>
                  ) : null}

                  <Text style={[styles.cardSummary, { color: colors.inkSecondary }]}>{card.summary}</Text>

                  <View style={styles.cardActions}>
                    <ScalePressable
                      onPress={() => openChecklist(card)}
                      style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                    >
                      <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
                        Checklist & Apply →
                      </Text>
                    </ScalePressable>
                    <ScalePressable
                      onPress={() => void Linking.openURL(card.applicationUrl || card.officialUrl)}
                      style={[styles.secondaryBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}
                    >
                      <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>External ↗</Text>
                    </ScalePressable>
                  </View>
                </View>
              </FadeSlideIn>
            );
          })}
        </FadeSlideIn>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: 18, paddingBottom: 42 },
  headerRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, justifyContent: 'space-between', marginBottom: 14 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: -0.5, marginTop: 4 },
  subtitle: { fontSize: 12, lineHeight: 17, marginTop: 4 },
  assistantStage: {
    alignItems: 'center',
    borderRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 20,
    position: 'relative',
  },
  contextBadge: { borderRadius: radii.pill, paddingHorizontal: 11, paddingVertical: 5 },
  contextBadgeText: { fontSize: 10, fontWeight: '800' },
  orbButton: { marginVertical: 18 },
  orbStateText: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  orbStatusSub: { fontSize: 12, lineHeight: 17, marginTop: 5, textAlign: 'center' },
  answerBubble: { borderRadius: 16, borderWidth: 1, marginTop: 15, padding: 14, width: '100%' },
  answerLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  answerText: { fontSize: 13, lineHeight: 19, marginTop: 5 },
  tierRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  tierPill: { borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 7 },
  tierLabel: { fontSize: 11, fontWeight: '800' },
  errorCard: { borderRadius: 14, borderWidth: 1, marginTop: 12, padding: 12 },
  errorText: { fontSize: 12, lineHeight: 17 },
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.1, marginTop: 18 },
  promptsRow: { gap: 8, marginTop: 9 },
  promptChip: { borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 9 },
  promptChipText: { fontSize: 12, fontWeight: '700' },
  resultsHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10, marginTop: 20 },
  resultsTitle: { fontSize: 18, fontWeight: '800' },
  resultsSub: { fontSize: 11, marginTop: 2 },
  resultCard: { borderRadius: 20, borderWidth: 1, marginBottom: 12, padding: 16 },
  cardTopRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  matchTag: { borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4 },
  matchTagText: { fontSize: 10, fontWeight: '800' },
  saveBadge: { borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4 },
  saveBadgeText: { fontSize: 11, fontWeight: '800' },
  cardTitle: { fontSize: 16, fontWeight: '800', lineHeight: 22, marginTop: 10 },
  cardOrg: { fontSize: 11, fontWeight: '700', marginTop: 3 },
  benefitText: { fontSize: 12, fontWeight: '800', marginTop: 6 },
  cardSummary: { fontSize: 12, lineHeight: 18, marginTop: 7 },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 13 },
  primaryBtn: { alignItems: 'center', borderRadius: 12, justifyContent: 'center', minHeight: 39, paddingHorizontal: 14 },
  primaryBtnText: { fontSize: 11, fontWeight: '800' },
  secondaryBtn: { alignItems: 'center', borderRadius: 12, borderWidth: 1, justifyContent: 'center', minHeight: 39, paddingHorizontal: 12 },
  secondaryBtnText: { fontSize: 11, fontWeight: '800' },
});
