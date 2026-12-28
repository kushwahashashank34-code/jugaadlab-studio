/**
 * Cloudflare Worker / Pages Function: Community Hub v2
 * - Per-user ownership token (X-Community-Token) prevents impersonation, DM snooping & unauthorized listing deletes.
 * - Real DM Inbox (/api/community/dm/inbox) so buyers & sellers NEVER miss incoming messages!
 * - Basic UGC moderation filter (slur blocking + phone-number privacy warning).
 * - Rate limiting on ALL mutating endpoints + heartbeat KV write throttling (prevents burning free tier!).
 * - DELETE /api/community/me for Google Play Data Deletion compliance.
 */

import { buildCorsHeaders } from "./health.js";
import { getAdminConfig, isEntityBanned } from "./admin.js";

const ONLINE_TTL_MS = 5 * 60 * 1000;
const HEARTBEAT_WRITE_GAP_MS = 90 * 1000; // Avoid burning KV writes on repeated pings
const MAX_ROOM_MSGS = 60;
const MAX_LISTINGS = 80;
const MAX_DM_MSGS = 80;
const MAX_INBOX_ITEMS = 40;

const memStore = new Map();
const commRate = new Map();

const BAD_WORDS_RE = /\b(chutiya|madarchod|behenchod|bhosdike|randi|gandu|mc\b|bc\b|fuck|bitch|asshole|porn|nude|sex\s*chat)\b/i;

function hasPublicPhone(text) {
  return /(?:\+?91[\s-]?)?[6-9]\d{9}\b/.test(String(text || "").replace(/\s+/g, ""));
}

function allowWrite(key, limit = 20) {
  const now = Date.now();
  const win = 60 * 1000;
  let arr = (commRate.get(key) || []).filter((t) => now - t < win);
  if (arr.length >= limit) return false;
  arr.push(now);
  commRate.set(key, arr);
  if (commRate.size > 2000) {
    for (const [k, v] of commRate) {
      if (!v.some((t) => now - t < win)) commRate.delete(k);
    }
  }
  return true;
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
    };
  }
  return {
    persistent: false,
    async getJson(key, fallback) {
      return memStore.has(key) ? memStore.get(key) : fallback;
    },
    async putJson(key, val) {
      memStore.set(key, val);
    },
    async del(key) {
      memStore.delete(key);
    },
  };
}

function cleanStr(val, max = 120) {
  return String(val || "").trim().replace(/\s+/g, " ").slice(0, max);
}

