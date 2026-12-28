/**
 * JugaadLab Studio v2 — Exporter, Print Report, Shop List, Backup/Restore & Share Links
 * Fixes v1's ASCII-stripping PDF limitation by providing a full Unicode-safe printable
 * HTML Engineering Report (perfect Hindi, ₹, Ω, °, colors & crisp vector SVG diagram!).
 */

import { calculateBom } from "./matcher.js";
import { buildSchematicSvg } from "./diagram.js";
import { buildRealCircuitSvg } from "./circuit-render.js";
import { buildWokwiDiagram } from "./wokwi-circuit.js";
import { analyzeCircuitSafety } from "./validator.js";
import { escapeHtml } from "./markdown.js";

export function buildShopListText(blueprint, ownedPartIds = []) {
  const bom = calculateBom(blueprint, ownedPartIds);
  const missing = bom.rows.filter((r) => r.category !== "addon" && !r.owned);
  const addons = bom.rows.filter((r) => r.category === "addon");
  const lines = [
    `🛠️ JugaadLab Shopping List — ${blueprint.title}`,
    `Estimated Remaining Core Cost: ₹${bom.missingToBuyInr}`,
    "",
    "MISSING CORE PARTS:",
    ...(missing.length ? missing.map((m) => `☐ ${m.name} ×${m.qty} (~₹${m.costInr})`) : ["✅ Nothing missing — all core parts owned!"]),
  ];
  if (addons.length) {
    lines.push("", "OPTIONAL UPGRADES:", ...addons.map((a) => `○ ${a.name} ×${a.qty} (~₹${a.costInr})`));
  }
  return lines.join("\n");
}

