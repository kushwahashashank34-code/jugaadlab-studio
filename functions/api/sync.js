/**
 * Cloudflare Function: GET / PUT /api/sync
 * Cloud history sync for signed-in Google users backed by Cloudflare KV (`env.USER_DATA`).
 */

import { buildCorsHeaders } from "./health.js";
import { getSessionUser, isAuthConfigured } from "./auth.js";

const MAX_SYNC_BYTES = 1800000; // ~1.8 MB safe JSON cap
const MAX_THREADS = 80;

function sanitizeSyncThreads(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_THREADS).map((t) => ({
    id: String(t?.id || `p_${Date.now()}`).slice(0, 64),
    title: String(t?.title || "Untitled Project").slice(0, 120),
    createdAt: Number(t?.createdAt) || Date.now(),
    updatedAt: Number(t?.updatedAt) || Date.now(),
    checkedSteps: t?.checkedSteps && typeof t.checkedSteps === "object" ? t.checkedSteps : {},
    blueprint: t?.blueprint || null,
    messages: Array.isArray(t?.messages)
      ? t.messages.slice(-60).map((m) => ({
          id: String(m?.id || "").slice(0, 64),
          role: m?.role === "assistant" ? "assistant" : "user",
          content: String(m?.content || "").slice(0, 12000),
          modeLabel: m?.modeLabel ? String(m.modeLabel).slice(0, 40) : undefined,
          timestamp: Number(m?.timestamp) || Date.now(),
          attachments: Array.isArray(m?.attachments)
            ? m.attachments.slice(0, 4).map((a) => ({
                name: String(a?.name || "file").slice(0, 80),
                kind: String(a?.kind || "file").slice(0, 16),
                size: Number(a?.size) || 0,
              }))
            : undefined,
        }))
      : [],
  }));
}

export async function onRequestOptions(context) {
  const { headers } = buildCorsHeaders(context.request, context.env);
  return new Response(null, { status: 204, headers });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const { headers } = buildCorsHeaders(request, env);
  if (!isAuthConfigured(env) || !env?.USER_DATA || typeof env.USER_DATA.get !== "function") {
    return new Response(
      JSON.stringify({ error: "Cloud Sync is not configured yet.", code: "SYNC_NOT_CONFIGURED" }),
      { status: 503, headers }
    );
  }
  const user = await getSessionUser(request, env);
  if (!user) {
    return new Response(JSON.stringify({ error: "Sign in required." }), { status: 401, headers });
  }
  const raw = await env.USER_DATA.get(`user:${user.sub}`);
  if (!raw) {
    return new Response(JSON.stringify({ ok: true, data: null }), { status: 200, headers });
  }
  try {
    return new Response(JSON.stringify({ ok: true, data: JSON.parse(raw) }), { status: 200, headers });
  } catch {
    return new Response(JSON.stringify({ ok: true, data: null }), { status: 200, headers });
  }
}

export async function onRequestPut(context) {
  const { request, env } = context;
  const { headers, allowed } = buildCorsHeaders(request, env);
  if (!allowed) {
    return new Response(JSON.stringify({ error: "Origin not allowed." }), { status: 403, headers });
  }
  if (!isAuthConfigured(env) || !env?.USER_DATA || typeof env.USER_DATA.put !== "function") {
    return new Response(
      JSON.stringify({ error: "Cloud Sync is not configured yet.", code: "SYNC_NOT_CONFIGURED" }),
      { status: 503, headers }
    );
  }
  const user = await getSessionUser(request, env);
  if (!user) {
    return new Response(JSON.stringify({ error: "Sign in required." }), { status: 401, headers });
  }

  let body;
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_SYNC_BYTES) {
      return new Response(JSON.stringify({ error: "Backup size exceeds cloud limit." }), { status: 413, headers });
    }
    body = JSON.parse(rawText);
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload." }), { status: 400, headers });
  }

  const payload = {
    email: user.email,
    updatedAt: Date.now(),
    threads: sanitizeSyncThreads(body?.threads),
    ownedPartIds: Array.isArray(body?.ownedPartIds)
      ? body.ownedPartIds.slice(0, 120).map((id) => String(id).slice(0, 48))
      : [],
    prefs: {
      language: ["english", "hindi", "hinglish"].includes(body?.prefs?.language) ? body.prefs.language : "hinglish",
      depth: ["quick", "smart", "detailed"].includes(body?.prefs?.depth) ? body.prefs.depth : "smart",
      theme: body?.prefs?.theme === "dark" ? "dark" : "light",
    },
  };

  await env.USER_DATA.put(`user:${user.sub}`, JSON.stringify(payload));
  return new Response(JSON.stringify({ ok: true, updatedAt: payload.updatedAt, count: payload.threads.length }), {
    status: 200,
    headers,
  });
}
