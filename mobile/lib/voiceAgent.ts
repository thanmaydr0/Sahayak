import type { BrowserSnapshot } from '@/lib/browserContext';
import { cleanPageContext } from '@/lib/scholarships';
import { supabase } from '@/lib/supabase';

export type VoiceTier = 'free' | 'elevenlabs_flash' | 'elevenlabs_live';

export type VoiceAudioChunk = {
  base64: string;
  mime: string;
};

export type VoiceHistoryTurn = {
  role: 'user' | 'agent';
  text: string;
};

export type VoiceResultCard = {
  title: string;
  organization: string;
  kind: string;
  benefit_or_stipend: string | null;
  deadline: string | null;
  official_url: string;
  application_url: string | null;
  guideline_url: string | null;
  summary: string;
  match_reason: string;
};

export type VoiceTurnResult = {
  emptyAudio: boolean;
  transcript: string;
  spokenReply: string;
  displayReply: string;
  followUps: string[];
  results: VoiceResultCard[];
  audioChunks: VoiceAudioChunk[];
  ttsProvider: string;
  estimatedElevenLabsCredits: number;
  cached?: boolean;
};

type CachedTurnEntry = {
  expiresAt: number;
  value: VoiceTurnResult;
};

const CACHE_TTL_MS = 12 * 60 * 1000;
const turnCache = new Map<string, CachedTurnEntry>();

export const VOICE_TIER_OPTIONS: Array<{
  id: VoiceTier;
  label: string;
  shortNote: string;
}> = [
  { id: 'free', label: 'Free Voice', shortNote: '0 ElevenLabs credits' },
  { id: 'elevenlabs_flash', label: 'HD Flash', shortNote: '~92% fewer credits' },
  { id: 'elevenlabs_live', label: 'Live Call', shortNote: 'Continuous WebRTC' },
];

function hashSignature(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function buildTextCacheKey(
  tier: VoiceTier,
  mode: 'browser' | 'counselor',
  text: string,
  screenContext: string,
  researchContext: string,
): string {
  const normText = text.toLowerCase().replace(/\s+/g, ' ').trim();
  const ctxHash = hashSignature(`${screenContext.slice(0, 1200)}|${researchContext.slice(0, 1200)}`);
  return `${tier}:${mode}:${normText}:${ctxHash}`;
}

function getCachedTurn(key: string): VoiceTurnResult | null {
  const entry = turnCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    turnCache.delete(key);
    return null;
  }
  return { ...entry.value, cached: true };
}

