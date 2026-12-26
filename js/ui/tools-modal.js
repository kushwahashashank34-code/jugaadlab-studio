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
import { icon } from "./icons.js";

const TOOL_ITEMS = [
  { id: "finder", ic: "search", name: "Kit Finder & Search", sub: "Parts se project dhundo" },
  { id: "error", ic: "bug", name: "Error Fixer", sub: "Arduino / Python error fix" },
  { id: "doctor", ic: "camera", name: "Circuit Doctor & Scan", sub: "Photo se wiring/part check" },
  { id: "viva", ic: "mic", name: "Live Viva Judge", sub: "AI teacher marks out of 10" },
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
    body.innerHTML = `
      <p class="muted-note">Apne <strong>breadboard/circuit ki photo</strong> ya kisi unknown <strong>sensor ki photo</strong> click/upload karo — AI wiring mistakes aur pin details batayega!</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button type="button" class="btn-primary" id="tm-doc-cam">📷 Open Camera Scan</button>
        <button type="button" class="pill-btn" id="tm-doc-file">🖼️ Choose Photo</button>
        <input type="file" id="tm-doc-cam-input" accept="image/*" capture="environment" hidden />
        <input type="file" id="tm-doc-file-input" accept="image/*" hidden />
      </div>
      <div id="tm-doc-output" class="muted-note">Tip: Clear bright photo lo jisme pins & wire colors dikhein.</div>`;
    return;
  }

  if (activeTool === "viva") {
    const projectName = bp?.title || "general school Arduino/science project";
    body.innerHTML = `
      <div class="card" style="margin-bottom:10px">
        <div class="card-title">🎤 AI Live Viva Judge — ${escapeHtml(projectName)}</div>
        <p class="muted-note" style="margin:0">AI teacher ban kar sawaal puchega. Jawab likho (ya voice se bolo) → AI <strong>marks (/10)</strong> aur improvement tip dega!</p>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
        <button type="button" class="btn-primary" id="tm-viva-start">▶ Start / Next Question</button>
      </div>
      ${state.toolVivaQ ? `<div class="card" style="margin-bottom:10px"><strong>Judge asks:</strong> ${escapeHtml(state.toolVivaQ)}</div>
      <div class="field-group"><textarea id="tm-viva-ans" class="field-input" rows="3" placeholder="Apna jawab Hinglish ya English me likho…"></textarea></div>
      <button type="button" class="btn-primary" id="tm-viva-grade">✅ Check My Answer &amp; Give Marks</button>` : ""}
      <div id="tm-viva-result" style="margin-top:10px">${state.toolVivaFeedback ? `<div class="card success">${renderMarkdown(state.toolVivaFeedback)}</div>` : ""}</div>`;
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

  if (activeTool === "team") {
    const link = bp ? encodeProjectShareUrl(bp) : window.location.href;
    body.innerHTML = `
      <p class="muted-note">Is project link ko WhatsApp group me apne <strong>classmates / team members</strong> ko bhejo — wo bhi wahi diagram, parts list aur checklist khol sakte hain!</p>
      <div class="field-group"><input type="text" class="field-input" readonly value="${escapeHtml(link)}" /></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn-primary" id="tm-team-copy">📋 Copy Team Link</button>
        <a class="pill-btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Hey! Hamare JugaadLab project ko yahan kholo: ${link}`)}">💬 Share on WhatsApp</a>
      </div>`;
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

    if (e.target.closest("#tm-viva-grade")) {
      const ans = document.getElementById("tm-viva-ans")?.value.trim();
      if (!ans) return onToast("Pehle apna jawab likho!");
      const resEl = document.getElementById("tm-viva-result");
      resEl.innerHTML = `<div class="muted-note">Judge checking answer…</div>`;
      try {
        const fb = await askAiOnce({
          settings: { ...state.prefs, byokKey: state.byokKey, accessCode: state.accessCode },
          cloudHealth: state.cloudHealth,
          systemPrompt: "You are a fair, encouraging science exhibition judge. Grade the student's answer out of 10 (bold **Score: X/10**), praise what's right, and give 1-2 short tips in friendly Hinglish (switch only if the student explicitly asks for Hindi/English/other language) to impress real judges.",
          userMessage: `Question: ${state.toolVivaQ}\nStudent Answer: ${ans}`,
        });
        state.toolVivaFeedback = fb;
      } catch (err) {
        state.toolVivaFeedback = `⚠️ **Judge AI abhi offline hai** (${err?.message || "check connection"}).\n\nSelf-check tip: Apne jawab me sensor ka naam, power safety, aur 1 real-life use zaroor include karo!`;
      }
      if (resEl) resEl.innerHTML = `<div class="card success">${renderMarkdown(state.toolVivaFeedback)}</div>`;
    }

    if (e.target.closest("#tm-dl-poster")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint;
      if (bp) { openExhibitionPoster(bp, state.ownedPartIds); onToast("A3 Poster downloaded! Open & press Print."); }
    }
    if (e.target.closest("#tm-dl-word")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint;
      if (bp) { downloadWordReport(bp); onToast("Word report (.doc) downloaded!"); }
    }
    if (e.target.closest("#tm-team-copy")) {
      const bp = state.threads.find((t) => t.id === state.activeThreadId)?.blueprint;
      onCopy(bp ? encodeProjectShareUrl(bp) : window.location.href, "Team link copied!");
    }
  });
}
