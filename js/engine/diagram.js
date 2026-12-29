/**
 * JugaadLab Studio v2 — Realistic Hardware Schematic & PCB Wiring Engine
 * Renders recognizable electronic component silhouettes (Arduino/ESP32 PCB, HC-SR04 eyes,
 * Servo horn, Relay block, Soil probe, LED dome, OLED glass, Battery pack),
 * attaches EVERY wire to its own distinct pin pad, and draws inline pin labels +
 * total wire count + color legend so it looks like a real build guide!
 */

import { escapeHtml } from "./markdown.js";

export const WIRE_COLORS = {
  red: "#ef4444",
  black: "#334155",
  blue: "#2563eb",
  green: "#059669",
  amber: "#d97706",
};

const ROLE_STYLES = {
  input: { fill: "#eff6ff", stroke: "#2563eb", tag: "SENSOR / INPUT" },
  mcu: { fill: "#0f766e", stroke: "#0d9488", tag: "CONTROLLER" },
  output: { fill: "#fffbeb", stroke: "#d97706", tag: "ACTUATOR / OUTPUT" },
  power: { fill: "#fff1f2", stroke: "#e11d48", tag: "POWER RAIL" },
};

/** Pure layout computation (testable in Node with zero DOM!). */
export function computeDiagramLayout(blueprint) {
  const modules = blueprint?.diagramModules || [];
  const inputs = modules.filter((m) => m.role === "input");
  const mcu = modules.find((m) => m.role === "mcu") || modules[0];
  const outputs = modules.filter((m) => m.role === "output");
  const power = modules.find((m) => m.role === "power");

  const cardW = 196;
  const cardH = 92;
  const gapY = 26;
  const topPad = 62;
  const maxRows = Math.max(inputs.length, outputs.length, 1);
  const sideStackH = maxRows * cardH + Math.max(0, maxRows - 1) * gapY;
  const mcuH = Math.max(178, Math.min(290, sideStackH));
  const busY = topPad + Math.max(sideStackH, mcuH) + 46;
  const totalH = (power ? busY + 116 : topPad + Math.max(sideStackH, mcuH) + 64);
  const totalW = 820;

  const rects = new Map();

  inputs.forEach((m, i) => {
    const startY = topPad + (Math.max(sideStackH, mcuH) - (inputs.length * cardH + (inputs.length - 1) * gapY)) / 2;
    rects.set(m.id, { ...m, x: 18, y: startY + i * (cardH + gapY), w: cardW, h: cardH });
  });

  if (mcu) {
    const y = topPad + (Math.max(sideStackH, mcuH) - mcuH) / 2;
    rects.set(mcu.id, { ...mcu, x: 312, y, w: 196, h: mcuH });
  }

  outputs.forEach((m, i) => {
    const startY = topPad + (Math.max(sideStackH, mcuH) - (outputs.length * cardH + (outputs.length - 1) * gapY)) / 2;
    rects.set(m.id, { ...m, x: 606, y: startY + i * (cardH + gapY), w: cardW, h: cardH });
  });

  if (power) {
    rects.set(power.id, { ...power, x: 210, y: busY, w: 400, h: 68 });
  }

  return { width: totalW, height: totalH, rects, inputs, outputs, mcu, power };
}

