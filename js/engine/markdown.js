/**
 * JugaadLab Studio v3 — Visual, XSS-Safe Markdown Renderer
 * Renders ChatGPT-style visual project guides with:
 * - Real online component/sensor photos (`image:token`, `PARTCARD:`, and auto-thumbnails in parts tables)
 * - 2-column image grids for consecutive images (Working States & Future Improvements)
 * - Vertical connected flowchart cards (`FLOW: Step 1 -> Step 2 -> ...`)
 * - Fenced code blocks (```lang ... ```) with copy & Real Circuit Run buttons
 * - Headings (#, ##, ###), Tags (`TAGS: ...`), Tables, Blockquotes, Lists, Safe links
 * - Everything is HTML-escaped BEFORE formatting — 0 XSS risk.
 */

import { isArduinoSketch } from "./virtual-runner.js";

// Real, verified hardware photos from Wikimedia Commons + curated STEM scene photos.
// `Special:FilePath/...?width=640` serves fast resized thumbnails with reliable HTTPS.
export const VISUAL_IMAGE_MAP = {
  // Scenes & project overviews
  project: "https://commons.wikimedia.org/wiki/Special:FilePath/Arduino%20Uno%20-%20R3.jpg?width=1200",
  electronics: "https://commons.wikimedia.org/wiki/Special:FilePath/Electronics-White-Breadboard.jpg?width=1000",
  circuit: "https://commons.wikimedia.org/wiki/Special:FilePath/Electronics-White-Breadboard.jpg?width=1000",
  robotics: "https://images.unsplash.com/photo-1535378917042-10a22c95931a?w=1000&q=80",
  coding: "https://images.unsplash.com/photo-1515879218367-8466d910aaa4?w=1000&q=80",
  science: "https://images.unsplash.com/photo-1532094349884-543bc11b234d?w=1000&q=80",
  solar: "https://images.unsplash.com/photo-1509391366360-2e959784a276?w=1000&q=80",
  smartdustbin: "https://images.unsplash.com/photo-1532996122724-e3c354a0b15b?w=1000&q=80",
  smarthome: "https://images.unsplash.com/photo-1558002038-1055907df827?w=1000&q=80",
  iot: "https://images.unsplash.com/photo-1518770660439-4636190af475?w=1000&q=80",
  plant: "https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?w=1000&q=80",
  car: "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?w=1000&q=80",
  radar: "https://images.unsplash.com/photo-1517077304055-6e89abbf09b0?w=1000&q=80",
  watertank: "https://images.unsplash.com/photo-1548839140-29a749e1cf4d?w=1000&q=80",
  drone: "https://images.unsplash.com/photo-1473968512647-3e447244af8f?w=1000&q=80",

  // Real electronic components & sensors
  arduino: "https://commons.wikimedia.org/wiki/Special:FilePath/Arduino%20Uno%20-%20R3.jpg?width=640",
  arduinouno: "https://commons.wikimedia.org/wiki/Special:FilePath/Arduino%20Uno%20-%20R3.jpg?width=640",
  arduinonano: "https://commons.wikimedia.org/wiki/Special:FilePath/Arduino_Nano.jpg?width=640",
  esp32: "https://commons.wikimedia.org/wiki/Special:FilePath/ESP32_Dev_Board.jpg?width=640",
  esp8266: "https://commons.wikimedia.org/wiki/Special:FilePath/NodeMCU_DEVKIT_1.0.jpg?width=640",
  nodemcu: "https://commons.wikimedia.org/wiki/Special:FilePath/NodeMCU_DEVKIT_1.0.jpg?width=640",
  sensor: "https://commons.wikimedia.org/wiki/Special:FilePath/SparkFun%20HC-SR04%20Ultrasonic-Sensor%2013959-01a.jpg?width=640",
  hcsr04: "https://commons.wikimedia.org/wiki/Special:FilePath/SparkFun%20HC-SR04%20Ultrasonic-Sensor%2013959-01a.jpg?width=640",
  ultrasonic: "https://commons.wikimedia.org/wiki/Special:FilePath/SparkFun%20HC-SR04%20Ultrasonic-Sensor%2013959-01a.jpg?width=640",
  servo: "https://commons.wikimedia.org/wiki/Special:FilePath/SG90_Micro_Servo.jpg?width=640",
  sg90: "https://commons.wikimedia.org/wiki/Special:FilePath/SG90_Micro_Servo.jpg?width=640",
  relay: "https://commons.wikimedia.org/wiki/Special:FilePath/1-channel_relay_module.jpg?width=640",
  oled: "https://commons.wikimedia.org/wiki/Special:FilePath/OLED_display_SSD1306.jpg?width=640",
  lcd: "https://commons.wikimedia.org/wiki/Special:FilePath/16x2_LCD_Display.jpg?width=640",
  buzzer: "https://commons.wikimedia.org/wiki/Special:FilePath/Active_buzzer_module.jpg?width=640",
  breadboard: "https://commons.wikimedia.org/wiki/Special:FilePath/Electronics-White-Breadboard.jpg?width=640",
  jumper: "https://commons.wikimedia.org/wiki/Special:FilePath/Jumper_wires_male-to-male.jpg?width=640",
  dht22: "https://commons.wikimedia.org/wiki/Special:FilePath/DHT22_sensor.jpg?width=640",
  dht11: "https://commons.wikimedia.org/wiki/Special:FilePath/DHT11_Temperature_and_Humidity_Sensor.jpg?width=640",
  mq2: "https://commons.wikimedia.org/wiki/Special:FilePath/MQ-2_Gas_Sensor.jpg?width=640",
  gas: "https://commons.wikimedia.org/wiki/Special:FilePath/MQ-2_Gas_Sensor.jpg?width=640",
  pir: "https://commons.wikimedia.org/wiki/Special:FilePath/HC-SR501_PIR_motion_sensor.jpg?width=640",
  ldr: "https://commons.wikimedia.org/wiki/Special:FilePath/Photoresistor_LDR.jpg?width=640",
  soil: "https://commons.wikimedia.org/wiki/Special:FilePath/Soil_moisture_sensor.jpg?width=640",
  rain: "https://commons.wikimedia.org/wiki/Special:FilePath/Rain_sensor_module.jpg?width=640",
  ir: "https://commons.wikimedia.org/wiki/Special:FilePath/IR_obstacle_avoidance_sensor.jpg?width=640",
  rfid: "https://commons.wikimedia.org/wiki/Special:FilePath/RFID-RC522.jpg?width=640",
  bluetooth: "https://commons.wikimedia.org/wiki/Special:FilePath/HC-05_Bluetooth_module.jpg?width=640",
  l298n: "https://commons.wikimedia.org/wiki/Special:FilePath/L298N_Motor_Driver_Module.jpg?width=640",
  led: "https://commons.wikimedia.org/wiki/Special:FilePath/Red_LED.jpg?width=640",
  resistor: "https://commons.wikimedia.org/wiki/Special:FilePath/1-4W_Carbon_Film_Resistors.jpg?width=640",
  battery: "https://commons.wikimedia.org/wiki/Special:FilePath/9V_battery.jpg?width=640",
  pump: "https://commons.wikimedia.org/wiki/Special:FilePath/Mini_submersible_water_pump.jpg?width=640",
  flame: "https://commons.wikimedia.org/wiki/Special:FilePath/Flame_sensor_module.jpg?width=640",
  mpu6050: "https://commons.wikimedia.org/wiki/Special:FilePath/MPU-6050_module.jpg?width=640",
  keypad: "https://commons.wikimedia.org/wiki/Special:FilePath/4x4_Matrix_Keypad.jpg?width=640",
  button: "https://commons.wikimedia.org/wiki/Special:FilePath/Tactile_push_button.jpg?width=640",
  potentiometer: "https://commons.wikimedia.org/wiki/Special:FilePath/Potentiometer_10k.jpg?width=640",
  dcmotor: "https://commons.wikimedia.org/wiki/Special:FilePath/DC_hobby_motor.jpg?width=640",
  stepper: "https://commons.wikimedia.org/wiki/Special:FilePath/28BYJ-48_stepper_motor.jpg?width=640",
  gps: "https://commons.wikimedia.org/wiki/Special:FilePath/NEO-6M_GPS_module.jpg?width=640",
  camera: "https://commons.wikimedia.org/wiki/Special:FilePath/ESP32-CAM.jpg?width=640",
};

