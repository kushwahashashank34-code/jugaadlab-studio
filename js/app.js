/**
 * JugaadLab Studio v2 — Main Application Controller
 * Clean ES Module architecture with truthful /api/health probe,
 * voice input, search, JSON backup/restore, 6-tab engineering workbench,
 * live sensor simulator + canvas oscilloscope, safety analyzer & printable PDF report.
 */

import { PARTS_CATALOG, DEFAULT_OWNED_PARTS } from "./data/parts.js";
import { STARTER_IDEAS, BLUEPRINTS } from "./data/blueprints.js";
import { calculateBom, cloneBlueprint } from "./engine/matcher.js";
import { analyzeCircuitSafety } from "./engine/validator.js";
import { renderMarkdown, escapeHtml } from "./engine/markdown.js";
import { buildSchematicSvg, WIRE_COLORS, downloadSvgFile, downloadPngFromSvg } from "./engine/diagram.js";
import { evaluateSimState, drawOscilloscope } from "./engine/simulator.js";
import {
  buildShopListText,
  openPrintableReport,
  encodeProjectShareUrl,
  decodeProjectShareHash,
  downloadJsonBackup,
  parseJsonBackup,
} from "./engine/exporter.js";
import { probeCloudHealth, sendMentorMessage } from "./engine/ai-client.js";

const KEYS = {
  threads: "jl_v2_threads",
  parts: "jl_v2_parts",
  prefs: "jl_v2_prefs",
  sessionByok: "jl_v2_byok_session", // Safer than localStorage: clears when tab closes!
};

const safeGet = (store, k) => { try { return store.getItem(k); } catch { return null; } };
const safeSet = (store, k, v) => { try { store.setItem(k, v); } catch {} };

function newThread(title = "New Project Idea") {
  return {
    id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
    blueprint: null,
    checkedSteps: {},
  };
}

// Application State
const state = {
  threads: (() => {
    try {
      const parsed = JSON.parse(safeGet(localStorage, KEYS.threads) || "null");
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {}
    return [newThread()];
  })(),
  activeThreadId: null,
  ownedPartIds: (() => {
    try {
      const parsed = JSON.parse(safeGet(localStorage, KEYS.parts) || "null");
      if (Array.isArray(parsed)) return parsed;
    } catch {}
    return [...DEFAULT_OWNED_PARTS];
  })(),
  prefs: (() => {
    const base = { language: "hinglish", theme: "light", mode: "auto", byokProvider: "groq", byokModel: "" };
    try {
      const saved = JSON.parse(safeGet(localStorage, KEYS.prefs) || "null");
      if (saved) return { ...base, ...saved };
    } catch {}
    return base;
  })(),
  byokKey: safeGet(sessionStorage, KEYS.sessionByok) || "",
  accessCode: "",
  cloudHealth: { reachable: false, configured: false, providers: [], primaryProvider: null, requiresAccessCode: false },
  workbenchOpen: false,
  activeTab: "parts",
  settingsTab: "general",
  highlightModId: null,
  searchQuery: "",
  busy: false,
  sim: { value: 650, secondaryOk: true, samples: [], logs: [] },
  toastTimer: null,
};
state.activeThreadId = state.threads[0].id;

// DOM helper
const $ = (id) => document.getElementById(id);

function getActiveThread() {
  return state.threads.find((t) => t.id === state.activeThreadId) || state.threads[0];
}

function persist() {
  safeSet(localStorage, KEYS.threads, JSON.stringify(state.threads));
  safeSet(localStorage, KEYS.parts, JSON.stringify(state.ownedPartIds));
  safeSet(localStorage, KEYS.prefs, JSON.stringify(state.prefs));
  safeSet(sessionStorage, KEYS.sessionByok, state.byokKey);
}

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
}

async function copyText(text, okMsg = "Copied to clipboard!") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    showToast(okMsg);
  }
}

function applyTheme() {
  document.documentElement.setAttribute("data-theme", state.prefs.theme);
  $("btn-theme-toggle").textContent = state.prefs.theme === "dark" ? "☀️" : "🌙";
  $("lang-label").textContent = state.prefs.language === "hinglish" ? "Hinglish" : "English";
}

function renderStatusPill() {
  const dot = $("status-dot");
  const txt = $("status-text");
  dot.className = "status-dot";
  if (state.prefs.mode === "byok" && state.byokKey.trim()) {
    dot.classList.add("byok");
    txt.textContent = `Own Key (${state.prefs.byokProvider.toUpperCase()})`;
  } else if (state.prefs.mode === "auto" && state.cloudHealth.configured) {
    dot.classList.add("live");
    txt.textContent = `Cloud AI (${String(state.cloudHealth.primaryProvider || "Live").toUpperCase()})`;
  } else {
    dot.classList.add("offline");
    txt.textContent = "Offline Engine";
  }
}

function renderThreads() {
  const q = state.searchQuery.trim().toLowerCase();
  const list = state.threads.filter((t) => !q || t.title.toLowerCase().includes(q));
  $("thread-list").innerHTML = list.length
    ? list
        .map(
          (t) => `<div class="thread-item ${t.id === state.activeThreadId ? "active" : ""}" data-tid="${escapeHtml(t.id)}" role="listitem">
            <span class="thread-title">⚡ ${escapeHtml(t.title)}</span>
            ${state.threads.length > 1 ? `<button type="button" class="thread-del" data-del="${escapeHtml(t.id)}" title="Delete">✕</button>` : ""}
          </div>`
        )
        .join("")
    : `<div class="muted-note" style="padding:10px">No matching projects.</div>`;
  $("kit-count-badge").textContent = `${state.ownedPartIds.length} owned`;
}

