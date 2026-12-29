/**
 * Cloudflare Pages Function: GET /api/health
 * Safely reports whether server-side AI keys are configured.
 * NEVER returns secret key values or prefixes.
 */

function getConfiguredProviders(env = {}) {
  const providers = [];
  if (env.GROQ_API_KEY && String(env.GROQ_API_KEY).trim().length > 5) providers.push("groq");
  if (env.GEMINI_API_KEY && String(env.GEMINI_API_KEY).trim().length > 5) providers.push("gemini");
  if (env.OPENROUTER_API_KEY && String(env.OPENROUTER_API_KEY).trim().length > 5) providers.push("openrouter");
  if (env.OPENAI_API_KEY && String(env.OPENAI_API_KEY).trim().length > 5) providers.push("openai");
  return providers;
}

export function buildCorsHeaders(request, env = {}) {
  const origin = request.headers.get("Origin") || "";
  const reqUrl = new URL(request.url);
  const sameOrigin = origin === reqUrl.origin;
  const allowList = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const isReqLocal = /^(localhost|127\.0\.0\.1)$/i.test(reqUrl.hostname);
  const isOriginLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const allowed =
    !origin ||
    sameOrigin ||
    (isOriginLocal && (isReqLocal || allowList.length === 0)) ||
    (allowList.length > 0 && allowList.includes(origin));

  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Access-Code, X-Community-Token, X-Admin-Password",
  };
  if (origin && allowed) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  } else if (!origin && allowList.length === 0) {
    headers["Access-Control-Allow-Origin"] = reqUrl.origin;
  }
  return { headers, allowed };
}

export async function onRequestOptions(context) {
  const { headers } = buildCorsHeaders(context.request, context.env);
  return new Response(null, { status: 204, headers });
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const { headers } = buildCorsHeaders(request, env);
  const providers = getConfiguredProviders(env);
  const requiresAccessCode = Boolean(env.ACCESS_CODE && String(env.ACCESS_CODE).trim().length > 0);
  const googleClientId = env.GOOGLE_CLIENT_ID ? String(env.GOOGLE_CLIENT_ID).trim() : "";
  const authConfigured = Boolean(googleClientId.length > 10 && env.SESSION_SECRET && String(env.SESSION_SECRET).trim().length >= 16);
  const syncConfigured = Boolean(env.USER_DATA && typeof env.USER_DATA.get === "function");

  return new Response(
    JSON.stringify({
      ok: true,
      service: "JugaadLab Studio AI Proxy",
      configured: providers.length > 0,
      primaryProvider: providers[0] || null,
      providers,
      requiresAccessCode,
      streamingSupported: true,
      feedbackEnabled: true,
      authConfigured,
      googleClientId: authConfigured ? googleClientId : null,
      syncConfigured,
      version: "2.2.0",
    }),
    { status: 200, headers }
  );
}
