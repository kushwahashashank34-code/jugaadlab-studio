/**
 * JugaadLab Studio — Clean Maker Tools Modal UI
 * Progressive disclosure: keeps main chat super calm while putting every pro tool 1 tap away!
 * Includes: Kit Finder & Search, Error Fixer, Circuit Photo Doctor & Part Scanner,
 * Live Viva Judge, Resistor Reader, Battery Calc, Box Cutout SVG, Idea Generator,
 * A3 Poster / Word Report, Badges & Build Logbook, and Team Share Room.
 */

import { escapeHtml, renderMarkdown } from "../engine/markdown.js";
import {
  RESISTOR_COLORS,
  calcResistorValue,
  calcBatteryRuntime,
  buildEnclosureSvg,
  findProjectsForParts,
  computeBadges,
  parseErrorOffline,
  openExhibitionPoster,
  downloadWordReport,
} from "../engine/tools.js";
import { askAiOnce } from "../engine/ai-client.js";
import { encodeProjectShareUrl } from "../engine/exporter.js";
import { buildWokwiDiagram } from "../engine/wokwi-circuit.js";
import { buildSchematicSvg } from "../engine/diagram.js";
import { analyzeCircuitSafety } from "../engine/validator.js";
import { calculateBom } from "../engine/matcher.js";
import { icon } from "./icons.js";

export const QUIZ_BANK = [
  { q: "ESP32 ke GPIO pins ka safe maximum logic voltage kya hai?", opts: ["5V", "3.3V", "9V", "12V"], ans: 1, exp: "ESP32 3.3V logic par chalta hai — 5V seedha lagane se pin jal sakta hai!" },
  { q: "HC-SR04 Ultrasonic sensor kya measure karta hai?", opts: ["Temperature", "Distance", "Gas ppm", "Light"], ans: 1, exp: "HC-SR04 sound waves bhej kar unke return time se distance (cm) nikalta hai." },
  { q: "Servo motor aur Arduino alag battery se chalate waqt kya zaroori hai?", opts: ["Common GND", "Extra LED", "No resistor", "USB unplug"], ans: 0, exp: "Common GND (dono GND jodna) zaroori hai warna signal reference galat ho jata hai." },
  { q: "Arduino Uno mein `delay(5000)` ka main problem kya hai?", opts: ["Voltage kam karta hai", "Poora board 5s freeze ho jata hai", "Pin jalata hai", "Memory delete karta hai"], ans: 1, exp: "Blocking delay() ke dauran button ya sensor read nahi hota — `millis()` better hai." },
  { q: "LED ke saath 220Ω resistor kyun lagate hain?", opts: ["Blinking ke liye", "Excess current rokne ke liye", "Sound ke liye", "Wi-Fi ke liye"], ans: 1, exp: "Bina resistor LED zyada current kheench kar jal sakti hai." },
  { q: "MQ-2 sensor mainly kya detect karta hai?", opts: ["LPG / Smoke / Gas", "Soil moisture", "Distance", "Angle"], ans: 0, exp: "MQ-2 gas aur smoke leak alarms mein use hota hai." },
  { q: "ESP32 ka kaunsa pin group Wi-Fi ON hone par analog read ke liye safe hai?", opts: ["ADC2", "ADC1 (GPIO32–39)", "TX/RX", "EN"], ans: 1, exp: "Wi-Fi ON hone par ADC2 conflict karta hai; ADC1 (GPIO32–39) reliable hai." },
  { q: "MAX30102 module ko school project mein kya bolna sahi hai?", opts: ["Certified BP Machine", "Educational Heart-Rate/SpO2 demo", "X-Ray scanner", "GPS tracker"], ans: 1, exp: "Ye medical-certified diagnostic device nahi hai — sirf educational demo hai." },
];

export function buildKicadNetlist(bp) {
  if (!bp) return "";
  const modules = Array.isArray(bp.diagramModules) ? bp.diagramModules : [];
  const wiring = Array.isArray(bp.wiring) ? bp.wiring : [];
  const compLines = modules.map(
    (m, i) => `    (comp (ref ${String(m.id || `U${i + 1}`).toUpperCase()}) (value "${String(m.label || "Part").replace(/"/g, "")}") (footprint "JugaadLab:${String(m.role || "module")}"))`
  );
  const netLines = wiring.map(
    (w, i) => `    (net (code ${i + 1}) (name "${String(w.note || `${w.fromPin}_${w.toPin}`).replace(/"/g, "")}")\n      (node (ref ${String(w.from || "U1").toUpperCase()}) (pin "${String(w.fromPin || "1")}")) (node (ref ${String(w.to || "MCU").toUpperCase()}) (pin "${String(w.toPin || "1")}")))`
  );
  return `(export (version D)\n  (design (source "${String(bp.title || "JugaadLab Project").replace(/"/g, "")}"))\n  (components\n${compLines.join("\n")}\n  )\n  (nets\n${netLines.join("\n")}\n  )\n)\n`;
}

export function buildTeacherCsv(threads = [], ownedPartIds = []) {
  const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = ["Project", "Board", "Safety Score", "Grade", "Core Budget INR", "Wires", "Steps Done", "Viva Ready"].map(escCsv).join(",");
  const rows = threads
    .filter((t) => t?.blueprint)
    .map((t) => {
      const bp = t.blueprint;
      const safety = analyzeCircuitSafety(bp);
      const bom = calculateBom(bp, ownedPartIds);
      const totalSteps = (bp.setupSteps || []).length;
      const doneSteps = Object.values(t.checkedSteps || {}).filter(Boolean).length;
      return [
        bp.title,
        bp.mcu || "arduino-uno",
        safety.score,
        safety.grade,
        bom.totalCoreInr,
        (bp.wiring || []).length,
        `${doneSteps}/${totalSteps}`,
        (bp.vivaQA || []).length > 0 ? "Yes" : "No",
      ].map(escCsv).join(",");
    });
  return [header, ...rows].join("\n");
}

export function gradeVivaOffline(answer = "") {
  const txt = String(answer || "").trim().toLowerCase();
  const words = txt.split(/\s+/).filter(Boolean).length;
  let score = 4;
  if (words >= 8) score += 2;
  if (words >= 18) score += 1;
  if (/sensor|arduino|esp32|servo|relay|buzzer|voltage|pin|code|signal|detect|safety|gnd/.test(txt)) score += 2;
  if (/real|home|school|help|save|automatic|safe|problem/.test(txt)) score += 1;
  score = Math.min(10, score);
  const feedback = `**Score: ${score}/10** _(Offline quick check)_\n\n${
    score >= 8
      ? "Bahut badhiya! Tumne technical words aur clear logic dono bataye."
      : "Achha start hai! Apne jawab me **sensor ka naam**, **kaise kaam karta hai**, aur **1 real-life use / safety note** add karo."
  }`;
  return { score, feedback };
}

export function buildPortfolioShareUrl(ownerName, threads = []) {
  const items = threads
    .filter((t) => t?.blueprint)
    .slice(0, 12)
    .map((t) => ({
      t: String(t.blueprint.title || "Project").slice(0, 52),
      m: String(t.blueprint.mcu || "arduino-uno").slice(0, 16),
      d: String(t.blueprint.difficulty || "STEM").slice(0, 18),
    }));
  const payload = { n: String(ownerName || "Student Maker").slice(0, 40), p: items };
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const base = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : "https://jugaadlab.pages.dev/";
  return `${base}#portfolio=${b64}`;
}

export function decodePortfolioShareHash(hash = "") {
  const m = String(hash || "").match(/portfolio=([A-Za-z0-9\-_]+)/);
  if (!m) return null;
  try {
    const pad = "=".repeat((4 - (m[1].length % 4)) % 4);
    const json = decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/") + pad)));
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.p)) return null;
    return {
      name: String(data.n || "Student Maker").slice(0, 40),
      projects: data.p.slice(0, 12).map((x) => ({
        title: String(x?.t || "Project").slice(0, 52),
        mcu: String(x?.m || "arduino-uno").slice(0, 16),
        difficulty: String(x?.d || "STEM").slice(0, 18),
      })),
    };
  } catch {
    return null;
  }
}