function renderChat() {
  const thread = getActiveThread();
  $("active-thread-title").textContent = thread.title;
  $("active-thread-meta").textContent = thread.blueprint
    ? `${thread.blueprint.domain} · ${thread.blueprint.logicVoltage || "5V"}`
    : "Offline-First STEM Studio";
  $("btn-toggle-workbench").classList.toggle("hidden", !thread.blueprint);

  const container = $("chat-inner");
  if (thread.messages.length === 0) {
    const isH = state.prefs.language === "hinglish";
    container.innerHTML = `<div class="welcome-hero">
      <div class="brand-badge">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg>
      </div>
      <h1>${isH ? "Aaj kaunsa project banana hai?" : "What are we engineering today?"}</h1>
      <p>${isH ? "Seedha apna idea likho — bina API key form ke! Main ₹ BOM budget, Safety Score, Auto-Layout Diagram, Live Sensor Simulator aur Unicode PDF report ready karunga." : "Describe any STEM or software build — zero API key prompts! Get ₹ BOM costs, an electrical Safety Score, auto-layout schematics, a live sensor simulator, and printable PDF reports."}</p>
      <div class="hero-stats">
        <span class="hero-stat">⚡ 0ms Offline Engine</span>
        <span class="hero-stat">🛡️ Pin &amp; 3.3V Safety Audit</span>
        <span class="hero-stat">📈 Live Oscilloscope Sim</span>
        <span class="hero-stat">🔒 Zero-Leak /api/chat Proxy</span>
      </div>
      <div class="starter-grid">
        ${STARTER_IDEAS.map(
          (s) => `<button type="button" class="starter-card" data-starter="${escapeHtml(s.prompt)}">
            <span class="starter-tag">${escapeHtml(s.tag)}</span>
            <span class="starter-title">${escapeHtml(s.title)}</span>
            <span class="starter-sub">${escapeHtml(s.subtitle)}</span>
          </button>`
        ).join("")}
      </div>
    </div>`;
  } else {
    container.innerHTML = thread.messages
      .map((m, idx) => {
        if (m.role === "user") {
          return `<div class="msg-row user"><div class="msg-col"><div class="msg-bubble">${escapeHtml(m.content)}</div></div></div>`;
        }
        const isLast = idx === thread.messages.length - 1;
        const actions =
          isLast && thread.blueprint
            ? `<div class="reply-actions">
                <button type="button" class="action-pill primary" data-open-tab="parts">Parts &amp; ₹ BOM</button>
                <button type="button" class="action-pill" data-open-tab="diagram">Diagram</button>
                <button type="button" class="action-pill" data-open-tab="sim">Live Sim</button>
                <button type="button" class="action-pill" data-open-tab="safety">Safety Score</button>
                <button type="button" class="action-pill" data-open-tab="code">Code &amp; Steps</button>
                <button type="button" class="action-pill" data-open-tab="brief">Viva Brief</button>
                <button type="button" class="action-pill" data-pdf="1">PDF</button>
              </div>`
            : "";
        return `<div class="msg-row assistant">
          <div class="msg-avatar" aria-hidden="true">⚡</div>
          <div class="msg-col">
            <div class="msg-bubble">${renderMarkdown(m.content)}</div>
            ${actions}
            ${m.modeLabel ? `<div class="msg-meta">${escapeHtml(m.modeLabel)}</div>` : ""}
          </div>
        </div>`;
      })
      .join("");

    if (state.busy) {
      container.innerHTML += `<div class="msg-row assistant"><div class="msg-avatar">⚡</div><div class="msg-col"><div class="msg-bubble"><span class="typing-dots"><span></span><span></span><span></span></span></div></div></div>`;
    }
  }

  // Quick follow-up chips
  const chips = $("quick-chips");
  if (thread.blueprint) {
    chips.innerHTML = [
      ["Budget & missing parts?", state.prefs.language === "hinglish" ? "Kya parts missing hain aur total ₹ budget kya hoga?" : "What parts are missing and what is the ₹ budget?"],
      ["Fast code & wiring?", state.prefs.language === "hinglish" ? "Code ko fast aur wiring safe kaise karein?" : "How do I make the code faster and wiring safer?"],
      ["API key kaise lagayein?", "Website me API key securely kaise add karein?"],
    ]
      .map(([lbl, p]) => `<button type="button" class="chip-btn" data-starter="${escapeHtml(p)}">${escapeHtml(lbl)}</button>`)
      .join("") + `<button type="button" class="chip-btn" id="chip-open-kit">My Lab Kit (${state.ownedPartIds.length})</button>`;
  } else {
    chips.innerHTML = "";
  }

  const scroller = $("chat-scroll");
  scroller.scrollTop = scroller.scrollHeight;
}

function renderSimOutputsHtml(sim, ev) {
  return `
    ${sim.outputs?.ledLabel ? `<div class="hw-tile"><span class="hw-lamp ${ev.active ? "on-led" : ""}"></span>${escapeHtml(sim.outputs.ledLabel)}: ${ev.active ? "ON" : "OFF"}</div>` : ""}
    ${sim.outputs?.relayLabel ? `<div class="hw-tile"><span class="hw-lamp ${ev.active ? "on-relay" : ""}"></span>${escapeHtml(sim.outputs.relayLabel)}: ${ev.active ? "ON" : "OFF"}</div>` : ""}
    ${sim.outputs?.buzzerLabel ? `<div class="hw-tile"><span class="hw-lamp ${ev.active ? "on-buzzer" : ""}"></span>${escapeHtml(sim.outputs.buzzerLabel)}: ${ev.active ? "BEEP!" : "QUIET"}</div>` : ""}
    ${sim.outputs?.servoLabel ? `<div class="hw-tile">⚙️ ${escapeHtml(sim.outputs.servoLabel)}: <strong>${ev.servoAngle}°</strong></div>` : ""}
  `;
}

