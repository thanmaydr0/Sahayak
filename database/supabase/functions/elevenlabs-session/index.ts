const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function publishableKey(): string | undefined {
  const keySet = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (keySet) {
    try {
      const keys = JSON.parse(keySet) as Record<string, string>;
      if (typeof keys.default === "string" && keys.default.length > 0) return keys.default;
    } catch {
      // Fall back to the legacy environment name used by existing projects.
    }
  }
  return Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { error: "Method not allowed." });

  const authorization = request.headers.get("Authorization") || "";
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
  const apiKey = publishableKey();
  if (!accessToken || !supabaseUrl || !apiKey) {
    return jsonResponse(401, { error: "Sign in again to start voice help." });
  }

  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: apiKey, Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!userResponse?.ok) return jsonResponse(401, { error: "Your session is invalid or expired." });
  const user = await userResponse.json().catch(() => null) as { id?: string } | null;
  if (!user?.id) return jsonResponse(401, { error: "Your session is invalid or expired." });

  const profileResponse = await fetch(
    `${supabaseUrl}/rest/v1/student_scholarship_profiles?select=adult_attested&user_id=eq.${encodeURIComponent(user.id)}&limit=1`,
    {
      headers: { apikey: apiKey, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    },
  ).catch(() => null);
  if (!profileResponse?.ok) return jsonResponse(503, { error: "Your student profile could not be checked." });
  const profiles = await profileResponse.json().catch(() => null) as Array<{ adult_attested?: boolean }> | null;
  if (!Array.isArray(profiles) || profiles[0]?.adult_attested !== true) {
    return jsonResponse(403, { error: "Voice sessions are available for adult profiles only." });
  }

  const elevenLabsApiKey = Deno.env.get("ELEVENLABS_API_KEY");
  const agentId = Deno.env.get("ELEVENLABS_AGENT_ID");
  if (!elevenLabsApiKey || !agentId) {
    return jsonResponse(503, { error: "The ElevenLabs voice service is not configured." });
  }

  const tokenResponse = await fetch(
    `https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`,
    {
      method: "GET",
      headers: { "xi-api-key": elevenLabsApiKey },
      signal: AbortSignal.timeout(15_000),
    },
  ).catch(() => null);
  if (!tokenResponse?.ok) return jsonResponse(502, { error: "ElevenLabs could not create a voice session." });

  const tokenPayload = await tokenResponse.json().catch(() => null) as { token?: string } | null;
  if (!tokenPayload?.token || tokenPayload.token.length < 20) {
    return jsonResponse(502, { error: "ElevenLabs returned an invalid voice session." });
  }

  return jsonResponse(200, { token: tokenPayload.token });
});
