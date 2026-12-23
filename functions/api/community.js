/**
 * Cloudflare Worker / Pages Function: Community Hub, Online Presence, Help Chat,
 * Buy/Sell Components Marketplace, Direct Messages & Report Safety.
 *
 * Uses Cloudflare KV (`env.USER_DATA`) for permanent global sync when bound,
 * with a clean per-isolate in-memory fallback so the feature works immediately
 * out of the box (and honestly reports `persistent: true|false`).
 */

import { buildCorsHeaders } from "./health.js";

const ONLINE_TTL_MS = 3 * 60 * 1000; // 3 min online window
const MAX_ROOM_MSGS = 60;
const MAX_LISTINGS = 80;
const MAX_DM_MSGS = 80;

// Safe per-isolate fallback store (used if USER_DATA KV isn't bound yet)
const memStore = new Map();
const commRate = new Map();

function allowWrite(ip, limit = 25) {
  const now = Date.now();
  const win = 60 * 1000;
  let arr = (commRate.get(ip) || []).filter((t) => now - t < win);
  if (arr.length >= limit) return false;
  arr.push(now);
  commRate.set(ip, arr);
  if (commRate.size > 1500) {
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
  };
}

function cleanStr(val, max = 120) {
  return String(val || "").trim().replace(/\s+/g, " ").slice(0, max);
}

function cleanId(val) {
  return String(val || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
}

function dmKey(a, b) {
  const pair = [cleanId(a), cleanId(b)].sort();
  return `comm:dm:${pair[0]}__${pair[1]}`;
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

  // 1) Presence / Online Makers + Nearby Filter
  if (path === "/api/community/heartbeat" && method === "POST") {
    let body = {};
    try { body = await request.json(); } catch {}
    const userId = cleanId(body.userId);
    const name = cleanStr(body.name || "Student Maker", 40);
    const city = cleanStr(body.city || "", 40);
    const skills = cleanStr(body.skills || "", 80);
    const filterCity = cleanStr(body.filterCity || "", 40).toLowerCase();

    let presence = await store.getJson("comm:presence", {});
    // Prune stale users
    for (const [id, info] of Object.entries(presence)) {
      if (!info || now - (info.lastSeen || 0) > ONLINE_TTL_MS) delete presence[id];
    }
    if (userId) {
      presence[userId] = { id: userId, name, city, skills, lastSeen: now };
      await store.putJson("comm:presence", presence);
    }

    let online = Object.values(presence).sort((a, b) => b.lastSeen - a.lastSeen);
    if (filterCity) {
      online = online.filter((u) => (u.city || "").toLowerCase().includes(filterCity));
    }
    return json({ ok: true, online: online.slice(0, 60), totalOnline: Object.keys(presence).length });
  }

  // 2) Public Help Chat Room
  if (path === "/api/community/room") {
    if (method === "GET") {
      const msgs = await store.getJson("comm:room", []);
      return json({ ok: true, messages: msgs.slice(-MAX_ROOM_MSGS) });
    }
    if (method === "POST") {
      if (!allowWrite(ip, 20)) return json({ error: "Thoda slow! Wait a few seconds." }, 429);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const userId = cleanId(body.userId);
      const name = cleanStr(body.name || "Maker", 40);
      const city = cleanStr(body.city || "", 40);
      const text = String(body.text || "").trim().slice(0, 500);
      if (!userId || text.length < 1) return json({ error: "Message required." }, 400);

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
      return json({ ok: true, message: entry });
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
      if (!allowWrite(ip, 10)) return json({ error: "Too many listings posted — wait a minute." }, 429);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const sellerId = cleanId(body.userId);
      const sellerName = cleanStr(body.name || "Seller", 40);
      const title = cleanStr(body.title || "", 80);
      const city = cleanStr(body.city || "", 40);
      const priceInr = Math.max(0, Math.min(100000, Math.round(Number(body.priceInr) || 0)));
      const condition = ["New", "Like New", "Used - Working"].includes(body.condition) ? body.condition : "Used - Working";
      const note = String(body.note || "").trim().slice(0, 260);
      if (!sellerId || title.length < 2) return json({ error: "Component name is required." }, 400);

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
      return json({ ok: true, listing: item });
    }
    if (method === "DELETE") {
      const id = cleanId(url.searchParams.get("id") || "");
      const userId = cleanId(url.searchParams.get("userId") || "");
      if (!id || !userId) return json({ error: "id and userId required." }, 400);
      let listings = await store.getJson("comm:market", []);
      const before = listings.length;
      listings = listings.filter((l) => !(l.id === id && l.sellerId === userId));
      if (listings.length !== before) await store.putJson("comm:market", listings);
      return json({ ok: true, deleted: listings.length !== before });
    }
  }

  // 4) Direct Messages (1-to-1 Chat for Help or Buying/Selling)
  if (path === "/api/community/dm") {
    if (method === "GET") {
      const userId = cleanId(url.searchParams.get("userId") || "");
      const peerId = cleanId(url.searchParams.get("peerId") || "");
      if (!userId || !peerId) return json({ error: "userId and peerId required." }, 400);
      const msgs = await store.getJson(dmKey(userId, peerId), []);
      return json({ ok: true, messages: msgs.slice(-MAX_DM_MSGS) });
    }
    if (method === "POST") {
      if (!allowWrite(ip, 30)) return json({ error: "Slow down a little!" }, 429);
      let body = {};
      try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
      const fromId = cleanId(body.fromId);
      const fromName = cleanStr(body.fromName || "Maker", 40);
      const toId = cleanId(body.toId);
      const text = String(body.text || "").trim().slice(0, 500);
      if (!fromId || !toId || text.length < 1) return json({ error: "Missing message fields." }, 400);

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
      return json({ ok: true, message: entry });
    }
  }

  // 5) Report spam / scam / bad user
  if (path === "/api/community/report" && method === "POST") {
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

  return json({ error: "Not found" }, 404);
}