const PART_KEYWORD_TOKENS = [
  [/hc-?sr04|ultrasonic|sonar/i, "hcsr04"],
  [/sg90|mg90|mg995|servo/i, "servo"],
  [/arduino\s*nano/i, "arduinonano"],
  [/arduino\s*uno|arduino/i, "arduino"],
  [/esp32-?cam/i, "camera"],
  [/esp32/i, "esp32"],
  [/esp8266|nodemcu/i, "esp8266"],
  [/relay/i, "relay"],
  [/oled|ssd1306/i, "oled"],
  [/lcd|16x2/i, "lcd"],
  [/buzzer|piezo/i, "buzzer"],
  [/breadboard/i, "breadboard"],
  [/jumper|dupont/i, "jumper"],
  [/dht\s*22/i, "dht22"],
  [/dht\s*11|dht/i, "dht11"],
  [/mq-?\d+|gas\s*sensor|smoke/i, "mq2"],
  [/pir|hc-?sr501|motion\s*sensor/i, "pir"],
  [/ldr|photoresistor|light\s*sensor/i, "ldr"],
  [/soil|moisture/i, "soil"],
  [/rain\s*sensor|water\s*sensor/i, "rain"],
  [/ir\s*(sensor|obstacle)|infrared/i, "ir"],
  [/rfid|rc522|nfc/i, "rfid"],
  [/bluetooth|hc-?05|hc-?06/i, "bluetooth"],
  [/l298n|motor\s*driver/i, "l298n"],
  [/resistor|ohm/i, "resistor"],
  [/water\s*pump|submersible|mini\s*pump/i, "pump"],
  [/flame|fire\s*sensor/i, "flame"],
  [/mpu-?6050|gyro|accel/i, "mpu6050"],
  [/keypad|4x4/i, "keypad"],
  [/push\s*button|switch|tactile/i, "button"],
  [/potentiometer|trimpot/i, "potentiometer"],
  [/stepper|28byj/i, "stepper"],
  [/dc\s*motor|bo\s*motor/i, "dcmotor"],
  [/gps|neo-?6m/i, "gps"],
  [/battery|power\s*supply|5v\s*adapter|18650|9v/i, "battery"],
  [/\bled\b/i, "led"],
  [/solar/i, "solar"],
  [/dustbin|trash\s*bin/i, "smartdustbin"],
];

