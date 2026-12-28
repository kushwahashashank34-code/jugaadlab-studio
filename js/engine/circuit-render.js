/**
 * JugaadLab Studio — Real Circuit Visual Renderer (SVG, zero dependencies)
 *
 * Draws the EXACT parts and pin-to-pin wires from diagram.json (the same
 * circuit that runs in the Asli Circuit Lab) so the downloaded PDF report
 * shows the very same real circuit, not a generic placeholder schematic.
 */

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const PART_SIZES = [
  [/arduino-uno/i, 180, 125],
  [/arduino-nano/i, 95, 55],
  [/esp32/i, 190, 65],
  [/potentiometer/i, 55, 55],
  [/pushbutton/i, 45, 45],
  [/resistor/i, 40, 22],
  [/led/i, 32, 22],
  [/relay/i, 72, 52],
  [/hc-sr04/i, 56, 42],
  [/servo/i, 56, 48],
  [/buzzer/i, 42, 42],
  [/gas-sensor/i, 60, 55],
];

const PART_LABELS = {
  "wokwi-arduino-uno": "Arduino Uno R3",
  "wokwi-arduino-nano": "Arduino Nano",
  "board-esp32-devkit-c-v4": "ESP32 DevKit C",
  "wokwi-potentiometer": "Sensor Knob",
  "wokwi-pushbutton": "Push Button",
  "wokwi-resistor": "Resistor",
  "wokwi-led": "LED",
  "wokwi-relay-module": "Relay Module",
  "wokwi-hc-sr04": "Ultrasonic HC-SR04",
  "wokwi-servo": "Servo Motor",
  "wokwi-buzzer": "Buzzer",
  "wokwi-gas-sensor": "Gas Sensor",
};

const WIRE_COLORS = {
  red: "#dc2626",
  black: "#1e293b",
  blue: "#2563eb",
  green: "#16a34a",
  amber: "#d97706",
  orange: "#ea580c",
  yellow: "#ca8a04",
  purple: "#7c3aed",
  gray: "#94a3b8",
  white: "#e2e8f0",
};

function partSize(p) {
  const type = String(p.type || "");
  let [w, h] = [56, 46];
  for (const [re, rw, rh] of PART_SIZES) {
    if (re.test(type)) { w = rw; h = rh; break; }
  }
  if (Math.abs(Number(p.rotate || 0) % 180) === 90) [w, h] = [h, w];
  return { w, h };
}

const isBoard = (p) => /arduino|esp32|raspberry|stm32/i.test(String(p.type || ""));

function partCaption(p) {
  const type = String(p.type || "");
  const base = PART_LABELS[type] || type.replace(/^wokwi-/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const a = p.attrs || {};
  const bits = [];
  if (a.label) bits.push(String(a.label));
  if (a.value) bits.push(`${a.value}${/resistor/i.test(type) ? "Ω" : ""}`);
  if (a.distance) bits.push(`${a.distance}cm`);
  if (a.ppm) bits.push(`${a.ppm}ppm`);
  if (a.color && !a.label) bits.push(String(a.color));
  return { title: base, sub: bits.length ? `${p.id} · ${bits.join(" · ")}` : String(p.id || "") };
}

function splitEnd(token) {
  const s = String(token || "");
  const i = s.indexOf(":");
  return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + 1)];
}

/**
 * Build a crisp vector diagram of the real circuit from diagram.json.
 * @param {object} diagram { parts, connections } from buildWokwiDiagram()
 * @param {{width?:number,height?:number}} [opts]
 * @returns {string} standalone SVG markup (XSS-safe)
 */
