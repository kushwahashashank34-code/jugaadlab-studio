/**
 * JugaadLab Studio — Real Circuit Visual Renderer (SVG, zero dependencies)
 *
 * Draws the EXACT parts and pin-to-pin wires from diagram.json (the same
 * circuit that runs in the Asli Circuit Lab) for the downloaded PDF report.
 *
 * Layout rules:
 *   - balanced left-to-right columns with guaranteed gaps → NO overlapping parts
 *   - every part shows its name + simple "ye karta hai" role
 *   - every wire is drawn in its own clear lane with a numbered badge, arrow,
 *     color and tooltip, plus a numbered "kaunsi wire kidhar" guide below
 */

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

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

const PART_ROLES = {
  "wokwi-arduino-uno": "Brain: code chalaata hai",
  "wokwi-arduino-nano": "Brain: code chalaata hai",
  "board-esp32-devkit-c-v4": "Brain + WiFi controller",
  "wokwi-potentiometer": "Value / level sense karta",
  "wokwi-pushbutton": "Button press detect karta",
  "wokwi-resistor": "Current rokta hai (safety)",
  "wokwi-led": "Light / status dikhata",
  "wokwi-relay-module": "Bada load ON/OFF karta",
  "wokwi-hc-sr04": "Distance measure karta",
  "wokwi-servo": "Motor ghumata hai",
  "wokwi-buzzer": "Alarm sound deta hai",
  "wokwi-gas-sensor": "Gas / smoke detect karta",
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
  white: "#cbd5e1",
};

const isBoard = (p) => /arduino|esp32|raspberry|stm32/i.test(String(p.type || ""));
const splitEnd = (token) => {
  const s = String(token || "");
  const i = s.indexOf(":");
  return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + 1)];
};
const isGnd = (s) => /gnd|ground/i.test(String(s || ""));
const isPower = (s) => /^(5v|3v3|vcc|vin|com)$/i.test(String(s || ""));

function realWires(diagram) {
  return (Array.isArray(diagram?.connections) ? diagram.connections : [])
    .filter((c) => Array.isArray(c) && c.length >= 2 && !String(c[0]).startsWith("$") && !String(c[1]).startsWith("$"));
}

/** Simple Hinglish purpose of a single wire, used in the PDF wiring table. */
export function describeWirePurpose(from, to) {
  const [, fp] = splitEnd(from);
  const [, tp] = splitEnd(to);
  if (isGnd(fp) || isGnd(tp)) return "Ground return (GND)";
  if (/^(no|nc)$/i.test(fp) || /^(no|nc)$/i.test(tp)) return "Relay switched output";
  if (isPower(fp) || isPower(tp)) return "Power supply (5V/3V3)";
  if (/trig/i.test(fp) || /trig/i.test(tp)) return "Ultrasonic trigger";
  if (/echo/i.test(fp) || /echo/i.test(tp)) return "Ultrasonic echo";
  if (/^(a\d|aout|sig)$/i.test(fp) || /^(a\d|aout|sig)$/i.test(tp)) return "Sensor reading";
  if (/led/i.test(from) || /led/i.test(to)) return "LED current path";
  return "Signal / control wire";
}

/** Exact numbered pin-to-pin wire list for the PDF wiring table. */
export function describeRealWires(diagram) {
  return realWires(diagram).map((c, i) => {
    const [from, to] = [String(c[0] || ""), String(c[1] || "")];
    const color = String(c[2] || "gray").toLowerCase();
    return { num: i + 1, from, to, color, purpose: describeWirePurpose(from, to), label: `${from} → ${to}` };
  });
}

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
  return {
    title: base,
    role: PART_ROLES[type] || "Circuit ka hissa",
    sub: bits.length ? `${p.id} · ${bits.join(" · ")}` : String(p.id || ""),
  };
}

