export type AssistantDomain = 'scheme' | 'rights' | 'public_service' | 'grievance' | 'other';
export type AssistantTopicDomain =
  | 'scholarship'
  | 'govt_internship'
  | 'private_opportunity'
  | 'higher_studies'
  | 'healthcare'
  | 'sports'
  | 'domain_news'
  | 'general';
export type AssistantTrustTier =
  | 'reviewed_workflow'
  | 'official_source'
  | 'web_researched'
  | 'general_guidance';

export type AssistantAction = {
  title: string;
  instructions: string;
  condition: string;
  source_ids: string[];
};

export type AssistantSource = {
  source_id: string;
  title: string;
  authority: string;
  canonical_url: string;
  summary: string;
  retrieved_at: string;
  review_due_at: string;
};

export type AssistantExternalRef = {
  title: string;
  authority: string;
  url: string;
  trust_label: string;
  snippet: string;
};

export type AssistantClaim = {
  claim_id: string;
  source_id: string;
  claim_text: string;
  citation_location: string;
};

export type AssistantTurn = {
  message: string;
  domain: AssistantDomain;
  topic_domain: AssistantTopicDomain;
  trust_tier: AssistantTrustTier;
  workflow_id: string | null;
  workflow_title: string | null;
  missing_context: string[];
  clarifying_questions: string[];
  actions: AssistantAction[];
  sources: AssistantSource[];
  claims: AssistantClaim[];
  external_references: AssistantExternalRef[];
  follow_up_prompts: string[];
  verified: boolean;
  verification_notice: string;
};