function updateSimInPlace(bp) {
  const sim = bp?.simulator;
  if (!sim) return;
  const ev = evaluateSimState(sim, state.sim.value, state.sim.secondaryOk, bp.id);
  const badge = $("sim-val-badge");
  const oled = $("sim-oled-lines");
  const outs = $("sim-outputs-box");
  const log = $("serial-log");
  if (badge) badge.textContent = `${state.sim.value}${sim.unit || ""}`;
  if (oled) oled.innerHTML = ev.oledLines.map((l) => `<div class="sim-oled-line">${escapeHtml(l)}</div>`).join("");
  if (outs) outs.innerHTML = renderSimOutputsHtml(sim, ev);
  if (log) {
    log.innerHTML = state.sim.logs.slice(-6).map((l) => escapeHtml(l)).join("<br/>");
    log.scrollTop = log.scrollHeight;
  }
  drawOscilloscope($("sim-canvas"), state.sim.samples, sim);
}

function syncSimToBlueprint(bp) {
  const sim = bp?.simulator;
  if (!sim) return;
  state.sim = {
    bpId: bp.id,
    value: sim.initial,
    secondaryOk: sim.secondaryInitial !== false,
    samples: Array.from({ length: 24 }, (_, i) => Math.max(sim.min, Math.min(sim.max, sim.initial + Math.round(Math.sin(i * 0.5) * (sim.max - sim.min) * 0.04)))),
    logs: [`[${new Date().toLocaleTimeString()}] Simulator armed — ${bp.title}`],
  };
}