function drawHardwareIcon(m) {
  const txt = `${m.label || ""} ${m.id || ""}`.toLowerCase();
  const ix = m.x + 12;
  const iy = m.y + 34;

  if (m.role === "mcu") {
    // Realistic PCB silhouette extras (USB port, IC chip, power LED)
    const isEsp = /esp|pi|pico/i.test(txt);
    const chipColor = isEsp ? "#334155" : "#0f172a";
    return `
      <rect x="${m.x + 68}" y="${m.y - 7}" width="60" height="14" rx="3" fill="#94a3b8" stroke="#475569" stroke-width="1"/>
      <rect x="${m.x + 76}" y="${m.y + 56}" width="44" height="58" rx="4" fill="${chipColor}" stroke="#475569" stroke-width="1.2"/>
      <circle cx="${m.x + m.w - 20}" cy="${m.y + m.h - 18}" r="4" fill="#22c55e"/>
      <text x="${m.x + m.w - 30}" y="${m.y + m.h - 15}" font-size="7.5" fill="#d1fae5" text-anchor="end" font-family="ui-monospace,monospace">PWR</text>
      <circle cx="${m.x + 16}" cy="${m.y + 16}" r="3.5" fill="#e2e8f0" stroke="#475569" stroke-width="1"/>
      <circle cx="${m.x + m.w - 16}" cy="${m.y + 16}" r="3.5" fill="#e2e8f0" stroke="#475569" stroke-width="1"/>
    `;
  }
  if (/ultrasonic|hc-?sr04|sonar/.test(txt)) {
    return `<circle cx="${ix + 10}" cy="${iy + 8}" r="7" fill="#e2e8f0" stroke="#475569" stroke-width="1.4"/><circle cx="${ix + 28}" cy="${iy + 8}" r="7" fill="#e2e8f0" stroke="#475569" stroke-width="1.4"/>`;
  }
  if (/servo|sg90/.test(txt)) {
    return `<rect x="${ix}" y="${iy + 2}" width="24" height="14" rx="3" fill="#2563eb"/><circle cx="${ix + 20}" cy="${iy + 9}" r="5" fill="#fff" stroke="#1e40af" stroke-width="1.2"/>`;
  }
  if (/oled|lcd|display/.test(txt)) {
    return `<rect x="${ix}" y="${iy}" width="32" height="18" rx="3" fill="#07131e" stroke="#38bdf8" stroke-width="1.3"/><line x1="${ix + 4}" y1="${iy + 7}" x2="${ix + 24}" y2="${iy + 7}" stroke="#38bdf8" stroke-width="1.5"/>`;
  }
  if (/relay|pump|motor/.test(txt)) {
    return `<rect x="${ix}" y="${iy + 1}" width="28" height="16" rx="2" fill="#0284c7" stroke="#0369a1" stroke-width="1.2"/><circle cx="${ix + 6}" cy="${iy + 9}" r="2.2" fill="#e0f2fe"/><circle cx="${ix + 14}" cy="${iy + 9}" r="2.2" fill="#e0f2fe"/><circle cx="${ix + 22}" cy="${iy + 9}" r="2.2" fill="#e0f2fe"/>`;
  }
  if (/buzzer|alarm/.test(txt)) {
    return `<circle cx="${ix + 11}" cy="${iy + 9}" r="9" fill="#0f172a" stroke="#475569" stroke-width="1.3"/><circle cx="${ix + 11}" cy="${iy + 9}" r="2.5" fill="#cbd5e1"/>`;
  }
  if (/soil|moisture/.test(txt)) {
    return `<rect x="${ix + 3}" y="${iy}" width="5" height="18" rx="2" fill="#ca8a04"/><rect x="${ix + 13}" y="${iy}" width="5" height="18" rx="2" fill="#ca8a04"/>`;
  }
  if (/gas|smoke|mq-/.test(txt)) {
    return `<circle cx="${ix + 11}" cy="${iy + 9}" r="9" fill="#cbd5e1" stroke="#475569" stroke-width="1.3"/><circle cx="${ix + 11}" cy="${iy + 9}" r="4" fill="#64748b"/>`;
  }
  if (/led/.test(txt)) {
    return `<circle cx="${ix + 10}" cy="${iy + 8}" r="7" fill="#ef4444" stroke="#991b1b" stroke-width="1.2"/>`;
  }
  if (m.role === "power") {
    return `<rect x="${m.x + 16}" y="${m.y + 20}" width="26" height="30" rx="4" fill="#e11d48"/><text x="${m.x + 29}" y="${m.y + 39}" font-size="11" font-weight="800" fill="#fff" text-anchor="middle" font-family="ui-monospace,monospace">⚡</text>`;
  }
  return "";
}

