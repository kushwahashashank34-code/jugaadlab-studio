/**
 * JugaadLab Studio — Community Hub v2 (Safe, Non-Destructive Polling, DM Inbox & Token Auth)
 */

import { escapeHtml } from "../engine/markdown.js";

const COMM_KEY = "jl_v2_community_profile";

function genToken() {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function loadCommunityProfile(authUser = null) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(COMM_KEY) || "null"); } catch {}
  // Keep stable userId across guest <-> Gmail login so listings & DMs are never orphaned!
  const userId = saved?.userId || (authUser?.sub
    ? `g_${String(authUser.sub).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32)}`
    : `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`);
  const token = (saved?.token && String(saved.token).length >= 16) ? saved.token : genToken();
  const completed = Boolean(
    saved?.completed &&
    String(saved?.name || "").trim().length >= 2 &&
    String(saved?.city || "").trim().length >= 2
  );
  const profile = {
    userId,
    token,
    name: saved?.name || authUser?.name || "",
    city: saved?.city || "",
    skills: saved?.skills || "Arduino, Projects",
    completed,
    blockedIds: Array.isArray(saved?.blockedIds) ? saved.blockedIds : [],
    blockedNames: saved?.blockedNames && typeof saved.blockedNames === "object" ? saved.blockedNames : {},
  };
  try { localStorage.setItem(COMM_KEY, JSON.stringify(profile)); } catch {}
  return profile;
}

export function saveCommunityProfile(profile) {
  try { localStorage.setItem(COMM_KEY, JSON.stringify(profile)); } catch {}
}

function timeAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - (ts || 0)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function createCommunityController({ getAuthUser, onToast }) {
  const cState = {
    open: false,
    tab: "help", // help | market | dm | profile
    profile: loadCommunityProfile(getAuthUser()),
    persistent: null,
    online: [],
    totalOnline: 0,
    roomMessages: [],
    listings: [],
    inbox: [],
    unreadCount: 0,
    dmPeer: null,
    dmMessages: [],
    dmPrefill: "",
    filterCity: "",
    marketQuery: "",
    showSellForm: false,
    pollTimer: null,
    bgTimer: null,
  };

  const blockedSet = () => new Set(cState.profile.blockedIds || []);

  async function commFetch(url, opts = {}) {
    const res = await fetch(url, {
      ...opts,
      headers: {
        "Content-Type": "application/json",
        "X-Community-Token": cState.profile.token,
        ...(opts.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function updateTopBadge() {
    const badge = document.getElementById("online-count-badge");
    if (!badge) return;
    if (cState.unreadCount > 0) {
      badge.textContent = `${cState.unreadCount} new`;
      badge.className = "badge miss";
    } else {
      badge.textContent = String(Math.max(1, cState.totalOnline));
      badge.className = "badge ok";
    }
    badge.classList.remove("hidden");
  }

  async function refreshHeartbeat() {
    cState.profile = loadCommunityProfile(getAuthUser());
    if (!cState.profile.completed) return;
    try {
      const data = await commFetch("/api/community/heartbeat", {
        method: "POST",
        body: JSON.stringify({
          userId: cState.profile.userId,
          name: cState.profile.name,
          city: cState.profile.city,
          skills: cState.profile.skills,
          filterCity: cState.filterCity,
        }),
      });
      cState.persistent = data.persistent;
      cState.totalOnline = data.totalOnline || 0;
      cState.online = (data.online || []).filter((u) => !blockedSet().has(u.id));
      updateTopBadge();
    } catch {}
  }

  async function refreshInbox() {
    if (!cState.profile.completed) return;
    try {
      const data = await commFetch(`/api/community/dm/inbox?userId=${encodeURIComponent(cState.profile.userId)}`);
      cState.inbox = (data.conversations || []).filter((c) => !blockedSet().has(c.peerId));
      cState.unreadCount = cState.inbox.filter((c) => c.unread).length;
      updateTopBadge();
    } catch {}
  }

  async function refreshRoom() {
    try {
      const data = await commFetch("/api/community/room");
      cState.persistent = data.persistent;
      cState.roomMessages = (data.messages || []).filter((m) => !blockedSet().has(m.userId));
    } catch {}
  }

  async function refreshMarket() {
    try {
      const qs = new URLSearchParams();
      if (cState.marketQuery) qs.set("q", cState.marketQuery);
      if (cState.filterCity) qs.set("city", cState.filterCity);
      const data = await commFetch(`/api/community/market?${qs.toString()}`);
      cState.persistent = data.persistent;
      cState.listings = (data.listings || []).filter((l) => !blockedSet().has(l.sellerId));
    } catch {}
  }

  async function refreshDm() {
    if (!cState.dmPeer?.id) return refreshInbox();
    try {
      const qs = new URLSearchParams({ userId: cState.profile.userId, peerId: cState.dmPeer.id });
      const data = await commFetch(`/api/community/dm?${qs.toString()}`);
      cState.persistent = data.persistent;
      cState.dmMessages = data.messages || [];
      await refreshInbox();
    } catch {}
  }

  function startPresenceLoop() {
    clearInterval(cState.bgTimer);
    refreshHeartbeat();
    refreshInbox();
    // 2-minute calm heartbeat protects Cloudflare KV free-tier limits!
    cState.bgTimer = setInterval(() => {
      if (!document.hidden && cState.profile.completed) {
        refreshHeartbeat();
        refreshInbox();
      }
    }, 120000);
  }

  function isProfileComplete() {
    cState.profile = loadCommunityProfile(getAuthUser());
    return cState.profile.completed;
  }

  function saveOnboardingProfile({ name, city, skills }) {
    cState.profile = loadCommunityProfile(getAuthUser());
    cState.profile.name = String(name || "").trim().slice(0, 40);
    cState.profile.city = String(city || "").trim().slice(0, 40);
    cState.profile.skills = String(skills || "").trim().slice(0, 80) || "Arduino, Projects";
    cState.profile.completed = Boolean(cState.profile.name.length >= 2 && cState.profile.city.length >= 2);
    saveCommunityProfile(cState.profile);
    if (cState.profile.completed) startPresenceLoop();
    return cState.profile;
  }

  async function deleteMyCommunityData() {
    cState.profile = loadCommunityProfile(getAuthUser());
    try {
      await commFetch(`/api/community/me?userId=${encodeURIComponent(cState.profile.userId)}`, { method: "DELETE" });
    } catch {}
    try { localStorage.removeItem(COMM_KEY); } catch {}
    cState.profile = loadCommunityProfile(getAuthUser());
    cState.inbox = [];
    cState.unreadCount = 0;
    cState.dmPeer = null;
    clearInterval(cState.bgTimer);
    close();
  }

  function blockUser(targetId, targetName = "User") {
    if (!targetId || targetId === cState.profile.userId) return;
    if (!cState.profile.blockedIds.includes(targetId)) {
      cState.profile.blockedIds.push(targetId);
      cState.profile.blockedNames[targetId] = targetName;
      saveCommunityProfile(cState.profile);
    }
    if (cState.dmPeer?.id === targetId) { cState.dmPeer = null; cState.tab = "help"; }
    cState.roomMessages = cState.roomMessages.filter((m) => m.userId !== targetId);
    cState.listings = cState.listings.filter((l) => l.sellerId !== targetId);
    cState.online = cState.online.filter((u) => u.id !== targetId);
    cState.inbox = cState.inbox.filter((i) => i.peerId !== targetId);
    onToast(`${targetName} blocked.`);
    render();
  }

  function unblockUser(targetId) {
    cState.profile.blockedIds = cState.profile.blockedIds.filter((id) => id !== targetId);
    delete cState.profile.blockedNames[targetId];
    saveCommunityProfile(cState.profile);
    onToast("User unblocked.");
    refreshActive().then(render);
  }

  async function reportUser(targetId, label) {
    try {
      await commFetch("/api/community/report", {
        method: "POST",
        body: JSON.stringify({ reporterId: cState.profile.userId, targetId, reason: `Reported from Community (${label})` }),
      });
      onToast("Reported! Owner will review this safely.");
    } catch {
      onToast("Report failed — try again.");
    }
  }

  function renderOnlineStripHtml() {
    return cState.online.length
      ? cState.online.map((u) => {
          const isMe = u.id === cState.profile.userId;
          return `<div class="comm-user-pill">
            <span class="status-dot live"></span>
            <strong>${escapeHtml(u.name)}${isMe ? " (You)" : ""}</strong>
            ${u.city ? `<span class="comm-city-tag">${escapeHtml(u.city)}</span>` : ""}
            ${!isMe ? `<button type="button" class="comm-mini-btn" data-dm-peer="${escapeHtml(u.id)}" data-dm-name="${escapeHtml(u.name)}" data-dm-city="${escapeHtml(u.city || "")}" title="Chat">💬</button><button type="button" class="comm-mini-btn" data-block-id="${escapeHtml(u.id)}" data-block-name="${escapeHtml(u.name)}" title="Block">🚫</button>` : ""}
          </div>`;
        }).join("")
      : `<span class="muted-note" style="margin:0;font-size:12px">Abhi koi aur maker online nahi mila — city filter clear karke dekho!</span>`;
  }

  function renderRoomListHtml() {
    return cState.roomMessages.length
      ? cState.roomMessages.map((m) => {
          const mine = m.userId === cState.profile.userId;
          return `<div class="comm-msg ${mine ? "mine" : ""}">
            <div class="comm-msg-head">
              <strong>${escapeHtml(m.name)}</strong>${m.city ? ` <span class="comm-city-tag">${escapeHtml(m.city)}</span>` : ""}
              <span class="comm-time">${timeAgo(m.createdAt)}</span>
              ${!mine ? `<span class="comm-msg-acts"><button type="button" data-dm-peer="${escapeHtml(m.userId)}" data-dm-name="${escapeHtml(m.name)}" data-dm-city="${escapeHtml(m.city || "")}">Reply</button><button type="button" data-report-id="${escapeHtml(m.userId)}" data-report-label="room">Report</button><button type="button" data-block-id="${escapeHtml(m.userId)}" data-block-name="${escapeHtml(m.name)}">Block</button></span>` : ""}
            </div>
            <div class="comm-msg-text">${escapeHtml(m.text)}</div>
          </div>`;
        }).join("")
      : `<div class="muted-note" style="text-align:center;padding:18px">Pehla message likho! Kisi se help maango ya tip share karo 🤝</div>`;
  }

  function renderDmListHtml() {
    return cState.dmMessages.length
      ? cState.dmMessages.map((m) => `<div class="comm-msg ${m.fromId === cState.profile.userId ? "mine" : ""}">
          <div class="comm-msg-head"><strong>${escapeHtml(m.fromName)}</strong><span class="comm-time">${timeAgo(m.createdAt)}</span></div>
          <div class="comm-msg-text">${escapeHtml(m.text)}</div>
        </div>`).join("")
      : `<div class="muted-note" style="text-align:center;padding:18px">Conversation start karo!</div>`;
  }

  function updateStatusBar() {
    const statusBar = document.getElementById("comm-status-bar");
    if (!statusBar) return;
    const storageLabel = cState.persistent === true
      ? `🟢 Live Global Sync`
      : cState.persistent === false
      ? `🟡 Live Beta`
      : `Connecting…`;
    statusBar.innerHTML = `<span><span class="status-dot live" style="display:inline-block;margin-right:5px"></span><strong>${Math.max(1, cState.totalOnline)}</strong> online now</span><span style="opacity:.78;font-size:11px">${storageLabel}</span>`;
  }

  /** Non-destructive refresh: updates ONLY dynamic lists so typing & mobile keyboard NEVER reset! */
  function patchActiveDom() {
    updateStatusBar();
    const dmTab = document.querySelector('#community-tabs [data-ctab="dm"]');
    if (dmTab) dmTab.textContent = cState.unreadCount > 0 ? `Inbox (${cState.unreadCount})` : "Inbox / DM";

    if (cState.tab === "help") {
      const strip = document.getElementById("comm-online-strip");
      const list = document.getElementById("comm-room-list");
      if (strip) strip.innerHTML = renderOnlineStripHtml();
      if (list) {
        const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
        list.innerHTML = renderRoomListHtml();
        if (atBottom) list.scrollTop = list.scrollHeight;
      }
      return;
    }
    if (cState.tab === "dm" && cState.dmPeer) {
      const list = document.getElementById("comm-dm-list");
      if (list) {
        const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
        list.innerHTML = renderDmListHtml();
        if (atBottom) list.scrollTop = list.scrollHeight;
      }
      return;
    }
    if (cState.tab === "market" && !cState.showSellForm) {
      const grid = document.getElementById("comm-market-grid");
      if (grid) grid.innerHTML = renderMarketCardsHtml();
    }
  }

  function renderMarketCardsHtml() {
    return cState.listings.length
      ? cState.listings.map((l) => {
          const mine = l.sellerId === cState.profile.userId;
          return `<div class="card comm-listing-card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
              <div>
                <div style="font-weight:800;font-size:13.5px">${escapeHtml(l.title)}</div>
                <div class="muted-note" style="margin:2px 0 4px;font-size:11.5px">${escapeHtml(l.sellerName)}${l.city ? ` · 📍 ${escapeHtml(l.city)}` : ""} · ${timeAgo(l.createdAt)}</div>
              </div>
              <div style="text-align:right">
                <div style="font-weight:800;font-size:15px;color:var(--emerald)">₹${escapeHtml(l.priceInr)}</div>
                <span class="badge blue">${escapeHtml(l.condition)}</span>
              </div>
            </div>
            ${l.note ? `<div style="font-size:12px;color:var(--text-muted);margin:4px 0 8px">${escapeHtml(l.note)}</div>` : ""}
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
              ${mine
                ? `<button type="button" class="pill-btn" data-del-listing="${escapeHtml(l.id)}">🗑 Remove</button>`
                : `<button type="button" class="pill-btn accent" data-dm-peer="${escapeHtml(l.sellerId)}" data-dm-name="${escapeHtml(l.sellerName)}" data-dm-city="${escapeHtml(l.city || "")}" data-dm-prefill="Hi! Kya '${escapeHtml(l.title)}' (₹${escapeHtml(l.priceInr)}) abhi available hai?">💬 Chat Seller</button>
                   <button type="button" class="pill-btn" data-report-id="${escapeHtml(l.sellerId)}" data-report-label="listing:${escapeHtml(l.title)}">Report</button>
                   <button type="button" class="pill-btn" data-block-id="${escapeHtml(l.sellerId)}" data-block-name="${escapeHtml(l.sellerName)}">Block</button>`}
            </div>
          </div>`;
        }).join("")
      : `<div class="muted-note" style="text-align:center;padding:24px">Abhi koi component listed nahi hai — upar <strong>+ Sell</strong> dabao aur pehla listing dalo!</div>`;
  }

  async function refreshActive() {
    cState.profile = loadCommunityProfile(getAuthUser());
    await refreshHeartbeat();
    if (cState.tab === "help") await refreshRoom();
    if (cState.tab === "market") await refreshMarket();
    if (cState.tab === "dm") await refreshDm();
    else await refreshInbox();
  }

  function render() {
    const body = document.getElementById("community-body");
    if (!body) return;
    document.querySelectorAll("#community-tabs .modal-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.ctab === cState.tab);
      if (b.dataset.ctab === "dm") b.textContent = cState.unreadCount > 0 ? `Inbox (${cState.unreadCount})` : "Inbox / DM";
    });
    updateStatusBar();

    if (cState.tab === "help") {
      body.innerHTML = `
        <div class="comm-filter-row">
          <input id="comm-city-filter" type="search" class="field-input" style="flex:1" value="${escapeHtml(cState.filterCity)}" placeholder="Filter nearby city / area (e.g. Patna, Delhi)…" />
          <button type="button" class="pill-btn" id="comm-refresh-btn">↻</button>
        </div>
        <div class="comm-online-strip" id="comm-online-strip">${renderOnlineStripHtml()}</div>
        <div class="comm-chat-box" id="comm-room-list">${renderRoomListHtml()}</div>
        <div class="comm-send-row">
          <input id="comm-room-input" type="text" class="field-input" placeholder="Sabse help maango ya hello bolo…" maxlength="500" />
          <button type="button" class="btn-primary" id="comm-room-send">Send</button>
        </div>
        <div class="muted-note" style="font-size:10.5px;margin:6px 0 0;text-align:center">Safety: Phone number ya home address public chat me mat likho.</div>`;
      const listEl = document.getElementById("comm-room-list");
      if (listEl) listEl.scrollTop = listEl.scrollHeight;
      return;
    }

    if (cState.tab === "market") {
      body.innerHTML = `
        <div class="comm-filter-row">
          <input id="comm-mk-q" type="search" class="field-input" style="flex:1" value="${escapeHtml(cState.marketQuery)}" placeholder="Search part (Arduino, ESP32, sensor)…" />
          <input id="comm-mk-city" type="search" class="field-input" style="width:125px" value="${escapeHtml(cState.filterCity)}" placeholder="City / Area" />
          <button type="button" class="btn-primary" id="comm-toggle-sell">${cState.showSellForm ? "Close" : "+ Sell"}</button>
        </div>
        ${cState.showSellForm ? `<div class="card" style="margin-bottom:12px">
          <div class="card-title">Sell Your Extra Component</div>
          <div style="display:grid;grid-template-columns:1fr 110px;gap:8px;margin-bottom:8px">
            <input id="sell-title" type="text" class="field-input" placeholder="Part name (e.g. Arduino Uno R3)" />
            <input id="sell-price" type="number" min="0" class="field-input" placeholder="Price ₹" />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
            <select id="sell-cond" class="field-select">
              <option value="Used - Working">Used - Working</option>
              <option value="Like New">Like New</option>
              <option value="New">New (Sealed)</option>
            </select>
            <input id="sell-city" type="text" class="field-input" value="${escapeHtml(cState.profile.city)}" placeholder="City / Area" />
          </div>
          <input id="sell-note" type="text" class="field-input" style="margin-bottom:8px" placeholder="Short note (e.g. 2 months used, cable included)" />
          <button type="button" class="btn-primary" id="sell-submit">Post Listing</button>
          <div class="muted-note" style="margin:6px 0 0;font-size:11px">Safety Tip: Sirf safe public place / school me milein aur check karke hi pay karein.</div>
        </div>` : ""}
        <div class="comm-market-grid" id="comm-market-grid">${renderMarketCardsHtml()}</div>`;
      return;
    }

    if (cState.tab === "dm") {
      if (!cState.dmPeer) {
        body.innerHTML = cState.inbox.length
          ? `<div class="muted-note" style="margin-bottom:8px"><strong>Your Inbox (${cState.inbox.length})</strong> — tap any conversation to reply:</div>
            <div style="display:grid;gap:8px">
              ${cState.inbox.map((c) => `<button type="button" class="card" style="text-align:left;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-color:${c.unread ? "var(--accent)" : "var(--border)"}" data-dm-peer="${escapeHtml(c.peerId)}" data-dm-name="${escapeHtml(c.peerName)}" data-dm-city="${escapeHtml(c.peerCity || "")}">
                <div style="min-width:0">
                  <div style="font-weight:700;font-size:13px">${escapeHtml(c.peerName)} ${c.peerCity ? `<span class="comm-city-tag">${escapeHtml(c.peerCity)}</span>` : ""} ${c.unread ? `<span class="badge miss">NEW</span>` : ""}</div>
                  <div class="muted-note" style="margin:2px 0 0;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(c.preview || "")}</div>
                </div>
                <span class="comm-time">${timeAgo(c.updatedAt)}</span>
              </button>`).join("")}
            </div>`
          : `<div class="card warning">Abhi koi DM nahi aaya hai. Kisi bhi online maker ya seller ke paas <strong>💬 Chat</strong> button dabao — unka jawab yahi <strong>Inbox</strong> me dikhega!</div>`;
        return;
      }
      body.innerHTML = `
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;margin-bottom:10px;gap:8px">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <button type="button" class="pill-btn" id="comm-dm-back">← Inbox</button>
            <strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(cState.dmPeer.name)}</strong>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button type="button" class="pill-btn" data-report-id="${escapeHtml(cState.dmPeer.id)}" data-report-label="dm">Report</button>
            <button type="button" class="pill-btn" data-block-id="${escapeHtml(cState.dmPeer.id)}" data-block-name="${escapeHtml(cState.dmPeer.name)}">🚫 Block</button>
          </div>
        </div>
        <div class="comm-chat-box" id="comm-dm-list">${renderDmListHtml()}</div>
        <div class="comm-send-row">
          <input id="comm-dm-input" type="text" class="field-input" value="${escapeHtml(cState.dmPrefill || "")}" placeholder="Direct message likho…" maxlength="500" />
          <button type="button" class="btn-primary" id="comm-dm-send">Send</button>
        </div>`;
      cState.dmPrefill = "";
      const dmList = document.getElementById("comm-dm-list");
      if (dmList) dmList.scrollTop = dmList.scrollHeight;
      return;
    }

    const blocked = cState.profile.blockedIds || [];
    body.innerHTML = `
      <div class="card" style="margin-bottom:12px">
        <div class="card-title">My Maker Profile (Privacy Safe)</div>
        <div class="field-group"><label class="field-label">Display Name</label><input id="prof-name" type="text" class="field-input" value="${escapeHtml(cState.profile.name)}" maxlength="40" /></div>
        <div class="field-group"><label class="field-label">City / Area (NO exact home address!)</label><input id="prof-city" type="text" class="field-input" value="${escapeHtml(cState.profile.city)}" placeholder="e.g. Patna, Lucknow, Pune, Delhi" maxlength="40" /></div>
        <div class="field-group"><label class="field-label">Skills / What you build</label><input id="prof-skills" type="text" class="field-input" value="${escapeHtml(cState.profile.skills)}" placeholder="e.g. Arduino, ESP32, Python" maxlength="80" /></div>
        <button type="button" class="btn-primary" id="prof-save">Save Profile</button>
      </div>
      <div class="card">
        <div class="card-title">🚫 Blocked Users (${blocked.length})</div>
        ${blocked.length
          ? blocked.map((id) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border)">
              <span style="font-size:12.5px">${escapeHtml(cState.profile.blockedNames[id] || id)}</span>
              <button type="button" class="pill-btn" data-unblock-id="${escapeHtml(id)}">Unblock</button>
            </div>`).join("")
          : `<div class="muted-note" style="margin:0">Abhi koi user blocked nahi hai.</div>`}
      </div>`;
  }

  function bindEvents() {
    const modal = document.getElementById("community-modal");
    const tabs = document.getElementById("community-tabs");
    const body = document.getElementById("community-body");
    if (!modal || !tabs || !body) return;

    tabs.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-ctab]");
      if (!btn) return;
      cState.tab = btn.dataset.ctab;
      if (cState.tab === "dm" && !cState.dmPeer) await refreshInbox();
      await refreshActive();
      render();
    });

    body.addEventListener("input", (e) => {
      if (e.target.id === "comm-city-filter" || e.target.id === "comm-mk-city") cState.filterCity = e.target.value;
      if (e.target.id === "comm-mk-q") cState.marketQuery = e.target.value;
    });

    body.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.id === "comm-room-input") document.getElementById("comm-room-send")?.click();
      if (e.key === "Enter" && e.target.id === "comm-dm-input") document.getElementById("comm-dm-send")?.click();
      if (e.key === "Enter" && (e.target.id === "comm-city-filter" || e.target.id === "comm-mk-city" || e.target.id === "comm-mk-q")) {
        refreshActive().then(patchActiveDom);
      }
    });

    body.addEventListener("click", async (e) => {
      if (e.target.closest("#comm-refresh-btn")) { await refreshActive(); patchActiveDom(); return; }
      if (e.target.closest("#comm-toggle-sell")) { cState.showSellForm = !cState.showSellForm; render(); return; }
      if (e.target.closest("#comm-dm-back")) { cState.dmPeer = null; await refreshInbox(); render(); return; }

      const blockBtn = e.target.closest("[data-block-id]");
      if (blockBtn) { blockUser(blockBtn.dataset.blockId, blockBtn.dataset.blockName || "User"); return; }

      const unblockBtn = e.target.closest("[data-unblock-id]");
      if (unblockBtn) { unblockUser(unblockBtn.dataset.unblockId); return; }

      const repBtn = e.target.closest("[data-report-id]");
      if (repBtn) { await reportUser(repBtn.dataset.reportId, repBtn.dataset.reportLabel || "item"); return; }

      const dmBtn = e.target.closest("[data-dm-peer]");
      if (dmBtn) {
        cState.dmPeer = { id: dmBtn.dataset.dmPeer, name: dmBtn.dataset.dmName || "Maker", city: dmBtn.dataset.dmCity || "" };
        cState.dmPrefill = dmBtn.dataset.dmPrefill || "";
        cState.tab = "dm";
        await refreshDm();
        render();
        return;
      }

      if (e.target.closest("#comm-room-send")) {
        const inp = document.getElementById("comm-room-input");
        const text = inp?.value.trim();
        if (!text) return;
        try {
          const out = await commFetch("/api/community/room", {
            method: "POST",
            body: JSON.stringify({ userId: cState.profile.userId, name: cState.profile.name, city: cState.profile.city, text, tag: "help" }),
          });
          inp.value = "";
          if (out.warning) onToast(out.warning);
          await refreshRoom();
          patchActiveDom();
        } catch (err) { onToast(err.message); }
        return;
      }

      if (e.target.closest("#comm-dm-send")) {
        const inp = document.getElementById("comm-dm-input");
        const text = inp?.value.trim();
        if (!text || !cState.dmPeer) return;
        try {
          await commFetch("/api/community/dm", {
            method: "POST",
            body: JSON.stringify({
              fromId: cState.profile.userId,
              fromName: cState.profile.name,
              fromCity: cState.profile.city,
              toId: cState.dmPeer.id,
              toName: cState.dmPeer.name,
              toCity: cState.dmPeer.city,
              text,
            }),
          });
          inp.value = "";
          await refreshDm();
          patchActiveDom();
        } catch (err) { onToast(err.message); }
        return;
      }

      if (e.target.closest("#sell-submit")) {
        const title = document.getElementById("sell-title")?.value.trim();
        const priceInr = Number(document.getElementById("sell-price")?.value || 0);
        const condition = document.getElementById("sell-cond")?.value || "Used - Working";
        const city = document.getElementById("sell-city")?.value.trim() || cState.profile.city;
        const note = document.getElementById("sell-note")?.value.trim();
        if (!title) return onToast("Component ka naam likho!");
        try {
          const out = await commFetch("/api/community/market", {
            method: "POST",
            body: JSON.stringify({ userId: cState.profile.userId, name: cState.profile.name, title, priceInr, condition, city, note }),
          });
          cState.showSellForm = false;
          onToast(out.warning || "Component listed! Buyers ab DM kar sakte hain.");
          await refreshMarket();
          render();
        } catch (err) { onToast(err.message); }
        return;
      }

      const delBtn = e.target.closest("[data-del-listing]");
      if (delBtn) {
        try {
          await commFetch(`/api/community/market?id=${encodeURIComponent(delBtn.dataset.delListing)}&userId=${encodeURIComponent(cState.profile.userId)}`, { method: "DELETE" });
          onToast("Listing removed.");
          await refreshMarket();
          render();
        } catch (err) { onToast(err.message); }
        return;
      }

      if (e.target.closest("#prof-save")) {
        cState.profile.name = document.getElementById("prof-name")?.value.trim() || "Student Maker";
        cState.profile.city = document.getElementById("prof-city")?.value.trim() || "";
        cState.profile.skills = document.getElementById("prof-skills")?.value.trim() || "";
        cState.profile.completed = Boolean(cState.profile.name.length >= 2 && cState.profile.city.length >= 2);
        saveCommunityProfile(cState.profile);
        await refreshHeartbeat();
        onToast("Profile saved! ✓");
        render();
      }
    });

    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest("[data-close='community-modal']")) close();
    });
  }

  function open(initialTab = "help") {
    cState.open = true;
    cState.tab = initialTab;
    document.getElementById("community-modal")?.classList.remove("hidden");
    refreshActive().then(render);
    clearInterval(cState.pollTimer);
    // Non-destructive 30s poll (only when open & visible — protects KV free tier!)
    cState.pollTimer = setInterval(() => {
      if (cState.open && !document.hidden) refreshActive().then(patchActiveDom);
    }, 30000);
  }

  function close() {
    cState.open = false;
    clearInterval(cState.pollTimer);
    cState.pollTimer = null;
  }

  return {
    open,
    close,
    bindEvents,
    refreshPresence: refreshHeartbeat,
    startPresenceLoop,
    isProfileComplete,
    saveOnboardingProfile,
    deleteMyCommunityData,
    getProfile: () => loadCommunityProfile(getAuthUser()),
  };
}
