const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

const CATEGORY_TAGS = [
  "ai_launch",
  "software_tool",
  "hardware_chip",
  "design_infra_tool",
  "industry_trend",
  "policy_notice",
  "internship_drive",
  "research_breakthrough",
] as const;

type CategoryTag = (typeof CATEGORY_TAGS)[number];

type NewsSource = {
  id: string;
  source_slug: string;
  name: string;
  domain_slug: string;
  fetch_method: "rss" | "atom" | "json_feed" | "firecrawl";
  feed_url: string;
  poll_interval_minutes: number;
  last_fetched_at: string | null;
};

type RawFeedItem = {
  url: string;
  title: string;
  excerpt: string;
  publishedAt: string;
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
      // Legacy fallback below.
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

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function cleanText(raw: string, maxLen: number): string {
  return decodeHtmlEntities(raw)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function extractTagValue(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = block.match(regex);
  return match?.[1] ?? "";
}

function extractLinkUrl(block: string): string {
  const atomAlt = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (atomAlt?.[1]) return atomAlt[1].trim();
  const atomHref = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (atomHref?.[1]) return atomHref[1].trim();
  const rssLink = extractTagValue(block, "link");
  if (rssLink) return decodeHtmlEntities(rssLink).trim();
  return "";
}

function normalizeDate(raw: string): string {
  const cleaned = cleanText(raw, 80);
  if (!cleaned) return new Date().toISOString();
  const parsed = new Date(cleaned);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function parseRssOrAtom(xml: string, limit = 8): RawFeedItem[] {
  const isAtom = /<entry[\s>]/i.test(xml) && !/<item[\s>]/i.test(xml);
  const tag = isAtom ? "entry" : "item";
  const blocks = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${tag}>`, "gi")) ?? [];
  const items: RawFeedItem[] = [];

  for (const block of blocks.slice(0, limit * 2)) {
    const rawUrl = extractLinkUrl(block);
    if (!isSafePublicHttpsUrl(rawUrl)) continue;
    const title = cleanText(extractTagValue(block, "title"), 280);
    if (!title || title.length < 4) continue;
    const rawDesc = extractTagValue(block, "description")
      || extractTagValue(block, "summary")
      || extractTagValue(block, "content")
      || extractTagValue(block, "content:encoded");
    const excerpt = cleanText(rawDesc, 800) || title;
    const dateRaw = extractTagValue(block, "pubDate")
      || extractTagValue(block, "published")
      || extractTagValue(block, "updated")
      || extractTagValue(block, "dc:date");
    items.push({
      url: rawUrl,
      title,
      excerpt,
      publishedAt: normalizeDate(dateRaw),
    });
    if (items.length >= limit) break;
  }

  return items;
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function inferFallbackCategory(domainSlug: string, text: string): CategoryTag {
  const lower = text.toLowerCase();
  if (/\b(internship|hiring|apprentice|fellowship|cohort)\b/.test(lower)) return "internship_drive";
  if (/\b(policy|guideline|ministry|ugc|aicte|government|scheme|notification)\b/.test(lower)) return "policy_notice";
  if (domainSlug === "cse_it") {
    return /\b(ai|llm|model|gemini|gpt|claude|pytorch|transformer|agent)\b/.test(lower) ? "ai_launch" : "software_tool";
  }
  if (domainSlug === "ece_eee") return "hardware_chip";
  if (domainSlug === "civil_arch") return "design_infra_tool";
  if (domainSlug === "healthcare") return "research_breakthrough";
  return "industry_trend";
}

async function enrichWithGroq(
  groqKey: string | undefined,
  batch: Array<{ urlHash: string; domainSlug: string; sourceName: string; title: string; excerpt: string }>,
): Promise<Map<string, { studentSummary: string; whyItMatters: string; categoryTag: CategoryTag }>> {
  const out = new Map<string, { studentSummary: string; whyItMatters: string; categoryTag: CategoryTag }>();
  if (!groqKey || !batch.length) return out;

  const model = Deno.env.get("GROQ_MODEL_ID") || "openai/gpt-oss-20b";
  const schema = {
    type: "object",
    properties: {
      summaries: {
        type: "array",
        items: {
          type: "object",
          properties: {
            url_hash: { type: "string" },
            category_tag: { type: "string", enum: CATEGORY_TAGS },
            student_summary: { type: "string" },
            why_it_matters: { type: "string" },
          },
          required: ["url_hash", "category_tag", "student_summary", "why_it_matters"],
          additionalProperties: false,
        },
      },
    },
    required: ["summaries"],
    additionalProperties: false,
  };

  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        max_tokens: 2200,
        messages: [
          {
            role: "system",
            content: "Summarize domain news articles once for Indian college students in engineering, medicine, sports, and policy. For each article provide: 1) student_summary (1-2 crisp sentences, max 240 chars, factual), 2) why_it_matters (1 practical takeaway explaining skills, tools, career, or exam relevance for that branch, max 160 chars), 3) exact category_tag.",
          },
          { role: "user", content: JSON.stringify(batch) },
        ],
        response_format: { type: "json_schema", json_schema: { name: "news_digest_batch", strict: true, schema } },
      }),
      signal: AbortSignal.timeout(22_000),
    });
    if (!res.ok) return out;
    const body = await res.json().catch(() => null) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    } | null;
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== "string") return out;
    const parsed = JSON.parse(content) as { summaries?: unknown[] };
    for (const raw of parsed.summaries ?? []) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as Record<string, unknown>;
      if (typeof item.url_hash !== "string") continue;
      const categoryTag = CATEGORY_TAGS.includes(item.category_tag as CategoryTag)
        ? (item.category_tag as CategoryTag)
        : "industry_trend";
      const studentSummary = cleanText(String(item.student_summary ?? ""), 480);
      const whyItMatters = cleanText(String(item.why_it_matters ?? ""), 280);
      if (studentSummary.length >= 10) {
        out.set(item.url_hash, { studentSummary, whyItMatters, categoryTag });
      }
    }
  } catch {
    // Non-fatal fallback handled by caller.
  }
  return out;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { detail: "Use POST." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
  const publicKey = parseKeySet("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const serviceKey = parseKeySet("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  const cronSecret = Deno.env.get("SAHAYAK_CRON_SECRET");
  if (!supabaseUrl || !publicKey || !serviceKey) {
    return jsonResponse(503, { detail: "News service configuration is incomplete." });
  }

  const providedCron = request.headers.get("x-cron-secret");
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  const isCronAuthorized = Boolean((cronSecret && providedCron === cronSecret) || (token && token === serviceKey));

  if (!isCronAuthorized) {
    if (!token) return jsonResponse(401, { detail: "Sign in to refresh feeds." });
    const userCheck = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: publicKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
    if (!userCheck?.ok) return jsonResponse(401, { detail: "Invalid session." });
  }

  const input = await request.json().catch(() => ({})) as { domain_slug?: unknown; force?: unknown };
  const requestedDomain = typeof input.domain_slug === "string" ? input.domain_slug.slice(0, 40) : "";
  const force = isCronAuthorized && input.force === true;

  const sourcesUrl = new URL(`${supabaseUrl}/rest/v1/news_sources`);
  const srcParams: Record<string, string> = { is_active: "eq.true", select: "*" };
  if (requestedDomain && requestedDomain !== "all") {
    srcParams.domain_slug = `eq.${requestedDomain}`;
  }
  sourcesUrl.search = new URLSearchParams(srcParams).toString();

  const srcRes = await fetch(sourcesUrl, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);

  if (!srcRes?.ok) return jsonResponse(502, { detail: "Could not read news sources." });
  const allSources = (await srcRes.json().catch(() => [])) as NewsSource[];

  const nowMs = Date.now();
  const dueSources = allSources.filter((src) => {
    if (force || !src.last_fetched_at) return true;
    const minIntervalMs = Math.max(15, src.poll_interval_minutes || 60) * 60_000;
    return nowMs - new Date(src.last_fetched_at).getTime() >= minIntervalMs;
  }).slice(0, 12);

  if (!dueSources.length) {
    return jsonResponse(200, { ingested: 0, due_sources: 0, status: "fresh_cache" });
  }

  const candidateRows: Array<{
    source: NewsSource;
    item: RawFeedItem;
    urlHash: string;
  }> = [];

  await Promise.all(
    dueSources.map(async (source) => {
      try {
        if (source.fetch_method === "firecrawl") {
          await fetch(`${supabaseUrl}/rest/v1/news_sources?id=eq.${source.id}`, {
            method: "PATCH",
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ last_fetched_at: new Date().toISOString(), last_status: "skipped_firecrawl_budget" }),
            signal: AbortSignal.timeout(5_000),
          }).catch(() => null);
          return;
        }

        const feedRes = await fetch(source.feed_url, {
          headers: { "User-Agent": "SahayakStudentFeed/1.3 (+https://sahayak.app)" },
          signal: AbortSignal.timeout(10_000),
        });
        const ok = feedRes.ok;
        const xmlText = ok ? await feedRes.text() : "";
        const parsed = ok ? parseRssOrAtom(xmlText, 5) : [];

        for (const item of parsed) {
          const urlHash = await sha256Hex(item.url.split("#")[0].replace(/\/$/, ""));
          candidateRows.push({ source, item, urlHash });
        }

        await fetch(`${supabaseUrl}/rest/v1/news_sources?id=eq.${source.id}`, {
          method: "PATCH",
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            last_fetched_at: new Date().toISOString(),
            last_status: ok ? `ok:${parsed.length}` : `http_${feedRes.status}`,
          }),
          signal: AbortSignal.timeout(5_000),
        }).catch(() => null);
      } catch {
        await fetch(`${supabaseUrl}/rest/v1/news_sources?id=eq.${source.id}`, {
          method: "PATCH",
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ last_fetched_at: new Date().toISOString(), last_status: "fetch_error" }),
          signal: AbortSignal.timeout(5_000),
        }).catch(() => null);
      }
    }),
  );

  if (!candidateRows.length) {
    return jsonResponse(200, { ingested: 0, due_sources: dueSources.length, status: "no_items" });
  }

  // Dedupe existing hashes before invoking Groq so we never summarize duplicates!
  const uniqueCandidates = candidateRows.filter(
    (row, idx, arr) => arr.findIndex((other) => other.urlHash === row.urlHash) === idx,
  );
  const hashFilter = `in.(${uniqueCandidates.map((c) => c.urlHash).slice(0, 60).join(",")})`;
  const existingRes = await fetch(
    `${supabaseUrl}/rest/v1/domain_news_items?select=url_hash&url_hash=${encodeURIComponent(hashFilter)}`,
    { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, signal: AbortSignal.timeout(6_000) },
  ).catch(() => null);
  const existingRows = existingRes?.ok ? ((await existingRes.json().catch(() => [])) as Array<{ url_hash: string }>) : [];
  const existingHashes = new Set(existingRows.map((r) => r.url_hash));

  const netNew = uniqueCandidates.filter((c) => !existingHashes.has(c.urlHash)).slice(0, 14);
  if (!netNew.length) {
    return jsonResponse(200, { ingested: 0, due_sources: dueSources.length, status: "all_cached" });
  }

  const groqKey = Deno.env.get("GROQ_API_KEY");
  const enriched = await enrichWithGroq(
    groqKey,
    netNew.map((row) => ({
      urlHash: row.urlHash,
      domainSlug: row.source.domain_slug,
      sourceName: row.source.name,
      title: row.item.title,
      excerpt: row.item.excerpt.slice(0, 420),
    })),
  );

  const nowIso = new Date().toISOString();
  const rowsToInsert = netNew.map((row) => {
    const ai = enriched.get(row.urlHash);
    const fallbackSummary = row.item.excerpt.length >= 12 ? row.item.excerpt.slice(0, 260) : row.item.title;
    return {
      source_id: row.source.id,
      source_name: row.source.name,
      url_hash: row.urlHash,
      canonical_url: row.item.url,
      title: row.item.title,
      domain_slug: row.source.domain_slug,
      category_tag: ai?.categoryTag || inferFallbackCategory(row.source.domain_slug, `${row.item.title} ${row.item.excerpt}`),
      raw_excerpt: row.item.excerpt,
      student_summary: ai?.studentSummary || fallbackSummary,
      why_it_matters: ai?.whyItMatters || `Relevant update in ${row.source.domain_slug.replace(/_/g, " ")}.`,
      published_at: row.item.publishedAt,
      fetched_at: nowIso,
    };
  });

  const insertRes = await fetch(`${supabaseUrl}/rest/v1/domain_news_items`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=ignore-duplicates,return=minimal",
    },
    body: JSON.stringify(rowsToInsert),
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);

  return jsonResponse(insertRes?.ok ? 200 : 502, {
    ingested: insertRes?.ok ? rowsToInsert.length : 0,
    due_sources: dueSources.length,
    status: insertRes?.ok ? "ingested" : "insert_failed",
  });
});