function detectHardwareToken(text) {
  const s = String(text || "");
  for (const [re, token] of PART_KEYWORD_TOKENS) {
    if (re.test(s)) return token;
  }
  return "";
}

function visualImageUrl(source) {
  const key = String(source || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (VISUAL_IMAGE_MAP[key]) return VISUAL_IMAGE_MAP[key];
  const detected = detectHardwareToken(source);
  if (detected && VISUAL_IMAGE_MAP[detected]) return VISUAL_IMAGE_MAP[detected];
  return VISUAL_IMAGE_MAP.project;
}

function safeImageUrl(raw) {
  const source = String(raw || "").trim();
  if (/^image:/i.test(source)) return visualImageUrl(source.slice(6));
  try {
    const url = new URL(source);
    if (url.protocol !== "https:") return "";
    return url.href;
  } catch {
    return "";
  }
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Inline SVG fallback data URI when an external photo fails to load offline
const FALLBACK_IMG_ATTR = `onerror="this.onerror=null;this.classList.add('img-fallback-hidden');"`;

function formatInline(raw) {
  let text = escapeHtml(raw);
  const codeSpans = [];
  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeSpans.push(`<code class="md-code">${code}</code>`) - 1;
    return `\u0000CODE${idx}\u0000`;
  });
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
    return `<a class="md-link" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeSpans[Number(i)] || "");
  return text;
}

/** Converts common LLM LaTeX math (e.g. $$\mathbf{V = I \times R}$$, $\Omega$, \frac{V}{R}) to crisp readable Unicode. */
function cleanLatex(raw) {
  const convertExpr = (expr) =>
    String(expr || "")
      .replace(/\\(?:mathbf|mathrm|text|textit|textbf|operatorname)\{([^}]*)\}/g, "$1")
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1 / $2)")
      .replace(/\\sqrt\{([^}]*)\}/g, "√($1)")
      .replace(/\\times/g, "×")
      .replace(/\\cdot/g, "·")
      .replace(/\\div/g, "÷")
      .replace(/\\Omega/g, "Ω")
      .replace(/\\omega/g, "ω")
      .replace(/\\mu/g, "µ")
      .replace(/\\pi/g, "π")
      .replace(/\\theta/g, "θ")
      .replace(/\\alpha/g, "α")
      .replace(/\\beta/g, "β")
      .replace(/\\Delta/g, "Δ")
      .replace(/\\degree|\\circ/g, "°")
      .replace(/\\pm/g, "±")
      .replace(/\\approx/g, "≈")
      .replace(/\\neq/g, "≠")
      .replace(/\\leq/g, "≤")
      .replace(/\\geq/g, "≥")
      .replace(/\\rightarrow|\\to/g, "→")
      .replace(/\\propto/g, "∝")
      .replace(/\\infty/g, "∞")
      .replace(/\\left|\\right/g, "")
      .replace(/\\\\/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();

  let s = String(raw || "");
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => `\n**${convertExpr(expr)}**\n`);
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) => `\n**${convertExpr(expr)}**\n`);
  s = s.replace(/\\\(([^)]+?)\\\)/g, (_, expr) => convertExpr(expr));
  s = s.replace(/\$([^\n$]{1,60}?)\$/g, (full, expr) => {
    if (/^\d/.test(expr.trim()) && !/[\\=+\-*/^_Ω]/.test(expr)) return full;
    if (/\\[a-zA-Z]+|[=^_]|[a-zA-Z]/.test(expr)) return convertExpr(expr);
    return full;
  });
  return s;
}

function renderPartCard(tokenRaw, title, desc) {
  const token = String(tokenRaw || "").trim();
  const url = safeImageUrl(token.startsWith("https://") ? token : `image:${token}`);
  const fallbackIcon = escapeHtml((title || "P").replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "IC");
  return `<div class="md-part-card">
    <div class="md-part-thumb" data-fallback="${fallbackIcon}">
      <img src="${escapeHtml(url)}" alt="${escapeHtml(title)}" loading="lazy" referrerpolicy="no-referrer" ${FALLBACK_IMG_ATTR} />
    </div>
    <div class="md-part-info">
      <div class="md-part-title">${formatInline(title)}</div>
      <div class="md-part-desc">${formatInline(desc)}</div>
    </div>
  </div>`;
}

function renderFlowChart(stepsRaw) {
  const steps = String(stepsRaw || "")
    .split(/\s*(?:->|→|➜|➔)\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (steps.length < 2) return `<p class="md-p">${formatInline(stepsRaw)}</p>`;
  const nodes = steps.map((step, i) => {
    const tone = i % 3 === 0 ? "flow-a" : i % 3 === 1 ? "flow-b" : "flow-c";
    return `<div class="md-flow-step ${tone}"><span class="md-flow-num">${i + 1}</span><span>${formatInline(step)}</span></div>`;
  }).join(`<div class="md-flow-arrow" aria-hidden="true">↓</div>`);
  return `<div class="md-flow-box">${nodes}</div>`;
}

export function renderMarkdown(markdownText) {
  const input = cleanLatex(String(markdownText || "").replace(/\r\n/g, "\n"));
  const codeBlocks = [];
  const withPlaceholders = input.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const safeLang = escapeHtml((lang || "text").toLowerCase());
    const safeCode = escapeHtml(code.replace(/\n$/, ""));
    const testBtn = isArduinoSketch(code)
      ? `<button type="button" class="md-copy-btn md-test-btn" data-test-code="1">🔌 Real Circuit me Run</button>`
      : "";
    const html = `<div class="md-code-wrap"><div class="md-code-head"><span>${safeLang}</span><div class="md-code-actions">${testBtn}<button type="button" class="md-copy-btn" data-copy-code="1">Copy</button></div></div><pre class="md-pre"><code>${safeCode}</code></pre></div>`;
    const idx = codeBlocks.push(html) - 1;
    return `\n\u0000BLOCK${idx}\u0000\n`;
  });

  const lines = withPlaceholders.split("\n");
  const out = [];
  let imageCount = 0;
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) { out.push("</ul>"); inUl = false; }
    if (inOl) { out.push("</ol>"); inOl = false; }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^\u0000BLOCK(\d+)\u0000$/.test(trimmed)) {
      closeLists();
      const idx = Number(trimmed.match(/\d+/)[0]);
      out.push(codeBlocks[idx] || "");
      continue;
    }

    if (!trimmed) {
      closeLists();
      continue;
    }

    // Real photo side-by-side Component Card: PARTCARD: token | Title | Description
    const partCardMatch = trimmed.match(/^PARTCARD\s*:\s*([^|]+)\|([^|]+)\|(.+)$/i);
    if (partCardMatch) {
      closeLists();
      out.push(renderPartCard(partCardMatch[1].trim(), partCardMatch[2].trim(), partCardMatch[3].trim()));
      continue;
    }

    // Connected Working Flow Diagram: FLOW: Step 1 -> Step 2 -> Step 3
    const flowMatch = trimmed.match(/^FLOW\s*:\s*(.+)$/i);
    if (flowMatch) {
      closeLists();
      out.push(renderFlowChart(flowMatch[1]));
      continue;
    }

    // Compact tag row: TAGS: Beginner Friendly | Arduino | Low Cost
    const tagMatch = trimmed.match(/^(?:🏷️\s*)?TAGS?\s*:\s*(.+)$/i);
    if (tagMatch) {
      closeLists();
      const tags = tagMatch[1].split(/\s*\|\s*|\s*,\s*/).map((tag) => tag.trim()).filter(Boolean).slice(0, 8);
      out.push(`<div class="md-tags">${tags.map((tag, idx) => `<span class="md-tag md-tag-${idx % 5}">${formatInline(tag)}</span>`).join("")}</div>`);
      continue;
    }

    // Standalone markdown images — consecutive images auto-group into a crisp 2-column grid!
    const imageMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imageMatch) {
      closeLists();
      const batch = [];
      let j = i;
      while (j < lines.length) {
        const m = lines[j].trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
        if (!m) break;
        const url = safeImageUrl(m[2]);
        if (url) batch.push({ alt: m[1] || "Project visual", url });
        j += 1;
      }
      i = j - 1;
      if (batch.length === 1) {
        const isHero = imageCount === 0 ? " md-image-hero" : "";
        imageCount += 1;
        out.push(`<figure class="md-image-card${isHero}"><img src="${escapeHtml(batch[0].url)}" alt="${escapeHtml(batch[0].alt)}" loading="lazy" referrerpolicy="no-referrer" ${FALLBACK_IMG_ATTR} /><figcaption>${formatInline(batch[0].alt)}</figcaption></figure>`);
      } else if (batch.length > 1) {
        imageCount += batch.length;
        const items = batch.map((img) => {
          const parts = img.alt.split(/\s+[—–-]\s+/);
          const cap = parts.length > 1
            ? `<strong>${formatInline(parts[0])}</strong><span>${formatInline(parts.slice(1).join(" — "))}</span>`
            : `<strong>${formatInline(img.alt)}</strong>`;
          return `<figure class="md-img-grid-item"><img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.alt)}" loading="lazy" referrerpolicy="no-referrer" ${FALLBACK_IMG_ATTR} /><figcaption>${cap}</figcaption></figure>`;
        }).join("");
        out.push(`<div class="md-img-grid">${items}</div>`);
      }
      continue;
    }

    // GitHub-style tables — with automatic mini real photo thumbnails in Component columns!
    if (i + 1 < lines.length && trimmed.includes("|") && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
      closeLists();
      const cells = (value) => value.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
      const headers = cells(trimmed);
      const isPartsTable = headers.some((h) => /component|part|sensor|module/i.test(h));
      i += 1;
      const rows = [];
      while (i + 1 < lines.length && lines[i + 1].trim().includes("|")) rows.push(cells(lines[++i]));
      const bodyRows = rows.map((row) => {
        const tds = headers.map((h, idx) => {
          const rawCell = row[idx] || "";
          if (isPartsTable && idx === 0 && !/total/i.test(rawCell)) {
            const tok = detectHardwareToken(rawCell);
            if (tok && VISUAL_IMAGE_MAP[tok]) {
              return `<td class="md-td-part"><img class="md-mini-thumb" src="${escapeHtml(VISUAL_IMAGE_MAP[tok])}" alt="" loading="lazy" referrerpolicy="no-referrer" ${FALLBACK_IMG_ATTR} /><span>${formatInline(rawCell)}</span></td>`;
            }
          }
          return `<td>${formatInline(rawCell)}</td>`;
        }).join("");
        return `<tr>${tds}</tr>`;
      }).join("");
      out.push(`<div class="md-table-wrap"><table class="md-table"><thead><tr>${headers.map((cell) => `<th>${formatInline(cell)}</th>`).join("")}</tr></thead><tbody>${bodyRows}</tbody></table></div>`);
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      closeLists();
      const lvl = headingMatch[1].length;
      out.push(`<h${lvl + 1} class="md-h md-h-${lvl}">${formatInline(headingMatch[2])}</h${lvl + 1}>`);
      continue;
    }

    if (trimmed.startsWith(">")) {
      closeLists();
      out.push(`<blockquote class="md-quote">${formatInline(trimmed.replace(/^>\s?/, ""))}</blockquote>`);
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      if (inOl) { out.push("</ol>"); inOl = false; }
      if (!inUl) { out.push('<ul class="md-list">'); inUl = true; }
      out.push(`<li>${formatInline(trimmed.replace(/^[-*•]\s+/, ""))}</li>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (!inOl) { out.push('<ol class="md-list">'); inOl = true; }
      out.push(`<li>${formatInline(trimmed.replace(/^\d+\.\s+/, ""))}</li>`);
      continue;
    }

    closeLists();
    if (trimmed.startsWith("✅")) {
      out.push(`<div class="md-pill ok">${formatInline(trimmed)}</div>`);
    } else if (trimmed.startsWith("❌")) {
      out.push(`<div class="md-pill miss">${formatInline(trimmed)}</div>`);
    } else if (/^(?:⚠️|⚠|IMPORTANT|SAFETY NOTE|POWER NOTE)/i.test(trimmed)) {
      out.push(`<div class="md-pill warn">${formatInline(trimmed)}</div>`);
    } else {
      out.push(`<p class="md-p">${formatInline(trimmed)}</p>`);
    }
  }

  closeLists();
  return out.join("\n");
}
