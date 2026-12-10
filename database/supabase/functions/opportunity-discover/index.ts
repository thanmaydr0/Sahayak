const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

const VALID_KINDS = [
  "all",
  "scholarship",
  "govt_internship",
  "private_opportunity",
  "higher_studies",
  "healthcare_scheme",
  "sports_grant",
] as const;

type OpportunityKindFilter = (typeof VALID_KINDS)[number];

type OpportunityProgram = {
  id: string;
  slug: string;
  title: string;
  organization: string;
  opportunity_kind: Exclude<OpportunityKindFilter, "all">;
  summary: string;
  domain_tags: string[];
  country: string;
  location_mode: string;
  degree_targets: string[];
  gender_focus: string;
  only_child_bonus: boolean;
  stipend_or_grant_text: string | null;
  application_status: string;
  deadline_date: string | null;
  is_rolling: boolean;
  official_url: string;
  source_trust: string;
  eligibility_summary: string | null;
  required_docs: string[];
  last_verified_at: string;
  match_reasons?: string[];
  score?: number;
};

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function parseKeySet(environmentName: string, legacyName: string): string | undefined {
  const keySet = Deno.env.get(environmentName);
  if (keySet) {
    try {
      const keys = JSON.parse(keySet) as Record<string, string>;
      if (typeof keys.default === "string" && keys.default.length > 0) return keys.default;
    } catch {
      // Fall back to legacy env var.
    }
  }
  return Deno.env.get(legacyName);
}

function isSafePublicHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (url.protocol !== "https:" || url.username || url.password || !host || !host.includes(".")) return false;
    if (host === "localhost" || /\.(localhost|local|internal)$/.test(host)) return false;
    if (/^(0|10|127|169\.254|192\.168)\./.test(host)) return false;
    return host !== "::1" && !host.startsWith("fe80:") && !host.startsWith("fc") && !host.startsWith("fd");
  } catch {
    return false;
  }
}

function plainText(value: unknown, limit: number): string {
  return typeof value === "string"
    ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, limit)
    : "";
}

async function authenticateUser(supabaseUrl: string, apiKey: string, accessToken: string): Promise<boolean> {
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: apiKey, Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  return response.ok;
}

function scoreAndFilterOpportunity(
  item: OpportunityProgram,
  input: {
    branch?: string;
    educationLevel?: string;
    gender?: string;
    onlyChild?: boolean;
    preferredCountries?: string[];
  },
): OpportunityProgram | null {
  if (
    item.gender_focus === "woman_or_girl" &&
    input.gender &&
    input.gender !== "woman_or_girl" &&
    input.gender !== "prefer_not_to_say"
  ) {
    return null;
  }
  if (
    item.gender_focus === "man_or_boy" &&
    input.gender &&
    input.gender !== "man_or_boy" &&
    input.gender !== "prefer_not_to_say"
  ) {
    return null;
  }

  let score = 0;
  const reasons: string[] = [];

  if (input.branch && item.domain_tags.includes(input.branch)) {
    score += 5;
    reasons.push("Matches your branch / field");
  } else if (item.domain_tags.includes("all")) {
    score += 2;
  }

  if (input.educationLevel && item.degree_targets.includes(input.educationLevel)) {
    score += 3;
    reasons.push("Fits your degree stage");
  }

  if (input.gender === "woman_or_girl" && item.gender_focus === "woman_or_girl") {
    score += 4;
    reasons.push("Dedicated women/girl track");
  }

  if (input.onlyChild && item.only_child_bonus) {
    score += 4;
    reasons.push("Only-child / single-child priority");
  }

  if (
    item.opportunity_kind === "higher_studies" &&
    input.preferredCountries?.length &&
    input.preferredCountries.some((c) => item.country.toLowerCase().includes(c.toLowerCase()))
  ) {
    score += 5;
    reasons.push(`Target destination: ${item.country}`);
  }

  if (item.source_trust === "govt_official") score += 2;
  if (item.application_status === "open") score += 2;

  return {
    ...item,
    score,
    match_reasons: reasons.length ? reasons : ["Open for student discovery"],
  };
}

