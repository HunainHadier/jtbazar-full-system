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

  // This endpoint is intentionally callable before a user has a session.
  // Authenticate the project client key explicitly because publishable keys are not JWTs.
  if (req.headers.get("apikey") !== publishableKey) return json({ error: "unauthorized" }, 401);

  let email = "";
  let password = "";
  try {
    const body = await req.json();
    email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
    return json({ error: "invalid_credentials" }, 401);
  }

  let temporaryAccessToken = "";
  let verifiedEmail = "";
  try {
    const passwordResponse = await fetch(
      `${supabaseUrl}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: { apikey: publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      },
    );
    if (passwordResponse.status === 429) return json({ error: "rate_limited" }, 429);
    if (passwordResponse.status >= 500) return json({ error: "authentication_unavailable" }, 503);
    if (!passwordResponse.ok) {
      // Keep account existence and credential errors indistinguishable.
      return json({ error: "invalid_credentials", message: "Email or password is incorrect." }, 401);
    }

    const authData = await passwordResponse.json();
    temporaryAccessToken = typeof authData.access_token === "string" ? authData.access_token : "";
    verifiedEmail = typeof authData.user?.email === "string" ? authData.user.email.toLowerCase() : "";
  } catch {
    return json({ error: "authentication_unavailable" }, 503);
  }

  // Revoke only the temporary password-grant session; never revoke the user's other sessions.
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
  if (!revoked) {
    // Fail closed: do not send an OTP if the temporary verification session could not be revoked.
    return json({ error: "temporary_session_cleanup_failed" }, 503);
  }
  if (!verifiedEmail || verifiedEmail !== email) {
    return json({ error: "invalid_credentials", message: "Email or password is incorrect." }, 401);
  }

  try {
    const otpResponse = await fetch(`${supabaseUrl}/auth/v1/otp`, {
      method: "POST",
      headers: { apikey: publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, create_user: false }),
    });
    if (!otpResponse.ok) return json({ error: "otp_delivery_failed" }, 502);
    return json({ challenge_valid: true, otp_sent: true });
  } catch {
    return json({ error: "otp_delivery_unavailable" }, 503);
  }
});