export function openPrintableReport(blueprint, ownedPartIds = []) {
  const bom = calculateBom(blueprint, ownedPartIds);
  const safety = analyzeCircuitSafety(blueprint);
  const realDiagram = buildWokwiDiagram(blueprint)?.diagram || null;
  const svg = realDiagram ? buildRealCircuitSvg(realDiagram, { width: 1000, height: 480 }) : buildSchematicSvg(blueprint);

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/>
<title>${escapeHtml(blueprint.title)} — Engineering Guide</title>
<style>
  body{font-family:system-ui,-apple-system,"Noto Sans Devanagari",sans-serif;color:#0f172a;margin:0;padding:28px;max-width:860px;margin-inline:auto;line-height:1.5}
  .hero{background:linear-gradient(135deg,#1d4ed8,#047857);color:#fff;padding:24px 28px;border-radius:14px;margin-bottom:20px}
  .hero h1{margin:0 0 6px;font-size:22px}.hero p{margin:0;opacity:.92;font-size:13px}
  h2{font-size:15px;color:#1d4ed8;border-bottom:1.5px solid #e2e8f0;padding-bottom:6px;margin:22px 0 10px}
  table{width:100%;border-collapse:collapse;font-size:12.5px}th,td{border:1px solid #cbd5e1;padding:7px 9px;text-align:left}
  th{background:#f1f5f9}pre{background:#0f172a;color:#e2e8f0;padding:14px;border-radius:10px;overflow-x:auto;font-size:11.5px;white-space:pre-wrap}
  .badge{display:inline-block;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700}
  .ok{background:#ecfdf5;color:#047857}.miss{background:#fff1f2;color:#be123c}.addon{background:#eff6ff;color:#1d4ed8}
  .diagram{border:1px solid #e2e8f0;border-radius:12px;padding:10px;margin:10px 0}
  @media print{body{padding:0}.no-print{display:none}}
</style></head><body>
<div class="no-print" style="margin-bottom:14px;display:flex;gap:10px">
  <button onclick="window.print()" style="background:#2563eb;color:#fff;border:0;padding:9px 16px;border-radius:8px;font-weight:700;cursor:pointer">Save as PDF / Print</button>
  <button onclick="window.close()" style="background:#e2e8f0;border:0;padding:9px 16px;border-radius:8px;cursor:pointer">Close</button>
</div>
<div class="hero">
  <h1>${escapeHtml(blueprint.title)}</h1>
  <p>${escapeHtml(blueprint.domain)} · ${escapeHtml(blueprint.difficulty)} · ${escapeHtml(blueprint.estimatedTime)} · Safety Score: ${safety.score}/100 (${safety.grade})</p>
</div>
<h2>1. Project Brief</h2><p>${escapeHtml(blueprint.projectBrief)}</p>
<h2>2. Bill of Materials (Total Core ₹${bom.totalCoreInr} · Remaining ₹${bom.missingToBuyInr})</h2>
<table><tr><th>Component</th><th>Qty</th><th>Status</th><th>Est. Cost</th><th>Purpose</th></tr>
${bom.rows.map((r) => `<tr><td>${escapeHtml(r.name)}</td><td>${escapeHtml(r.qty)}</td><td><span class="badge ${r.category === "addon" ? "addon" : r.owned ? "ok" : "miss"}">${r.category === "addon" ? "ADD-ON" : r.owned ? "OWNED" : "BUY"}</span></td><td>₹${escapeHtml(r.costInr)}</td><td>${escapeHtml(r.purpose)}</td></tr>`).join("")}
</table>
<h2>3. ${realDiagram ? "Asli Circuit — Real Parts &amp; Wiring" : "Auto-Layout Schematic Diagram"}</h2><div class="diagram">${svg}</div>
<h2>4. Safety &amp; Smoke-Prevention Checklist</h2>
<ul>${(blueprint.safetyWarnings || []).map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
<h2>5. Non-Blocking Source Code (${escapeHtml((blueprint.codeLanguage || "cpp").toUpperCase())})</h2>
<pre>${escapeHtml(blueprint.code || "")}</pre>
<h2>6. Setup &amp; Calibration Steps</h2>
<ol>${(blueprint.setupSteps || []).map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol>
<h2>7. Viva / Judge Q&amp;A</h2>
${(blueprint.vivaQA || []).map((q) => `<p><strong>Q: ${escapeHtml(q.question)}</strong><br/>A: ${escapeHtml(q.answer)}</p>`).join("")}
<p style="font-size:11px;color:#64748b;margin-top:26px;text-align:center">Generated by JugaadLab Studio v2 — Full Unicode PDF Export</p>
</body></html>`;

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const slug = blueprint.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 42);
  a.href = url;
  a.download = `${slug}-printable-report.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Encodes a full compact shareable project URL hash (works for AI, custom & converted builds too!). */
export function encodeProjectShareUrl(blueprint) {
  try {
    const compact = {
      id: blueprint.id,
      title: blueprint.title,
      domain: blueprint.domain,
      mcu: blueprint.mcu,
      logicVoltage: blueprint.logicVoltage,
      difficulty: blueprint.difficulty,
      estimatedTime: blueprint.estimatedTime,
      projectBrief: blueprint.projectBrief,
      components: (blueprint.components || []).slice(0, 14),
      substitutes: (blueprint.substitutes || []).slice(0, 6),
      safetyWarnings: (blueprint.safetyWarnings || []).slice(0, 6),
      diagramModules: (blueprint.diagramModules || []).slice(0, 10),
      wiring: (blueprint.wiring || []).slice(0, 14),
      codeLanguage: blueprint.codeLanguage || "cpp",
      code: String(blueprint.code || "").slice(0, 2600),
      setupSteps: (blueprint.setupSteps || []).slice(0, 8),
      realLifeUses: (blueprint.realLifeUses || []).slice(0, 5),
      vivaQA: (blueprint.vivaQA || []).slice(0, 5),
      simulator: blueprint.simulator
        ? { ...blueprint.simulator, formatOled: undefined }
        : null,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(compact));
    let bin = "";
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const base = window.location.href.split("#")[0];
    return `${base}#jl=${b64}`;
  } catch {
    return window.location.href;
  }
}

export function decodeProjectShareHash(hashStr) {
  try {
    const match = String(hashStr || "").match(/#jl=([A-Za-z0-9_-]+)/);
    if (!match) return null;
    const b64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

export function downloadJsonBackup(threads, ownedPartIds) {
  const payload = {
    app: "JugaadLab Studio v2",
    exportedAt: new Date().toISOString(),
    ownedPartIds,
    threads,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `jugaadlab-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseJsonBackup(rawText) {
  const data = JSON.parse(rawText);
  if (!data || !Array.isArray(data.threads) || data.threads.length === 0) {
    throw new Error("Invalid backup file — expected a JugaadLab JSON export.");
  }
  const cleanThreads = data.threads.filter((t) => t && t.id && Array.isArray(t.messages));
  if (cleanThreads.length === 0) throw new Error("Backup contains no valid project threads.");
  return {
    threads: cleanThreads,
    ownedPartIds: Array.isArray(data.ownedPartIds) ? data.ownedPartIds : null,
  };
}