/** Compute left-to-right topological depth for each part (0 = MCU board). */
function computeDepths(parts, wires, board) {
  const byId = new Map(parts.map((p) => [p.id, p]));
  const adj = new Map(parts.map((p) => [p.id, new Set()]));
  for (const w of wires) {
    const [fp] = splitEnd(w[0]);
    const [tp] = splitEnd(w[1]);
    if (byId.has(fp) && byId.has(tp)) {
      adj.get(fp).add(tp);
      adj.get(tp).add(fp);
    }
  }
  const depth = new Map([[board.id, 0]]);
  const queue = [board.id];
  while (queue.length) {
    const cur = queue.shift();
    for (const next of adj.get(cur) || []) {
      if (!depth.has(next)) { depth.set(next, depth.get(cur) + 1); queue.push(next); }
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const w of wires) {
      const [fp, fpin] = splitEnd(w[0]);
      const [tp, tpin] = splitEnd(w[1]);
      if (fp === board.id || tp === board.id || !byId.has(fp) || !byId.has(tp)) continue;
      if (isGnd(fpin) || isGnd(tpin)) continue;
      if (depth.get(fp) === depth.get(tp) && depth.get(tp) < 4) depth.set(tp, depth.get(fp) + 1);
    }
  }
  for (const p of parts) if (!depth.has(p.id)) depth.set(p.id, 1);
  return depth;
}

/**
 * Build a crisp, non-overlapping vector diagram of the real circuit.
 * @param {object} diagram { parts, connections } from buildWokwiDiagram()
 * @param {{width?:number,height?:number}} [opts]
 * @returns {string} standalone SVG markup (XSS-safe)
 */
