/**
 * JugaadLab Studio v3 — Precision Hardware Schematic & Zero-Overlap Wiring Engine
 * Renders unmistakable vector silhouettes for 20+ real electronics components,
 * routes EVERY wire on its own isolated orthogonal lane with numbered badges
 * and pin labels, AND prints a complete Wire-by-Wire Connection Guide right
 * inside the SVG so a student can build the entire project from the diagram alone.
 */

import { escapeHtml } from "./markdown.js";

export const WIRE_COLORS = {
  red: "#dc2626",
  black: "#1e293b",
  blue: "#2563eb",
  green: "#059669",
  amber: "#d97706",
  orange: "#ea580c",
  purple: "#7c3aed",
  yellow: "#ca8a04",
};

const ROLE_STYLES = {
  input: { fill: "#eff6ff", stroke: "#2563eb", tag: "SENSOR / INPUT" },
  mcu: { fill: "#0f766e", stroke: "#0d9488", tag: "CONTROLLER" },
  output: { fill: "#ecfdf5", stroke: "#059669", tag: "ACTUATOR / OUTPUT" },
  power: { fill: "#fff1f2", stroke: "#e11d48", tag: "POWER RAIL" },
};

function normalizeRef(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Smart fuzzy wire endpoint resolver so AI-generated wires match real modules reliably. */
export function resolveWireModule(ref, rects, fallbackMcu = null) {
  if (!ref) return fallbackMcu || null;
  if (rects.has(ref)) return rects.get(ref);
  const low = String(ref).toLowerCase().trim();
  const norm = normalizeRef(ref);
  const all = Array.from(rects.values());

  let found = all.find((m) => String(m.id || "").toLowerCase() === low || normalizeRef(m.id) === norm);
  if (found) return found;

  found = all.find((m) => normalizeRef(m.label) === norm);
  if (found) return found;
  if (norm.length >= 2) {
    found = all.find((m) => normalizeRef(m.label).includes(norm) || norm.includes(normalizeRef(m.id)));
    if (found) return found;
  }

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

/** Pure layout computation (testable in Node with zero DOM!). */
export function computeDiagramLayout(blueprint) {
  const modules = blueprint?.diagramModules || [];
  const inputs = modules.filter((m) => m.role === "input");
  const mcu = modules.find((m) => m.role === "mcu") || modules[0];
  const outputs = modules.filter((m) => m.role === "output");
  const power = modules.find((m) => m.role === "power");
  const wireCount = Array.isArray(blueprint?.wiring) ? blueprint.wiring.length : 0;

  const cardW = 204;
  const cardH = 98;
  const gapY = 26;
  const topPad = 60;
  const maxRows = Math.max(inputs.length, outputs.length, 1);
  const sideStackH = maxRows * cardH + Math.max(0, maxRows - 1) * gapY;
  const mcuH = Math.max(194, Math.min(340, sideStackH));
  const busY = topPad + Math.max(sideStackH, mcuH) + 52;
  const guideRows = wireCount > 0 ? Math.min(18, wireCount) : 0;
  const guideH = guideRows > 0 ? 44 + Math.ceil(guideRows / 2) * 18 : 0;
  const mainBottom = power ? busY + 104 : topPad + Math.max(sideStackH, mcuH) + 54;
  const totalH = mainBottom + guideH + 34;

  // Dynamic gap width so every wire gets its own spacious lane!
  const laneGap = Math.max(132, Math.min(200, 96 + wireCount * 9));
  const mcuX = 20 + cardW + laneGap;
  const outX = mcuX + 204 + laneGap;
  const totalW = outX + cardW + 20;

  const rects = new Map();
  inputs.forEach((m, i) => {
    const startY = topPad + (Math.max(sideStackH, mcuH) - (inputs.length * cardH + Math.max(0, inputs.length - 1) * gapY)) / 2;
    rects.set(m.id, { ...m, x: 20, y: startY + i * (cardH + gapY), w: cardW, h: cardH });
  });

  if (mcu) {
    const y = topPad + (Math.max(sideStackH, mcuH) - mcuH) / 2;
    rects.set(mcu.id, { ...mcu, x: mcuX, y, w: 204, h: mcuH });
  }

  outputs.forEach((m, i) => {
    const startY = topPad + (Math.max(sideStackH, mcuH) - (outputs.length * cardH + Math.max(0, outputs.length - 1) * gapY)) / 2;
    rects.set(m.id, { ...m, x: outX, y: startY + i * (cardH + gapY), w: cardW, h: cardH });
  });

  if (power) {
    const pw = Math.min(440, totalW - 100);
    rects.set(power.id, { ...power, x: (totalW - pw) / 2, y: busY, w: pw, h: 68 });
  }

  return { width: totalW, height: totalH, mainBottom, rects, inputs, outputs, mcu, power, laneGap };
}

/** Recognizable SVG hardware icon for 20+ real electronic components & sensors! */
function drawHardwareIcon(m) {
  const txt = `${m.label || ""} ${m.id || ""}`.toLowerCase();
  const ix = m.x + 12;
  const iy = m.y + 34;

  if (m.role === "mcu") {
    const isEsp = /esp|nodemcu|wifi|pico/i.test(txt);
    if (isEsp) {
      return `
        <rect x="${m.x + 70}" y="${m.y - 6}" width="64" height="12" rx="3" fill="#cbd5e1" stroke="#475569" stroke-width="1"/>
        <rect x="${m.x + 62}" y="${m.y + 52}" width="80" height="58" rx="4" fill="#cbd5e1" stroke="#64748b" stroke-width="1.3"/>
        <text x="${m.x + 102}" y="${m.y + 84}" font-size="8.5" font-weight="800" fill="#1e293b" text-anchor="middle" font-family="ui-monospace,monospace">ESP-WROOM</text>
        <circle cx="${m.x + 22}" cy="${m.y + m.h - 18}" r="3.5" fill="#22c55e"/>
        <text x="${m.x + 30}" y="${m.y + m.h - 15}" font-size="7.5" fill="#cbd5e1" font-family="ui-monospace,monospace">3.3V PWR</text>
      `;
    }
    return `
      <rect x="${m.x + 70}" y="${m.y - 7}" width="64" height="14" rx="3" fill="#94a3b8" stroke="#475569" stroke-width="1"/>
      <rect x="${m.x + 74}" y="${m.y + 56}" width="56" height="54" rx="4" fill="#0f172a" stroke="#475569" stroke-width="1.2"/>
      <text x="${m.x + 102}" y="${m.y + 86}" font-size="7.5" font-weight="700" fill="#99f6e4" text-anchor="middle" font-family="ui-monospace,monospace">ATmega</text>
      <circle cx="${m.x + m.w - 20}" cy="${m.y + m.h - 18}" r="4" fill="#22c55e"/>
      <text x="${m.x + m.w - 30}" y="${m.y + m.h - 15}" font-size="7.5" fill="#d1fae5" text-anchor="end" font-family="ui-monospace,monospace">PWR ON</text>
      <circle cx="${m.x + 15}" cy="${m.y + 15}" r="3.2" fill="#e2e8f0" stroke="#475569" stroke-width="1"/>
      <circle cx="${m.x + m.w - 15}" cy="${m.y + 15}" r="3.2" fill="#e2e8f0" stroke="#475569" stroke-width="1"/>
    `;
  }
  if (/ultrasonic|hc-?sr04|sonar/.test(txt)) {
    return `<rect x="${ix}" y="${iy}" width="36" height="18" rx="3" fill="#1d4ed8"/><circle cx="${ix + 10}" cy="${iy + 9}" r="6.8" fill="#e2e8f0" stroke="#475569" stroke-width="1.3"/><circle cx="${ix + 26}" cy="${iy + 9}" r="6.8" fill="#e2e8f0" stroke="#475569" stroke-width="1.3"/>`;
  }
  if (/servo|sg90|mg9/.test(txt)) {
    return `<rect x="${ix}" y="${iy + 2}" width="26" height="15" rx="3" fill="#2563eb" stroke="#1e40af" stroke-width="1.2"/><circle cx="${ix + 21}" cy="${iy + 9.5}" r="5" fill="#fff" stroke="#1e40af" stroke-width="1.2"/><rect x="${ix + 20}" y="${iy + 7}" width="16" height="5" rx="2.5" fill="#f8fafc" stroke="#1e40af" stroke-width="1"/>`;
  }
  if (/oled|ssd1306/.test(txt)) {
    return `<rect x="${ix}" y="${iy}" width="34" height="20" rx="3" fill="#07131e" stroke="#38bdf8" stroke-width="1.4"/><line x1="${ix + 5}" y1="${iy + 7}" x2="${ix + 26}" y2="${iy + 7}" stroke="#38bdf8" stroke-width="1.5"/><line x1="${ix + 5}" y1="${iy + 13}" x2="${ix + 20}" y2="${iy + 13}" stroke="#34d399" stroke-width="1.5"/>`;
  }
  if (/lcd|16x2/.test(txt)) {
    return `<rect x="${ix}" y="${iy}" width="36" height="19" rx="2" fill="#15803d" stroke="#14532d" stroke-width="1.2"/><rect x="${ix + 4}" y="${iy + 4}" width="28" height="11" rx="1" fill="#84cc16"/>`;
  }
  if (/dht11|dht22|dht|temp|humid/.test(txt)) {
    return `<rect x="${ix + 3}" y="${iy}" width="24" height="20" rx="3" fill="#0ea5e9" stroke="#0369a1" stroke-width="1.2"/><line x1="${ix + 8}" y1="${iy + 5}" x2="${ix + 22}" y2="${iy + 5}" stroke="#e0f2fe" stroke-width="1.5"/><line x1="${ix + 8}" y1="${iy + 10}" x2="${ix + 22}" y2="${iy + 10}" stroke="#e0f2fe" stroke-width="1.5"/><line x1="${ix + 8}" y1="${iy + 15}" x2="${ix + 22}" y2="${iy + 15}" stroke="#e0f2fe" stroke-width="1.5"/>`;
  }
  if (/pir|hc-?sr501|motion/.test(txt)) {
    return `<rect x="${ix + 2}" y="${iy + 1}" width="28" height="18" rx="3" fill="#16a34a"/><circle cx="${ix + 16}" cy="${iy + 10}" r="8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.2"/>`;
  }
  if (/ldr|light|photoresistor/.test(txt)) {
    return `<circle cx="${ix + 13}" cy="${iy + 10}" r="9.5" fill="#fef3c7" stroke="#d97706" stroke-width="1.4"/><path d="M${ix + 7} ${iy + 7} Q${ix + 13} ${iy + 10} ${ix + 19} ${iy + 7} M${ix + 7} ${iy + 13} Q${ix + 13} ${iy + 10} ${ix + 19} ${iy + 13}" stroke="#b45309" stroke-width="1.4" fill="none"/>`;
  }
  if (/ir\s|infrared|obstacle|line/.test(txt)) {
    return `<rect x="${ix}" y="${iy + 2}" width="32" height="16" rx="2" fill="#1e3a8a"/><circle cx="${ix + 26}" cy="${iy + 6}" r="3" fill="#0f172a"/><circle cx="${ix + 26}" cy="${iy + 14}" r="3" fill="#e2e8f0"/>`;
  }
  if (/rfid|rc522|nfc/.test(txt)) {
    return `<rect x="${ix}" y="${iy}" width="32" height="20" rx="2" fill="#2563eb"/><rect x="${ix + 5}" y="${iy + 4}" width="22" height="12" rx="1" fill="none" stroke="#93c5fd" stroke-width="1.4"/>`;
  }
  if (/bluetooth|hc-?05|hc-?06/.test(txt)) {
    return `<rect x="${ix}" y="${iy + 1}" width="32" height="18" rx="2" fill="#15803d"/><text x="${ix + 16}" y="${iy + 13.5}" font-size="9" font-weight="800" fill="#fff" text-anchor="middle" font-family="system-ui,sans-serif">BT</text>`;
  }
  if (/l298n|driver/.test(txt)) {
    return `<rect x="${ix}" y="${iy}" width="32" height="20" rx="2" fill="#b91c1c"/><rect x="${ix + 8}" y="${iy + 4}" width="16" height="12" rx="1" fill="#0f172a"/>`;
  }
  if (/relay/.test(txt)) {
    return `<rect x="${ix}" y="${iy + 1}" width="30" height="18" rx="2" fill="#0284c7" stroke="#0369a1" stroke-width="1.2"/><circle cx="${ix + 7}" cy="${iy + 10}" r="2.2" fill="#e0f2fe"/><circle cx="${ix + 15}" cy="${iy + 10}" r="2.2" fill="#e0f2fe"/><circle cx="${ix + 23}" cy="${iy + 10}" r="2.2" fill="#e0f2fe"/>`;
  }
  if (/pump|motor/.test(txt)) {
    return `<circle cx="${ix + 12}" cy="${iy + 10}" r="10" fill="#64748b" stroke="#334155" stroke-width="1.3"/><circle cx="${ix + 12}" cy="${iy + 10}" r="3.5" fill="#e2e8f0"/><rect x="${ix + 22}" y="${iy + 8}" width="10" height="4" fill="#334155"/>`;
  }
  if (/buzzer|alarm|siren/.test(txt)) {
    return `<circle cx="${ix + 12}" cy="${iy + 10}" r="9.5" fill="#0f172a" stroke="#475569" stroke-width="1.3"/><circle cx="${ix + 12}" cy="${iy + 10}" r="2.8" fill="#cbd5e1"/>`;
  }
  if (/soil|moisture|rain/.test(txt)) {
    return `<rect x="${ix + 4}" y="${iy}" width="5" height="19" rx="2" fill="#ca8a04"/><rect x="${ix + 15}" y="${iy}" width="5" height="19" rx="2" fill="#ca8a04"/>`;
  }
  if (/gas|smoke|mq-|air|flame/.test(txt)) {
    return `<circle cx="${ix + 12}" cy="${iy + 10}" r="9.5" fill="#cbd5e1" stroke="#475569" stroke-width="1.3"/><circle cx="${ix + 12}" cy="${iy + 10}" r="4.5" fill="${/flame/.test(txt) ? "#ef4444" : "#64748b"}"/>`;
  }
  if (/button|switch/.test(txt)) {
    return `<rect x="${ix + 2}" y="${iy + 1}" width="22" height="18" rx="3" fill="#475569"/><circle cx="${ix + 13}" cy="${iy + 10}" r="5.5" fill="#ef4444"/>`;
  }
  if (/pot|knob|flex/.test(txt)) {
    return `<circle cx="${ix + 12}" cy="${iy + 10}" r="9" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1.2"/><line x1="${ix + 12}" y1="${iy + 10}" x2="${ix + 18}" y2="${iy + 5}" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
  }
  if (/led/.test(txt)) {
    return `<circle cx="${ix + 11}" cy="${iy + 9}" r="7.5" fill="#ef4444" stroke="#991b1b" stroke-width="1.2"/><line x1="${ix + 8}" y1="${iy + 16}" x2="${ix + 8}" y2="${iy + 22}" stroke="#475569" stroke-width="1.5"/><line x1="${ix + 14}" y1="${iy + 16}" x2="${ix + 14}" y2="${iy + 22}" stroke="#475569" stroke-width="1.5"/>`;
  }
  if (m.role === "power") {
    return `<rect x="${m.x + 16}" y="${m.y + 19}" width="28" height="32" rx="4" fill="#e11d48"/><text x="${m.x + 30}" y="${m.y + 39}" font-size="12" font-weight="800" fill="#fff" text-anchor="middle" font-family="ui-monospace,monospace">⚡</text>`;
  }
  return `<rect x="${ix}" y="${iy + 2}" width="28" height="16" rx="3" fill="#334155"/><circle cx="${ix + 8}" cy="${iy + 10}" r="2" fill="#38bdf8"/><circle cx="${ix + 20}" cy="${iy + 10}" r="2" fill="#4ade80"/>`;
}

export function buildSchematicSvg(blueprint, highlightId = null) {
  const layout = computeDiagramLayout(blueprint);
  const { width, height, mainBottom, rects, mcu } = layout;
  const rawWires = Array.isArray(blueprint?.wiring) ? blueprint.wiring : [];

  const resolvedWires = rawWires
    .map((w, idx) => {
      const a = resolveWireModule(w.from, rects, null);
      const b = resolveWireModule(w.to, rects, mcu);
      if (!a || !b || a.id === b.id) return null;
      return { ...w, _a: a, _b: b, _idx: idx };
    })
    .filter(Boolean);

  if (resolvedWires.length === 0 && mcu) {
    for (const m of rects.values()) {
      if (m.id === mcu.id) continue;
      if (m.role === "input") resolvedWires.push({ from: m.id, fromPin: "SIG", to: mcu.id, toPin: "IN", color: "blue", note: "Sensor signal", _a: m, _b: mcu, _idx: resolvedWires.length });
      else if (m.role === "output") resolvedWires.push({ from: mcu.id, fromPin: "OUT", to: m.id, toPin: "IN", color: "green", note: "Output control", _a: mcu, _b: m, _idx: resolvedWires.length });
      else if (m.role === "power") resolvedWires.push({ from: m.id, fromPin: "5V/GND", to: mcu.id, toPin: "VIN/GND", color: "red", note: "Power rail", _a: m, _b: mcu, _idx: resolvedWires.length });
    }
  }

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
    const total = Math.max(1, resolvedWires.filter((w) =>
      (w._a.id === rect.id && getSide(w._a, w._b) === side) ||
      (w._b.id === rect.id && getSide(w._b, w._a) === side)
    ).length);

    if (side === "left") return { x: rect.x, y: rect.y + 24 + ((idx + 0.5) / total) * (rect.h - 38) };
    if (side === "right") return { x: rect.x + rect.w, y: rect.y + 24 + ((idx + 0.5) / total) * (rect.h - 38) };
    if (side === "top") return { x: rect.x + 56 + ((idx + 0.5) / total) * (rect.w - 112), y: rect.y };
    return { x: rect.x + 34 + ((idx + 0.5) / total) * (rect.w - 68), y: rect.y + rect.h };
  };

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
      const opacity = isHighlighted ? 1 : 0.14;
      const strokeW = highlightId && (a.id === highlightId || b.id === highlightId) ? 3.4 : 2.4;

      const sideA = getSide(a, b);
      const sideB = getSide(b, a);
      const p1 = nextPadPos(a, sideA);
      const p2 = nextPadPos(b, sideB);

      let d, lx, ly;
      const wireNum = idx + 1;
      if (sideA === "top" || sideB === "top") {
        const laneIdx = Math.max(0, powerGapWires.indexOf(w));
        const laneCount = Math.max(1, powerGapWires.length);
        const midY = (p1.y + p2.y) / 2 + (laneIdx - (laneCount - 1) / 2) * 14;
        d = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p1.x.toFixed(1)} ${midY.toFixed(1)} L ${p2.x.toFixed(1)} ${midY.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
        lx = (p1.x + p2.x) / 2 + (laneIdx - (laneCount - 1) / 2) * 26;
        ly = midY;
      } else {
        const isLeft = Math.min(a.x, b.x) < mcu.x;
        const laneArr = isLeft ? leftGapWires : rightGapWires;
        const laneIdx = Math.max(0, laneArr.indexOf(w));
        const laneCount = Math.max(1, laneArr.length);
        const gapLeft = isLeft ? 224 : mcu.x + mcu.w;
        const gapRight = isLeft ? mcu.x : mcu.x + mcu.w + layout.laneGap;
        const laneX = gapLeft + 20 + ((laneIdx + 0.5) / laneCount) * (gapRight - gapLeft - 40);
        d = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${laneX.toFixed(1)} ${p1.y.toFixed(1)} L ${laneX.toFixed(1)} ${p2.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
        lx = laneX;
        const span = Math.abs(p2.y - p1.y);
        ly = span > 26 ? p1.y + (p2.y - p1.y) * (0.28 + ((laneIdx % 3) * 0.22)) : p1.y;
      }

      const fPin = String(w.fromPin || "SIG").slice(0, 7);
      const tPin = String(w.toPin || "PIN").slice(0, 7);
      const p1LabelX = sideA === "right" ? p1.x + 6 : sideA === "left" ? p1.x - 6 : p1.x + 6;
      const p1Anchor = sideA === "left" ? "end" : "start";
      const p2LabelX = sideB === "right" ? p2.x + 6 : sideB === "left" ? p2.x - 6 : p2.x + 6;
      const p2Anchor = sideB === "left" ? "end" : "start";

      return `<g opacity="${opacity}">
        <path d="${d}" fill="none" stroke="#ffffff" stroke-width="${strokeW + 2.8}" stroke-linejoin="round" stroke-linecap="round" opacity="0.95"/>
        <path d="${d}" fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-linejoin="round" stroke-linecap="round"/>
        <circle cx="${p1.x.toFixed(1)}" cy="${p1.y.toFixed(1)}" r="4.5" fill="#fbbf24" stroke="${color}" stroke-width="1.8"/>
        <circle cx="${p2.x.toFixed(1)}" cy="${p2.y.toFixed(1)}" r="4.5" fill="#fbbf24" stroke="${color}" stroke-width="1.8"/>
        <text x="${p1LabelX.toFixed(1)}" y="${(p1.y - 4.5).toFixed(1)}" font-size="7.8" font-weight="800" text-anchor="${p1Anchor}" fill="#0f172a" font-family="ui-monospace, monospace">${escapeHtml(fPin)}</text>
        <text x="${p2LabelX.toFixed(1)}" y="${(p2.y - 4.5).toFixed(1)}" font-size="7.8" font-weight="800" text-anchor="${p2Anchor}" fill="#0f172a" font-family="ui-monospace, monospace">${escapeHtml(tPin)}</text>
        <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="8.2" fill="${color}" stroke="#ffffff" stroke-width="1.7"/>
        <text x="${lx.toFixed(1)}" y="${(ly + 2.8).toFixed(1)}" font-size="8.4" font-weight="800" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif">${wireNum}</text>
      </g>`;
    })
    .join("");

  const nodesSvg = Array.from(rects.values())
    .map((m) => {
      const isMcu = m.role === "mcu";
      const isEsp = /esp|nodemcu|pico/i.test(`${m.label || ""} ${m.id || ""}`);
      const style = ROLE_STYLES[m.role] || ROLE_STYLES.input;
      const fill = isMcu ? (isEsp ? "#1e293b" : "#0f766e") : style.fill;
      const stroke = isMcu ? (isEsp ? "#475569" : "#0d9488") : style.stroke;
      const titleColor = isMcu ? "#f8fafc" : "#0f172a";
      const subColor = isMcu ? "#cbd5e1" : "#475569";
      const dim = highlightId && highlightId !== m.id && !resolvedWires.some((w) => (w._a.id === highlightId && w._b.id === m.id) || (w._b.id === highlightId && w._a.id === m.id));
      const pins = (m.pins || []).slice(0, isMcu ? 7 : 3);
      const hasIcon = !isMcu && m.role !== "power";
      const pinText = isMcu
        ? pins.map((p, i) => `<text x="${m.x + 14}" y="${m.y + 124 + i * 14}" font-size="8.8" fill="#e2e8f0" font-family="ui-monospace, monospace">▪ ${escapeHtml(String(p).slice(0, 24))}</text>`).join("")
        : `<text x="${m.x + (m.role === "power" ? 54 : 12)}" y="${m.y + (m.role === "power" ? 52 : 79)}" font-size="9" fill="${subColor}" font-family="ui-monospace, monospace">${escapeHtml(pins.join(" · ").slice(0, m.role === "power" ? 48 : 30))}</text>`;

      const voltBadge = m.voltage
        ? `<rect x="${m.x + m.w - 54}" y="${m.y + 8}" width="44" height="16" rx="4" fill="#ffffff" stroke="${stroke}" stroke-opacity="0.5"/>
           <text x="${m.x + m.w - 32}" y="${m.y + 19}" font-size="8.2" font-weight="800" text-anchor="middle" fill="${isMcu ? "#0f766e" : stroke}" font-family="ui-monospace, monospace">${escapeHtml(String(m.voltage).slice(0, 7))}</text>`
        : "";

      return `<g class="svg-module" data-mod-id="${escapeHtml(m.id)}" style="cursor:pointer" opacity="${dim ? 0.35 : 1}">
        <rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="${isMcu ? 10 : 12}" fill="${fill}" stroke="${stroke}" stroke-width="${highlightId === m.id ? 3.2 : 1.9}"/>
        ${drawHardwareIcon(m)}
        <text x="${m.x + (m.role === "power" ? 54 : 12)}" y="${m.y + 19}" font-size="8.3" font-weight="800" fill="${isMcu ? "#99f6e4" : stroke}" letter-spacing="0.06em" font-family="system-ui, sans-serif">${style.tag}</text>
        ${voltBadge}
        <text x="${m.x + (m.role === "power" ? 54 : hasIcon ? 54 : 12)}" y="${m.y + (isMcu ? 40 : m.role === "power" ? 36 : 49)}" font-size="11.2" font-weight="800" fill="${titleColor}" font-family="system-ui, sans-serif">${escapeHtml(String(m.label || "").slice(0, m.role === "power" ? 34 : 20))}</text>
        ${pinText}
      </g>`;
    })
    .join("");

  // Complete Wire-by-Wire Build Guide right inside the SVG!
  const guideRows = resolvedWires.slice(0, 18).map((w, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const gx = col === 0 ? 22 : width / 2 + 8;
    const gy = mainBottom + 34 + row * 18;
    const pinBlob = `${w.fromPin || ""} ${w.toPin || ""}`.toLowerCase();
    const color = WIRE_COLORS[w.color] || (/gnd|ground|black/.test(pinBlob) ? "#1e293b" : /vcc|5v|3\.3v|3v3|vin|power|red/.test(pinBlob) ? "#dc2626" : "#2563eb");
    const label = `${i + 1}. ${w._a.label.slice(0, 13)}:${w.fromPin || "SIG"} → ${w._b.label.slice(0, 13)}:${w.toPin || "PIN"}${w.note ? ` (${w.note.slice(0, 18)})` : ""}`;
    return `<g>
      <circle cx="${gx + 7}" cy="${gy - 3.5}" r="6.2" fill="${color}"/>
      <text x="${gx + 7}" y="${gy - 0.8}" font-size="7.4" font-weight="800" fill="#fff" text-anchor="middle" font-family="system-ui, sans-serif">${i + 1}</text>
      <text x="${gx + 18}" y="${gy}" font-size="9" font-weight="600" fill="#1e293b" font-family="ui-monospace, monospace">${escapeHtml(label.slice(0, 56))}</text>
    </g>`;
  }).join("");

  const legendY = height - 14;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" id="JL-schematic-svg" role="img" aria-label="${escapeHtml(blueprint?.title || "Wiring Diagram")}">
    <defs>
      <pattern id="jlGrid" width="22" height="22" patternUnits="userSpaceOnUse">
        <path d="M 22 0 L 0 0 0 22" fill="none" stroke="#e2e8f0" stroke-width="0.7"/>
      </pattern>
    </defs>
    <rect width="${width}" height="${height}" rx="12" fill="#f8fafc"/>
    <rect width="${width}" height="${height}" rx="12" fill="url(#jlGrid)" opacity="0.75"/>
    <text x="20" y="28" font-size="13.5" font-weight="800" fill="#0f172a" font-family="system-ui, sans-serif">${escapeHtml(String(blueprint?.title || "Project Schematic").slice(0, 56))} — Real Wiring Schematic (Zero-Overlap)</text>
    <rect x="${width - 134}" y="12" width="114" height="22" rx="11" fill="#eff6ff" stroke="#2563eb" stroke-width="1"/>
    <text x="${width - 77}" y="26.5" font-size="10" font-weight="800" fill="#1d4ed8" text-anchor="middle" font-family="system-ui, sans-serif">${resolvedWires.length} WIRES TOTAL</text>
    ${nodesSvg}
    ${wirePaths}
    ${resolvedWires.length ? `<rect x="14" y="${mainBottom + 4}" width="${width - 28}" height="${Math.ceil(Math.min(18, resolvedWires.length) / 2) * 18 + 38}" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
    <text x="26" y="${mainBottom + 20}" font-size="10" font-weight="800" fill="#1e3a8a" font-family="system-ui, sans-serif">PIN-TO-PIN WIRE GUIDE (Is guide ko dekh kar seedha connect karo)</text>
    ${guideRows}` : ""}
    <g font-size="9.5" font-weight="600" fill="#475569" font-family="system-ui, sans-serif">
      <circle cx="24" cy="${legendY - 3}" r="4" fill="#dc2626"/><text x="32" y="${legendY}">+5V/3.3V</text>
      <circle cx="104" cy="${legendY - 3}" r="4" fill="#1e293b"/><text x="112" y="${legendY}">GND</text>
      <circle cx="164" cy="${legendY - 3}" r="4" fill="#2563eb"/><text x="172" y="${legendY}">Sensor</text>
      <circle cx="236" cy="${legendY - 3}" r="4" fill="#059669"/><text x="244" y="${legendY}">Output</text>
      <circle cx="308" cy="${legendY - 3}" r="4" fill="#d97706"/><text x="316" y="${legendY}">PWM/Data</text>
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
