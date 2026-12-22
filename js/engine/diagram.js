/**
 * JugaadLab Studio v2 — Dynamic Auto-Layout SVG Schematic Engine
 * Fixes v1's fixed viewBox (680x360) overlap bug when a project has 3+ inputs or outputs.
 * Computes exact module boxes, dynamic canvas height, real wire-to-wire Bezier routing
 * from wiring[], voltage badges, and SVG/PNG exports.
 */

import { escapeHtml } from "./markdown.js";

export const WIRE_COLORS = {
  red: "#ef4444",
  black: "#475569",
  blue: "#2563eb",
  green: "#059669",
  amber: "#d97706",
};

const ROLE_STYLES = {
  input: { fill: "#eff6ff", stroke: "#2563eb", tag: "INPUT" },
  mcu: { fill: "#ecfdf5", stroke: "#059669", tag: "CONTROLLER" },
  output: { fill: "#fffbeb", stroke: "#d97706", tag: "OUTPUT" },
  power: { fill: "#fff1f2", stroke: "#e11d48", tag: "POWER RAIL" },
};

/** Pure layout computation (testable in Node with zero DOM!). */
export function computeDiagramLayout(blueprint) {
  const modules = blueprint?.diagramModules || [];
  const inputs = modules.filter((m) => m.role === "input");
  const mcu = modules.find((m) => m.role === "mcu") || modules[0];
  const outputs = modules.filter((m) => m.role === "output");
  const power = modules.find((m) => m.role === "power");

  const cardW = 192;
  const cardH = 82;
  const gapY = 20;
  const topPad = 56;
  const maxRows = Math.max(inputs.length, outputs.length, 1);
  const sideStackH = maxRows * cardH + Math.max(0, maxRows - 1) * gapY;
  const mcuH = Math.max(150, Math.min(240, sideStackH));
  const busY = topPad + Math.max(sideStackH, mcuH) + 36;
  const totalH = power ? busY + 86 : topPad + Math.max(sideStackH, mcuH) + 32;
  const totalW = 740;

  const rects = new Map();

  inputs.forEach((m, i) => {
    const startY = topPad + (Math.max(sideStackH, mcuH) - (inputs.length * cardH + (inputs.length - 1) * gapY)) / 2;
    rects.set(m.id, { ...m, x: 20, y: startY + i * (cardH + gapY), w: cardW, h: cardH });
  });

  if (mcu) {
    const y = topPad + (Math.max(sideStackH, mcuH) - mcuH) / 2;
    rects.set(mcu.id, { ...mcu, x: 274, y, w: 192, h: mcuH });
  }

  outputs.forEach((m, i) => {
    const startY = topPad + (Math.max(sideStackH, mcuH) - (outputs.length * cardH + (outputs.length - 1) * gapY)) / 2;
    rects.set(m.id, { ...m, x: 528, y: startY + i * (cardH + gapY), w: cardW, h: cardH });
  });

  if (power) {
    rects.set(power.id, { ...power, x: 185, y: busY, w: 370, h: 64 });
  }

  return { width: totalW, height: totalH, rects, inputs, outputs, mcu, power };
}

