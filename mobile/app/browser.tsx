import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import { useConversation } from '@elevenlabs/react-native';

import { AnimatedProgressBar, ScalePressable } from '@/components/ui/Motion';
import { PulseVoiceOrb, type VoiceOrbState } from '@/components/ui/PulseVoiceOrb';
import { ThemeTogglePill } from '@/components/ui/ThemeTogglePill';
import {
  VoiceAudioBridge,
  requestMicPermissionIfNeeded,
  type BridgeListeningState,
  type VoiceAudioBridgeHandle,
} from '@/components/VoiceAudioBridge';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  BROWSER_OBSERVER_SCRIPT,
  BROWSER_PAUSE_OBSERVER_SCRIPT,
  BROWSER_PRELOAD_SCRIPT,
  BROWSER_TRIGGER_SNAPSHOT_SCRIPT,
  formatBrowserContextForAgent,
  formatStudentContextForAgent,
  isPdfUrl,
  parseBrowserSnapshot,
  sanitizeBrowserUrl,
  type BrowserSnapshot,
  type ProgramLaunchContext,
} from '@/lib/browserContext';
import { getScholarshipProfile, isAllowedScholarshipUrl, type ScholarshipProfile } from '@/lib/scholarships';
import { supabase } from '@/lib/supabase';
import {
  buildLocalBrowserFallbackReply,
  runVoiceTurn,
  VOICE_TIER_OPTIONS,
  type VoiceTier,
} from '@/lib/voiceAgent';

type PageSummary = {
  title: string;
  summary: string;
  key_points: string[];
  deadline: string;
  eligibility_note: string;
};

type TranscriptItem = {
  id: string;
  role: 'user' | 'agent';
  text: string;
};

const QUICK_PROMPTS = [
  'What is on this screen?',
  'What should I click next?',
  'Help me with this field',
  'What documents do I need?',
];

const LIVE_IDLE_TIMEOUT_MS = 5 * 60_000;
const LIVE_START_TIMEOUT_MS = 30_000;
const LIVE_CONTEXT_DEBOUNCE_MS = 2_000;
const LOCAL_TRANSCRIPT_ECHO_WINDOW_MS = 15_000;

