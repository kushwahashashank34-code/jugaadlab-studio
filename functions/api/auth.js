/**
 * Cloudflare Function: Google (Gmail) Sign-In & Signed Session Cookie
 * Zero dependencies — uses Web Crypto API (HMAC-SHA256) + Google's official tokeninfo endpoint.
 *
 * Required Cloudflare Env Vars to enable Google Login:
 * - GOOGLE_CLIENT_ID (public Web Client ID from Google Cloud Console)
 * - SESSION_SECRET   (random 32+ char secret, encrypted)
 */

import { buildCorsHeaders } from "./health.js";

const COOKIE_NAME = "jl_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
const VALID_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

function toBase64Url(bytes) {
  let bin = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacSign(data, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return toBase64Url(sig);
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function parseCookies(header = "") {
  const out = {};
  for (const part of String(header).split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = v;
  }
  return out;
}

export function isAuthConfigured(env = {}) {
  return Boolean(
    env.GOOGLE_CLIENT_ID && String(env.GOOGLE_CLIENT_ID).trim().length > 10 &&
    env.SESSION_SECRET && String(env.SESSION_SECRET).trim().length >= 16
  );
}

export async function createSessionToken(user, secret) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: String(user.sub),
    email: String(user.email || ""),
    name: String(user.name || user.email || "Student"),
    picture: String(user.picture || ""),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SEC,
  };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSign(encoded, secret);
  return `${encoded}.${sig}`;
}

export async function getSessionUser(request, env = {}) {
  if (!isAuthConfigured(env)) return null;
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const token = cookies[COOKIE_NAME];
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = await hmacSign(encoded, String(env.SESSION_SECRET).trim());
  if (!timingSafeEqual(sig, expected)) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded)));
    if (!payload?.sub || !payload?.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      sub: String(payload.sub),
      email: String(payload.email || ""),
      name: String(payload.name || "Student"),
      picture: String(payload.picture || ""),
    };
  } catch {
    return null;
  }
}

function makeSessionCookie(value, maxAge, isHttps) {
  const parts = [
    `${COOKIE_NAME}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

export async function onRequestOptions(context) {
  const { headers } = buildCorsHeaders(context.request, context.env);
  return new Response(null, { status: 204, headers });
}

export async function onRequestGoogleLogin(context) {
  const { request, env } = context;
  const { headers, allowed } = buildCorsHeaders(request, env);
  if (!allowed) {
    return new Response(JSON.stringify({ error: "Origin not allowed." }), { status: 403, headers });
  }
  if (!isAuthConfigured(env)) {
    return new Response(
      JSON.stringify({
        error: "Owner has not added GOOGLE_CLIENT_ID and SESSION_SECRET in Cloudflare yet.",
        code: "AUTH_NOT_CONFIGURED",
      }),
      { status: 503, headers }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON." }), { status: 400, headers });
  }

  const credential = String(body?.credential || "").trim();
  if (!credential) {
    return new Response(JSON.stringify({ error: "Missing Google credential token." }), { status: 400, headers });
  }

  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 8000);
    let verifyRes;
    try {
      verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
        { signal: ac.signal }
      );
    } finally {
      clearTimeout(timer);
    }
    if (!verifyRes.ok) {
      return new Response(JSON.stringify({ error: "Invalid or expired Google token." }), { status: 401, headers });
    }
    const info = await verifyRes.json();
    const expectedClientId = String(env.GOOGLE_CLIENT_ID).trim();
    if (info.aud !== expectedClientId) {
      return new Response(JSON.stringify({ error: "Google token audience mismatch." }), { status: 401, headers });
    }
    if (!VALID_ISSUERS.has(info.iss) || String(info.email_verified) !== "true") {
      return new Response(JSON.stringify({ error: "Google account email must be verified." }), { status: 401, headers });
    }
    if (Number(info.exp || 0) < Math.floor(Date.now() / 1000)) {
      return new Response(JSON.stringify({ error: "Google token expired." }), { status: 401, headers });
    }

    const user = {
      sub: info.sub,
      email: info.email,
      name: info.name || info.given_name || info.email,
      picture: info.picture || "",
    };
    const token = await createSessionToken(user, String(env.SESSION_SECRET).trim());
    const isHttps = new URL(request.url).protocol === "https:";
    // Record verified Google login in compact admin analytics (lazy import avoids circular init order)
    try {
      const { recordAnalyticsEvent } = await import("./admin.js");
      const vid = String(body?.visitorId || "").trim().slice(0, 64);
      const task = recordAnalyticsEvent(env, {
        visitorId: vid,
        event: "login",
        authUser: user,
      });
      if (context?.ctx && typeof context.ctx.waitUntil === "function") {
        context.ctx.waitUntil(task);
      } else {
        await task;
      }
    } catch {
      // Analytics must never break Google login
    }
    return new Response(JSON.stringify({ ok: true, user }), {
      status: 200,
      headers: {
        ...headers,
        "Set-Cookie": makeSessionCookie(token, SESSION_TTL_SEC, isHttps),
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Could not verify Google login right now." }), { status: 502, headers });
  }
}

export async function onRequestMe(context) {
  const { request, env } = context;
  const { headers } = buildCorsHeaders(request, env);
  const user = await getSessionUser(request, env);
  return new Response(
    JSON.stringify({
      authenticated: Boolean(user),
      user: user || null,
      authConfigured: isAuthConfigured(env),
      syncConfigured: Boolean(env?.USER_DATA && typeof env.USER_DATA.get === "function"),
    }),
    { status: 200, headers }
  );
}

export async function onRequestLogout(context) {
  const { request, env } = context;
  const { headers, allowed } = buildCorsHeaders(request, env);
  if (!allowed) {
    return new Response(JSON.stringify({ error: "Origin not allowed." }), { status: 403, headers });
  }
  const isHttps = new URL(request.url).protocol === "https:";
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      ...headers,
      "Set-Cookie": makeSessionCookie("", 0, isHttps),
    },
  });
}
