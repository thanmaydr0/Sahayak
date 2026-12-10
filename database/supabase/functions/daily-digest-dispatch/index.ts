const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

type PrefRow = {
  user_id: string;
  expo_push_token: string;
  timezone: string;
  digest_enabled: boolean;
  digest_hour_local: number;
  deadline_alerts_enabled: boolean;
  last_digest_sent_on: string | null;
};

type ProfileRow = {
  user_id: string;
  academic_branch: string | null;
  interest_domains: string[] | null;
  domicile_state: string | null;
};

type NewsRow = {
  id: string;
  title: string;
  domain_slug: string;
  canonical_url: string;
};

type DeadlineRow = {
  slug: string;
  name: string;
  closes_at: string;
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

function getLocalClock(timezone: string): { hour: number; dateIso: string } {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const map = new Map(parts.map((p) => [p.type, p.value]));
    return {
      hour: Number(map.get("hour") ?? "8") % 24,
      dateIso: `${map.get("year")}-${map.get("month")}-${map.get("day")}`,
    };
  } catch {
    const ist = new Date(Date.now() + 330 * 60_000);
    return { hour: ist.getUTCHours(), dateIso: ist.toISOString().slice(0, 10) };
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { detail: "Use POST." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
  const publicKey = parseKeySet("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const serviceKey = parseKeySet("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  const cronSecret = Deno.env.get("SAHAYAK_CRON_SECRET");
  if (!supabaseUrl || !publicKey || !serviceKey) {
    return jsonResponse(503, { detail: "Notification service configuration is incomplete." });
  }

  const providedCron = request.headers.get("x-cron-secret");
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  const isCron = Boolean((cronSecret && providedCron === cronSecret) || (token && token === serviceKey));

  let testUserId: string | null = null;
  if (!isCron) {
    if (!token) return jsonResponse(401, { detail: "Sign in to manage or test digest delivery." });
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: publicKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
    if (!userRes?.ok) return jsonResponse(401, { detail: "Session invalid." });
    const user = (await userRes.json().catch(() => null)) as { id?: string } | null;
    testUserId = user?.id ?? null;
    if (!testUserId) return jsonResponse(401, { detail: "Session invalid." });
  }

  const input = await request.json().catch(() => ({})) as { mode?: unknown };
  const isSelfTest = Boolean(testUserId && input.mode === "test_self");
  if (!isCron && !isSelfTest) {
    return jsonResponse(403, { detail: "Unauthorized dispatch mode." });
  }

  const prefsUrl = new URL(`${supabaseUrl}/rest/v1/user_notification_prefs`);
  const prefParams: Record<string, string> = {
    select: "user_id,expo_push_token,timezone,digest_enabled,digest_hour_local,deadline_alerts_enabled,last_digest_sent_on",
    expo_push_token: "not.is.null",
  };
  if (isSelfTest && testUserId) {
    prefParams.user_id = `eq.${testUserId}`;
  } else {
    prefParams.digest_enabled = "eq.true";
    prefParams.limit = "250";
  }
  prefsUrl.search = new URLSearchParams(prefParams).toString();

  const prefsRes = await fetch(prefsUrl, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  if (!prefsRes?.ok) return jsonResponse(502, { detail: "Failed to query notification preferences." });

  const allPrefs = (await prefsRes.json().catch(() => [])) as PrefRow[];
  const duePrefs = allPrefs.filter((pref) => {
    if (!pref.expo_push_token?.startsWith("ExponentPushToken[")) return false;
    if (isSelfTest) return true;
    const clock = getLocalClock(pref.timezone);
    return clock.hour === pref.digest_hour_local && pref.last_digest_sent_on !== clock.dateIso;
  });

  if (!duePrefs.length) {
    return jsonResponse(200, { sent: 0, status: isSelfTest ? "no_push_token_registered" : "none_due" });
  }

  // Fetch recent domain news + upcoming deadlines once per batch
  const sinceIso = new Date(Date.now() - 48 * 60 * 60_000).toISOString();
  const todayIso = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const weekOutIso = new Date(Date.now() + (7 * 24 * 60 + 330) * 60_000).toISOString().slice(0, 10);

  const [newsRes, deadRes, profRes] = await Promise.all([
    fetch(
      `${supabaseUrl}/rest/v1/domain_news_items?select=id,title,domain_slug,canonical_url&published_at=gte.${encodeURIComponent(sinceIso)}&order=published_at.desc&limit=80`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, signal: AbortSignal.timeout(6_000) },
    ).catch(() => null),
    fetch(
      `${supabaseUrl}/rest/v1/scholarship_programs?select=slug,name,closes_at&is_published=eq.true&application_status=eq.open&closes_at=gte.${todayIso}&closes_at=lte.${weekOutIso}&limit=10`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, signal: AbortSignal.timeout(6_000) },
    ).catch(() => null),
    fetch(
      `${supabaseUrl}/rest/v1/student_scholarship_profiles?select=user_id,academic_branch,interest_domains,domicile_state&user_id=in.(${duePrefs.map((p) => p.user_id).join(",")})`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, signal: AbortSignal.timeout(6_000) },
    ).catch(() => null),
  ]);

  const recentNews = newsRes?.ok ? ((await newsRes.json().catch(() => [])) as NewsRow[]) : [];
  const urgentDeadlines = deadRes?.ok ? ((await deadRes.json().catch(() => [])) as DeadlineRow[]) : [];
  const profileRows = profRes?.ok ? ((await profRes.json().catch(() => [])) as ProfileRow[]) : [];
  const profileMap = new Map(profileRows.map((p) => [p.user_id, p]));

  const pushMessages: Array<{
    pref: PrefRow;
    localDate: string;
    message: {
      to: string;
      sound: string;
      title: string;
      body: string;
      channelId: string;
      data: Record<string, unknown>;
    };
  }> = [];

  for (const pref of duePrefs) {
    const profile = profileMap.get(pref.user_id);
    const branch = profile?.academic_branch || "cse_it";
    const interests = profile?.interest_domains ?? ["scholarships"];
    const targetDomains = new Set<string>([branch]);
    if (interests.includes("healthcare")) targetDomains.add("healthcare");
    if (interests.includes("sports")) targetDomains.add("sports");
    if (interests.includes("higher_studies")) targetDomains.add("abroad_admissions");
    if (interests.includes("private_opportunities") || interests.includes("govt_internships")) {
      targetDomains.add("startups_careers");
    }
    if (interests.includes("scholarships")) targetDomains.add("scholarships_policy");

    const topNews = recentNews.filter((item) => targetDomains.has(item.domain_slug)).slice(0, 2);
    const topDeadline = pref.deadline_alerts_enabled ? urgentDeadlines[0] : undefined;

    const headlineParts: string[] = [];
    if (topNews[0]) headlineParts.push(topNews[0].title);
    if (topDeadline) headlineParts.push(`Closing ${topDeadline.closes_at}: ${topDeadline.name}`);
    if (!headlineParts.length) {
      headlineParts.push("New student opportunities, internships & branch updates are ready in Sahayak.");
    }

    const title = isSelfTest
      ? "Sahayak Daily Digest Ready"
      : topDeadline && !topNews.length
        ? "Deadline Closing Soon"
        : "Your Daily Sahayak Brief";

    const bodyText = headlineParts.join(" · ").slice(0, 190);
    const localDate = getLocalClock(pref.timezone).dateIso;

    pushMessages.push({
      pref,
      localDate,
      message: {
        to: pref.expo_push_token,
        sound: "default",
        title,
        body: bodyText,
        channelId: "daily-digest",
        data: { route: topNews.length ? "/news" : "/(tabs)/scholarships" },
      },
    });
  }

  let sentCount = 0;
  for (let i = 0; i < pushMessages.length; i += 100) {
    const slice = pushMessages.slice(i, i + 100);
    const expoRes = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(slice.map((s) => s.message)),
      signal: AbortSignal.timeout(12_000),
    }).catch(() => null);

    const expoJson = expoRes?.ok
      ? ((await expoRes.json().catch(() => null)) as {
          data?: Array<{ status?: string; details?: { error?: string }; message?: string }>;
        } | null)
      : null;

    await Promise.all(
      slice.map(async (entry, idx) => {
        const ticket = expoJson?.data?.[idx];
        const failedNotRegistered = ticket?.details?.error === "DeviceNotRegistered";
        const ok = ticket?.status === "ok" || (!ticket && Boolean(expoRes?.ok));
        if (ok) sentCount += 1;

        if (failedNotRegistered) {
          await fetch(`${supabaseUrl}/rest/v1/user_notification_prefs?user_id=eq.${entry.pref.user_id}`, {
            method: "PATCH",
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ expo_push_token: null, updated_at: new Date().toISOString() }),
          }).catch(() => null);
        } else if (ok && !isSelfTest) {
          await fetch(`${supabaseUrl}/rest/v1/user_notification_prefs?user_id=eq.${entry.pref.user_id}`, {
            method: "PATCH",
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ last_digest_sent_on: entry.localDate, updated_at: new Date().toISOString() }),
          }).catch(() => null);
        }

        if (!isSelfTest) {
          await fetch(`${supabaseUrl}/rest/v1/notification_logs`, {
            method: "POST",
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              "Content-Type": "application/json",
              Prefer: "resolution=ignore-duplicates,return=minimal",
            },
            body: JSON.stringify({
              user_id: entry.pref.user_id,
              notification_kind: "daily_digest",
              title: entry.message.title,
              body: entry.message.body,
              payload: entry.message.data,
              sent_on_local_date: entry.localDate,
              delivery_status: ok ? "sent" : "failed",
              error_message: ok ? null : (ticket?.message || "expo_push_error").slice(0, 300),
            }),
          }).catch(() => null);
        }
      }),
    );
  }

  return jsonResponse(200, { sent: sentCount, processed: pushMessages.length });
});
