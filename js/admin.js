/**
 * JugaadLab Studio — Super Admin Console Controller
 * Zero external dependencies · Strict CSP safe · Private DMs & secrets never exposed.
 */

const PW_KEY = "jl_admin_pw_session";
const state = {
  password: sessionStorage.getItem(PW_KEY) || "",
  data: null,
  tab: "overview",
  userFilter: "all",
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
  if (!val) return "—";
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

async function api(path, method = "GET", body = undefined) {
  const opts = {
    method,
    headers: {
      "X-Admin-Password": state.password,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    cache: "no-store",
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function isBanned(id) {
  const list = state.data?.config?.bannedIds || [];
  const k = String(id || "").toLowerCase();
  return k && list.some((b) => String(b?.id || b).toLowerCase() === k);
}

function downloadJson(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function renderBarList(items, labelKey, countKey, fillCls = "") {
  if (!items?.length) return `<div class="muted">No data yet.</div>`;
  const max = Math.max(1, ...items.map((x) => Number(x[countKey]) || 0));
  return items.map((x) => {
    const pct = Math.max(4, Math.round(((Number(x[countKey]) || 0) / max) * 100));
    return `<div class="bar-row"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600">${esc(x[labelKey])}</div><div class="bar-track"><div class="bar-fill ${fillCls}" style="width:${pct}%"></div></div><div style="text-align:right;font-weight:700">${esc(x[countKey])}</div></div>`;
  }).join("");
}

function renderGrowthChart(series = []) {
  if (!series.length) return `<div class="muted">No daily activity yet.</div>`;
  const W = 720;
  const H = 190;
  const padL = 32;
  const padB = 26;
  const padT = 12;
  const chartW = W - padL - 12;
  const chartH = H - padB - padT;
  const max = Math.max(4, ...series.map((d) => Math.max(d.opens || 0, d.searches || 0, d.logins || 0)));
  const groupW = chartW / series.length;
  const bw = Math.max(5, Math.floor((groupW - 8) / 3));
  let bars = "";
  series.forEach((d, i) => {
    const gx = padL + i * groupW + 3;
    const hOpen = Math.round(((d.opens || 0) / max) * chartH);
    const hSrch = Math.round(((d.searches || 0) / max) * chartH);
    const hLog = Math.round(((d.logins || 0) / max) * chartH);
    bars += `<rect x="${gx}" y="${padT + chartH - hOpen}" width="${bw}" height="${hOpen}" rx="2" fill="#2563eb"><title>${esc(d.date)} Opens: ${d.opens}</title></rect>`;
    bars += `<rect x="${gx + bw + 1}" y="${padT + chartH - hSrch}" width="${bw}" height="${hSrch}" rx="2" fill="#10b981"><title>${esc(d.date)} Searches: ${d.searches}</title></rect>`;
    bars += `<rect x="${gx + (bw + 1) * 2}" y="${padT + chartH - hLog}" width="${bw}" height="${hLog}" rx="2" fill="#f59e0b"><title>${esc(d.date)} Logins: ${d.logins}</title></rect>`;
    if (i % 2 === 0 || i === series.length - 1) {
      bars += `<text x="${gx + bw * 1.5}" y="${H - 8}" font-size="10" fill="#64748b" text-anchor="middle">${esc(d.label)}</text>`;
    }
  });
  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + chartH}" stroke="#cbd5e1" />
      <line x1="${padL}" y1="${padT + chartH}" x2="${W - 8}" y2="${padT + chartH}" stroke="#cbd5e1" />
      <text x="${padL - 5}" y="${padT + 9}" font-size="10" fill="#64748b" text-anchor="end">${max}</text>
      <text x="${padL - 5}" y="${padT + chartH}" font-size="10" fill="#64748b" text-anchor="end">0</text>
      ${bars}
    </svg>
    <div class="chart-legend">
      <span><i style="background:#2563eb"></i>Opens</span>
      <span><i style="background:#10b981"></i>Searches</span>
      <span><i style="background:#f59e0b"></i>Gmail Logins</span>
    </div>`;
}

async function loadDashboard() {
  const data = await api("/api/admin/overview");
  state.data = data;
  $("login-view").classList.add("hidden");
  $("dash-view").classList.remove("hidden");
  $("dash-sub").textContent = data.persistent
    ? "Live Cloudflare KV (USER_DATA) · Private 1-to-1 DMs & raw uploads are never exposed."
    : "Warning: USER_DATA KV not bound — showing temporary memory data.";
  render();
}

function render() {
  const d = state.data;
  if (!d) return;
  const s = d.stats || {};

  $("stats-grid").innerHTML = [
    ["Total Opens", s.totalOpens ?? 0, ""],
    ["Unique Users", s.uniqueVisitors ?? 0, ""],
    ["Gmail Logins", s.loggedInUsers ?? 0, "ok"],
    ["Total Time", `${s.totalMinutes ?? 0}m`, ""],
    ["Avg / User", `${s.avgMinutes ?? 0}m`, ""],
    ["Retention", `${s.retentionPct ?? 0}%`, "ok"],
    ["Today Searches", s.todaySearches ?? 0, ""],
    ["Online Now", s.onlineCount ?? 0, "ok"],
    ["Abuse Alerts", s.abuseAlertCount ?? 0, s.abuseAlertCount ? "warn" : ""],
    ["Banned", s.bannedCount ?? 0, s.bannedCount ? "warn" : ""],
  ].map(([lbl, val, cls]) => `<div class="stat ${cls}"><div class="stat-val">${esc(val)}</div><div class="stat-lbl">${esc(lbl)}</div></div>`).join("");

  const modBtn = $("tab-btn-mod");
  const alertTotal = (s.abuseAlertCount || 0) + (s.reportsCount || 0);
  modBtn.innerHTML = alertTotal ? `Moderation<span class="dot">${alertTotal}</span>` : "Moderation";

  document.querySelectorAll("#admin-tabs .tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));

  const q = state.filter.trim().toLowerCase();
  const clearBtn = $("btn-clear-current");
  clearBtn.classList.add("hidden");
  const filterBar = $("user-filter-bar");
  filterBar.innerHTML = "";
  const toolbar = $("panel-toolbar");
  toolbar.classList.toggle("hidden", state.tab === "overview" || state.tab === "controls");

  const box = $("tab-content");

  // ---------- OVERVIEW TAB ----------
  if (state.tab === "overview") {
    const devTotal = Math.max(1, (d.devices?.Mobile || 0) + (d.devices?.Desktop || 0) + (d.devices?.Other || 0));
    const devRows = [
      { label: "Mobile", count: `${d.devices?.Mobile || 0} (${Math.round(((d.devices?.Mobile || 0) / devTotal) * 100)}%)`, val: d.devices?.Mobile || 0 },
      { label: "Desktop", count: `${d.devices?.Desktop || 0} (${Math.round(((d.devices?.Desktop || 0) / devTotal) * 100)}%)`, val: d.devices?.Desktop || 0 },
    ];
    const aiRows = Object.entries(d.aiHealth || {});
    const topics = s.topTopics || [];
    const featNames = { sim: "Live Sim", diagram: "Diagram", parts: "Parts & ₹", safety: "Safety", code: "Code", brief: "Viva", pdf: "PDF Report", storyboard: "Storyboard PNG", tools: "Maker Tools", community: "Community" };
    const featList = (d.features || []).map((f) => ({ name: featNames[f.name] || f.name, count: f.count }));

    box.innerHTML = `
      <div class="card" style="background:#f8fafc">
        <h3>14-Day Activity Graph (IST)</h3>
        ${renderGrowthChart(d.dailySeries)}
      </div>
      <div class="grid2">
        <div class="card" style="background:#f8fafc;margin:0">
          <h3>Student Retention</h3>
          <div style="font-size:28px;font-weight:800;color:var(--emerald)">${esc(s.retentionPct ?? 0)}% returning</div>
          <div class="muted" style="margin-bottom:8px">Returning (2+ opens): <strong>${esc(s.returningUsers ?? 0)}</strong> · One-time: <strong>${esc(s.oneTimeUsers ?? 0)}</strong></div>
          <div class="bar-track" style="height:12px"><div class="bar-fill ok" style="width:${Math.max(4, s.retentionPct || 0)}%"></div></div>
          <h3 style="margin-top:16px">Devices</h3>
          ${devRows.map((x) => `<div class="bar-row"><div>${esc(x.label)}</div><div class="bar-track"><div class="bar-fill" style="width:${Math.max(4, Math.round((x.val / devTotal) * 100))}%"></div></div><div style="text-align:right;font-size:11px;font-weight:700">${esc(x.count.split(" ")[0])}</div></div>`).join("")}
        </div>
        <div class="card" style="background:#f8fafc;margin:0">
          <h3>AI Provider Health &amp; Speed</h3>
          ${aiRows.length ? aiRows.map(([prov, info]) => {
            const tot = (info.ok || 0) + (info.fail || 0);
            const rate = tot ? Math.round(((info.ok || 0) / tot) * 100) : 100;
            return `<div class="row" style="background:#fff;margin-bottom:6px">
              <div class="row-head"><strong>${esc(prov.toUpperCase())}</strong><span class="tag ${rate >= 85 ? "ok" : "bad"}">${rate}% OK · avg ${esc(info.avgMs || 0)} ms</span></div>
              <div class="muted">Success: ${esc(info.ok || 0)} · Fails: ${esc(info.fail || 0)} ${info.lastError ? `· Last err: ${esc(info.lastError)}` : ""}</div>
            </div>`;
          }).join("") : `<div class="muted">No AI speed stats recorded yet — will appear after the next AI chat message.</div>`}
        </div>
      </div>
      <div class="grid2" style="margin-top:12px">
        <div class="card" style="background:#f8fafc;margin:0">
          <h3>Traffic Sources (?ref=yt / insta / wa)</h3>
          ${renderBarList(d.sources, "source", "count", "ok")}
        </div>
        <div class="card" style="background:#f8fafc;margin:0">
          <h3>Top Cities</h3>
          ${renderBarList(d.topCities, "city", "count")}
        </div>
      </div>
      <div class="grid2" style="margin-top:12px">
        <div class="card" style="background:#f8fafc;margin:0">
          <h3>Top Clicked Features</h3>
          ${renderBarList(featList, "name", "count", "warn")}
        </div>
        <div class="card" style="background:#f8fafc;margin:0">
          <h3>Most Popular Projects</h3>
          ${renderBarList(d.topProjects, "title", "count")}
          <div class="muted" style="font-weight:700;margin-top:12px">Trending Search Words</div>
          <div class="topics">${topics.length ? topics.map((t) => `<span class="tag">${esc(t.word)} (${esc(t.count)})</span>`).join("") : `<span class="muted">—</span>`}</div>
        </div>
      </div>`;
    return;
  }

  // ---------- USERS & TIME TAB ----------
  if (state.tab === "users") {
    filterBar.innerHTML = [
      ["all", "All Users"],
      ["logged", "Logged-in"],
      ["time", "Most Time"],
    ].map(([id, lbl]) => `<button type="button" class="tab ${state.userFilter === id ? "active" : ""}" style="padding:5px 10px;font-size:11.5px" data-ufilter="${id}">${lbl}</button>`).join("");
    let rows = (d.visitors || []).filter((v) => !q || `${v.name} ${v.authName} ${v.email} ${v.city} ${v.device} ${v.source}`.toLowerCase().includes(q));
    if (state.userFilter === "logged") rows = rows.filter((v) => v.isLoggedIn);
    if (state.userFilter === "time") rows = rows.slice().sort((a, b) => (b.totalSeconds || 0) - (a.totalSeconds || 0));
    clearBtn.classList.remove("hidden");
    clearBtn.textContent = "Clear Analytics";
    clearBtn.dataset.clearTarget = "analytics";
    box.innerHTML = `<div class="list">${rows.length
      ? rows.map((v) => `<div class="row clickable" data-open-user="${esc(v.visitorId)}">
          <div class="row-head">
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <strong>${esc(v.authName || v.name || "Guest")}</strong>
              ${v.isLoggedIn ? `<span class="tag ok">Gmail</span>` : `<span class="tag">Guest</span>`}
              ${isBanned(v.visitorId) || isBanned(v.email) ? `<span class="tag bad">BANNED</span>` : ""}
              ${v.city ? `<span class="tag">${esc(v.city)}</span>` : ""}
              ${v.source ? `<span class="tag warn">${esc(v.source)}</span>` : ""}
              ${v.device ? `<span class="muted">${esc(v.device)}</span>` : ""}
            </div>
            <div style="display:flex;gap:6px;align-items:center">
              <span class="tag warn">⏱ ${esc(fmtDuration(v.totalSeconds))}</span>
              <span class="muted">${esc(fmtTime(v.lastSeen))}</span>
            </div>
          </div>
          <div class="muted" style="display:flex;gap:12px;flex-wrap:wrap;margin-top:3px">
            ${v.email ? `<span>Email: <strong>${esc(v.email)}</strong></span>` : ""}
            <span>Opens: <strong>${esc(v.opens || 0)}</strong></span>
            <span>Logins: <strong>${esc(v.logins || 0)}</strong></span>
            <span>Searches: <strong>${esc(v.searches || 0)}</strong></span>
            <span style="color:var(--accent)">Tap for Timeline →</span>
          </div>
        </div>`).join("")
      : `<div class="muted">No visitor analytics yet.</div>`}</div>`;
    return;
  }

  // ---------- AI SEARCHES TAB ----------
  if (state.tab === "searches") {
    clearBtn.classList.remove("hidden");
    clearBtn.textContent = "Clear Search Logs";
    clearBtn.dataset.clearTarget = "logs";
    const rows = (d.searchLogs || []).filter((l) => !q || `${l.userName} ${l.city} ${l.query} ${l.provider}`.toLowerCase().includes(q));
    box.innerHTML = `<div class="list">${rows.length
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
      : `<div class="muted">No matching AI searches found.</div>`}</div>`;
    return;
  }

  // ---------- MODERATION TAB (Abuse Alerts + Reports + Banned + Market + Room) ----------
  if (state.tab === "moderation") {
    const alerts = d.abuseAlerts || [];
    const reps = d.reports || [];
    const banned = d.config?.bannedIds || [];
    const listings = (d.listings || []).filter((l) => !q || `${l.title} ${l.sellerName} ${l.city}`.toLowerCase().includes(q));
    const room = (d.roomMessages || []).filter((m) => !q || `${m.name} ${m.city} ${m.text}`.toLowerCase().includes(q));
    if (reps.length) {
      clearBtn.classList.remove("hidden");
      clearBtn.textContent = "Clear Reports";
      clearBtn.dataset.clearTarget = "reports";
    }
    box.innerHTML = `<div class="list">
      ${alerts.length ? `<h3>Auto-Flagged Abuse Alerts (${alerts.length})</h3>` + alerts.map((a) => `<div class="row" style="border-color:#fda4af;background:#fff1f2">
        <div class="row-head">
          <div><span class="tag bad">${esc(a.reasons.join(" · "))}</span> <strong>${esc(a.user)}</strong> <span class="muted">(${esc(a.kind)})</span></div>
          <div style="display:flex;gap:5px">
            ${a.userId ? `<button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:11px" data-ban-id="${esc(a.userId)}" data-ban-label="${esc(a.user)}">Ban</button>` : ""}
            <button type="button" class="btn" style="padding:3px 8px;font-size:11px" ${a.kind === "room" ? `data-del-room="${esc(a.id)}"` : `data-del-listing="${esc(a.id)}"`}>Delete</button>
          </div>
        </div>
        <div style="font-size:12.5px">${esc(a.text)}</div>
      </div>`).join("") : `<div class="row" style="background:var(--emerald-soft);border-color:#a7f3d0"><strong style="color:var(--emerald)">Zero auto-flagged abuse alerts right now.</strong></div>`}

      ${banned.length ? `<h3 style="margin-top:10px">Banned / Muted Users (${banned.length})</h3>` + banned.map((b) => `<div class="row">
        <div class="row-head">
          <div><strong>${esc(b.label || b.id)}</strong> <span class="tag bad">ID: ${esc(b.id)}</span></div>
          <button type="button" class="btn" style="padding:3px 9px;font-size:11px" data-unban-id="${esc(b.id)}">Unban</button>
        </div>
        <div class="muted">${esc(b.reason || "")} · ${esc(fmtTime(b.bannedAt))}</div>
      </div>`).join("") : ""}

      ${reps.length ? `<h3 style="margin-top:10px;color:var(--rose)">User Reports (${reps.length})</h3>` + reps.map((r) => `<div class="row" style="border-color:#fda4af"><div class="row-head"><strong>Target: ${esc(r.targetId)}</strong><span class="muted">${esc(fmtTime(r.createdAt))}</span></div><div style="font-size:12.5px">${esc(r.reason)} (by ${esc(r.reporterId)})</div></div>`).join("") : ""}

      <h3 style="margin-top:10px">Marketplace Listings (${listings.length})</h3>
      ${listings.length ? listings.map((l) => `<div class="row"><div class="row-head"><div><strong>${esc(l.title)}</strong> · ₹${esc(l.priceInr)} <span class="tag">${esc(l.city || "—")}</span></div><div style="display:flex;gap:5px"><button type="button" class="btn" style="padding:3px 8px;font-size:11px" data-ban-id="${esc(l.sellerId)}" data-ban-label="${esc(l.sellerName)}">Ban</button><button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:11px" data-del-listing="${esc(l.id)}">Remove</button></div></div><div class="muted">Seller: ${esc(l.sellerName)} · ${esc(l.condition)} · ${esc(l.note || "")}</div></div>`).join("") : `<div class="muted">No listings.</div>`}

      <h3 style="margin-top:10px">Public Help Chat (${room.length})</h3>
      ${room.length ? room.map((m) => `<div class="row"><div class="row-head"><div><strong>${esc(m.name)}</strong> ${m.city ? `<span class="tag">${esc(m.city)}</span>` : ""}</div><div style="display:flex;gap:5px;align-items:center"><span class="muted">${esc(fmtTime(m.createdAt))}</span><button type="button" class="btn" style="padding:3px 8px;font-size:11px" data-ban-id="${esc(m.userId)}" data-ban-label="${esc(m.name)}">Ban</button><button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:11px" data-del-room="${esc(m.id)}">Delete</button></div></div><div style="font-size:13px">${esc(m.text)}</div></div>`).join("") : `<div class="muted">No room messages.</div>`}
    </div>`;
    return;
  }

  // ---------- CONTROLS TAB (Broadcast Banner + Feature Switches) ----------
  if (state.tab === "controls") {
    const ann = d.config?.announcement || {};
    const f = d.config?.features || {};
    box.innerHTML = `
      <form id="controls-form" class="list">
        <div class="card" style="background:#f8fafc;margin:0">
          <h3>Announcement / Broadcast Banner (Shown to ALL Students)</h3>
          <div class="switch-row">
            <span><strong>Show Announcement Banner Live</strong><br/><span class="muted">Appears cleanly at the top of the app</span></span>
            <input type="checkbox" id="ctl-ann-on" ${ann.enabled ? "checked" : ""} />
          </div>
          <label class="muted" style="font-weight:600">Message</label>
          <input id="ctl-ann-text" class="input" maxlength="220" value="${esc(ann.text || "")}" placeholder="e.g. Naya YouTube Short live hai — Smart Dustbin demo dekho!" style="margin:4px 0 8px" />
          <div class="grid2">
            <div>
              <label class="muted" style="font-weight:600">Optional Link</label>
              <input id="ctl-ann-link" class="input" value="${esc(ann.link || "")}" placeholder="https://youtube.com/@jugaad_lab" style="margin-top:4px" />
            </div>
            <div>
              <label class="muted" style="font-weight:600">Banner Color</label>
              <select id="ctl-ann-tone" style="margin-top:4px">
                <option value="info" ${ann.tone === "info" ? "selected" : ""}>Blue (Info)</option>
                <option value="success" ${ann.tone === "success" ? "selected" : ""}>Green (Announcement)</option>
                <option value="warn" ${ann.tone === "warn" ? "selected" : ""}>Amber (Alert)</option>
              </select>
            </div>
          </div>
        </div>

        <div class="card" style="background:#f8fafc;margin:0">
          <h3>Live Feature Switches (ON / OFF instantly!)</h3>
          <div class="switch-row"><span><strong>AI Chat Enabled</strong><br/><span class="muted">Turn OFF to pause AI responses</span></span><input type="checkbox" id="ctl-f-ai" ${f.aiChatEnabled !== false ? "checked" : ""} /></div>
          <div class="switch-row"><span><strong>Community Help Chat Enabled</strong><br/><span class="muted">Turn OFF to pause public chat posting</span></span><input type="checkbox" id="ctl-f-comm" ${f.communityEnabled !== false ? "checked" : ""} /></div>
          <div class="switch-row"><span><strong>Buy/Sell Marketplace Enabled</strong><br/><span class="muted">Turn OFF to pause new listings</span></span><input type="checkbox" id="ctl-f-mkt" ${f.marketplaceEnabled !== false ? "checked" : ""} /></div>
          <div class="switch-row" style="border-color:#fda4af"><span><strong style="color:var(--rose)">Maintenance Mode</strong><br/><span class="muted">Pauses AI &amp; community while updating</span></span><input type="checkbox" id="ctl-f-maint" ${f.maintenanceMode ? "checked" : ""} /></div>
        </div>

        <div style="display:flex;gap:8px;align-items:center">
          <button type="submit" class="btn btn-primary" style="padding:10px 18px">Save &amp; Publish Live</button>
          <span id="ctl-msg" class="muted"></span>
        </div>
      </form>`;

    $("controls-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      $("ctl-msg").textContent = "Saving…";
      try {
        const res = await api("/api/admin/config", "PUT", {
          announcement: {
            enabled: $("ctl-ann-on").checked,
            text: $("ctl-ann-text").value.trim(),
            link: $("ctl-ann-link").value.trim(),
            tone: $("ctl-ann-tone").value,
          },
          features: {
            aiChatEnabled: $("ctl-f-ai").checked,
            communityEnabled: $("ctl-f-comm").checked,
            marketplaceEnabled: $("ctl-f-mkt").checked,
            maintenanceMode: $("ctl-f-maint").checked,
          },
        });
        state.data.config = res.config;
        $("ctl-msg").textContent = "Saved live! Refresh app to see banner.";
      } catch (err) {
        $("ctl-msg").textContent = `Error: ${err.message}`;
      }
    });
    return;
  }

  // ---------- FEEDBACK TAB ----------
  if (state.tab === "feedback") {
    const rows = (d.feedback || []).filter((f) => !q || `${f.type} ${f.message} ${f.contact}`.toLowerCase().includes(q));
    box.innerHTML = `<div class="list">${rows.length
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
      : `<div class="muted">No feedback reports found.</div>`}</div>`;
    return;
  }

  // ---------- ONLINE TAB ----------
  const online = (d.online || []).filter((u) => !q || `${u.name} ${u.city} ${u.skills}`.toLowerCase().includes(q));
  box.innerHTML = `<div class="list">${online.length
    ? online.map((u) => `<div class="row"><div class="row-head"><div><strong>${esc(u.name)}</strong> ${u.city ? `<span class="tag">${esc(u.city)}</span>` : ""}</div><div style="display:flex;gap:6px;align-items:center"><span class="tag ok">Online · ${esc(fmtTime(u.lastSeen))}</span><button type="button" class="btn btn-danger" style="padding:3px 8px;font-size:11px" data-ban-id="${esc(u.userId)}" data-ban-label="${esc(u.name)}">Ban</button></div></div><div class="muted">${esc(u.skills || "")}</div></div>`).join("")
    : `<div class="muted">No makers currently online (last 5 minutes).</div>`}</div>`;
}

function openUserModal(visitorId) {
  const d = state.data;
  const v = (d?.visitors || []).find((x) => x.visitorId === visitorId);
  if (!v) return;
  const userSearches = (d.searchLogs || []).filter((l) => l.visitorId === visitorId || (v.authName && l.userName === v.authName));
  const banned = isBanned(v.visitorId) || isBanned(v.email);
  $("user-modal-body").innerHTML = `
    <div class="row-head" style="margin-bottom:10px">
      <div>
        <h2 style="margin:0;font-size:18px">${esc(v.authName || v.name || "Guest")}</h2>
        <div class="muted">${v.email ? `${esc(v.email)} · ` : ""}${esc(v.city || "Unknown city")} · ${esc(v.device || "Device")} · Source: ${esc(v.source || "Direct")}</div>
      </div>
      <button type="button" class="btn" id="um-close">✕</button>
    </div>
    <div class="stats" style="margin-bottom:12px">
      <div class="stat"><div class="stat-val">${esc(fmtDuration(v.totalSeconds))}</div><div class="stat-lbl">Time Spent</div></div>
      <div class="stat"><div class="stat-val">${esc(v.opens || 0)}</div><div class="stat-lbl">Opens</div></div>
      <div class="stat"><div class="stat-val">${esc(v.logins || 0)}</div><div class="stat-lbl">Logins</div></div>
      <div class="stat"><div class="stat-val">${esc(v.searches || userSearches.length)}</div><div class="stat-lbl">Searches</div></div>
    </div>
    <div class="muted" style="margin-bottom:10px">First seen: ${esc(fmtTime(v.firstSeen))} · Last seen: ${esc(fmtTime(v.lastSeen))} · ID: <code>${esc(v.visitorId)}</code></div>
    <div style="display:flex;gap:8px;margin-bottom:14px">
      ${banned
        ? `<button type="button" class="btn" data-unban-id="${esc(v.email || v.visitorId)}" id="um-unban">Unban User</button>`
        : `<button type="button" class="btn btn-danger" data-ban-id="${esc(v.email || v.visitorId)}" data-ban-label="${esc(v.authName || v.name)}" id="um-ban">Ban / Mute User</button>`}
    </div>
    <h3>Recent AI Searches (${userSearches.length})</h3>
    <div class="list">
      ${userSearches.length ? userSearches.slice(0, 20).map((s) => `<div class="row"><div class="row-head"><span class="tag ok">${esc(s.provider || "ai")}</span><span class="muted">${esc(fmtTime(s.createdAt))}</span></div><div style="font-size:13px">${esc(s.query)}</div></div>`).join("") : `<div class="muted">No AI searches linked to this user yet.</div>`}
    </div>`;
  $("user-modal").classList.remove("hidden");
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
  const header = ["Name", "Gmail", "LoggedIn", "City", "Source", "Device", "MinutesUsed", "Opens", "Logins", "Searches", "FirstSeen", "LastSeen"];
  const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [
    header.join(","),
    ...rows.map((v) => [v.authName || v.name || "Guest", v.email || "", v.isLoggedIn ? "Yes" : "No", v.city || "", v.source || "Direct", v.device || "", v.totalMinutes ?? 0, v.opens || 0, v.logins || 0, v.searches || 0, fmtTime(v.firstSeen), fmtTime(v.lastSeen)].map(escCsv).join(",")),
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
$("btn-export-full").addEventListener("click", async () => {
  try {
    const dump = await api("/api/admin/export");
    downloadJson(dump, `jugaadlab-full-backup-${new Date().toISOString().slice(0, 10)}.json`);
  } catch (err) { alert(err.message); }
});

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

async function handleActionClick(e) {
  const userCard = e.target.closest("[data-open-user]");
  if (userCard) { openUserModal(userCard.dataset.openUser); return; }
  if (e.target.closest("#um-close")) { $("user-modal").classList.add("hidden"); return; }

  const ban = e.target.closest("[data-ban-id]");
  if (ban) {
    await api("/api/admin/ban", "POST", { id: ban.dataset.banId, label: ban.dataset.banLabel || ban.dataset.banId, reason: "Blocked by admin" });
    $("user-modal").classList.add("hidden");
    await loadDashboard();
    return;
  }
  const unban = e.target.closest("[data-unban-id]");
  if (unban) {
    await api(`/api/admin/ban?id=${encodeURIComponent(unban.dataset.unbanId)}`, "DELETE");
    $("user-modal").classList.add("hidden");
    await loadDashboard();
    return;
  }
  const fb = e.target.closest("[data-del-fb]");
  if (fb) { await api(`/api/admin/feedback?id=${encodeURIComponent(fb.dataset.delFb)}`, "DELETE"); await loadDashboard(); return; }
  const ls = e.target.closest("[data-del-listing]");
  if (ls) { await api(`/api/admin/listing?id=${encodeURIComponent(ls.dataset.delListing)}`, "DELETE"); await loadDashboard(); return; }
  const rm = e.target.closest("[data-del-room]");
  if (rm) { await api(`/api/admin/room?id=${encodeURIComponent(rm.dataset.delRoom)}`, "DELETE"); await loadDashboard(); return; }
}

$("tab-content").addEventListener("click", handleActionClick);
$("user-modal").addEventListener("click", (e) => {
  if (e.target === $("user-modal")) { $("user-modal").classList.add("hidden"); return; }
  handleActionClick(e);
});

if (state.password) {
  loadDashboard().catch(() => {
    sessionStorage.removeItem(PW_KEY);
    state.password = "";
  });
}
