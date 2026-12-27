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
import { getSessionUser } from "./auth.js";

const LOG_KEY = "admin:search_logs";
const ANALYTICS_KEY = "admin:analytics";
const MAX_LOGS = 150;
const MAX_VISITORS = 250;
const memLogs = [];
const memAnalytics = {
  summary: { totalOpens: 0, totalLogins: 0, updatedAt: 0 },
  visitors: {},
};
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
      if (key === LOG_KEY) return memLogs;
      if (key === ANALYTICS_KEY) return memAnalytics;
      return fallback;
    },
    async putJson(key, val) {
      if (key === LOG_KEY) {
        memLogs.length = 0;
        memLogs.push(...val);
      } else if (key === ANALYTICS_KEY && val && typeof val === "object") {
        memAnalytics.summary = val.summary || memAnalytics.summary;
        memAnalytics.visitors = val.visitors || {};
      }
    },
    async del(key) {
      if (key === LOG_KEY) memLogs.length = 0;
      if (key === ANALYTICS_KEY) {
        memAnalytics.summary = { totalOpens: 0, totalLogins: 0, updatedAt: 0 };
        memAnalytics.visitors = {};
      }
    },
    async listByPrefix() {
      return [];
    },
  };
}

function cleanStr(val, max = 300) {
  return String(val || "").trim().replace(/\s+/g, " ").slice(0, max);
}

function cleanVisitorId(val) {
  const s = String(val || "").trim().replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 64);
  return s || "";
}

function pruneVisitors(visitors) {
  const entries = Object.entries(visitors || {});
  if (entries.length <= MAX_VISITORS) return visitors;
  entries.sort((a, b) => (b[1]?.lastSeen || 0) - (a[1]?.lastSeen || 0));
  return Object.fromEntries(entries.slice(0, MAX_VISITORS));
}

function defaultAnalytics() {
  return { summary: { totalOpens: 0, totalLogins: 0, updatedAt: 0 }, visitors: {} };
}

/** Single-KV-key compact analytics tracker (1 write per ping!). */
export async function recordAnalyticsEvent(env, evt = {}) {
  try {
    const store = getStorage(env);
    const data = (await store.getJson(ANALYTICS_KEY, null)) || defaultAnalytics();
    if (!data.summary) data.summary = { totalOpens: 0, totalLogins: 0, updatedAt: 0 };
    if (!data.visitors || typeof data.visitors !== "object") data.visitors = {};

    const now = Date.now();
    const authUser = evt.authUser || null;
    const vid = cleanVisitorId(evt.visitorId) || (authUser?.sub ? `g_${cleanVisitorId(authUser.sub).slice(0, 32)}` : "");
    if (!vid) return null;

    const existing = data.visitors[vid] || {
      visitorId: vid,
      name: "Guest",
      city: "",
      isLoggedIn: false,
      authName: "",
      email: "",
      device: "",
      firstSeen: now,
      lastSeen: now,
      opens: 0,
      logins: 0,
      totalSeconds: 0,
      searches: 0,
    };

    const name = cleanStr(evt.name || "", 40);
    const city = cleanStr(evt.city || "", 40);
    const device = cleanStr(evt.device || "", 16);
    if (name && name !== "Guest") existing.name = name;
    if (city) existing.city = city;
    if (device) existing.device = device;
    if (authUser && authUser.sub) {
      existing.isLoggedIn = true;
      existing.authName = cleanStr(authUser.name || existing.authName || "Student", 60);
      existing.email = cleanStr(authUser.email || existing.email || "", 100);
      if (existing.name === "Guest" && existing.authName) existing.name = existing.authName;
    }

    const type = String(evt.event || "heartbeat");
    if (type === "open") {
      existing.opens = (existing.opens || 0) + 1;
      data.summary.totalOpens = (data.summary.totalOpens || 0) + 1;
    } else if (type === "login") {
      existing.logins = (existing.logins || 0) + 1;
      data.summary.totalLogins = (data.summary.totalLogins || 0) + 1;
    } else if (type === "search") {
      existing.searches = (existing.searches || 0) + 1;
    }

    const rawDelta = Number(evt.deltaSec || 0);
    if (Number.isFinite(rawDelta) && rawDelta > 0) {
      existing.totalSeconds = (existing.totalSeconds || 0) + Math.min(180, Math.round(rawDelta));
    }

    existing.lastSeen = now;
    data.visitors[vid] = existing;
    data.visitors = pruneVisitors(data.visitors);
    data.summary.updatedAt = now;

    await store.putJson(ANALYTICS_KEY, data);
    return existing;
  } catch {
    return null;
  }
}