export function buildRealCircuitSvg(diagram, opts = {}) {
  const W = Number(opts.width) || 1112;
  const H = Number(opts.height) || 780;
  const parts = (Array.isArray(diagram?.parts) ? diagram.parts : []).filter((p) => p && !String(p.id || "").startsWith("$"));
  const wires = realWires(diagram);
  const board = parts.find(isBoard) || parts[0];

  if (!parts.length) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#f8fafc"/><text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="20" fill="#64748b">No circuit parts</text></svg>`;
  }

  const depth = computeDepths(parts, wires, board);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const wireInfo = wires.map((w, i) => {
    const [fp, fpin] = splitEnd(w[0]);
    const [tp, tpin] = splitEnd(w[1]);
    return {
      num: i + 1,
      fp, fpin, tp, tpin,
      color: WIRE_COLORS[String(w[2] || "gray").toLowerCase()] || "#64748b",
      colorName: String(w[2] || "gray").toLowerCase(),
      purpose: describeWirePurpose(String(w[0] || ""), String(w[1] || "")),
    };
  }).filter((w) => byId.has(w.fp) && byId.has(w.tp));

  const headerH = 34, pad = 20;
  const compact = H < 700;
  const legendRows = compact ? 0 : Math.min(10, Math.ceil(wireInfo.length / 2));
  const legendH = compact ? 36 : 34 + legendRows * 15 + 8;
  const availW = W - 2 * pad;
  const availH = H - headerH - legendH - 2 * pad;

  // Card sizes driven by pin counts so pin labels never crowd or overlap.
  const PIN_STEP = Math.max(9, Math.min(16, Math.floor((availH - 70) / 18)));
  const CARD_HEAD = compact ? 36 : 44, CARD_MIN_H = compact ? 64 : 80;
  const cardW = (p) => (p.id === board.id ? (isBoard(p) && /esp32/i.test(p.type) ? 214 : 198) : 150);
  const pinCount = new Map();
  for (const w of wireInfo) {
    pinCount.set(`${w.fp}|${w.fpin}`, (pinCount.get(`${w.fp}|${w.fpin}`) || 0) + 1);
    pinCount.set(`${w.tp}|${w.tpin}`, (pinCount.get(`${w.tp}|${w.tpin}`) || 0) + 1);
  }
  const distinctPinCount = (p, side) => {
    const set = new Set();
    for (const w of wireInfo) {
      const da = depth.get(w.fp) ?? 0, db = depth.get(w.tp) ?? 0;
      if (w.fp === p.id && side === (p.id === board.id || da <= db ? "right" : "left")) set.add(w.fpin);
      if (w.tp === p.id && side === (p.id === board.id || da >= db ? "left" : "right")) set.add(w.tpin);
    }
    return Math.max(1, set.size);
  };
  const cardH = (p) => {
    const n = Math.max(distinctPinCount(p, "left"), distinctPinCount(p, "right"));
    return Math.max(CARD_MIN_H, CARD_HEAD + n * PIN_STEP + 12);
  };

  // Balanced visual columns: split any dense depth group into side-by-side
  // sub-columns so every card fits with generous vertical breathing room.
  const gapY = compact ? 12 : 20;
  const columns = [];
  const maxDepth = Math.max(...depth.values());
  for (let d = 0; d <= maxDepth; d++) {
    const group = parts.filter((p) => depth.get(p.id) === d).sort((a, b) => Number(a.top || 0) - Number(b.top || 0));
    let bucket = [], bucketH = 0;
    const flush = () => { if (bucket.length) { columns.push(bucket); bucket = []; bucketH = 0; } };
    for (const p of group) {
      const extra = (bucket.length ? gapY : 0) + cardH(p);
      if (bucket.length && bucketH + extra > availH) flush();
      bucket.push(p);
      bucketH += (bucket.length > 1 ? gapY : 0) + cardH(p);
    }
    flush();
  }
  const colOf = new Map();
  columns.forEach((col, i) => col.forEach((p) => colOf.set(p.id, i)));

  const sumColW = columns.reduce((s, col) => s + Math.max(...col.map(cardW)), 0);
  let gapX = columns.length > 1 ? Math.min(64, Math.floor((availW - sumColW) / (columns.length - 1))) : 64;
  const usedW = sumColW + gapX * (columns.length - 1);
  let x0 = pad + Math.max(0, (availW - usedW) / 2);

  // Place cards with guaranteed positive gaps both horizontally & vertically.
  const boxes = new Map();
  const colRight = [], colLeft = [];
  let x = x0;
  for (const col of columns) {
    const cw = Math.max(...col.map(cardW));
    const ch = col.reduce((s, p) => s + cardH(p), 0) + gapY * (col.length - 1);
    let y = headerH + pad + Math.max(0, (availH - ch) / 2);
    colLeft.push(x);
    for (const p of col) {
      boxes.set(p.id, { x, y, w: cardW(p), h: cardH(p), part: p });
      y += cardH(p) + gapY;
    }
    colRight.push(x + cw);
    x += cw + gapX;
  }
  const drawBottom = headerH + pad + availH;

  // Which edge of a card each used pin sits on; pins spread evenly on that edge.
  const keyOf = (id, pin) => `${id}|${pin}`;
  const pinSide = new Map();
  const pinsByEdge = new Map();
  for (const w of wireInfo) {
    const ca = colOf.get(w.fp), cb = colOf.get(w.tp);
    const sa = ca < cb ? "right" : "left";
    const sb = ca < cb ? "left" : ca === cb ? "right" : "right";
    for (const [id, pin, side] of [[w.fp, w.fpin, sa], [w.tp, w.tpin, sb]]) {
      if (id === board.id) pinSide.set(keyOf(id, pin), "right");
      else if (!pinSide.has(keyOf(id, pin))) pinSide.set(keyOf(id, pin), side);
      const ek = `${id}|${pinSide.get(keyOf(id, pin))}`;
      if (!pinsByEdge.has(ek)) pinsByEdge.set(ek, new Set());
      pinsByEdge.get(ek).add(pin);
    }
  }
  const anchors = new Map();
  for (const p of parts) {
    const b = boxes.get(p.id);
    for (const side of ["left", "right"]) {
      const pins = [...(pinsByEdge.get(`${p.id}|${side}`) || [])];
      const step = Math.min(PIN_STEP, Math.max(9, (b.h - CARD_HEAD - 10) / Math.max(1, pins.length)));
      const zoneH = pins.length * step;
      const zoneTop = b.y + CARD_HEAD + Math.max(2, (b.h - CARD_HEAD - zoneH) / 2);
      pins.forEach((pin, i) => {
        const ax = side === "right" ? b.x + b.w : b.x;
        const ay = Math.min(b.y + b.h - 5, zoneTop + (i + 0.5) * step);
        anchors.set(keyOf(p.id, pin), { x: ax, y: ay, side, pin });
      });
    }
  }

  const svg = [];
  svg.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui,-apple-system,'Noto Sans Devanagari',sans-serif">`);
  svg.push(`<defs>
    <linearGradient id="jlpBoard" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f766e"/><stop offset="100%" stop-color="#115e59"/></linearGradient>
    <filter id="jlpShadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#0f172a" flood-opacity="0.13"/></filter>
  </defs>`);
  svg.push(`<rect width="${W}" height="${H}" rx="12" fill="#f8fafc"/>`);
  svg.push(`<rect x="0" y="0" width="${W}" height="${headerH}" rx="12" fill="#eef2ff"/>`);
  svg.push(`<text x="${pad}" y="22" font-size="13.5" font-weight="800" fill="#1e3a8a">🔌 Asli Circuit — Har Part &amp; Har Wire Clear</text>`);
  svg.push(`<text x="${W - pad}" y="22" text-anchor="end" font-size="11.5" font-weight="700" fill="#475569">${parts.length} parts · ${wireInfo.length} wires · number badge = wiring guide</text>`);

  // Assign a separate lane to each wire crossing a column boundary;
  // long returns use a dedicated bottom bus so no wire crosses a part body.
  const laneGroups = new Map();
  const busWires = [];
  for (const w of wireInfo) {
    const a = anchors.get(keyOf(w.fp, w.fpin));
    const b = anchors.get(keyOf(w.tp, w.tpin));
    if (!a || !b) continue;
    const ca = colOf.get(w.fp), cb = colOf.get(w.tp);
    if (Math.abs(ca - cb) > 1) { w.route = "bus"; busWires.push(w); }
    else {
      const boundary = ca === cb ? ca : Math.min(ca, cb);
      const k = `${boundary}|${ca === cb ? "same" : "adj"}`;
      if (!laneGroups.has(k)) laneGroups.set(k, []);
      laneGroups.get(k).push(w);
      w.route = "lane"; w.boundary = boundary;
    }
  }
  const laneXMap = new Map();
  for (const [k, group] of laneGroups.entries()) {
    const [boundaryStr, mode] = k.split("|");
    const boundary = Number(boundaryStr);
    const left = colRight[boundary];
    const right = colLeft[boundary + 1] ?? (W - pad);
    group.sort((a, b) => (anchors.get(keyOf(a.fp, a.fpin))?.y || 0) - (anchors.get(keyOf(b.fp, b.fpin))?.y || 0));
    group.forEach((w, i) => {
      const frac = (i + 1) / (group.length + 1);
      laneXMap.set(w.num, mode === "same" ? left + 10 + frac * Math.max(14, right - left - 20) : left + frac * (right - left));
    });
  }

  // Bottom bus lanes for long connections (mostly GND returns).
  const busBase = drawBottom - 8;
  busWires.forEach((w, i) => {
    w.busY = busBase - (busWires.length - 1 - i) * 6.5;
  });

  const cardArray = [...boxes.values()];
  const cardClearance = (x, y) => Math.min(...cardArray.map((b) =>
    Math.hypot(Math.max(b.x - x, 0, x - (b.x + b.w)), Math.max(b.y - y, 0, y - (b.y + b.h)))));
  const placedBadges = [];
  const badgeAt = [];
  const badgeCandidates = [];
  for (const w of wireInfo) {
    const a = anchors.get(keyOf(w.fp, w.fpin));
    const b = anchors.get(keyOf(w.tp, w.tpin));
    if (!a || !b) continue;
    let d, segs;
    if (w.route === "bus") {
      const ax = a.side === "right" ? a.x + 9 : a.x - 9;
      const ex = b.side === "left" ? b.x - 9 : b.x + 9;
      d = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} H ${ax.toFixed(1)} V ${w.busY.toFixed(1)} H ${ex.toFixed(1)} V ${b.y.toFixed(1)} H ${b.x.toFixed(1)}`;
      segs = [[a.x, a.y, ax, a.y], [ax, a.y, ax, w.busY], [ax, w.busY, ex, w.busY], [ex, w.busY, ex, b.y], [ex, b.y, b.x, b.y]];
    } else {
      const lx = laneXMap.get(w.num) ?? (a.x + b.x) / 2;
      d = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} H ${lx.toFixed(1)} V ${b.y.toFixed(1)} H ${b.x.toFixed(1)}`;
      segs = [[a.x, a.y, lx, a.y], [lx, a.y, lx, b.y], [lx, b.y, b.x, b.y]];
    }
    svg.push(`<path d="${d}" fill="none" stroke="#ffffff" stroke-width="6.5" stroke-linejoin="round" opacity="0.95"/>`);
    svg.push(`<path d="${d}" fill="none" stroke="${w.color}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>`);
    // Direction arrow pointing into the destination pin.
    const dir = b.side === "right" ? -1 : 1;
    const tipX = b.x + dir * 5;
    svg.push(`<path d="M ${tipX.toFixed(1)} ${b.y.toFixed(1)} l ${(-dir * 7).toFixed(1)} -3.6 l 0 7.2 Z" fill="${w.color}"/>`);

    // Place the number badge on a clear stretch of the wire (away from cards/other badges).
    const candidates = [];
    for (const [x1, y1, x2, y2] of segs) {
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < 24) continue;
      for (const t of [0.15, 0.25, 0.35, 0.45, 0.5, 0.55, 0.65, 0.75, 0.85]) {
        candidates.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t });
      }
    }
    if (!candidates.length) candidates.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    badgeCandidates.push(candidates);
    let best = candidates[0], bestScore = -1e9;
    for (const c of candidates) {
      const cc = cardClearance(c.x, c.y);
      const bd = placedBadges.length ? Math.min(...placedBadges.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) : 40;
      const score = Math.min(cc, 16) * 8 + Math.min(bd, 26) * 2;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    placedBadges.push(best);
    badgeAt.push({ num: w.num, ...best, color: w.color, from: `${w.fp}:${w.fpin}`, to: `${w.tp}:${w.tpin}`, purpose: w.purpose });
  }
  // Local refinement: nudge badges along their own wire so no two badges touch.
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < badgeAt.length; i++) {
      let best = badgeAt[i], bestPenalty = -1e9;
      for (const c of badgeCandidates[i]) {
        const cc = cardClearance(c.x, c.y);
        let overlap = 0;
        for (let j = 0; j < badgeAt.length; j++) {
          if (j === i) continue;
          overlap += Math.max(0, 19 - Math.hypot(badgeAt[j].x - c.x, badgeAt[j].y - c.y));
        }
        const penalty = Math.min(cc, 14) * 6 - overlap * 4;
        if (penalty > bestPenalty) { bestPenalty = penalty; best = c; }
      }
      badgeAt[i].x = best.x; badgeAt[i].y = best.y;
    }
  }

  // Part cards: name + simple role + id/value (all XSS-safe).
  for (const p of parts) {
    const b = boxes.get(p.id);
    const isMc = p.id === board.id;
    const { title, role, sub } = partCaption(p);
    svg.push(`<g filter="url(#jlpShadow)" data-part="${esc(p.id)}"><title>${esc(title)} (${esc(p.id)}) — ${esc(role)}${sub ? ` · ${esc(sub)}` : ""}</title>`);
    svg.push(`<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w}" height="${b.h}" rx="9" fill="${isMc ? "url(#jlpBoard)" : "#ffffff"}" stroke="${isMc ? "#0d9488" : "#cbd5e1"}" stroke-width="1.7"/>`);
    if (!isMc) svg.push(`<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.w}" height="5" rx="2.5" fill="#38bdf8" opacity="0.85"/>`);
    svg.push(`<text x="${(b.x + b.w / 2).toFixed(1)}" y="${(b.y + 20).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="800" fill="${isMc ? "#ffffff" : "#0f172a"}">${esc(title).slice(0, 24)}</text>`);
    svg.push(`<text x="${(b.x + b.w / 2).toFixed(1)}" y="${(b.y + 34).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="${isMc ? "#99f6e4" : "#0369a1"}">${esc(role).slice(0, 30)}</text>`);
    if (b.h >= 92) {
      svg.push(`<text x="${(b.x + b.w / 2).toFixed(1)}" y="${(b.y + 47).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="600" fill="${isMc ? "#ccfbf1" : "#64748b"}">${esc(sub).slice(0, 30)}</text>`);
    }
    svg.push(`</g>`);
  }

  // Pin dots + labels on the outer side of each card (never over the card text).
  for (const w of wireInfo) {
    for (const [id, pin] of [[w.fp, w.fpin], [w.tp, w.tpin]]) {
      const a = anchors.get(keyOf(id, pin));
      if (!a) continue;
      svg.push(`<circle cx="${a.x.toFixed(1)}" cy="${a.y.toFixed(1)}" r="3.2" fill="#facc15" stroke="#0f172a" stroke-width="1"/>`);
      const tx = a.side === "right" ? a.x + 6 : a.x - 6;
      svg.push(`<text x="${tx.toFixed(1)}" y="${(a.y + 3).toFixed(1)}" text-anchor="${a.side === "right" ? "start" : "end"}" font-size="8.8" font-weight="800" font-family="ui-monospace,monospace" fill="#0f172a" stroke="#ffffff" stroke-width="2.6" paint-order="stroke">${esc(pin)}</text>`);
    }
  }

  // Numbered badges sit on the wire itself; hover shows exact pin-to-pin + purpose.
  for (const badge of badgeAt) {
    svg.push(`<g><title>${badge.num}. ${esc(badge.from)} → ${esc(badge.to)} (${esc(badge.purpose)})</title>`);
    svg.push(`<circle cx="${badge.x.toFixed(1)}" cy="${badge.y.toFixed(1)}" r="8.2" fill="#ffffff" stroke="${badge.color}" stroke-width="2"/>`);
    svg.push(`<text x="${badge.x.toFixed(1)}" y="${(badge.y + 3.2).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="800" fill="#0f172a">${badge.num}</text>`);
    svg.push(`</g>`);
  }

  // Footer: numbered "kaunsi wire kidhar" guide (compact color key in small previews).
  const footTop = H - legendH + 4;
  svg.push(`<line x1="${pad}" y1="${footTop - 6}" x2="${W - pad}" y2="${footTop - 6}" stroke="#cbd5e1" stroke-width="1"/>`);
  if (compact) {
    let kx = pad;
    for (const [color, name] of [["red", "Power 5V/3V3"], ["black", "Ground GND"], ["blue", "Sensor Signal"], ["green", "Control"], ["amber", "Trigger"]]) {
      svg.push(`<circle cx="${kx + 5}" cy="${footTop + 14}" r="5" fill="${WIRE_COLORS[color]}"/>`);
      svg.push(`<text x="${kx + 15}" y="${footTop + 18}" font-size="10.5" font-weight="700" fill="#475569">${name}</text>`);
      kx += name.length * 6.3 + 42;
    }
    svg.push(`<text x="${W - pad}" y="${footTop + 18}" text-anchor="end" font-size="10.5" font-weight="800" fill="#1e3a8a">Badges 1–${badgeAt.length} → wiring table</text>`);
  } else {
    svg.push(`<text x="${pad}" y="${footTop + 10}" font-size="11" font-weight="800" fill="#1e3a8a">Wire Guide — badge number se wire match karo (poora table Page 3 par):</text>`);
    const colW = (W - 2 * pad) / 2;
    wireInfo.slice(0, 20).forEach((w, i) => {
      const cx = pad + (i % 2) * colW;
      const cy = footTop + 27 + Math.floor(i / 2) * 15;
      svg.push(`<circle cx="${cx + 5}" cy="${cy - 3.5}" r="4.5" fill="${w.color}"/>`);
      svg.push(`<text x="${cx + 15}" y="${cy}" font-size="9.5" font-weight="700" font-family="ui-monospace,monospace" fill="#0f172a">${w.num}. ${esc(w.fp)}:${esc(w.fpin)} → ${esc(w.tp)}:${esc(w.tpin)}</text>`);
      svg.push(`<text x="${cx + colW - 8}" y="${cy}" text-anchor="end" font-size="8.8" font-weight="600" fill="#475569">${esc(w.purpose).slice(0, 22)}</text>`);
    });
  }

  svg.push(`</svg>`);
  return svg.join("");
}