export function buildRealCircuitSvg(diagram, opts = {}) {
  const W = Number(opts.width) || 1084;
  const H = Number(opts.height) || 520;
  const allParts = Array.isArray(diagram?.parts) ? diagram.parts : [];
  const parts = allParts.filter((p) => p && !String(p.id || "").startsWith("$"));
  const connections = (Array.isArray(diagram?.connections) ? diagram.connections : [])
    .filter((c) => Array.isArray(c) && c.length >= 2 && !String(c[0]).startsWith("$") && !String(c[1]).startsWith("$"));
  const board = parts.find(isBoard) || parts[0];

  if (!parts.length) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#f8fafc"/><text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="20" fill="#64748b">No circuit parts</text></svg>`;
  }

  const sizes = new Map(parts.map((p) => [p.id, partSize(p)]));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of parts) {
    const { w, h } = sizes.get(p.id);
    const left = Number(p.left || 0), top = Number(p.top || 0);
    minX = Math.min(minX, left); minY = Math.min(minY, top);
    maxX = Math.max(maxX, left + w); maxY = Math.max(maxY, top + h);
  }
  const pad = 26, topBar = 32, bottomBar = 30;
  const spanX = Math.max(1, maxX - minX + 30);
  const spanY = Math.max(1, maxY - minY + 30);
  const scale = Math.min((W - 2 * pad) / spanX, (H - topBar - bottomBar - 2 * pad) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = topBar + pad + (H - topBar - bottomBar - 2 * pad - spanY * scale) / 2;
  const gx = (x) => offX + (Number(x || 0) - minX + 15) * scale;
  const gy = (y) => offY + (Number(y || 0) - minY + 15) * scale;

  // Assign every connected pin to the left or right edge of its part.
  const pinSide = new Map();
  const register = (partId, pin, side) => {
    const key = `${partId}|${pin}`;
    if (pinSide.get(key) === "left") return; // input side wins if used both ways
    pinSide.set(key, side);
  };
  for (const c of connections) {
    const [fp, fpin] = splitEnd(c[0]);
    const [tp, tpin] = splitEnd(c[1]);
    register(fp, fpin, fp === board?.id ? "right" : "right");
    register(tp, tpin, tp === board?.id ? "right" : "left");
  }

  const pinsByEdge = new Map();
  for (const [key, side] of pinSide.entries()) {
    const idx = key.lastIndexOf("|");
    const partId = key.slice(0, idx), pin = key.slice(idx + 1);
    const ekey = `${partId}|${side}`;
    if (!pinsByEdge.has(ekey)) pinsByEdge.set(ekey, []);
    pinsByEdge.get(ekey).push(pin);
  }

  const anchors = new Map();
  for (const [ekey, pins] of pinsByEdge.entries()) {
    const [partId, side] = ekey.split("|");
    const p = parts.find((q) => q.id === partId);
    if (!p) continue;
    const { w, h } = sizes.get(partId);
    const x = side === "right" ? gx(p.left) + w * scale : gx(p.left);
    pins.forEach((pin, i) => {
      const y = gy(p.top) + ((i + 1) / (pins.length + 1)) * h * scale;
      anchors.set(`${partId}|${pin}`, { x, y, side, pin });
    });
  }

  const svg = [];
  svg.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui,-apple-system,'Noto Sans Devanagari',sans-serif">`);
  svg.push(`<defs>
    <linearGradient id="jlpBoard" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f766e"/><stop offset="100%" stop-color="#115e59"/></linearGradient>
    <filter id="jlpShadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#0f172a" flood-opacity="0.16"/></filter>
  </defs>`);
  svg.push(`<rect width="${W}" height="${H}" rx="12" fill="#f8fafc"/>`);
  svg.push(`<rect x="0" y="0" width="${W}" height="${topBar}" rx="12" fill="#eef2ff"/>`);
  svg.push(`<text x="${pad}" y="21" font-size="13" font-weight="800" fill="#1e3a8a">🔌 Asli Circuit — Real Parts &amp; Pin-to-Pin Wiring</text>`);
  svg.push(`<text x="${W - pad}" y="21" text-anchor="end" font-size="11.5" font-weight="700" fill="#475569">${parts.length} parts · ${connections.length} wires</text>`);

  // Wires (behind parts)
  for (const c of connections) {
    const [fp, fpin] = splitEnd(c[0]);
    const [tp, tpin] = splitEnd(c[1]);
    const a = anchors.get(`${fp}|${fpin}`);
    const b = anchors.get(`${tp}|${tpin}`);
    if (!a || !b) continue;
    const color = WIRE_COLORS[String(c[2] || "gray").toLowerCase()] || "#64748b";
    const bend = Math.max(22, Math.abs(b.x - a.x) * 0.42);
    const d = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} C ${(a.x + bend).toFixed(1)} ${a.y.toFixed(1)}, ${(b.x - bend).toFixed(1)} ${b.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    svg.push(`<path d="${d}" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity="0.9"/>`);
    svg.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="3.1" stroke-linecap="round"/>`);
  }

  // Parts + pin labels
  for (const p of parts) {
    const { w, h } = sizes.get(p.id);
    const x = gx(p.left), y = gy(p.top), pw = w * scale, ph = h * scale;
    const isMc = isBoard(p);
    const { title, sub } = partCaption(p);
    svg.push(`<g filter="url(#jlpShadow)" data-part="${esc(p.id)}"><title>${esc(title)} (${esc(p.id)})${sub ? ` · ${esc(sub)}` : ""}</title>`);
    svg.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" rx="${isMc ? 8 : 7}" fill="${isMc ? "url(#jlpBoard)" : "#ffffff"}" stroke="${isMc ? "#0d9488" : "#cbd5e1"}" stroke-width="1.6"/>`);
    if (!isMc) svg.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${pw.toFixed(1)}" height="5" rx="2" fill="#38bdf8" opacity="0.75"/>`);
    const tiny = pw < 42 || ph < 28;
    svg.push(`<text x="${(x + pw / 2).toFixed(1)}" y="${(y + Math.max(tiny ? 12 : 16, ph * 0.42)).toFixed(1)}" text-anchor="middle" font-size="${isMc ? 11.5 : tiny ? 7.5 : 9.5}" font-weight="800" fill="${isMc ? "#ffffff" : "#0f172a"}">${esc(isMc || !tiny ? title : p.id).slice(0, tiny ? 14 : 30)}</text>`);
    if (sub && !tiny) svg.push(`<text x="${(x + pw / 2).toFixed(1)}" y="${(y + Math.max(30, ph * 0.42) + 13).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="600" fill="${isMc ? "#ccfbf1" : "#64748b"}">${esc(sub).slice(0, 36)}</text>`);
    svg.push(`</g>`);
  }

  // Pin dots & labels on top of parts
  const partMap = new Map(parts.map((p) => [p.id, p]));
  for (const [key, a] of anchors.entries()) {
    const partId = key.slice(0, key.lastIndexOf("|"));
    const p = partMap.get(partId);
    if (!p) continue;
    const { w, h } = sizes.get(partId);
    const tiny = w * scale < 42 || h * scale < 28;
    svg.push(`<circle cx="${a.x.toFixed(1)}" cy="${a.y.toFixed(1)}" r="${tiny ? 2.4 : 3}" fill="#facc15" stroke="#0f172a" stroke-width="1"/>`);
    const lx = a.side === "right" ? a.x - 5 : a.x + 5;
    const anchor = a.side === "right" ? "end" : "start";
    svg.push(`<text x="${lx.toFixed(1)}" y="${(a.y + 2.5).toFixed(1)}" text-anchor="${anchor}" font-size="${tiny ? 6.5 : 8}" font-weight="700" font-family="ui-monospace,monospace" fill="#0f172a" stroke="#ffffff" stroke-width="2.2" paint-order="stroke">${esc(a.pin)}</text>`);
  }

  // Legend
  const legend = [["red", "5V / VCC"], ["black", "GND"], ["blue", "Signal"], ["green", "Control"], ["amber", "Trigger"]];
  let lx = pad;
  for (const [color, name] of legend) {
    svg.push(`<circle cx="${lx}" cy="${H - 15}" r="4.5" fill="${WIRE_COLORS[color]}"/>`);
    svg.push(`<text x="${lx + 9}" y="${H - 11}" font-size="10" font-weight="700" fill="#475569">${name}</text>`);
    lx += name.length * 6.5 + 34;
  }
  svg.push(`</svg>`);
  return svg.join("");
}