export function buildSchematicSvg(blueprint, highlightId = null) {
  const layout = computeDiagramLayout(blueprint);
  const { width, height, rects } = layout;
  const wires = blueprint?.wiring || [];

  const wirePaths = wires
    .map((w, idx) => {
      const a = rects.get(w.from);
      const b = rects.get(w.to);
      if (!a || !b) return "";
      const color = WIRE_COLORS[w.color] || "#2563eb";
      const isHighlighted = !highlightId || w.from === highlightId || w.to === highlightId;
      const opacity = isHighlighted ? 1 : 0.2;
      const strokeW = highlightId && (w.from === highlightId || w.to === highlightId) ? 3.2 : 2.3;

      let x1, y1, x2, y2, cx1, cy1, cx2, cy2;
      if (a.role === "power") {
        x1 = b.x + b.w / 2;
        y1 = a.y;
        x2 = b.x + b.w / 2;
        y2 = b.y + b.h;
        if (b.role !== "mcu") {
          x1 = a.x + (b.x > a.x ? a.w - 40 : 40);
          y1 = a.y + 18;
          cx1 = x1; cy1 = y1 - 36;
          cx2 = x2; cy2 = y2 + 36;
        } else {
          cx1 = x1; cy1 = (y1 + y2) / 2;
          cx2 = x2; cy2 = (y1 + y2) / 2;
        }
      } else if (a.x < b.x) {
        x1 = a.x + a.w;
        y1 = a.y + a.h / 2 + ((idx % 3) - 1) * 9;
        x2 = b.x;
        y2 = b.y + b.h / 2 + ((idx % 3) - 1) * 14;
        const midX = (x1 + x2) / 2;
        cx1 = midX; cy1 = y1;
        cx2 = midX; cy2 = y2;
      } else {
        x1 = a.x;
        y1 = a.y + a.h / 2 + ((idx % 3) - 1) * 9;
        x2 = b.x + b.w;
        y2 = b.y + b.h / 2 + ((idx % 3) - 1) * 14;
        const midX = (x1 + x2) / 2;
        cx1 = midX; cy1 = y1;
        cx2 = midX; cy2 = y2;
      }

      const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      return `<g opacity="${opacity}">
        <path d="${d}" fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-linecap="round"/>
        <circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="3.6" fill="${color}"/>
        <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3.6" fill="${color}"/>
      </g>`;
    })
    .join("");

  const nodesSvg = Array.from(rects.values())
    .map((m) => {
      const style = ROLE_STYLES[m.role] || ROLE_STYLES.input;
      const dim = highlightId && highlightId !== m.id && !wires.some((w) => (w.from === highlightId && w.to === m.id) || (w.to === highlightId && w.from === m.id));
      const pins = (m.pins || []).slice(0, m.role === "mcu" ? 5 : 2);
      const pinText =
        m.role === "mcu"
          ? pins.map((p, i) => `<text x="${m.x + 14}" y="${m.y + 72 + i * 16}" font-size="10.2" fill="#334155" font-family="ui-monospace, monospace">• ${escapeHtml(String(p).slice(0, 22))}</text>`).join("")
          : `<text x="${m.x + 12}" y="${m.y + (m.role === "power" ? 48 : 64)}" font-size="9.6" fill="#475569" font-family="ui-monospace, monospace">${escapeHtml(pins.join(" · ").slice(0, m.role === "power" ? 46 : 26))}</text>`;

      const voltBadge = m.voltage
        ? `<rect x="${m.x + m.w - 58}" y="${m.y + 9}" width="48" height="17" rx="5" fill="#ffffff" stroke="${style.stroke}" stroke-opacity="0.45"/>
           <text x="${m.x + m.w - 34}" y="${m.y + 21}" font-size="8.8" font-weight="700" text-anchor="middle" fill="${style.stroke}" font-family="ui-monospace, monospace">${escapeHtml(String(m.voltage).slice(0, 7))}</text>`
        : "";

      return `<g class="svg-module" data-mod-id="${escapeHtml(m.id)}" style="cursor:pointer" opacity="${dim ? 0.35 : 1}">
        <rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="12" fill="${style.fill}" stroke="${style.stroke}" stroke-width="${highlightId === m.id ? 2.8 : 1.7}"/>
        <text x="${m.x + 12}" y="${m.y + 20}" font-size="9" font-weight="800" fill="${style.stroke}" letter-spacing="0.06em" font-family="system-ui, sans-serif">${style.tag}</text>
        ${voltBadge}
        <text x="${m.x + 12}" y="${m.y + (m.role === "mcu" ? 47 : m.role === "power" ? 34 : 43)}" font-size="11.8" font-weight="700" fill="#0f172a" font-family="system-ui, sans-serif">${escapeHtml(String(m.label || "").slice(0, m.role === "power" ? 38 : 24))}</text>
        ${pinText}
      </g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" id="JL-schematic-svg" role="img" aria-label="${escapeHtml(blueprint?.title || "Wiring Diagram")}">
    <defs>
      <pattern id="jlGrid" width="22" height="22" patternUnits="userSpaceOnUse">
        <path d="M 22 0 L 0 0 0 22" fill="none" stroke="#e2e8f0" stroke-width="0.7"/>
      </pattern>
    </defs>
    <rect width="${width}" height="${height}" rx="12" fill="#ffffff"/>
    <rect width="${width}" height="${height}" rx="12" fill="url(#jlGrid)" opacity="0.65"/>
    <text x="20" y="29" font-size="12.5" font-weight="700" fill="#0f172a" font-family="system-ui, sans-serif">${escapeHtml(String(blueprint?.title || "Project Schematic").slice(0, 62))} — Signal &amp; Power Diagram</text>
    <text x="${width - 20}" y="29" font-size="10" font-weight="600" fill="#64748b" text-anchor="end" font-family="system-ui, sans-serif">Tap any module to trace wires</text>
    ${wirePaths}
    ${nodesSvg}
  </svg>`;
}

export function downloadSvgFile(svgMarkup, title = "jugaadlab-diagram") {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 42);
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}-schematic.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadPngFromSvg(svgMarkup, title = "jugaadlab-diagram") {
  return new Promise((resolve, reject) => {
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 42);
    const vbMatch = svgMarkup.match(/viewBox="0 0 (\d+) (\d+)"/);
    const w = vbMatch ? Number(vbMatch[1]) * 2 : 1480;
    const h = vbMatch ? Number(vbMatch[2]) * 2 : 900;
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) { URL.revokeObjectURL(url); reject(new Error("Canvas unavailable")); return; }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = `${slug}-schematic.png`;
      a.click();
      resolve();
    };
    img.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
    img.src = url;
  });
}
