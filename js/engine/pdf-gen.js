/**
 * JugaadLab Studio — Real Binary PDF (.pdf) & Exhibition Poster Image (.png) Generator
 * Zero external libraries · 100% offline · Full Unicode support (Hindi, ₹, Ω, °, diagrams!)
 * Renders crisp print-ready A4 canvases and packs them into a valid binary PDF 1.4 file.
 */

import { calculateBom } from "./matcher.js";
import { buildSchematicSvg } from "./diagram.js";
import { buildRealCircuitSvg, describeRealWires } from "./circuit-render.js";
import { buildWokwiDiagram } from "./wokwi-circuit.js";
import { analyzeCircuitSafety } from "./validator.js";
import { renderStageSnapshotCanvas } from "./sim-stage.js";

function wrapText(ctx, text, x, y, maxW, lineH, maxLines = 12) {
  const words = String(text || "").split(/\s+/);
  let line = "";
  let cy = y;
  let count = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, cy);
      cy += lineH;
      count++;
      line = words[i];
      if (count >= maxLines) return cy;
    } else {
      line = test;
    }
  }
  if (line && count < maxLines) {
    ctx.fillText(line, x, cy);
    cy += lineH;
  }
  return cy;
}

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function svgToImage(svgMarkup) {
  return new Promise((resolve) => {
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

function dataUrlToUint8(dataUrl) {
  const b64 = dataUrl.split(",")[1] || "";
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Pure-JS binary PDF 1.4 packager for JPEG canvases (A4: 595 × 842 pt). */
function packJpegsToPdfBlob(jpegPages) {
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let len = 0;
  const push = (data) => {
    const arr = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(arr);
    len += arr.length;
  };
  const startObj = (id) => {
    offsets[id] = len;
    push(`${id} 0 obj\n`);
  };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

  const n = jpegPages.length;
  // Obj 1: Catalog, Obj 2: Pages
  startObj(1);
  push("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  const kids = [];
  for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
  startObj(2);
  push(`<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${n} >>\nendobj\n`);

  for (let i = 0; i < n; i++) {
    const pg = jpegPages[i];
    const pageId = 3 + i * 3;
    const contentId = pageId + 1;
    const imgId = pageId + 2;

    startObj(pageId);
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im${i} ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`);

    const streamCmd = `q\n595 0 0 842 0 0 cm\n/Im${i} Do\nQ\n`;
    startObj(contentId);
    push(`<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`);

    startObj(imgId);
    push(`<< /Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.length} >>\nstream\n`);
    push(pg.bytes);
    push("\nendstream\nendobj\n");
  }

  const xrefOffset = len;
  const totalObjs = 2 + n * 3;
  push(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= totalObjs; i++) {
    push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  return new Blob(chunks, { type: "application/pdf" });
}

function getBriefSections(bp) {
  return {
    pastProblem: bp.pastProblem || `Previously, checking or controlling "${bp.title}" required manual effort, constant monitoring, or costly commercial units that students couldn't easily customize.`,
    solutionSummary: bp.solutionSummary || bp.projectBrief || "Automates sensing, decision-making, and safe output control using low-cost modular electronics.",
    keyFeatures: Array.isArray(bp.keyFeatures) && bp.keyFeatures.length
      ? bp.keyFeatures
      : ["Automated real-time sensor monitoring", "Non-blocking fast code response", "Electrical safety & burn-risk protection", "Low-cost modular Indian parts"],
    benefits: Array.isArray(bp.benefits) && bp.benefits.length
      ? bp.benefits
      : ["Saves time, water/power & reduces human error", "Easy to build, repair & upgrade for school exhibitions", "Teaches real embedded systems & coding skills"],
  };
}

/** Generates and downloads a REAL multi-page binary `.pdf` report! */
export async function downloadRealPdfReport(bp, ownedPartIds = [], simValue = null, realCircuitDiagram = null) {
  const bom = calculateBom(bp, ownedPartIds);
  const safety = analyzeCircuitSafety(bp);
  const brief = getBriefSections(bp);
  // Same real circuit as the Asli Circuit Lab — exact parts & pin-to-pin wires.
  const circuitDiagram = realCircuitDiagram || buildWokwiDiagram(bp)?.diagram || null;
  const W = 1240, H = 1754; // Crisp 150 DPI A4
  const pages = [];

  const makePage = () => {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    return { c, ctx };
  };

  // ---------- PAGE 1: Hero + Visual Snapshot + Past Problem + Solution + Features ----------
  const p1 = makePage();
  const c1 = p1.ctx;
  const grad = c1.createLinearGradient(0, 0, W, 240);
  grad.addColorStop(0, "#1d4ed8");
  grad.addColorStop(1, "#0f766e");
  c1.fillStyle = grad;
  c1.fillRect(0, 0, W, 230);
  c1.fillStyle = "#bfdbfe";
  c1.font = "700 22px system-ui, sans-serif";
  c1.fillText("JUGAADLAB STUDIO  ·  PROJECT REPORT", 64, 72);
  c1.fillStyle = "#ffffff";
  c1.font = "800 44px system-ui, sans-serif";
  wrapText(c1, bp.title, 64, 134, W - 128, 50, 2);
  c1.fillStyle = "#e0f2fe";
  c1.font = "600 22px system-ui, sans-serif";
  c1.fillText(`${bp.domain || "STEM Project"}  ·  ${bp.difficulty || "Student Build"}  ·  Safety Score: ${safety.score}/100 (${safety.grade})`, 64, 206);

  // Project 2-Panel Daylight Illustrated Storyboard
  const sim = bp.simulator || { min: 0, max: 100, initial: 60, threshold: 50, compare: "gt" };
  const snap = renderStageSnapshotCanvas(bp, sim, simValue ?? sim.initial ?? 60, true);
  rrect(c1, 64, 256, W - 128, 520, 18);
  c1.fillStyle = "#f8fafc";
  c1.fill();
  c1.strokeStyle = "#cbd5e1";
  c1.lineWidth = 2;
  c1.stroke();
  c1.drawImage(snap, 76, 268, W - 152, 496);

  let y = 824;
  const drawSection = (title, bodyText, listItems = null, accent = "#1d4ed8") => {
    if (y > H - 150) return;
    c1.fillStyle = accent;
    c1.font = "800 25px system-ui, sans-serif";
    c1.fillText(title, 64, y);
    c1.strokeStyle = "#cbd5e1";
    c1.lineWidth = 1.6;
    c1.beginPath(); c1.moveTo(64, y + 10); c1.lineTo(W - 64, y + 10); c1.stroke();
    y += 38;
    c1.fillStyle = "#1e293b";
    c1.font = "500 21px system-ui, sans-serif";
    if (bodyText) y = wrapText(c1, bodyText, 64, y, W - 128, 29, 4) + 14;
    if (listItems) {
      for (const item of listItems.slice(0, 5)) {
        if (y > H - 90) break;
        c1.fillStyle = accent;
        c1.fillText("•", 70, y);
        c1.fillStyle = "#1e293b";
        y = wrapText(c1, item, 94, y, W - 158, 28, 2) + 5;
      }
      y += 12;
    }
  };

  drawSection("1. Problem in the Past", brief.pastProblem, null, "#e11d48");
  drawSection("2. How Our Project Solves It", brief.solutionSummary, null, "#047857");
  drawSection("3. Key Features", null, brief.keyFeatures, "#1d4ed8");
  drawSection("4. Benefits & Real-Life Impact", null, brief.benefits, "#7c3aed");

  c1.fillStyle = "#64748b";
  c1.font = "600 18px system-ui, sans-serif";
  c1.fillText("Created with JugaadLab Studio (jugaadlab.pages.dev)  ·  Page 1 of 3", 64, H - 40);
  pages.push({ w: W, h: H, bytes: dataUrlToUint8(p1.c.toDataURL("image/jpeg", 0.88)) });

  // ---------- PAGE 2: Realistic Wiring Diagram + Parts BOM + Viva Q&A ----------
  const p2 = makePage();
  const c2 = p2.ctx;
  c2.fillStyle = "#0f172a";
  c2.font = "800 32px system-ui, sans-serif";
  c2.fillText(circuitDiagram ? "5. Asli Circuit — Real Parts & Wiring" : "5. Realistic Wiring Schematic", 64, 78);

  const svgMarkup = circuitDiagram ? buildRealCircuitSvg(circuitDiagram, { width: W - 128, height: 780 }) : buildSchematicSvg(bp);
  const svgImg = await svgToImage(svgMarkup);
  rrect(c2, 64, 102, W - 128, 780, 16);
  c2.fillStyle = "#f8fafc";
  c2.fill();
  c2.strokeStyle = "#cbd5e1";
  c2.lineWidth = 2;
  c2.stroke();
  if (svgImg) {
    const ratio = Math.min((W - 156) / svgImg.width, 756 / svgImg.height);
    const dw = svgImg.width * ratio;
    const dh = svgImg.height * ratio;
    c2.drawImage(svgImg, (W - dw) / 2, 114 + (756 - dh) / 2, dw, dh);
  }

  let y2 = 908;
  c2.fillStyle = "#1d4ed8";
  c2.font = "800 26px system-ui, sans-serif";
  c2.fillText(`6. Bill of Materials  (Core: ₹${bom.totalCoreInr}  |  To Buy: ₹${bom.missingToBuyInr})`, 64, y2);
  y2 += 32;
  c2.font = "600 18px system-ui, sans-serif";
  for (const r of bom.rows.slice(0, 10)) {
    rrect(c2, 64, y2 - 20, W - 128, 30, 7);
    c2.fillStyle = r.owned ? "#ecfdf5" : "#f8fafc";
    c2.fill();
    c2.fillStyle = "#0f172a";
    c2.fillText(`${r.name} (×${r.qty})`, 82, y2 + 1);
    c2.fillStyle = r.owned ? "#047857" : "#be123c";
    c2.fillText(`${r.owned ? "OWNED" : "BUY"} · ₹${r.costInr}`, W - 260, y2 + 1);
    y2 += 34;
  }

  y2 += 20;
  c2.fillStyle = "#047857";
  c2.font = "800 26px system-ui, sans-serif";
  c2.fillText("7. Top Viva / Judge Q&A", 64, y2);
  y2 += 34;
  for (const qa of (bp.vivaQA || []).slice(0, 4)) {
    c2.fillStyle = "#0f172a";
    c2.font = "700 18px system-ui, sans-serif";
    y2 = wrapText(c2, `Q: ${qa.question}`, 64, y2, W - 128, 25, 2);
    c2.fillStyle = "#334155";
    c2.font = "500 17px system-ui, sans-serif";
    y2 = wrapText(c2, `A: ${qa.answer}`, 80, y2, W - 144, 24, 2) + 11;
    if (y2 > H - 100) break;
  }

  c2.fillStyle = "#64748b";
  c2.font = "600 18px system-ui, sans-serif";
  c2.fillText("Created with JugaadLab Studio (jugaadlab.pages.dev)  ·  Page 2 of 3", 64, H - 40);
  pages.push({ w: W, h: H, bytes: dataUrlToUint8(p2.c.toDataURL("image/jpeg", 0.88)) });

  // ---------- PAGE 3: Pin-to-Pin Wiring Table + Clean Source Code + Judge Pitch ----------
  const p3 = makePage();
  const c3 = p3.ctx;
  const wireRows = circuitDiagram
    ? describeRealWires(circuitDiagram).map((w) => ({ ...w, fromPin: w.from, toPin: w.to, note: w.purpose }))
    : (bp.wiring || []).map((w, i) => ({ num: i + 1, fromPin: w.fromPin, toPin: w.toPin, color: w.color || "blue", note: w.note || "" }));
  c3.fillStyle = "#1d4ed8";
  c3.font = "800 30px system-ui, sans-serif";
  c3.fillText(circuitDiagram ? "8. Numbered Wire Guide — Badge se Wire Match karo" : "8. Pin-to-Pin Wiring Table", 64, 78);
  let y3 = 114;
  c3.font = "700 18px system-ui, sans-serif";
  rrect(c3, 64, y3 - 22, W - 128, 34, 6);
  c3.fillStyle = "#eff6ff";
  c3.fill();
  c3.fillStyle = "#1d4ed8";
  c3.fillText("No.", 80, y3 + 1);
  c3.fillText("From Pin", 150, y3 + 1);
  c3.fillText("To Pin", 410, y3 + 1);
  c3.fillText("Wire Color", 680, y3 + 1);
  c3.fillText("Kaam", 870, y3 + 1);
  y3 += 38;
  const PDF_WIRE_COLORS = { red: "#dc2626", black: "#1e293b", blue: "#2563eb", green: "#16a34a", amber: "#d97706", orange: "#ea580c", gray: "#94a3b8", purple: "#7c3aed", yellow: "#ca8a04" };
  for (const w of wireRows.slice(0, 20)) {
    rrect(c3, 64, y3 - 19, W - 128, 28, 5);
    c3.fillStyle = "#f8fafc";
    c3.fill();
    c3.fillStyle = "#1d4ed8";
    c3.font = "800 17px system-ui, sans-serif";
    c3.fillText(`${w.num}`, 82, y3 + 1);
    c3.fillStyle = PDF_WIRE_COLORS[String(w.color || "gray").toLowerCase()] || "#64748b";
    c3.beginPath(); c3.arc(132, y3 - 5, 6, 0, Math.PI * 2); c3.fill();
    c3.fillStyle = "#0f172a";
    c3.font = "600 17px ui-monospace, monospace";
    c3.fillText(String(w.fromPin || "—").slice(0, 18), 150, y3 + 1);
    c3.fillText("→", 386, y3 + 1);
    c3.fillText(String(w.toPin || "—").slice(0, 18), 410, y3 + 1);
    c3.font = "700 17px system-ui, sans-serif";
    c3.fillText(String(w.color || "blue").toUpperCase(), 680, y3 + 1);
    c3.fillStyle = "#475569";
    c3.font = "500 17px system-ui, sans-serif";
    c3.fillText(String(w.note || "").slice(0, 22), 870, y3 + 1);
    y3 += 30;
  }

  y3 += 24;
  c3.fillStyle = "#047857";
  c3.font = "800 30px system-ui, sans-serif";
  c3.fillText(`9. Source Code (${String(bp.codeLanguage || "CPP").toUpperCase()})`, 64, y3);
  y3 += 22;
  const codeLines = String(bp.code || "// No code included").split("\n").slice(0, 34);
  const codeBoxH = Math.min(680, Math.max(220, codeLines.length * 21 + 36));
  rrect(c3, 64, y3, W - 128, codeBoxH, 14);
  c3.fillStyle = "#0f172a";
  c3.fill();
  c3.fillStyle = "#e2e8f0";
  c3.font = "500 15.5px ui-monospace, monospace";
  let cy = y3 + 30;
  for (const ln of codeLines) {
    if (cy > y3 + codeBoxH - 18) break;
    c3.fillText(ln.slice(0, 96), 84, cy);
    cy += 21;
  }

  y3 = Math.min(H - 150, y3 + codeBoxH + 44);
  c3.fillStyle = "#7c3aed";
  c3.font = "800 24px system-ui, sans-serif";
  c3.fillText("10. Ready Judge Pitch Script", 64, y3);
  y3 += 32;
  c3.fillStyle = "#1e293b";
  c3.font = "500 20px system-ui, sans-serif";
  const pitch = bp.pitchScript || `Hello judges! My project is "${bp.title}". It solves a real everyday problem using safe modular sensors and automation.`;
  wrapText(c3, pitch, 64, y3, W - 128, 28, 3);

  c3.fillStyle = "#64748b";
  c3.font = "600 18px system-ui, sans-serif";
  c3.fillText("Created with JugaadLab Studio (jugaadlab.pages.dev)  ·  Page 3 of 3", 64, H - 40);
  pages.push({ w: W, h: H, bytes: dataUrlToUint8(p3.c.toDataURL("image/jpeg", 0.88)) });

  const pdfBlob = packJpegsToPdfBlob(pages);
  const url = URL.createObjectURL(pdfBlob);
  const a = document.createElement("a");
  const slug = String(bp.title || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  a.href = url;
  a.download = `${slug}-report.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Generates & downloads a crisp 1200×1600 Exhibition Project Poster PNG image! */
export async function downloadProjectPosterPng(bp, ownedPartIds = [], simValue = null) {
  const bom = calculateBom(bp, ownedPartIds);
  const brief = getBriefSections(bp);
  const W = 1200, H = 1600;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#0b1120";
  ctx.fillRect(0, 0, W, H);
  rrect(ctx, 28, 28, W - 56, H - 56, 28);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  const hdr = ctx.createLinearGradient(28, 28, W - 28, 240);
  hdr.addColorStop(0, "#1d4ed8");
  hdr.addColorStop(1, "#0f766e");
  rrect(ctx, 28, 28, W - 56, 210, 28);
  ctx.fillStyle = hdr;
  ctx.fill();

  ctx.fillStyle = "#bfdbfe";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText("SCIENCE EXHIBITION POSTER  ·  JUGAADLAB STUDIO", 72, 86);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 46px system-ui, sans-serif";
  wrapText(ctx, bp.title, 72, 148, W - 144, 52, 2);

  // Project live concept visual
  const sim = bp.simulator || { min: 0, max: 100, initial: 60, threshold: 50, compare: "gt" };
  const snap = renderStageSnapshotCanvas(bp, sim, simValue ?? sim.initial ?? 60, true);
  ctx.drawImage(snap, 72, 272, W - 144, 410);

  // Realistic wiring schematic
  const svgImg = await svgToImage(buildSchematicSvg(bp));
  rrect(ctx, 72, 710, W - 144, 410, 16);
  ctx.fillStyle = "#f8fafc";
  ctx.fill();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  ctx.stroke();
  if (svgImg) {
    const ratio = Math.min((W - 172) / svgImg.width, 386 / svgImg.height);
    const dw = svgImg.width * ratio;
    const dh = svgImg.height * ratio;
    ctx.drawImage(svgImg, (W - dw) / 2, 722 + (386 - dh) / 2, dw, dh);
  }

  // Two-column Key Features & Benefits
  ctx.fillStyle = "#1d4ed8";
  ctx.font = "800 26px system-ui, sans-serif";
  ctx.fillText("Key Features", 72, 1172);
  ctx.fillStyle = "#047857";
  ctx.fillText("Real-Life Benefits", 620, 1172);

  ctx.font = "600 20px system-ui, sans-serif";
  let ly = 1212;
  for (const f of brief.keyFeatures.slice(0, 4)) {
    ctx.fillStyle = "#1e293b";
    ly = wrapText(ctx, `✓ ${f}`, 72, ly, 510, 28, 2) + 8;
  }
  let ry = 1212;
  for (const b of brief.benefits.slice(0, 4)) {
    ctx.fillStyle = "#1e293b";
    ry = wrapText(ctx, `★ ${b}`, 620, ry, 500, 28, 2) + 8;
  }

  // Bottom bar
  rrect(ctx, 72, 1460, W - 144, 72, 16);
  ctx.fillStyle = "#eff6ff";
  ctx.fill();
  ctx.fillStyle = "#1d4ed8";
  ctx.font = "800 24px system-ui, sans-serif";
  ctx.fillText(`Total Budget: ₹${bom.totalCoreInr}  ·  ${(bp.wiring || []).length} Wires  ·  jugaadlab.pages.dev`, 104, 1505);

  const a = document.createElement("a");
  const slug = String(bp.title || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  a.href = c.toDataURL("image/png");
  a.download = `${slug}-poster.png`;
  a.click();
}