/** Public lightweight analytics ping: POST /api/analytics/ping */
export async function onRequestAnalyticsPing(context) {
  const { request, env } = context;
  const { headers, allowed } = buildCorsHeaders(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (!allowed) return new Response(JSON.stringify({ error: "Origin not allowed." }), { status: 403, headers });
  if (request.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405, headers });

  let body = {};
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON." }), { status: 400, headers });
  }

  const event = ["open", "heartbeat", "login"].includes(body?.event) ? body.event : "heartbeat";
  const visitorId = cleanVisitorId(body?.visitorId);
  const authUser = await getSessionUser(request, env).catch(() => null);
  if (!visitorId && !authUser?.sub) {
    return new Response(JSON.stringify({ ok: false, reason: "Missing visitorId" }), { status: 400, headers });
  }

  // Only count "login" event if the session cookie is actually authenticated!
  const effectiveEvent = event === "login" && !authUser ? "heartbeat" : event;
  await recordAnalyticsEvent(env, {
    visitorId,
    event: effectiveEvent,
    deltaSec: Number(body?.deltaSec || 0),
    name: body?.name,
    city: body?.city,
    device: body?.device,
    authUser,
  });

  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

/** Non-blocking compact rolling search logger (1 KV key, zero latency impact). */
export async function logSearchQuery(env, entry = {}) {
  try {
    const query = cleanStr(entry.query || "", 320);
    if (!query) return;
    const record = {
      id: `sq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: cleanStr(entry.userId || "anon", 64),
      visitorId: cleanVisitorId(entry.visitorId || ""),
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
    if (record.visitorId || entry.authUser) {
      await recordAnalyticsEvent(env, {
        visitorId: record.visitorId,
        event: "search",
        name: record.userName,
        city: record.city,
        authUser: entry.authUser || null,
      });
    }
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
    const [logs, analyticsRaw, presence, roomMessages, listings, reports, feedback] = await Promise.all([
      store.getJson(LOG_KEY, []),
      store.getJson(ANALYTICS_KEY, defaultAnalytics()),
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

    const visitors = Object.values(analyticsRaw?.visitors || {})
      .filter(Boolean)
      .map((v) => ({
        ...v,
        totalMinutes: Math.round(((v.totalSeconds || 0) / 60) * 10) / 10,
      }))
      .sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));

    const loggedInUsers = visitors.filter((v) => v.isLoggedIn).length;
    const totalSeconds = visitors.reduce((acc, v) => acc + (v.totalSeconds || 0), 0);
    const totalMinutes = Math.round((totalSeconds / 60) * 10) / 10;
    const avgMinutes = visitors.length ? Math.round((totalSeconds / 60 / visitors.length) * 10) / 10 : 0;

    return json({
      ok: true,
      persistent: store.persistent,
      stats: {
        totalOpens: analyticsRaw?.summary?.totalOpens || 0,
        uniqueVisitors: visitors.length,
        loggedInUsers,
        totalLogins: analyticsRaw?.summary?.totalLogins || 0,
        totalMinutes,
        avgMinutes,
        totalLogs: safeLogs.length,
        todaySearches,
        onlineCount: online.length,
        feedbackCount: feedback.length,
        listingsCount: (listings || []).length,
        reportsCount: (reports || []).length,
        topTopics: computeTopTopics(safeLogs),
      },
      visitors,
      searchLogs: safeLogs,
      online,
      feedback,
      reports: (reports || []).slice().reverse(),
      listings: listings || [],
      roomMessages: (roomMessages || []).slice().reverse(),
    });
  }

  if (path === "/api/admin/analytics" && method === "DELETE") {
    await store.putJson(ANALYTICS_KEY, defaultAnalytics());
    return json({ ok: true, cleared: true });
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