const TOOL_ITEMS = [
  { id: "finder", ic: "search", name: "Kit Finder & Search", sub: "Parts se project dhundo" },
  { id: "error", ic: "bug", name: "Error Fixer", sub: "Arduino / Python error fix" },
  { id: "doctor", ic: "camera", name: "Component Scanner", sub: "Camera scan & pinout guide" },
  { id: "ar", ic: "layers", name: "AR Circuit Viewer", sub: "Camera + 3D circuit overlay" },
  { id: "viva", ic: "mic", name: "AI Viva Practice", sub: "Questions, marks /10 & score" },
  { id: "weather", ic: "activity", name: "Live Weather Lab", sub: "City weather → IoT ideas" },
  { id: "portfolio", ic: "layers", name: "My Portfolio Link", sub: "Shareable project showcase" },
  { id: "quiz", ic: "target", name: "Quiz / Exam Mode", sub: "MCQ practice + score" },
  { id: "pcb", ic: "cpu", name: "PCB / Fritzing Export", sub: ".net netlist & diagram.json" },
  { id: "teacher", ic: "award", name: "Teacher Dashboard", sub: "Safety, marks & CSV report" },
  { id: "videos", ic: "volume", name: "Video Tutorials", sub: "Project demos & YouTube guides" },
  { id: "imggen", ic: "sparkles", name: "Concept Card Gen", sub: "Custom project PNG graphic" },
  { id: "a11y", ic: "shield", name: "Accessibility", sub: "High contrast & big text" },
  { id: "resistor", ic: "sliders", name: "Resistor Reader", sub: "Color code → Ohm value" },
  { id: "battery", ic: "battery", name: "Battery Calc", sub: "Runtime & adapter size" },
  { id: "box", ic: "box", name: "Box Cutout Template", sub: "Cardboard / Acrylic SVG" },
  { id: "ideas", ic: "sparkles", name: "Competition Ideas", sub: "INSPIRE / ATL / Hackathon" },
  { id: "poster", ic: "fileText", name: "Poster & Report", sub: "A3 Exhibition & Word DOC" },
  { id: "badges", ic: "award", name: "My Badges & Log", sub: "Progress & stars" },
  { id: "team", ic: "share", name: "Team Share", sub: "Share with classmates" },
];