function renderWorkbench() {
  const thread = getActiveThread();
  const bp = thread.blueprint;
  const pane = $("workbench-pane");
  if (!state.workbenchOpen || !bp) {
    pane.classList.add("hidden");
    return;
  }
  pane.classList.remove("hidden");
  $("wb-title").textContent = bp.title;
  $("wb-sub").textContent = `${bp.difficulty} · ${bp.estimatedTime} · ${bp.logicVoltage || "5V"}`;

  document.querySelectorAll("#wb-tabs .wb-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
  });

  const body = $("wb-body");

  if (state.activeTab === "parts") {
    const bom = calculateBom(bp, state.ownedPartIds);
    body.innerHTML = `
      <div class="bom-stats">
        <div class="stat-box"><div class="stat-val">₹${bom.totalCoreInr}</div><div class="stat-lbl">Core Total</div></div>
        <div class="stat-box"><div class="stat-val emerald">₹${bom.ownedSavingsInr}</div><div class="stat-lbl">You Save</div></div>
        <div class="stat-box"><div class="stat-val rose">₹${bom.missingToBuyInr}</div><div class="stat-lbl">To Buy (${bom.missingCount})</div></div>
      </div>
      <div style="display:flex;gap:8px">
        <button type="button" class="pill-btn flex-1" id="btn-copy-shoplist">📋 Copy WhatsApp Shop List</button>
        <button type="button" class="pill-btn" id="btn-wb-kit">Edit My Kit</button>
      </div>
      <div class="card">
        <div class="card-title"><span>Bill of Materials</span><span class="badge blue">${bom.rows.length} items</span></div>
        ${bom.rows
          .map(
            (r) => `<div class="part-row">
              <div><div class="part-name">${escapeHtml(r.name)} ×${escapeHtml(r.qty)}</div><div class="part-purpose">${escapeHtml(r.purpose)}</div></div>
              <div class="part-right">
                <span class="badge ${r.category === "addon" ? "blue" : r.owned ? "ok" : "miss"}">${r.category === "addon" ? "ADD-ON" : r.owned ? "OWNED" : "MISSING"}</span>
                <span class="part-cost">₹${r.costInr}</span>
              </div>
            </div>`
          )
          .join("")}
      </div>
      <div class="card success">
        <div class="card-title">Jugaad Substitutes</div>
        <ul class="list-clean">
          ${(bp.substitutes || []).map((s) => `<li><strong>Missing ${escapeHtml(s.missingPart)}?</strong> → ${escapeHtml(s.useInstead)}. ${escapeHtml(s.howToAdapt)}</li>`).join("")}
        </ul>
      </div>
      <div class="card danger">
        <div class="card-title">Magic-Smoke Prevention</div>
        <ul class="list-clean">${(bp.safetyWarnings || []).map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
      </div>`;
    return;
  }

  if (state.activeTab === "diagram") {
    const svg = buildSchematicSvg(bp, state.highlightModId);
    body.innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="pill-btn" id="btn-dl-svg">⬇ SVG</button>
        <button type="button" class="pill-btn" id="btn-dl-png">⬇ 2× PNG</button>
        ${state.highlightModId ? `<button type="button" class="pill-btn accent" id="btn-clear-hl">Reset Highlight</button>` : `<span class="muted-note" style="margin:auto 0;font-size:11.5px">Auto-layout · Zero overlap</span>`}
      </div>
      <div class="diagram-box" id="diagram-box">${svg}</div>
      <div class="card">
        <div class="card-title">Pin-to-Pin Wiring Table</div>
        <table class="wire-table">
          <thead><tr><th>From</th><th>To</th><th>Wire</th><th>Note</th></tr></thead>
          <tbody>
            ${(bp.wiring || [])
              .map(
                (w) => `<tr>
                  <td><code>${escapeHtml(w.fromPin)}</code></td>
                  <td><code>${escapeHtml(w.toPin)}</code></td>
                  <td><span class="wire-dot" style="background:${WIRE_COLORS[w.color] || "#2563eb"}"></span>${escapeHtml(w.color)}</td>
                  <td>${escapeHtml(w.note || "")}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;
    return;
  }

  if (state.activeTab === "sim") {
    if (state.sim.bpId !== bp.id) syncSimToBlueprint(bp);
    const sim = bp.simulator;
    const ev = evaluateSimState(sim, state.sim.value, state.sim.secondaryOk, bp.id);
    body.innerHTML = `
      <div class="sim-oled" id="sim-oled-box">
        <div class="sim-oled-hdr">0.96" OLED · ${escapeHtml(sim.oledTitle || "SIMULATOR")}</div>
        <div id="sim-oled-lines">${ev.oledLines.map((l) => `<div class="sim-oled-line">${escapeHtml(l)}</div>`).join("")}</div>
      </div>
      <div class="card">
        <div class="card-title"><span>${escapeHtml(sim.sensorLabel)}</span><span class="badge blue" id="sim-val-badge">${state.sim.value}${escapeHtml(sim.unit || "")}</span></div>
        <input type="range" class="sim-slider" id="sim-slider" min="${sim.min}" max="${sim.max}" value="${state.sim.value}" />
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-soft)">
          <span>Min ${sim.min}</span><span>Threshold: ${sim.threshold}</span><span>Max ${sim.max}</span>
        </div>
        <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12.5px;font-weight:600;cursor:pointer">
          <input type="checkbox" id="sim-sec-toggle" ${state.sim.secondaryOk ? "checked" : ""} />
          ${escapeHtml(sim.secondaryLabel || "Safety Guard OK")}
        </label>
      </div>
      <div class="sim-outputs" id="sim-outputs-box">
        ${renderSimOutputsHtml(sim, ev)}
      </div>
      <div class="card">
        <div class="card-title"><span>Live Serial Plotter</span><button type="button" class="pill-btn" id="btn-sim-spike">Simulate Spike</button></div>
        <canvas id="sim-canvas" class="sim-canvas"></canvas>
      </div>
      <div class="serial-log" id="serial-log">${state.sim.logs.slice(-6).map((l) => escapeHtml(l)).join("<br/>")}</div>`;
    drawOscilloscope($("sim-canvas"), state.sim.samples, sim);
    return;
  }

  if (state.activeTab === "safety") {
    const audit = analyzeCircuitSafety(bp);
    const ringColor = audit.score >= 85 ? "#10b981" : audit.score >= 65 ? "#f59e0b" : "#f43f5e";
    body.innerHTML = `
      <div class="card">
        <div class="score-hero">
          <div class="score-ring" style="background:conic-gradient(${ringColor} ${audit.score * 3.6}deg, var(--border) 0deg)">
            <div style="width:56px;height:56px;border-radius:50%;background:var(--surface);display:grid;place-items:center">${audit.score}</div>
          </div>
          <div>
            <div style="font-size:15px;font-weight:800">Grade ${audit.grade} — ${audit.score >= 85 ? "Exhibition Safe" : "Review Warnings"}</div>
            <div class="muted-note" style="margin:3px 0 0">${audit.isSoftware ? "Web Security & Key-Leak Audit" : `Est. Peak Current: ~${audit.totalCurrentMa} mA · Logic: ${bp.logicVoltage || "5V"}`}</div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-title">Automated Engineering Checks</div>
        ${audit.issues
          .map(
            (it) => `<div class="safety-row ${it.level}">
              <span>${it.level === "error" ? "🛑" : it.level === "warn" ? "⚠️" : it.level === "pass" ? "✅" : "💡"}</span>
              <div><strong>${escapeHtml(it.title)}</strong><div style="color:var(--text-muted);margin-top:2px">${escapeHtml(it.detail)}</div></div>
            </div>`
          )
          .join("")}
      </div>`;
    return;
  }

  if (state.activeTab === "code") {
    const steps = bp.setupSteps || [];
    const doneMap = thread.checkedSteps || {};
    const doneCount = steps.filter((_, i) => doneMap[i]).length;
    const pct = steps.length ? Math.round((doneCount / steps.length) * 100) : 0;
    body.innerHTML = `
      <div class="md-code-wrap" style="margin:0">
        <div class="md-code-head"><span>${escapeHtml((bp.codeLanguage || "cpp").toUpperCase())} — Verified Non-Blocking Code</span><button type="button" class="md-copy-btn" id="btn-copy-bp-code">Copy</button></div>
        <pre class="md-pre"><code>${escapeHtml(bp.code || "")}</code></pre>
      </div>
      <div class="card">
        <div class="card-title"><span>Interactive Build Checklist</span><span class="badge ok">${doneCount}/${steps.length} (${pct}%)</span></div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        ${steps
          .map(
            (s, i) => `<label class="check-item ${doneMap[i] ? "done" : ""}">
              <input type="checkbox" data-step-idx="${i}" ${doneMap[i] ? "checked" : ""} />
              <span>${escapeHtml(s)}</span>
            </label>`
          )
          .join("")}
      </div>
      <div class="card success">
        <div class="card-title">Speed &amp; Reliability Tips</div>
        <ul class="list-clean">${(bp.optimizationTips || []).map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
      </div>
      <div class="card">
        <div class="card-title">Upgrade Roadmap (v1 → v3)</div>
        ${(bp.upgrades || [])
          .map((u) => `<div class="part-row"><div><div class="part-name">${escapeHtml(u.level)}: ${escapeHtml(u.title)}</div><div class="part-purpose">${escapeHtml(u.details)}</div></div></div>`)
          .join("")}
      </div>`;
    return;
  }

  if (state.activeTab === "brief") {
    body.innerHTML = `
      <div class="card"><div class="card-title">30-Second Judge Pitch</div><p class="muted-note" style="margin:0">${escapeHtml(bp.projectBrief)}</p></div>
      <div class="card"><div class="card-title">Data Storage Architecture</div><p class="muted-note" style="margin:0">${escapeHtml(bp.dataStorage)}</p></div>
      <div class="card"><div class="card-title">Real-Life Impact</div><ul class="list-clean">${(bp.realLifeUses || []).map((u) => `<li>${escapeHtml(u)}</li>`).join("")}</ul></div>
      <div class="card"><div class="card-title">Top Viva / Exhibition Q&amp;A</div>
        ${(bp.vivaQA || []).map((q) => `<div style="margin-bottom:10px"><div style="font-size:12.5px;font-weight:700">Q: ${escapeHtml(q.question)}</div><div class="muted-note" style="margin:3px 0 0">A: ${escapeHtml(q.answer)}</div></div>`).join("")}
      </div>`;
  }
}

function renderSettingsModal() {
  document.querySelectorAll("#settings-tabs .modal-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.stab === state.settingsTab);
  });
  const el = $("settings-content");

  if (state.settingsTab === "general") {
    const h = state.cloudHealth;
    el.innerHTML = `
      <div class="card ${h.configured ? "success" : "warning"}" style="margin-bottom:14px">
        <div class="card-title">Live Server Status</div>
        <div style="font-size:12.5px">
          ${h.configured
            ? `✅ <strong>Cloud AI Active!</strong> Provider: <code>${escapeHtml(h.providers.join(", "))}</code>. Visitors use AI automatically with zero key form.`
            : h.reachable
            ? `⚠️ Server reachable, but owner hasn't added <code>GROQ_API_KEY</code> or <code>GEMINI_API_KEY</code> in Cloudflare Pages yet. Running Built-in Offline Engine cleanly!`
            : `🟡 Running in standalone/offline mode — Built-in Engineering Engine handles blueprints, safety score, diagrams, and Live Sim instantly.`}
        </div>
      </div>
      <div class="field-group">
        <label class="field-label" for="pref-lang">Mentor Language</label>
        <select id="pref-lang" class="field-select">
          <option value="hinglish" ${state.prefs.language === "hinglish" ? "selected" : ""}>Hinglish (Friendly Hindi + English)</option>
          <option value="english" ${state.prefs.language === "english" ? "selected" : ""}>English (Crisp &amp; Technical)</option>
        </select>
      </div>
      <div class="field-group">
        <label class="field-label" for="pref-mode">AI Brain Mode</label>
        <select id="pref-mode" class="field-select">
          <option value="auto" ${state.prefs.mode === "auto" ? "selected" : ""}>Auto (Use Site Cloud AI if configured, else Built-in Engine)</option>
          <option value="offline" ${state.prefs.mode === "offline" ? "selected" : ""}>Built-in Engineering Engine (Always 0ms Offline)</option>
          <option value="byok" ${state.prefs.mode === "byok" ? "selected" : ""}>Advanced: Use My Own API Key (Tab-only Session)</option>
        </select>
      </div>
      <div class="field-group">
        <label class="field-label" for="pref-theme">Workbench Theme</label>
        <select id="pref-theme" class="field-select">
          <option value="light" ${state.prefs.theme === "light" ? "selected" : ""}>Lab Paper (Light)</option>
          <option value="dark" ${state.prefs.theme === "dark" ? "selected" : ""}>Midnight Bench (Dark)</option>
        </select>
      </div>
      ${state.cloudHealth.requiresAccessCode ? `<div class="field-group"><label class="field-label" for="pref-pin">Lab Access Code (if required by owner)</label><input id="pref-pin" type="password" class="field-input" value="${escapeHtml(state.accessCode)}" placeholder="Optional class PIN" /></div>` : ""}`;
    return;
  }

  if (state.settingsTab === "owner") {
    el.innerHTML = `
      <p class="muted-note"><strong>Site Owner Only (Shashank):</strong> Connect <strong>ONE</strong> free API key in Cloudflare Pages so <em>every visitor</em> gets live AI automatically without ever seeing an API key box!</p>
      <div class="card" style="margin-bottom:12px">
        <div class="card-title">Step 1 — Open Cloudflare Pages Dashboard</div>
        <p class="muted-note" style="margin:0">Go to <strong>Workers &amp; Pages → your project (jugaadlab) → Settings → Environment variables → Production → Add variable</strong>.</p>
      </div>
      <div class="card" style="margin-bottom:12px">
        <div class="card-title">Step 2 — Add ONE Secret Variable (Encrypt checked!)</div>
        <div class="env-row"><span>GROQ_API_KEY</span><button type="button" class="md-copy-btn" data-copy-val="GROQ_API_KEY">Copy name</button></div>
        <div class="env-row"><span>GEMINI_API_KEY</span><button type="button" class="md-copy-btn" data-copy-val="GEMINI_API_KEY">Copy name</button></div>
        <div class="env-row"><span>OPENROUTER_API_KEY</span><button type="button" class="md-copy-btn" data-copy-val="OPENROUTER_API_KEY">Copy name</button></div>
        <p class="muted-note" style="margin:6px 0 0;font-size:11.5px">Recommended free tiers: Groq (ultra-fast Llama 3.3 70B) or Google AI Studio (Gemini 2.5 Flash). Click <strong>Save</strong> and tick <strong>Encrypt</strong>!</p>
      </div>
      <div class="card success">
        <div class="card-title">Step 3 — Redeploy &amp; Verify</div>
        <p class="muted-note" style="margin:0">Open <strong>Deployments → ⋯ → Retry deployment</strong>. Then visit <code>/api/health</code> — it will show <code>"configured": true</code> and the topbar dot turns <strong>green</strong> for everyone!</p>
      </div>`;
    return;
  }

  el.innerHTML = `
    <div class="card warning" style="margin-bottom:12px">
      <div style="font-size:12px"><strong>Privacy Upgrade:</strong> Optional personal keys are kept in <code>sessionStorage</code> (wiped automatically when you close this tab) — never sent to our servers or hardcoded in URLs.</div>
    </div>
    <div class="field-group">
      <label class="field-label" for="byok-prov">Provider</label>
      <select id="byok-prov" class="field-select">
        <option value="groq" ${state.prefs.byokProvider === "groq" ? "selected" : ""}>Groq (Fast Free Tier)</option>
        <option value="gemini" ${state.prefs.byokProvider === "gemini" ? "selected" : ""}>Google Gemini (Header Auth)</option>
        <option value="openrouter" ${state.prefs.byokProvider === "openrouter" ? "selected" : ""}>OpenRouter</option>
      </select>
    </div>
    <div class="field-group">
      <label class="field-label" for="byok-key">Personal API Key (Session-only)</label>
      <input id="byok-key" type="password" class="field-input" value="${escapeHtml(state.byokKey)}" placeholder="Paste key only for your own browser session…" />
    </div>
    <div class="field-group">
      <label class="field-label" for="byok-model">Model Override (Optional)</label>
      <input id="byok-model" class="field-input" value="${escapeHtml(state.prefs.byokModel)}" placeholder="e.g. llama-3.3-70b-versatile or gemini-2.5-flash" />
    </div>
    <button type="button" class="pill-btn" id="btn-clear-byok">Clear Key Now</button>`;
}

function renderKitModal() {
  const totalVal = PARTS_CATALOG.filter((p) => state.ownedPartIds.includes(p.id)).reduce((s, p) => s + p.costInr, 0);
  $("kit-summary-bar").innerHTML = `<span>${state.ownedPartIds.length} / ${PARTS_CATALOG.length} parts checked</span><span>Lab Value: ₹${totalVal}</span>`;
  $("kit-grid").innerHTML = PARTS_CATALOG.map((p) => {
    const owned = state.ownedPartIds.includes(p.id);
    return `<button type="button" class="kit-pill ${owned ? "owned" : ""}" data-part-id="${p.id}">
      <span>${owned ? "☑" : "☐"} ${escapeHtml(p.label)}</span>
      <span style="opacity:.75;font-family:var(--font-mono)">₹${p.costInr}</span>
    </button>`;
  }).join("");
}

function renderAll() {
  applyTheme();
  renderStatusPill();
  renderThreads();
  renderChat();
  renderWorkbench();
}

async function handleSend(overrideText = null) {
  const input = $("composer-input");
  const text = (overrideText ?? input.value).trim();
  if (!text || state.busy) return;

  const thread = getActiveThread();
  thread.messages.push({ id: `m_${Date.now()}_u`, role: "user", content: text, timestamp: Date.now() });
  if (thread.title === "New Project Idea") thread.title = text.slice(0, 42);
  thread.updatedAt = Date.now();
  if (overrideText === null) {
    input.value = "";
    input.style.height = "auto";
    $("btn-send").disabled = true;
  }
  state.busy = true;
  persist();
  renderAll();

  const res = await sendMentorMessage({
    settings: { ...state.prefs, byokKey: state.byokKey, accessCode: state.accessCode },
    cloudHealth: state.cloudHealth,
    thread,
    userMessage: text,
    ownedPartIds: state.ownedPartIds,
  });

  thread.messages.push({
    id: `m_${Date.now()}_a`,
    role: "assistant",
    content: res.reply,
    modeLabel: res.modeLabel,
    timestamp: Date.now(),
  });
  if (res.blueprint) {
    const changed = !thread.blueprint || thread.blueprint.id !== res.blueprint.id;
    thread.blueprint = res.blueprint;
    if (changed) {
      thread.title = res.blueprint.title;
      syncSimToBlueprint(res.blueprint);
      state.highlightModId = null;
    }
  }
  thread.updatedAt = Date.now();
  state.busy = false;
  persist();
  renderAll();
}

function initVoiceInput() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = $("btn-voice");
  if (!SR) return;
  btn.classList.remove("hidden");
  btn.addEventListener("click", () => {
    const rec = new SR();
    rec.lang = state.prefs.language === "hinglish" ? "en-IN" : "en-US";
    rec.interimResults = false;
    rec.onstart = () => showToast("Listening… speak your project idea!");
    rec.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript || "";
      if (spoken) {
        $("composer-input").value = spoken;
        $("btn-send").disabled = false;
      }
    };
    rec.onerror = () => showToast("Microphone unavailable or cancelled.");
    rec.start();
  });
}

function bindEvents() {
  const input = $("composer-input");
  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(120, input.scrollHeight)}px`;
    $("btn-send").disabled = !input.value.trim() || state.busy;
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  });
  $("btn-send").addEventListener("click", () => handleSend());

  // Sidebar & Mobile Drawer
  const sidebar = $("sidebar");
  const backdrop = $("sidebar-backdrop");
  const closeMobileSidebar = () => { sidebar.classList.remove("open-mobile"); backdrop.classList.remove("show"); };
  $("btn-toggle-sidebar").addEventListener("click", () => {
    if (window.innerWidth <= 960) {
      sidebar.classList.toggle("open-mobile");
      backdrop.classList.toggle("show");
    } else {
      sidebar.classList.toggle("collapsed");
    }
  });
  $("btn-close-sidebar").addEventListener("click", closeMobileSidebar);
  backdrop.addEventListener("click", closeMobileSidebar);

  $("btn-new-thread").addEventListener("click", () => {
    const t = newThread();
    state.threads.unshift(t);
    state.activeThreadId = t.id;
    state.workbenchOpen = false;
    persist();
    renderAll();
    closeMobileSidebar();
  });

  $("thread-search").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderThreads();
  });

  $("thread-list").addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-del]");
    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.dataset.del;
      state.threads = state.threads.filter((t) => t.id !== id);
      if (!state.threads.length) state.threads = [newThread()];
      if (state.activeThreadId === id) state.activeThreadId = state.threads[0].id;
      persist();
      renderAll();
      return;
    }
    const row = e.target.closest("[data-tid]");
    if (row) {
      state.activeThreadId = row.dataset.tid;
      const t = getActiveThread();
      if (t.blueprint) syncSimToBlueprint(t.blueprint);
      state.highlightModId = null;
      renderAll();
      closeMobileSidebar();
    }
  });

  // Topbar controls
  $("btn-lang-toggle").addEventListener("click", () => {
    state.prefs.language = state.prefs.language === "hinglish" ? "english" : "hinglish";
    persist();
    renderAll();
  });
  $("btn-theme-toggle").addEventListener("click", () => {
    state.prefs.theme = state.prefs.theme === "dark" ? "light" : "dark";
    persist();
    applyTheme();
  });
  $("btn-toggle-workbench").addEventListener("click", () => {
    state.workbenchOpen = !state.workbenchOpen;
    renderWorkbench();
  });
  $("btn-close-wb").addEventListener("click", () => {
    state.workbenchOpen = false;
    renderWorkbench();
  });
  $("btn-export-report").addEventListener("click", () => {
    const bp = getActiveThread().blueprint;
    if (bp) { openPrintableReport(bp, state.ownedPartIds); showToast("Unicode printable PDF report downloaded!"); }
  });
  $("btn-share-link").addEventListener("click", () => {
    const bp = getActiveThread().blueprint;
    if (bp) copyText(encodeProjectShareUrl(bp), "Shareable project link copied!");
  });

  // Backup Export & Import (fixes v1's missing import!)
  $("btn-export-json").addEventListener("click", () => {
    downloadJsonBackup(state.threads, state.ownedPartIds);
    showToast("Backup JSON saved!");
  });
  $("btn-import-json").addEventListener("click", () => $("import-file-input").click());
  $("import-file-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = parseJsonBackup(await file.text());
      state.threads = parsed.threads;
      state.activeThreadId = state.threads[0].id;
      if (parsed.ownedPartIds) state.ownedPartIds = parsed.ownedPartIds;
      persist();
      renderAll();
      showToast(`Restored ${state.threads.length} project(s)!`);
    } catch (err) {
      showToast(err.message || "Restore failed.");
    } finally {
      e.target.value = "";
    }
  });

  // Chat delegated actions
  $("chat-inner").addEventListener("click", (e) => {
    const starter = e.target.closest("[data-starter]");
    if (starter) return handleSend(starter.dataset.starter);
    const tabBtn = e.target.closest("[data-open-tab]");
    if (tabBtn) {
      state.activeTab = tabBtn.dataset.openTab;
      state.workbenchOpen = true;
      renderWorkbench();
      return;
    }
    if (e.target.closest("[data-pdf]")) {
      const bp = getActiveThread().blueprint;
      if (bp) { openPrintableReport(bp, state.ownedPartIds); showToast("Unicode printable PDF report downloaded!"); }
      return;
    }
    const copyBtn = e.target.closest("[data-copy-code]");
    if (copyBtn) {
      const codeEl = copyBtn.closest(".md-code-wrap")?.querySelector("code");
      if (codeEl) copyText(codeEl.textContent || "", "Code copied!");
    }
  });

  $("quick-chips").addEventListener("click", (e) => {
    const starter = e.target.closest("[data-starter]");
    if (starter) return handleSend(starter.dataset.starter);
    if (e.target.closest("#chip-open-kit")) { renderKitModal(); $("kit-modal").classList.remove("hidden"); }
  });

  // Workbench Tabs & Delegated Interactions
  $("wb-tabs").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-tab]");
    if (tab) { state.activeTab = tab.dataset.tab; renderWorkbench(); }
  });

  $("wb-body").addEventListener("click", async (e) => {
    const bp = getActiveThread().blueprint;
    if (!bp) return;
    if (e.target.closest("#btn-copy-shoplist")) return copyText(buildShopListText(bp, state.ownedPartIds), "WhatsApp shop list copied!");
    if (e.target.closest("#btn-wb-kit")) { renderKitModal(); $("kit-modal").classList.remove("hidden"); return; }
    if (e.target.closest("#btn-copy-bp-code")) return copyText(bp.code || "", "Source code copied!");
    if (e.target.closest("#btn-dl-svg")) {
      const svgEl = $("JL-schematic-svg");
      if (svgEl) { downloadSvgFile(svgEl.outerHTML, bp.title); showToast("SVG downloaded!"); }
      return;
    }
    if (e.target.closest("#btn-dl-png")) {
      const svgEl = $("JL-schematic-svg");
      if (svgEl) {
        try { await downloadPngFromSvg(svgEl.outerHTML, bp.title); showToast("2× PNG downloaded!"); }
        catch { showToast("PNG export blocked in this preview."); }
      }
      return;
    }
    if (e.target.closest("#btn-clear-hl")) { state.highlightModId = null; renderWorkbench(); return; }
    const mod = e.target.closest("[data-mod-id]");
    if (mod) {
      state.highlightModId = state.highlightModId === mod.dataset.modId ? null : mod.dataset.modId;
      renderWorkbench();
      return;
    }
    if (e.target.closest("#btn-sim-spike")) {
      const sim = bp.simulator;
      const spike = sim.compare === "lt" ? sim.min + 2 : sim.max - Math.round((sim.max - sim.min) * 0.08);
      state.sim.value = spike;
      state.sim.samples = [...state.sim.samples.slice(-23), spike];
      state.sim.logs.push(`[${new Date().toLocaleTimeString()}] SPIKE -> ${spike}${sim.unit || ""}`);
      renderWorkbench();
    }
  });

  $("wb-body").addEventListener("input", (e) => {
    const bp = getActiveThread().blueprint;
    if (!bp) return;
    if (e.target.id === "sim-slider") {
      const val = Number(e.target.value);
      state.sim.value = val;
      state.sim.samples = [...state.sim.samples.slice(-23), val];
      const ev = evaluateSimState(bp.simulator, val, state.sim.secondaryOk, bp.id);
      state.sim.logs.push(`[${new Date().toLocaleTimeString()}] val=${val} active=${ev.active}`);
      if (state.sim.logs.length > 30) state.sim.logs = state.sim.logs.slice(-30);
      updateSimInPlace(bp);
    }
  });

  $("wb-body").addEventListener("change", (e) => {
    const thread = getActiveThread();
    if (e.target.id === "sim-sec-toggle") {
      state.sim.secondaryOk = e.target.checked;
      state.sim.logs.push(`[${new Date().toLocaleTimeString()}] safetySwitch=${state.sim.secondaryOk}`);
      renderWorkbench();
    }
    if (e.target.dataset.stepIdx !== undefined) {
      thread.checkedSteps = thread.checkedSteps || {};
      thread.checkedSteps[e.target.dataset.stepIdx] = e.target.checked;
      persist();
      renderWorkbench();
    }
  });

  // Modals
  const openSettings = (tab = "general") => {
    state.settingsTab = tab;
    renderSettingsModal();
    $("settings-modal").classList.remove("hidden");
  };
  $("btn-open-settings").addEventListener("click", () => openSettings("general"));
  $("btn-status-pill").addEventListener("click", () => openSettings(state.cloudHealth.configured ? "general" : "owner"));
  $("btn-open-kit").addEventListener("click", () => { renderKitModal(); $("kit-modal").classList.remove("hidden"); });

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => $(btn.dataset.close).classList.add("hidden"));
  });
  document.querySelectorAll(".modal-backdrop").forEach((bd) => {
    bd.addEventListener("click", (e) => { if (e.target === bd) bd.classList.add("hidden"); });
  });

  $("settings-tabs").addEventListener("click", (e) => {
    const t = e.target.closest("[data-stab]");
    if (t) { state.settingsTab = t.dataset.stab; renderSettingsModal(); }
  });
  $("settings-content").addEventListener("change", (e) => {
    if (e.target.id === "pref-lang") state.prefs.language = e.target.value;
    if (e.target.id === "pref-mode") state.prefs.mode = e.target.value;
    if (e.target.id === "pref-theme") state.prefs.theme = e.target.value;
    if (e.target.id === "byok-prov") state.prefs.byokProvider = e.target.value;
    persist();
    renderAll();
  });
  $("settings-content").addEventListener("input", (e) => {
    if (e.target.id === "byok-key") state.byokKey = e.target.value;
    if (e.target.id === "byok-model") state.prefs.byokModel = e.target.value;
    if (e.target.id === "pref-pin") state.accessCode = e.target.value;
    persist();
    renderStatusPill();
  });
  $("settings-content").addEventListener("click", (e) => {
    const copyVal = e.target.closest("[data-copy-val]");
    if (copyVal) copyText(copyVal.dataset.copyVal, `Copied ${copyVal.dataset.copyVal}!`);
    if (e.target.closest("#btn-clear-byok")) {
      state.byokKey = "";
      state.prefs.mode = "auto";
      persist();
      renderSettingsModal();
      renderStatusPill();
      showToast("Session API key cleared.");
    }
  });

  $("kit-grid").addEventListener("click", (e) => {
    const pill = e.target.closest("[data-part-id]");
    if (!pill) return;
    const id = pill.dataset.partId;
    if (state.ownedPartIds.includes(id)) state.ownedPartIds = state.ownedPartIds.filter((x) => x !== id);
    else state.ownedPartIds.push(id);
    persist();
    renderKitModal();
    renderAll();
  });
  $("btn-kit-clear").addEventListener("click", () => {
    state.ownedPartIds = [];
    persist();
    renderKitModal();
    renderAll();
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      $("thread-search").focus();
    }
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-backdrop").forEach((m) => m.classList.add("hidden"));
    }
  });
}

// Check share URL hash on load
function loadSharedProjectIfPresent() {
  const shared = decodeProjectShareHash(window.location.hash);
  if (shared?.id && BLUEPRINTS[shared.id]) {
    const bp = cloneBlueprint(BLUEPRINTS[shared.id]);
    const t = newThread(bp.title);
    t.blueprint = bp;
    t.messages.push({
      id: `m_shared`,
      role: "assistant",
      content: `Opened shared project **${bp.title}**! Open any tab in the Workbench to inspect wiring, ₹ BOM, Live Sim, and Safety Score.`,
      modeLabel: "Shared Link",
      timestamp: Date.now(),
    });
    state.threads.unshift(t);
    state.activeThreadId = t.id;
    state.workbenchOpen = true;
    syncSimToBlueprint(bp);
    history.replaceState(null, "", window.location.pathname + window.location.search);
  }
}

async function boot() {
  loadSharedProjectIfPresent();
  bindEvents();
  initVoiceInput();
  renderAll();
  state.cloudHealth = await probeCloudHealth();
  renderStatusPill();
}

boot();
