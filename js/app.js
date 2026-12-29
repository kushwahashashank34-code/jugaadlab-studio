/**
 * JugaadLab Studio v2 — Main Application Controller
 * Clean ES Module architecture with truthful /api/health probe,
 * voice input, search, JSON backup/restore, 7-tab engineering workbench,
 * live sensor simulator + canvas oscilloscope, real Virtual Arduino Test Lab,
 * safety analyzer & printable PDF report.
 */

import { PARTS_CATALOG, DEFAULT_OWNED_PARTS } from "./data/parts.js";
import { STARTER_IDEAS, BLUEPRINTS } from "./data/blueprints.js";
import { PROJECT_TEMPLATES, TEMPLATE_CATEGORIES } from "./data/templates.js";
import { calculateBom, cloneBlueprint } from "./engine/matcher.js";
import { analyzeCircuitSafety } from "./engine/validator.js";
import { renderMarkdown, escapeHtml } from "./engine/markdown.js";
import { buildSchematicSvg, WIRE_COLORS, downloadSvgFile, downloadPngFromSvg } from "./engine/diagram.js";
import { ensureSimulator, evaluateSimState, drawOscilloscope } from "./engine/simulator.js";
import { runVirtualSketch, derivePinMap, autoFixSketch } from "./engine/virtual-runner.js";
import {
  WOKWI_EMBED_URL,
  WokwiEmbedClient,
  buildWokwiDiagram,
  compileArduinoSketch,
  resolveBoardProfile,
  explainWokwiLine,
} from "./engine/wokwi-circuit.js";
import {
  detectSimScene,
  getSceneControls,
  createInitialStageState,
  drawSimStage,
  renderStoryboardSheetCanvas,
} from "./engine/sim-stage.js";
import { downloadRealPdfReport, downloadProjectPosterPng } from "./engine/pdf-gen.js";
import {
  buildShopListText,
  openPrintableReport,
  encodeProjectShareUrl,
  decodeProjectShareHash,
  downloadJsonBackup,
  parseJsonBackup,
} from "./engine/exporter.js";
import { probeCloudHealth, sendMentorMessage, detectUserLanguage } from "./engine/ai-client.js";
import {
  SLASH_COMMANDS,
  getIndiaBuyLinks,
  convertBlueprintBoard,
  explainCodeLine,
  downloadCodeFile,
  openExhibitionPoster,
  downloadWordReport,
} from "./engine/tools.js";
import { renderToolsModal, bindToolsModalEvents, decodePortfolioShareHash } from "./ui/tools-modal.js";
import { createCommunityController } from "./ui/community-modal.js";
import { icon } from "./ui/icons.js";
import {
  fetchAuthState,
  signInWithGoogleCredential,
  signOutGoogle,
  renderGoogleButton,
  pullCloudData,
  pushCloudData,
  mergeThreads,
} from "./engine/auth-sync.js";

const KEYS = {
  threads: "jl_v2_threads",
  parts: "jl_v2_parts",
  prefs: "jl_v2_prefs",
  sessionByok: "jl_v2_byok_session", // Safer than localStorage: clears when tab closes!
};

let quotaWarned = false;
const safeGet = (store, k) => { try { return store.getItem(k); } catch { return null; } };
const safeSet = (store, k, v) => {
  try { store.setItem(k, v); } catch (err) {
    if (!quotaWarned && (err?.name === "QuotaExceededError" || /quota/i.test(err?.message || ""))) {
      quotaWarned = true;
      setTimeout(() => showToast("Storage full! Backup download karke purane projects delete karo."), 100);
    }
  }
};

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

// Restore saved Accessibility preferences on boot
try {
  for (const cls of ["jl-high-contrast", "jl-large-text", "jl-reduced-motion"]) {
    if (localStorage.getItem(cls) === "1") document.documentElement.classList.add(cls);
  }
} catch {}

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
    const base = { language: "hinglish", depth: "smart", theme: "dark", themeVersion: 1, mode: "auto", byokProvider: "groq", byokModel: "" };
    try {
      const saved = JSON.parse(safeGet(localStorage, KEYS.prefs) || "null");
      if (saved && !saved.themeVersion && saved.theme === "light") {
        saved.theme = "dark";
        saved.themeVersion = 1;
        safeSet(localStorage, KEYS.prefs, JSON.stringify(saved));
      }
      if (saved) return { ...base, ...saved };
    } catch {}
    return base;
  })(),
  byokKey: safeGet(sessionStorage, KEYS.sessionByok) || "",
  accessCode: "",
  cloudHealth: {
    reachable: false,
    configured: false,
    providers: [],
    primaryProvider: null,
    requiresAccessCode: false,
    streamingSupported: false,
    authConfigured: false,
    googleClientId: null,
    syncConfigured: false,
  },
  authUser: null,
  syncStatus: "local", // local | syncing | synced | error
  syncTimer: null,
  deferredInstallPrompt: null,
  fbType: "bug",
  errorLog: [],
  activeTool: null,
  streamAbort: null,
  budgetLimit: 2000,
  wireStepIdx: -1,
  calLow: null,
  calHigh: null,
  explainedLine: "",
  speakingMsgId: null,
  stageState: null,
  stageRaf: 0,
  workbenchOpen: false,
  activeTab: "parts",
  settingsTab: "general",
  highlightModId: null,
  searchQuery: "",
  templateCategory: "all",
  templateSearch: "",
  showAllTemplates: false,
  busy: false,
  pendingAttachments: [],
  sim: { value: 650, secondaryOk: true, samples: [], logs: [] },
  testLab: {
    result: null, code: "", originalCode: "", bpId: null, threadId: null, sensor: null, guard: null,
    status: "idle", compile: null, serial: [], serialLines: [], serialBuf: "", sensorMode: "normal",
    circuit: null, pendingRun: null, locked: true,
  },
  wokwi: null,
  toastTimer: null,
};
state.activeThreadId = state.threads[0].id;

// DOM helper
const $ = (id) => document.getElementById(id);

// Small, local component illustrations: they never break because of a remote
// image host, and the label/data still comes from the blueprint BOM itself.
function componentVisual(name, category = "") {
  const s = `${name} ${category}`.toLowerCase();
  const icon = /arduino|esp32|raspberry|pico|mcu|board/.test(s) ? "▣"
    : /ultrasonic|hc.?sr04|sonar|distance/.test(s) ? "◉◉"
    : /camera|ir|pir|ldr|soil|rain|gas|mq-|dht|sensor|rfid|gps|sound|mic|flame|mpu|flex/.test(s) ? "◌"
    : /motor|servo|pump|relay|actuator/.test(s) ? "⚙"
    : /oled|lcd|display|screen/.test(s) ? "▤"
    : /led|buzzer|speaker|output/.test(s) ? "✦"
    : /battery|solar|power/.test(s) ? "⚡"
    : /wire|breadboard|button|switch|resistor/.test(s) ? "⌁"
    : "•";
  return `<span class="part-thumb" aria-hidden="true">${icon}</span>`;
}

function getActiveThread() {
  return state.threads.find((t) => t.id === state.activeThreadId) || state.threads[0];
}

function persist({ skipCloud = false } = {}) {
  // Strip raw base64 attachment payloads before saving to localStorage (keeps storage tiny & fast)
  const slimThreads = state.threads.map((t) => ({
    ...t,
    messages: (t.messages || []).map((m) =>
      m.attachments
        ? { ...m, attachments: m.attachments.map(({ name, kind, size }) => ({ name, kind, size })) }
        : m
    ),
  }));
  safeSet(localStorage, KEYS.threads, JSON.stringify(slimThreads));
  safeSet(localStorage, KEYS.parts, JSON.stringify(state.ownedPartIds));
  safeSet(localStorage, KEYS.prefs, JSON.stringify(state.prefs));
  safeSet(sessionStorage, KEYS.sessionByok, state.byokKey);
  if (!skipCloud && state.authUser && state.cloudHealth.syncConfigured) {
    scheduleCloudSync();
  }
}

function scheduleCloudSync() {
  clearTimeout(state.syncTimer);
  state.syncStatus = "syncing";
  renderAccountSlot();
  state.syncTimer = setTimeout(async () => {
    await runCloudPush(true);
  }, 2500);
}

async function runCloudPush(silent = false) {
  if (!state.authUser || !state.cloudHealth.syncConfigured) return;
  state.syncStatus = "syncing";
  renderAccountSlot();
  try {
    await pushCloudData({
      threads: state.threads,
      ownedPartIds: state.ownedPartIds,
      prefs: { language: state.prefs.language, depth: state.prefs.depth || "smart", theme: state.prefs.theme },
    });
    state.syncStatus = "synced";
    if (!silent) showToast("All projects synced to cloud! ✓");
  } catch (err) {
    state.syncStatus = "error";
    if (!silent) showToast(err.message || "Cloud sync failed.");
  }
  renderAccountSlot();
}

async function syncAfterLogin() {
  if (!state.authUser || !state.cloudHealth.syncConfigured) return;
  state.syncStatus = "syncing";
  renderAccountSlot();
  try {
    const remote = await pullCloudData();
    if (remote?.threads?.length) {
      state.threads = mergeThreads(state.threads, remote.threads);
      if (!state.threads.some((t) => t.id === state.activeThreadId)) {
        state.activeThreadId = state.threads[0].id;
      }
      if (Array.isArray(remote.ownedPartIds) && remote.ownedPartIds.length) {
        state.ownedPartIds = Array.from(new Set([...state.ownedPartIds, ...remote.ownedPartIds]));
      }
      persist({ skipCloud: true });
      renderAll();
    }
    await runCloudPush(true);
  } catch {
    state.syncStatus = "error";
    renderAccountSlot();
  }
}

function resetProjectLocalState() {
  state.highlightModId = null;
  state.wireStepIdx = -1;
  state.calLow = null;
  state.calHigh = null;
  state.explainedLine = "";
  state.toolVivaQ = "";
  state.toolVivaFeedback = "";
  state.toolErrorReply = "";
  if ("speechSynthesis" in window && state.speakingMsgId) {
    window.speechSynthesis.cancel();
    state.speakingMsgId = null;
  }
}

function captureError(err) {
  const msg = String(err || "").slice(0, 260);
  if (!msg) return;
  state.errorLog.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
  if (state.errorLog.length > 5) state.errorLog = state.errorLog.slice(-5);
}

function renderAccountSlot() {
  const slot = $("account-slot");
  if (!slot) return;
  if (state.authUser) {
    const statusText = state.cloudHealth.syncConfigured
      ? (state.syncStatus === "syncing" ? "Saving history…" : state.syncStatus === "synced" ? "History Saved ✓" : state.syncStatus === "error" ? "Retry save" : "History Safe")
      : "Logged in";
    const avatar = state.authUser.picture
      ? `<img src="${escapeHtml(state.authUser.picture)}" class="account-avatar" alt="" referrerpolicy="no-referrer" />`
      : `<span class="account-avatar" style="display:grid;place-items:center;background:var(--accent);color:#fff;font-weight:700;font-size:11px">${escapeHtml((state.authUser.name || "U")[0].toUpperCase())}</span>`;
    slot.innerHTML = `<button type="button" class="account-btn" id="btn-account-slot" title="Gmail Login & Saved History">
      <span class="account-left">${avatar}<span style="min-width:0;text-align:left"><div class="account-name">${escapeHtml(state.authUser.name)}</div><div class="account-sub">${escapeHtml(statusText)}</div></span></span>
      <span class="badge ok">✓</span>
    </button>`;
    return;
  }
  slot.innerHTML = `<button type="button" class="account-btn" id="btn-account-slot">
    <span class="account-left">${icon("link", 14)}<span>Login with Gmail</span></span>
    <span class="badge blue">${state.cloudHealth.authConfigured ? "Save" : "Setup"}</span>
  </button>`;
}

function updateSendButton() {
  const hasText = Boolean($("composer-input").value.trim());
  const hasAtt = state.pendingAttachments.length > 0;
  $("btn-send").disabled = !(hasText || hasAtt) || state.busy;
}

function renderAttachments() {
  const strip = $("attach-strip");
  if (!strip) return;
  if (state.pendingAttachments.length === 0) {
    strip.classList.add("hidden");
    strip.innerHTML = "";
    return;
  }
  strip.classList.remove("hidden");
  strip.innerHTML = state.pendingAttachments
    .map((a, i) => {
      const thumb = a.kind === "image" && a.previewUrl
        ? `<img src="${escapeHtml(a.previewUrl)}" class="attach-thumb" alt="${escapeHtml(a.name)}" />`
        : `<span class="attach-file-icon ${a.kind === "pdf" ? "pdf" : ""}">${a.kind === "pdf" ? "PDF" : escapeHtml((a.name.split(".").pop() || "FILE").slice(0, 4).toUpperCase())}</span>`;
      return `<div class="attach-chip">${thumb}<span class="attach-name">${escapeHtml(a.name)}</span><button type="button" class="attach-remove" data-rm-att="${i}" aria-label="Remove">✕</button></div>`;
    })
    .join("");
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ""));
    fr.onerror = () => reject(new Error("Could not read file."));
    fr.readAsDataURL(file);
  });
}

async function compressImageToJpegBase64(file) {
  const dataUrl = await readFileAsDataUrl(file);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      const outUrl = canvas.toDataURL("image/jpeg", 0.82);
      resolve({ mimeType: "image/jpeg", data: outUrl.split(",")[1] || "", previewUrl: outUrl });
    };
    img.onerror = () => {
      const b64 = dataUrl.split(",")[1] || "";
      resolve({ mimeType: file.type || "image/jpeg", data: b64, previewUrl: dataUrl });
    };
    img.src = dataUrl;
  });
}

async function addFiles(fileList) {
  const files = Array.from(fileList || []);
  for (const file of files) {
    if (state.pendingAttachments.length >= 4) {
      showToast("Max 4 files per message.");
      break;
    }
    const type = (file.type || "").toLowerCase();
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    try {
      if (type.startsWith("image/") || /^(jpg|jpeg|png|webp|gif)$/.test(ext)) {
        if (file.size > 12 * 1024 * 1024) { showToast(`${file.name} bahut bada hai (max 12MB).`); continue; }
        const img = await compressImageToJpegBase64(file);
        state.pendingAttachments.push({ name: file.name, kind: "image", mimeType: img.mimeType, data: img.data, previewUrl: img.previewUrl, size: file.size });
      } else if (type === "application/pdf" || ext === "pdf") {
        if (file.size > 3.5 * 1024 * 1024) { showToast("PDF max 3.5 MB tak support hai."); continue; }
        const dataUrl = await readFileAsDataUrl(file);
        state.pendingAttachments.push({ name: file.name, kind: "pdf", mimeType: "application/pdf", data: dataUrl.split(",")[1] || "", size: file.size });
      } else if (type.startsWith("text/") || /^(txt|ino|cpp|h|c|py|js|ts|json|csv|md|html|css)$/.test(ext)) {
        if (file.size > 1 * 1024 * 1024) { showToast(`${file.name} max 1 MB.`); continue; }
        const text = await file.text();
        state.pendingAttachments.push({ name: file.name, kind: "text", mimeType: "text/plain", text: text.slice(0, 12000), size: file.size });
      } else {
        showToast("Sirf Photo, PDF ya text/code file attach karo.");
      }
    } catch {
      showToast(`Could not attach ${file.name}`);
    }
  }
  renderAttachments();
  updateSendButton();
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
  $("btn-theme-toggle").innerHTML = state.prefs.theme === "dark" ? icon("sun", 16) : icon("moon", 16);
  const depthMap = { quick: "Quick", smart: "Smart", detailed: "Full" };
  const depthBtn = $("btn-depth-toggle");
  if (depthBtn) depthBtn.textContent = depthMap[state.prefs.depth || "smart"] || "Smart";
}