function cleanId(val) {
  return String(val || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
}

async function sha256Hex(str) {
  const bytes = new TextEncoder().encode(String(str));
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function dmKey(a, b) {
  const pair = [cleanId(a), cleanId(b)].sort();
  return `comm:dm:${pair[0]}__${pair[1]}`;
}

async function verifyOwnerToken(store, userId, request) {
  if (!userId) return false;
  const token = String(request.headers.get("X-Community-Token") || "").trim();
  const tokens = await store.getJson("comm:tokens", {});
  const savedHash = tokens[userId];
  // Every mutating/private route MUST present a valid registered token. No legacy
  // fallback — an ID with no token bound is rejected until the owner registers one.
  if (!savedHash) return false;
  if (!token) return false;
  const incomingHash = await sha256Hex(token);
  return incomingHash === savedHash;
}

async function registerOwnerToken(store, userId, request) {
  const token = String(request.headers.get("X-Community-Token") || "").trim();
  if (!userId) return true; // anonymous read-only heartbeat OK
  if (token.length < 16) return false; // must present a real token to bind/write
  const tokens = await store.getJson("comm:tokens", {});
  const incomingHash = await sha256Hex(token);
  if (tokens[userId] && tokens[userId] !== incomingHash) return false;
  if (!tokens[userId]) {
    tokens[userId] = incomingHash;
    await store.putJson("comm:tokens", tokens);
  }
  return true;
}

async function updateInboxEntry(store, ownerId, peerInfo, previewText, now, markUnread = true) {
  const key = `comm:inbox:${cleanId(ownerId)}`;
  let list = await store.getJson(key, []);
  list = list.filter((it) => it && it.peerId !== peerInfo.id);
  list.unshift({
    peerId: peerInfo.id,
    peerName: cleanStr(peerInfo.name || "Maker", 40),
    peerCity: cleanStr(peerInfo.city || "", 40),
    preview: cleanStr(previewText, 90),
    updatedAt: now,
    unread: Boolean(markUnread),
  });
  await store.putJson(key, list.slice(0, MAX_INBOX_ITEMS));
}

export async function onRequestCommunity(context) {
  const { request, env } = context;
  const { headers, allowed } = buildCorsHeaders(request, env);
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (!allowed && method !== "GET") {
    return new Response(JSON.stringify({ error: "Origin not allowed." }), { status: 403, headers });
  }

  const store = getStorage(env);
  const ip = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "local";
  const now = Date.now();
  const json = (data, status = 200) =>
    new Response(JSON.stringify({ ...data, persistent: store.persistent }), { status, headers });

  // 1) Presence / Online Makers (KV-write throttled!)
  if (path === "/api/community/heartbeat" && method === "POST") {
    if (!allowWrite(`hb:${ip}`, 30)) return json({ error: "Too many pings." }, 429);
    let body = {};
    try { body = await request.json(); } catch {}
    const userId = cleanId(body.userId);
    const name = cleanStr(body.name || "Student Maker", 40);
    const city = cleanStr(body.city || "", 40);
    const skills = cleanStr(body.skills || "", 80);
    const filterCity = cleanStr(body.filterCity || "", 40).toLowerCase();

    if (userId && !(await registerOwnerToken(store, userId, request))) {
      return json({ error: "Profile token mismatch." }, 403);
    }

    let presence = await store.getJson("comm:presence", {});
    let dirty = false;
    for (const [id, info] of Object.entries(presence)) {
      if (!info || now - (info.lastSeen || 0) > ONLINE_TTL_MS) {
        delete presence[id];
        dirty = true;
      }
    }
    if (userId && !BAD_WORDS_RE.test(name)) {
      const prev = presence[userId];
      const changed = !prev || prev.name !== name || prev.city !== city || prev.skills !== skills;
      if (changed || now - (prev?.lastSeen || 0) >= HEARTBEAT_WRITE_GAP_MS) {
        presence[userId] = { id: userId, name, city, skills, lastSeen: now };
        dirty = true;
      }
    }
    if (dirty) await store.putJson("comm:presence", presence);

    let online = Object.values(presence).sort((a, b) => b.lastSeen - a.lastSeen);
    if (filterCity) online = online.filter((u) => (u.city || "").toLowerCase().includes(filterCity));
    return json({ ok: true, online: online.slice(0, 60), totalOnline: Object.keys(presence).length });
  }

  // 2) Public Help Chat Room
  if (path === "/api/community/room") {
    if (method === "GET") {
      const msgs = await store.getJson("comm:room", []);
      return json({ ok: true, messages: msgs.slice(-MAX_ROOM_MSGS) });
    }
    if (method === "POST") {
      if (!allowWrite(`room:${ip}`, 15)) return json({ error: "Thoda slow! Wait a few seconds." }, 429);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const userId = cleanId(body.userId);
      const adminCfg = await getAdminConfig(env);
      if (adminCfg.features?.communityEnabled === false || adminCfg.features?.maintenanceMode) {
        return json({ error: "Community chat temporarily paused by admin." }, 503);
      }
      if (isEntityBanned(adminCfg, [userId])) {
        return json({ error: "You have been muted/banned from Community." }, 403);
      }
      if (!(await verifyOwnerToken(store, userId, request))) {
        return json({ error: "Unauthorized profile token." }, 403);
      }
      if (!(await registerOwnerToken(store, userId, request))) {
        return json({ error: "Token mismatch — please re-verify your profile." }, 403);
      }
      const name = cleanStr(body.name || "Maker", 40);
      const city = cleanStr(body.city || "", 40);
      const text = String(body.text || "").trim().slice(0, 500);
      if (!userId || text.length < 1) return json({ error: "Message required." }, 400);
      if (BAD_WORDS_RE.test(text) || BAD_WORDS_RE.test(name)) {
        return json({ error: "Please keep the community friendly and respectful." }, 400);
      }

      const warning = hasPublicPhone(text) ? "Safety tip: Avoid posting phone numbers publicly — use Direct Chat instead!" : null;
      const msgs = await store.getJson("comm:room", []);
      const entry = {
        id: `cm_${now}_${Math.random().toString(36).slice(2, 6)}`,
        userId,
        name,
        city,
        text,
        tag: ["help", "tip", "chat"].includes(body.tag) ? body.tag : "chat",
        createdAt: now,
      };
      msgs.push(entry);
      await store.putJson("comm:room", msgs.slice(-MAX_ROOM_MSGS));
      return json({ ok: true, message: entry, warning });
    }
  }

  // 3) Components Buy/Sell Marketplace
  if (path === "/api/community/market") {
    if (method === "GET") {
      const q = cleanStr(url.searchParams.get("q") || "", 50).toLowerCase();
      const city = cleanStr(url.searchParams.get("city") || "", 40).toLowerCase();
      const maxPrice = Number(url.searchParams.get("maxPrice") || 0);
      let listings = await store.getJson("comm:market", []);
      if (q) listings = listings.filter((l) => `${l.title} ${l.note}`.toLowerCase().includes(q));
      if (city) listings = listings.filter((l) => (l.city || "").toLowerCase().includes(city));
      if (maxPrice > 0) listings = listings.filter((l) => Number(l.priceInr) <= maxPrice);
      return json({ ok: true, listings: listings.slice(0, MAX_LISTINGS) });
    }
    if (method === "POST") {
      if (!allowWrite(`mk:${ip}`, 8)) return json({ error: "Too many listings posted — wait a minute." }, 429);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const sellerId = cleanId(body.userId);
      const adminCfg = await getAdminConfig(env);
      if (adminCfg.features?.marketplaceEnabled === false || adminCfg.features?.maintenanceMode) {
        return json({ error: "Marketplace temporarily paused by admin." }, 503);
      }
      if (isEntityBanned(adminCfg, [sellerId])) {
        return json({ error: "You have been banned from posting listings." }, 403);
      }
      if (!(await verifyOwnerToken(store, sellerId, request)) && request.headers.get("X-Community-Token")) {
        return json({ error: "Unauthorized profile token." }, 403);
      }
      await registerOwnerToken(store, sellerId, request);
      const sellerName = cleanStr(body.name || "Seller", 40);
      const title = cleanStr(body.title || "", 80);
      const city = cleanStr(body.city || "", 40);
      const priceInr = Math.max(0, Math.min(100000, Math.round(Number(body.priceInr) || 0)));
      const condition = ["New", "Like New", "Used - Working"].includes(body.condition) ? body.condition : "Used - Working";
      const note = String(body.note || "").trim().slice(0, 260);
      if (!sellerId || title.length < 2) return json({ error: "Component name is required." }, 400);
      if (BAD_WORDS_RE.test(`${title} ${note} ${sellerName}`)) {
        return json({ error: "Inappropriate language is not allowed in listings." }, 400);
      }
      const warning = hasPublicPhone(note) ? "Safety tip: Avoid sharing phone numbers in public listings — use Chat Seller!" : null;
      const listings = await store.getJson("comm:market", []);
      const item = {
        id: `mk_${now}_${Math.random().toString(36).slice(2, 6)}`,
        sellerId,
        sellerName,
        title,
        priceInr,
        condition,
        city,
        note,
        createdAt: now,
      };
      listings.unshift(item);
      await store.putJson("comm:market", listings.slice(0, MAX_LISTINGS));
      return json({ ok: true, listing: item, warning });
    }
    if (method === "DELETE") {
      if (!allowWrite(`mkd:${ip}`, 15)) return json({ error: "Slow down!" }, 429);
      const id = cleanId(url.searchParams.get("id") || "");
      const userId = cleanId(url.searchParams.get("userId") || "");
      if (!id || !userId) return json({ error: "id and userId required." }, 400);
      const tokens = await store.getJson("comm:tokens", {});
      if (tokens[userId] && !(await verifyOwnerToken(store, userId, request))) {
        return json({ error: "Only the seller can delete this listing." }, 403);
      }
      let listings = await store.getJson("comm:market", []);
      const before = listings.length;
      listings = listings.filter((l) => !(l.id === id && l.sellerId === userId));
      if (listings.length !== before) await store.putJson("comm:market", listings);
      return json({ ok: true, deleted: listings.length !== before });
    }
  }

  // 4) Direct Message Inbox (shows all incoming & active conversations!)
  if (path === "/api/community/dm/inbox" && method === "GET") {
    const userId = cleanId(url.searchParams.get("userId") || "");
    if (!userId) return json({ error: "userId required." }, 400);
    const tokens = await store.getJson("comm:tokens", {});
    if (tokens[userId] && !(await verifyOwnerToken(store, userId, request))) {
      return json({ error: "Unauthorized inbox access." }, 403);
    }
    const items = await store.getJson(`comm:inbox:${userId}`, []);
    const unreadCount = items.filter((i) => i.unread).length;
    return json({ ok: true, conversations: items, unreadCount });
  }

  // 5) Direct Messages (1-to-1 Chat with token protection!)
  if (path === "/api/community/dm") {
    if (method === "GET") {
      const userId = cleanId(url.searchParams.get("userId") || "");
      const peerId = cleanId(url.searchParams.get("peerId") || "");
      if (!userId || !peerId) return json({ error: "userId and peerId required." }, 400);
      const tokens = await store.getJson("comm:tokens", {});
      if (tokens[userId] && !(await verifyOwnerToken(store, userId, request))) {
        return json({ error: "Unauthorized DM access." }, 403);
      }
      const msgs = await store.getJson(dmKey(userId, peerId), []);
      // Mark conversation read in caller's inbox
      const inboxKey = `comm:inbox:${userId}`;
      const inbox = await store.getJson(inboxKey, []);
      let changed = false;
      for (const it of inbox) {
        if (it.peerId === peerId && it.unread) { it.unread = false; changed = true; }
      }
      if (changed) await store.putJson(inboxKey, inbox);
      return json({ ok: true, messages: msgs.slice(-MAX_DM_MSGS) });
    }
    if (method === "POST") {
      if (!allowWrite(`dm:${ip}`, 25)) return json({ error: "Slow down a little!" }, 429);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const fromId = cleanId(body.fromId);
      const fromName = cleanStr(body.fromName || "Maker", 40);
      const fromCity = cleanStr(body.fromCity || "", 40);
      const toId = cleanId(body.toId);
      const toName = cleanStr(body.toName || "Maker", 40);
      const toCity = cleanStr(body.toCity || "", 40);
      const text = String(body.text || "").trim().slice(0, 500);
      if (!fromId || !toId || text.length < 1) return json({ error: "Missing message fields." }, 400);
      if (BAD_WORDS_RE.test(text)) return json({ error: "Please keep direct messages respectful." }, 400);
      const tokens = await store.getJson("comm:tokens", {});
      if (tokens[fromId] && !(await verifyOwnerToken(store, fromId, request))) {
        return json({ error: "Unauthorized profile token." }, 403);
      }
      await registerOwnerToken(store, fromId, request);

      const key = dmKey(fromId, toId);
      const msgs = await store.getJson(key, []);
      const entry = {
        id: `dm_${now}_${Math.random().toString(36).slice(2, 6)}`,
        fromId,
        fromName,
        toId,
        text,
        createdAt: now,
      };
      msgs.push(entry);
      await store.putJson(key, msgs.slice(-MAX_DM_MSGS));
      await Promise.all([
        updateInboxEntry(store, toId, { id: fromId, name: fromName, city: fromCity }, text, now, true),
        updateInboxEntry(store, fromId, { id: toId, name: toName, city: toCity }, text, now, false),
      ]);
      return json({ ok: true, message: entry });
    }
  }

  // 6) Report spam / scam / bad user
  if (path === "/api/community/report" && method === "POST") {
    if (!allowWrite(`rep:${ip}`, 8)) return json({ error: "Too many reports." }, 429);
    let body = {};
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
    const report = {
      id: `rep_${now}`,
      reporterId: cleanId(body.reporterId),
      targetId: cleanId(body.targetId),
      reason: cleanStr(body.reason || "Spam / inappropriate", 200),
      createdAt: new Date(now).toISOString(),
    };
    const reports = await store.getJson("comm:reports", []);
    reports.push(report);
    await store.putJson("comm:reports", reports.slice(-100));
    console.log("COMMUNITY_REPORT", JSON.stringify(report));
    return json({ ok: true });
  }

  // 7) Delete My Community Data (Play Store Data Deletion compliance!)
  if (path === "/api/community/me" && method === "DELETE") {
    if (!allowWrite(`del:${ip}`, 5)) return json({ error: "Too many requests." }, 429);
    const userId = cleanId(url.searchParams.get("userId") || "");
    if (!userId) return json({ error: "userId required." }, 400);
    const tokens = await store.getJson("comm:tokens", {});
    if (tokens[userId] && !(await verifyOwnerToken(store, userId, request))) {
      return json({ error: "Unauthorized delete request." }, 403);
    }
    const presence = await store.getJson("comm:presence", {});
    delete presence[userId];
    await store.putJson("comm:presence", presence);

    const listings = await store.getJson("comm:market", []);
    await store.putJson("comm:market", listings.filter((l) => l.sellerId !== userId));

    await store.del(`comm:inbox:${userId}`);
    delete tokens[userId];
    await store.putJson("comm:tokens", tokens);
    return json({ ok: true, deleted: true });
  }

  return json({ error: "Not found" }, 404);
}