const domains: AssistantDomain[] = ['scheme', 'rights', 'public_service', 'grievance', 'other'];
const topicDomains: AssistantTopicDomain[] = [
  'scholarship', 'govt_internship', 'private_opportunity', 'higher_studies',
  'healthcare', 'sports', 'domain_news', 'general',
];
const trustTiers: AssistantTrustTier[] = [
  'reviewed_workflow', 'official_source', 'web_researched', 'general_guidance',
];
const officialHosts = ['scholarships.gov.in', 'pfms.nic.in', 'pgportal.gov.in'];

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parseAssistantTurn(value: unknown): AssistantTurn {
  if (!isObject(value)) throw new Error('The assistant returned an invalid response.');
  if (
    typeof value.message !== 'string' ||
    !domains.includes(value.domain as AssistantDomain) ||
    !(value.workflow_id === null || typeof value.workflow_id === 'string') ||
    !(value.workflow_title === null || typeof value.workflow_title === 'string') ||
    !Array.isArray(value.missing_context) ||
    !Array.isArray(value.clarifying_questions) ||
    !Array.isArray(value.actions) ||
    !Array.isArray(value.sources) ||
    !Array.isArray(value.claims) ||
    typeof value.verified !== 'boolean' ||
    typeof value.verification_notice !== 'string'
  ) throw new Error('The assistant returned an invalid response.');

  const sources = value.sources.map((raw): AssistantSource => {
    if (!isObject(raw)) throw new Error('The assistant returned an invalid source.');
    const source = raw as unknown as AssistantSource;
    if (
      typeof source.source_id !== 'string' ||
      typeof source.title !== 'string' ||
      typeof source.authority !== 'string' ||
      typeof source.summary !== 'string' ||
      typeof source.retrieved_at !== 'string' ||
      typeof source.review_due_at !== 'string' ||
      typeof source.canonical_url !== 'string'
    ) throw new Error('The assistant returned an invalid source.');
    const url = new URL(source.canonical_url);
    if (url.protocol !== 'https:' || !officialHosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
      throw new Error('The assistant returned an unapproved source URL.');
    }
    return source;
  });

  const sourceIds = new Set(sources.map((source) => source.source_id));
  const actions = value.actions.map((raw): AssistantAction => {
    if (!isObject(raw)) throw new Error('The assistant returned an invalid action.');
    const action = raw as unknown as AssistantAction;
    if (
      typeof action.title !== 'string' ||
      typeof action.instructions !== 'string' ||
      typeof action.condition !== 'string' ||
      !Array.isArray(action.source_ids) ||
      !action.source_ids.every((id) => typeof id === 'string' && sourceIds.has(id))
    ) throw new Error('The assistant returned an invalid action.');
    return action;
  });

  const claims = value.claims.map((raw): AssistantClaim => {
    if (!isObject(raw)) throw new Error('The assistant returned an invalid source claim.');
    const claim = raw as unknown as AssistantClaim;
    if (
      typeof claim.claim_id !== 'string' ||
      typeof claim.source_id !== 'string' ||
      !sourceIds.has(claim.source_id) ||
      typeof claim.claim_text !== 'string' ||
      typeof claim.citation_location !== 'string'
    ) throw new Error('The assistant returned an invalid source claim.');
    return claim;
  });

  if (!value.missing_context.every((field) => typeof field === 'string') || !value.clarifying_questions.every((question) => typeof question === 'string')) {
    throw new Error('The assistant returned invalid follow-up questions.');
  }
  if (value.verified && (sources.length === 0 || claims.length === 0 || actions.length === 0)) {
    throw new Error('The assistant marked unsupported guidance as verified.');
  }

  const externalReferences: AssistantExternalRef[] = Array.isArray(value.external_references)
    ? value.external_references.flatMap((raw): AssistantExternalRef[] => {
        if (!isObject(raw)) return [];
        const ref = raw as Partial<AssistantExternalRef>;
        if (typeof ref.title !== 'string' || typeof ref.url !== 'string') return [];
        try {
          const parsed = new URL(ref.url);
          if (parsed.protocol !== 'https:') return [];
        } catch {
          return [];
        }
        return [{
          title: ref.title,
          authority: typeof ref.authority === 'string' ? ref.authority : 'External portal',
          url: ref.url,
          trust_label: typeof ref.trust_label === 'string' ? ref.trust_label : 'Web Result',
          snippet: typeof ref.snippet === 'string' ? ref.snippet : '',
        }];
      })
    : [];

  const followUpPrompts: string[] = Array.isArray(value.follow_up_prompts)
    ? value.follow_up_prompts.filter((p): p is string => typeof p === 'string').slice(0, 4)
    : [];

  const topicDomain = topicDomains.includes(value.topic_domain as AssistantTopicDomain)
    ? (value.topic_domain as AssistantTopicDomain)
    : 'general';

  const trustTier = trustTiers.includes(value.trust_tier as AssistantTrustTier)
    ? (value.trust_tier as AssistantTrustTier)
    : value.verified
      ? 'reviewed_workflow'
      : 'general_guidance';

  return {
    message: value.message,
    domain: value.domain as AssistantDomain,
    topic_domain: topicDomain,
    trust_tier: trustTier,
    workflow_id: value.workflow_id as string | null,
    workflow_title: value.workflow_title as string | null,
    missing_context: value.missing_context as string[],
    clarifying_questions: value.clarifying_questions as string[],
    actions,
    sources,
    claims,
    external_references: externalReferences,
    follow_up_prompts: followUpPrompts,
    verified: value.verified,
    verification_notice: value.verification_notice,
  };
}

export async function sendAssistantTurn(
  message: string,
  accessToken: string,
  options: { domainHint?: AssistantTopicDomain } = {},
): Promise<AssistantTurn> {
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
  const apiKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!baseUrl || !apiKey) {
    throw new Error('This build is missing its hosted assistant configuration. Install the latest Sahayak build.');
  }

  const response = await fetch(`${baseUrl}/assistant-turn`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: apiKey,
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      message,
      language: 'en',
      ...(options.domainHint ? { domain_hint: options.domainHint } : {}),
    }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { detail?: string } | null;
    throw new Error(body?.detail || 'The assistant service could not process that request.');
  }

  return parseAssistantTurn(await response.json());
}