function renderPinnedBar() {
  const bar = $("pinned-bar");
  if (!bar) return;
  const thread = getActiveThread();
  const pinned = (thread.messages || []).filter((m) => m.pinned);
  if (!pinned.length) { bar.classList.add("hidden"); bar.innerHTML = ""; return; }
  bar.classList.remove("hidden");
  bar.innerHTML = `<div style="font-weight:700;margin-bottom:4px">📌 Pinned (${pinned.length})</div>` +
    pinned.slice(0, 3).map((m) => `<div class="pinned-item" data-jump-pin="${escapeHtml(m.id)}"><span>${escapeHtml((m.content || "").replace(/[#*`]/g, "").slice(0, 36))}…</span><span style="opacity:.6">↗</span></div>`).join("");
}

function speakText(msgId, text) {
  if (!("speechSynthesis" in window)) return showToast("Voice read-aloud is browser me available nahi hai.");
  if (state.speakingMsgId === msgId) {
    window.speechSynthesis.cancel();
    state.speakingMsgId = null;
    renderChat();
    return;
  }
  window.speechSynthesis.cancel();
  const clean = String(text || "").replace(/```[\s\S]*?```/g, " (code block) ").replace(/[#*_>`]/g, "").slice(0, 1200);
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = state.prefs.language === "hindi" ? "hi-IN" : "en-IN";
  utter.rate = 1.0;
  utter.onend = () => { state.speakingMsgId = null; renderChat(); };
  state.speakingMsgId = msgId;
  window.speechSynthesis.speak(utter);
  renderChat();
}

function refreshToolsModal() {
  renderToolsModal(state, state.activeTool, {
    onSelectProject: (bpId) => {
      if (!BLUEPRINTS[bpId]) return;
      const bp = cloneBlueprint(BLUEPRINTS[bpId]);
      const t = newThread(bp.title);
      t.blueprint = bp;
      t.messages.push({ id: `m_${Date.now()}`, role: "assistant", content: `Loaded **${bp.title}** from your Lab Kit! Explore **Parts**, **Diagram**, **Live Sim**, **Safety**, **Code**, or **Viva**.`, timestamp: Date.now() });
      state.threads.unshift(t);
      state.activeThreadId = t.id;
      state.workbenchOpen = true;
      state.wireStepIdx = -1;
      syncSimToBlueprint(bp);
      persist();
      renderAll();
    },
    onPromptSend: (p) => handleSend(p),
    onToast: showToast,
    onUpdate: refreshToolsModal,
  });
}