function setCachedTurn(key: string, value: VoiceTurnResult) {
  if (value.emptyAudio || !value.spokenReply) return;
  if (turnCache.size >= 28) {
    const oldest = turnCache.keys().next().value;
    if (oldest) turnCache.delete(oldest);
  }
  turnCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

export function clearVoiceTurnCache() {
  turnCache.clear();
}

export function buildLocalBrowserFallbackReply(
  question: string,
  snapshot: BrowserSnapshot | null,
): { spokenReply: string; displayReply: string } {
  if (!snapshot) {
    return {
      spokenReply: 'I am waiting for the page to finish loading. Once the portal appears, ask me again.',
      displayReply: 'Wait a moment for the scholarship portal page to load, then ask your question.',
    };
  }

  const actions = snapshot.navigation
    .filter((item) => item.inView && !item.disabled)
    .slice(0, 3)
    .map((item) => item.label);
  const focused = snapshot.focusedControl?.label;
  const alert = snapshot.alerts[0];

  if (alert) {
    const cleanAlert = cleanPageContext(alert, 140);
    return {
      spokenReply: `Notice on this screen: ${cleanAlert}. Check that field before moving to the next step.`,
      displayReply: `Screen notice: ${cleanAlert}${actions.length ? `\nVisible controls: ${actions.join(', ')}` : ''}`,
    };
  }

  if (focused) {
    return {
      spokenReply: `You are currently on the ${focused} field. Check the label on screen and fill only verified details before tapping continue.`,
      displayReply: `Focused field: ${focused}${snapshot.focusedControl?.hint ? `\nHint: ${snapshot.focusedControl.hint}` : ''}${actions.length ? `\nNext controls: ${actions.join(', ')}` : ''}`,
    };
  }

  if (/click|next|step/i.test(question) && actions.length) {
    return {
      spokenReply: `On ${snapshot.title || snapshot.host}, the main visible controls are ${actions.join(', ')}.`,
      displayReply: `Page: ${snapshot.title || snapshot.host}\nVisible actions: ${actions.join(', ')}`,
    };
  }

  const firstBlock = snapshot.visibleBlocks[0] ? cleanPageContext(snapshot.visibleBlocks[0], 140) : '';
  return {
    spokenReply: firstBlock
      ? `You are on ${snapshot.title || snapshot.host}. It shows: ${firstBlock}.`
      : `You are viewing ${snapshot.title || snapshot.host}. Ask about any button, field, or eligibility rule on this screen.`,
    displayReply: [
      `Page: ${snapshot.title || snapshot.host}`,
      firstBlock ? `Showing: ${firstBlock}` : '',
      actions.length ? `Controls: ${actions.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export async function runVoiceTurn(params: {
  mode: 'browser' | 'counselor';
  tier: Exclude<VoiceTier, 'elevenlabs_live'>;
  audioBase64?: string;
  audioMime?: string;
  text?: string;
  studentContext?: string;
  screenContext?: string;
  researchContext?: string;
  history?: VoiceHistoryTurn[];
}): Promise<VoiceTurnResult> {
  const {
    mode,
    tier,
    audioBase64,
    audioMime,
    text,
    studentContext = '',
    screenContext = '',
    researchContext = '',
    history = [],
  } = params;

  const trimmedText = text?.trim() || '';
  const ttsMode = tier === 'elevenlabs_flash' ? 'elevenlabs_flash' : 'free';

  if (trimmedText) {
    const cacheKey = buildTextCacheKey(tier, mode, trimmedText, screenContext, researchContext);
    const hit = getCachedTurn(cacheKey);
    if (hit) return hit;

    const result = await invokeVoiceTurnEdge({
      mode,
      tts_mode: ttsMode,
      text: trimmedText,
      student_context: studentContext,
      screen_context: screenContext,
      research_context: researchContext,
      history,
    });
    setCachedTurn(cacheKey, result);
    return result;
  }

  return invokeVoiceTurnEdge({
    mode,
    tts_mode: ttsMode,
    audio_base64: audioBase64,
    audio_mime: audioMime || 'audio/webm',
    student_context: studentContext,
    screen_context: screenContext,
    research_context: researchContext,
    history,
  });
}

async function invokeVoiceTurnEdge(payload: Record<string, unknown>): Promise<VoiceTurnResult> {
  const { data, error } = await supabase.functions.invoke<{
    empty_audio?: boolean;
    transcript?: string;
    spoken_reply?: string;
    display_reply?: string;
    follow_ups?: string[];
    results?: VoiceResultCard[];
    audio_chunks?: VoiceAudioChunk[];
    tts_provider?: string;
    estimated_elevenlabs_credits?: number;
    error?: string;
  }>('voice-turn', { body: payload });

  if (error || data?.error) {
    throw new Error(data?.error || error?.message || 'Voice turn endpoint unavailable.');
  }

  return {
    emptyAudio: Boolean(data?.empty_audio),
    transcript: data?.transcript || '',
    spokenReply: data?.spoken_reply || '',
    displayReply: data?.display_reply || data?.spoken_reply || '',
    followUps: Array.isArray(data?.follow_ups) ? data.follow_ups : [],
    results: Array.isArray(data?.results) ? data.results : [],
    audioChunks: Array.isArray(data?.audio_chunks) ? data.audio_chunks : [],
    ttsProvider: data?.tts_provider || 'device_speech',
    estimatedElevenLabsCredits: typeof data?.estimated_elevenlabs_credits === 'number'
      ? data.estimated_elevenlabs_credits
      : 0,
  };
}