async function discoverLiveOpportunities(
  firecrawlKey: string,
  groqKey: string,
  kind: OpportunityKindFilter,
  branch: string,
  educationLevel: string,
  searchQuery: string,
): Promise<OpportunityProgram[]> {
  const branchText: Record<string, string> = {
    cse_it: "computer science AI software engineering",
    ece_eee: "electronics embedded VLSI IoT hardware",
    civil_arch: "civil engineering architecture BIM infrastructure",
    mechanical: "mechanical robotics EV manufacturing",
    biotech_med: "biotechnology healthcare biomedical",
    commerce_mgmt: "management finance analytics commerce",
    arts_humanities: "policy humanities design economics",
    science_general: "science research physics mathematics",
  };

  const bWords = branchText[branch] || "college student";
  const queryMap: Record<OpportunityKindFilter, string> = {
    all: `${searchQuery || bWords} India 2026 student internship scholarship apply official`,
    scholarship: `${searchQuery || bWords} India scholarship 2026 ${educationLevel} official portal`,
    govt_internship: `India government internship ${bWords} AICTE OR MeitY OR NITI Aayog OR PSU 2026`,
    private_opportunity: `${bWords} startup company student internship India 2026 stipend apply`,
    higher_studies: `${bWords} fully funded Master's scholarship abroad for Indian students 2026 2027 DAAD Chevening Erasmus`,
    healthcare_scheme: `India government student family health insurance scheme Ayushman ABHA 2026`,
    sports_grant: `India Khelo India SAI sports scholarship athlete grant 2026 official`,
  };

  const q = queryMap[kind];
  const searchRes = await fetch("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    headers: { Authorization: `Bearer ${firecrawlKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: q.slice(0, 140),
      limit: 6,
      sources: [{ type: "web" }],
      country: kind === "higher_studies" ? undefined : "IN",
      safe: true,
      ignoreInvalidURLs: true,
      timeout: 16_000,
    }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);

  if (!searchRes?.ok) return [];
  const searchBody = await searchRes.json().catch(() => null) as { success?: boolean; data?: { web?: unknown[] } } | null;
  const webRows = Array.isArray(searchBody?.data?.web) ? searchBody.data.web : [];
  const cleanResults = webRows.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const r = raw as Record<string, unknown>;
    if (!isSafePublicHttpsUrl(r.url)) return [];
    const title = plainText(r.title, 180);
    if (!title) return [];
    return [{ title, url: r.url, description: plainText(r.description, 600) }];
  }).slice(0, 6);

  if (!cleanResults.length) return [];

  const model = Deno.env.get("GROQ_MODEL_ID") || "openai/gpt-oss-20b";
  const schema = {
    type: "object",
    properties: {
      items: {
        type: "array",
        maxItems: 5,
        items: {
          type: "object",
          properties: {
            source_index: { type: "integer" },
            title: { type: "string" },
            organization: { type: "string" },
            opportunity_kind: {
              type: "string",
              enum: ["scholarship", "govt_internship", "private_opportunity", "higher_studies", "healthcare_scheme", "sports_grant"],
            },
            summary: { type: "string" },
            country: { type: "string" },
            location_mode: { type: "string", enum: ["india", "remote", "onsite", "hybrid", "abroad"] },
            stipend_or_grant_text: { type: ["string", "null"] },
            eligibility_summary: { type: "string" },
            required_docs: { type: "array", maxItems: 4, items: { type: "string" } },
          },
          required: [
            "source_index",
            "title",
            "organization",
            "opportunity_kind",
            "summary",
            "country",
            "location_mode",
            "stipend_or_grant_text",
            "eligibility_summary",
            "required_docs",
          ],
          additionalProperties: false,
        },
      },
    },
    required: ["items"],
    additionalProperties: false,
  };

  const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        {
          role: "system",
          content: "Extract distinct concrete student opportunities (govt internships, startup roles, foreign Master's fellowships, healthcare/sports grants) from the search snippets. Never fabricate URLs or stipends not supported by snippets.",
        },
        { role: "user", content: JSON.stringify(cleanResults.map((r, i) => ({ source_index: i, ...r }))) },
      ],
      response_format: { type: "json_schema", json_schema: { name: "opportunity_leads", strict: true, schema } },
    }),
    signal: AbortSignal.timeout(18_000),
  }).catch(() => null);

  if (!groqRes?.ok) return [];
  const groqBody = await groqRes.json().catch(() => null) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  } | null;
  const content = groqBody?.choices?.[0]?.message?.content;
  if (typeof content !== "string") return [];

  let parsed: { items?: unknown[] };
  try {
    parsed = JSON.parse(content);
  } catch {
    return [];
  }
  const nowIso = new Date().toISOString();
  const leads: OpportunityProgram[] = [];
  for (const raw of parsed.items ?? []) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const idx = Number(item.source_index);
    const src = Number.isInteger(idx) && idx >= 0 && idx < cleanResults.length ? cleanResults[idx] : null;
    if (!src) continue;
    const title = plainText(item.title, 200);
    if (!title) continue;
    const host = new URL(src.url).hostname.toLowerCase();
    const trust = host.endsWith(".gov.in") || host.endsWith(".nic.in") || host.includes("europa.eu") || host.includes("daad.de")
      ? "govt_official"
      : host.endsWith(".edu") || host.endsWith(".ac.in")
        ? "university_official"
        : "aggregator";

    leads.push({
      id: `live-${kind}-${idx}-${Date.now()}`,
      slug: `live-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}`,
      title,
      organization: plainText(item.organization, 140) || host,
      opportunity_kind: (item.opportunity_kind as OpportunityProgram["opportunity_kind"]) || "govt_internship",
      summary: plainText(item.summary, 600) || src.description,
      domain_tags: branch ? [branch] : ["all"],
      country: plainText(item.country, 60) || "India",
      location_mode: (item.location_mode as string) || "india",
      degree_targets: [educationLevel || "undergraduate"],
      gender_focus: "all",
      only_child_bonus: false,
      stipend_or_grant_text: plainText(item.stipend_or_grant_text, 140) || null,
      application_status: "open",
      deadline_date: null,
      is_rolling: true,
      official_url: src.url,
      source_trust: trust,
      eligibility_summary: plainText(item.eligibility_summary, 400) || "Check eligibility directly on portal.",
      required_docs: Array.isArray(item.required_docs)
        ? item.required_docs.map((d) => plainText(d, 70)).filter(Boolean).slice(0, 4)
        : [],
      last_verified_at: nowIso,
    });
  }
  return leads;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { detail: "Use POST." });

  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
  const publicKey = parseKeySet("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const serviceKey = parseKeySet("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !supabaseUrl || !publicKey || !serviceKey || !(await authenticateUser(supabaseUrl, publicKey, token))) {
    return jsonResponse(401, { detail: "Sign in to explore opportunities." });
  }

  const input = await request.json().catch(() => null) as {
    kind?: unknown;
    branch?: unknown;
    education_level?: unknown;
    gender_eligibility?: unknown;
    only_child?: unknown;
    preferred_countries?: unknown;
    refresh?: unknown;
    query?: unknown;
  } | null;

  const kind: OpportunityKindFilter = VALID_KINDS.includes(input?.kind as OpportunityKindFilter)
    ? (input?.kind as OpportunityKindFilter)
    : "all";
  const branch = typeof input?.branch === "string" ? input.branch.slice(0, 40) : "";
  const educationLevel = typeof input?.education_level === "string" ? input.education_level.slice(0, 40) : "";
  const gender = typeof input?.gender_eligibility === "string" ? input.gender_eligibility : "";
  const onlyChild = input?.only_child === true;
  const preferredCountries = Array.isArray(input?.preferred_countries)
    ? input.preferred_countries.filter((c): c is string => typeof c === "string").slice(0, 6)
    : [];
  const refresh = input?.refresh === true;
  const searchQuery = plainText(input?.query, 100);

  // 1. Always load curated published opportunity_programs first
  const url = new URL(`${supabaseUrl}/rest/v1/opportunity_programs`);
  const queryParams: Record<string, string> = {
    is_published: "eq.true",
    select: "*",
    order: "last_verified_at.desc",
    limit: "80",
  };
  if (kind !== "all") queryParams.opportunity_kind = `eq.${kind}`;
  url.search = new URLSearchParams(queryParams).toString();

  const dbRes = await fetch(url, {
    headers: { apikey: publicKey },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  const curatedRaw = dbRes?.ok ? ((await dbRes.json().catch(() => [])) as OpportunityProgram[]) : [];

  let liveLeads: OpportunityProgram[] = [];
  let cached = false;
  let checkedAt = new Date().toISOString();

  const firecrawlKey = Deno.env.get("FIRECRAWL_API_KEY");
  const groqKey = Deno.env.get("GROQ_API_KEY");

  if (refresh || searchQuery.length >= 3) {
    const cacheKey = `${kind}|${branch || "all"}|${searchQuery.toLowerCase().slice(0, 48)}`.slice(0, 180);
    const cacheUrl = `${supabaseUrl}/rest/v1/opportunity_discovery_cache`;

    if (!refresh) {
      try {
        const checkUrl = new URL(cacheUrl);
        checkUrl.search = new URLSearchParams({
          cache_key: `eq.${cacheKey}`,
          select: "results,checked_at,expires_at",
          limit: "1",
        }).toString();
        const hitRes = await fetch(checkUrl, {
          headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
          signal: AbortSignal.timeout(5_000),
        });
        const rows = hitRes.ok ? ((await hitRes.json().catch(() => [])) as Array<{ results?: OpportunityProgram[]; checked_at?: string; expires_at?: string }>) : [];
        if (rows[0]?.results && rows[0]?.expires_at && new Date(rows[0].expires_at).getTime() > Date.now()) {
          liveLeads = rows[0].results;
          cached = true;
          checkedAt = rows[0].checked_at || checkedAt;
        }
      } catch {
        // Cache read optional.
      }
    }

    if (!liveLeads.length && firecrawlKey && groqKey) {
      liveLeads = await discoverLiveOpportunities(firecrawlKey, groqKey, kind, branch, educationLevel, searchQuery);
      if (liveLeads.length) {
        try {
          await fetch(cacheUrl, {
            method: "POST",
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              "Content-Type": "application/json",
              Prefer: "resolution=merge-duplicates,return=minimal",
            },
            body: JSON.stringify({
              cache_key: cacheKey,
              opportunity_kind: kind,
              domain_slug: branch || "all",
              results: liveLeads,
              checked_at: checkedAt,
              expires_at: new Date(Date.now() + 6 * 60 * 60_000).toISOString(),
              updated_at: checkedAt,
            }),
            signal: AbortSignal.timeout(5_000),
          });
        } catch {
          // Non-fatal cache write error.
        }
      }
    }
  }

  const seenUrls = new Set<string>();
  const combined: OpportunityProgram[] = [];
  for (const item of [...curatedRaw, ...liveLeads]) {
    if (!isSafePublicHttpsUrl(item.official_url)) continue;
    const key = item.official_url.replace(/\/$/, "");
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    const scored = scoreAndFilterOpportunity(item, {
      branch,
      educationLevel,
      gender,
      onlyChild,
      preferredCountries,
    });
    if (scored) combined.push(scored);
  }

  combined.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  return jsonResponse(200, {
    results: combined,
    cached,
    checked_at: checkedAt,
    count: combined.length,
  });
});