function renderStatusPill() {
  const dot = $("status-dot");
  const txt = $("status-text");
  dot.className = "status-dot";
  if (state.prefs.mode === "byok" && state.byokKey.trim()) {
    dot.classList.add("byok");
    txt.textContent = "Custom AI";
  } else if (state.prefs.mode === "auto" && state.cloudHealth.configured) {
    dot.classList.add("live");
    txt.textContent = "AI Ready";
  } else {
    dot.classList.add("offline");
    txt.textContent = "Offline Mode";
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

const TEMPLATE_PART_ALIAS = {
  soil: "soil-sensor",
  rain: "rain-sensor",
  mq2: "gas-mq135",
  flame: "flame-sensor",
  ir: "ir-sensor",
  pir: "pir-sensor",
  dht22: "dht11",
  mpu6050: "flex-mpu",
  l298n: "dc-motor-l298n",
  hc05: "bluetooth",
  led: "led-resistor",
  button: "pushbutton",
};

function getTemplatePartMatch(template, ownedIds = state.ownedPartIds) {
  const rawParts = Array.isArray(template?.parts) ? template.parts : [];
  if (rawParts.length === 0) return { owned: 0, total: 0, pct: 100, missingLabels: [] };
  const ownedSet = new Set(ownedIds || []);
  let owned = 0;
  const missingLabels = [];
  for (const p of rawParts) {
    const mapped = TEMPLATE_PART_ALIAS[p] || p;
    if (ownedSet.has(mapped)) owned += 1;
    else missingLabels.push(PARTS_CATALOG.find((c) => c.id === mapped)?.label || p);
  }
  return { owned, total: rawParts.length, pct: Math.round((owned / rawParts.length) * 100), missingLabels };
}

function getFilteredTemplates() {
  const cat = state.templateCategory || "all";
  const q = String(state.templateSearch || "").trim().toLowerCase();
  const list = PROJECT_TEMPLATES.map((t) => ({ ...t, _match: getTemplatePartMatch(t) })).filter((t) => {
    if (cat === "can-build") {
      if (t._match.pct < 50 && t._match.total > 0) return false;
    } else if (cat !== "all" && t.category !== cat) {
      return false;
    }
    if (!q) return true;
    return `${t.title} ${t.subtitle} ${t.tag} ${t.level} ${(t.parts || []).join(" ")}`.toLowerCase().includes(q);
  });
  if (cat === "can-build") {
    list.sort((a, b) => b._match.pct - a._match.pct || a.budgetInr - b.budgetInr);
  }
  return list;
}

function renderTemplateCardsHtml() {
  const list = getFilteredTemplates();
  const isFiltered = state.templateCategory !== "all" || Boolean(state.templateSearch.trim());
  const visible = state.showAllTemplates || isFiltered ? list : list.slice(0, 6);
  const cards = visible.length
    ? visible
        .map((s) => {
          const m = s._match;
          const matchBadge = m.total > 0
            ? `<span class="tpl-match ${m.pct === 100 ? "full" : m.pct >= 50 ? "half" : ""}">${m.pct === 100 ? "✓ Ready!" : `${m.owned}/${m.total} parts`}</span>`
            : `<span class="tpl-match full">No parts</span>`;
          return `<button type="button" class="starter-card" data-starter="${escapeHtml(s.prompt)}">
            <div class="starter-card-top">
              <span class="starter-tag">${escapeHtml(s.tag)}</span>
              <span class="starter-meta">${escapeHtml(s.level)} · ${s.budgetInr === 0 ? "Free" : `~₹${s.budgetInr}`}</span>
            </div>
            <span class="starter-title">${escapeHtml(s.title)}</span>
            <span class="starter-sub">${escapeHtml(s.subtitle)}</span>
            <div class="starter-card-foot">${matchBadge}${m.missingLabels.length && m.pct >= 50 && m.pct < 100 ? `<span class="tpl-need">Need: ${escapeHtml(m.missingLabels[0].split(" ")[0])}</span>` : ""}</div>
          </button>`;
        })
        .join("")
    : `<div class="muted-note" style="grid-column:1/-1;text-align:center;padding:12px">Is search ke liye koi template nahi mila — seedha upar idea likh do!</div>`;
  const toggleHtml = !isFiltered && list.length > 6
    ? `<div class="template-more-wrap"><button type="button" class="pill-btn" id="btn-toggle-all-templates">${state.showAllTemplates ? "Show less (6 featured)" : `Browse all ${PROJECT_TEMPLATES.length} templates ↓`}</button></div>`
    : `<div class="template-count-note">${list.length} of ${PROJECT_TEMPLATES.length} templates</div>`;
  return { cards, toggleHtml };
}

function refreshTemplateGrid() {
  const grid = $("starter-grid");
  const foot = $("template-grid-foot");
  if (!grid || !foot) return;
  const { cards, toggleHtml } = renderTemplateCardsHtml();
  grid.innerHTML = cards;
  foot.innerHTML = toggleHtml;
  document.querySelectorAll("[data-tpl-cat]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tplCat === state.templateCategory);
  });
}

function renderChat() {
  const thread = getActiveThread();
  $("active-thread-title").textContent = thread.title;
  $("active-thread-meta").textContent = thread.blueprint
    ? `${thread.blueprint.domain} · ${thread.blueprint.logicVoltage || "5V"}`
    : "Student STEM Project Studio";
  $("btn-toggle-workbench").classList.toggle("hidden", !thread.blueprint);

  const container = $("chat-inner");
  // On the home screen the composer sits inside the hero; put it back before redrawing.
  const dock = document.querySelector(".composer-dock");
  const pane = container.closest(".chat-pane");
  const isHome = thread.messages.length === 0;
  pane.appendChild(dock);
  pane.classList.toggle("is-home", isHome);
  $("composer-input").placeholder = isHome ? "Apna project idea likho…" : "Idea likho, photo/PDF bhejo, ya / type karo…";
  $("btn-send").setAttribute("aria-label", isHome ? "Blueprint banao" : "Send message");
  if (isHome) {
    const isH = state.prefs.language === "hinglish";
    const isHi = state.prefs.language === "hindi";
    const { cards, toggleHtml } = renderTemplateCardsHtml();
    const allCats = [{ id: "can-build", label: "🎯 Best Match" }, ...TEMPLATE_CATEGORIES];
    const catPills = allCats.map(
      (c) => `<button type="button" class="tpl-cat-pill ${state.templateCategory === c.id ? "active" : ""}" data-tpl-cat="${escapeHtml(c.id)}">${escapeHtml(c.label)}</button>`
    ).join("");
    container.innerHTML = `<div class="welcome-hero">
      <div class="brand-badge">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/></svg>
      </div>
      <h1>${isHi ? "आज कौन सा प्रोजेक्ट बनाना है?" : isH ? "Aaj kaunsa project banana hai?" : "What are we engineering today?"}</h1>
      <p>${isHi ? "अपना आइडिया लिखो, फोटो या PDF भेजो — मैं आसान भाषा में पूरा गाइड दूंगा।" : isH ? "Idea likho, photo ya PDF bhejo — main detail aur simple me samjhaunga." : "Type an idea, attach a photo or PDF — I'll guide you step by step."}</p>
      <div id="home-composer"></div>
      <div class="tpl-toolbar">
        <div class="tpl-cats" role="tablist" aria-label="Project categories">${catPills}</div>
        <input type="search" id="tpl-search-input" class="search-input tpl-search" value="${escapeHtml(state.templateSearch)}" placeholder="Search ${PROJECT_TEMPLATES.length} templates (ESP32, robot, ₹…)" aria-label="Search project templates" />
      </div>
      <div class="starter-grid" id="starter-grid">${cards}</div>
      <div id="template-grid-foot">${toggleHtml}</div>
      <a href="https://www.youtube.com/@jugaad_lab?sub_confirmation=1" target="_blank" rel="noopener noreferrer" class="welcome-yt-link">
        <svg width="20" height="14" viewBox="0 0 24 17" aria-hidden="true"><rect width="24" height="17" rx="4.2" fill="#FF0000"/><polygon points="9.8,4.6 16.5,8.5 9.8,12.4" fill="#FFFFFF"/></svg>
        <span>Watch live demos on YouTube · <strong>@jugaad_lab</strong></span>
        <span class="welcome-yt-pill">Subscribe</span>
      </a>
    </div>`;
    $("home-composer").appendChild(dock);
  } else {
    container.innerHTML = thread.messages
      .map((m, idx) => {
        if (m.role === "user") {
          const attHtml = (m.attachments || []).length
            ? `<div class="msg-attachments">${m.attachments
                .map((a) =>
                  a.kind === "image" && a.previewUrl
                    ? `<img src="${escapeHtml(a.previewUrl)}" class="msg-att-img" alt="${escapeHtml(a.name)}" />`
                    : `<span class="msg-att-pill">${a.kind === "pdf" ? "📄" : a.kind === "image" ? "🖼️" : "📎"} ${escapeHtml(a.name)}</span>`
                )
                .join("")}</div>`
            : "";
          return `<div class="msg-row user" id="msg-${escapeHtml(m.id)}"><div class="msg-col"><div class="msg-bubble">${attHtml}${m.content ? escapeHtml(m.content) : ""}</div><div class="msg-actions" style="justify-content:flex-end"><button type="button" class="msg-act-btn" data-edit-msg="${escapeHtml(m.id)}" title="Edit & resend">${icon("edit", 12)} Edit</button></div></div></div>`;
        }
        const isLast = idx === thread.messages.length - 1;
        const suggHtml = Array.isArray(m.suggestions) && m.suggestions.length
          ? `<div class="suggestion-grid">${m.suggestions
              .map(
                (s) => `<button type="button" class="suggestion-card" data-starter="${escapeHtml(s.prompt)}">
                  <span class="suggestion-title"><span>${escapeHtml(s.title)}</span><span class="suggestion-arrow">→</span></span>
                  ${s.sub ? `<span class="suggestion-sub">${escapeHtml(s.sub)}</span>` : ""}
                </button>`
              )
              .join("")}</div>`
          : "";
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
        const microBar = `<div class="msg-actions">
          <button type="button" class="msg-act-btn ${state.speakingMsgId === m.id ? "active" : ""}" data-speak-msg="${escapeHtml(m.id)}" title="Listen">${state.speakingMsgId === m.id ? `${icon("stop", 12)} Stop` : `${icon("volume", 12)} Listen`}</button>
          <button type="button" class="msg-act-btn" data-regen-msg="${escapeHtml(m.id)}" title="Regenerate answer">${icon("refresh", 12)} Retry</button>
          <button type="button" class="msg-act-btn ${m.pinned ? "active" : ""}" data-pin-msg="${escapeHtml(m.id)}" title="Pin message">${icon("pin", 12)} ${m.pinned ? "Pinned" : "Pin"}</button>
          <button type="button" class="msg-act-btn ${m.rating === "up" ? "active" : ""}" data-rate-msg="${escapeHtml(m.id)}" data-rate="up" title="Helpful">${icon("thumbUp", 12)}</button>
          <button type="button" class="msg-act-btn ${m.rating === "down" ? "active" : ""}" data-rate-msg="${escapeHtml(m.id)}" data-rate="down" title="Needs improvement">${icon("thumbDown", 12)}</button>
        </div>`;
        return `<div class="msg-row assistant" id="msg-${escapeHtml(m.id)}">
          <div class="msg-avatar" aria-hidden="true">⚡</div>
          <div class="msg-col">
            <div class="msg-bubble">${renderMarkdown(m.content)}${suggHtml}</div>
            ${microBar}
            ${actions}
            ${m.modeLabel ? `<div class="msg-meta">${escapeHtml(m.modeLabel)}</div>` : ""}
          </div>
        </div>`;
      })
      .join("");

    if (state.busy) {
      container.innerHTML += `<div class="msg-row assistant" id="live-stream-row"><div class="msg-avatar">⚡</div><div class="msg-col"><div class="msg-bubble" id="live-stream-bubble"><span class="typing-dots"><span></span><span></span><span></span></span></div></div></div>`;
    }
  }

  // Quick follow-up chips
  const chips = $("quick-chips");
  if (thread.blueprint) {
    chips.innerHTML = [
      ["Wiring diagram", state.prefs.language === "hinglish" ? "Is project ka simple wiring connection samjhao" : "Explain simple wiring connections for this project"],
      ["Code do", state.prefs.language === "hinglish" ? "Ab is project ka simple beginner code do" : "Give me simple beginner code for this project"],
      ["Parts & ₹ budget", state.prefs.language === "hinglish" ? "Kya parts lagenge aur ₹ budget kitna hoga?" : "What parts are needed and what is the ₹ budget?"],
      ["Viva Q&A", state.prefs.language === "hinglish" ? "Is project ke 3 easy viva questions aur answers batao" : "Give 3 easy viva questions and answers for this project"],
    ]
      .map(([lbl, p]) => `<button type="button" class="chip-btn" data-starter="${escapeHtml(p)}">${escapeHtml(lbl)}</button>`)
      .join("") + `<button type="button" class="chip-btn" id="chip-open-kit">My Lab Kit (${state.ownedPartIds.length})</button>`;
  } else {
    chips.innerHTML = "";
  }

  const scroller = $("chat-scroll");
  scroller.scrollTop = isHome ? 0 : scroller.scrollHeight;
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
  if (!bp) return;
  bp.simulator = ensureSimulator(bp);
  const sim = bp.simulator;
  state.sim = {
    bpId: bp.id,
    value: sim.initial,
    secondaryOk: sim.secondaryInitial !== false,
    samples: Array.from({ length: 24 }, (_, i) => Math.max(sim.min, Math.min(sim.max, sim.initial + Math.round(Math.sin(i * 0.5) * (sim.max - sim.min) * 0.04)))),
    logs: [`[${new Date().toLocaleTimeString()}] Simulator armed — ${bp.title}`],
  };
}

// ────────────────────────── Virtual Arduino Test Lab ──────────────────────────

function ensureTestLabForBlueprint(bp) {
  if (!bp) return;
  bp.simulator = ensureSimulator(bp);
  const sim = bp.simulator;
  const threadId = getActiveThread()?.id || "";
  if (state.testLab.bpId !== bp.id || state.testLab.threadId !== threadId) {
    const sameSim = state.sim.bpId === bp.id;
    state.testLab = {
      ...state.testLab,
      bpId: bp.id,
      threadId,
      code: bp.code || "",
      originalCode: bp.code || "",
      sensor: sameSim ? state.sim.value : sim.initial,
      guard: sameSim ? state.sim.secondaryOk !== false : sim.secondaryInitial !== false,
      triggered: false,
      result: null,
      status: "idle",
      compile: null,
      serial: [],
      serialLines: [],
      serialBuf: "",
      sensorMode: "normal",
      circuit: buildWokwiDiagram(bp),
      pendingRun: null,
    };
  }
  if (state.testLab.sensor === null || state.testLab.sensor === undefined) state.testLab.sensor = sim.initial;
  if (state.testLab.guard === null || state.testLab.guard === undefined) state.testLab.guard = sim.secondaryInitial !== false;
}

function findThresholdConstant(code, threshold) {
  const re = /\b(?:const\s+)?(?:int|long|unsigned\s+long|float)\s+([A-Za-z_]\w*)\s*=\s*(\d+(?:\.\d+)?)\s*;/g;
  let best = null;
  let m;
  while ((m = re.exec(String(code || "")))) {
    const val = Number(m[2]);
    if (!Number.isFinite(val) || val <= 0) continue;
    const ratio = Math.abs(val - threshold) / Math.max(1, Math.max(val, threshold));
    if (!best || ratio < best.ratio) best = { name: m[1], value: m[2], ratio, whole: m[0] };
  }
  return best && best.ratio < 0.45 ? best : null;
}

function syncTestLabToSimAndStage(bp, result) {
  const sim = bp.simulator || ensureSimulator(bp);
  const stamp = new Date().toLocaleTimeString();
  state.sim.bpId = bp.id;
  state.sim.value = state.testLab.sensor;
  state.sim.secondaryOk = state.testLab.guard;
  state.sim.samples = [...state.sim.samples.slice(-23), state.testLab.sensor];
  state.sim.logs.push(`[${stamp}] Virtual Lab: ${result.badge}`);
  if (result.serial.length) state.sim.logs.push(`[${stamp}] Serial: ${result.serial.slice(-3).join(" | ").slice(0, 120)}`);
  if (state.sim.logs.length > 30) state.sim.logs = state.sim.logs.slice(-30);

  const st = state.stageState;
  const out = result.outputs || {};
  if (st) {
    if (out.servoAngle !== null) {
      st.autoDemo = false;
      st.lidManual = true;
      st.lidTargetOpen = out.servoAngle > 50;
    }
    if (out.relayOn) st.driving = true;
    if (out.ledOn) { st.lightsOn = true; st.nightMode = true; }
    if (out.buzzerOn) st.voiceBurst = Math.max(st.voiceBurst || 0, 18);
  }
  return sim;
}

// ────────────────────────── Asli Circuit Lab (Real Wokwi) ──────────────────────────

function updateWokwiStatus(label, kind = "blue") {
  const el = $("wokwi-status-badge");
  if (el) {
    el.textContent = label;
    el.className = `badge ${kind}`;
  }
  state.testLab.status = label;
}

function clearWokwiSerial() {
  state.testLab.serial = [];
  state.testLab.serialLines = [];
  state.testLab.serialBuf = "";
  renderWokwiOutput();
}

function renderWokwiOutput() {
  const tl = state.testLab;
  const serialEl = $("wokwi-serial");
  if (serialEl) {
    const lines = (tl.serialLines || []).slice(-40);
    serialEl.textContent = "";
    if (!lines.length) {
      const empty = document.createElement("div");
      empty.className = "out-empty";
      empty.textContent = "▶ Run karo — Serial.print() ka asli output yahan line-by-line aayega.";
      serialEl.appendChild(empty);
    } else {
      for (const line of lines) {
        const row = document.createElement("div");
        row.className = "out-serial-line";
        row.textContent = line;
        serialEl.appendChild(row);
      }
      serialEl.scrollTop = serialEl.scrollHeight;
    }
  }
  const countEl = $("wokwi-serial-count");
  if (countEl) countEl.textContent = `🖥 Asli Serial Lines (${(tl.serialLines || []).length}) dekho`;
  const explainEl = $("wokwi-explain");
  if (explainEl) {
    const friendly = (tl.serialLines || []).map(explainWokwiLine).filter(Boolean).slice(-6);
    explainEl.innerHTML = friendly.length
      ? friendly.map((h) => `<div class="out-explain-row">${h}</div>`).join("")
      : `<div class="out-empty">⏳ Abhi koi output nahi aaya. <strong>▶ Run karo</strong> ya circuit me component dabao — kya hua, seedha Hinglish me yahin likh aahega!</div>`;
  }
}

function updateWokwiOutputMeta() {
  const el = $("wokwi-output-meta");
  if (!el) return;
  const built = state.testLab.circuit;
  const profile = built?.meta?.board;
  const sc = built?.meta?.sensorControl;
  const mode = state.testLab.sensorMode === "trigger" ? "⚡ Alert Test" : "🌿 Normal Haal";
  el.innerHTML = `<span class="out-meta-pill">${escapeHtml(profile?.label || "Board")}</span>
    <span class="out-meta-pill">${escapeHtml(mode)}</span>
    ${sc ? `<span class="out-meta-pill">${escapeHtml(sc.label || "Sensor")}: <strong>${escapeHtml(String(state.testLab.sensorMode === "trigger" ? sc.trigger : sc.normal))}</strong></span>` : ""}
    ${built ? `<span class="out-meta-pill">🔌 ${built.meta.partCount} parts · ${built.meta.wireCount} wires</span>` : ""}`;
}

function appendWokwiSerial(chunk) {
  const text = String(chunk || "");
  if (!text) return;
  state.testLab.serial.push(text);
  if (state.testLab.serial.length > 150) state.testLab.serial = state.testLab.serial.slice(-150);
  state.testLab.serialBuf = (state.testLab.serialBuf || "") + text;
  const parts = state.testLab.serialBuf.split(/[\r\n]+/);
  state.testLab.serialBuf = parts.pop() || "";
  for (const line of parts) {
    const clean = line.trim();
    if (!clean) continue;
    state.testLab.serialLines.push(clean);
    if (state.testLab.serialLines.length > 80) state.testLab.serialLines = state.testLab.serialLines.slice(-80);
    state.sim.logs.push(`[${new Date().toLocaleTimeString()}] Asli Serial: ${clean.slice(0, 120)}`);
    if (state.sim.logs.length > 30) state.sim.logs = state.sim.logs.slice(-30);
  }
  renderWokwiOutput();
}

function setWokwiLocked(locked) {
  state.testLab.locked = !!locked;
  const overlay = $("wokwi-lock-overlay");
  const btn = $("btn-wokwi-lock");
  if (overlay) overlay.classList.toggle("hidden", !state.testLab.locked);
  if (btn) {
    btn.textContent = state.testLab.locked ? "🔒 Locked" : "🔓 Unlocked";
    btn.title = state.testLab.locked ? "Unlock karke circuit me components dabao" : "Lock karo taaki galati se circuit na hile";
    btn.classList.toggle("wokwi-unlocked", !state.testLab.locked);
  }
}

function renderWokwiNotice(html) {
  const el = $("wokwi-result");
  if (el) el.innerHTML = html;
}

function setupWokwiBridge() {
  window.addEventListener("message", (event) => {
    if (event.origin && !/^https:\/\/([a-z0-9-]+\.)?wokwi\.com$/i.test(event.origin)) return;
    if (event.data?.type !== "init") return;
    const port = event.data?.port;
    if (!port || typeof port.postMessage !== "function") return;
    const frame = $("wokwi-frame");
    if (frame && event.source && event.source !== frame.contentWindow) return;
    if (state.wokwi) { try { state.wokwi.close(); } catch {} }
    const client = new WokwiEmbedClient(port);
    state.wokwi = client;

    client.addEventListener("wokwi:connected", async () => {
      updateWokwiStatus("🔌 Circuit Ready", "ok");
      try { await client.serialMonitorListen(); } catch {}
      const pending = state.testLab.pendingRun || state.testLab.lastRun;
      if (pending) {
        state.testLab.pendingRun = null;
        await pushToWokwi(pending.built, pending.compiled);
      }
    });
    client.addEventListener("serial-monitor:data", (ev) => {
      const bytes = ev.detail?.bytes;
      if (bytes) appendWokwiSerial(new TextDecoder().decode(new Uint8Array(bytes)));
    });
    client.addEventListener("sim:resume", () => updateWokwiStatus("▶ Chal raha hai", "ok"));
    client.addEventListener("sim:pause", () => updateWokwiStatus("⏸ Ruka hua", "warn"));
  });
}

async function pushToWokwi(built, compiled) {
  const client = state.wokwi;
  const profile = built.meta.board;
  if (!client) {
    state.testLab.pendingRun = { built, compiled };
    updateWokwiStatus("⏳ Simulator load ho raha hai...", "warn");
    return;
  }
  clearWokwiSerial();
  updateWokwiOutputMeta();
  try {
    updateWokwiStatus("⬆ Circuit + Firmware bhej rahe hain...", "warn");
    try { await client.simPause(); } catch {}
    await client.fileUpload("diagram.json", built.meta.diagramJson);
    if (compiled.binary) await client.fileUploadBinary(profile.firmwareFile, compiled.firmware);
    else await client.fileUpload(profile.firmwareFile, compiled.firmware);
    try { await client.serialMonitorListen(); } catch {}
    // Do NOT pass sketch.hex/sketch.bin as `elf` — Wokwi expects an ELF binary there,
    // and passing HEX/BIN causes a simulator startup error!
    await client.simStart({ firmware: profile.firmwareFile });
    updateWokwiStatus("✅ Asli Circuit Chal Raha Hai", "ok");
    const stamp = new Date().toLocaleTimeString();
    state.sim.logs.push(`[${stamp}] Asli Circuit: ${profile.label} · ${built.meta.partCount} parts · ${built.meta.wireCount} wires`);
    if (state.sim.logs.length > 30) state.sim.logs = state.sim.logs.slice(-30);
  } catch (err) {
    updateWokwiStatus("⚠ Circuit Start Issue", "err");
    renderWokwiNotice(`<div class="card tl-errors"><div class="card-title">⚠️ Simulator start me dikkat</div>
      <div>${escapeHtml(String(err?.message || err))}</div>
      <div class="muted-note" style="margin-top:5px">Upar <strong>▶ Asli Circuit Run karo</strong> dobara dabao ya neeche ⚡ Offline Quick Check use karo.</div>
    </div>`);
  }
}

async function runRealCircuit({ sensorMode = state.testLab.sensorMode || "normal" } = {}) {
  const bp = getActiveThread()?.blueprint;
  if (!bp) return;
  if (state.testLab.compiling) return;
  ensureTestLabForBlueprint(bp);
  const code = String(state.testLab.code || bp.code || "");
  bp.code = code; // Code tab, downloads, PDF & chat all use this exact sketch
  const profile = resolveBoardProfile(bp);
  if (!profile) {
    updateWokwiStatus("💻 Software Project", "blue");
    showToast("Ye software-only project hai — iska circuit nahi, Safety tab dekho!");
    return;
  }
  state.testLab.compiling = true;
  state.testLab.sensorMode = sensorMode;
  const modeLabel = sensorMode === "trigger" ? "Alert Test" : "Normal";
  updateWokwiStatus("⚙ Real Compiler Chal Raha Hai...", "warn");
  const eta = profile.family === "esp32" ? "20–40 second" : "3–8 second";
  renderWokwiNotice(`<div class="card tl-idle"><div style="font-size:13px;font-weight:700">⚙ Asli ${escapeHtml(profile.label)} firmware ban raha hai…</div>
    <div class="muted-note" style="margin-top:4px">Ye asli Arduino/ESP32 compiler hai — ${eta} lag sakte hain.</div></div>`);
  try {
    const compiled = await compileArduinoSketch(code, profile);
    state.testLab.compile = compiled;
    if (!compiled.ok) {
      updateWokwiStatus("⚠ Auto-Fallback Active", "warn");
      const raw = `${compiled.stderr || ""}\n${compiled.stdout || ""}`.trim();
      const quickRes = runVirtualSketch(code, {
        blueprint: bp,
        pinMap: derivePinMap(bp),
        sensorValue: state.testLab.sensor,
        sensorThreshold: bp.simulator?.threshold,
        guardOk: state.testLab.guard,
      });
      state.testLab.result = quickRes;
      renderWokwiNotice(`<div class="card tl-errors">
        <div class="card-title">🛑 Asli Compiler ne Error Diya — Hinglish Fix</div>
        <div style="font-weight:700;margin-bottom:6px">${escapeHtml(compiled.tip || "Code me error hai.")}</div>
        <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:8px">
          <button type="button" class="pill-btn accent" id="btn-tl-autofix">✨ Auto-Fix Code (1 Tap)</button>
          <a class="pill-btn" href="https://wokwi.com/projects/new/${escapeHtml(profile.hexi)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">↗ Open Wokwi</a>
        </div>
        ${raw ? `<details class="tl-viva"><summary>Asli Compiler Error (${escapeHtml(profile.label)})</summary><pre class="tl-err-pre">${escapeHtml(raw.slice(0, 2500))}</pre></details>` : ""}
      </div>${renderQuickCheckDetails(quickRes)}`);
      showToast("Compiler error — Hinglish fix + Offline Quick Check ready!");
      return;
    }
    const built = buildWokwiDiagram(bp, { sensorMode });
    state.testLab.circuit = built;
    state.testLab.lastRun = { built, compiled };
    updateWokwiOutputMeta();
    const info = $("wokwi-compile-info");
    if (info) {
      info.innerHTML = `<span class="tl-check">✅ Asli Compile Pass</span>
        <span>Flash ${escapeHtml(compiled.flash || "OK")} bytes</span>
        <span>RAM ${escapeHtml(compiled.ram || "OK")} bytes</span>
        <span>🔌 ${built.meta.partCount} parts · ${built.meta.wireCount} wires</span>
        <span>🎯 ${escapeHtml(modeLabel)}</span>`;
    }
    renderWokwiNotice("");
    await pushToWokwi(built, compiled);
    persist();
    showToast(sensorMode === "trigger" ? "⚡ Alert Test — asli circuit me dekho!" : "✅ Asli Circuit + Code Run ho gaya!");
  } finally {
    state.testLab.compiling = false;
  }
}

function runTestLab(codeOverride = null) {
  // Offline Quick Check: fast local sanity check when internet/compiler is unavailable.
  const thread = getActiveThread();
  const bp = thread?.blueprint;
  if (!bp) return;
  ensureTestLabForBlueprint(bp);
  const code = codeOverride === null ? String(state.testLab.code || bp.code || "") : String(codeOverride);
  state.testLab.code = code;
  bp.code = code;
  const pinMap = derivePinMap(bp);
  const result = runVirtualSketch(code, {
    blueprint: bp,
    pinMap,
    sensorValue: state.testLab.sensor,
    sensorThreshold: bp.simulator.threshold,
    guardOk: state.testLab.guard,
  });
  state.testLab.result = result;
  syncTestLabToSimAndStage(bp, result);
  persist();
  if (state.activeTab === "testlab" && $("wokwi-result")) {
    renderWokwiNotice(renderQuickCheckDetails(result));
  } else {
    renderWorkbench();
  }
  showToast(result.passed ? "✅ Offline Quick Check Passed!" : result.ok ? "⚠️ Quick Check — warnings dekho" : "❌ Code error — Hinglish tip dekho");
}

function renderQuickCheckDetails(r) {
  if (!r) return "";
  return `<div class="card tl-idle" style="margin-top:8px">
    <div class="tl-wiring-head"><span>⚡ Offline Quick Check (Internet na ho to bhi kaam karega)</span>
      <span class="tl-badge ${r.passed ? "pass" : r.ok ? "warn" : "err"}" style="padding:3px 8px;font-size:11px">${escapeHtml(r.badge)}</span></div>
    ${r.errors.map((e) => `<div class="tl-issue err" style="margin-top:6px"><strong>Line ${escapeHtml(e.line)}: ${escapeHtml(e.title)}</strong><div>${escapeHtml(e.tip)}</div></div>`).join("")}
    ${r.serial.length ? `<div class="serial-log tl-serial" style="margin-top:6px">${r.serial.slice(-14).map((l) => escapeHtml(l)).join("<br/>")}</div>` : ""}
    ${r.vivaQuestions.length ? `<div style="margin-top:6px">${r.vivaQuestions.map((q, i) => `<details class="tl-viva"><summary>Q${i + 1}. ${escapeHtml(q.question)}</summary><div class="muted-note" style="margin:5px 0 0">A: ${escapeHtml(q.answer)}</div></details>`).join("")}</div>` : ""}
  </div>`;
}

function loadCodeIntoTestLab(code, { toast = true } = {}) {
  const thread = getActiveThread();
  if (!thread) return;
  if (!thread.blueprint) {
    thread.blueprint = buildCustomBlueprint(thread.title);
    syncSimToBlueprint(thread.blueprint);
  }
  const bp = thread.blueprint;
  ensureTestLabForBlueprint(bp);
  state.workbenchOpen = true;
  state.activeTab = "testlab";
  state.testLab.code = String(code || "");
  state.testLab.originalCode = state.testLab.code;
  renderWorkbench();
  runRealCircuit();
  const body = $("wb-body");
  if (body) body.scrollTop = 0;
  if (toast) showToast("Code Asli Circuit Lab me load hua — real compiler chal raha hai! 🔌");
}

function renderTestLabTab(bp) {
  ensureTestLabForBlueprint(bp);
  const tl = state.testLab;
  const built = tl.circuit;
  const profile = resolveBoardProfile(bp);
  const r = tl.result;

  if (!profile || !built) {
    return `
      <div class="tl-hero">
        <div>
          <div class="tl-title">💻 Software Project — Circuit Nahi</div>
          <div class="tl-sub">Ye pure web/security project hai. Iska asli test Safety Score aur API flow me hota hai.</div>
        </div>
        <span class="badge blue">JS / EDGE</span>
      </div>
      <div style="display:flex;gap:7px;flex-wrap:wrap">
        <button type="button" class="pill-btn accent" id="btn-tl-open-safety">🛡 Safety Score Dekho</button>
        <button type="button" class="pill-btn" id="btn-tl-open-brief">📄 Viva / PDF</button>
      </div>
      <div class="md-code-wrap tl-editor-wrap" style="margin:0">
        <div class="md-code-head"><span>✏️ Code (Cloudflare Function)</span><span>Auto-save</span></div>
        <textarea id="testlab-code" class="tl-editor" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" rows="12">${escapeHtml(tl.code || bp.code || "")}</textarea>
      </div>`;
  }

  const sc = built.meta.sensorControl;
  const isAlert = tl.sensorMode === "trigger";
  const quickHtml = renderQuickCheckDetails(r);
  const initialSerial = (tl.serialLines || []).slice(-40);

  return `
    <div class="tl-hero">
      <div>
        <div class="tl-title">🔌 Asli Circuit Lab</div>
        <div class="tl-sub">3 easy steps: <strong>1️⃣ Run</strong> → <strong>2️⃣ Circuit me badlo</strong> → <strong>3️⃣ Neeche Output samjho</strong>. Asli ${escapeHtml(profile.label)}, asli wires!</div>
      </div>
      <span class="badge blue" id="wokwi-status-badge">⏳ Load ho raha hai</span>
    </div>

    <div class="wokwi-toolbar">
      <button type="button" class="pill-btn accent tl-run-btn" id="btn-tl-run">▶ Asli Circuit Run karo</button>
      ${sc ? `<button type="button" class="pill-btn ${isAlert ? "warn-btn" : ""}" id="btn-wokwi-trigger">⚡ ${isAlert ? "Normal Haal" : "Alert Test (1-Tap)"}</button>` : ""}
    </div>

    <div class="wokwi-shell">
      <div class="wokwi-frame-bar">
        <div class="wokwi-brand"><span class="wokwi-brand-mark">⚡</span><strong>Asli Circuit</strong><small>Real Parts &amp; Wiring</small></div>
        <div class="wokwi-frame-actions">
          <button type="button" class="wokwi-icon-btn ${tl.locked ? "" : "wokwi-unlocked"}" id="btn-wokwi-lock" title="Lock karo taaki galati se circuit na hile">${tl.locked ? "🔒 Locked" : "🔓 Unlocked"}</button>
        </div>
      </div>
      <div class="wokwi-frame-wrap">
        <iframe id="wokwi-frame" src="${WOKWI_EMBED_URL}" title="Asli Circuit Simulator" allow="serial; usb; fullscreen" loading="eager"></iframe>
        <div class="wokwi-lock-overlay ${tl.locked ? "" : "hidden"}" id="wokwi-lock-overlay">
          <div class="wokwi-lock-pill">🔒 Circuit Locked hai <span>— galati se kuch hilega nahi</span> <button type="button" id="btn-wokwi-unlock-inline">🔓 Unlock karo</button></div>
        </div>
      </div>
      <div class="wokwi-frame-note">${escapeHtml(sc ? built.meta.hint : "Isi circuit me LED jalegi, Servo ghoomegi, button dabao — sab asli wiring se connected hai.")}</div>
    </div>

    <div id="wokwi-result"></div>

    <div class="card wokwi-output-card">
      <div class="card-title"><span>⬇ Circuit ka Asli Output — Seedha Samjho</span>
        <button type="button" class="pill-btn" id="btn-wokwi-clear-serial" style="padding:3px 8px;font-size:11px">Clear</button>
      </div>
      <div class="wokwi-output-meta" id="wokwi-output-meta"></div>
      <div class="out-explain" id="wokwi-explain"></div>
      <details class="out-raw-details">
        <summary id="wokwi-serial-count">🖥 Asli Serial Lines (${initialSerial.length || 0}) dekho</summary>
        <div class="serial-log tl-serial out-serial" id="wokwi-serial"></div>
      </details>
    </div>

    <details class="card wokwi-more-card">
      <summary style="cursor:pointer;font-weight:700;font-size:13px">⚙️ Code badlo, Files &amp; Extra Options</summary>
      <div class="wokwi-compile-info" id="wokwi-compile-info">
        <span>Ready — ▶ Run karo to asli firmware compile hoga</span>
      </div>
      <div class="md-code-wrap tl-editor-wrap" style="margin:8px 0">
        <div class="md-code-head"><span>✏️ Editable Sketch (setup / loop)</span><span>Badlo → ▶ Run karo</span></div>
        <textarea id="testlab-code" class="tl-editor" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" rows="12">${escapeHtml(tl.code || bp.code || "")}</textarea>
        <div style="display:flex;gap:7px;flex-wrap:wrap;padding:8px 10px">
          <button type="button" class="pill-btn accent" id="btn-tl-run-2">▶ Is Code ko Run karo</button>
          <button type="button" class="pill-btn" id="btn-tl-reset">↺ Original Code</button>
          <button type="button" class="pill-btn" id="btn-wokwi-quick">⚡ Offline Quick Check</button>
        </div>
      </div>
      <div style="display:flex;gap:7px;flex-wrap:wrap">
        <button type="button" class="pill-btn" id="btn-wokwi-dl-diagram">⬇ diagram.json (Wiring)</button>
        <button type="button" class="pill-btn" id="btn-tl-dl-code">⬇ sketch.ino (Code)</button>
        <button type="button" class="pill-btn" id="btn-tl-copy-code">📋 Code Copy</button>
        <button type="button" class="pill-btn" id="btn-wokwi-open-site">↗ Asli Simulator Kholo</button>
        ${sc ? `<button type="button" class="pill-btn" id="btn-tl-open-sim">🎬 Cartoon Live Sim</button>` : ""}
        <button type="button" class="pill-btn" id="btn-tl-open-brief">📄 3-Page PDF &amp; Viva</button>
        <button type="button" class="pill-btn" id="btn-tl-open-safety">🛡 Safety Score</button>
      </div>
      ${quickHtml}
      ${r?.autoFix ? `<div class="card success" style="margin-top:8px"><div class="card-title">✨ Quick Check Auto-Fix</div>
        <ul class="list-clean">${r.autoFix.changes.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
        <button type="button" class="pill-btn accent" id="btn-tl-autofix">✨ Auto-Fix Code (1 Tap)</button>
      </div>` : ""}
    </details>`;
}

function stopStageLoop() {
  if (state.stageRaf) {
    cancelAnimationFrame(state.stageRaf);
    state.stageRaf = 0;
  }
}

function startStageLoop(bp) {
  stopStageLoop();
  const canvas = $("sim-stage-canvas");
  if (!canvas || !bp || !state.workbenchOpen || state.activeTab !== "sim") return;
  const scene = detectSimScene(bp);
  if (!state.stageState || state.stageState.scene !== scene) {
    state.stageState = createInitialStageState(scene);
  }
  const tick = () => {
    if (!state.workbenchOpen || state.activeTab !== "sim") { stopStageLoop(); return; }
    const activeBp = getActiveThread()?.blueprint;
    const c = $("sim-stage-canvas");
    if (!c || !activeBp) { stopStageLoop(); return; }
    drawSimStage(c, state.stageState, activeBp.simulator || {}, state.sim.value, state.sim.secondaryOk, activeBp);
    state.stageRaf = requestAnimationFrame(tick);
  };
  state.stageRaf = requestAnimationFrame(tick);
}

function renderWorkbench() {
  const thread = getActiveThread();
  const bp = thread.blueprint;
  const pane = $("workbench-pane");
  if (!state.workbenchOpen || !bp) {
    stopStageLoop();
    pane.classList.add("hidden");
    return;
  }
  if (state.activeTab !== "sim") stopStageLoop();
  pane.classList.remove("hidden");
  $("wb-title").textContent = bp.title;
  $("wb-sub").textContent = `${bp.difficulty} · ${bp.estimatedTime} · ${bp.logicVoltage || "5V"}`;

  document.querySelectorAll("#wb-tabs .wb-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
  });

  const body = $("wb-body");

  if (state.activeTab === "parts") {
    const bom = calculateBom(bp, state.ownedPartIds);
    const overBudget = bom.missingToBuyInr > state.budgetLimit;
    body.innerHTML = `
      <div class="bom-stats">
        <div class="stat-box"><div class="stat-val">₹${bom.totalCoreInr}</div><div class="stat-lbl">Core Total</div></div>
        <div class="stat-box"><div class="stat-val emerald">₹${bom.ownedSavingsInr}</div><div class="stat-lbl">You Save</div></div>
        <div class="stat-box"><div class="stat-val rose">₹${bom.missingToBuyInr}</div><div class="stat-lbl">To Buy (${bom.missingCount})</div></div>
      </div>
      <div class="card" style="padding:10px 12px">
        <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;margin-bottom:4px">
          <span>💸 My Budget Slider</span>
          <span id="wb-budget-label" style="color:${overBudget ? "#f43f5e" : "var(--emerald)"}">₹${state.budgetLimit} ${overBudget ? "(Over!)" : "(Fits ✓)"}</span>
        </div>
        <input type="range" class="sim-slider" id="wb-budget-slider" data-missing="${bom.missingToBuyInr}" min="200" max="2500" step="50" value="${state.budgetLimit}" />
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
          <span style="font-size:11px;color:var(--text-soft);margin:auto 0">Switch Board:</span>
          <button type="button" class="pill-btn" data-convert-mcu="arduino-uno">Arduino</button>
          <button type="button" class="pill-btn" data-convert-mcu="esp32">ESP32</button>
          <button type="button" class="pill-btn" data-convert-mcu="raspberry-pi">Pi Pico</button>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="pill-btn flex-1" id="btn-copy-shoplist">📋 WhatsApp Shop List</button>
        <button type="button" class="pill-btn" id="btn-wb-kit">Edit Kit</button>
      </div>
      ${bom.missingCount > 0 ? `<details class="card buy-missing-box">
        <summary style="cursor:pointer;font-weight:700;font-size:12.5px">🛒 Buy Missing Parts (${bom.missingCount} · ~₹${bom.missingToBuyInr})</summary>
        <div class="buy-missing-list">
          ${bom.rows.filter((r) => r.category !== "addon" && !r.owned).map((r) => {
            const lk = getIndiaBuyLinks(r.name);
            return `<div class="buy-missing-row">
              <span class="buy-missing-name">${escapeHtml(r.name)} <small>~₹${r.costInr}</small></span>
              <span class="buy-links" style="margin-top:0">
                <a class="buy-link" href="${lk.robu}" target="_blank" rel="noopener noreferrer">Robu</a>
                <a class="buy-link" href="${lk.amazon}" target="_blank" rel="noopener noreferrer">Amazon</a>
                <a class="buy-link" href="${lk.flipkart}" target="_blank" rel="noopener noreferrer">Flipkart</a>
              </span>
            </div>`;
          }).join("")}
        </div>
      </details>` : ""}
      <div class="card">
        <div class="card-title"><span>Bill of Materials &amp; India Buy Links</span><span class="badge blue">${bom.rows.length} items</span></div>
        ${bom.rows
          .map((r) => {
            const links = getIndiaBuyLinks(r.name);
            return `<div class="part-row">
              ${componentVisual(r.name, r.category)}
              <div style="min-width:0">
                <div class="part-name">${escapeHtml(r.name)} ×${escapeHtml(r.qty)}</div>
                <div class="part-purpose">${escapeHtml(r.purpose)}</div>
                <div class="buy-links">
                  <a class="buy-link" href="${links.robu}" target="_blank" rel="noopener">Robu ↗</a>
                  <a class="buy-link" href="${links.amazon}" target="_blank" rel="noopener">Amazon ↗</a>
                  <a class="buy-link" href="${links.flipkart}" target="_blank" rel="noopener">Flipkart ↗</a>
                </div>
              </div>
              <div class="part-right">
                <span class="badge ${r.category === "addon" ? "blue" : r.owned ? "ok" : "miss"}">${r.category === "addon" ? "ADD-ON" : r.owned ? "OWNED" : "MISSING"}</span>
                <span class="part-cost">₹${escapeHtml(r.costInr)}</span>
              </div>
            </div>`;
          })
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
    const wires = bp.wiring || [];
    const stepOn = state.wireStepIdx >= 0 && state.wireStepIdx < wires.length;
    const activeWire = stepOn ? wires[state.wireStepIdx] : null;
    const hlId = activeWire ? (activeWire.from || state.highlightModId) : state.highlightModId;
    const svg = buildSchematicSvg(bp, hlId);
    body.innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="pill-btn accent" id="btn-wire-step-toggle">${stepOn ? "Exit Step Mode" : "🪜 Step-by-Step Wire Mode"}</button>
        <button type="button" class="pill-btn" id="btn-dl-svg">⬇ SVG</button>
        <button type="button" class="pill-btn" id="btn-dl-png">⬇ 2× PNG</button>
        ${state.highlightModId && !stepOn ? `<button type="button" class="pill-btn" id="btn-clear-hl">Reset</button>` : ""}
      </div>
      ${stepOn ? `<div class="wire-step-card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>Wire Step ${state.wireStepIdx + 1} of ${wires.length}</strong>
          <span class="wire-dot" style="background:${WIRE_COLORS[activeWire.color] || "#2563eb"}"></span>
        </div>
        <div style="font-size:13.5px">Connect <strong>${escapeHtml(activeWire.color)}</strong> wire: <code>${escapeHtml(activeWire.fromPin)}</code> → <code>${escapeHtml(activeWire.toPin)}</code></div>
        ${activeWire.note ? `<div class="muted-note" style="margin:0;font-size:11.5px">Tip: ${escapeHtml(activeWire.note)}</div>` : ""}
        <div style="display:flex;gap:8px">
          <button type="button" class="pill-btn" id="btn-wire-prev" ${state.wireStepIdx === 0 ? "disabled" : ""}>← Prev</button>
          <button type="button" class="btn-primary" id="btn-wire-next">${state.wireStepIdx === wires.length - 1 ? "Done ✓" : "Next Wire →"}</button>
        </div>
      </div>` : ""}
      <div class="diagram-box" id="diagram-box">${svg}</div>
      <div class="card">
        <div class="card-title">Pin-to-Pin Wiring Table</div>
        <table class="wire-table">
          <thead><tr><th>From</th><th>To</th><th>Wire</th><th>Note</th></tr></thead>
          <tbody>
            ${wires
              .map(
                (w, i) => `<tr style="${stepOn && i === state.wireStepIdx ? "background:var(--accent-soft);font-weight:700" : ""}">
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
    bp.simulator = ensureSimulator(bp);
    if (state.sim.bpId !== bp.id) syncSimToBlueprint(bp);
    const sim = bp.simulator;
    const scene = detectSimScene(bp);
    if (!state.stageState || state.stageState.scene !== scene) {
      state.stageState = createInitialStageState(scene);
    }
    const controls = getSceneControls(scene);
    const ev = evaluateSimState(sim, state.sim.value, state.sim.secondaryOk, bp.id);
    const ctrlBtnHtml = controls.buttons.length
      ? `<div class="card stage-ctrl-card">
          <div class="card-title" style="margin-bottom:6px"><span>${escapeHtml(controls.label)}</span><span class="badge blue">${escapeHtml(scene.toUpperCase())}</span></div>
          <div class="stage-ctrl-grid">
            ${controls.buttons.map((b) => {
              let isOn = false;
              if (b.id === "toggleDrive") isOn = state.stageState.driving;
              else if (b.id === "toggleDemo") isOn = state.stageState.autoDemo;
              else if (b.id === "toggleLid") isOn = state.stageState.lidTargetOpen;
              else if (b.id === "toggleAuto") isOn = state.stageState.autoAvoid;
              else if (b.id === "toggleLights") isOn = state.stageState.lightsOn;
              else if (b.id === "toggleSafety") isOn = state.stageState.safetyLocked;
              else if (b.id === "dayNight") isOn = state.stageState.nightMode;
              else if (b.id === "autoTrack") isOn = state.stageState.autoTrack;
              else if (b.type === "finger") isOn = Boolean(state.stageState.fingers?.[b.idx]);
              return `<button type="button" class="pill-btn stage-btn ${b.type === "fire" ? "fire-btn" : isOn ? "accent" : ""}" data-stage-act="${escapeHtml(b.id)}">${escapeHtml(b.label)}</button>`;
            }).join("")}
            <button type="button" class="pill-btn stage-btn" id="btn-save-storyboard">⬇ Storyboard PNG</button>
          </div>
        </div>`
      : "";
    body.innerHTML = `
      <div class="sim-stage-wrap">
        <canvas id="sim-stage-canvas" class="sim-stage-canvas"></canvas>
      </div>
      ${ctrlBtnHtml}
      <div class="sim-oled" id="sim-oled-box">
        <div class="sim-oled-hdr">0.96" OLED · ${escapeHtml(sim.oledTitle || "SIMULATOR")}</div>
        <div id="sim-oled-lines">${ev.oledLines.map((l) => `<div class="sim-oled-line">${escapeHtml(l)}</div>`).join("")}</div>
      </div>
      <div class="card">
        <div class="card-title"><span>${escapeHtml(sim.sensorLabel)}</span><span class="badge blue" id="sim-val-badge">${state.sim.value}${escapeHtml(sim.unit || "")}</span></div>
        <input type="range" class="sim-slider" id="sim-slider" min="${escapeHtml(sim.min)}" max="${escapeHtml(sim.max)}" value="${escapeHtml(state.sim.value)}" />
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-soft)">
          <span>Min ${escapeHtml(sim.min)}</span><span>Threshold: ${escapeHtml(sim.threshold)}</span><span>Max ${escapeHtml(sim.max)}</span>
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
      <div class="card">
        <div class="card-title"><span>Sensor Calibration Helper</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">
          <button type="button" class="pill-btn" id="btn-cal-low">Set LOW/Dry (${state.calLow ?? "—"})</button>
          <button type="button" class="pill-btn" id="btn-cal-high">Set HIGH/Wet (${state.calHigh ?? "—"})</button>
        </div>
        ${state.calLow !== null && state.calHigh !== null ? `<div class="code-explain-box"><code>${bp.codeLanguage === "python" ? `THRESHOLD = ${Math.round((state.calLow + state.calHigh) / 2)}` : `const int THRESHOLD = ${Math.round((state.calLow + state.calHigh) / 2)};`}</code> — paste this exact number in your code!</div>` : `<div class="muted-note" style="margin:0;font-size:11.5px">Slider ko dry/normal par rakh ke LOW aur wet/alert par rakh ke HIGH dabao.</div>`}
      </div>
      <div class="serial-log" id="serial-log">${state.sim.logs.slice(-6).map((l) => escapeHtml(l)).join("<br/>")}</div>`;
    drawOscilloscope($("sim-canvas"), state.sim.samples, sim);
    startStageLoop(bp);
    return;
  }

  if (state.activeTab === "testlab") {
    if (state.wokwi) { try { state.wokwi.close(); } catch {} state.wokwi = null; }
    body.innerHTML = renderTestLabTab(bp);
    renderWokwiOutput();
    updateWokwiOutputMeta();
    return;
  }

  if (state.activeTab === "safety") {
    const audit = analyzeCircuitSafety(bp);
    const ringColor = audit.score >= 85 ? "#10b981" : audit.score >= 65 ? "#f59e0b" : "#f43f5e";
    const criticalErrors = audit.issues.filter((i) => i.level === "error");
    body.innerHTML = `
      ${criticalErrors.length ? `<div class="burn-guard"><strong>🔥 BURN RISK PIN GUARD (${criticalErrors.length} Critical Issue)</strong><div style="font-size:12px;margin-top:3px">Power ON karne se pehle neeche diye red errors zaroor fix karo warna board/sensor jal sakta hai!</div></div>` : ""}
      <div class="card">
        <div class="score-hero">
          <div class="score-ring" style="background:conic-gradient(${ringColor} ${audit.score * 3.6}deg, var(--border) 0deg)">
            <div style="width:56px;height:56px;border-radius:50%;background:var(--surface);display:grid;place-items:center">${audit.score}</div>
          </div>
          <div>
            <div style="font-size:15px;font-weight:800">Grade ${audit.grade} — ${audit.score >= 85 ? "Exhibition Safe" : "Review Warnings"}</div>
            <div class="muted-note" style="margin:3px 0 0">${audit.isSoftware ? "Web Security & Key-Leak Audit" : `Est. Peak Current: ~${escapeHtml(audit.totalCurrentMa)} mA · Logic: ${escapeHtml(bp.logicVoltage || "5V")}`}</div>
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
    const codeLines = String(bp.code || "").split("\n");
    body.innerHTML = `
      <div class="md-code-wrap" style="margin:0">
        <div class="md-code-head">
          <span>${escapeHtml((bp.codeLanguage || "cpp").toUpperCase())} — Tap any line to learn!</span>
          <div style="display:flex;gap:5px">
            <button type="button" class="md-copy-btn md-test-btn" id="btn-code-testlab">🔌 Real Circuit me Test</button>
            <button type="button" class="md-copy-btn" id="btn-dl-code-file">⬇ File</button>
            <button type="button" class="md-copy-btn" id="btn-copy-bp-code">Copy</button>
          </div>
        </div>
        <pre class="md-pre"><code>${codeLines.map((ln, idx) => `<span class="code-line-interactive" data-explain-line="${idx}">${escapeHtml(ln || " ")}</span>`).join("")}</code></pre>
      </div>
      ${state.explainedLine ? `<div class="code-explain-box"><strong>Line Meaning:</strong> ${escapeHtml(state.explainedLine)}</div>` : ""}
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="pill-btn" id="btn-open-err-fixer">🐞 Paste Error to Fix</button>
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
    const pastProblem = bp.pastProblem || `Pehle "${bp.title}" jaisi problems ko solve karne me manual mehnat, lagatar dhyan, ya mehenge machines lagte the jo students ke liye banana mushkil tha.`;
    const solutionSummary = bp.solutionSummary || bp.projectBrief;
    const keyFeatures = Array.isArray(bp.keyFeatures) && bp.keyFeatures.length
      ? bp.keyFeatures
      : ["Real-time automatic sensing & smart control", "Non-blocking fast microcontroller logic", "Built-in electrical safety & burn-risk guard", "Low-cost modular parts available in India"];
    const benefits = Array.isArray(bp.benefits) && bp.benefits.length
      ? bp.benefits
      : ["Time, bijli & paani ki bachat karta hai", "Human mistake kam karke safety badhata hai", "School exhibition & real-life demo ke liye ready"];
    const pitchScript = bp.pitchScript || `"Hello Sir/Ma'am! Mera project '${bp.title}' hai. Pehle is kaam me manual risk aur time waste hota tha. Maine isko smart sensors aur ${bp.logicVoltage || "5V"} safe circuit se automate kiya hai — aaiye main aapko Live Demo dikhata hoon!"`;

    body.innerHTML = `
      <div style="display:flex;gap:7px;flex-wrap:wrap">
        <button type="button" class="pill-btn accent" id="btn-wb-real-pdf">${icon("fileText", 13)} Real PDF</button>
        <button type="button" class="pill-btn accent" id="btn-wb-poster-png">${icon("download", 13)} Poster PNG</button>
        <button type="button" class="pill-btn" id="btn-wb-viva-judge">${icon("mic", 13)} Viva Judge</button>
        <button type="button" class="pill-btn" id="btn-wb-word">Word DOC</button>
        <button type="button" class="pill-btn" id="btn-wb-speech">1-Min Speech</button>
      </div>
      <div class="card danger"><div class="card-title">1. Problem in the Past (Pehle Kya Dikkat Thi?)</div><p class="muted-note" style="margin:0">${escapeHtml(pastProblem)}</p></div>
      <div class="card success"><div class="card-title">2. How This Project Solves It</div><p class="muted-note" style="margin:0">${escapeHtml(solutionSummary)}</p></div>
      <div class="card"><div class="card-title">3. Main Features (Point-Wise)</div><ul class="list-clean">${keyFeatures.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul></div>
      <div class="card"><div class="card-title">4. Benefits &amp; Why It Matters</div><ul class="list-clean">${benefits.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul></div>
      <div class="card"><div class="card-title">5. Where It Can Be Used (Real-Life Uses)</div><ul class="list-clean">${(bp.realLifeUses || []).map((u) => `<li>${escapeHtml(u)}</li>`).join("")}</ul></div>
      <div class="card" style="border-left:3px solid var(--accent)"><div class="card-title">6. How to Explain to Judges (Ready Pitch)</div><p class="muted-note" style="margin:0">${escapeHtml(pitchScript)}</p></div>
      <div class="card"><div class="card-title">7. Top Viva / Exhibition Q&amp;A</div>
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
        <div class="card-title">Live AI Status</div>
        <div style="font-size:12.5px">
          ${h.configured
            ? `✅ <strong>AI Ready!</strong> Auto-language active — jis language me likhoge usi me jawab milega.`
            : `🟡 Running in offline mode — Built-in Engineering Engine handles diagrams, Live Sim &amp; PDF instantly.`}
        </div>
      </div>
      <div class="field-group">
        <label class="field-label" for="pref-depth">Answer Detail Level</label>
        <select id="pref-depth" class="field-select">
          <option value="quick" ${state.prefs.depth === "quick" ? "selected" : ""}>Quick (Short &amp; crisp bullets)</option>
          <option value="smart" ${(state.prefs.depth || "smart") === "smart" ? "selected" : ""}>Smart (Satisfying, complete &amp; balanced)</option>
          <option value="detailed" ${state.prefs.depth === "detailed" ? "selected" : ""}>Full Detail (Deep masterclass explanation)</option>
        </select>
      </div>
      <div class="field-group">
        <label class="field-label" for="pref-theme">Workbench Theme</label>
        <select id="pref-theme" class="field-select">
          <option value="light" ${state.prefs.theme === "light" ? "selected" : ""}>Lab Paper (Light)</option>
          <option value="dark" ${state.prefs.theme === "dark" ? "selected" : ""}>Midnight Bench (Dark)</option>
        </select>
      </div>
      <div class="card danger" style="margin-top:14px">
        <div class="card-title">Privacy &amp; Data</div>
        <p class="muted-note" style="margin:0 0 8px;font-size:12px"><a href="/privacy.html" target="_blank" rel="noopener">Privacy Policy</a> · <a href="/terms.html" target="_blank" rel="noopener">Terms &amp; Community Rules</a></p>
        <button type="button" class="pill-btn" id="btn-delete-all-data" style="color:#be123c;border-color:#fda4af">🗑 Delete All My Data</button>
      </div>`;
    return;
  }

  // Gmail Login Tab
  const h = state.cloudHealth;
  if (state.authUser) {
    el.innerHTML = `
      <div class="card success" style="margin-bottom:12px">
        <div class="account-left">
          ${state.authUser.picture ? `<img src="${escapeHtml(state.authUser.picture)}" class="account-avatar" style="width:40px;height:40px" alt="" referrerpolicy="no-referrer" />` : ""}
          <div>
            <div style="font-size:14px;font-weight:800">${escapeHtml(state.authUser.name)}</div>
            <div class="muted-note" style="margin:2px 0 0">${escapeHtml(state.authUser.email)}</div>
          </div>
        </div>
      </div>
      <div class="card" style="margin-bottom:12px">
        <div class="card-title">Saved History</div>
        <p class="muted-note" style="margin:0">
          ${h.syncConfigured
            ? `✅ Tumhari saari chat &amp; project history is Gmail account se safe saved hai! Kabhi bhi doosre phone/browser me same Gmail se login karoge to sab wapas mil jayega.`
            : `Logged in! Abhi history is phone ke browser me save hai.`}
        </p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${h.syncConfigured ? `<button type="button" class="btn-primary" id="btn-sync-now">Save History Now</button>` : ""}
        <button type="button" class="pill-btn" id="btn-google-logout">Logout</button>
      </div>`;
    return;
  }
  if (h.authConfigured && h.googleClientId) {
    el.innerHTML = `
      <p class="muted-note">Apne <strong>Gmail account se login</strong> karo — tumhari saari project history, Lab Kit aur progress future ke liye safe rahegi!</p>
      <div class="google-btn-wrap" id="google-signin-container"><span class="muted-note">Loading Google Login…</span></div>
      <p class="muted-note" style="font-size:11.5px;text-align:center;margin-top:8px">Sirf naam, Gmail aur photo use hota hai — koi password kabhi save nahi hota.</p>`;
    renderGoogleButton($("google-signin-container"), h.googleClientId, async (credential) => {
      try {
        const user = await signInWithGoogleCredential(credential);
        state.authUser = user;
        showToast(`Welcome, ${user.name}! History safe hai ✓`);
        renderAccountSlot();
        renderSettingsModal();
        await syncAfterLogin();
      } catch (err) {
        showToast(err.message || "Gmail login failed.");
      }
    });
    return;
  }
  el.innerHTML = `<div class="card warning"><p class="muted-note" style="margin:0">Gmail login abhi temporarily unavailable hai — aapke projects is phone ke browser me safe saved hain.</p></div>`;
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
  renderAccountSlot();
  renderPinnedBar();
  renderThreads();
  renderChat();
  renderWorkbench();
}

/**
 * AI dwara naya/different blueprint propose karne pe purane kaam ko delete na karne ki
 * permission le lo. Student ko 3 options: Naya project | Purane mein feature add | Cancel.
 * Resolves "new" | "add" | "cancel".
 */
async function confirmProjectChange(newBp, currentThread) {
  return new Promise((resolve) => {
    const old = $("project-change-dialog");
    if (old) old.remove();
    const dlg = document.createElement("div");
    dlg.id = "project-change-dialog";
    dlg.className = "project-change-dialog";
    dlg.innerHTML = `
      <div class="project-change-backdrop"></div>
      <div class="project-change-card">
        <div class="project-change-header">
          <div class="project-change-title">🆕 AI ne naya project blueprint taiyaar kiya hai</div>
          <div class="project-change-title-big" style="font-size:15px;font-weight:700;color:var(--accent);margin-bottom:6px">${escapeHtml(newBp.title)}</div>
          <div class="project-change-sub">Purane project ka code, wiring aur test result safe rahega. Kya karna hai?</div>
        </div>
        <div class="project-change-body">
          <p><strong>1. Naya project shuru karo</strong> — purana thread save rahega, naya blueprint load hoga.</p>
          <p><strong>2. Purane project mein feature add karo</strong> — purana project hi rakhenge, AI se feature ki baat jari rakhenge.</p>
          <p><strong>3. Abhi nahi</strong> — AI ka ye blueprint discard kar denge, purana project barqarar rahega.</p>
        </div>
        <div class="project-change-footer">
          <button type="button" class="project-change-btn project-change-btn-cancel" data-action="cancel">Abhi nahi</button>
          <button type="button" class="project-change-btn project-change-btn-add" data-action="add">Purane mein feature add karo</button>
          <button type="button" class="project-change-btn project-change-btn-new" data-action="new">Naya project shuru karo</button>
        </div>
      </div>
    `;
    document.body.appendChild(dlg);
    const onAction = (action) => {
      dlg.remove();
      resolve(action);
    };
    dlg.querySelectorAll("[data-action]").forEach((btn) => btn.addEventListener("click", () => onAction(btn.dataset.action)));
    dlg.querySelector(".project-change-backdrop").addEventListener("click", () => onAction("cancel"));
  });
}

async function handleSend(overrideText = null) {
  const input = $("composer-input");
  const text = (overrideText ?? input.value).trim();
  const attachments = overrideText === null ? [...state.pendingAttachments] : [];
  if ((!text && attachments.length === 0) || state.busy) return;

  const thread = getActiveThread();
  const targetThreadId = thread.id;
  // Auto-detect user's language directly from what they typed!
  if (text) {
    state.prefs.language = detectUserLanguage(text);
  }
  const displayTitle = text || (attachments[0]?.name ? `📎 ${attachments[0].name}` : "New Project Idea");
  thread.messages.push({
    id: `m_${Date.now()}_u`,
    role: "user",
    content: text,
    attachments: attachments.length ? attachments.map(({ name, kind, size, previewUrl }) => ({ name, kind, size, previewUrl })) : undefined,
    timestamp: Date.now(),
  });
  if (thread.title === "New Project Idea") thread.title = displayTitle.slice(0, 42);
  thread.updatedAt = Date.now();
  if (overrideText === null) {
    input.value = "";
    input.style.height = "auto";
    state.pendingAttachments = [];
    renderAttachments();
    $("btn-send").disabled = true;
  }
  state.busy = true;
  state.streamAbort = new AbortController();
  $("btn-stop")?.classList.remove("hidden");
  $("btn-send")?.classList.add("hidden");
  persist();
  renderAll();

  let streamRaf = 0;
  let pendingPartial = null;
  let pendingSyncing = false;
  const flushStreamUi = () => {
    streamRaf = 0;
    if (state.activeThreadId !== targetThreadId) return;
    const bubble = $("live-stream-bubble");
    if (!bubble || pendingPartial === null) return;
    const scroller = $("chat-scroll");
    const nearBottom = !scroller || (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 140);
    bubble.classList.add("streaming-bubble");
    bubble.innerHTML = renderMarkdown(pendingPartial) + (pendingSyncing ? `<div class="stream-sync-note">Updating diagram &amp; Live Sim…</div>` : "");
    if (scroller && nearBottom) scroller.scrollTop = scroller.scrollHeight;
  };

  const prof = window.__jlCommunity?.getProfile?.();
  const res = await sendMentorMessage({
    settings: {
      ...state.prefs,
      byokKey: state.byokKey,
      accessCode: state.accessCode,
      userMeta: {
        userId: prof?.userId || "anon",
        visitorId: getVisitorId(),
        name: prof?.name || state.authUser?.name || "Guest",
        city: prof?.city || "",
        language: state.prefs.language,
        activeProject: thread.blueprint?.title || "",
      },
    },
    cloudHealth: state.cloudHealth,
    thread,
    userMessage: text,
    attachments,
    ownedPartIds: state.ownedPartIds,
    signal: state.streamAbort.signal,
    onChunk: (partial, isSyncingBlueprint = false) => {
      // The server already sends cumulative visible text. Render that text directly;
      // a second client-side typewriter used to lag behind and cause an abrupt jump
      // from half a reply to the complete reply when streaming ended.
      pendingPartial = partial;
      pendingSyncing = isSyncingBlueprint;
      if (!streamRaf) streamRaf = requestAnimationFrame(flushStreamUi);
    },
  });
  if (streamRaf) { cancelAnimationFrame(streamRaf); streamRaf = 0; }

  // Always write back to the original thread ONLY if it still exists
  const targetThread = state.threads.find((t) => t.id === targetThreadId);
  if (targetThread && !res.aborted) {
    targetThread.messages.push({
      id: `m_${Date.now()}_a`,
      role: "assistant",
      content: res.reply,
      suggestions: Array.isArray(res.suggestions) && res.suggestions.length ? res.suggestions : undefined,
      modeLabel: res.modeLabel,
      timestamp: Date.now(),
    });
    if (res.blueprint) {
      const changed = !targetThread.blueprint || targetThread.blueprint.id !== res.blueprint.id || targetThread.blueprint.title !== res.blueprint.title;
      if (changed && state.activeThreadId === targetThreadId) {
        // Naya blueprint seedha active project banao. Purana thread list mein
        // safe rehta hai, isliye confirmation popup ki zaroorat nahi.
        res.blueprint.simulator = ensureSimulator(res.blueprint);
        targetThread.blueprint = res.blueprint;
        targetThread.title = res.blueprint.title;
        syncSimToBlueprint(res.blueprint);
        resetProjectLocalState();
        showToast("Naya project shuru ho gaya — purana thread safe hai.");
      } else if (changed) {
        // Background/allied thread switch — apply silently (active thread nahi hai)
        res.blueprint.simulator = ensureSimulator(res.blueprint);
        targetThread.blueprint = res.blueprint;
      }
    }
    targetThread.updatedAt = Date.now();
  }
  state.busy = false;
  state.streamAbort = null;
  $("btn-stop")?.classList.add("hidden");
  $("btn-send")?.classList.remove("hidden");
  updateSendButton();
  renderAll();
  // Defer heavy localStorage serialization so touch & UI stay instant!
  setTimeout(() => persist(), 0);
}

function initVoiceInput() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = $("btn-voice");
  if (!SR) return;
  btn.classList.remove("hidden");
  btn.addEventListener("click", () => {
    const rec = new SR();
    rec.lang = state.prefs.language === "hindi" ? "hi-IN" : state.prefs.language === "hinglish" ? "en-IN" : "en-US";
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
  const slashMenu = $("slash-menu");
  const renderSlashMenu = (val) => {
    if (!slashMenu) return;
    if (!val.startsWith("/") || val.includes(" ")) {
      slashMenu.classList.add("hidden");
      return;
    }
    const q = val.toLowerCase();
    const list = SLASH_COMMANDS.filter((c) => c.cmd.startsWith(q) || c.label.toLowerCase().includes(q.slice(1)));
    if (!list.length) { slashMenu.classList.add("hidden"); return; }
    slashMenu.classList.remove("hidden");
    slashMenu.innerHTML = list.map((c) => `<button type="button" class="slash-item" data-slash-cmd="${escapeHtml(c.cmd)}"><span>${c.icon}</span><span class="slash-cmd">${c.cmd}</span><span>${escapeHtml(c.label)}</span><span class="slash-desc">${escapeHtml(c.desc)}</span></button>`).join("");
  };
  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = `${Math.min(120, input.scrollHeight)}px`;
    renderSlashMenu(input.value.trim());
    updateSendButton();
  });
  slashMenu?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-slash-cmd]");
    if (!btn) return;
    const item = SLASH_COMMANDS.find((c) => c.cmd === btn.dataset.slashCmd);
    slashMenu.classList.add("hidden");
    input.value = "";
    input.style.height = "auto";
    updateSendButton();
    if (item?.tool) {
      state.activeTool = item.tool;
      refreshToolsModal();
      $("tools-modal").classList.remove("hidden");
    } else if (item?.prompt) {
      handleSend(item.prompt);
    }
  });
  $("btn-stop")?.addEventListener("click", () => {
    if (state.streamAbort) state.streamAbort.abort();
  });
  $("btn-depth-toggle")?.addEventListener("click", () => {
    const order = ["quick", "smart", "detailed"];
    const next = order[(order.indexOf(state.prefs.depth || "smart") + 1) % order.length];
    state.prefs.depth = next;
    persist();
    applyTheme();
    showToast(`Answer depth: ${next === "quick" ? "Quick" : next === "detailed" ? "Full Detail" : "Smart"}`);
  });
  $("btn-open-tools")?.addEventListener("click", () => {
    state.activeTool = null;
    refreshToolsModal();
    $("tools-modal").classList.remove("hidden");
  });
  $("btn-open-community")?.addEventListener("click", () => {
    if (!window.__jlCommunity?.isProfileComplete()) {
      $("profile-gate-modal")?.classList.remove("hidden");
      return;
    }
    window.__jlCommunity?.open("help");
  });
  $("pinned-bar")?.addEventListener("click", (e) => {
    const row = e.target.closest("[data-jump-pin]");
    if (row) document.getElementById(`msg-${row.dataset.jumpPin}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  });
  input.addEventListener("paste", (e) => {
    const imgs = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith("image/") || f.type === "application/pdf");
    if (imgs.length > 0) {
      e.preventDefault();
      addFiles(imgs);
    }
  });
  $("btn-attach").addEventListener("click", () => $("file-attach-input").click());
  $("file-attach-input").addEventListener("change", (e) => {
    if (e.target.files?.length) addFiles(e.target.files);
    e.target.value = "";
  });
  $("attach-strip").addEventListener("click", (e) => {
    const rm = e.target.closest("[data-rm-att]");
    if (!rm) return;
    state.pendingAttachments.splice(Number(rm.dataset.rmAtt), 1);
    renderAttachments();
    updateSendButton();
  });
  const cbox = $("composer-box");
  cbox.addEventListener("dragover", (e) => { e.preventDefault(); cbox.classList.add("drag-over"); });
  cbox.addEventListener("dragleave", () => cbox.classList.remove("drag-over"));
  cbox.addEventListener("drop", (e) => {
    e.preventDefault();
    cbox.classList.remove("drag-over");
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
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
      if (state.activeThreadId === id) {
        state.activeThreadId = state.threads[0].id;
        resetProjectLocalState();
      }
      persist();
      renderAll();
      return;
    }
    const row = e.target.closest("[data-tid]");
    if (row) {
      state.activeThreadId = row.dataset.tid;
      const t = getActiveThread();
      resetProjectLocalState();
      if (t.blueprint) syncSimToBlueprint(t.blueprint);
      renderAll();
      closeMobileSidebar();
    }
  });

  // Topbar controls (language auto-detects from user's message!)
  $("btn-lang-toggle")?.addEventListener("click", () => {
    const order = ["hinglish", "english", "hindi"];
    state.prefs.language = order[(order.indexOf(state.prefs.language) + 1) % order.length];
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
  $("btn-export-report").addEventListener("click", async () => {
    const bp = getActiveThread().blueprint;
    if (!bp) return;
    showToast("Generating real PDF report…");
    try {
      await downloadRealPdfReport(bp, state.ownedPartIds, state.sim.value, state.testLab.circuit?.diagram);
      showToast("Real PDF downloaded! (.pdf)");
    } catch {
      openPrintableReport(bp, state.ownedPartIds);
      showToast("Opened printable report!");
    }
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
  $("chat-inner").addEventListener("input", (e) => {
    if (e.target.id === "tpl-search-input") {
      state.templateSearch = e.target.value;
      refreshTemplateGrid();
    }
  });
  $("chat-inner").addEventListener("click", (e) => {
    const tplCat = e.target.closest("[data-tpl-cat]");
    if (tplCat) {
      state.templateCategory = tplCat.dataset.tplCat;
      refreshTemplateGrid();
      return;
    }
    if (e.target.closest("#btn-toggle-all-templates")) {
      state.showAllTemplates = !state.showAllTemplates;
      refreshTemplateGrid();
      return;
    }
    const starter = e.target.closest("[data-starter]");
    if (starter) return handleSend(starter.dataset.starter);
    const speakBtn = e.target.closest("[data-speak-msg]");
    if (speakBtn) {
      const m = getActiveThread().messages.find((x) => x.id === speakBtn.dataset.speakMsg);
      if (m) speakText(m.id, m.content);
      return;
    }
    const pinBtn = e.target.closest("[data-pin-msg]");
    if (pinBtn) {
      const m = getActiveThread().messages.find((x) => x.id === pinBtn.dataset.pinMsg);
      if (m) { m.pinned = !m.pinned; persist(); renderPinnedBar(); renderChat(); showToast(m.pinned ? "Message pinned! 📌" : "Unpinned."); }
      return;
    }
    const rateBtn = e.target.closest("[data-rate-msg]");
    if (rateBtn) {
      const m = getActiveThread().messages.find((x) => x.id === rateBtn.dataset.rateMsg);
      if (m) {
        m.rating = rateBtn.dataset.rate;
        persist();
        renderChat();
        showToast(m.rating === "up" ? "Thanks! Glad it helped 👍" : "Noted! I'll keep improving.");
        fetch("/api/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: m.rating === "up" ? "praise" : "bug", message: `Answer rating (${m.rating}): ${(m.content || "").slice(0, 120)}` }),
        }).catch(() => {});
      }
      return;
    }
    const regenBtn = e.target.closest("[data-regen-msg]");
    if (regenBtn && !state.busy) {
      const thread = getActiveThread();
      const idx = thread.messages.findIndex((x) => x.id === regenBtn.dataset.regenMsg);
      if (idx > 0) {
        const prevUserIdx = thread.messages.slice(0, idx).map((m) => m.role).lastIndexOf("user");
        if (prevUserIdx >= 0) {
          const prompt = thread.messages[prevUserIdx].content;
          // Remove old user+assistant pair cleanly so chat doesn't duplicate!
          thread.messages = thread.messages.slice(0, prevUserIdx);
          if (prompt) handleSend(prompt);
        }
      }
      return;
    }
    const editBtn = e.target.closest("[data-edit-msg]");
    if (editBtn && !state.busy) {
      const thread = getActiveThread();
      const idx = thread.messages.findIndex((x) => x.id === editBtn.dataset.editMsg);
      const m = idx >= 0 ? thread.messages[idx] : null;
      if (m?.content) {
        $("composer-input").value = m.content;
        thread.messages = thread.messages.slice(0, idx);
        persist();
        renderAll();
        $("composer-input").focus();
        updateSendButton();
        showToast("Edit your message & press Send!");
      }
      return;
    }
    const tabBtn = e.target.closest("[data-open-tab]");
    if (tabBtn) {
      state.activeTab = tabBtn.dataset.openTab;
      state.workbenchOpen = true;
      renderWorkbench();
      return;
    }
    if (e.target.closest("[data-pdf]")) {
      const bp = getActiveThread().blueprint;
      if (bp) {
        showToast("Generating real PDF report…");
        downloadRealPdfReport(bp, state.ownedPartIds, state.sim.value, state.testLab.circuit?.diagram)
          .then(() => showToast("Real PDF downloaded! (.pdf)"))
          .catch(() => openPrintableReport(bp, state.ownedPartIds));
      }
      return;
    }
    const copyBtn = e.target.closest("[data-copy-code]");
    if (copyBtn) {
      const codeEl = copyBtn.closest(".md-code-wrap")?.querySelector("code");
      if (codeEl) copyText(codeEl.textContent || "", "Code copied!");
      return;
    }
    const testBtn = e.target.closest("[data-test-code]");
    if (testBtn) {
      const codeEl = testBtn.closest(".md-code-wrap")?.querySelector("code");
      if (codeEl) loadCodeIntoTestLab(codeEl.textContent || "");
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
    // ── Asli Circuit Lab actions (Real Wokwi) ──
    if (e.target.closest("#btn-tl-run") || e.target.closest("#btn-tl-run-2")) { await runRealCircuit(); return; }
    if (e.target.closest("#btn-wokwi-trigger")) {
      const next = state.testLab.sensorMode === "trigger" ? "normal" : "trigger";
      await runRealCircuit({ sensorMode: next });
      return;
    }
    if (e.target.closest("#btn-wokwi-lock") || e.target.closest("#btn-wokwi-unlock-inline")) {
      setWokwiLocked(!state.testLab.locked);
      showToast(state.testLab.locked ? "🔒 Circuit Lock ho gaya — ab galati se nahi hilega!" : "🔓 Unlock ho gaya — ab circuit me components dabao!");
      return;
    }
    if (e.target.closest("#btn-wokwi-clear-serial")) {
      clearWokwiSerial();
      showToast("Output clear ho gaya — ▶ Run karo phir se.");
      return;
    }
    if (e.target.closest("#btn-wokwi-quick")) { runTestLab(); return; }
    if (e.target.closest("#btn-wokwi-dl-diagram")) {
      const built = state.testLab.circuit || buildWokwiDiagram(bp);
      if (!built) return;
      const blob = new Blob([built.meta.diagramJson], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${bp.id || "jugaadlab"}-asli-circuit.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast("Asli wiring (diagram.json) download ho gaya! 🔌");
      return;
    }
    if (e.target.closest("#btn-wokwi-open-site")) {
      window.open("https://wokwi.com/", "_blank", "noopener,noreferrer");
      showToast("Asli Simulator khul gaya — asli wiring aur code yahan se download karke paste karo!");
      return;
    }
    if (e.target.closest("#btn-tl-autofix")) {
      ensureTestLabForBlueprint(bp);
      const fix = autoFixSketch(state.testLab.code || bp.code || "", bp);
      if (!fix.changes.length) return showToast("Auto-Fix ke liye koi issue nahi mila!");
      state.testLab.code = fix.code;
      await runRealCircuit();
      showToast("✨ Auto-Fix applied — asli compiler se dobara check kar liya!");
      return;
    }
    if (e.target.closest("#btn-tl-reset")) {
      ensureTestLabForBlueprint(bp);
      state.testLab.code = state.testLab.originalCode || bp.code || "";
      await runRealCircuit({ sensorMode: "normal" });
      return;
    }
    if (e.target.closest("#btn-tl-open-sim")) {
      ensureTestLabForBlueprint(bp);
      const sc = state.testLab.circuit?.meta?.sensorControl;
      if (sc) state.sim.value = state.testLab.sensorMode === "trigger" ? sc.trigger : sc.normal;
      state.sim.secondaryOk = state.testLab.guard;
      state.sim.bpId = bp.id;
      state.activeTab = "sim";
      renderWorkbench();
      showToast("Cartoon Live Sim me wahi sensor haal set kar diya! 🎬");
      return;
    }
    if (e.target.closest("#btn-tl-open-safety")) { state.activeTab = "safety"; renderWorkbench(); return; }
    if (e.target.closest("#btn-tl-copy-code")) return copyText(state.testLab.code || bp.code || "", "Sketch code copied!");
    if (e.target.closest("#btn-tl-dl-code")) {
      const fname = downloadCodeFile(state.testLab.code || bp.code || "", bp.title, bp.codeLanguage);
      showToast(`Downloaded ${fname}!`);
      return;
    }
    if (e.target.closest("#btn-tl-open-brief")) { state.activeTab = "brief"; renderWorkbench(); return; }
    if (e.target.closest("#btn-code-testlab")) {
      state.activeTab = "testlab";
      loadCodeIntoTestLab(bp.code || "", { toast: false });
      return;
    }
    if (e.target.closest("#btn-copy-shoplist")) return copyText(buildShopListText(bp, state.ownedPartIds), "WhatsApp shop list copied!");
    if (e.target.closest("#btn-wb-kit")) { renderKitModal(); $("kit-modal").classList.remove("hidden"); return; }
    if (e.target.closest("#btn-copy-bp-code")) return copyText(bp.code || "", "Source code copied!");
    if (e.target.closest("#btn-dl-code-file")) {
      const fname = downloadCodeFile(bp.code || "", bp.title, bp.codeLanguage);
      showToast(`Downloaded ${fname}!`);
      return;
    }
    const lineEl = e.target.closest("[data-explain-line]");
    if (lineEl) {
      const lines = String(bp.code || "").split("\n");
      state.explainedLine = explainCodeLine(lines[Number(lineEl.dataset.explainLine)] || "", state.prefs.language);
      renderWorkbench();
      return;
    }
    if (e.target.closest("#btn-open-err-fixer")) { state.activeTool = "error"; refreshToolsModal(); $("tools-modal").classList.remove("hidden"); return; }
    if (e.target.closest("#btn-wb-viva-judge")) { state.activeTool = "viva"; refreshToolsModal(); $("tools-modal").classList.remove("hidden"); return; }
    if (e.target.closest("#btn-wb-real-pdf")) {
      showToast("Generating real PDF…");
      try {
        await downloadRealPdfReport(bp, state.ownedPartIds, state.sim.value, state.testLab.circuit?.diagram);
        showToast("Real PDF report downloaded! (.pdf)");
      } catch {
        openPrintableReport(bp, state.ownedPartIds);
      }
      return;
    }
    if (e.target.closest("#btn-wb-poster-png")) {
      showToast("Creating Exhibition Poster PNG…");
      try {
        await downloadProjectPosterPng(bp, state.ownedPartIds, state.sim.value);
        showToast("Poster image downloaded! (.png)");
      } catch {
        openExhibitionPoster(bp, state.ownedPartIds);
      }
      return;
    }
    if (e.target.closest("#btn-wb-poster")) { openExhibitionPoster(bp, state.ownedPartIds); showToast("A3 Poster downloaded!"); return; }
    if (e.target.closest("#btn-wb-word")) { downloadWordReport(bp); showToast("Word Report (.doc) downloaded!"); return; }
    if (e.target.closest("#btn-wb-speech")) return handleSend(`${bp.title} ke liye 1-minute ki catchy science exhibition judge speech likho.`);

    // Interactive animated stage buttons (Car / Glove / Launcher / Door / Solar / Drone)
    const stageBtn = e.target.closest("[data-stage-act]");
    if (stageBtn && state.stageState) {
      const act = stageBtn.dataset.stageAct;
      const st = state.stageState;
      if (act === "toggleDemo") st.autoDemo = !st.autoDemo;
      else if (act === "walkPerson") { st.autoDemo = true; st.demoPhase = 0.02; }
      else if (act === "clapTrigger") { st.autoDemo = false; st.voiceBurst = 28; st.lightsOn = !st.lightsOn; }
      else if (act === "toggleLid") { st.autoDemo = false; st.lidManual = true; st.lidTargetOpen = !st.lidTargetOpen; }
      else if (act === "emptyBin") { st.binFill = 0.08; showToast("Dustbin emptied! (8% full)"); }
      else if (act === "armPick") { st.autoDemo = true; st.t = 0; }
      else if (act === "toggleDrive") st.driving = !st.driving;
      else if (act === "toggleAuto") st.autoAvoid = !st.autoAvoid;
      else if (act === "toggleLights") st.lightsOn = !st.lightsOn;
      else if (act === "steerLeft") st.carTargetY = Math.max(-1, st.carTargetY - 1);
      else if (act === "steerRight") st.carTargetY = Math.min(1, st.carTargetY + 1);
      else if (act === "horn") { st.hornTimer = 20; state.sim.logs.push(`[${new Date().toLocaleTimeString()}] HORN: BEEP!`); }
      else if (act === "palm") st.fingers = [0, 0, 0, 0, 0];
      else if (act === "fist") st.fingers = [1, 1, 1, 1, 1];
      else if (/^f[0-4]$/.test(act)) {
        const idx = Number(act[1]);
        st.fingers[idx] = st.fingers[idx] ? 0 : 1;
      } else if (act === "aimUp") st.aimAngle = Math.min(72, st.aimAngle + 6);
      else if (act === "aimDown") st.aimAngle = Math.max(8, st.aimAngle - 6);
      else if (act === "toggleSafety") st.safetyLocked = !st.safetyLocked;
      else if (act === "reload") st.ammo = 6;
      else if (act === "fire") {
        if (st.safetyLocked) return showToast("Safety Lock ON hai — pehle unlock karo!");
        if (st.ammo <= 0) return showToast("Ammo empty — Reload dabao!");
        st.ammo -= 1;
        const speed = 7.5 + ((state.sim.value - (bp.simulator?.min || 0)) / Math.max(1, (bp.simulator?.max || 100) - (bp.simulator?.min || 0))) * 5.5;
        const rad = -(st.aimAngle * Math.PI) / 180;
        st.projectiles.push({ x: 78 + Math.cos(rad) * 58, y: 172 + Math.sin(rad) * 58, vx: Math.cos(rad) * speed, vy: Math.sin(rad) * speed });
        state.sim.logs.push(`[${new Date().toLocaleTimeString()}] LAUNCH angle=${st.aimAngle}° ammo=${st.ammo}`);
      } else if (act === "scanCard") {
        st.doorTarget = 1; st.doorOk = true; st.doorMsg = "ACCESS GRANTED — Door Open!";
      } else if (act === "scanBad") {
        st.doorTarget = 0; st.doorOk = false; st.doorMsg = "ACCESS DENIED — Wrong RFID!";
      } else if (act === "dayNight") st.nightMode = !st.nightMode;
      else if (act === "autoTrack") st.autoTrack = !st.autoTrack;

      // Toggle active button state in place so canvas animation keeps running at 60fps!
      const allBtns = $("wb-body")?.querySelectorAll("[data-stage-act]") || [];
      allBtns.forEach((btnEl) => {
        const id = btnEl.dataset.stageAct;
        if (btnEl.classList.contains("fire-btn")) return;
        let isOn = false;
        if (id === "toggleDrive") isOn = st.driving;
        else if (id === "toggleDemo") isOn = st.autoDemo;
        else if (id === "toggleLid") isOn = st.lidTargetOpen;
        else if (id === "toggleAuto") isOn = st.autoAvoid;
        else if (id === "toggleLights") isOn = st.lightsOn;
        else if (id === "toggleSafety") isOn = st.safetyLocked;
        else if (id === "dayNight") isOn = st.nightMode;
        else if (id === "autoTrack") isOn = st.autoTrack;
        else if (/^f[0-4]$/.test(id)) isOn = Boolean(st.fingers?.[Number(id[1])]);
        btnEl.classList.toggle("accent", isOn);
      });
      return;
    }
    const convBtn = e.target.closest("[data-convert-mcu]");
    if (convBtn) {
      const thread = getActiveThread();
      thread.blueprint = convertBlueprintBoard(bp, convBtn.dataset.convertMcu);
      thread.title = thread.blueprint.title;
      persist();
      renderAll();
      showToast(`Converted to ${thread.blueprint.title}!`);
      return;
    }
    if (e.target.closest("#btn-wire-step-toggle")) {
      state.wireStepIdx = state.wireStepIdx >= 0 ? -1 : 0;
      renderWorkbench();
      return;
    }
    if (e.target.closest("#btn-wire-prev")) { state.wireStepIdx = Math.max(0, state.wireStepIdx - 1); renderWorkbench(); return; }
    if (e.target.closest("#btn-wire-next")) {
      const max = (bp.wiring || []).length - 1;
      state.wireStepIdx = state.wireStepIdx >= max ? -1 : state.wireStepIdx + 1;
      renderWorkbench();
      return;
    }
    if (e.target.closest("#btn-cal-low")) { state.calLow = state.sim.value; renderWorkbench(); return; }
    if (e.target.closest("#btn-cal-high")) { state.calHigh = state.sim.value; renderWorkbench(); return; }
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
    if (e.target.closest("#btn-save-storyboard")) {
      const sheet = renderStoryboardSheetCanvas(bp, bp.simulator || {}, state.sim.value, state.sim.secondaryOk);
      const a = document.createElement("a");
      const slug = String(bp.title || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 36);
      a.href = sheet.toDataURL("image/png");
      a.download = `${slug}-storyboard.png`;
      a.click();
      showToast("2-Step Illustrated Storyboard PNG saved!");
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
    if (e.target.id === "testlab-code") {
      ensureTestLabForBlueprint(bp);
      state.testLab.code = e.target.value;
      return; // No re-render on keystroke: keeps typing buttery-smooth on mobile
    }
    if (e.target.id === "wb-budget-slider") {
      state.budgetLimit = Number(e.target.value);
      const missing = Number(e.target.dataset.missing || 0);
      const over = missing > state.budgetLimit;
      const lbl = $("wb-budget-label");
      if (lbl) {
        lbl.textContent = `₹${state.budgetLimit} ${over ? "(Over!)" : "(Fits ✓)"}`;
        lbl.style.color = over ? "#f43f5e" : "var(--emerald)";
      }
      return;
    }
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
      const wbBody = $("wb-body");
      const savedScroll = wbBody ? wbBody.scrollTop : 0;
      thread.checkedSteps = thread.checkedSteps || {};
      thread.checkedSteps[e.target.dataset.stepIdx] = e.target.checked;
      persist();
      renderWorkbench();
      if (wbBody) wbBody.scrollTop = savedScroll;
    }
  });

  // Modals
  const openSettings = (tab = "general") => {
    state.settingsTab = tab;
    renderSettingsModal();
    $("settings-modal").classList.remove("hidden");
  };
  $("btn-open-settings").addEventListener("click", () => openSettings("general"));
  $("btn-status-pill").addEventListener("click", () => openSettings("general"));
  $("account-slot").addEventListener("click", (e) => {
    if (e.target.closest("#btn-account-slot")) openSettings("account");
  });
  $("btn-open-kit").addEventListener("click", () => { renderKitModal(); $("kit-modal").classList.remove("hidden"); });

  // PWA Install App prompt
  const installBtn = $("btn-install-app");
  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      const choice = await state.deferredInstallPrompt.userChoice.catch(() => null);
      if (choice?.outcome === "accepted") {
        installBtn.classList.add("hidden");
        showToast("JugaadLab App installed! 📲");
      }
      state.deferredInstallPrompt = null;
    });
  }

  // Feedback / Problem Report Modal
  $("btn-open-feedback").addEventListener("click", () => {
    $("fb-error-count").textContent = String(state.errorLog.length);
    $("feedback-modal").classList.remove("hidden");
  });
  $("fb-type-row").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fb-type]");
    if (!btn) return;
    state.fbType = btn.dataset.fbType;
    document.querySelectorAll("#fb-type-row .fb-type").forEach((b) => b.classList.toggle("active", b === btn));
  });
  $("btn-submit-feedback").addEventListener("click", async () => {
    const msg = $("fb-message").value.trim();
    if (msg.length < 3) { showToast("Thoda likh do ki kya problem ya idea hai!"); return; }
    const submitBtn = $("btn-submit-feedback");
    submitBtn.disabled = true;
    submitBtn.textContent = "Sending…";
    try {
      const payload = {
        type: state.fbType,
        message: msg,
        contact: $("fb-contact").value.trim(),
        pageUrl: window.location.href,
        errors: $("fb-include-errors").checked ? state.errorLog : [],
      };
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Send failed");
      $("fb-message").value = "";
      $("feedback-modal").classList.add("hidden");
      showToast("Shukriya! Feedback mil gaya 🙏");
    } catch {
      showToast("Abhi send nahi hua — internet check karke dubara try karo.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Send Feedback";
    }
  });

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => $(btn.dataset.close).classList.add("hidden"));
  });
  document.querySelectorAll(".modal-backdrop:not(#profile-gate-modal)").forEach((bd) => {
    bd.addEventListener("click", (e) => { if (e.target === bd) bd.classList.add("hidden"); });
  });

  $("settings-tabs").addEventListener("click", (e) => {
    const t = e.target.closest("[data-stab]");
    if (t) { state.settingsTab = t.dataset.stab; renderSettingsModal(); }
  });
  $("settings-content").addEventListener("change", (e) => {
    if (e.target.id === "pref-lang") state.prefs.language = e.target.value;
    if (e.target.id === "pref-depth") state.prefs.depth = e.target.value;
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
  $("settings-content").addEventListener("click", async (e) => {
    const copyVal = e.target.closest("[data-copy-val]");
    if (copyVal) copyText(copyVal.dataset.copyVal, `Copied ${copyVal.dataset.copyVal}!`);
    if (e.target.closest("#btn-sync-now")) { await runCloudPush(false); renderSettingsModal(); }
    if (e.target.closest("#btn-google-logout")) {
      await signOutGoogle();
      state.authUser = null;
      state.syncStatus = "local";
      renderAccountSlot();
      renderSettingsModal();
      showToast("Logged out. Local projects are still safe.");
    }
    if (e.target.closest("#btn-delete-all-data")) {
      await window.__jlCommunity?.deleteMyCommunityData();
      try { localStorage.clear(); sessionStorage.clear(); } catch {}
      state.threads = [newThread()];
      state.activeThreadId = state.threads[0].id;
      state.ownedPartIds = [...DEFAULT_OWNED_PARTS];
      state.workbenchOpen = false;
      resetProjectLocalState();
      $("settings-modal").classList.add("hidden");
      renderAll();
      showToast("All local & Community data deleted.");
      return;
    }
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
      document.querySelectorAll(".modal-backdrop:not(#profile-gate-modal)").forEach((m) => m.classList.add("hidden"));
      window.__jlCommunity?.close();
    }
  });
}

// Check share URL hash on load (supports built-in, AI-generated, custom & converted blueprints + portfolios!)
function loadSharedProjectIfPresent() {
  const portfolio = decodePortfolioShareHash(window.location.hash);
  if (portfolio && portfolio.projects.length > 0) {
    const t = newThread(`${portfolio.name}'s Portfolio`);
    const listMd = portfolio.projects
      .map((p, i) => `${i + 1}. **${p.title}** — \`${p.mcu}\` · _${p.difficulty}_`)
      .join("\n");
    t.messages.push({
      id: `m_port_${Date.now()}`,
      role: "assistant",
      content: `# 🗂 ${portfolio.name}'s STEM Portfolio\n\nYe projects **JugaadLab Studio** mein banaye gaye hain:\n\n${listMd}\n\n> Kisi bhi project ka naam chat me likho to uska poora blueprint, diagram aur code ban jayega!`,
      modeLabel: "Portfolio",
      timestamp: Date.now(),
    });
    state.threads.unshift(t);
    state.activeThreadId = t.id;
    history.replaceState(null, "", window.location.pathname + window.location.search);
    return true;
  }
  const shared = decodeProjectShareHash(window.location.hash);
  if (!shared?.title) return false;
  let bp = null;
  if (Array.isArray(shared.components) && shared.components.length > 0) {
    bp = cloneBlueprint(shared);
  } else if (shared.id && BLUEPRINTS[shared.id]) {
    bp = cloneBlueprint(BLUEPRINTS[shared.id]);
  }
  if (!bp) return false;
  const t = newThread(bp.title);
  t.blueprint = bp;
  t.messages.push({
    id: `m_shared_${Date.now()}`,
    role: "assistant",
    content: `Opened shared project **${bp.title}**! Open any tab in the Workbench to inspect wiring, ₹ BOM, Live Sim, and Safety Score.`,
    modeLabel: "Shared Link",
    timestamp: Date.now(),
  });
  state.threads.unshift(t);
  state.activeThreadId = t.id;
  state.workbenchOpen = true;
  syncSimToBlueprint(bp);
  persist();
  history.replaceState(null, "", window.location.pathname + window.location.search);
  return true;
}

function getVisitorId() {
  try {
    let vid = localStorage.getItem("jl_vid");
    if (!vid) {
      vid = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem("jl_vid", vid);
    }
    return vid;
  } catch {
    return "v_ephemeral";
  }
}

function getDeviceKind() {
  return /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || "") ? "Mobile" : "Desktop";
}