function normalizeRef(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Smart fuzzy wire endpoint resolver so AI-generated wires NEVER silently vanish! */
export function resolveWireModule(ref, rects, fallbackMcu = null) {
  if (!ref) return fallbackMcu || null;
  if (rects.has(ref)) return rects.get(ref);
  const low = String(ref).toLowerCase().trim();
  const norm = normalizeRef(ref);
  const all = Array.from(rects.values());

  // 1) Case-insensitive exact id match
  let found = all.find((m) => String(m.id || "").toLowerCase() === low || normalizeRef(m.id) === norm);
  if (found) return found;

  // 2) Exact or substring label match
  found = all.find((m) => normalizeRef(m.label) === norm);
  if (found) return found;
  if (norm.length >= 2) {
    found = all.find((m) => normalizeRef(m.label).includes(norm) || norm.includes(normalizeRef(m.id)));
    if (found) return found;
  }

  // 3) Role / keyword match (arduino/esp32 -> mcu, battery/5v/gnd -> power, etc.)
  if (/\b(arduino|uno|nano|mega|esp32|esp8266|nodemcu|pico|pi|mcu|board|controller|cpu)\b/i.test(low)) {
    found = all.find((m) => m.role === "mcu");
    if (found) return found;
  }
  if (/\b(power|battery|bank|supply|adapter|5v|3\.3v|12v|vcc|gnd|usb|cell|18650)\b/i.test(low)) {
    found = all.find((m) => m.role === "power");
    if (found) return found;
  }
  const tokens = low.split(/[\s_\-/,()]+/).filter((t) => t.length >= 3);
  for (const tok of tokens) {
    found = all.find((m) => String(m.label || "").toLowerCase().includes(tok) || String(m.id || "").toLowerCase().includes(tok));
    if (found) return found;
  }
  return fallbackMcu || null;
}

export function buildSchematicSvg(blueprint, highlightId = null) {
  const layout = computeDiagramLayout(blueprint);
  const { width, height, rects, mcu } = layout;
  const rawWires = Array.isArray(blueprint?.wiring) ? blueprint.wiring : [];

  // Resolve EVERY wire cleanly — if a pin name or module label is slightly off, it STILL draws!
  const resolvedWires = rawWires
    .map((w, idx) => {
      const a = resolveWireModule(w.from, rects, null);
      const b = resolveWireModule(w.to, rects, mcu);
      if (!a || !b || a.id === b.id) return null;
      return { ...w, _a: a, _b: b, _idx: idx };
    })
    .filter(Boolean);

  // If AI gave modules but zero valid wires, auto-link inputs -> MCU and outputs -> MCU visually
  if (resolvedWires.length === 0 && mcu) {
    for (const m of rects.values()) {
      if (m.id === mcu.id) continue;
      if (m.role === "input") {
        resolvedWires.push({ from: m.id, fromPin: "SIG", to: mcu.id, toPin: "IN", color: "blue", _a: m, _b: mcu, _idx: resolvedWires.length });
      } else if (m.role === "output") {
        resolvedWires.push({ from: mcu.id, fromPin: "OUT", to: m.id, toPin: "IN", color: "green", _a: mcu, _b: m, _idx: resolvedWires.length });
      } else if (m.role === "power") {
        resolvedWires.push({ from: m.id, fromPin: "5V/GND", to: mcu.id, toPin: "VIN/GND", color: "red", _a: m, _b: mcu, _idx: resolvedWires.length });
      }
    }
  }

  // Track exact per-side pin offsets so EVERY wire terminates on its own distinct pin pad!
  const sideSlots = new Map();
  const getSide = (rect, other) => {
    if (rect.role === "power") return "top";
    if (other.role === "power") return "bottom";
    return rect.x < other.x ? "right" : "left";
  };
  const nextPadPos = (rect, side) => {
    const key = `${rect.id}:${side}`;
    const idx = sideSlots.get(key) || 0;
    sideSlots.set(key, idx + 1);
    const total = Math.max(1, resolvedWires.filter((w) => {
      if (w._a.id === rect.id && getSide(w._a, w._b) === side) return true;
      if (w._b.id === rect.id && getSide(w._b, w._a) === side) return true;
      return false;
    }).length);

    if (side === "left") return { x: rect.x, y: rect.y + 24 + ((idx + 0.5) / total) * (rect.h - 38) };
    if (side === "right") return { x: rect.x + rect.w, y: rect.y + 24 + ((idx + 0.5) / total) * (rect.h - 38) };
    if (side === "top") return { x: rect.x + 56 + ((idx + 0.5) / total) * (rect.w - 112), y: rect.y };
    return { x: rect.x + 34 + ((idx + 0.5) / total) * (rect.w - 68), y: rect.y + rect.h };
  };

  // Assign separate vertical routing lanes on left/right of MCU so wires NEVER stack or overlap!
  const leftGapWires = resolvedWires.filter((w) => getSide(w._a, w._b) !== "top" && getSide(w._b, w._a) !== "top" && Math.min(w._a.x, w._b.x) < mcu.x);
  const rightGapWires = resolvedWires.filter((w) => getSide(w._a, w._b) !== "top" && getSide(w._b, w._a) !== "top" && Math.min(w._a.x, w._b.x) >= mcu.x);
  const powerGapWires = resolvedWires.filter((w) => getSide(w._a, w._b) === "top" || getSide(w._b, w._a) === "top");

  const wirePaths = resolvedWires
    .map((w, idx) => {
      const a = w._a;
      const b = w._b;
      const pinBlob = `${w.fromPin || ""} ${w.toPin || ""}`.toLowerCase();
      const color = WIRE_COLORS[w.color] || (/gnd|ground|black/.test(pinBlob) ? "#1e293b" : /vcc|5v|3\.3v|3v3|vin|power|red/.test(pinBlob) ? "#dc2626" : "#2563eb");
      const isHighlighted = !highlightId || a.id === highlightId || b.id === highlightId;
      const opacity = isHighlighted ? 1 : 0.16;
      const strokeW = highlightId && (a.id === highlightId || b.id === highlightId) ? 3.5 : 2.5;

      const sideA = getSide(a, b);
      const sideB = getSide(b, a);
      const p1 = nextPadPos(a, sideA);
      const p2 = nextPadPos(b, sideB);

      let d, lx, ly;
      const wireNum = idx + 1;
      if (sideA === "top" || sideB === "top") {
        const laneIdx = Math.max(0, powerGapWires.indexOf(w));
        const laneCount = Math.max(1, powerGapWires.length);
        const midY = (p1.y + p2.y) / 2 + (laneIdx - (laneCount - 1) / 2) * 11;
        d = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p1.x.toFixed(1)} ${midY.toFixed(1)} L ${p2.x.toFixed(1)} ${midY.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
        lx = (p1.x + p2.x) / 2;
        ly = midY;
      } else {
        const isLeft = Math.min(a.x, b.x) < mcu.x;
        const laneArr = isLeft ? leftGapWires : rightGapWires;
        const laneIdx = Math.max(0, laneArr.indexOf(w));
        const laneCount = Math.max(1, laneArr.length);
        const gapLeft = isLeft ? 214 : 508;
        const gapRight = isLeft ? 312 : 606;
        const laneX = gapLeft + 14 + ((laneIdx + 0.5) / laneCount) * (gapRight - gapLeft - 28);
        d = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${laneX.toFixed(1)} ${p1.y.toFixed(1)} L ${laneX.toFixed(1)} ${p2.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
        lx = laneX;
        ly = (p1.y + p2.y) / 2;
      }

      const fPin = String(w.fromPin || "SIG").slice(0, 7);
      const tPin = String(w.toPin || "PIN").slice(0, 7);
      const p1LabelX = sideA === "right" ? p1.x + 6 : sideA === "left" ? p1.x - 6 : p1.x + 5;
      const p1Anchor = sideA === "left" ? "end" : "start";
      const p2LabelX = sideB === "right" ? p2.x + 6 : sideB === "left" ? p2.x - 6 : p2.x + 5;
      const p2Anchor = sideB === "left" ? "end" : "start";

      return `<g opacity="${opacity}">
        <path d="${d}" fill="none" stroke="#ffffff" stroke-width="${strokeW + 2.8}" stroke-linejoin="round" stroke-linecap="round" opacity="0.92"/>
        <path d="${d}" fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-linejoin="round" stroke-linecap="round"/>
        <circle cx="${p1.x.toFixed(1)}" cy="${p1.y.toFixed(1)}" r="4.4" fill="#fbbf24" stroke="${color}" stroke-width="1.8"/>
        <circle cx="${p2.x.toFixed(1)}" cy="${p2.y.toFixed(1)}" r="4.4" fill="#fbbf24" stroke="${color}" stroke-width="1.8"/>
        <text x="${p1LabelX.toFixed(1)}" y="${(p1.y - 4.5).toFixed(1)}" font-size="7.6" font-weight="800" text-anchor="${p1Anchor}" fill="#0f172a" font-family="ui-monospace, monospace">${escapeHtml(fPin)}</text>
        <text x="${p2LabelX.toFixed(1)}" y="${(p2.y - 4.5).toFixed(1)}" font-size="7.6" font-weight="800" text-anchor="${p2Anchor}" fill="#0f172a" font-family="ui-monospace, monospace">${escapeHtml(tPin)}</text>
        <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="8.2" fill="${color}" stroke="#ffffff" stroke-width="1.6"/>
        <text x="${lx.toFixed(1)}" y="${(ly + 2.8).toFixed(1)}" font-size="8.2" font-weight="800" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif">${wireNum}</text>
      </g>`;
    })
    .join("");

  const nodesSvg = Array.from(rects.values())
    .map((m) => {
      const isMcu = m.role === "mcu";
      const isEsp = /esp|pi|pico/i.test(`${m.label || ""} ${m.id || ""}`);
      const style = ROLE_STYLES[m.role] || ROLE_STYLES.input;
      const fill = isMcu ? (isEsp ? "#1e293b" : "#0f766e") : style.fill;
      const stroke = isMcu ? (isEsp ? "#475569" : "#0d9488") : style.stroke;
      const titleColor = isMcu ? "#f8fafc" : "#0f172a";
      const subColor = isMcu ? "#cbd5e1" : "#475569";
      const dim = highlightId && highlightId !== m.id && !resolvedWires.some((w) => (w._a.id === highlightId && w._b.id === m.id) || (w._b.id === highlightId && w._a.id === m.id));
      const pins = (m.pins || []).slice(0, isMcu ? 6 : 2);
      const hasIcon = !isMcu && m.role !== "power";
      const pinText = isMcu
        ? pins.map((p, i) => `<text x="${m.x + 14}" y="${m.y + 84 + i * 16}" font-size="9.5" fill="#e2e8f0" font-family="ui-monospace, monospace">▪ ${escapeHtml(String(p).slice(0, 24))}</text>`).join("")
        : `<text x="${m.x + (m.role === "power" ? 54 : 12)}" y="${m.y + (m.role === "power" ? 52 : 76)}" font-size="9.2" fill="${subColor}" font-family="ui-monospace, monospace">${escapeHtml(pins.join(" · ").slice(0, m.role === "power" ? 44 : 28))}</text>`;

      const voltBadge = m.voltage
        ? `<rect x="${m.x + m.w - 56}" y="${m.y + 8}" width="46" height="16" rx="4" fill="#ffffff" stroke="${stroke}" stroke-opacity="0.5"/>
           <text x="${m.x + m.w - 33}" y="${m.y + 19}" font-size="8.4" font-weight="800" text-anchor="middle" fill="${isMcu ? "#0f766e" : stroke}" font-family="ui-monospace, monospace">${escapeHtml(String(m.voltage).slice(0, 7))}</text>`
        : "";

      return `<g class="svg-module" data-mod-id="${escapeHtml(m.id)}" style="cursor:pointer" opacity="${dim ? 0.35 : 1}">
        <rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="${isMcu ? 10 : 12}" fill="${fill}" stroke="${stroke}" stroke-width="${highlightId === m.id ? 3.2 : 1.9}"/>
        ${drawHardwareIcon(m)}
        <text x="${m.x + (m.role === "power" ? 54 : 12)}" y="${m.y + 19}" font-size="8.5" font-weight="800" fill="${isMcu ? "#99f6e4" : stroke}" letter-spacing="0.06em" font-family="system-ui, sans-serif">${style.tag}</text>
        ${voltBadge}
        <text x="${m.x + (m.role === "power" ? 54 : hasIcon ? 50 : 12)}" y="${m.y + (isMcu ? 42 : m.role === "power" ? 36 : 47)}" font-size="11.2" font-weight="700" fill="${titleColor}" font-family="system-ui, sans-serif">${escapeHtml(String(m.label || "").slice(0, m.role === "power" ? 34 : 21))}</text>
        ${pinText}
      </g>`;
    })
    .join("");

  const legendY = height - 18;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" id="JL-schematic-svg" role="img" aria-label="${escapeHtml(blueprint?.title || "Wiring Diagram")}">
    <defs>
      <pattern id="jlGrid" width="22" height="22" patternUnits="userSpaceOnUse">
        <path d="M 22 0 L 0 0 0 22" fill="none" stroke="#e2e8f0" stroke-width="0.7"/>
      </pattern>
    </defs>
    <rect width="${width}" height="${height}" rx="12" fill="#f8fafc"/>
    <rect width="${width}" height="${height}" rx="12" fill="url(#jlGrid)" opacity="0.75"/>
    <text x="20" y="28" font-size="13" font-weight="800" fill="#0f172a" font-family="system-ui, sans-serif">${escapeHtml(String(blueprint?.title || "Project Schematic").slice(0, 56))} — Real Wiring Schematic</text>
    <rect x="${width - 122}" y="12" width="102" height="22" rx="11" fill="#eff6ff" stroke="#2563eb" stroke-width="1"/>
    <text x="${width - 71}" y="26.5" font-size="10" font-weight="700" fill="#1d4ed8" text-anchor="middle" font-family="system-ui, sans-serif">${resolvedWires.length} WIRES TOTAL</text>
    ${nodesSvg}
    ${wirePaths}
    <!-- Color Legend -->
    <g font-size="9.5" font-weight="600" fill="#475569" font-family="system-ui, sans-serif">
      <circle cx="24" cy="${legendY - 3}" r="4" fill="#ef4444"/><text x="32" y="${legendY}">+5V / Power</text>
      <circle cx="116" cy="${legendY - 3}" r="4" fill="#334155"/><text x="124" y="${legendY}">GND (Common)</text>
      <circle cx="226" cy="${legendY - 3}" r="4" fill="#2563eb"/><text x="234" y="${legendY}">Sensor Signal</text>
      <circle cx="326" cy="${legendY - 3}" r="4" fill="#059669"/><text x="334" y="${legendY}">Output Control</text>
      <circle cx="436" cy="${legendY - 3}" r="4" fill="#d97706"/><text x="444" y="${legendY}">PWM / I2C Data</text>
      <text x="${width - 20}" y="${legendY}" text-anchor="end" fill="#64748b">Tap any module to isolate wires</text>
    </g>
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
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadPngFromSvg(svgMarkup, title = "jugaadlab-diagram") {
  return new Promise((resolve, reject) => {
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 42);
    const vbMatch = svgMarkup.match(/viewBox="0 0 (\d+) (\d+)"/);
    const w = vbMatch ? Number(vbMatch[1]) * 2 : 1640;
    const h = vbMatch ? Number(vbMatch[2]) * 2 : 960;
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
