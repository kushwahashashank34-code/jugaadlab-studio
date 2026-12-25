/**
 * Cloudflare Function: POST /api/feedback
 * Lets students submit bug reports, ideas, or praise safely.
 * - Saves to Cloudflare KV (`env.USER_DATA`) when bound.
 * - Optionally forwards to `env.FEEDBACK_WEBHOOK_URL` (Discord/Slack/Apps Script).
 * - Always logs structured JSON so it shows in Worker Logs even without KV.
 */

import { buildCorsHeaders } from "./health.js";

const fbBuckets = new Map();
const ALLOWED_TYPES = new Set(["bug", "idea", "praise"]);

function allowFeedback(ip) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000; // 1 hour
  let list = fbBuckets.get(ip) || [];
  list = list.filter((ts) => now - ts < windowMs);
  if (list.length >= 10) return false;
  list.push(now);
  fbBuckets.set(ip, list);
  if (fbBuckets.size > 1000) {
    for (const [k, v] of fbBuckets) {
      if (!v.some((ts) => now - ts < windowMs)) fbBuckets.delete(k);
    }
  }
  return true;
}

export async function onRequestOptions(context) {
  const { headers } = buildCorsHeaders(context.request, context.env);
  return new Response(null, { status: 204, headers });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const { headers, allowed } = buildCorsHeaders(request, env);

  if (!allowed) {
    return new Response(JSON.stringify({ error: "Origin not allowed." }), { status: 403, headers });
  }

  const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "local";
  if (!allowFeedback(ip)) {
    return new Response(JSON.stringify({ error: "Bahut zyada reports bhej diye — thodi der baad try karo." }), { status: 429, headers });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body." }), { status: 400, headers });
  }

  const type = ALLOWED_TYPES.has(body?.type) ? body.type : "bug";
  const message = String(body?.message || "").trim().slice(0, 1500);
  if (message.length < 3) {
    return new Response(JSON.stringify({ error: "Please write at least a few words." }), { status: 400, headers });
  }

  const record = {
    id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    message,
    contact: String(body?.contact || "").trim().slice(0, 120),
    pageUrl: String(body?.pageUrl || "").slice(0, 200),
    userAgent: String(request.headers.get("User-Agent") || "").slice(0, 200),
    errors: Array.isArray(body?.errors)
      ? body.errors.slice(-5).map((e) => String(e || "").slice(0, 300))
      : [],
    createdAt: new Date().toISOString(),
  };

  let savedTo = "log";
  if (env?.USER_DATA && typeof env.USER_DATA.put === "function") {
    try {
      await env.USER_DATA.put(`feedback:${record.id}`, JSON.stringify(record), {
        expirationTtl: 60 * 60 * 24 * 90,
      });
      savedTo = "kv";
    } catch {
      savedTo = "log";
    }
  }

  if (env?.FEEDBACK_WEBHOOK_URL && /^https:\/\//i.test(String(env.FEEDBACK_WEBHOOK_URL))) {
    try {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 5000);
      try {
        await fetch(String(env.FEEDBACK_WEBHOOK_URL), {
          method: "POST",
          signal: ac.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: `[JugaadLab ${record.type.toUpperCase()}] ${record.message}${record.contact ? ` (from: ${record.contact})` : ""}`,
            record,
          }),
        });
      } finally {
        clearTimeout(t);
      }
      if (savedTo === "log") savedTo = "webhook";
    } catch {
      // Keep non-fatal so student always sees confirmation
    }
  }

  console.log("FEEDBACK_RECEIVED", JSON.stringify(record));

  return new Response(
    JSON.stringify({ ok: true, id: record.id, savedTo }),
    { status: 200, headers }
  );
}