let _analyticsTimer = 0;
let _lastActiveTick = Date.now();
const _pendingFeatures = {};

function trackFeature(name) {
  const k = String(name || "").toLowerCase();
  if (!k) return;
  _pendingFeatures[k] = (_pendingFeatures[k] || 0) + 1;
}

function getTrafficSource() {
  try {
    const saved = sessionStorage.getItem("jl_ref");
    if (saved) return saved;
    const sp = new URLSearchParams(window.location.search);
    let src = sp.get("ref") || sp.get("utm_source") || "";
    if (!src && document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, "");
      if (host && host !== window.location.hostname) src = host;
    }
    if (!src) src = "direct";
    sessionStorage.setItem("jl_ref", src);
    return src;
  } catch {
    return "direct";
  }
}

function drainFeatures() {
  const keys = Object.keys(_pendingFeatures);
  if (!keys.length) return undefined;
  const copy = { ..._pendingFeatures };
  for (const k of keys) delete _pendingFeatures[k];
  return copy;
}

function sendAnalyticsPing(event = "heartbeat", deltaSec = 0, useBeacon = false) {
  try {
    if (!/^https?:$/i.test(window.location.protocol)) return;
    const prof = window.__jlCommunity?.getProfile?.();
    const features = drainFeatures();
    const payload = JSON.stringify({
      visitorId: getVisitorId(),
      event,
      deltaSec: Math.max(0, Math.min(180, Math.round(deltaSec))),
      name: prof?.name || state.authUser?.name || "Guest",
      city: prof?.city || "",
      device: getDeviceKind(),
      source: getTrafficSource(),
      ...(features ? { features } : {}),
    });
    if (useBeacon && typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon("/api/analytics/ping", new Blob([payload], { type: "application/json" }));
      return;
    }
    fetch("/api/analytics/ping", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

async function loadPublicConfig() {
  try {
    if (!/^https?:$/i.test(window.location.protocol)) return;
    const res = await fetch("/api/config", { cache: "no-store" });
    if (!res.ok) return;
    const cfg = await res.json();
    const ann = cfg?.announcement;
    const banner = $("broadcast-banner");
    if (banner && ann?.enabled && ann?.text) {
      const dismissedKey = `jl_ann_dismissed_${ann.updatedAt || ann.text.slice(0, 12)}`;
      if (sessionStorage.getItem(dismissedKey) !== "1") {
        $("broadcast-text").textContent = ann.text;
        banner.classList.remove("hidden", "tone-info", "tone-success", "tone-warn");
        banner.classList.add(`tone-${ann.tone || "info"}`);
        const lnk = $("broadcast-link");
        if (lnk && ann.link) { lnk.href = ann.link; lnk.classList.remove("hidden"); }
        else if (lnk) lnk.classList.add("hidden");
        $("broadcast-close")?.addEventListener("click", () => {
          sessionStorage.setItem(dismissedKey, "1");
          banner.classList.add("hidden");
        }, { once: true });
      }
    }
    if (cfg?.features?.maintenanceMode && banner && (!ann?.enabled || !ann?.text)) {
      $("broadcast-text").textContent = "JugaadLab abhi short maintenance par hai — kuch features thodi der ke liye paused hain.";
      banner.classList.remove("hidden", "tone-info", "tone-success");
      banner.classList.add("tone-warn");
      $("broadcast-link")?.classList.add("hidden");
    }
  } catch {}
}

function startAnalyticsLoop() {
  if (_analyticsTimer) return;
  _lastActiveTick = Date.now();
  sendAnalyticsPing("open", 0);
  const flushElapsed = (useBeacon = false) => {
    const now = Date.now();
    const elapsedSec = Math.round((now - _lastActiveTick) / 1000);
    if (elapsedSec >= 15) {
      _lastActiveTick = now;
      sendAnalyticsPing("heartbeat", Math.min(180, elapsedSec), useBeacon);
    }
  };
  _analyticsTimer = setInterval(() => {
    if (!document.hidden) flushElapsed(false);
    else _lastActiveTick = Date.now();
  }, 120000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flushElapsed(true);
    else _lastActiveTick = Date.now();
  });
}

async function boot() {
  window.addEventListener("error", (e) => captureError(e.message || e.error));
  window.addEventListener("unhandledrejection", (e) => captureError(e.reason?.message || e.reason));
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    $("btn-install-app")?.classList.remove("hidden");
  });
  window.addEventListener("appinstalled", () => {
    state.deferredInstallPrompt = null;
    $("btn-install-app")?.classList.add("hidden");
  });
  if ("serviceWorker" in navigator && /^https?:$/i.test(window.location.protocol)) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  loadSharedProjectIfPresent();
  bindEvents();
  bindToolsModalEvents(state, {
    onSelectTool: (id) => { state.activeTool = id; refreshToolsModal(); },
    onSelectProject: (bpId) => {
      if (!BLUEPRINTS[bpId]) return;
      const bp = cloneBlueprint(BLUEPRINTS[bpId]);
      const t = newThread(bp.title);
      t.blueprint = bp;
      t.messages.push({ id: `m_${Date.now()}`, role: "assistant", content: `Opened **${bp.title}**! Check any tab in the Workbench.`, timestamp: Date.now() });
      state.threads.unshift(t);
      state.activeThreadId = t.id;
      state.workbenchOpen = true;
      syncSimToBlueprint(bp);
      persist();
      renderAll();
    },
    onPromptSend: (p) => handleSend(p),
    onToast: showToast,
    onCopy: copyText,
    onUpdate: refreshToolsModal,
    onAttachToChat: async (file, prompt) => {
      await addFiles([file]);
      await handleSend(prompt);
    },
  });
  initVoiceInput();
  setupWokwiBridge();
  const community = createCommunityController({
    getAuthUser: () => state.authUser,
    onToast: showToast,
  });
  window.__jlCommunity = community;
  community.bindEvents();

  // First-time mandatory Maker Profile onboarding gate
  const gateModal = $("profile-gate-modal");
  const gateForm = $("pg-form");
  if (gateForm && gateModal) {
    gateForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("pg-name")?.value.trim() || "";
      const city = $("pg-city")?.value.trim() || "";
      const skills = $("pg-skills")?.value.trim() || "";
      if (name.length < 2 || city.length < 2) {
        showToast("Please apna naam aur city dono daalo!");
        return;
      }
      community.saveOnboardingProfile({ name, city, skills });
      gateModal.classList.add("hidden");
      showToast(`Welcome, ${name}! Ab aap live online ho 🎉`);
      community.open("help");
    });
  }

  // Skip button closes the profile form without going online
  $("pg-skip-btn")?.addEventListener("click", () => {
    gateModal?.classList.add("hidden");
    showToast("Theek hai — jab chaho Community kholo.");
  });

  renderAll();
  startAnalyticsLoop();
  loadPublicConfig();
  // Lightweight delegated feature click tracker (batched into existing heartbeat — 0 extra KV writes!)
  document.addEventListener("click", (e) => {
    const tabBtn = e.target.closest("[data-tab], [data-open-tab]");
    if (tabBtn) trackFeature(tabBtn.dataset.tab || tabBtn.dataset.openTab);
    else if (e.target.closest("#btn-export-report, [data-pdf]")) trackFeature("pdf");
    else if (e.target.closest("#btn-save-storyboard")) trackFeature("storyboard");
    else if (e.target.closest("#btn-open-tools")) trackFeature("tools");
    else if (e.target.closest("#btn-open-community")) trackFeature("community");
  });
  const [health, auth] = await Promise.all([probeCloudHealth(), fetchAuthState()]);
  state.cloudHealth = health;
  if (auth?.authenticated && auth?.user) {
    state.authUser = auth.user;
    if (auth.syncConfigured) state.cloudHealth.syncConfigured = true;
    await syncAfterLogin();
  }
  if (community.isProfileComplete()) community.startPresenceLoop();
  renderStatusPill();
  renderAccountSlot();
}

boot();
