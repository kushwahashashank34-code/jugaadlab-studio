/**
 * JugaadLab Studio — Professional Community Hub UI
 * Features: Live Online Makers, Nearby City Filter, Public Help Chat,
 * Buy/Sell Components Marketplace, 1-to-1 Direct Messages, Block & Report Safety.
 */

import { escapeHtml } from "../engine/markdown.js";

const COMM_KEY = "jl_v2_community_profile";

export function loadCommunityProfile(authUser = null) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(COMM_KEY) || "null"); } catch {}
  const userId = authUser?.sub
    ? `g_${String(authUser.sub).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32)}`
    : (saved?.userId || `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`);
  const completed = Boolean(
    saved?.completed &&
    String(saved?.name || "").trim().length >= 2 &&
    String(saved?.city || "").trim().length >= 2
  );
  const profile = {
    userId,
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

async function commFetch(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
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
    dmPeer: null, // { id, name, city }
    dmMessages: [],
    filterCity: "",
    marketQuery: "",
    showSellForm: false,
    pollTimer: null,
  };

  const blockedSet = () => new Set(cState.profile.blockedIds || []);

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
      const badge = document.getElementById("online-count-badge");
      if (badge) {
        badge.textContent = String(Math.max(1, cState.totalOnline));
        badge.classList.remove("hidden");
      }
    } catch {}
  }

  let bgTimer = null;
  function startPresenceLoop() {
    clearInterval(bgTimer);
    refreshHeartbeat();
    bgTimer = setInterval(() => {
      if (!document.hidden && cState.profile.completed) refreshHeartbeat();
    }, 60000);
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
    if (!cState.dmPeer?.id) return;
    try {
      const qs = new URLSearchParams({ userId: cState.profile.userId, peerId: cState.dmPeer.id });
      const data = await commFetch(`/api/community/dm?${qs.toString()}`);
      cState.persistent = data.persistent;
      cState.dmMessages = data.messages || [];
    } catch {}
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
    onToast(`${targetName} blocked. Unke messages & listings hide ho gaye.`);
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
        body: JSON.stringify({ reporterId: cState.profile.userId, targetId, reason: `Reported from Community Hub (${label})` }),
      });
      onToast("Reported! Owner will review this safely.");
    } catch {
      onToast("Report failed — try again.");
    }
  }

  async function refreshActive() {
    cState.profile = loadCommunityProfile(getAuthUser());
    await refreshHeartbeat();
    if (cState.tab === "help") await refreshRoom();
    if (cState.tab === "market") await refreshMarket();
    if (cState.tab === "dm") await refreshDm();
    const badge = document.getElementById("online-count-badge");
    if (badge) {
      badge.textContent = String(Math.max(1, cState.totalOnline));
      badge.classList.remove("hidden");
    }
  }

  function render() {
    const body = document.getElementById("community-body");
    const statusBar = document.getElementById("comm-status-bar");
    if (!body) return;

    document.querySelectorAll("#community-tabs .modal-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.ctab === cState.tab);
    });

    if (statusBar) {
      const storageLabel = cState.persistent === true
        ? `🟢 Live Global Sync`
        : cState.persistent === false
        ? `🟡 Live Beta (add USER_DATA KV for permanent storage)`
        : `Connecting…`;
      statusBar.innerHTML = `<span><span class="status-dot live" style="display:inline-block;margin-right:5px"></span><strong>${Math.max(1, cState.totalOnline)}</strong> online now</span><span style="opacity:.78;font-size:11px">${storageLabel}</span>`;
    }

    if (cState.tab === "help") {
      body.innerHTML = `
        <div class="comm-filter-row">
          <input id="comm-city-filter" type="search" class="field-input" style="flex:1" value="${escapeHtml(cState.filterCity)}" placeholder="Filter nearby city / area (e.g. Patna, Delhi)…" />
          <button type="button" class="pill-btn" id="comm-refresh-btn">↻</button>
        </div>
        <div class="comm-online-strip">
          ${cState.online.length
            ? cState.online.map((u) => {
                const isMe = u.id === cState.profile.userId;
                return `<div class="comm-user-pill">
                  <span class="status-dot live"></span>
                  <strong>${escapeHtml(u.name)}${isMe ? " (You)" : ""}</strong>
                  ${u.city ? `<span class="comm-city-tag">${escapeHtml(u.city)}</span>` : ""}
                  ${!isMe ? `<button type="button" class="comm-mini-btn" data-dm-peer="${escapeHtml(u.id)}" data-dm-name="${escapeHtml(u.name)}" data-dm-city="${escapeHtml(u.city || "")}" title="Chat">💬</button><button type="button" class="comm-mini-btn" data-block-id="${escapeHtml(u.id)}" data-block-name="${escapeHtml(u.name)}" title="Block">🚫</button>` : ""}
                </div>`;
              }).join("")
            : `<span class="muted-note" style="margin:0;font-size:12px">Abhi koi maker online nahi mila — apna city filter clear karo!</span>`}
        </div>
        <div class="comm-chat-box" id="comm-room-list">
          ${cState.roomMessages.length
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
            : `<div class="muted-note" style="text-align:center;padding:18px">Pehla message likho! Kisi se help maango ya apne project ka tip share karo 🤝</div>`}
        </div>
        <div class="comm-send-row">
          <input id="comm-room-input" type="text" class="field-input" placeholder="Sabse help maango ya hello bolo…" maxlength="500" />
          <button type="button" class="btn-primary" id="comm-room-send">Send</button>
        </div>`;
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
            <input id="sell-city" type="text" class="field-input" value="${escapeHtml(cState.profile.city)}" placeholder="City / Area (e.g. Patna)" />
          </div>
          <input id="sell-note" type="text" class="field-input" style="margin-bottom:8px" placeholder="Short note (e.g. 2 months used, cable included)" />
          <button type="button" class="btn-primary" id="sell-submit">Post Listing</button>
          <div class="muted-note" style="margin:6px 0 0;font-size:11px">Safety Tip: Sirf safe public place / school me milein aur check karke hi cash/UPI pay karein.</div>
        </div>` : ""}
        <div class="comm-market-grid">
          ${cState.listings.length
            ? cState.listings.map((l) => {
                const mine = l.sellerId === cState.profile.userId;
                return `<div class="card comm-listing-card">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                    <div>
                      <div style="font-weight:800;font-size:13.5px">${escapeHtml(l.title)}</div>
                      <div class="muted-note" style="margin:2px 0 4px;font-size:11.5px">${escapeHtml(l.sellerName)}${l.city ? ` · 📍 ${escapeHtml(l.city)}` : ""} · ${timeAgo(l.createdAt)}</div>
                    </div>
                    <div style="text-align:right">
                      <div style="font-weight:800;font-size:15px;color:var(--emerald)">₹${l.priceInr}</div>
                      <span class="badge blue">${escapeHtml(l.condition)}</span>
                    </div>
                  </div>
                  ${l.note ? `<div style="font-size:12px;color:var(--text-muted);margin:4px 0 8px">${escapeHtml(l.note)}</div>` : ""}
                  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
                    ${mine
                      ? `<button type="button" class="pill-btn" data-del-listing="${escapeHtml(l.id)}">🗑 Remove</button>`
                      : `<button type="button" class="pill-btn accent" data-dm-peer="${escapeHtml(l.sellerId)}" data-dm-name="${escapeHtml(l.sellerName)}" data-dm-city="${escapeHtml(l.city || "")}" data-dm-prefill="Hi! Kya '${escapeHtml(l.title)}' (₹${l.priceInr}) abhi available hai?">💬 Chat Seller</button>
                         <button type="button" class="pill-btn" data-report-id="${escapeHtml(l.sellerId)}" data-report-label="listing:${escapeHtml(l.title)}">Report</button>
                         <button type="button" class="pill-btn" data-block-id="${escapeHtml(l.sellerId)}" data-block-name="${escapeHtml(l.sellerName)}">Block</button>`}
                  </div>
                </div>`;
              }).join("")
            : `<div class="muted-note" style="text-align:center;padding:24px">Abhi koi component listed nahi hai — upar <strong>+ Sell</strong> dabao aur pehla listing dalo!</div>`}
        </div>`;
      return;
    }

    if (cState.tab === "dm") {
      if (!cState.dmPeer) {
        body.innerHTML = `<div class="card warning">Kisi bhi online maker ya seller ke paas <strong>💬 Chat</strong> button dabao — 1-to-1 private chat yahan khul jayegi!</div>`;
        return;
      }
      body.innerHTML = `
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;margin-bottom:10px">
          <div>
            <strong>${escapeHtml(cState.dmPeer.name)}</strong>
            ${cState.dmPeer.city ? `<span class="comm-city-tag" style="margin-left:6px">📍 ${escapeHtml(cState.dmPeer.city)}</span>` : ""}
          </div>
          <div style="display:flex;gap:6px">
            <button type="button" class="pill-btn" data-report-id="${escapeHtml(cState.dmPeer.id)}" data-report-label="dm">Report</button>
            <button type="button" class="pill-btn" data-block-id="${escapeHtml(cState.dmPeer.id)}" data-block-name="${escapeHtml(cState.dmPeer.name)}">🚫 Block</button>
          </div>
        </div>
        <div class="comm-chat-box" id="comm-dm-list">
          ${cState.dmMessages.length
            ? cState.dmMessages.map((m) => `<div class="comm-msg ${m.fromId === cState.profile.userId ? "mine" : ""}">
                <div class="comm-msg-head"><strong>${escapeHtml(m.fromName)}</strong><span class="comm-time">${timeAgo(m.createdAt)}</span></div>
                <div class="comm-msg-text">${escapeHtml(m.text)}</div>
              </div>`).join("")
            : `<div class="muted-note" style="text-align:center;padding:18px">Conversation start karo!</div>`}
        </div>
        <div class="comm-send-row">
          <input id="comm-dm-input" type="text" class="field-input" value="${escapeHtml(cState.dmPrefill || "")}" placeholder="Direct message likho…" maxlength="500" />
          <button type="button" class="btn-primary" id="comm-dm-send">Send</button>
        </div>`;
      cState.dmPrefill = "";
      const dmList = document.getElementById("comm-dm-list");
      if (dmList) dmList.scrollTop = dmList.scrollHeight;
      return;
    }

    // Profile & Blocked Safety Tab
    const blocked = cState.profile.blockedIds || [];
    body.innerHTML = `
      <div class="card" style="margin-bottom:12px">
        <div class="card-title">My Maker Profile (Privacy Safe)</div>
        <div class="field-group"><label class="field-label">Display Name</label><input id="prof-name" type="text" class="field-input" value="${escapeHtml(cState.profile.name)}" maxlength="40" /></div>
        <div class="field-group"><label class="field-label">City / Area (For nearby buyers &amp; makers — NO exact address!)</label><input id="prof-city" type="text" class="field-input" value="${escapeHtml(cState.profile.city)}" placeholder="e.g. Patna, Lucknow, Pune, Delhi" maxlength="40" /></div>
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
        refreshActive().then(render);
      }
    });

    body.addEventListener("click", async (e) => {
      if (e.target.closest("#comm-refresh-btn")) { await refreshActive(); render(); return; }
      if (e.target.closest("#comm-toggle-sell")) { cState.showSellForm = !cState.showSellForm; render(); return; }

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
          await commFetch("/api/community/room", {
            method: "POST",
            body: JSON.stringify({ userId: cState.profile.userId, name: cState.profile.name, city: cState.profile.city, text, tag: "help" }),
          });
          inp.value = "";
          await refreshRoom();
          render();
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
            body: JSON.stringify({ fromId: cState.profile.userId, fromName: cState.profile.name, toId: cState.dmPeer.id, text }),
          });
          inp.value = "";
          await refreshDm();
          render();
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
          await commFetch("/api/community/market", {
            method: "POST",
            body: JSON.stringify({ userId: cState.profile.userId, name: cState.profile.name, title, priceInr, condition, city, note }),
          });
          cState.showSellForm = false;
          onToast("Component listed! Nearby buyers ab chat kar sakte hain.");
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

    // Clean polling only while modal stays visible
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
    cState.pollTimer = setInterval(() => {
      if (cState.open) refreshActive().then(render);
    }, 10000);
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
  };
}
