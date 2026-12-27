/**
 * JugaadLab Studio — Owner Admin Console Controller
 * External ES Module (strict CSP compatible, zero inline scripts).
 */

const PW_KEY = "jl_admin_pw_session";
const state = {
  password: sessionStorage.getItem(PW_KEY) || "",
  data: null,
  tab: "users",
  userFilter: "all", // all | logged | time
  filter: "",
};

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtTime(val) {
  if (!val) return "";
  try {
    return new Date(val).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  } catch { return String(val); }
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem ? `${m}m ${rem}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm ? `${h}h ${rm}m` : `${h}h`;
}

async function api(path, method = "GET") {
  const res = await fetch(path, {
    method,
    headers: { "X-Admin-Password": state.password },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function loadDashboard() {
  const data = await api("/api/admin/overview");
  state.data = data;
  $("login-view").classList.add("hidden");
  $("dash-view").classList.remove("hidden");
  $("dash-sub").textContent = data.persistent
    ? "Connected to Cloudflare KV (USER_DATA) · Private DMs & raw uploads are excluded."
    : "Warning: USER_DATA KV not bound — showing temporary memory data.";
  render();
}

function render() {
  const d = state.data;
  if (!d) return;
  const s = d.stats || {};

  $("stats-grid").innerHTML = [
    ["Total App Opens", s.totalOpens ?? 0],
    ["Unique Users", s.uniqueVisitors ?? 0],
    ["Logged-in (Gmail)", s.loggedInUsers ?? 0],
    ["Total Time Used", `${s.totalMinutes ?? 0} min`],
    ["Avg Time / User", `${s.avgMinutes ?? 0} min`],
    ["Today's Searches", s.todaySearches ?? 0],
    ["Saved Searches", s.totalLogs ?? 0],
    ["Online Now", s.onlineCount ?? 0],
    ["Feedback / Bugs", s.feedbackCount ?? 0],
    ["Market Listings", s.listingsCount ?? 0],
  ].map(([lbl, val]) => `<div class="stat"><div class="stat-val">${esc(val)}</div><div class="stat-lbl">${esc(lbl)}</div></div>`).join("");

  const topics = s.topTopics || [];
  $("topics-card").innerHTML = topics.length
    ? `<div class="muted" style="font-weight:700">Trending Topics</div><div class="topics">${topics.map((t) => `<span class="tag">${esc(t.word)} (${esc(t.count)})</span>`).join("")}</div>`
    : `<div class="muted">No search logs yet — new AI searches will show up here automatically.</div>`;

  document.querySelectorAll("#admin-tabs .tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));

  const q = state.filter.trim().toLowerCase();
  const clearBtn = $("btn-clear-current");
  clearBtn.classList.add("hidden");
  const filterBar = $("user-filter-bar");
  filterBar.innerHTML = "";

  const box = $("tab-content");

  if (state.tab === "users") {
    filterBar.innerHTML = [
      ["all", "All Users"],
      ["logged", "Logged-in"],
      ["time", "Most Time"],
    ].map(([id, lbl]) => `<button type="button" class="tab ${state.userFilter === id ? "active" : ""}" style="padding:5px 10px;font-size:11.5px" data-ufilter="${id}">${lbl}</button>`).join("");
    let rows = (d.visitors || []).filter((v) => !q || `${v.name} ${v.authName} ${v.email} ${v.city} ${v.device}`.toLowerCase().includes(q));
    if (state.userFilter === "logged") rows = rows.filter((v) => v.isLoggedIn);
    if (state.userFilter === "time") rows = rows.slice().sort((a, b) => (b.totalSeconds || 0) - (a.totalSeconds || 0));
    clearBtn.classList.remove("hidden");
    clearBtn.textContent = "Clear Analytics";
    clearBtn.dataset.clearTarget = "analytics";
    box.innerHTML = rows.length
      ? rows.map((v) => `<div class="row">
          <div class="row-head">
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <strong>${esc(v.authName || v.name || "Guest")}</strong>
              ${v.isLoggedIn ? `<span class="tag ok">Gmail Login</span>` : `<span class="tag">Guest</span>`}
              ${v.city ? `<span class="tag">${esc(v.city)}</span>` : ""}
              ${v.device ? `<span class="muted">${esc(v.device)}</span>` : ""}
            </div>
            <div style="display:flex;gap:6px;align-items:center">
              <span class="tag" style="background:#fef3c7;color:#b45309">⏱ ${esc(fmtDuration(v.totalSeconds))} (${esc(v.totalMinutes ?? 0)} min)</span>
              <span class="muted">${esc(fmtTime(v.lastSeen))}</span>
            </div>
          </div>
          <div class="muted" style="display:flex;gap:12px;flex-wrap:wrap;margin-top:3px">
            ${v.email ? `<span>Email: <strong>${esc(v.email)}</strong></span>` : ""}
            <span>Opens: <strong>${esc(v.opens || 0)}</strong></span>
            <span>Logins: <strong>${esc(v.logins || 0)}</strong></span>
            <span>Searches: <strong>${esc(v.searches || 0)}</strong></span>
            <span>First Seen: ${esc(fmtTime(v.firstSeen))}</span>
          </div>
        </div>`).join("")
      : `<div class="muted">No visitor analytics recorded yet — new app opens, logins &amp; minutes used will appear here automatically.</div>`;
    return;
  }

  if (state.tab === "searches") {
    clearBtn.classList.remove("hidden");
    clearBtn.textContent = "Clear Search Logs";
    clearBtn.dataset.clearTarget = "logs";
    const rows = (d.searchLogs || []).filter((l) => !q || `${l.userName} ${l.city} ${l.query} ${l.provider}`.toLowerCase().includes(q));
    box.innerHTML = rows.length
      ? rows.map((l) => `<div class="row">
          <div class="row-head">
            <div><strong>${esc(l.userName || "Guest")}</strong> ${l.city ? `<span class="tag">${esc(l.city)}</span>` : ""}</div>
            <div style="display:flex;gap:5px;align-items:center">
              ${l.provider ? `<span class="tag ok">${esc(l.provider)}</span>` : ""}
              ${l.hasAttachments ? `<span class="tag">📎 File</span>` : ""}
              <span class="muted">${esc(fmtTime(l.createdAt))}</span>
            </div>
          </div>
          <div style="font-size:13.5px;word-break:break-word">${esc(l.query)}</div>
        </div>`).join("")
      : `<div class="muted">No matching AI searches found.</div>`;
    return;
  }

  if (state.tab === "feedback") {
    const rows = (d.feedback || []).filter((f) => !q || `${f.type} ${f.message} ${f.contact}`.toLowerCase().includes(q));
    box.innerHTML = rows.length
      ? rows.map((f) => `<div class="row">
          <div class="row-head">
            <div><span class="tag ${f.type === "bug" ? "bad" : f.type === "praise" ? "ok" : ""}">${esc((f.type || "bug").toUpperCase())}</span> ${f.contact ? `<strong>${esc(f.contact)}</strong>` : ""}</div>
            <div style="display:flex;gap:6px;align-items:center">
              <span class="muted">${esc(fmtTime(f.createdAt))}</span>
              <button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:11px" data-del-fb="${esc(f.id)}">Delete</button>
            </div>
          </div>
          <div style="font-size:13px;margin:4px 0">${esc(f.message)}</div>
          ${(f.errors || []).length ? `<div class="muted" style="font-family:ui-monospace,monospace;font-size:11px">Errors: ${esc(f.errors.join(" | "))}</div>` : ""}
        </div>`).join("")
      : `<div class="muted">No feedback reports found.</div>`;
    return;
  }

  if (state.tab === "community") {
    const reps = d.reports || [];
    const listings = (d.listings || []).filter((l) => !q || `${l.title} ${l.sellerName} ${l.city}`.toLowerCase().includes(q));
    const room = (d.roomMessages || []).filter((m) => !q || `${m.name} ${m.city} ${m.text}`.toLowerCase().includes(q));
    if (reps.length) {
      clearBtn.classList.remove("hidden");
      clearBtn.textContent = "Clear Reports";
      clearBtn.dataset.clearTarget = "reports";
    }
    box.innerHTML = `
      ${reps.length ? `<div class="muted" style="font-weight:700;color:var(--rose)">🚩 User Reports (${reps.length})</div>` + reps.map((r) => `<div class="row" style="border-color:#fda4af"><div class="row-head"><strong>Target: ${esc(r.targetId)}</strong><span class="muted">${esc(fmtTime(r.createdAt))}</span></div><div style="font-size:12.5px">${esc(r.reason)} (by ${esc(r.reporterId)})</div></div>`).join("") : ""}
      <div class="muted" style="font-weight:700;margin-top:6px">Marketplace Listings (${listings.length})</div>
      ${listings.length ? listings.map((l) => `<div class="row"><div class="row-head"><div><strong>${esc(l.title)}</strong> · ₹${esc(l.priceInr)} <span class="tag">${esc(l.city || "—")}</span></div><button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:11px" data-del-listing="${esc(l.id)}">Remove</button></div><div class="muted">Seller: ${esc(l.sellerName)} · ${esc(l.condition)} · ${esc(l.note || "")}</div></div>`).join("") : `<div class="muted">No listings.</div>`}
      <div class="muted" style="font-weight:700;margin-top:8px">Public Help Chat (${room.length})</div>
      ${room.length ? room.map((m) => `<div class="row"><div class="row-head"><div><strong>${esc(m.name)}</strong> ${m.city ? `<span class="tag">${esc(m.city)}</span>` : ""}</div><div style="display:flex;gap:6px;align-items:center"><span class="muted">${esc(fmtTime(m.createdAt))}</span><button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:11px" data-del-room="${esc(m.id)}">Delete</button></div></div><div style="font-size:13px">${esc(m.text)}</div></div>`).join("") : `<div class="muted">No room messages.</div>`}`;
    return;
  }

  const online = (d.online || []).filter((u) => !q || `${u.name} ${u.city} ${u.skills}`.toLowerCase().includes(q));
  box.innerHTML = online.length
    ? online.map((u) => `<div class="row"><div class="row-head"><div><strong>${esc(u.name)}</strong> ${u.city ? `<span class="tag">${esc(u.city)}</span>` : ""}</div><span class="tag ok">Online · ${esc(fmtTime(u.lastSeen))}</span></div><div class="muted">${esc(u.skills || "")}</div></div>`).join("")
    : `<div class="muted">No makers currently online (last 5 minutes).</div>`;
}

function exportCsv() {
  const logs = state.data?.searchLogs || [];
  const header = ["Time", "User", "City", "Provider", "Query"];
  const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [header.join(","), ...logs.map((l) => [fmtTime(l.createdAt), l.userName, l.city, l.provider, l.query].map(escCsv).join(","))];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `jugaadlab-searches-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportUsersCsv() {
  const rows = state.data?.visitors || [];
  const header = ["Name", "Gmail", "LoggedIn", "City", "Device", "MinutesUsed", "Opens", "Logins", "Searches", "FirstSeen", "LastSeen"];
  const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [
    header.join(","),
    ...rows.map((v) => [v.authName || v.name || "Guest", v.email || "", v.isLoggedIn ? "Yes" : "No", v.city || "", v.device || "", v.totalMinutes ?? 0, v.opens || 0, v.logins || 0, v.searches || 0, fmtTime(v.firstSeen), fmtTime(v.lastSeen)].map(escCsv).join(",")),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `jugaadlab-users-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = $("admin-pw").value.trim();
  if (!pw) return;
  state.password = pw;
  $("login-err").textContent = "Checking…";
  try {
    await loadDashboard();
    sessionStorage.setItem(PW_KEY, pw);
    $("login-err").textContent = "";
  } catch (err) {
    sessionStorage.removeItem(PW_KEY);
    state.password = "";
    $("login-err").textContent = err.message || "Login failed.";
  }
});

$("btn-logout").addEventListener("click", () => {
  sessionStorage.removeItem(PW_KEY);
  state.password = "";
  state.data = null;
  $("admin-pw").value = "";
  $("dash-view").classList.add("hidden");
  $("login-view").classList.remove("hidden");
});

$("btn-refresh").addEventListener("click", () => loadDashboard().catch((err) => alert(err.message)));
$("btn-export-csv").addEventListener("click", exportCsv);
$("btn-export-users-csv").addEventListener("click", exportUsersCsv);
$("admin-search").addEventListener("input", (e) => { state.filter = e.target.value; render(); });
$("user-filter-bar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-ufilter]");
  if (!b) return;
  state.userFilter = b.dataset.ufilter;
  render();
});

$("admin-tabs").addEventListener("click", (e) => {
  const t = e.target.closest("[data-tab]");
  if (!t) return;
  state.tab = t.dataset.tab;
  render();
});

$("btn-clear-current").addEventListener("click", async () => {
  const target = $("btn-clear-current").dataset.clearTarget;
  if (!target) return;
  await api(`/api/admin/${target}`, "DELETE");
  await loadDashboard();
});

$("tab-content").addEventListener("click", async (e) => {
  const fb = e.target.closest("[data-del-fb]");
  if (fb) { await api(`/api/admin/feedback?id=${encodeURIComponent(fb.dataset.delFb)}`, "DELETE"); await loadDashboard(); return; }
  const ls = e.target.closest("[data-del-listing]");
  if (ls) { await api(`/api/admin/listing?id=${encodeURIComponent(ls.dataset.delListing)}`, "DELETE"); await loadDashboard(); return; }
  const rm = e.target.closest("[data-del-room]");
  if (rm) { await api(`/api/admin/room?id=${encodeURIComponent(rm.dataset.delRoom)}`, "DELETE"); await loadDashboard(); }
});

if (state.password) {
  loadDashboard().catch(() => {
    sessionStorage.removeItem(PW_KEY);
    state.password = "";
  });
}