function timestampNow(): number {
  return Date.now();
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function formatVoiceError(raw: string | undefined): string {
  const text = (raw || '').trim();
  if (/permission|microphone|notallowed|record_audio/i.test(text)) {
    return 'Microphone permission is required for voice help. Enable microphone access and try again.';
  }
  if (/401|403|unauthorized|invalid jwt|adult profile|sign in/i.test(text)) {
    return 'Live voice requires a signed-in account with an adult profile.';
  }
  if (/secret|configuration|agent.*(missing|inactive|not found)|non-2xx/i.test(text)) {
    return 'Live voice is not ready on the server. Check the ElevenLabs agent setup and try again.';
  }
  if (/timeout|network|fetch|failed to send|ice|disconnected|room|webrtc|livekit|socket|connection/i.test(text)) {
    return 'Voice connection could not reach the assistant. Check your internet connection and try again.';
  }
  return text
    ? `Voice notice: ${text}`
    : 'Could not complete that voice request. Check your connection and try again.';
}

export default function ScholarshipBrowserScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    url?: string;
    title?: string;
    programName?: string;
    authority?: string;
    deadline?: string;
    programSummary?: string;
  }>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const url = firstParam(params.url);
  const title = firstParam(params.title);
  const paramProgramName = firstParam(params.programName);
  const paramAuthority = firstParam(params.authority);
  const paramDeadline = firstParam(params.deadline);
  const paramProgramSummary = firstParam(params.programSummary);
  const programContext = useMemo<ProgramLaunchContext>(
    () => ({
      programName: paramProgramName,
      authority: paramAuthority,
      deadline: paramDeadline,
      programSummary: paramProgramSummary,
    }),
    [paramAuthority, paramDeadline, paramProgramName, paramProgramSummary],
  );

  const initialUrl = url || 'https://scholarships.gov.in/All-Scholarships';
  const webViewRef = useRef<WebView<object>>(null);
  const bridgeRef = useRef<VoiceAudioBridgeHandle>(null);
  const transcriptScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const activeSessionRef = useRef(false);
  const isConnectedRef = useRef(false);
  const liveCallStartLockRef = useRef(false);
  const liveCallAttemptRef = useRef(0);
  const liveStartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveEndNoticeRef = useRef<string | null>(null);
  const stopLiveCallRef = useRef<((notice?: string) => void) | null>(null);
  const clearLiveCallStateRef = useRef<(() => void) | null>(null);
  const sendUserActivityRef = useRef<(() => void) | null>(null);
  const pendingLocalTranscriptRef = useRef<{ id: string; text: string; createdAt: number }[]>([]);
  const localTranscriptSequenceRef = useRef(0);
  const sharingRef = useRef(true);
  const isAdultRef = useRef(false);
  const voiceTierRef = useRef<VoiceTier>('free');
  const studentProfileRef = useRef<ScholarshipProfile | null>(null);
  const programContextRef = useRef<ProgramLaunchContext>(programContext);
  const latestSnapshotRef = useRef<BrowserSnapshot | null>(null);
  const transcriptRef = useRef<TranscriptItem[]>([]);
  const sentSignatureRef = useRef('');
  const lastContextSentAtRef = useRef(0);
  const contextThrottleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navStaleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pageSummaryRef = useRef<PageSummary | null>(null);
  const autoSummarizedPdfRef = useRef('');
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [profileState, setProfileState] = useState<{ userId: string; profile: ScholarshipProfile | null } | null>(null);
  const [pageUrl, setPageUrl] = useState(sanitizeBrowserUrl(initialUrl) || initialUrl);
  const [pageTitle, setPageTitle] = useState(title || 'Official scholarship portal');
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [browserError, setBrowserError] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [voiceTier, setVoiceTier] = useState<VoiceTier>('free');
  const [bridgeState, setBridgeState] = useState<BridgeListeningState>('idle');
  const [turnBusy, setTurnBusy] = useState(false);
  const [startingLiveCall, setStartingLiveCall] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [pageSummary, setPageSummary] = useState<PageSummary | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [sharing, setSharing] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [liveContextLabel, setLiveContextLabel] = useState('Reading page…');
  const [focusedFieldLabel, setFocusedFieldLabel] = useState('');
  const [isPdfPage, setIsPdfPage] = useState(() => isPdfUrl(initialUrl));
  const [pdfDownloadUrl, setPdfDownloadUrl] = useState(() => (isPdfUrl(initialUrl) ? initialUrl : ''));
  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [streamingCaption, setStreamingCaption] = useState('');
  const [followUpChips, setFollowUpChips] = useState<string[]>([]);
  const [textQuestion, setTextQuestion] = useState('');
  const [creditBadge, setCreditBadge] = useState('0 ElevenLabs credits · tap Speak');

  const userId = session?.user.id;
  const studentProfile = profileState && profileState.userId === userId ? profileState.profile : null;
  const isProfileLoading = Boolean(userId && (!profileState || profileState.userId !== userId));
  const isAdult = studentProfile?.age_band === '18_plus';
  const isAllowedUrl = isAllowedScholarshipUrl(initialUrl);

  useLayoutEffect(() => {
    sharingRef.current = sharing;
    isAdultRef.current = isAdult;
    voiceTierRef.current = voiceTier;
    studentProfileRef.current = studentProfile;
    programContextRef.current = programContext;
    pageSummaryRef.current = pageSummary;
    transcriptRef.current = transcript;
  }, [sharing, isAdult, voiceTier, studentProfile, programContext, pageSummary, transcript]);

  const clearTimers = useCallback(() => {
    if (contextThrottleTimerRef.current) {
      clearTimeout(contextThrottleTimerRef.current);
      contextThrottleTimerRef.current = null;
    }
    if (navStaleTimerRef.current) {
      clearTimeout(navStaleTimerRef.current);
      navStaleTimerRef.current = null;
    }
    if (liveIdleTimerRef.current) {
      clearTimeout(liveIdleTimerRef.current);
      liveIdleTimerRef.current = null;
    }
    if (liveStartTimerRef.current) {
      clearTimeout(liveStartTimerRef.current);
      liveStartTimerRef.current = null;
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
        stopLiveCallRef.current?.('Live Call paused after 5 minutes without activity · tap Start Call');
      }
    }, LIVE_IDLE_TIMEOUT_MS);
  }, []);

  const noteLiveActivity = useCallback(() => {
    if (!isConnectedRef.current || voiceTierRef.current !== 'elevenlabs_live') return;
    try {
      sendUserActivityRef.current?.();
    } catch {
      // The session may be closing while a final screen event arrives.
    }
    resetLiveIdleTimer();
  }, [resetLiveIdleTimer]);

  const sendContextualUpdateRef = useRef<
    ((text: string, options?: { contextId?: string }) => void) | null
  >(null);

  const safeSendContext = useCallback((text: string, contextId: string) => {
    if (!isConnectedRef.current || !sendContextualUpdateRef.current) return;
    try {
      sendContextualUpdateRef.current(text, { contextId });
    } catch {
      // Ignore transient disconnect races.
    }
  }, []);

  const pushScreenContext = useCallback(
    (snapshot: BrowserSnapshot, immediate = false) => {
      const { body, signature, summaryLabel } = formatBrowserContextForAgent(snapshot, { compact: true });
      setLiveContextLabel(summaryLabel);
      setFocusedFieldLabel(snapshot.focusedControl?.label || '');
      if (snapshot.isPdfLike) setIsPdfPage(true);

      if (voiceTierRef.current !== 'elevenlabs_live') return;
      if (!sharingRef.current || !isAdultRef.current || !isConnectedRef.current) return;
      if (navStaleTimerRef.current) {
        clearTimeout(navStaleTimerRef.current);
        navStaleTimerRef.current = null;
      }
      if (signature === sentSignatureRef.current) return;

      const sendNow = () => {
        if (!sharingRef.current || !isAdultRef.current || !isConnectedRef.current) return;
        sentSignatureRef.current = signature;
        lastContextSentAtRef.current = Date.now();
        safeSendContext(body, 'sahayak-browser-screen');
        noteLiveActivity();
      };

      const elapsed = Date.now() - lastContextSentAtRef.current;
      if (immediate || elapsed >= LIVE_CONTEXT_DEBOUNCE_MS) {
        if (contextThrottleTimerRef.current) {
          clearTimeout(contextThrottleTimerRef.current);
          contextThrottleTimerRef.current = null;
        }
        sendNow();
        return;
      }

      if (contextThrottleTimerRef.current) clearTimeout(contextThrottleTimerRef.current);
      contextThrottleTimerRef.current = setTimeout(() => {
        contextThrottleTimerRef.current = null;
        sendNow();
      }, LIVE_CONTEXT_DEBOUNCE_MS - elapsed);
    },
    [noteLiveActivity, safeSendContext],
  );

  const conversation = useConversation({
    onConnect: () => {
      isConnectedRef.current = true;
      activeSessionRef.current = true;
      liveCallStartLockRef.current = false;
      liveEndNoticeRef.current = null;
      if (liveStartTimerRef.current) {
        clearTimeout(liveStartTimerRef.current);
        liveStartTimerRef.current = null;
      }
      setStartingLiveCall(false);
      setVoiceError('');
      setCreditBadge('Live Call active · stays open while you work');
      resetLiveIdleTimer();
      sentSignatureRef.current = '';
      if (sharingRef.current && isAdultRef.current) {
        safeSendContext(
          formatStudentContextForAgent(studentProfileRef.current, programContextRef.current),
          'sahayak-student-context',
        );
        if (latestSnapshotRef.current) {
          pushScreenContext(latestSnapshotRef.current, true);
        }
        if (pageSummaryRef.current) {
          const sum = pageSummaryRef.current;
          safeSendContext(
            `[AI PAGE SUMMARY]\nTitle: ${sum.title}\nSummary: ${sum.summary}\nKey points: ${sum.key_points.join(' | ')}\nDeadline: ${sum.deadline}`,
            'sahayak-page-summary',
          );
        }
        webViewRef.current?.injectJavaScript(BROWSER_TRIGGER_SNAPSHOT_SCRIPT);
      }
    },
    onDisconnect: (details) => {
      const endNotice = liveEndNoticeRef.current;
      liveEndNoticeRef.current = null;
      liveCallAttemptRef.current += 1;
      clearLiveCallStateRef.current?.();
      isConnectedRef.current = false;
      sentSignatureRef.current = '';
      if (details.reason === 'error') {
        setVoiceError(formatVoiceError(details.message));
        setCreditBadge('Live Call disconnected · tap Start Call to retry');
      } else {
        setCreditBadge(endNotice || 'Live Call ended · tap Start Call');
      }
    },
    onError: (errorMessage) => {
      const message = formatVoiceError(errorMessage);
      stopLiveCallRef.current?.('Live Call unavailable · tap Start Call to retry');
      setVoiceError(message);
      setCreditBadge('Live Call unavailable · tap Start Call to retry');
    },
    onMessage: (payload) => {
      noteLiveActivity();
      const text = payload.message?.trim();
      if (!text) return;
      setVoiceError('');
      if (payload.role === 'agent') setStreamingCaption('');
      const itemId = `${payload.role}-${payload.response_id || payload.event_id}`;
      let optimisticId: string | null = null;
      if (payload.role === 'user') {
        const normalized = text.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
        const now = timestampNow();
        pendingLocalTranscriptRef.current = pendingLocalTranscriptRef.current.filter(
          (item) => now - item.createdAt <= LOCAL_TRANSCRIPT_ECHO_WINDOW_MS,
        );
        const echoIndex = pendingLocalTranscriptRef.current.findIndex(
          (item) => item.text.toLocaleLowerCase().replace(/\s+/g, ' ').trim() === normalized,
        );
        if (echoIndex >= 0) {
          optimisticId = pendingLocalTranscriptRef.current[echoIndex].id;
          pendingLocalTranscriptRef.current.splice(echoIndex, 1);
        }
      }
      setTranscript((prev) => {
        if (optimisticId) {
          const optimisticIndex = prev.findIndex((entry) => entry.id === optimisticId);
          if (optimisticIndex >= 0) {
            const updated = [...prev];
            updated[optimisticIndex] = { id: itemId, role: payload.role, text };
            return updated;
          }
        }
        const idx = prev.findIndex((entry) => entry.id === itemId);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { id: itemId, role: payload.role, text };
          return updated;
        }
        return [...prev.slice(-19), { id: itemId, role: payload.role, text }];
      });
    },
    onAgentChatResponsePart: (part) => {
      noteLiveActivity();
      if (part.type === 'start') setStreamingCaption(part.text || '');
      else if (part.type === 'delta') setStreamingCaption((prev) => `${prev}${part.text || ''}`);
      else if (part.type === 'stop') setStreamingCaption('');
    },
    onAgentResponseCorrection: (correction) => {
      setStreamingCaption('');
      const corrected = correction.corrected_agent_response?.trim();
      if (!corrected) return;
      const targetId = `agent-${correction.response_id || correction.event_id}`;
      setTranscript((prev) => {
        const idx = prev.findIndex((entry) => entry.id === targetId);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], text: corrected };
          return updated;
        }
        return [...prev.slice(-19), { id: targetId, role: 'agent', text: corrected }];
      });
    },
    onInterruption: () => {
      noteLiveActivity();
      setStreamingCaption('');
    },
    onVadScore: () => resetLiveIdleTimer(),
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
    sendUserActivity,
  } = conversation;

  const clearLiveCallState = useCallback(() => {
    if (liveStartTimerRef.current) {
      clearTimeout(liveStartTimerRef.current);
      liveStartTimerRef.current = null;
    }
    if (liveIdleTimerRef.current) {
      clearTimeout(liveIdleTimerRef.current);
      liveIdleTimerRef.current = null;
    }
    liveCallStartLockRef.current = false;
    activeSessionRef.current = false;
    isConnectedRef.current = false;
    setStartingLiveCall(false);
    setStreamingCaption('');
    sentSignatureRef.current = '';
    pendingLocalTranscriptRef.current = [];
  }, []);

  const stopLiveCall = useCallback((notice = 'Live Call ended · tap Start Call') => {
    liveCallAttemptRef.current += 1;
    liveEndNoticeRef.current = notice;
    clearLiveCallState();
    bridgeRef.current?.stopListening();
    bridgeRef.current?.stopPlayback();
    setCreditBadge(notice);
    try {
      endSession();
    } catch {
      // Ending a call during a failed connection can race the SDK teardown.
    }
  }, [clearLiveCallState, endSession]);

  useLayoutEffect(() => {
    sendContextualUpdateRef.current = sendContextualUpdate;
    sendUserActivityRef.current = sendUserActivity;
    stopLiveCallRef.current = stopLiveCall;
    clearLiveCallStateRef.current = clearLiveCallState;
  }, [clearLiveCallState, endSession, sendContextualUpdate, sendUserActivity, stopLiveCall]);

  useEffect(() => {
    const connected = conversationStatus === 'connected';
    isConnectedRef.current = connected;
    activeSessionRef.current = connected || conversationStatus === 'connecting';
    if (connected) {
      liveCallStartLockRef.current = false;
      if (liveStartTimerRef.current) {
        clearTimeout(liveStartTimerRef.current);
        liveStartTimerRef.current = null;
      }
      resetLiveIdleTimer();
    }
  }, [conversationStatus, resetLiveIdleTimer]);

  useEffect(() => () => {
    clearTimers();
    liveCallAttemptRef.current += 1;
    liveCallStartLockRef.current = false;
    activeSessionRef.current = false;
    isConnectedRef.current = false;
    endSession();
  }, [clearTimers, endSession]);

  useEffect(() => {
    let active = true;
    if (!userId) return () => { active = false; };
    getScholarshipProfile(userId)
      .then((profile) => { if (active) setProfileState({ userId, profile }); })
      .catch(() => { if (active) setProfileState({ userId, profile: null }); });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    if (sharing) {
      webViewRef.current?.injectJavaScript(BROWSER_OBSERVER_SCRIPT);
      if (conversationStatus === 'connected' && latestSnapshotRef.current && isAdult) {
        pushScreenContext(latestSnapshotRef.current, true);
      }
      return;
    }
    webViewRef.current?.injectJavaScript(BROWSER_PAUSE_OBSERVER_SCRIPT);
  }, [sharing, isAdult, conversationStatus, pushScreenContext]);

  useEffect(() => {
    if (drawerOpen) {
      setTimeout(() => transcriptScrollRef.current?.scrollToEnd({ animated: true }), 60);
    }
  }, [drawerOpen, transcript.length, streamingCaption]);

  function getTurnContextStrings(): { studentContext: string; screenContext: string; researchContext: string } {
    const studentContext = formatStudentContextForAgent(studentProfileRef.current, programContextRef.current);
    const screenContext = sharingRef.current && latestSnapshotRef.current
      ? formatBrowserContextForAgent(latestSnapshotRef.current, { compact: true }).body
      : '';
    const sum = pageSummaryRef.current;
    const researchContext = sum
      ? `Title: ${sum.title}\nSummary: ${sum.summary}\nKey points: ${sum.key_points.join(' | ')}\nDeadline: ${sum.deadline}\nNote: ${sum.eligibility_note}`
      : '';
    return { studentContext, screenContext, researchContext };
  }

  const executeEconomyVoiceTurn = useCallback(
    async (input: { audioBase64?: string; audioMime?: string; text?: string }, autoResumeAfterSpeak: boolean) => {
      if (!isAdultRef.current) return;
      const tier = voiceTierRef.current === 'elevenlabs_flash' ? 'elevenlabs_flash' : 'free';
      setVoiceError('');
      setTurnBusy(true);
      if (sharingRef.current) {
        webViewRef.current?.injectJavaScript(BROWSER_TRIGGER_SNAPSHOT_SCRIPT);
      }

      const { studentContext, screenContext, researchContext } = getTurnContextStrings();
      try {
        const result = await runVoiceTurn({
          mode: 'browser',
          tier,
          audioBase64: input.audioBase64,
          audioMime: input.audioMime,
          text: input.text,
          studentContext,
          screenContext,
          researchContext,
          history: transcriptRef.current.slice(-6).map((item) => ({ role: item.role, text: item.text })),
        });

        if (result.emptyAudio) {
          setTurnBusy(false);
          if (autoResumeAfterSpeak) {
            void bridgeRef.current?.startListening(true);
          }
          return;
        }

        const now = Date.now();
        setTranscript((prev) => [
          ...prev.slice(-17),
          ...(result.transcript ? [{ id: `user-${now}`, role: 'user' as const, text: result.transcript }] : []),
          { id: `agent-${now + 1}`, role: 'agent' as const, text: result.displayReply },
        ]);
        if (result.followUps.length) {
          setFollowUpChips(result.followUps);
        }

        setCreditBadge(
          result.cached
            ? 'Instant cached reply · 0 cr'
            : result.estimatedElevenLabsCredits > 0
              ? `HD Flash · ~${result.estimatedElevenLabsCredits} cr`
              : `${result.ttsProvider === 'groq_orpheus' ? 'Free Voice' : 'Device Voice'} · 0 ElevenLabs cr`,
        );

        bridgeRef.current?.playAudio(result.audioChunks, result.spokenReply, autoResumeAfterSpeak);
      } catch (err) {
        if (input.text) {
          const fallback = buildLocalBrowserFallbackReply(input.text, latestSnapshotRef.current);
          const now = Date.now();
          setTranscript((prev) => [
            ...prev.slice(-17),
            { id: `user-${now}`, role: 'user' as const, text: input.text || '' },
            { id: `agent-${now + 1}`, role: 'agent' as const, text: fallback.displayReply },
          ]);
          setCreditBadge('Local snapshot answer · 0 cr');
          bridgeRef.current?.playAudio([], fallback.spokenReply, false);
        } else {
          setVoiceError(
            err instanceof Error
              ? `${err.message} (Type below or deploy voice-turn Edge Function.)`
              : 'Could not transcribe voice clip right now.',
          );
        }
      } finally {
        setTurnBusy(false);
      }
    },
    [],
  );

  const handleSpeechCaptured = useCallback(
    (base64: string, mimeType: string) => {
      if (voiceTierRef.current === 'elevenlabs_live') return;
      void executeEconomyVoiceTurn({ audioBase64: base64, audioMime: mimeType }, true);
    },
    [executeEconomyVoiceTurn],
  );

  const handlePlaybackEnded = useCallback((autoResume: boolean) => {
    if (autoResume && voiceTierRef.current !== 'elevenlabs_live' && isAdultRef.current) {
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = setTimeout(() => {
        resumeTimerRef.current = null;
        if (voiceTierRef.current !== 'elevenlabs_live') {
          void bridgeRef.current?.startListening(true);
        }
      }, 260);
    }
  }, []);

  const handleBridgeError = useCallback((message: string) => {
    setVoiceError(message);
  }, []);

  function toggleSharing(value: boolean) {
    noteLiveActivity();
    sharingRef.current = value;
    setSharing(value);
    sentSignatureRef.current = '';
    if (value) {
      webViewRef.current?.injectJavaScript(BROWSER_TRIGGER_SNAPSHOT_SCRIPT);
      if (isConnectedRef.current && isAdultRef.current && voiceTierRef.current === 'elevenlabs_live') {
        safeSendContext(
          formatStudentContextForAgent(studentProfileRef.current, programContextRef.current),
          'sahayak-student-context',
        );
        if (latestSnapshotRef.current) {
          pushScreenContext(latestSnapshotRef.current, true);
        }
      }
    } else {
      if (contextThrottleTimerRef.current) {
        clearTimeout(contextThrottleTimerRef.current);
        contextThrottleTimerRef.current = null;
      }
      if (navStaleTimerRef.current) {
        clearTimeout(navStaleTimerRef.current);
        navStaleTimerRef.current = null;
      }
      setFocusedFieldLabel('');
      if (isConnectedRef.current) {
        safeSendContext(
          'Screen sharing was paused by the student. Treat earlier screen details as inactive until sharing resumes.',
          'sahayak-browser-screen',
        );
      }
    }
  }

  const summarizeUrl = useCallback(async (targetUrl: string) => {
    if (!isAllowedScholarshipUrl(targetUrl) || summarizing) return;
    noteLiveActivity();
    setSummarizing(true);
    setSummaryError('');
    setPageSummary(null);
    try {
      const { data, error } = await supabase.functions.invoke<PageSummary>('scholarship-summary', {
        body: { url: targetUrl },
      });
      if (error || !data?.summary) {
        throw new Error('The page summary could not be generated. Check the summary service setup and try again.');
      }
      setPageSummary(data);
      if (
        sharingRef.current
        && isAdultRef.current
        && isConnectedRef.current
        && voiceTierRef.current === 'elevenlabs_live'
      ) {
        safeSendContext(
          `[AI PAGE SUMMARY]\nTitle: ${data.title}\nSummary: ${data.summary}\nKey points: ${data.key_points.join(' | ')}\nDeadline: ${data.deadline}`,
          'sahayak-page-summary',
        );
      }
    } catch (error) {
      setSummaryError(
        error instanceof Error ? error.message : 'The page summary could not be generated. Try again later.',
      );
    } finally {
      setSummarizing(false);
    }
  }, [noteLiveActivity, safeSendContext, summarizing]);

  function onNavigationStateChange(state: WebViewNavigation) {
    noteLiveActivity();
    setCanGoBack(state.canGoBack);
    setCanGoForward(state.canGoForward);
    try {
      const parsed = new URL(state.url);
      if (parsed.protocol !== 'https:') return;
      const sanitized = sanitizeBrowserUrl(state.url);
      if (sanitized) {
        setPageUrl(sanitized);
        const pdf = isPdfUrl(sanitized);
        setIsPdfPage(pdf);
        if (pdf) {
          setPdfDownloadUrl(sanitized);
          if (
            sharingRef.current
            && isAdultRef.current
            && autoSummarizedPdfRef.current !== sanitized
          ) {
            autoSummarizedPdfRef.current = sanitized;
            void summarizeUrl(sanitized);
          }
        }
      }
      setPageTitle(state.title || title || parsed.hostname);
    } catch {
      // Ignore transient non-URL navigation states like about:blank.
    }
  }

  function shouldStartRequest(request: {
    url: string;
    isTopFrame?: boolean;
    navigationType?: WebViewNavigation['navigationType'];
  }) {
    if (request.url === 'about:blank') return request.isTopFrame === false;
    if (isAllowedScholarshipUrl(request.url)) return true;
    if (request.isTopFrame && request.navigationType === 'click' && request.url.startsWith('https://')) {
      void Linking.openURL(request.url).catch(() =>
        setBrowserError('This page could not be opened outside the app.'),
      );
    } else if (request.isTopFrame) {
      setBrowserError('This page uses a link that Sahayak cannot safely open. The navigation was blocked.');
    }
    return false;
  }

  function onWebViewMessage(event: WebViewMessageEvent) {
    const snapshot = parseBrowserSnapshot(event.nativeEvent.data);
    if (!snapshot) return;

    const prev = latestSnapshotRef.current;
    latestSnapshotRef.current = snapshot;

    const importantChange = !prev
      || prev.url !== snapshot.url
      || prev.focusedControl?.label !== snapshot.focusedControl?.label
      || prev.alerts.join('|') !== snapshot.alerts.join('|')
      || prev.dialogs.join('|') !== snapshot.dialogs.join('|');

    if (snapshot.focusedControl && snapshot.focusedControl.label !== prev?.focusedControl?.label && drawerOpen) {
      const kind = snapshot.focusedControl.kind;
      if (kind !== 'button' && kind !== 'a' && kind !== 'link' && kind !== 'tab') {
        setDrawerOpen(false);
      }
    }

    pushScreenContext(snapshot, importantChange);
  }

  async function startLiveCall() {
    if (
      !isAdult
      || liveCallStartLockRef.current
      || conversationStatus === 'connecting'
      || conversationStatus === 'connected'
    ) return;
    const attempt = ++liveCallAttemptRef.current;
    liveCallStartLockRef.current = true;
    bridgeRef.current?.stopListening();
    bridgeRef.current?.stopPlayback();
    setVoiceError('');
    setStartingLiveCall(true);
    setCreditBadge('Connecting to Live Call…');
    if (liveStartTimerRef.current) clearTimeout(liveStartTimerRef.current);
    liveStartTimerRef.current = setTimeout(() => {
      if (attempt !== liveCallAttemptRef.current || isConnectedRef.current) return;
      stopLiveCall('Live Call timed out · check your connection and try again');
      setVoiceError('The assistant took too long to connect. Check your internet connection and try again.');
    }, LIVE_START_TIMEOUT_MS);
    if (sharing) {
      webViewRef.current?.injectJavaScript(BROWSER_TRIGGER_SNAPSHOT_SCRIPT);
    }
    try {
      const hasMicrophonePermission = await requestMicPermissionIfNeeded();
      if (attempt !== liveCallAttemptRef.current) return;
      if (!hasMicrophonePermission) {
        throw new Error('Microphone permission denied');
      }
      const { data, error } = await supabase.functions.invoke<{ token?: string; error?: string }>(
        'elevenlabs-session',
        { body: {} },
      );
      if (attempt !== liveCallAttemptRef.current) return;
      if (error || !data?.token) {
        throw new Error(data?.error || error?.message || 'voice token not available');
      }
      startSession({ connectionType: 'webrtc', conversationToken: data.token });
    } catch (err) {
      if (attempt !== liveCallAttemptRef.current) return;
      if (liveStartTimerRef.current) {
        clearTimeout(liveStartTimerRef.current);
        liveStartTimerRef.current = null;
      }
      liveCallStartLockRef.current = false;
      activeSessionRef.current = false;
      setStartingLiveCall(false);
      const detail = err instanceof Error ? err.message : '';
      setVoiceError(detail === 'voice token not available'
        ? 'Live Call is not configured on the server. Check the ElevenLabs API key and agent ID secrets.'
        : formatVoiceError(detail));
      setCreditBadge('Live Call unavailable · tap Start Call to retry');
    }
  }

  function selectVoiceTier(nextTier: VoiceTier) {
    if (nextTier === voiceTier) return;
    clearTimers();
    setVoiceError('');
    bridgeRef.current?.stopListening();
    bridgeRef.current?.stopPlayback();
    if (voiceTierRef.current === 'elevenlabs_live' && (activeSessionRef.current || liveCallStartLockRef.current)) {
      stopLiveCall(
        nextTier === 'free'
          ? '0 ElevenLabs credits · Groq voice'
          : nextTier === 'elevenlabs_flash'
            ? 'HD Flash · ~92% fewer credits'
            : 'Live Call · tap Start Call',
      );
    }
    setVoiceTier(nextTier);
    if (nextTier === 'free') setCreditBadge('0 ElevenLabs credits · Groq voice');
    else if (nextTier === 'elevenlabs_flash') setCreditBadge('HD Flash · ~92% fewer credits');
    else setCreditBadge('Live Call · tap Start Call');
  }

  function handleEconomyMicPress() {
    if (!isAdult || isProfileLoading) return;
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

  function sendPrompt(promptText: string) {
    const cleaned = promptText.trim();
    if (!cleaned || !isAdult) return;
    setTextQuestion('');
    setVoiceError('');

    if (voiceTier === 'elevenlabs_live' && conversationStatus === 'connected') {
      noteLiveActivity();
      if (sharing && latestSnapshotRef.current) {
        pushScreenContext(latestSnapshotRef.current, true);
      }
      const localId = `user-local-${++localTranscriptSequenceRef.current}`;
      try {
        sendUserMessage(cleaned);
        const createdAt = timestampNow();
        pendingLocalTranscriptRef.current = pendingLocalTranscriptRef.current.filter(
          (item) => createdAt - item.createdAt <= LOCAL_TRANSCRIPT_ECHO_WINDOW_MS,
        );
        pendingLocalTranscriptRef.current.push({ id: localId, text: cleaned, createdAt });
        setTranscript((prev) => [
          ...prev.slice(-17),
          { id: localId, role: 'user', text: cleaned },
        ]);
      } catch {
        pendingLocalTranscriptRef.current = pendingLocalTranscriptRef.current.filter((item) => item.id !== localId);
        setVoiceError('Could not send that message to the active Live Call.');
      }
      return;
    }

    bridgeRef.current?.stopListening();
    void executeEconomyVoiceTurn({ text: cleaned }, false);
  }

  function requestPageContext() {
    noteLiveActivity();
    sentSignatureRef.current = '';
    webViewRef.current?.injectJavaScript(BROWSER_TRIGGER_SNAPSHOT_SCRIPT);
  }

  const latestAgentTurn = [...transcript].reverse().find((item) => item.role === 'agent');
  const latestUserTurn = [...transcript].reverse().find((item) => item.role === 'user');
  const compactCaption = streamingCaption || latestAgentTurn?.text || latestUserTurn?.text || '';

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

  const voiceStatusLabel = !isAdult && !isProfileLoading
    ? 'Voice disabled for under-18'
    : isLiveMode
      ? liveConnected
        ? isLiveSpeaking
          ? 'Live Call · speaking'
          : isMuted
            ? 'Live Call · muted'
            : 'Live Call · listening'
        : liveBusy
          ? 'Connecting Live Call…'
          : 'Live Call · tap Start'
      : turnBusy
        ? 'Thinking…'
        : bridgeState === 'speaking'
          ? 'Speaking · tap to interrupt'
          : bridgeState === 'recording'
            ? 'Hearing you · tap Send'
            : bridgeState === 'listening'
              ? 'Listening · ask anything'
              : voiceTier === 'elevenlabs_flash'
                ? 'HD Flash ready · tap Speak'
                : 'Free voice ready · tap Speak';

  const displayedPrompts = followUpChips.length ? followUpChips : QUICK_PROMPTS;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <VoiceAudioBridge
          ref={bridgeRef}
          onStateChange={setBridgeState}
          onSpeechCaptured={handleSpeechCaptured}
          onPlaybackEnded={handlePlaybackEnded}
          onBridgeError={handleBridgeError}
        />

        <View
          style={[
            styles.topBar,
            { backgroundColor: colors.surface, borderBottomColor: colors.line },
          ]}
        >
          <Pressable
            accessibilityLabel="Go back"
            onPress={() => {
              bridgeRef.current?.stopListening();
              bridgeRef.current?.stopPlayback();
              if (activeSessionRef.current || liveCallStartLockRef.current) {
                stopLiveCall('Live Call ended · tap Start Call');
              }
              router.back();
            }}
            style={styles.backButton}
          >
            <Text style={[styles.backGlyph, { color: colors.primary }]}>‹</Text>
          </Pressable>
          <View style={styles.heading}>
            <Text numberOfLines={1} style={[styles.headingTitle, { color: colors.ink }]}>
              {pageTitle}
            </Text>
            <Text numberOfLines={1} style={[styles.hostText, { color: colors.muted }]}>
              {pageUrl.startsWith('https://') ? '🔒 ' : ''}
              {pageUrl || 'Scholarship source'}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Browser back"
            disabled={!canGoBack}
            onPress={() => webViewRef.current?.goBack()}
            style={[
              styles.navButton,
              { backgroundColor: colors.surfaceMuted },
              !canGoBack && styles.disabled,
            ]}
          >
            <Text style={[styles.navText, { color: colors.ink }]}>←</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Browser forward"
            disabled={!canGoForward}
            onPress={() => webViewRef.current?.goForward()}
            style={[
              styles.navButton,
              { backgroundColor: colors.surfaceMuted },
              !canGoForward && styles.disabled,
            ]}
          >
            <Text style={[styles.navText, { color: colors.ink }]}>→</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Reload page"
            onPress={() => webViewRef.current?.reload()}
            style={[styles.navButton, { backgroundColor: colors.surfaceMuted }]}
          >
            <Text style={[styles.navText, { color: colors.ink }]}>↻</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Open in external browser"
            onPress={() => void Linking.openURL(pageUrl)}
            style={[styles.navButton, { backgroundColor: colors.primarySoft }]}
          >
            <Text style={[styles.navText, { color: colors.primary }]}>↗</Text>
          </Pressable>
          <ThemeTogglePill compact />
        </View>

        {loadingPage && isAllowedUrl ? (
          <AnimatedProgressBar height={2.5} progress={Math.max(0.1, loadProgress)} />
        ) : null}

        {!isAllowedUrl ? (
          <View
            style={[
              styles.blockedCard,
              cardShadow(colors, isDark),
              { backgroundColor: colors.surface, borderColor: colors.line },
            ]}
          >
            <Text style={[styles.blockedTitle, { color: colors.ink }]}>
              This source link cannot be opened in the app
            </Text>
            <Text style={[styles.blockedBody, { color: colors.muted }]}>
              Sahayak’s embedded browser accepts public HTTPS pages only. You can still open this link in your device browser.
            </Text>
            <ScalePressable
              onPress={() => void Linking.openURL(initialUrl)}
              style={[styles.primaryButton, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>Open in your browser</Text>
            </ScalePressable>
          </View>
        ) : (
          <>
            {isPdfPage && pdfDownloadUrl ? (
              <View
                style={[
                  styles.pdfBanner,
                  { backgroundColor: colors.primarySoft, borderBottomColor: colors.primaryBorder },
                ]}
              >
                <Text numberOfLines={1} style={[styles.pdfBannerText, { color: colors.primary }]}>
                  PDF guideline/notice detected
                </Text>
                <ScalePressable
                  onPress={() => void Linking.openURL(pdfDownloadUrl)}
                  style={[styles.pdfButton, { backgroundColor: colors.surface }]}
                >
                  <Text style={[styles.pdfButtonText, { color: colors.ink }]}>Open PDF</Text>
                </ScalePressable>
                <ScalePressable
                  disabled={summarizing}
                  onPress={() => {
                    setDrawerOpen(true);
                    void summarizeUrl(pdfDownloadUrl);
                  }}
                  style={[styles.pdfAiButton, { backgroundColor: colors.primary }]}
                >
                  <Text style={[styles.pdfAiButtonText, { color: colors.onPrimary }]}>
                    {summarizing ? 'Reading…' : 'Read for AI'}
                  </Text>
                </ScalePressable>
              </View>
            ) : null}

            <View style={styles.browserContainer}>
              <WebView<object>
                ref={webViewRef}
                source={{ uri: initialUrl }}
                originWhitelist={['https://*']}
                javaScriptEnabled
                domStorageEnabled
                setSupportMultipleWindows={false}
                injectedJavaScriptBeforeContentLoaded={BROWSER_PRELOAD_SCRIPT}
                injectedJavaScript={sharing ? BROWSER_OBSERVER_SCRIPT : BROWSER_PAUSE_OBSERVER_SCRIPT}
                onTouchStart={noteLiveActivity}
                onLoadStart={(event) => {
                  noteLiveActivity();
                  const nextUrl = event.nativeEvent?.url || '';
                  setLoadingPage(true);
                  setLoadProgress(0.1);
                  setBrowserError('');
                  setPageSummary(null);
                  setSummaryError('');
                  setFocusedFieldLabel('');
                  const sanitized = sanitizeBrowserUrl(nextUrl);
                  const pdf = isPdfUrl(sanitized || nextUrl);
                  setIsPdfPage(pdf);
                  setPdfDownloadUrl(pdf ? sanitized || nextUrl : '');

                  if (navStaleTimerRef.current) clearTimeout(navStaleTimerRef.current);
                  if (
                    voiceTierRef.current === 'elevenlabs_live'
                    && sharingRef.current
                    && isAdultRef.current
                    && isConnectedRef.current
                    && sanitized
                  ) {
                    navStaleTimerRef.current = setTimeout(() => {
                      navStaleTimerRef.current = null;
                      safeSendContext(`Student navigated to ${sanitized} (loading).`, 'sahayak-browser-screen');
                    }, 500);
                  }
                }}
                onLoadProgress={(event) => {
                  setLoadProgress(event.nativeEvent.progress);
                }}
                onLoadEnd={() => {
                  setLoadingPage(false);
                  setLoadProgress(1);
                  if (sharingRef.current) {
                    webViewRef.current?.injectJavaScript(BROWSER_OBSERVER_SCRIPT);
                  }
                }}
                onFileDownload={({ nativeEvent }) => {
                  if (isAllowedScholarshipUrl(nativeEvent.downloadUrl) && isPdfUrl(nativeEvent.downloadUrl)) {
                    setIsPdfPage(true);
                    setPdfDownloadUrl(nativeEvent.downloadUrl);
                  }
                }}
                onError={() => {
                  setLoadingPage(false);
                  setBrowserError('This page could not be loaded. Check your connection or open it in your browser.');
                }}
                onHttpError={(event) => {
                  if (event.nativeEvent.statusCode >= 400) {
                    setBrowserError(`The source returned an error (${event.nativeEvent.statusCode}).`);
                  }
                }}
                onNavigationStateChange={onNavigationStateChange}
                onShouldStartLoadWithRequest={shouldStartRequest}
                onMessage={onWebViewMessage}
                style={[styles.webview, { backgroundColor: colors.surface }]}
                startInLoadingState
                renderLoading={() => (
                  <View style={[styles.webLoading, { backgroundColor: colors.background }]}>
                    <ActivityIndicator color={colors.primary} size="large" />
                  </View>
                )}
                allowsBackForwardNavigationGestures
              />
            </View>

            <View
              style={[
                styles.assistantPanel,
                cardShadow(colors, isDark),
                { backgroundColor: colors.surface, borderTopColor: colors.line },
              ]}
            >
              {drawerOpen ? (
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={[styles.drawerScroll, { borderBottomColor: colors.line }]}
                >
                  <View style={styles.tierHeader}>
                    <Text style={[styles.tierHeading, { color: colors.ink }]}>Voice cost mode</Text>
                    <Text style={[styles.tierCreditNote, { color: colors.primary }]}>{creditBadge}</Text>
                  </View>
                  <View style={styles.tierRow}>
                    {VOICE_TIER_OPTIONS.map((opt) => {
                      const active = opt.id === voiceTier;
                      return (
                        <ScalePressable
                          key={opt.id}
                          containerStyle={styles.flex}
                          onPress={() => selectVoiceTier(opt.id)}
                          pressScale={0.95}
                          style={[
                            styles.tierPill,
                            {
                              backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                              borderColor: active ? colors.primary : colors.line,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.tierPillLabel,
                              { color: active ? colors.primary : colors.ink },
                            ]}
                          >
                            {opt.label}
                          </Text>
                          <Text numberOfLines={1} style={[styles.tierPillSub, { color: colors.muted }]}>
                            {opt.shortNote}
                          </Text>
                        </ScalePressable>
                      );
                    })}
                  </View>

                  <View style={styles.summaryRow}>
                    <View style={styles.summaryHeading}>
                      <Text style={[styles.summaryTitle, { color: colors.ink }]}>Understand this page</Text>
                      <Text style={[styles.summarySub, { color: colors.muted }]}>
                        Reads the public page on demand. Form values never leave your device.
                      </Text>
                    </View>
                    <ScalePressable
                      disabled={loadingPage || summarizing}
                      onPress={() => void summarizeUrl(pageUrl)}
                      style={[styles.summaryButton, { backgroundColor: colors.primary }]}
                    >
                      {summarizing ? (
                        <ActivityIndicator color={colors.onPrimary} size="small" />
                      ) : (
                        <Text style={[styles.summaryButtonText, { color: colors.onPrimary }]}>Summarize</Text>
                      )}
                    </ScalePressable>
                  </View>

                  {summaryError ? (
                    <Text accessibilityRole="alert" style={[styles.voiceError, { color: colors.danger }]}>
                      {summaryError}
                    </Text>
                  ) : null}

                  {pageSummary ? (
                    <View
                      style={[
                        styles.summaryCard,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.line },
                      ]}
                    >
                      <Text style={[styles.summaryCardTitle, { color: colors.primary }]}>
                        AI summary · verify with source
                      </Text>
                      <Text style={[styles.summaryBody, { color: colors.ink }]}>{pageSummary.summary}</Text>
                      {pageSummary.key_points.slice(0, 3).map((point, index) => (
                        <Text key={`${index}-${point}`} style={[styles.summaryPoint, { color: colors.inkSecondary }]}>
                          • {point}
                        </Text>
                      ))}
                      <Text style={[styles.summaryMeta, { color: colors.muted }]}>Deadline: {pageSummary.deadline}</Text>
                      <Text style={[styles.summaryMeta, { color: colors.muted }]}>{pageSummary.eligibility_note}</Text>
                    </View>
                  ) : null}

                  {isAdult ? (
                    <>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.chipsRow}
                      >
                        {displayedPrompts.map((chip) => (
                          <ScalePressable
                            key={chip}
                            onPress={() => sendPrompt(chip)}
                            pressScale={0.95}
                            style={[
                              styles.promptChip,
                              { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
                            ]}
                          >
                            <Text style={[styles.promptChipText, { color: colors.primary }]}>{chip}</Text>
                          </ScalePressable>
                        ))}
                      </ScrollView>

                      {transcript.length > 0 || streamingCaption ? (
                        <ScrollView
                          ref={transcriptScrollRef}
                          style={styles.transcriptList}
                          contentContainerStyle={styles.transcriptListContent}
                        >
                          {transcript.map((item) => (
                            <View
                              key={item.id}
                              style={[
                                styles.turnBubble,
                                item.role === 'user'
                                  ? [styles.userBubble, { backgroundColor: colors.primarySoft }]
                                  : [styles.agentBubble, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }],
                              ]}
                            >
                              <Text style={[styles.turnRole, { color: colors.primary }]}>
                                {item.role === 'user' ? 'You' : 'Sahayak'}
                              </Text>
                              <Text style={[styles.turnText, { color: colors.ink }]}>{item.text}</Text>
                            </View>
                          ))}
                          {streamingCaption ? (
                            <View
                              style={[
                                styles.turnBubble,
                                styles.agentBubble,
                                { backgroundColor: colors.surfaceMuted, borderColor: colors.line },
                              ]}
                            >
                              <Text style={[styles.turnRole, { color: colors.primary }]}>Sahayak</Text>
                              <Text style={[styles.turnText, { color: colors.ink }]}>{streamingCaption}</Text>
                            </View>
                          ) : null}
                        </ScrollView>
                      ) : null}

                      <View style={styles.askRow}>
                        <TextInput
                          accessibilityLabel="Ask about a button or field"
                          maxLength={400}
                          onChangeText={(value) => {
                            setTextQuestion(value);
                            noteLiveActivity();
                          }}
                          onSubmitEditing={() => sendPrompt(textQuestion)}
                          placeholder="Ask about any button or field (free)…"
                          placeholderTextColor={colors.muted}
                          returnKeyType="send"
                          style={[
                            styles.askInput,
                            { backgroundColor: colors.inputBg, borderColor: colors.line, color: colors.ink },
                          ]}
                          value={textQuestion}
                        />
                        <ScalePressable
                          disabled={!textQuestion.trim() || turnBusy}
                          onPress={() => sendPrompt(textQuestion)}
                          style={[styles.askSendButton, { backgroundColor: colors.primary }]}
                        >
                          <Text style={[styles.askSendText, { color: colors.onPrimary }]}>Ask</Text>
                        </ScalePressable>
                      </View>
                    </>
                  ) : null}

                  {isAdult ? (
                    <View style={[styles.contextRow, { borderTopColor: colors.line }]}>
                      <View style={styles.contextCopy}>
                        <Text style={[styles.contextTitle, { color: colors.ink }]}>
                          Share screen labels with guide
                        </Text>
                        <Text style={[styles.contextSub, { color: colors.muted }]}>
                          Sent only when you ask in Free/Flash mode (0 background tokens). Passwords, OTPs & Aadhaar excluded.
                        </Text>
                      </View>
                      {sharing ? (
                        <ScalePressable
                          onPress={requestPageContext}
                          style={[styles.syncNowButton, { backgroundColor: colors.primarySoft }]}
                        >
                          <Text style={[styles.syncNowText, { color: colors.primary }]}>Sync now</Text>
                        </ScalePressable>
                      ) : null}
                      <Switch
                        accessibilityLabel="Share page context"
                        onValueChange={toggleSharing}
                        thumbColor={sharing ? colors.primary : colors.surfaceElevated}
                        trackColor={{ false: colors.lineStrong, true: colors.primarySoft }}
                        value={sharing}
                      />
                    </View>
                  ) : null}
                </ScrollView>
              ) : null}

              {compactCaption ? (
                <Pressable
                  onPress={() => setDrawerOpen((open) => !open)}
                  style={[
                    styles.liveCaptionBar,
                    { backgroundColor: colors.surfaceMuted, borderLeftColor: colors.primary },
                  ]}
                >
                  <Text numberOfLines={2} style={[styles.liveCaptionText, { color: colors.ink }]}>
                    {compactCaption}
                  </Text>
                </Pressable>
              ) : null}

              <View style={styles.voiceHeader}>
                <ScalePressable
                  disabled={isProfileLoading || !isAdult || turnBusy}
                  onPress={isLiveMode ? () => void startLiveCall() : handleEconomyMicPress}
                  pressScale={0.93}
                >
                  <PulseVoiceOrb size={36} state={orbState} />
                </ScalePressable>

                <View style={styles.voiceHeading}>
                  <Text numberOfLines={1} style={[styles.voiceTitle, { color: colors.ink }]}>
                    {voiceStatusLabel}
                  </Text>
                  <Text numberOfLines={1} style={[styles.voiceStatus, { color: colors.muted }]}>
                    {!isAdult && !isProfileLoading
                      ? 'Voice off for under-18'
                      : !sharing
                        ? 'Screen sync paused'
                        : focusedFieldLabel
                          ? `Field: ${focusedFieldLabel}`
                          : liveContextLabel}
                  </Text>
                </View>

                <View style={styles.voiceButtons}>
                  {isLiveMode ? (
                    liveConnected ? (
                      <>
                        <ScalePressable
                          onPress={() => setMuted(!isMuted)}
                          style={[styles.muteButton, { backgroundColor: colors.primarySoft }]}
                        >
                          <Text style={[styles.muteText, { color: colors.primary }]}>
                            {isMuted ? 'Unmute' : 'Mute'}
                          </Text>
                        </ScalePressable>
                        <ScalePressable
                          onPress={() => {
                            stopLiveCall('Live Call ended · tap Start Call');
                            setVoiceError('');
                          }}
                          style={[styles.endButton, { backgroundColor: colors.dangerSoft }]}
                        >
                          <Text style={[styles.endText, { color: colors.danger }]}>End</Text>
                        </ScalePressable>
                      </>
                    ) : (
                      <ScalePressable
                        disabled={isProfileLoading || !isAdult || liveBusy}
                        onPress={() => void startLiveCall()}
                        style={[styles.startButton, { backgroundColor: colors.primary }]}
                      >
                        {liveBusy ? (
                          <ActivityIndicator color={colors.onPrimary} size="small" />
                        ) : (
                          <Text style={[styles.startText, { color: colors.onPrimary }]}>
                            {isProfileLoading ? 'Checking…' : !isAdult ? 'Voice off' : 'Start Call'}
                          </Text>
                        )}
                      </ScalePressable>
                    )
                  ) : bridgeState === 'listening' ? (
                    <ScalePressable
                      onPress={() => bridgeRef.current?.stopListening()}
                      style={[styles.endButton, { backgroundColor: colors.dangerSoft }]}
                    >
                      <Text style={[styles.endText, { color: colors.danger }]}>Stop</Text>
                    </ScalePressable>
                  ) : (
                    <ScalePressable
                      disabled={isProfileLoading || !isAdult || turnBusy}
                      onPress={handleEconomyMicPress}
                      style={[
                        styles.startButton,
                        {
                          backgroundColor: bridgeState === 'speaking' ? colors.accent : colors.primary,
                        },
                      ]}
                    >
                      {turnBusy ? (
                        <ActivityIndicator color={colors.onPrimary} size="small" />
                      ) : (
                        <Text
                          style={[
                            styles.startText,
                            { color: bridgeState === 'speaking' ? colors.accentInk : colors.onPrimary },
                          ]}
                        >
                          {isProfileLoading
                            ? 'Checking…'
                            : !isAdult
                              ? 'Voice off'
                              : bridgeState === 'recording'
                                ? 'Send now'
                                : bridgeState === 'speaking'
                                  ? 'Interrupt'
                                  : 'Speak'}
                        </Text>
                      )}
                    </ScalePressable>
                  )}

                  <ScalePressable
                    accessibilityLabel={drawerOpen ? 'Collapse tools' : 'Expand tools'}
                    onPress={() => setDrawerOpen((open) => !open)}
                    style={[styles.expandButton, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <Text style={[styles.expandText, { color: colors.primary }]}>
                      {drawerOpen ? '▼' : '▲'}
                    </Text>
                  </ScalePressable>
                </View>
              </View>

              {voiceError ? (
                <Text accessibilityRole="alert" style={[styles.voiceError, { color: colors.danger }]}>
                  {voiceError}
                </Text>
              ) : null}
              {browserError ? (
                <Text accessibilityRole="alert" style={[styles.browserError, { color: colors.danger }]}>
                  {browserError}
                </Text>
              ) : null}
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    alignItems: 'center',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 5,
    minHeight: 52,
    paddingHorizontal: 10,
  },
  backButton: { alignItems: 'center', height: 36, justifyContent: 'center', width: 28 },
  backGlyph: { fontSize: 30, lineHeight: 33 },
  heading: { flex: 1, minWidth: 0 },
  headingTitle: { fontSize: 12, fontWeight: '800' },
  hostText: { fontSize: 9, marginTop: 2 },
  navButton: {
    alignItems: 'center',
    borderRadius: 9,
    height: 32,
    justifyContent: 'center',
    width: 30,
  },
  navText: { fontSize: 14, fontWeight: '800' },
  pdfBanner: {
    alignItems: 'center',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pdfBannerText: { flex: 1, fontSize: 10, fontWeight: '800' },
  pdfButton: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  pdfButtonText: { fontSize: 10, fontWeight: '800' },
  pdfAiButton: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  pdfAiButtonText: { fontSize: 10, fontWeight: '800' },
  browserContainer: { flex: 1, minHeight: 200 },
  webview: { flex: 1 },
  webLoading: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  assistantPanel: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  drawerScroll: {
    borderBottomWidth: 1,
    marginBottom: 8,
    maxHeight: 350,
    paddingBottom: 10,
  },
  tierHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  tierHeading: { fontSize: 11, fontWeight: '800' },
  tierCreditNote: { fontSize: 10, fontWeight: '800' },
  tierRow: { flexDirection: 'row', gap: 6, marginBottom: 11 },
  tierPill: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 6 },
  tierPillLabel: { fontSize: 10, fontWeight: '800' },
  tierPillSub: { fontSize: 8, marginTop: 2 },
  liveCaptionBar: {
    borderLeftWidth: 3,
    borderRadius: 10,
    marginBottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  liveCaptionText: { fontSize: 11, lineHeight: 16 },
  voiceHeader: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  voiceHeading: { flex: 1, minWidth: 0 },
  voiceTitle: { fontSize: 12, fontWeight: '800' },
  voiceStatus: { fontSize: 10, marginTop: 2 },
  voiceButtons: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  startButton: {
    alignItems: 'center',
    borderRadius: 11,
    justifyContent: 'center',
    minWidth: 74,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  startText: { fontSize: 11, fontWeight: '800' },
  muteButton: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  muteText: { fontSize: 10, fontWeight: '800' },
  endButton: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  endText: { fontSize: 11, fontWeight: '800' },
  expandButton: {
    alignItems: 'center',
    borderRadius: 10,
    height: 32,
    justifyContent: 'center',
    width: 30,
  },
  expandText: { fontSize: 10, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  summaryRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 8 },
  summaryHeading: { flex: 1 },
  summaryTitle: { fontSize: 11, fontWeight: '800' },
  summarySub: { fontSize: 10, lineHeight: 14, marginTop: 2 },
  summaryButton: {
    alignItems: 'center',
    borderRadius: 10,
    justifyContent: 'center',
    minHeight: 35,
    minWidth: 88,
    paddingHorizontal: 11,
  },
  summaryButtonText: { fontSize: 10, fontWeight: '800' },
  summaryCard: { borderRadius: 13, borderWidth: 1, marginBottom: 10, padding: 11 },
  summaryCardTitle: { fontSize: 10, fontWeight: '800' },
  summaryBody: { fontSize: 11, lineHeight: 16, marginTop: 5 },
  summaryPoint: { fontSize: 10, lineHeight: 15, marginTop: 3 },
  summaryMeta: { fontSize: 10, lineHeight: 14, marginTop: 4 },
  chipsRow: { gap: 6, paddingBottom: 8 },
  promptChip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  promptChipText: { fontSize: 10, fontWeight: '800' },
  transcriptList: { maxHeight: 130, marginBottom: 8 },
  transcriptListContent: { gap: 6 },
  turnBubble: { borderRadius: 11, paddingHorizontal: 10, paddingVertical: 7 },
  userBubble: { alignSelf: 'flex-end', maxWidth: '88%' },
  agentBubble: { alignSelf: 'flex-start', borderWidth: 1, maxWidth: '92%' },
  turnRole: { fontSize: 9, fontWeight: '800', marginBottom: 2 },
  turnText: { fontSize: 11, lineHeight: 16 },
  askRow: { alignItems: 'center', flexDirection: 'row', gap: 6, marginBottom: 10 },
  askInput: { borderRadius: 11, borderWidth: 1, flex: 1, fontSize: 12, height: 38, paddingHorizontal: 10 },
  askSendButton: { alignItems: 'center', borderRadius: 11, height: 38, justifyContent: 'center', paddingHorizontal: 13 },
  askSendText: { fontSize: 11, fontWeight: '800' },
  contextRow: { alignItems: 'center', borderTopWidth: 1, flexDirection: 'row', gap: 10, paddingBottom: 4, paddingTop: 9 },
  contextCopy: { flex: 1 },
  contextTitle: { fontSize: 11, fontWeight: '800' },
  contextSub: { fontSize: 9, lineHeight: 13, marginTop: 2 },
  syncNowButton: { borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 },
  syncNowText: { fontSize: 10, fontWeight: '800' },
  voiceError: { fontSize: 10, lineHeight: 14, marginTop: 6 },
  browserError: { fontSize: 10, lineHeight: 14, marginTop: 6 },
  blockedCard: { borderRadius: radii.card, borderWidth: 1, margin: 18, padding: 20 },
  blockedTitle: { fontSize: 17, fontWeight: '800' },
  blockedBody: { fontSize: 12, lineHeight: 18, marginTop: 8 },
  primaryButton: { alignItems: 'center', borderRadius: 12, marginTop: 16, paddingVertical: 13 },
  primaryButtonText: { fontSize: 13, fontWeight: '800' },
});
