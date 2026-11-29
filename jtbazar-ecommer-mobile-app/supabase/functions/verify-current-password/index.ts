const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function getPublishableKey(): string {
  const keysJson = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (keysJson) {
    const keys = JSON.parse(keysJson) as Record<string, string>;
    if (keys.default) return keys.default;
  }
  return Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    Deno.env.get("SUPABASE_ANON_KEY") ?? "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
  let publishableKey = "";
  try {
    publishableKey = getPublishableKey();
  } catch {
    return json({ error: "server_configuration_error" }, 500);
  }
  if (!supabaseUrl || !publishableKey) return json({ error: "server_configuration_error" }, 500);
  if (req.headers.get("apikey") !== publishableKey) return json({ error: "unauthorized" }, 401);

  const authorization = req.headers.get("Authorization") ?? "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!accessToken) return json({ error: "authentication_required" }, 401);

  let currentPassword = "";
  try {
    const body = await req.json();
    currentPassword = typeof body.current_password === "string" ? body.current_password : "";
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  if (!currentPassword) return json({ error: "current_password_required" }, 400);

  // Confirm the caller's existing session with GoTrue and bind verification to that user.
  let caller: { id?: string; email?: string; is_anonymous?: boolean };
  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}` },
    });
    if (!userResponse.ok) return json({ error: "invalid_or_expired_session" }, 401);
    caller = await userResponse.json();
  } catch {
    return json({ error: "authentication_unavailable" }, 503);
  }
  if (!caller.id || !caller.email || caller.is_anonymous) {
    return json({ error: "authenticated_user_required" }, 403);
  }

  let temporaryAccessToken = "";
  let verifiedUserId = "";
  try {
    const passwordResponse = await fetch(
      `${supabaseUrl}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: { apikey: publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email: caller.email, password: currentPassword }),
      },
    );
    if (passwordResponse.status === 400 || passwordResponse.status === 401) {
      return json({ valid: false });
    }
    if (passwordResponse.status === 429) return json({ error: "rate_limited" }, 429);
    if (!passwordResponse.ok) return json({ error: "password_verification_unavailable" }, 503);

    const authData = await passwordResponse.json();
    temporaryAccessToken = typeof authData.access_token === "string" ? authData.access_token : "";
    verifiedUserId = typeof authData.user?.id === "string" ? authData.user.id : "";
  } catch {
    return json({ error: "password_verification_unavailable" }, 503);
  }

  let revoked = false;
  try {
    const logoutResponse = await fetch(`${supabaseUrl}/auth/v1/logout?scope=local`, {
      method: "POST",
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${temporaryAccessToken}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    revoked = logoutResponse.ok;
  } catch {
    revoked = false;
  } finally {
    temporaryAccessToken = "";
  }
  if (!revoked) return json({ error: "temporary_session_cleanup_failed" }, 503);
  if (!temporaryAccessToken && !verifiedUserId) return json({ valid: false });

  // Never accept a password check for a different account than the active app session.
  return json({ valid: verifiedUserId === caller.id });
});
