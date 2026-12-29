/**
 * JugaadLab Studio — Modular Maker Tools Engine (Pure JS, Zero Dependencies)
 * Powers: Resistor Reader, Battery Calculator, Box Cutout SVG, Kit Project Finder,
 * India Buy Links, Board Converter, Code Line Teacher, Badges, A3 Poster,
 * School Report (DOCX/Print), .ino/.py Download, Error Fixer, and Suggestion Cards.
 */

import { PARTS_CATALOG } from "../data/parts.js";
import { BLUEPRINT_LIST } from "../data/blueprints.js";
import { isPartOwned } from "./matcher.js";
import { buildSchematicSvg } from "./diagram.js";

/* ================= 1. Interactive Suggestion Cards ================= */
export function extractSuggestions(rawText = "") {
  let cleanText = String(rawText || "");
  let suggestions = [];

  // Primary: explicit ```suggestions JSON block
  const blockMatch = cleanText.match(/```suggestions\s*([\s\S]*?)```/i);
  if (blockMatch) {
    cleanText = cleanText.replace(blockMatch[0], "").trim();
    try {
      const parsed = JSON.parse(blockMatch[1]);
      if (Array.isArray(parsed)) {
        suggestions = parsed
          .slice(0, 10)
          .filter((s) => s && (s.title || s.label))
          .map((s) => ({
            title: String(s.title || s.label).slice(0, 80),
            sub: String(s.sub || s.description || "").slice(0, 110),
            prompt: String(s.prompt || `${s.title || s.label} — is project ko detail me samjhao aur build blueprint banao`).slice(0, 260),
          }));
      }
    } catch {
      suggestions = [];
    }
  }
  // Strip any partial unclosed ```suggestions block while streaming
  cleanText = cleanText.replace(/```suggestions[\s\S]*$/i, "").trim();

  // Fallback: auto-detect numbered lists of bold items OR `### 1. Title` headings
  if (suggestions.length === 0 && !/```/.test(cleanText)) {
    const lines = cleanText.split("\n");
    const items = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const mBold = line.match(/^\s*\d+[\.)]\s*\*\*([^*]{3,65})\*\*(?:\s*[—\-:–]\s*(.{4,110}))?/);
      const mHeading = !mBold && line.match(/^\s*#{2,4}\s*\d+[\.)]\s*([^#\n]{3,65})$/);
      if (mBold) {
        const title = mBold[1].trim();
        const sub = (mBold[2] || "").replace(/\*\*/g, "").trim();
        items.push({
          title,
          sub,
          prompt: `${title} — iske baare me poora detail batao aur iska blueprint, parts, diagram & code banao`,
        });
      } else if (mHeading) {
        const title = mHeading[1].replace(/\*\*/g, "").trim();
        const nextLine = (lines[i + 1] || "").trim().replace(/^[*\-•]\s*/, "").replace(/\*\*/g, "");
        items.push({
          title,
          sub: nextLine.slice(0, 95),
          prompt: `${title} — iske baare me poora detail batao aur iska blueprint, parts, diagram & code banao`,
        });
      }
    }
    if (items.length >= 3 && items.length <= 10) {
      suggestions = items;
    }
  }

  return { cleanText, suggestions };
}

/* ================= 2. Slash Commands (#35) ================= */
export const SLASH_COMMANDS = [
  { cmd: "/code", icon: "💻", label: "Code do", desc: "Full working, commented beginner code", prompt: "Is project ka complete, clean aur beginner-friendly working code do with explanation." },
  { cmd: "/wiring", icon: "🔌", label: "Wiring Guide", desc: "Step-by-step pin connections", prompt: "Is project ka step-by-step pin-to-pin wiring connection detail me samjhao." },
  { cmd: "/viva", icon: "🎤", label: "Viva Questions", desc: "Top exhibition Q&A + answers", prompt: "Is project ke top 5 important viva / science exhibition questions aur smart answers batao." },
  { cmd: "/parts", icon: "🛒", label: "Parts & ₹ Budget", desc: "Components list with India prices", prompt: "Is project ke saare parts, ₹ approx price aur saste jugaad substitutes batao." },
  { cmd: "/ideas", icon: "💡", label: "5 New Ideas", desc: "Clickable unique project suggestions", prompt: "Mujhe 5 unique aur winning school science exhibition project ideas suggest karo." },
  { cmd: "/speech", icon: "🗣️", label: "1-Min Judge Speech", desc: "Ready presentation script", prompt: "Science exhibition judge ke samne bolne ke liye 1-minute ki catchy speech likho (opening, working, real-life use, closing)." },
  { cmd: "/error", icon: "🐞", label: "Fix Code Error", desc: "Open Arduino/Python error fixer", tool: "error" },
  { cmd: "/resistor", icon: "🎨", label: "Resistor Reader", desc: "4-band Ohm value calculator", tool: "resistor" },
  { cmd: "/battery", icon: "🔋", label: "Battery Calc", desc: "Runtime & power supply calculator", tool: "battery" },
  { cmd: "/box", icon: "📐", label: "Box Cutout", desc: "Cardboard/acrylic enclosure template", tool: "box" },
  { cmd: "/finder", icon: "🔍", label: "Kit Finder", desc: "Find projects from parts you own", tool: "finder" },
  { cmd: "/poster", icon: "📄", label: "A3 Poster", desc: "Print-ready exhibition poster", tool: "poster" },
];

/* ================= 3. India Buy Links (#4) ================= */
export function getIndiaBuyLinks(partName = "") {
  const clean = String(partName || "")
    .replace(/\/.*$/g, "") // "Arduino Uno / Nano" -> "Arduino Uno" for sharper store search
    .replace(/[()]/g, " ")
    .replace(/×\s*\d+/g, "")
    .replace(/Ω/g, " ohm ")
    .replace(/\+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const q = encodeURIComponent(clean || "arduino sensor");
  return {
    robu: `https://robu.in/?s=${q}&post_type=product`,
    amazon: `https://www.amazon.in/s?k=${q}`,
    flipkart: `https://www.flipkart.com/search?q=${q}`,
  };
}

/* ================= 4. Resistor Color Code Reader (#25) ================= */
export const RESISTOR_COLORS = [
  { id: "black", name: "Black", hex: "#111827", digit: 0, mult: 1 },
  { id: "brown", name: "Brown", hex: "#78350f", digit: 1, mult: 10, tol: "±1%" },
  { id: "red", name: "Red", hex: "#dc2626", digit: 2, mult: 100, tol: "±2%" },
  { id: "orange", name: "Orange", hex: "#ea580c", digit: 3, mult: 1000 },
  { id: "yellow", name: "Yellow", hex: "#eab308", digit: 4, mult: 10000 },
  { id: "green", name: "Green", hex: "#16a34a", digit: 5, mult: 100000, tol: "±0.5%" },
  { id: "blue", name: "Blue", hex: "#2563eb", digit: 6, mult: 1000000, tol: "±0.25%" },
  { id: "violet", name: "Violet", hex: "#7c3aed", digit: 7, mult: 10000000 },
  { id: "grey", name: "Grey", hex: "#64748b", digit: 8 },
  { id: "white", name: "White", hex: "#f8fafc", digit: 9 },
  { id: "gold", name: "Gold", hex: "#ca8a04", mult: 0.1, tol: "±5%" },
  { id: "silver", name: "Silver", hex: "#94a3b8", mult: 0.01, tol: "±10%" },
];

export function calcResistorValue(b1Id = "red", b2Id = "red", multId = "brown", tolId = "gold") {
  const find = (id) => RESISTOR_COLORS.find((c) => c.id === id) || RESISTOR_COLORS[0];
  const c1 = find(b1Id);
  const c2 = find(b2Id);
  const cm = find(multId);
  const ct = find(tolId);
  const d1 = Number(c1.digit ?? 0);
  const d2 = Number(c2.digit ?? 0);
  const mult = Number(cm.mult ?? 1);
  const ohms = (d1 * 10 + d2) * mult;
  let formatted = `${ohms} Ω`;
  if (ohms >= 1000000) formatted = `${Number((ohms / 1000000).toFixed(2))} MΩ`;
  else if (ohms >= 1000) formatted = `${Number((ohms / 1000).toFixed(2))} kΩ`;
  else formatted = `${Number(ohms.toFixed(2))} Ω`;

  let tip = "General pull-up / signal resistor.";
  if (ohms >= 200 && ohms <= 360) tip = "Best for 5V LED safety (prevents burning LED!).";
  else if (ohms >= 900 && ohms <= 1200) tip = "Great for transistors, buzzers & voltage dividers.";
  else if (ohms >= 9500 && ohms <= 10500) tip = "Classic 10kΩ pull-up / pull-down resistor for buttons & sensors.";
  return { ohms, formatted, tolerance: ct.tol || "±5%", tip, colors: [c1.hex, c2.hex, cm.hex, ct.hex] };
}

/* ================= 5. Battery & Power Calculator (#15) ================= */
export function calcBatteryRuntime(capacityMah = 2000, loadMa = 250, efficiency = 0.8) {
  const cap = Math.max(50, Number(capacityMah) || 2000);
  const load = Math.max(5, Number(loadMa) || 250);
  const eff = Math.min(0.98, Math.max(0.4, Number(efficiency) || 0.8));
  const hours = (cap * eff) / load;
  const hrsInt = Math.floor(hours);
  const mins = Math.round((hours - hrsInt) * 60);
  let recommendation = "5V 2A Power Bank or USB adapter is ideal.";
  if (load > 1200) recommendation = "Use external 5V 3A / 12V 2A regulated adapter + thick jumper wires!";
  else if (hours < 2) recommendation = "Battery will drain fast — upgrade to 5000–10000mAh power bank.";
  return {
    hours: Number(hours.toFixed(2)),
    label: `${hrsInt}h ${mins}m`,
    recommendedSupply: recommendation,
    suggestedWireAwg: load > 1000 ? "18–20 AWG" : "22–24 AWG",
  };
}

/* ================= 6. Enclosure / Cardboard Box Cutout SVG (#23) ================= */
export function buildEnclosureSvg(lengthCm = 12, widthCm = 8, heightCm = 5, title = "Project Box") {
  const L = Math.max(3, Math.min(40, Number(lengthCm) || 12));
  const W = Math.max(3, Math.min(40, Number(widthCm) || 8));
  const H = Math.max(2, Math.min(25, Number(heightCm) || 5));
  const scale = Math.min(20, 420 / (L + 2 * H + 4));
  const sL = L * scale, sW = W * scale, sH = H * scale;
  const pad = 42;
  const ox = pad + sH, oy = pad + sH;
  const svgW = Math.round(pad * 2 + sL + 2 * sH);
  const svgH = Math.round(pad * 2 + sW + 2 * sH + 28);
  const safeTitle = String(title).replace(/[<>&"]/g, "");
  return `<svg id="JL-box-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="100%" style="background:#fff;border-radius:10px;border:1px solid #cbd5e1">
    <style>text{font-family:system-ui,sans-serif;fill:#0f172a;font-weight:600}.cut{fill:#eff6ff;stroke:#2563eb;stroke-width:2}.fold{stroke:#64748b;stroke-width:1.4;stroke-dasharray:5 4;fill:none}.lbl{font-size:11px;text-anchor:middle}.dim{font-size:10px;fill:#475569;text-anchor:middle}</style>
    <text x="${svgW / 2}" y="22" class="lbl" style="font-size:13px">${safeTitle} — Cutout Net (${L}×${W}×${H} cm)</text>
    <!-- Base -->
    <rect x="${ox}" y="${oy}" width="${sL}" height="${sW}" class="cut"/>
    <text x="${ox + sL / 2}" y="${oy + sW / 2 + 4}" class="lbl">BASE (${L}×${W}cm)</text>
    <!-- Top Flap -->
    <rect x="${ox}" y="${oy - sH}" width="${sL}" height="${sH}" class="cut"/>
    <text x="${ox + sL / 2}" y="${oy - sH / 2 + 4}" class="dim">BACK ${H}cm</text>
    <!-- Bottom Flap -->
    <rect x="${ox}" y="${oy + sW}" width="${sL}" height="${sH}" class="cut"/>
    <text x="${ox + sL / 2}" y="${oy + sW + sH / 2 + 4}" class="dim">FRONT ${H}cm</text>
    <!-- Left Flap -->
    <rect x="${ox - sH}" y="${oy}" width="${sH}" height="${sW}" class="cut"/>
    <text x="${ox - sH / 2}" y="${oy + sW / 2 + 4}" class="dim">L ${H}cm</text>
    <!-- Right Flap -->
    <rect x="${ox + sL}" y="${oy}" width="${sH}" height="${sW}" class="cut"/>
    <text x="${ox + sL + sH / 2}" y="${oy + sW / 2 + 4}" class="dim">R ${H}cm</text>
    <!-- Fold guide lines -->
    <line x1="${ox}" y1="${oy}" x2="${ox + sL}" y2="${oy}" class="fold"/>
    <line x1="${ox}" y1="${oy + sW}" x2="${ox + sL}" y2="${oy + sW}" class="fold"/>
    <line x1="${ox}" y1="${oy}" x2="${ox}" y2="${oy + sW}" class="fold"/>
    <line x1="${ox + sL}" y1="${oy}" x2="${ox + sL}" y2="${oy + sW}" class="fold"/>
    <text x="${svgW / 2}" y="${svgH - 10}" class="dim">Solid blue = CUT · Dashed grey = FOLD · Cardboard / 3mm Acrylic / Foam Board</text>
  </svg>`;
}

/* ================= 7. Kit Finder & Parts Search (#6 & #24) ================= */
export function findProjectsForParts(ownedPartIds = [], query = "") {
  const q = String(query || "").trim().toLowerCase();
  const matches = BLUEPRINT_LIST.map((bp) => {
    const core = (bp.components || []).filter((c) => c.category !== "addon");
    const ownedCount = core.filter((c) => isPartOwned(c.name, ownedPartIds)).length;
    const matchPct = core.length ? Math.round((ownedCount / core.length) * 100) : 0;
    const textBlob = `${bp.title} ${bp.domain} ${(bp.components || []).map((c) => c.name).join(" ")}`.toLowerCase();
    const hitsQuery = !q || textBlob.includes(q);
    return { bp, ownedCount, totalCore: core.length, matchPct, hitsQuery };
  })
    .filter((r) => r.hitsQuery)
    .sort((a, b) => b.matchPct - a.matchPct);

  const partMatches = q
    ? PARTS_CATALOG.filter((p) => p.label.toLowerCase().includes(q) || (p.keywords || []).some((k) => k.includes(q)))
    : [];
  return { projects: matches, parts: partMatches };
}

/* ================= 8. Board Converter: Arduino ↔ ESP32 ↔ RPi (#16) ================= */
export function convertBlueprintBoard(bp, targetMcu = "esp32") {
  if (!bp) return null;
  const clone = JSON.parse(JSON.stringify(bp));
  const pinMaps = {
    "arduino-uno": { name: "Arduino Uno", voltage: "5V", a: "A0", d: ["D2", "D5", "D6", "D8", "D9", "D10", "D13"], sda: "A4", scl: "A5", baud: "9600" },
    esp32: { name: "ESP32 DevKit", voltage: "3.3V", a: "GPIO34 (ADC1)", d: ["GPIO16", "GPIO17", "GPIO18", "GPIO19", "GPIO23", "GPIO25", "GPIO2"], sda: "GPIO21", scl: "GPIO22", baud: "115200" },
    "raspberry-pi": { name: "Raspberry Pi Pico", voltage: "3.3V", a: "GP26 (ADC0)", d: ["GP2", "GP3", "GP4", "GP5", "GP6", "GP7", "GP25"], sda: "GP4", scl: "GP5", baud: "115200" },
  };
  const target = pinMaps[targetMcu] || pinMaps.esp32;
  clone.mcu = targetMcu;
  clone.logicVoltage = target.voltage;
  clone.title = `${bp.title.replace(/\s*\((Arduino|ESP32|Raspberry Pi).*?\)$/i, "")} (${target.name})`;

  let dIdx = 0;
  const remapPin = (raw) => {
    const pin = String(raw || "");
    if (/^A0|GPIO34|GP26/i.test(pin)) return target.a;
    if (/^(A4|GPIO21|GP4)\b|\bSDA\b/i.test(pin)) return target.sda;
    if (/^(A5|GPIO22|GP5)\b|\bSCL\b/i.test(pin)) return target.scl;
    if (/^(D\d+|GPIO\d+|GP\d+)/i.test(pin)) {
      const next = target.d[dIdx % target.d.length];
      dIdx++;
      return next;
    }
    return pin;
  };

  clone.wiring = (clone.wiring || []).map((w) => ({
    ...w,
    toPin: w.to === "mcu" ? remapPin(w.toPin) : w.toPin,
    fromPin: w.from === "mcu" ? remapPin(w.fromPin) : w.fromPin,
  }));

  // Strip old 3.3V conversion warnings before adding target-specific ones
  clone.safetyWarnings = (clone.safetyWarnings || []).filter((w) => !/^Converted to /i.test(w));
  if (target.voltage === "3.3V") {
    clone.safetyWarnings.unshift(`Converted to ${target.name} (3.3V logic): Use a voltage divider (1kΩ + 2kΩ) on any 5V sensor output!`);
  }
  clone.diagramModules = (clone.diagramModules || []).map((m) =>
    m.role === "mcu"
      ? { ...m, label: target.name, voltage: target.voltage, pins: [target.a, target.d[0], target.d[1], `${target.sda}/${target.scl} (I2C)`] }
      : m
  );

  // Keep code in sync with the converted board
  if (targetMcu === "raspberry-pi") {
    clone.codeLanguage = "python";
    clone.code = `# ${clone.title} — MicroPython Starter\n# Note: Adapt pin numbers to match your exact sensors above.\nfrom machine import Pin, ADC\nimport time\n\nsensor = ADC(26)   # ${target.a}\noutput_pin = Pin(${target.d[0].replace(/\D/g, "") || "2"}, Pin.OUT)\nled = Pin(25, Pin.OUT)\n\nwhile True:\n    val = sensor.read_u16()\n    active = val > 32000\n    output_pin.value(1 if active else 0)\n    led.value(1 if active else 0)\n    print("Sensor:", val, "Active:", active)\n    time.sleep(0.2)\n`;
  } else {
    clone.codeLanguage = "cpp";
    let updatedCode = String(clone.code || "");
    if (targetMcu === "esp32") {
      updatedCode = updatedCode
        .replace(/Serial\.begin\(\s*9600\s*\)/g, `Serial.begin(${target.baud})`)
        .replace(/\bA0\b/g, "34")
        .replace(/\/\/.*Arduino/i, `// ${clone.title} (Check pin numbers against Diagram tab!)`);
    } else {
      updatedCode = updatedCode
        .replace(/Serial\.begin\(\s*115200\s*\)/g, `Serial.begin(${target.baud})`)
        .replace(/\/\/.*ESP32/i, `// ${clone.title}`);
    }
    clone.code = updatedCode;
  }

  // Restore OLED formatter function safely (JSON clone strips functions)
  if (clone.simulator) {
    const sim = clone.simulator;
    clone.simulator.formatOled = (v, sec) => {
      if (!sec) return ["GUARD OVERRIDE!", "Check Safety", target.name.slice(0, 14)];
      const on = sim.compare === "lt" ? v <= sim.threshold : v >= sim.threshold;
      return [`${v}${sim.unit || ""}`, on ? "STATE: ACTIVE" : "STATE: NORMAL", `${target.voltage} LOGIC`];
    };
  }
  return clone;
}

/* ================= 9. Code Line-by-Line Teacher (#20) ================= */
export function explainCodeLine(line = "", lang = "hinglish") {
  const l = String(line || "").trim();
  const h = lang === "hinglish";
  if (!l || l.startsWith("//") || l.startsWith("#")) return h ? "Ye comment hai — sirf samajhne ke liye, computer isko ignore karta hai." : "This is a comment — only for humans to read.";
  if (/^#include/i.test(l)) return h ? "Ye extra library/tool add karta hai (jaise sensor ya display chalane ka toolkit)." : "Imports an external library needed by a sensor or display.";
  if (/pinMode\s*\(.*OUTPUT/i.test(l)) return h ? "Is pin ko OUTPUT set kiya hai — yahan se LED/pump/buzzer ko power/signal bheja jayega." : "Sets this pin as an OUTPUT to drive LEDs, relays, or buzzers.";
  if (/pinMode\s*\(.*INPUT_PULLUP/i.test(l)) return h ? "Is pin ko INPUT_PULLUP set kiya hai taaki button/switch signal hilna (float) band kare." : "Configures the pin as an input with internal pull-up resistor to prevent floating readings.";
  if (/pinMode\s*\(.*INPUT/i.test(l)) return h ? "Is pin se hum sensor ka signal padhenge (read karenge)." : "Sets this pin to read signals from a sensor.";
  if (/digitalWrite/i.test(l)) return h ? "Pin ko ON (HIGH / 5V) ya OFF (LOW / 0V) karta hai." : "Turns a digital pin ON (HIGH) or OFF (LOW).";
  if (/analogRead|read_u16/i.test(l)) return h ? "Sensor se number value padhta hai (jaise mitti ki nami ya gas level)." : "Reads a continuous analog measurement from a sensor.";
  if (/analogWrite|pwm/i.test(l)) return h ? "PWM signal se motor speed ya LED brightness kam-zyada karta hai." : "Uses PWM to control LED brightness or motor speed.";
  if (/millis\s*\(\)/i.test(l)) return h ? "Smart timer! Bina board ko freeze kiye (bina delay) kaam ka time check karta hai." : "Non-blocking timer that checks elapsed time without freezing the board.";
  if (/delay\s*\(|sleep\s*\(/i.test(l)) return h ? "Board ko itne millisecond/second ke liye rok deta hai (zyada lamba delay lag se avoid karo!)." : "Pauses execution — avoid long delays in interactive circuits.";
  if (/Serial\.begin/i.test(l)) return h ? "Computer screen (Serial Monitor) se baat karne ki speed (9600/115200) chalu karta hai." : "Starts Serial Monitor communication at the specified baud rate.";
  if (/Serial\.print|print\s*\(/i.test(l)) return h ? "Sensor ki value ya message screen par print karta hai debugging ke liye." : "Prints values or status messages for debugging.";
  if (/if\s*\(/.test(l)) return h ? "Condition check karta hai: 'Agar ye sach hai, tabhi neeche wala kaam karo!'" : "Runs the following block only when the condition is true.";
  if (/void setup/i.test(l)) return h ? "Board ON hote hi ye section sirf EK baar chalta hai (shuruati setting ke liye)." : "Runs once when the board powers up.";
  if (/void loop|while True/i.test(l)) return h ? "Ye main engine hai — jab tak battery lagi hai, ye lagatar ghoomta rehta hai." : "Repeats continuously while the board stays powered.";
  return h ? "Ye program ka ek instruction hai — exact line AI se aur detail me samajhne ke liye 'Explain' dabao." : "This executes one program instruction.";
}

/* ================= 10. Download .ino / .py / .js File (#22) ================= */
export function downloadCodeFile(code = "", title = "jugaadlab_sketch", lang = "cpp") {
  const extMap = { cpp: "ino", arduino: "ino", python: "py", javascript: "js", html: "html" };
  const ext = extMap[String(lang || "cpp").toLowerCase()] || "txt";
  const safeName = String(title || "project").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 32) || "project";
  const blob = new Blob([String(code || "")], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${safeName}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return `${safeName}.${ext}`;
}

/* ================= 11. Offline Error Fixer Helper (#21) ================= */
export function parseErrorOffline(errText = "") {
  const e = String(errText || "");
  if (/expected ';'/i.test(e)) return "Ek line ke end me **semicolon `;`** chhoot gaya hai! Error line ke just upar wali line check karke `;` laga do.";
  if (/was not declared in this scope/i.test(e)) return "Ek variable/function bina define kiye use hua hai — spelling check karo ya upar `int name = ...;` likho (ya missing library include karo).";
  if (/No such file or directory/i.test(e)) return "Arduino library installed nahi hai! **Sketch → Include Library → Manage Libraries** me jakar wo library install karo.";
  if (/stk500|not in sync|avrdude|upload failed|COM\d/i.test(e)) return "Upload port problem! **Tools → Board** aur **Tools → Port** sahi chuno, aur **D0/D1** pin se wires hata kar dubara upload karo.";
  if (/ModuleNotFoundError/i.test(e)) return "Python package missing hai! Terminal me `pip install <module_name>` chala do.";
  if (/IndentationError/i.test(e)) return "Python me spaces/tabs gadbad hain — har block ke andar barabar 4 spaces rakho.";
  if (/SyntaxError/i.test(e)) return "Bracket `()`, `{}`, ya quotes `\"\"` me galti hai — open aur close barabar count karo.";
  return "Apna error + code AI ke saath bhejne par exact line fix mil jayegi! Common checks: `;`, `{ }`, sahi Board/Port, aur installed libraries.";
}

/* ================= 12. Badges & Logbook (#13) ================= */
export function computeBadges(threads = []) {
  const totalProjects = threads.filter((t) => t.blueprint).length;
  const totalMessages = threads.reduce((s, t) => s + (t.messages?.length || 0), 0);
  const completedSteps = threads.reduce((s, t) => s + Object.values(t.checkedSteps || {}).filter(Boolean).length, 0);
  const badges = [
    { id: "first", icon: "⚡", name: "First Spark", desc: "Start your first project", unlocked: totalProjects >= 1 },
    { id: "maker", icon: "🛠️", name: "Lab Maker", desc: "Build 3+ project blueprints", unlocked: totalProjects >= 3 },
    { id: "steps", icon: "✅", name: "Hands-On Pro", desc: "Complete 5+ build steps", unlocked: completedSteps >= 5 },
    { id: "curious", icon: "🧠", name: "Curious Mind", desc: "Ask 15+ questions", unlocked: totalMessages >= 15 },
    { id: "champion", icon: "🏆", name: "Exhibition Star", desc: "Finish 10+ checklist steps", unlocked: completedSteps >= 10 },
  ];
  return { totalProjects, totalMessages, completedSteps, badges, unlockedCount: badges.filter((b) => b.unlocked).length };
}

/* ================= 13. A3 Exhibition Poster (#9) & School Report (#27) ================= */
function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function openExhibitionPoster(bp, ownedPartIds = []) {
  if (!bp) return;
  const svg = buildSchematicSvg(bp);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(bp.title)} — A3 Poster</title>
  <style>
    @page{size:A3 landscape;margin:12mm}
    body{font-family:system-ui,sans-serif;margin:0;padding:18px;background:#f8fafc;color:#0f172a}
    .poster{background:#fff;border:6px solid #2563eb;border-radius:18px;padding:24px;max-width:1180px;margin:auto}
    .hdr{background:linear-gradient(135deg,#1d4ed8,#4338ca);color:#fff;padding:18px 24px;border-radius:12px;display:flex;justify-content:space-between;align-items:center}
    h1{margin:0;font-size:32px}
    .grid{display:grid;grid-template-columns:1.1fr 1fr;gap:16px;margin-top:16px}
    .box{border:2px solid #cbd5e1;border-radius:12px;padding:14px;background:#fff}
    h2{margin:0 0 8px;color:#1d4ed8;font-size:17px;border-bottom:2px solid #dbeafe;padding-bottom:4px}
    ul{margin:6px 0;padding-left:18px;font-size:13.5px;line-height:1.5}
    .print-btn{position:fixed;top:12px;right:12px;padding:10px 18px;background:#2563eb;color:#fff;border:0;border-radius:99px;font-weight:700;cursor:pointer}
    @media print{.print-btn{display:none}body{background:#fff;padding:0}}
  </style></head><body>
  <button class="print-btn" onclick="window.print()">🖨️ Print A3 Poster</button>
  <div class="poster">
    <div class="hdr"><div><h1>⚡ ${esc(bp.title)}</h1><div style="opacity:.9;margin-top:4px">${esc(bp.domain)} · Logic: ${esc(bp.logicVoltage || "5V")} · Difficulty: ${esc(bp.difficulty)}</div></div><div style="text-align:right;font-weight:700">JugaadLab Studio<br><span style="font-size:12px;opacity:.85">Science Exhibition Poster</span></div></div>
    <div class="grid">
      <div class="box"><h2>🎯 Problem &amp; Working Principle</h2><p style="font-size:14px;line-height:1.55">${esc(bp.projectBrief)}</p><h2>🌍 Real-Life Uses</h2><ul>${(bp.realLifeUses || []).map((u) => `<li>${esc(u)}</li>`).join("")}</ul><h2>🛒 Components Used</h2><ul>${(bp.components || []).map((c) => `<li><strong>${esc(c.name)}</strong> (×${esc(c.qty)}) — ${isPartOwned(c.name, ownedPartIds) ? "Lab Kit" : `₹${esc(c.costInr)}`}</li>`).join("")}</ul></div>
      <div class="box"><h2>🔌 Circuit Block Diagram</h2><div style="margin-bottom:10px">${svg}</div><h2>🛡️ Safety Rules</h2><ul>${(bp.safetyWarnings || []).map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div>
    </div>
  </div></body></html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${String(bp.title).toLowerCase().replace(/[^a-z0-9]+/g, "_")}_A3_poster.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

export function downloadWordReport(bp) {
  if (!bp) return;
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
  <head><meta charset="utf-8"><title>${esc(bp.title)} Report</title></head>
  <body style="font-family:Calibri,Arial,sans-serif;line-height:1.5">
    <h1 style="color:#1d4ed8">${esc(bp.title)}</h1>
    <p><strong>Domain:</strong> ${esc(bp.domain)} | <strong>Difficulty:</strong> ${esc(bp.difficulty)} | <strong>Time:</strong> ${esc(bp.estimatedTime)}</p>
    <h2>1. Abstract / Aim</h2><p>${esc(bp.projectBrief)}</p>
    <h2>2. Components Required</h2><table border="1" cellpadding="6" cellspacing="0" width="100%"><tr><th>Part</th><th>Qty</th><th>Purpose</th><th>Est. ₹</th></tr>${(bp.components || []).map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.qty)}</td><td>${esc(c.purpose)}</td><td>₹${esc(c.costInr)}</td></tr>`).join("")}</table>
    <h2>3. Pin-to-Pin Wiring</h2><table border="1" cellpadding="6" cellspacing="0" width="100%"><tr><th>From</th><th>To</th><th>Wire</th><th>Note</th></tr>${(bp.wiring || []).map((w) => `<tr><td>${esc(w.fromPin)}</td><td>${esc(w.toPin)}</td><td>${esc(w.color)}</td><td>${esc(w.note)}</td></tr>`).join("")}</table>
    <h2>4. Step-by-Step Procedure</h2><ol>${(bp.setupSteps || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
    <h2>5. Source Code</h2><pre style="background:#f1f5f9;padding:10px;border:1px solid #cbd5e1">${esc(bp.code || "")}</pre>
    <h2>6. Safety Precautions</h2><ul>${(bp.safetyWarnings || []).map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
    <h2>7. Real-Life Applications</h2><ul>${(bp.realLifeUses || []).map((u) => `<li>${esc(u)}</li>`).join("")}</ul>
    <h2>8. Viva Questions &amp; Answers</h2>${(bp.vivaQA || []).map((q) => `<p><strong>Q:</strong> ${esc(q.question)}<br><strong>A:</strong> ${esc(q.answer)}</p>`).join("")}
    <p style="margin-top:24px;color:#64748b;font-size:11px">Generated with JugaadLab Studio</p>
  </body></html>`;
  const blob = new Blob(["\ufeff", html], { type: "application/msword" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${String(bp.title).toLowerCase().replace(/[^a-z0-9]+/g, "_")}_report.doc`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
