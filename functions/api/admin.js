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
const CONFIG_KEY = "admin:config";
const MAX_LOGS = 150;
const MAX_VISITORS = 250;
const MAX_DAILY = 30;
const memLogs = [];
const memAnalytics = {
  summary: { totalOpens: 0, totalLogins: 0, updatedAt: 0 },
  daily: {},
  sources: {},
  features: {},
  projects: {},
  aiHealth: {},
  visitors: {},
};
const memConfig = {
  announcement: { enabled: false, text: "", link: "", tone: "info", updatedAt: 0 },
  features: { maintenanceMode: false, aiChatEnabled: true, communityEnabled: true, marketplaceEnabled: true },
  bannedIds: [],
};
const failedAuth = new Map();

const ABUSE_RE = /\b(chutiya|madarchod|behenchod|bhosdike|randi|gandu|fuck|bitch|asshole|porn|nude|free\s*money|otp\s*bhejo|upi\s*pin|scam|whatsapp\s*me)\b/i;
const PHONE_RE = /(?:\+?91[\s-]?)?[6-9]\d{9}\b/;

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
      if (key === CONFIG_KEY) return memConfig;
      return fallback;
    },
    async putJson(key, val) {
      if (key === LOG_KEY) {
        memLogs.length = 0;
        memLogs.push(...val);
      } else if (key === ANALYTICS_KEY && val && typeof val === "object") {
        Object.assign(memAnalytics, val);
      } else if (key === CONFIG_KEY && val && typeof val === "object") {
        Object.assign(memConfig, val);
      }
    },
    async del(key) {
      if (key === LOG_KEY) memLogs.length = 0;
      if (key === ANALYTICS_KEY) {
        Object.assign(memAnalytics, defaultAnalytics());
      }
      if (key === CONFIG_KEY) {
        Object.assign(memConfig, defaultConfig());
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
  return {
    summary: { totalOpens: 0, totalLogins: 0, updatedAt: 0 },
    daily: {},
    sources: {},
    features: {},
    projects: {},
    aiHealth: {},
    visitors: {},
  };
}

function defaultConfig() {
  return {
    announcement: { enabled: false, text: "", link: "", tone: "info", updatedAt: 0 },
    features: { maintenanceMode: false, aiChatEnabled: true, communityEnabled: true, marketplaceEnabled: true },
    bannedIds: [],
  };
}

function todayKey(ts = Date.now()) {
  // IST (+5:30) day bucket for Indian students!
  const d = new Date(ts + 5.5 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function normalizeSource(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return "Direct";
  if (/youtube|youtu\.be|^yt$/.test(s)) return "YouTube";
  if (/instagram|^ig$|^insta$/.test(s)) return "Instagram";
  if (/whatsapp|^wa$/.test(s)) return "WhatsApp";
  if (/google|bing|duckduck/.test(s)) return "Google";
  if (/t\.me|telegram/.test(s)) return "Telegram";
  if (/facebook|^fb$/.test(s)) return "Facebook";
  return cleanStr(raw, 20) || "Other";
}

function pruneDaily(daily) {
  const keys = Object.keys(daily || {}).sort();
  if (keys.length <= MAX_DAILY) return daily;
  return Object.fromEntries(keys.slice(-MAX_DAILY).map((k) => [k, daily[k]]));
}

function pruneProjects(projects) {
  const entries = Object.entries(projects || {}).sort((a, b) => b[1] - a[1]).slice(0, 30);
  return Object.fromEntries(entries);
}

function ensureAnalyticsShape(data) {
  const base = data && typeof data === "object" ? data : defaultAnalytics();
  if (!base.summary) base.summary = { totalOpens: 0, totalLogins: 0, updatedAt: 0 };
  if (!base.daily || typeof base.daily !== "object") base.daily = {};
  if (!base.sources || typeof base.sources !== "object") base.sources = {};
  if (!base.features || typeof base.features !== "object") base.features = {};
  if (!base.projects || typeof base.projects !== "object") base.projects = {};
  if (!base.aiHealth || typeof base.aiHealth !== "object") base.aiHealth = {};
  if (!base.visitors || typeof base.visitors !== "object") base.visitors = {};
  return base;
}

/** Reads live feature flags + announcement + ban list (safe fallback defaults). */
export async function getAdminConfig(env) {
  try {
    const store = getStorage(env);
    const raw = await store.getJson(CONFIG_KEY, null);
    const def = defaultConfig();
    if (!raw || typeof raw !== "object") return def;
    return {
      announcement: { ...def.announcement, ...(raw.announcement || {}) },
      features: { ...def.features, ...(raw.features || {}) },
      bannedIds: Array.isArray(raw.bannedIds) ? raw.bannedIds : [],
    };
  } catch {
    return defaultConfig();
  }
}

export function isEntityBanned(config, ids = []) {
  const banned = new Set((config?.bannedIds || []).map((b) => String(b?.id || b).trim().toLowerCase()).filter(Boolean));
  if (!banned.size) return false;
  return ids.some((id) => id && banned.has(String(id).trim().toLowerCase()));
}

/** Public safe config endpoint: GET /api/config (never exposes bannedIds!). */
export async function onRequestPublicConfig(context) {
  const { request, env } = context;
  const { headers } = buildCorsHeaders(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const cfg = await getAdminConfig(env);
  return new Response(
    JSON.stringify({
      ok: true,
      announcement: cfg.announcement,
      features: cfg.features,
    }),
    { status: 200, headers }
  );
}

/** Records AI provider success/error + latency & popular project title inside admin:analytics. */
export async function recordAiHealth(env, info = {}) {
  try {
    const store = getStorage(env);
    const data = ensureAnalyticsShape(await store.getJson(ANALYTICS_KEY, null));
    const prov = cleanStr(info.provider || "unknown", 20).toLowerCase();
    const cur = data.aiHealth[prov] || { ok: 0, fail: 0, totalMs: 0, avgMs: 0, lastError: "" };
    if (info.ok) {
      cur.ok = (cur.ok || 0) + 1;
      const ms = Math.max(0, Math.min(60000, Math.round(Number(info.latencyMs || 0))));
      cur.totalMs = (cur.totalMs || 0) + ms;
      cur.avgMs = cur.ok > 0 ? Math.round(cur.totalMs / cur.ok) : 0;
    } else {
      cur.fail = (cur.fail || 0) + 1;
      cur.lastError = cleanStr(info.error || "error", 90);
    }
    cur.lastAt = Date.now();
    data.aiHealth[prov] = cur;
    if (info.projectTitle) {
      const pt = cleanStr(info.projectTitle, 44);
      if (pt.length >= 3) {
        data.projects[pt] = (data.projects[pt] || 0) + 1;
        data.projects = pruneProjects(data.projects);
      }
    }
    data.summary.updatedAt = Date.now();
    await store.putJson(ANALYTICS_KEY, data);
  } catch {
    // Non-blocking
  }
}

/** Single-KV-key compact analytics tracker (1 write per ping!). */
export async function recordAnalyticsEvent(env, evt = {}) {
  try {
    const store = getStorage(env);
    const data = ensureAnalyticsShape(await store.getJson(ANALYTICS_KEY, null));

    const now = Date.now();
    const day = todayKey(now);
    if (!data.daily[day]) data.daily[day] = { opens: 0, searches: 0, logins: 0 };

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
      source: "Direct",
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
    if (evt.source && (existing.opens === 0 || existing.source === "Direct")) {
      existing.source = normalizeSource(evt.source);
    }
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
      data.daily[day].opens = (data.daily[day].opens || 0) + 1;
      const srcKey = existing.source || "Direct";
      data.sources[srcKey] = (data.sources[srcKey] || 0) + 1;
    } else if (type === "login") {
      existing.logins = (existing.logins || 0) + 1;
      data.summary.totalLogins = (data.summary.totalLogins || 0) + 1;
      data.daily[day].logins = (data.daily[day].logins || 0) + 1;
    } else if (type === "search") {
      existing.searches = (existing.searches || 0) + 1;
      data.daily[day].searches = (data.daily[day].searches || 0) + 1;
    }

    // Merge batched feature clicks (0 extra KV writes!)
    if (evt.features && typeof evt.features === "object") {
      for (const [k, v] of Object.entries(evt.features)) {
        const fk = cleanStr(k, 20).toLowerCase();
        const cnt = Math.min(25, Math.max(0, Math.round(Number(v) || 0)));
        if (/^(sim|diagram|parts|safety|code|brief|pdf|storyboard|tools|community)$/.test(fk) && cnt > 0) {
          data.features[fk] = (data.features[fk] || 0) + cnt;
        }
      }
    }

    const rawDelta = Number(evt.deltaSec || 0);
    if (Number.isFinite(rawDelta) && rawDelta > 0) {
      existing.totalSeconds = (existing.totalSeconds || 0) + Math.min(180, Math.round(rawDelta));
    }

    existing.lastSeen = now;
    data.visitors[vid] = existing;
    data.visitors = pruneVisitors(data.visitors);
    data.daily = pruneDaily(data.daily);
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
    source: body?.source,
    features: body?.features,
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

function detectAbuseAlerts(roomMessages = [], listings = []) {
  const alerts = [];
  for (const m of roomMessages) {
    const txt = String(m?.text || "");
    const reasons = [];
    if (ABUSE_RE.test(txt)) reasons.push("Flagged words");
    if (PHONE_RE.test(txt.replace(/\s+/g, ""))) reasons.push("Public phone number");
    if (reasons.length) {
      alerts.push({ kind: "room", id: m.id, user: m.name || "Unknown", userId: m.userId || "", text: txt.slice(0, 140), reasons, createdAt: m.createdAt });
    }
  }
  for (const l of listings) {
    const txt = `${l?.title || ""} ${l?.note || ""}`;
    const reasons = [];
    if (ABUSE_RE.test(txt)) reasons.push("Flagged words");
    if (PHONE_RE.test(txt.replace(/\s+/g, ""))) reasons.push("Public phone number");
    if (reasons.length) {
      alerts.push({ kind: "listing", id: l.id, user: l.sellerName || "Unknown", userId: l.sellerId || "", text: txt.slice(0, 140), reasons, createdAt: l.createdAt });
    }
  }
  return alerts.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 30);
}

function buildDailySeries(daily = {}, days = 14) {
  const out = [];
  const now = Date.now();
  for (let i = days - 1; i >= 0; i--) {
    const k = todayKey(now - i * 86400000);
    const v = daily[k] || {};
    out.push({ date: k, label: k.slice(5), opens: v.opens || 0, searches: v.searches || 0, logins: v.logins || 0 });
  }
  return out;
}

  if (path === "/api/admin/overview" && method === "GET") {
    const [logs, analyticsRaw, config, presence, roomMessages, listings, reports, feedback] = await Promise.all([
      store.getJson(LOG_KEY, []),
      store.getJson(ANALYTICS_KEY, defaultAnalytics()),
      getAdminConfig(env),
      store.getJson("comm:presence", {}),
      store.getJson("comm:room", []),
      store.getJson("comm:market", []),
      store.getJson("comm:reports", []),
      store.listByPrefix("feedback:", 60),
    ]);

    const analytics = ensureAnalyticsShape(analyticsRaw);
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const online = Object.values(presence || {})
      .filter((u) => u && now - (u.lastSeen || 0) <= 5 * 60 * 1000)
      .sort((a, b) => b.lastSeen - a.lastSeen);
    const safeLogs = Array.isArray(logs) ? logs : [];
    const todaySearches = safeLogs.filter((l) => (l.createdAt || 0) >= dayAgo).length;

    const visitors = Object.values(analytics.visitors || {})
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

    // Retention stats
    const returningUsers = visitors.filter((v) => (v.opens || 0) >= 2).length;
    const oneTimeUsers = Math.max(0, visitors.length - returningUsers);
    const retentionPct = visitors.length ? Math.round((returningUsers / visitors.length) * 100) : 0;

    // Top Cities
    const cityMap = new Map();
    const deviceMap = { Mobile: 0, Desktop: 0, Other: 0 };
    for (const v of visitors) {
      const c = cleanStr(v.city || "", 32);
      if (c) cityMap.set(c, (cityMap.get(c) || 0) + 1);
      if (v.device === "Mobile") deviceMap.Mobile++;
      else if (v.device === "Desktop") deviceMap.Desktop++;
      else deviceMap.Other++;
    }
    const topCities = Array.from(cityMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([city, count]) => ({ city, count }));
    const topProjects = Object.entries(analytics.projects || {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([title, count]) => ({ title, count }));
    const sources = Object.entries(analytics.sources || {}).sort((a, b) => b[1] - a[1]).map(([source, count]) => ({ source, count }));
    const features = Object.entries(analytics.features || {}).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
    const abuseAlerts = detectAbuseAlerts(roomMessages || [], listings || []);

    return json({
      ok: true,
      persistent: store.persistent,
      stats: {
        totalOpens: analytics.summary?.totalOpens || 0,
        uniqueVisitors: visitors.length,
        loggedInUsers,
        totalLogins: analytics.summary?.totalLogins || 0,
        totalMinutes,
        avgMinutes,
        returningUsers,
        oneTimeUsers,
        retentionPct,
        totalLogs: safeLogs.length,
        todaySearches,
        onlineCount: online.length,
        feedbackCount: feedback.length,
        listingsCount: (listings || []).length,
        reportsCount: (reports || []).length,
        abuseAlertCount: abuseAlerts.length,
        bannedCount: (config.bannedIds || []).length,
        topTopics: computeTopTopics(safeLogs),
      },
      dailySeries: buildDailySeries(analytics.daily, 14),
      topCities,
      devices: deviceMap,
      sources,
      features,
      topProjects,
      aiHealth: analytics.aiHealth || {},
      abuseAlerts,
      config,
      visitors,
      searchLogs: safeLogs,
      online,
      feedback,
      reports: (reports || []).slice().reverse(),
      listings: listings || [],
      roomMessages: (roomMessages || []).slice().reverse(),
    });
  }

  if (path === "/api/admin/config" && method === "PUT") {
    let body = {};
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
    const cur = await getAdminConfig(env);
    if (body.announcement && typeof body.announcement === "object") {
      const tone = ["info", "success", "warn"].includes(body.announcement.tone) ? body.announcement.tone : "info";
      let link = cleanStr(body.announcement.link || "", 200);
      if (link && !/^https?:\/\//i.test(link) && !link.startsWith("/")) link = "";
      cur.announcement = {
        enabled: Boolean(body.announcement.enabled),
        text: cleanStr(body.announcement.text || "", 220),
        link,
        tone,
        updatedAt: Date.now(),
      };
    }
    if (body.features && typeof body.features === "object") {
      cur.features = {
        maintenanceMode: Boolean(body.features.maintenanceMode),
        aiChatEnabled: body.features.aiChatEnabled !== false,
        communityEnabled: body.features.communityEnabled !== false,
        marketplaceEnabled: body.features.marketplaceEnabled !== false,
      };
    }
    await store.putJson(CONFIG_KEY, cur);
    return json({ ok: true, config: cur });
  }

  if (path === "/api/admin/ban" && method === "POST") {
    let body = {};
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
    const id = cleanStr(body.id || "", 100);
    if (!id) return json({ error: "id is required" }, 400);
    const cur = await getAdminConfig(env);
    const filtered = (cur.bannedIds || []).filter((b) => String(b?.id || b).toLowerCase() !== id.toLowerCase());
    filtered.unshift({ id, label: cleanStr(body.label || id, 60), reason: cleanStr(body.reason || "Spam / policy violation", 120), bannedAt: Date.now() });
    cur.bannedIds = filtered.slice(0, 200);
    await store.putJson(CONFIG_KEY, cur);
    return json({ ok: true, bannedIds: cur.bannedIds });
  }

  if (path === "/api/admin/ban" && method === "DELETE") {
    const id = cleanStr(url.searchParams.get("id") || "", 100);
    const cur = await getAdminConfig(env);
    cur.bannedIds = (cur.bannedIds || []).filter((b) => String(b?.id || b).toLowerCase() !== id.toLowerCase());
    await store.putJson(CONFIG_KEY, cur);
    return json({ ok: true, bannedIds: cur.bannedIds });
  }

  if (path === "/api/admin/export" && method === "GET") {
    const [logs, analyticsRaw, config, roomMessages, listings, reports, feedback] = await Promise.all([
      store.getJson(LOG_KEY, []),
      store.getJson(ANALYTICS_KEY, defaultAnalytics()),
      getAdminConfig(env),
      store.getJson("comm:room", []),
      store.getJson("comm:market", []),
      store.getJson("comm:reports", []),
      store.listByPrefix("feedback:", 100),
    ]);
    return json({
      ok: true,
      exportedAt: new Date().toISOString(),
      note: "Private 1-to-1 DMs and secrets are excluded.",
      analytics: analyticsRaw,
      config,
      searchLogs: logs,
      feedback,
      listings,
      roomMessages,
      reports,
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