export function renderToolsModal(state, activeTool, { onSelectProject, onPromptSend, onToast, onUpdate }) {
  const modal = document.getElementById("tools-modal");
  const body = document.getElementById("tools-modal-body");
  const title = document.getElementById("tools-modal-title");
  if (!modal || !body) return;

  const backBtn = activeTool ? `<button type="button" class="pill-btn" id="tm-back" style="margin-right:6px">← Tools</button>` : "";
  const item = TOOL_ITEMS.find((t) => t.id === activeTool);
  title.innerHTML = item ? `${backBtn}${icon(item.ic, 17)} ${escapeHtml(item.name)}` : `${icon("grid", 17)} Maker Tools`;

  const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint || null;

  if (!activeTool) {
    body.innerHTML = `<div class="tools-grid">
      ${TOOL_ITEMS.map(
        (t) => `<button type="button" class="tool-card" data-tool-open="${t.id}">
          <span class="tool-icon-well">${icon(t.ic, 19)}</span>
          <span class="tool-name">${escapeHtml(t.name)}</span>
          <span class="tool-sub">${escapeHtml(t.sub)}</span>
        </button>`
      ).join("")}
    </div>`;
    return;
  }

  if (activeTool === "finder") {
    const q = state.toolFinderQuery || "";
    const res = findProjectsForParts(state.ownedPartIds, q);
    body.innerHTML = `
      <div class="field-group">
        <input id="tm-finder-q" type="search" class="field-input" value="${escapeHtml(q)}" placeholder="Search sensor or project (e.g. HC-SR04, gas, ESP32)…" />
      </div>
      <div class="muted-note">Matches based on your <strong>${state.ownedPartIds.length} owned Lab Kit parts</strong>:</div>
      ${res.parts.length ? `<div class="card" style="margin-bottom:10px"><div class="card-title">Matching Components</div><div style="display:flex;flex-wrap:wrap;gap:6px">${res.parts.map((p) => `<span class="badge blue">${escapeHtml(p.label)} · ₹${p.costInr}</span>`).join("")}</div></div>` : ""}
      <div style="display:grid;gap:8px">
        ${res.projects
          .map(
            (r) => `<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px">
              <div><div style="font-weight:700;font-size:13px">${escapeHtml(r.bp.title)}</div><div class="muted-note" style="margin:2px 0 0;font-size:11.5px">${r.ownedCount}/${r.totalCore} core parts owned (${r.matchPct}% ready)</div></div>
              <button type="button" class="pill-btn accent" data-load-proj="${escapeHtml(r.bp.id)}">Open →</button>
            </div>`
          )
          .join("") || `<div class="muted-note">No match found. Try a shorter keyword!</div>`}
      </div>`;
    return;
  }

  if (activeTool === "resistor") {
    const r = state.toolResistor || { b1: "red", b2: "red", mult: "brown", tol: "gold" };
    const val = calcResistorValue(r.b1, r.b2, r.mult, r.tol);
    const makeOpts = (list, sel) => list.map((c) => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${c.name}</option>`).join("");
    body.innerHTML = `
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:18px;text-align:center;margin-bottom:12px">
        <svg viewBox="0 0 280 70" width="260" style="max-width:100%">
          <line x1="0" y1="35" x2="62" y2="35" stroke="#64748b" stroke-width="6"/>
          <line x1="218" y1="35" x2="280" y2="35" stroke="#64748b" stroke-width="6"/>
          <rect x="60" y="14" width="160" height="42" rx="14" fill="#fde68a" stroke="#92400e" stroke-width="2"/>
          <rect x="86" y="15" width="14" height="40" fill="${val.colors[0]}"/>
          <rect x="116" y="15" width="14" height="40" fill="${val.colors[1]}"/>
          <rect x="146" y="15" width="14" height="40" fill="${val.colors[2]}"/>
          <rect x="186" y="15" width="12" height="40" fill="${val.colors[3]}"/>
        </svg>
        <div style="font-size:26px;font-weight:800;color:#1d4ed8">${escapeHtml(val.formatted)} <span style="font-size:15px;color:#475569">${escapeHtml(val.tolerance)}</span></div>
        <div class="muted-note" style="margin:4px 0 0">${escapeHtml(val.tip)}</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="field-group"><label class="field-label">Band 1</label><select class="field-select" data-res-band="b1">${makeOpts(RESISTOR_COLORS.filter((c) => c.digit !== undefined), r.b1)}</select></div>
        <div class="field-group"><label class="field-label">Band 2</label><select class="field-select" data-res-band="b2">${makeOpts(RESISTOR_COLORS.filter((c) => c.digit !== undefined), r.b2)}</select></div>
        <div class="field-group"><label class="field-label">Multiplier</label><select class="field-select" data-res-band="mult">${makeOpts(RESISTOR_COLORS.filter((c) => c.mult !== undefined), r.mult)}</select></div>
        <div class="field-group"><label class="field-label">Tolerance</label><select class="field-select" data-res-band="tol">${makeOpts(RESISTOR_COLORS.filter((c) => c.tol), r.tol)}</select></div>
      </div>`;
    return;
  }

  if (activeTool === "battery") {
    const b = state.toolBattery || { cap: 2000, load: 250 };
    const out = calcBatteryRuntime(b.cap, b.load);
    body.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="field-group"><label class="field-label">Battery Capacity (mAh)</label><input id="tm-bat-cap" type="number" min="100" step="100" class="field-input" value="${b.cap}" /></div>
        <div class="field-group"><label class="field-label">Circuit Load (mA)</label><input id="tm-bat-load" type="number" min="10" step="10" class="field-input" value="${b.load}" /></div>
      </div>
      <div class="card success" id="tm-bat-result">
        <div style="font-size:24px;font-weight:800;color:var(--emerald)">⏱ ~${escapeHtml(out.label)}</div>
        <div class="muted-note" style="margin:6px 0 0"><strong>Recommended Supply:</strong> ${escapeHtml(out.recommendedSupply)}</div>
        <div class="muted-note" style="margin:4px 0 0"><strong>Wire Size:</strong> ${escapeHtml(out.suggestedWireAwg)} (80% real-world efficiency assumed)</div>
      </div>`;
    return;
  }

  if (activeTool === "box") {
    const d = state.toolBox || { l: 12, w: 8, h: 5 };
    const svg = buildEnclosureSvg(d.l, d.w, d.h, bp?.title || "Project Box");
    body.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px">
        <div class="field-group"><label class="field-label">Length (cm)</label><input id="tm-box-l" type="number" min="3" max="40" class="field-input" value="${d.l}" /></div>
        <div class="field-group"><label class="field-label">Width (cm)</label><input id="tm-box-w" type="number" min="3" max="40" class="field-input" value="${d.w}" /></div>
        <div class="field-group"><label class="field-label">Height (cm)</label><input id="tm-box-h" type="number" min="2" max="25" class="field-input" value="${d.h}" /></div>
      </div>
      <div id="tm-box-svg-wrap">${svg}</div>
      <div style="margin-top:10px;display:flex;justify-content:flex-end">
        <button type="button" class="btn-primary" id="tm-dl-box-svg">⬇ Download Cutout SVG</button>
      </div>`;
    return;
  }

  if (activeTool === "error") {
    body.innerHTML = `
      <p class="muted-note">Arduino IDE, Python, ya JavaScript ka red error paste karo — turant fix aur sahi code milega!</p>
      <div class="field-group"><textarea id="tm-err-input" class="field-input" rows="5" placeholder="Paste red error message (and optional broken code)…">${escapeHtml(state.toolErrorText || "")}</textarea></div>
      <div style="display:flex;gap:8px;margin-bottom:12px">
        <button type="button" class="btn-primary" id="tm-err-fix">🔧 Fix This Error</button>
        <button type="button" class="pill-btn" id="tm-err-ask-chat">Ask in Main Chat</button>
      </div>
      <div id="tm-err-output">${state.toolErrorReply ? `<div class="card">${renderMarkdown(state.toolErrorReply)}</div>` : ""}</div>`;
    return;
  }

  if (activeTool === "doctor") {
    const quickPins = [
      ["HC-SR04 Ultrasonic", "VCC(5V) · TRIG · ECHO · GND", "Distance 2–400cm"],
      ["SG90 Micro Servo", "Orange(SIG) · Red(5V) · Brown(GND)", "Use ext. 5V for stability"],
      ["MQ-2 / MQ-135 Gas", "VCC(5V) · GND · AOUT · DOUT", "Use 1k+2k divider for ESP32"],
      ["DHT11 / DHT22", "VCC(3.3–5V) · DATA · GND", "Add 10kΩ pull-up on DATA"],
      ["1-Ch Relay Module", "VCC(5V) · GND · IN · COM/NO", "Low-voltage demo loads only"],
      ["0.96\" OLED (I2C)", "VCC · GND · SCL · SDA", "Uno: A5/A4 · ESP32: 22/21"],
    ];
    body.innerHTML = `
      <p class="muted-note">Apne <strong>breadboard/circuit ki photo</strong> ya kisi unknown <strong>sensor ki photo</strong> click/upload karo — AI wiring mistakes aur pin details batayega!</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button type="button" class="btn-primary" id="tm-doc-cam">📷 Open Camera Scan</button>
        <button type="button" class="pill-btn" id="tm-doc-file">🖼️ Choose Photo</button>
        <input type="file" id="tm-doc-cam-input" accept="image/*" capture="environment" hidden />
        <input type="file" id="tm-doc-file-input" accept="image/*" hidden />
      </div>
      <div id="tm-doc-output" class="muted-note" style="margin-bottom:10px">Tip: Clear bright photo lo jisme pins &amp; wire colors dikhein.</div>
      <div class="card">
        <div class="card-title">⚡ Offline Quick Pinout Guide</div>
        ${quickPins.map(([n, p, tip]) => `<div style="padding:6px 0;border-bottom:1px dashed var(--border);font-size:12px">
          <strong>${escapeHtml(n)}</strong> — <code class="md-code">${escapeHtml(p)}</code>
          <div class="muted-note" style="margin:2px 0 0;font-size:11px">${escapeHtml(tip)}</div>
        </div>`).join("")}
      </div>`;
    return;
  }

  if (activeTool === "ar") {
    if (!bp) {
      body.innerHTML = `<div class="card warning">Pehle chat me koi project blueprint kholo — phir camera ya 3D workbench par uska <strong>live AR Circuit Overlay</strong> dikhega!</div>`;
      return;
    }
    const ar = state.toolAr || { opacity: 82, scale: 100, tilt: 14 };
    const svg = buildSchematicSvg(bp);
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">📱 AR Circuit Viewer — ${escapeHtml(bp.title)}</div>
        <p class="muted-note" style="margin:0">Camera ON karke apna breadboard neeche rakho aur circuit diagram ko real table par align karo (ya 3D Tilt mode mein dekho).</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button type="button" class="btn-primary" id="tm-ar-cam-start">📷 Start Camera Overlay</button>
        <button type="button" class="pill-btn hidden" id="tm-ar-cam-stop">⏹ Stop Camera</button>
      </div>
      <div id="tm-ar-stage" style="position:relative;overflow:hidden;border-radius:14px;background:linear-gradient(135deg,#0f172a,#1e293b);min-height:260px;border:1px solid var(--border);display:grid;place-items:center;perspective:900px">
        <video id="tm-ar-video" autoplay playsinline muted style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:none"></video>
        <div id="tm-ar-overlay" style="position:relative;z-index:2;width:96%;opacity:${ar.opacity / 100};transform:scale(${ar.scale / 100}) rotateX(${ar.tilt}deg);transition:transform 0.1s ease,opacity 0.1s ease;border-radius:10px;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,0.45)">${svg}</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:10px">
        <label style="font-size:11px;font-weight:700">Opacity<input type="range" id="tm-ar-opacity" class="sim-slider" min="25" max="100" value="${ar.opacity}" /></label>
        <label style="font-size:11px;font-weight:700">Zoom<input type="range" id="tm-ar-scale" class="sim-slider" min="60" max="135" value="${ar.scale}" /></label>
        <label style="font-size:11px;font-weight:700">3D Tilt<input type="range" id="tm-ar-tilt" class="sim-slider" min="0" max="40" value="${ar.tilt}" /></label>
      </div>
      <div id="tm-ar-note" class="muted-note" style="margin-top:6px">Note: Camera sirf aapke phone par chalta hai — koi video upload nahi hota.</div>`;
    return;
  }

  if (activeTool === "viva") {
    const projectName = bp?.title || "general school Arduino/science project";
    const stats = state.toolVivaStats || { count: 0, total: 0 };
    const avg = stats.count ? (stats.total / stats.count).toFixed(1) : "—";
    body.innerHTML = `
      <div class="bom-stats" style="margin-bottom:10px">
        <div class="stat-box"><div class="stat-val">${stats.count}</div><div class="stat-lbl">Answered</div></div>
        <div class="stat-box"><div class="stat-val emerald">${stats.total}</div><div class="stat-lbl">Total Marks</div></div>
        <div class="stat-box"><div class="stat-val">${avg}</div><div class="stat-lbl">Avg /10</div></div>
      </div>
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">🎤 AI Viva Practice — ${escapeHtml(projectName)}</div>
        <p class="muted-note" style="margin:0">AI teacher ban kar sawaal puchega. Jawab likho → <strong>marks (/10)</strong> aur Hinglish improvement tip milega!</p>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
        <button type="button" class="btn-primary" id="tm-viva-start">▶ ${state.toolVivaQ ? "Next Question" : "Start Practice"}</button>
        ${stats.count > 0 ? `<button type="button" class="pill-btn" id="tm-viva-reset">↺ Reset Score</button>` : ""}
      </div>
      ${state.toolVivaQ ? `<div class="card" style="margin-bottom:10px"><strong>Judge asks:</strong> ${escapeHtml(state.toolVivaQ)}</div>
      <div class="field-group"><textarea id="tm-viva-ans" class="field-input" rows="3" placeholder="Apna jawab Hinglish ya English me likho…"></textarea></div>
      <button type="button" class="btn-primary" id="tm-viva-grade">✅ Check My Answer &amp; Give Marks</button>` : ""}
      <div id="tm-viva-result" style="margin-top:10px">${state.toolVivaFeedback ? `<div class="card success">${renderMarkdown(state.toolVivaFeedback)}</div>` : ""}</div>`;
    return;
  }

  if (activeTool === "weather") {
    const w = state.toolWeather || { city: "Delhi", data: null, error: "" };
    const d = w.data;
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">🌦 Live Weather Lab (Open-Meteo · Free)</div>
        <p class="muted-note" style="margin:0">Kisi bhi city ka live weather dekho — bina kisi API key ke! Weather ke hisaab se best IoT / Science projects milenge.</p>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:12px">
        <input id="tm-weather-city" type="text" class="field-input" value="${escapeHtml(w.city || "")}" placeholder="Enter city (e.g. Delhi, Mumbai, Jaipur)…" />
        <button type="button" class="btn-primary" id="tm-weather-fetch" style="flex-shrink:0">Check</button>
      </div>
      ${w.error ? `<div class="card warning" style="margin-bottom:10px">${escapeHtml(w.error)}</div>` : ""}
      ${d ? `<div class="bom-stats" style="margin-bottom:10px">
        <div class="stat-box"><div class="stat-val">${escapeHtml(d.temp)}°C</div><div class="stat-lbl">Temp</div></div>
        <div class="stat-box"><div class="stat-val">${escapeHtml(d.humidity)}%</div><div class="stat-lbl">Humidity</div></div>
        <div class="stat-box"><div class="stat-val">${escapeHtml(d.wind)}</div><div class="stat-lbl">Wind km/h</div></div>
      </div>
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">📍 ${escapeHtml(d.label)} <span class="badge blue">Rain: ${escapeHtml(d.rain)} mm</span></div>
        <div class="muted-note" style="margin:0 0 8px">Aaj ke weather ke hisaab se best project idea:</div>
        <button type="button" class="btn-primary full" data-idea-prompt="${escapeHtml(d.ideaPrompt)}">🚀 Build: ${escapeHtml(d.ideaTitle)}</button>
      </div>` : `<div class="muted-note">Tip: City naam daal kar <strong>Check</strong> dabao — live temperature, humidity aur matching IoT project idea aayega.</div>`}`;
    return;
  }

  if (activeTool === "portfolio") {
    const savedName = state.toolPortfolioName || "";
    const withBp = state.threads.filter((t) => t.blueprint);
    const link = buildPortfolioShareUrl(savedName || "Student Maker", withBp);
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">🗂 Shareable Project Portfolio</div>
        <p class="muted-note" style="margin:0">Ek hi link mein apne saare completed projects teacher, friends ya judges ko bhejo!</p>
      </div>
      <div class="field-group">
        <label class="field-label" for="tm-port-name">Your Name / School</label>
        <input id="tm-port-name" type="text" class="field-input" value="${escapeHtml(savedName)}" placeholder="e.g. Aarav Sharma · Class 9" />
      </div>
      ${withBp.length
        ? `<div class="card" style="margin-bottom:10px"><div class="card-title">Included Projects <span class="badge ok">${withBp.length}</span></div>
            ${withBp.map((t) => `<div style="font-size:12.5px;padding:4px 0;border-bottom:1px dashed var(--border)"><strong>${escapeHtml(t.blueprint.title)}</strong> <span class="muted-note">(${escapeHtml(t.blueprint.mcu || "arduino")})</span></div>`).join("")}
          </div>
          <div class="field-group"><input id="tm-port-link" type="text" class="field-input" readonly value="${escapeHtml(link)}" /></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-primary" id="tm-port-copy">📋 Copy Portfolio Link</button>
            <a class="pill-btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${encodeURIComponent(`Check out my JugaadLab STEM Portfolio: ${link}`)}">💬 Share on WhatsApp</a>
          </div>`
        : `<div class="card warning">Pehle kam se kam 1 project blueprint chat me banao — phir woh apne-aap portfolio me aa jayega!</div>`}`;
    return;
  }

  if (activeTool === "ideas") {
    body.innerHTML = `
      <p class="muted-note">Kis competition ya topic ke liye winning idea chahiye? Ek tap karo — main clickable cards bhej dunga!</p>
      <div class="tools-grid">
        <button type="button" class="tool-card" data-idea-prompt="INSPIRE Awards ke liye 5 unique, low-cost, real-life problem solving project ideas suggest karo jo judges ko shock kar dein"><span class="tool-icon-well">${icon("award", 19)}</span><span class="tool-name">INSPIRE Awards</span><span class="tool-sub">5 unique winning ideas</span></button>
        <button type="button" class="tool-card" data-idea-prompt="ATL Marathon hackathon ke liye 5 smart India agriculture / health / safety project ideas suggest karo"><span class="tool-icon-well">${icon("rocket", 19)}</span><span class="tool-name">ATL Marathon</span><span class="tool-sub">5 real-impact ideas</span></button>
        <button type="button" class="tool-card" data-idea-prompt="₹400 ke andar banne wale 5 easy aur impressive science exhibition project ideas suggest karo"><span class="tool-icon-well">${icon("coins", 19)}</span><span class="tool-name">Under ₹400</span><span class="tool-sub">Super budget projects</span></button>
        <button type="button" class="tool-card" data-idea-prompt="AI / IoT / ESP32 ke 5 modern smart-home & safety ideas suggest karo"><span class="tool-icon-well">${icon("cpu", 19)}</span><span class="tool-name">Smart IoT / ESP32</span><span class="tool-sub">Wi-Fi &amp; app ideas</span></button>
      </div>`;
    return;
  }

  if (activeTool === "poster") {
    if (!bp) {
      body.innerHTML = `<div class="card warning">Pehle chat me koi project kholo — phir 1 click me uska <strong>A3 Exhibition Poster</strong> aur <strong>Word Report (.doc)</strong> ban jayega!</div>`;
      return;
    }
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">Ready for: ${escapeHtml(bp.title)}</div>
        <p class="muted-note" style="margin:0">Ek click me school exhibition ya submission ke liye neat files download karo:</p>
      </div>
      <div style="display:grid;gap:10px">
        <button type="button" class="btn-primary" id="tm-dl-poster">🖼️ Download A3 Exhibition Poster (Print-Ready)</button>
        <button type="button" class="pill-btn" id="tm-dl-word" style="padding:10px 14px;justify-content:center">📝 Download School Project Report (.doc Word)</button>
      </div>`;
    return;
  }

  if (activeTool === "badges") {
    const info = computeBadges(state.threads);
    body.innerHTML = `
      <div class="bom-stats" style="margin-bottom:12px">
        <div class="stat-box"><div class="stat-val">${info.totalProjects}</div><div class="stat-lbl">Projects</div></div>
        <div class="stat-box"><div class="stat-val emerald">${info.completedSteps}</div><div class="stat-lbl">Steps Done</div></div>
        <div class="stat-box"><div class="stat-val">${info.unlockedCount}/${info.badges.length}</div><div class="stat-lbl">Badges</div></div>
      </div>
      <div class="tools-grid">
        ${info.badges
          .map(
            (b) => `<div class="tool-card ${b.unlocked ? "unlocked" : "locked"}" style="cursor:default">
              <span class="tool-icon">${b.unlocked ? b.icon : "🔒"}</span>
              <span class="tool-name">${escapeHtml(b.name)}</span>
              <span class="tool-sub">${escapeHtml(b.desc)}</span>
            </div>`
          )
          .join("")}
      </div>`;
    return;
  }

  if (activeTool === "quiz") {
    const qs = state.toolQuiz || { idx: 0, score: 0, picked: null, done: false };
    const total = QUIZ_BANK.length;
    if (qs.done) {
      const pct = Math.round((qs.score / total) * 100);
      body.innerHTML = `<div class="card success" style="text-align:center;padding:22px 16px">
        <div style="font-size:34px;font-weight:900">${qs.score}/${total}</div>
        <div style="font-weight:700;margin:6px 0">${pct >= 75 ? "🏆 Awesome Engineer!" : pct >= 50 ? "👍 Good Job — Keep Practicing!" : "💪 Great Start — Try Again!"}</div>
        <div class="muted-note" style="margin-bottom:14px">Accuracy: ${pct}%</div>
        <button type="button" class="btn-primary" id="tm-quiz-restart">↺ Play Quiz Again</button>
      </div>`;
      return;
    }
    const itemQ = QUIZ_BANK[qs.idx % total];
    body.innerHTML = `
      <div class="bom-stats" style="margin-bottom:10px">
        <div class="stat-box"><div class="stat-val">${qs.idx + 1}/${total}</div><div class="stat-lbl">Question</div></div>
        <div class="stat-box"><div class="stat-val emerald">${qs.score}</div><div class="stat-lbl">Correct</div></div>
        <div class="stat-box"><div class="stat-val">${Math.round((qs.score / Math.max(1, qs.idx + (qs.picked !== null ? 1 : 0))) * 100)}%</div><div class="stat-lbl">Score</div></div>
      </div>
      <div class="card" style="margin-bottom:10px">
        <div style="font-weight:800;font-size:14px;line-height:1.45;margin-bottom:10px">${escapeHtml(itemQ.q)}</div>
        <div style="display:grid;gap:7px">
          ${itemQ.opts.map((opt, oi) => {
            const isPicked = qs.picked === oi;
            const isRight = oi === itemQ.ans;
            let cls = "pill-btn";
            if (qs.picked !== null) {
              if (isRight) cls = "pill-btn accent";
              else if (isPicked) cls = "pill-btn warn-btn";
            }
            return `<button type="button" class="${cls}" style="justify-content:flex-start;height:auto;padding:10px 12px;text-align:left" data-quiz-opt="${oi}" ${qs.picked !== null ? "disabled" : ""}><strong>${String.fromCharCode(65 + oi)}.</strong>&nbsp;${escapeHtml(opt)}</button>`;
          }).join("")}
        </div>
      </div>
      ${qs.picked !== null ? `<div class="card ${qs.picked === itemQ.ans ? "success" : "warning"}" style="margin-bottom:10px">
        <strong>${qs.picked === itemQ.ans ? "✅ Sahi Jawab!" : `❌ Galat! Sahi: ${String.fromCharCode(65 + itemQ.ans)}. ${escapeHtml(itemQ.opts[itemQ.ans])}`}</strong>
        <div class="muted-note" style="margin:5px 0 0">${escapeHtml(itemQ.exp)}</div>
      </div>
      <button type="button" class="btn-primary full" id="tm-quiz-next">${qs.idx + 1 >= total ? "See Final Score →" : "Next Question →"}</button>` : ""}`;
    return;
  }

  if (activeTool === "pcb") {
    if (!bp) {
      body.innerHTML = `<div class="card warning">Pehle chat me koi hardware project kholo — phir 1 click me uska <strong>KiCad Netlist (.net)</strong> aur <strong>Fritzing/Wokwi diagram.json</strong> export kar sakte ho!</div>`;
      return;
    }
    const netlist = buildKicadNetlist(bp);
    const built = buildWokwiDiagram(bp);
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">🧩 PCB &amp; Schematic Export — ${escapeHtml(bp.title)}</div>
        <p class="muted-note" style="margin:0">${(bp.diagramModules || []).length} modules · ${(bp.wiring || []).length} pin-to-pin nets. Download karke KiCad, Fritzing ya Wokwi me open karo!</p>
      </div>
      <div style="display:grid;gap:8px;margin-bottom:10px">
        <button type="button" class="btn-primary" id="tm-pcb-dl-net">⬇ Download KiCad Netlist (.net)</button>
        ${built ? `<button type="button" class="pill-btn" id="tm-pcb-dl-json" style="justify-content:center;padding:10px">⬇ Download Circuit diagram.json (Wokwi/Fritzing)</button>` : ""}
      </div>
      <details class="card">
        <summary style="cursor:pointer;font-weight:700;font-size:12.5px">Preview Netlist (${netlist.split("\n").length} lines)</summary>
        <pre class="tl-err-pre" style="margin-top:8px">${escapeHtml(netlist.slice(0, 1800))}</pre>
      </details>`;
    return;
  }

  if (activeTool === "teacher") {
    const withBp = state.threads.filter((t) => t.blueprint);
    const avgSafety = withBp.length
      ? Math.round(withBp.reduce((s, t) => s + analyzeCircuitSafety(t.blueprint).score, 0) / withBp.length)
      : 0;
    const totalBudget = withBp.reduce((s, t) => s + calculateBom(t.blueprint, state.ownedPartIds).totalCoreInr, 0);
    body.innerHTML = `
      <div class="bom-stats" style="margin-bottom:10px">
        <div class="stat-box"><div class="stat-val">${withBp.length}</div><div class="stat-lbl">Projects</div></div>
        <div class="stat-box"><div class="stat-val emerald">${avgSafety}/100</div><div class="stat-lbl">Avg Safety</div></div>
        <div class="stat-box"><div class="stat-val">₹${totalBudget}</div><div class="stat-lbl">Total Est.</div></div>
      </div>
      ${withBp.length
        ? `<div class="card" style="margin-bottom:10px">
            <div class="card-title"><span>📋 Evaluation Summary</span><button type="button" class="pill-btn accent" id="tm-teacher-csv" style="height:26px;font-size:11px">⬇ CSV Sheet</button></div>
            ${withBp.map((t) => {
              const saf = analyzeCircuitSafety(t.blueprint);
              const bom = calculateBom(t.blueprint, state.ownedPartIds);
              const done = Object.values(t.checkedSteps || {}).filter(Boolean).length;
              const tot = (t.blueprint.setupSteps || []).length;
              return `<div style="padding:8px 0;border-bottom:1px dashed var(--border);font-size:12.5px">
                <div style="display:flex;justify-content:space-between;gap:8px"><strong>${escapeHtml(t.blueprint.title)}</strong><span class="badge ${saf.score >= 80 ? "ok" : "warn"}">${saf.score} (${saf.grade})</span></div>
                <div class="muted-note" style="margin:2px 0 0;font-size:11px">Board: ${escapeHtml(t.blueprint.mcu || "uno")} · ₹${bom.totalCoreInr} · Wires: ${(t.blueprint.wiring || []).length} · Steps: ${done}/${tot}</div>
              </div>`;
            }).join("")}
          </div>`
        : `<div class="card warning">Abhi koi student project saved nahi hai — chat me 1–2 project banao phir teacher evaluation aur CSV report ready milegi!</div>`}`;
    return;
  }

  if (activeTool === "videos") {
    const q = encodeURIComponent(`${bp?.title || "Arduino beginner project"} tutorial hinglish`);
    const topics = [
      ["Arduino Uno Full Beginner Guide", "arduino uno beginner tutorial hindi"],
      ["HC-SR04 Ultrasonic Sensor Wiring", "hc-sr04 ultrasonic sensor arduino hindi"],
      ["ESP32 Wi-Fi IoT Basics", "esp32 tutorial for beginners hindi"],
      ["Servo Motor SG90 Control", "sg90 servo motor arduino tutorial"],
      ["Breadboard & Resistor Basics", "breadboard basics electronics hindi"],
    ];
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">🎬 Video Tutorials &amp; Live Demos</div>
        <p class="muted-note" style="margin:0">YouTube par apne project ka step-by-step video dekho:</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
          <a class="btn-primary" style="text-decoration:none" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/@jugaad_lab">▶ @jugaad_lab Channel</a>
          <a class="pill-btn" style="text-decoration:none" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/results?search_query=${q}">🔍 Search: ${escapeHtml((bp?.title || "Project").slice(0, 22))}</a>
        </div>
      </div>
      <div class="card">
        <div class="card-title">Popular Beginner Tutorials</div>
        ${topics.map(([titleTxt, search]) => `<a class="part-row" style="text-decoration:none;color:inherit;align-items:center" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/results?search_query=${encodeURIComponent(search)}">
          <div><div class="part-name">▶ ${escapeHtml(titleTxt)}</div><div class="part-purpose">Opens YouTube search</div></div>
          <span class="badge blue">Watch ↗</span>
        </a>`).join("")}
      </div>`;
    return;
  }

  if (activeTool === "imggen") {
    const titleVal = state.toolImgTitle || bp?.title || "My Science Exhibition Project";
    const subVal = state.toolImgSub || bp?.domain || "Arduino / ESP32 Smart Prototype";
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">🎨 Project Concept Card Generator</div>
        <p class="muted-note" style="margin:0">Apne project ke liye ek crisp, shareable <strong>PNG Concept Graphic</strong> banao (ye illustrative poster graphic hai, asli hardware photo nahi).</p>
      </div>
      <div class="field-group"><label class="field-label" for="tm-img-title">Project Title</label><input id="tm-img-title" type="text" class="field-input" value="${escapeHtml(titleVal)}" maxlength="54" /></div>
      <div class="field-group"><label class="field-label" for="tm-img-sub">Subtitle / Sensors</label><input id="tm-img-sub" type="text" class="field-input" value="${escapeHtml(subVal)}" maxlength="70" /></div>
      <canvas id="tm-img-canvas" width="960" height="540" style="width:100%;border-radius:12px;border:1px solid var(--border);margin-bottom:10px;display:block;background:#0b1120"></canvas>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="pill-btn" id="tm-img-render">↻ Refresh Preview</button>
        <button type="button" class="btn-primary" id="tm-img-dl">⬇ Download PNG Graphic</button>
      </div>`;
    setTimeout(() => drawConceptCardCanvas(titleVal, subVal, bp), 10);
    return;
  }

  if (activeTool === "a11y") {
    const hc = document.documentElement.classList.contains("jl-high-contrast");
    const lg = document.documentElement.classList.contains("jl-large-text");
    const rm = document.documentElement.classList.contains("jl-reduced-motion");
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">♿ Accessibility Settings</div>
        <p class="muted-note" style="margin:0">Padhne mein aur aasaani ke liye ye settings toggle karo — ye automatically save hoti hain.</p>
      </div>
      <div style="display:grid;gap:8px">
        <button type="button" class="pill-btn ${hc ? "accent" : ""}" id="tm-a11y-hc" aria-pressed="${hc}" style="justify-content:space-between;padding:12px 14px;height:auto"><span><strong>High Contrast Mode</strong><br/><small style="opacity:0.8">Stronger borders &amp; sharper text</small></span><span>${hc ? "ON ✓" : "OFF"}</span></button>
        <button type="button" class="pill-btn ${lg ? "accent" : ""}" id="tm-a11y-lg" aria-pressed="${lg}" style="justify-content:space-between;padding:12px 14px;height:auto"><span><strong>Large Readable Text</strong><br/><small style="opacity:0.8">Bigger font across chat &amp; tabs</small></span><span>${lg ? "ON ✓" : "OFF"}</span></button>
        <button type="button" class="pill-btn ${rm ? "accent" : ""}" id="tm-a11y-rm" aria-pressed="${rm}" style="justify-content:space-between;padding:12px 14px;height:auto"><span><strong>Reduce Motion</strong><br/><small style="opacity:0.8">Calmer interface without animations</small></span><span>${rm ? "ON ✓" : "OFF"}</span></button>
      </div>`;
    return;
  }

  if (activeTool === "team") {
    const link = bp ? encodeProjectShareUrl(bp) : window.location.href;
    const roomCode = (bp?.title || "LAB").replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase() + "-" + ((bp?.wiring || []).length || 1) + "W";
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title"><span>🤝 Live Team Collaboration</span><span class="badge ok">Room: ${escapeHtml(roomCode)}</span></div>
        <p class="muted-note" style="margin:0">Is link ko classmates / team members ko bhejo — wo wahi exact blueprint, diagram aur checklist khol sakte hain, aur <strong>Community Hub</strong> mein saath live chat kar sakte ho!</p>
      </div>
      <div class="field-group"><input type="text" class="field-input" readonly value="${escapeHtml(link)}" /></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn-primary" id="tm-team-copy">📋 Copy Team Link</button>
        <a class="pill-btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${encodeURIComponent(`Hey! Hamare JugaadLab project (Room ${roomCode}) ko yahan kholo: ${link}`)}">💬 Share on WhatsApp</a>
        <button type="button" class="pill-btn" id="tm-team-open-comm">👥 Open Live Chat</button>
      </div>`;
  }
}

function drawConceptCardCanvas(title, sub, bp = null) {
  const c = document.getElementById("tm-img-canvas");
  if (!c) return;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const w = c.width, h = c.height;
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#0b1120");
  bg.addColorStop(0.55, "#172554");
  bg.addColorStop(1, "#0f766e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // Subtle blueprint grid
  ctx.strokeStyle = "rgba(148,163,184,0.12)";
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  // Badge
  ctx.fillStyle = "rgba(56,189,248,0.22)";
  ctx.fillRect(54, 52, 270, 38);
  ctx.fillStyle = "#7dd3fc";
  ctx.font = "700 17px system-ui, sans-serif";
  ctx.fillText("JUGAADLAB STUDIO · CONCEPT CARD", 68, 77);
  // Main title
  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 50px system-ui, sans-serif";
  const words = String(title || "STEM Project").split(/\s+/);
  let line = "", y = 178;
  for (const wd of words) {
    const test = line ? `${line} ${wd}` : wd;
    if (ctx.measureText(test).width > w - 110 && line) { ctx.fillText(line, 54, y); y += 58; line = wd; }
    else line = test;
  }
  if (line) ctx.fillText(line, 54, y);
  // Subtitle
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "600 25px system-ui, sans-serif";
  ctx.fillText(String(sub || "Arduino / ESP32 Smart Prototype").slice(0, 58), 54, Math.min(h - 140, y + 48));
  // Bottom chip bar
  const chips = bp
    ? [`Board: ${bp.mcu || "arduino"}`, `${(bp.components || []).length} Parts`, `${(bp.wiring || []).length} Wires`, "Illustrative Concept"]
    : ["Arduino / ESP32", "Student STEM Prototype", "Illustrative Concept"];
  let cx = 54;
  ctx.font = "700 18px ui-monospace, monospace";
  for (const ch of chips) {
    const tw = ctx.measureText(ch).width + 32;
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(cx, h - 98, tw, 44);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(ch, cx + 16, h - 69);
    cx += tw + 14;
  }
}

export function bindToolsModalEvents(state, { onSelectTool, onSelectProject, onPromptSend, onToast, onCopy, onUpdate, onAttachToChat }) {
  const body = document.getElementById("tools-modal-body");
  const title = document.getElementById("tools-modal-title");
  if (!body || !title) return;

  title.addEventListener("click", (e) => {
    if (e.target.closest("#tm-back")) onSelectTool(null);
  });

  body.addEventListener("input", (e) => {
    if (e.target.id === "tm-finder-q") {
      state.toolFinderQuery = e.target.value;
      onUpdate();
      setTimeout(() => {
        const inp = document.getElementById("tm-finder-q");
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }, 0);
    }
    if (e.target.id === "tm-img-title" || e.target.id === "tm-img-sub") {
      state.toolImgTitle = document.getElementById("tm-img-title")?.value || "";
      state.toolImgSub = document.getElementById("tm-img-sub")?.value || "";
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint || null;
      drawConceptCardCanvas(state.toolImgTitle || "My Project", state.toolImgSub || "JugaadLab Studio", bp);
    }
    if (e.target.id === "tm-ar-opacity" || e.target.id === "tm-ar-scale" || e.target.id === "tm-ar-tilt") {
      state.toolAr = {
        opacity: Number(document.getElementById("tm-ar-opacity")?.value || 82),
        scale: Number(document.getElementById("tm-ar-scale")?.value || 100),
        tilt: Number(document.getElementById("tm-ar-tilt")?.value || 14),
      };
      const ov = document.getElementById("tm-ar-overlay");
      if (ov) {
        ov.style.opacity = String(state.toolAr.opacity / 100);
        ov.style.transform = `scale(${state.toolAr.scale / 100}) rotateX(${state.toolAr.tilt}deg)`;
      }
    }
    if (e.target.id === "tm-port-name") {
      state.toolPortfolioName = e.target.value;
      const withBp = state.threads.filter((t) => t.blueprint);
      const inp = document.getElementById("tm-port-link");
      if (inp) inp.value = buildPortfolioShareUrl(state.toolPortfolioName || "Student Maker", withBp);
    }
    if (e.target.id === "tm-bat-cap" || e.target.id === "tm-bat-load") {
      state.toolBattery = {
        cap: Number(document.getElementById("tm-bat-cap")?.value || 2000),
        load: Number(document.getElementById("tm-bat-load")?.value || 250),
      };
      // Patch ONLY the output card — keeps mobile keyboard open!
      const out = calcBatteryRuntime(state.toolBattery.cap, state.toolBattery.load);
      const resEl = document.getElementById("tm-bat-result");
      if (resEl) {
        resEl.innerHTML = `<div style="font-size:24px;font-weight:800;color:var(--emerald)">⏱ ~${escapeHtml(out.label)}</div>
          <div class="muted-note" style="margin:6px 0 0"><strong>Recommended Supply:</strong> ${escapeHtml(out.recommendedSupply)}</div>
          <div class="muted-note" style="margin:4px 0 0"><strong>Wire Size:</strong> ${escapeHtml(out.suggestedWireAwg)} (80% real-world efficiency assumed)</div>`;
      }
    }
    if (e.target.id === "tm-box-l" || e.target.id === "tm-box-w" || e.target.id === "tm-box-h") {
      state.toolBox = {
        l: Number(document.getElementById("tm-box-l")?.value || 12),
        w: Number(document.getElementById("tm-box-w")?.value || 8),
        h: Number(document.getElementById("tm-box-h")?.value || 5),
      };
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint || null;
      const wrap = document.getElementById("tm-box-svg-wrap");
      if (wrap) wrap.innerHTML = buildEnclosureSvg(state.toolBox.l, state.toolBox.w, state.toolBox.h, bp?.title || "Project Box");
    }
  });

  body.addEventListener("change", (e) => {
    const band = e.target.dataset.resBand;
    if (band) {
      state.toolResistor = state.toolResistor || { b1: "red", b2: "red", mult: "brown", tol: "gold" };
      state.toolResistor[band] = e.target.value;
      onUpdate();
    }
    if (e.target.id === "tm-doc-cam-input" || e.target.id === "tm-doc-file-input") {
      const file = e.target.files?.[0];
      if (file) {
        document.getElementById("tools-modal").classList.add("hidden");
        onAttachToChat(file, "Is circuit/sensor photo ko carefully check karo: agar wiring galat hai to exact pin mistake + fix batao, aur agar sensor hai to uska naam, use, pinout aur price batao.");
      }
      e.target.value = "";
    }
  });

  body.addEventListener("click", async (e) => {
    const openBtn = e.target.closest("[data-tool-open]");
    if (openBtn) return onSelectTool(openBtn.dataset.toolOpen);

    const projBtn = e.target.closest("[data-load-proj]");
    if (projBtn) {
      document.getElementById("tools-modal").classList.add("hidden");
      return onSelectProject(projBtn.dataset.loadProj);
    }

    const ideaBtn = e.target.closest("[data-idea-prompt]");
    if (ideaBtn) {
      document.getElementById("tools-modal").classList.add("hidden");
      return onPromptSend(ideaBtn.dataset.ideaPrompt);
    }

    if (e.target.closest("#tm-dl-box-svg")) {
      const svgEl = document.getElementById("JL-box-svg");
      if (svgEl) {
        const blob = new Blob([svgEl.outerHTML], { type: "image/svg+xml" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "jugaadlab_box_cutout.svg";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        onToast("Box cutout SVG downloaded!");
      }
    }

    if (e.target.closest("#tm-doc-cam")) document.getElementById("tm-doc-cam-input")?.click();
    if (e.target.closest("#tm-doc-file")) document.getElementById("tm-doc-file-input")?.click();

    if (e.target.closest("#tm-err-ask-chat")) {
      const txt = document.getElementById("tm-err-input")?.value.trim();
      if (!txt) return onToast("Pehle error paste karo!");
      document.getElementById("tools-modal").classList.add("hidden");
      return onPromptSend(`Mere code me ye error aa raha hai, isko simple me samjhao aur exact fixed code do:\n\`\`\`\n${txt}\n\`\`\``);
    }

    if (e.target.closest("#tm-err-fix")) {
      const txt = document.getElementById("tm-err-input")?.value.trim();
      if (!txt) return onToast("Pehle error paste karo!");
      state.toolErrorText = txt;
      const outEl = document.getElementById("tm-err-output");
      outEl.innerHTML = `<div class="muted-note">Analyzing error…</div>`;
      try {
        const reply = await askAiOnce({
          settings: { ...state.prefs, byokKey: state.byokKey, accessCode: state.accessCode },
          cloudHealth: state.cloudHealth,
          systemPrompt: "You are a helpful Arduino/Python/JS debugger for students. ALWAYS reply in friendly Hinglish (Roman Hindi + simple English) unless the student explicitly asks for Hindi (Devanagari), English, or another language. Explain WHAT caused the error, HOW to fix it step by step, and show the corrected snippet.",
          userMessage: txt,
        });
        state.toolErrorReply = reply;
      } catch (err) {
        state.toolErrorReply = `> _Offline quick check (${err?.message || "AI unavailable"}):_\n\n${parseErrorOffline(txt)}`;
      }
      onUpdate();
    }

    if (e.target.closest("#tm-viva-start")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint;
      state.toolVivaFeedback = "";
      try {
        const q = await askAiOnce({
          settings: { ...state.prefs, byokKey: state.byokKey, accessCode: state.accessCode },
          cloudHealth: state.cloudHealth,
          systemPrompt: "You are a friendly science exhibition judge. Ask EXACTLY ONE practical viva question (under 25 words) in simple Hinglish about this student project. No preamble.",
          userMessage: `Project: ${bp?.title || "Arduino Smart Project"} (${bp?.projectBrief || "basic sensor automation"})`,
        });
        state.toolVivaQ = q.trim();
      } catch {
        state.toolVivaQ = bp?.vivaQA?.[Math.floor(Math.random() * (bp.vivaQA.length || 1))]?.question || "Is project me sensor kaise kaam karta hai aur aapne safety ke liye kya lagaya hai?";
      }
      onUpdate();
    }

    if (e.target.closest("#tm-viva-reset")) {
      state.toolVivaStats = { count: 0, total: 0 };
      state.toolVivaFeedback = "";
      onUpdate();
      return;
    }

    if (e.target.closest("#tm-weather-fetch")) {
      const city = document.getElementById("tm-weather-city")?.value.trim() || "Delhi";
      state.toolWeather = { city, data: null, error: "" };
      const btn = document.getElementById("tm-weather-fetch");
      if (btn) { btn.disabled = true; btn.textContent = "…"; }
      try {
        const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
        const geo = await geoRes.json();
        const place = geo?.results?.[0];
        if (!place) throw new Error("City nahi mila — spelling check karo (e.g. Delhi, Pune, Patna).");
        const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m`);
        const wData = await wRes.json();
        const cur = wData?.current || {};
        const temp = cur.temperature_2m ?? "--";
        const humidity = cur.relative_humidity_2m ?? "--";
        const rain = cur.precipitation ?? 0;
        const wind = cur.wind_speed_10m ?? "--";
        let ideaTitle = "ESP32 Live Weather Station";
        let ideaPrompt = `ESP32 aur DHT22 sensor se ${place.name} ke liye live Wi-Fi weather station banana hai.`;
        if (Number(rain) > 0) {
          ideaTitle = "Auto Rain Cloth-Line Shield";
          ideaPrompt = "Baarish aate hi kapde dhakne wala automatic rain protector roof banana hai.";
        } else if (Number(temp) >= 33) {
          ideaTitle = "Dual-LDR Auto Solar Tracker";
          ideaPrompt = "2 LDR sensors aur servo motor se automatic sun-tracking solar panel banana hai.";
        } else if (Number(humidity) >= 75) {
          ideaTitle = "Smart Greenhouse Ventilation";
          ideaPrompt = "High humidity control karne wala DHT22 + fan smart greenhouse banana hai.";
        }
        state.toolWeather = {
          city,
          error: "",
          data: {
            label: `${place.name}${place.country ? `, ${place.country}` : ""}`,
            temp, humidity, rain, wind, ideaTitle, ideaPrompt,
          },
        };
      } catch (err) {
        state.toolWeather = { city, data: null, error: err?.message || "Weather load nahi hua — internet check karo." };
      }
      onUpdate();
      return;
    }

    if (e.target.closest("#tm-port-copy")) {
      const inp = document.getElementById("tm-port-link");
      onCopy(inp?.value || window.location.href, "Portfolio link copied! 🗂");
      return;
    }

    if (e.target.closest("#tm-viva-grade")) {
      const ans = document.getElementById("tm-viva-ans")?.value.trim();
      if (!ans) return onToast("Pehle apna jawab likho!");
      const resEl = document.getElementById("tm-viva-result");
      resEl.innerHTML = `<div class="muted-note">Judge checking answer…</div>`;
      state.toolVivaStats = state.toolVivaStats || { count: 0, total: 0 };
      let scoreNum = 7;
      try {
        const fb = await askAiOnce({
          settings: { ...state.prefs, byokKey: state.byokKey, accessCode: state.accessCode },
          cloudHealth: state.cloudHealth,
          systemPrompt: "You are a fair, encouraging science exhibition judge. Grade the student's answer out of 10 (bold **Score: X/10**), praise what's right, and give 1-2 short tips in friendly Hinglish (switch only if the student explicitly asks for Hindi/English/other language) to impress real judges.",
          userMessage: `Question: ${state.toolVivaQ}\nStudent Answer: ${ans}`,
        });
        state.toolVivaFeedback = fb;
        const m = fb.match(/(\d+(?:\.\d+)?)\s*\/\s*10/);
        scoreNum = m ? Math.min(10, Math.max(0, Math.round(Number(m[1])))) : 7;
      } catch {
        const offline = gradeVivaOffline(ans);
        scoreNum = offline.score;
        state.toolVivaFeedback = offline.feedback;
      }
      state.toolVivaStats.count += 1;
      state.toolVivaStats.total += scoreNum;
      onUpdate();
      return;
    }

    if (e.target.closest("#tm-dl-poster")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint;
      if (bp) { openExhibitionPoster(bp, state.ownedPartIds); onToast("A3 Poster downloaded! Open & press Print."); }
    }
    if (e.target.closest("#tm-dl-word")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint;
      if (bp) { downloadWordReport(bp); onToast("Word report (.doc) downloaded!"); }
    }
    const quizOpt = e.target.closest("[data-quiz-opt]");
    if (quizOpt) {
      const qs = state.toolQuiz || { idx: 0, score: 0, picked: null, done: false };
      if (qs.picked !== null) return;
      const pick = Number(quizOpt.dataset.quizOpt);
      qs.picked = pick;
      if (pick === QUIZ_BANK[qs.idx % QUIZ_BANK.length].ans) qs.score += 1;
      state.toolQuiz = qs;
      onUpdate();
      return;
    }
    if (e.target.closest("#tm-quiz-next")) {
      const qs = state.toolQuiz || { idx: 0, score: 0, picked: null, done: false };
      qs.idx += 1;
      qs.picked = null;
      if (qs.idx >= QUIZ_BANK.length) qs.done = true;
      state.toolQuiz = qs;
      onUpdate();
      return;
    }
    if (e.target.closest("#tm-quiz-restart")) {
      state.toolQuiz = { idx: 0, score: 0, picked: null, done: false };
      onUpdate();
      return;
    }

    if (e.target.closest("#tm-pcb-dl-net")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint;
      if (bp) {
        const blob = new Blob([buildKicadNetlist(bp)], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${String(bp.title || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}.net`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
        onToast("KiCad Netlist (.net) downloaded! 🧩");
      }
      return;
    }
    if (e.target.closest("#tm-pcb-dl-json")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint;
      const built = bp ? buildWokwiDiagram(bp) : null;
      if (built) {
        const blob = new Blob([built.meta.diagramJson], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "diagram.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
        onToast("diagram.json downloaded! 🔌");
      }
      return;
    }

    if (e.target.closest("#tm-teacher-csv")) {
      const csv = buildTeacherCsv(state.threads, state.ownedPartIds);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "jugaadlab-teacher-report.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1200);
      onToast("Teacher CSV report downloaded! 📋");
      return;
    }

    if (e.target.closest("#tm-img-render")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint || null;
      drawConceptCardCanvas(
        document.getElementById("tm-img-title")?.value || "My Project",
        document.getElementById("tm-img-sub")?.value || "JugaadLab Studio",
        bp
      );
      return;
    }
    if (e.target.closest("#tm-img-dl")) {
      const canvas = document.getElementById("tm-img-canvas");
      if (canvas) {
        const a = document.createElement("a");
        a.href = canvas.toDataURL("image/png");
        a.download = "jugaadlab-concept-card.png";
        a.click();
        onToast("Concept card PNG downloaded! 🎨");
      }
      return;
    }
    if (e.target.closest("#tm-a11y-hc") || e.target.closest("#tm-a11y-lg") || e.target.closest("#tm-a11y-rm")) {
      const map = { "tm-a11y-hc": "jl-high-contrast", "tm-a11y-lg": "jl-large-text", "tm-a11y-rm": "jl-reduced-motion" };
      const id = e.target.closest("button").id;
      const cls = map[id];
      const on = document.documentElement.classList.toggle(cls);
      try { localStorage.setItem(cls, on ? "1" : "0"); } catch {}
      onToast(`${on ? "Enabled" : "Disabled"}!`);
      onUpdate();
      return;
    }
    if (e.target.closest("#tm-ar-cam-start")) {
      const video = document.getElementById("tm-ar-video");
      const stopBtn = document.getElementById("tm-ar-cam-stop");
      const note = document.getElementById("tm-ar-note");
      if (!navigator.mediaDevices?.getUserMedia) {
        if (note) note.textContent = "Camera unavailable on this browser — 3D Tilt mode ready hai!";
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        state.arStream = stream;
        if (video) { video.srcObject = stream; video.style.display = "block"; }
        if (stopBtn) stopBtn.classList.remove("hidden");
        if (note) note.textContent = "✅ Live camera active — opacity/zoom/tilt sliders se circuit align karo!";
      } catch {
        if (note) note.textContent = "Camera permission nahi mili — 3D Tilt preview use karo!";
      }
      return;
    }
    if (e.target.closest("#tm-ar-cam-stop")) {
      if (state.arStream) {
        state.arStream.getTracks().forEach((tr) => tr.stop());
        state.arStream = null;
      }
      const video = document.getElementById("tm-ar-video");
      if (video) { video.srcObject = null; video.style.display = "none"; }
      e.target.closest("#tm-ar-cam-stop")?.classList.add("hidden");
      return;
    }
    if (e.target.closest("#tm-team-open-comm")) {
      document.getElementById("tools-modal")?.classList.add("hidden");
      document.getElementById("btn-open-community")?.click();
      return;
    }
    if (e.target.closest("#tm-team-copy")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint;
      onCopy(bp ? encodeProjectShareUrl(bp) : window.location.href, "Team link copied!");
    }
  });
}
