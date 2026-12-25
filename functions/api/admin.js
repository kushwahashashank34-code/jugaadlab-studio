/**
 * Cloudflare Worker / Pages Function: Secure Admin Dashboard API
 * Protected strictly by `env.ADMIN_PASSWORD` (constant-time check + brute-force limit).
 *
 * Privacy-by-design:
 * - Shows AI search queries (with display name/city), feedback reports, public room,
 *   marketplace listings, community reports & online stats.
 * - NEVER exposes private 1-to-1 DMs, passwords, emails, API keys, or uploaded raw files.
 */

import { buildCorsHeaders } from "./health.js";

const LOG_KEY = "admin:search_logs";
const MAX_LOGS = 150;
const memLogs = [];
const failedAuth = new Map();

function timingSafeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length === 0 || sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

function isBruteBlocked(ip) {
  const now = Date.now();
  const win = 15 * 60 * 1000;
  const arr = (failedAuth.get(ip) || []).filter((t) => now - t < win);
  failedAuth.set(ip, arr);
  return arr.length >= 8;
}

function recordFail(ip) {
  const now = Date.now();
  const arr = (failedAuth.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  arr.push(now);
  failedAuth.set(ip, arr);
}

function getStorage(env) {
  if (env?.USER_DATA && typeof env.USER_DATA.get === "function" && typeof env.USER_DATA.put === "function") {
    return {
      persistent: true,
      async getJson(key, fallback) {
        const raw = await env.USER_DATA.get(key);
        if (!raw) return fallback;
        try { return JSON.parse(raw); } catch { return fallback; }
      },
      async putJson(key, val) {
        await env.USER_DATA.put(key, JSON.stringify(val));
      },
      async del(key) {
        if (typeof env.USER_DATA.delete === "function") await env.USER_DATA.delete(key);
      },
      async listByPrefix(prefix, limit = 50) {
        if (typeof env.USER_DATA.list !== "function") return [];
        const res = await env.USER_DATA.list({ prefix, limit });
        const keys = (res?.keys || []).map((k) => k.name).sort().reverse().slice(0, limit);
        const items = await Promise.all(
          keys.map(async (k) => {
            try {
              const raw = await env.USER_DATA.get(k);
              return raw ? JSON.parse(raw) : null;
            } catch { return null; }
          })
        );
        return items.filter(Boolean);
      },
    };
  }
  return {
    persistent: false,
    async getJson(key, fallback) {
      return key === LOG_KEY ? memLogs : fallback;
    },
    async putJson(key, val) {
      if (key === LOG_KEY) {
        memLogs.length = 0;
        memLogs.push(...val);
      }
    },
    async del(key) {
      if (key === LOG_KEY) memLogs.length = 0;
    },
    async listByPrefix() {
      return [];
    },
  };
}

function cleanStr(val, max = 300) {
  return String(val || "").trim().replace(/\s+/g, " ").slice(0, max);
}

/** Non-blocking compact rolling search logger (1 KV key, zero latency impact). */
export async function logSearchQuery(env, entry = {}) {
  try {
    const query = cleanStr(entry.query || "", 320);
    if (!query) return;
    const record = {
      id: `sq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: cleanStr(entry.userId || "anon", 48),
      userName: cleanStr(entry.userName || "Guest", 40),
      city: cleanStr(entry.city || "", 40),
      query,
      provider: cleanStr(entry.provider || "", 20),
      model: cleanStr(entry.model || "", 48),
      language: cleanStr(entry.language || "", 16),
      hasAttachments: Boolean(entry.hasAttachments),
      createdAt: Date.now(),
    };
    const store = getStorage(env);
    const logs = await store.getJson(LOG_KEY, []);
    const next = Array.isArray(logs) ? logs : [];
    next.unshift(record);
    await store.putJson(LOG_KEY, next.slice(0, MAX_LOGS));
  } catch {
    // Logging must never break AI responses!
  }
}

function computeTopTopics(logs = []) {
  const stop = new Set(["the", "and", "for", "with", "this", "that", "hai", "hain", "ka", "ki", "ke", "ko", "me", "mein", "par", "se", "aur", "kya", "kaise", "karo", "batao", "project", "banana", "make", "build", "how", "what", "why", "can", "you", "mere", "mera", "is", "in", "on", "to", "of", "a", "an", "please", "mujhe", "ek", "hi", "hello"]);
  const counts = new Map();
  for (const l of logs) {
    const words = String(l.query || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/);
    for (const w of words) {
      if (w.length < 3 || stop.has(w)) continue;
      counts.set(w, (counts.get(w) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word, count]) => ({ word, count }));
}

export async function onRequestAdmin(context) {
  const { request, env } = context;
  const { headers } = buildCorsHeaders(request, env);
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === "OPTIONS") return new Response(null, { status: 204, headers });

  const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "local";
  const adminPass = String(env?.ADMIN_PASSWORD || "").trim();
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });

  if (!adminPass || adminPass.length < 6) {
    return json(
      {
        error: "Owner has not added ADMIN_PASSWORD (min 6 chars) in Cloudflare Worker Variables & Secrets yet.",
        code: "ADMIN_NOT_CONFIGURED",
      },
      503
    );
  }

  if (isBruteBlocked(ip)) {
    return json({ error: "Too many wrong attempts. Try again in 15 minutes.", code: "LOCKED" }, 429);
  }

  const provided = String(request.headers.get("X-Admin-Password") || "").trim();
  if (!timingSafeEqual(provided, adminPass)) {
    recordFail(ip);
    return json({ error: "Wrong admin password.", code: "UNAUTHORIZED" }, 401);
  }

  const store = getStorage(env);

  if (path === "/api/admin/overview" && method === "GET") {
    const [logs, presence, roomMessages, listings, reports, feedback] = await Promise.all([
      store.getJson(LOG_KEY, []),
      store.getJson("comm:presence", {}),
      store.getJson("comm:room", []),
      store.getJson("comm:market", []),
      store.getJson("comm:reports", []),
      store.listByPrefix("feedback:", 60),
    ]);

    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const online = Object.values(presence || {})
      .filter((u) => u && now - (u.lastSeen || 0) <= 5 * 60 * 1000)
      .sort((a, b) => b.lastSeen - a.lastSeen);
    const safeLogs = Array.isArray(logs) ? logs : [];
    const todaySearches = safeLogs.filter((l) => (l.createdAt || 0) >= dayAgo).length;

    return json({
      ok: true,
      persistent: store.persistent,
      stats: {
        totalLogs: safeLogs.length,
        todaySearches,
        onlineCount: online.length,
        feedbackCount: feedback.length,
        listingsCount: (listings || []).length,
        reportsCount: (reports || []).length,
        topTopics: computeTopTopics(safeLogs),
      },
      searchLogs: safeLogs,
      online,
      feedback,
      reports: (reports || []).slice().reverse(),
      listings: listings || [],
      roomMessages: (roomMessages || []).slice().reverse(),
    });
  }

  if (path === "/api/admin/listing" && method === "DELETE") {
    const id = cleanStr(url.searchParams.get("id") || "", 64);
    const listings = await store.getJson("comm:market", []);
    const next = listings.filter((l) => l.id !== id);
    await store.putJson("comm:market", next);
    return json({ ok: true, deleted: next.length !== listings.length });
  }

  if (path === "/api/admin/room" && method === "DELETE") {
    const id = cleanStr(url.searchParams.get("id") || "", 64);
    const msgs = await store.getJson("comm:room", []);
    const next = msgs.filter((m) => m.id !== id);
    await store.putJson("comm:room", next);
    return json({ ok: true, deleted: next.length !== msgs.length });
  }

  if (path === "/api/admin/feedback" && method === "DELETE") {
    const id = cleanStr(url.searchParams.get("id") || "", 64);
    if (!id.startsWith("fb_")) return json({ error: "Invalid feedback id" }, 400);
    await store.del(`feedback:${id}`);
    return json({ ok: true, deleted: true });
  }

  if (path === "/api/admin/logs" && method === "DELETE") {
    await store.putJson(LOG_KEY, []);
    return json({ ok: true, cleared: true });
  }

  if (path === "/api/admin/reports" && method === "DELETE") {
    await store.putJson("comm:reports", []);
    return json({ ok: true, cleared: true });
  }

  return json({ error: "Not found" }, 404);
}
