/**
 * JugaadLab Studio — Asli Circuit Lab (Real Wokwi Hardware Simulation)
 *
 * Turns every blueprint into a REAL Wokwi circuit:
 *   - real part types (wokwi-arduino-uno, wokwi-hc-sr04, wokwi-servo, ...)
 *   - real pin-to-pin wires from the project's wiring plan
 *   - real firmware compiled by https://hexi.wokwi.com/build (Arduino / ESP32)
 *   - live embedded Wokwi simulator via the MIT-licensed Wokwi Embed protocol
 *     (protocol adapted from https://github.com/wokwi/wokwi-embed-example,
 *      Copyright (c) 2025 CodeMagic LTD, MIT License)
 *
 * No arbitrary JS eval, no API keys in the browser, no fake output.
 */

export const WOKWI_EMBED_URL = "https://wokwi.com/experimental/embed";
export const HEXI_BUILD_URL = "https://hexi.wokwi.com/build";

export const BOARD_PROFILES = {
  "arduino-uno": {
    id: "uno",
    type: "wokwi-arduino-uno",
    hexi: "uno",
    label: "Arduino Uno R3",
    family: "avr",
    firmwareFile: "sketch.hex",
    tx: "1",
    rx: "0",
    v5: "5V",
    gnd: ["GND.1", "GND.2", "GND.3"],
  },
  "arduino-nano": {
    id: "uno",
    type: "wokwi-arduino-nano",
    hexi: "nano",
    label: "Arduino Nano",
    family: "avr",
    firmwareFile: "sketch.hex",
    tx: "1",
    rx: "0",
    v5: "5V",
    gnd: ["GND.1", "GND.2", "GND.3"],
  },
  esp32: {
    id: "esp",
    type: "board-esp32-devkit-c-v4",
    hexi: "esp32",
    label: "ESP32 DevKit C v4",
    family: "esp32",
    firmwareFile: "sketch.bin",
    tx: "TX",
    rx: "RX",
    v5: "5V",
    gnd: ["GND.1", "GND.2", "GND.3"],
  },
};

const wire = (a, b, color = "gray") => [a, b, color, []];

/**
 * Curated, electrically valid Wokwi circuits for each JugaadLab blueprint.
 * Every pin matches the exact constants inside that blueprint's sketch.
 */
const CIRCUITS = {
  "plant-watering": (b) => {
    const parts = [
      { type: b.type, id: b.id, left: 0, top: 0, attrs: {} },
      { type: "wokwi-potentiometer", id: "pot1", left: 250, top: -160, attrs: { value: "350" } },
      { type: "wokwi-pushbutton", id: "btn1", left: 250, top: -10, attrs: { color: "green", label: "Tank Empty", bounce: "0" } },
      { type: "wokwi-resistor", id: "r1", left: 250, top: 130, rotate: 90, attrs: { value: "220" } },
      { type: "wokwi-led", id: "led1", left: 310, top: 130, attrs: { color: "green", label: "Status" } },
      { type: "wokwi-relay-module", id: "relay1", left: 250, top: 250, attrs: { transistor: "pnp" } },
      { type: "wokwi-resistor", id: "r2", left: 450, top: 250, rotate: 90, attrs: { value: "220" } },
      { type: "wokwi-led", id: "led2", left: 515, top: 250, attrs: { color: "blue", label: "Pump Load" } },
    ];
    const connections = [
      wire(`${b.id}:A0`, "pot1:SIG", "blue"),
      wire(`${b.id}:5V`, "pot1:VCC", "red"),
      wire(`${b.id}:${b.gnd[0]}`, "pot1:GND", "black"),
      wire(`${b.id}:2`, "btn1:1.l", "amber"),
      wire(`${b.id}:${b.gnd[1]}`, "btn1:2.l", "black"),
      wire(`${b.id}:13`, "r1:1", "green"),
      wire("r1:2", "led1:A", "green"),
      wire("led1:C", `${b.id}:${b.gnd[1]}`, "black"),
      wire(`${b.id}:5`, "relay1:IN", "green"),
      wire(`${b.id}:5V`, "relay1:VCC", "red"),
      wire(`${b.id}:${b.gnd[0]}`, "relay1:GND", "black"),
      wire(`${b.id}:5V`, "relay1:COM", "red"),
      wire("relay1:NO", "r2:1", "amber"),
      wire("r2:2", "led2:A", "amber"),
      wire("led2:C", `${b.id}:${b.gnd[0]}`, "black"),
    ];
    return {
      parts,
      connections,
      sensorControl: { partId: "pot1", attr: "value", normal: 320, trigger: 900, label: "Soil Dryness" },
      hint: "Soil Dryness knob ghumao (ya ⚡ Alert Test) — soil dry hote hi Pump Relay + Blue Load ON hoga. Tank Empty button dabao to pump turant band!",
    };
  },

  "smart-dustbin": (b) => ({
    parts: [
      { type: b.type, id: b.id, left: 0, top: 0, attrs: {} },
      { type: "wokwi-hc-sr04", id: "us1", left: 250, top: -150, attrs: { distance: "14" } },
      { type: "wokwi-servo", id: "servo1", left: 250, top: 20, attrs: { horn: "single" } },
      { type: "wokwi-buzzer", id: "buz1", left: 250, top: 180, attrs: { volume: "0.4" } },
    ],
    connections: [
      wire(`${b.id}:5V`, "us1:VCC", "red"),
      wire(`${b.id}:${b.gnd[0]}`, "us1:GND", "black"),
      wire(`${b.id}:9`, "us1:TRIG", "blue"),
      wire(`${b.id}:10`, "us1:ECHO", "green"),
      wire(`${b.id}:6`, "servo1:PWM", "amber"),
      wire(`${b.id}:5V`, "servo1:V+", "red"),
      wire(`${b.id}:${b.gnd[1]}`, "servo1:GND", "black"),
      wire(`${b.id}:8`, "buz1:2", "blue"),
      wire(`${b.id}:${b.gnd[1]}`, "buz1:1", "black"),
    ],
    sensorControl: { partId: "us1", attr: "distance", normal: 55, trigger: 12, label: "Hand Distance (cm)" },
    hint: "HC-SR04 par click karke distance 12 cm karo (ya ⚡ Alert Test) — Servo lid khulegi aur chime bajega!",
  }),

  "gas-alarm": (b) => ({
    parts: [
      { type: b.type, id: b.id, left: 0, top: 0, attrs: {} },
      { type: "wokwi-gas-sensor", id: "gas1", left: 250, top: -180, attrs: { ppm: "400" } },
      { type: "wokwi-pushbutton", id: "btn1", left: 250, top: -30, attrs: { color: "red", label: "Flame Test", bounce: "0" } },
      { type: "wokwi-relay-module", id: "relay1", left: 250, top: 100, attrs: { transistor: "pnp" } },
      { type: "wokwi-resistor", id: "r1", left: 450, top: 100, rotate: 90, attrs: { value: "220" } },
      { type: "wokwi-led", id: "ledFan", left: 515, top: 100, attrs: { color: "blue", label: "Exhaust Fan" } },
      { type: "wokwi-buzzer", id: "buz1", left: 250, top: 240, attrs: { volume: "0.5" } },
      { type: "wokwi-resistor", id: "r2", left: 450, top: 210, rotate: 90, attrs: { value: "220" } },
      { type: "wokwi-led", id: "ledGreen", left: 515, top: 210, attrs: { color: "green", label: "Safe" } },
      { type: "wokwi-resistor", id: "r3", left: 450, top: 290, rotate: 90, attrs: { value: "220" } },
      { type: "wokwi-led", id: "ledRed", left: 515, top: 290, attrs: { color: "red", label: "Danger" } },
    ],
    connections: [
      wire(`${b.id}:5V`, "gas1:VCC", "red"),
      wire(`${b.id}:${b.gnd[0]}`, "gas1:GND", "black"),
      wire(`${b.id}:A0`, "gas1:AOUT", "blue"),
      wire(`${b.id}:3`, "btn1:1.l", "amber"),
      wire(`${b.id}:${b.gnd[1]}`, "btn1:2.l", "black"),
      wire(`${b.id}:5`, "relay1:IN", "green"),
      wire(`${b.id}:5V`, "relay1:VCC", "red"),
      wire(`${b.id}:${b.gnd[0]}`, "relay1:GND", "black"),
      wire(`${b.id}:5V`, "relay1:COM", "red"),
      wire("relay1:NO", "r1:1", "amber"),
      wire("r1:2", "ledFan:A", "amber"),
      wire("ledFan:C", `${b.id}:${b.gnd[0]}`, "black"),
      wire(`${b.id}:8`, "buz1:2", "blue"),
      wire(`${b.id}:${b.gnd[1]}`, "buz1:1", "black"),
      wire(`${b.id}:11`, "r2:1", "green"),
      wire("r2:2", "ledGreen:A", "green"),
      wire("ledGreen:C", `${b.id}:${b.gnd[1]}`, "black"),
      wire(`${b.id}:12`, "r3:1", "red"),
      wire("r3:2", "ledRed:A", "red"),
      wire("ledRed:C", `${b.id}:${b.gnd[2]}`, "black"),
    ],
    sensorControl: { partId: "gas1", attr: "ppm", normal: 400, trigger: 9000, label: "Gas Concentration (ppm)" },
    hint: "Gas ppm badlo (ya ⚡ Alert Test) ya Red Flame button dabao — Siren, Red LED aur Exhaust Fan Relay ON!",
  }),

  "blind-stick": (b) => ({
    parts: [
      { type: b.type, id: b.id, left: 0, top: 0, attrs: {} },
      { type: "wokwi-hc-sr04", id: "us1", left: 250, top: -140, attrs: { distance: "55" } },
      { type: "wokwi-potentiometer", id: "pot1", left: 250, top: 40, attrs: { value: "180" } },
      { type: "wokwi-buzzer", id: "buz1", left: 250, top: 200, attrs: { volume: "0.5" } },
    ],
    connections: [
      wire(`${b.id}:5V`, "us1:VCC", "red"),
      wire(`${b.id}:${b.gnd[0]}`, "us1:GND", "black"),
      wire(`${b.id}:9`, "us1:TRIG", "blue"),
      wire(`${b.id}:10`, "us1:ECHO", "green"),
      wire(`${b.id}:A1`, "pot1:SIG", "blue"),
      wire(`${b.id}:5V`, "pot1:VCC", "red"),
      wire(`${b.id}:${b.gnd[0]}`, "pot1:GND", "black"),
      wire(`${b.id}:8`, "buz1:2", "red"),
      wire(`${b.id}:${b.gnd[1]}`, "buz1:1", "black"),
    ],
    sensorControl: { partId: "us1", attr: "distance", normal: 100, trigger: 18, label: "Obstacle Distance (cm)" },
    hint: "Distance 18 cm karo (⚡ Alert Test) — rukavat paas aate hi beep tez! Puddle knob 400 se upar karo to low water tone.",
  }),

  "line-follower": (b) => ({
    parts: [
      { type: b.type, id: b.id, left: 0, top: 0, attrs: {} },
      { type: "wokwi-pushbutton", id: "btnL", left: 250, top: -160, attrs: { color: "blue", label: "IR Left (Black)", bounce: "0" } },
      { type: "wokwi-resistor", id: "rL", left: 250, top: -60, rotate: 90, attrs: { value: "10000" } },
      { type: "wokwi-pushbutton", id: "btnR", left: 390, top: -160, attrs: { color: "purple", label: "IR Right (Black)", bounce: "0" } },
      { type: "wokwi-resistor", id: "rR", left: 390, top: -60, rotate: 90, attrs: { value: "10000" } },
      { type: "wokwi-hc-sr04", id: "us1", left: 250, top: 70, attrs: { distance: "35" } },
      { type: "wokwi-resistor", id: "r1", left: 250, top: 230, rotate: 90, attrs: { value: "220" } },
      { type: "wokwi-led", id: "ledM1", left: 315, top: 230, attrs: { color: "green", label: "Motor L PWM" } },
      { type: "wokwi-resistor", id: "r2", left: 430, top: 230, rotate: 90, attrs: { value: "220" } },
      { type: "wokwi-led", id: "ledM2", left: 495, top: 230, attrs: { color: "orange", label: "Motor R PWM" } },
    ],
    connections: [
      wire(`${b.id}:5V`, "btnL:1.l", "red"),
      wire("btnL:2.l", `${b.id}:2`, "blue"),
      wire(`${b.id}:2`, "rL:1", "blue"),
      wire("rL:2", `${b.id}:${b.gnd[0]}`, "black"),
      wire(`${b.id}:5V`, "btnR:1.l", "red"),
      wire("btnR:2.l", `${b.id}:3`, "blue"),
      wire(`${b.id}:3`, "rR:1", "blue"),
      wire("rR:2", `${b.id}:${b.gnd[0]}`, "black"),
      wire(`${b.id}:5V`, "us1:VCC", "red"),
      wire(`${b.id}:${b.gnd[1]}`, "us1:GND", "black"),
      wire(`${b.id}:9`, "us1:TRIG", "blue"),
      wire(`${b.id}:10`, "us1:ECHO", "green"),
      wire(`${b.id}:5`, "r1:1", "green"),
      wire("r1:2", "ledM1:A", "green"),
      wire("ledM1:C", `${b.id}:${b.gnd[1]}`, "black"),
      wire(`${b.id}:6`, "r2:1", "amber"),
      wire("r2:2", "ledM2:A", "amber"),
      wire("ledM2:C", `${b.id}:${b.gnd[2]}`, "black"),
    ],
    sensorControl: { partId: "us1", attr: "distance", normal: 40, trigger: 8, label: "Front Obstacle (cm)" },
    hint: "IR Left/Right buttons dabao (black line) — Motor PWM LEDs badlenge. Front Obstacle 8 cm (⚡ Alert Test) par emergency brake!",
  }),

  "air-monitor": (b) => ({
    parts: [
      { type: b.type, id: b.id, left: 0, top: 0, attrs: {} },
      { type: "wokwi-potentiometer", id: "pot1", left: 250, top: -90, attrs: { value: "1200" } },
      { type: "wokwi-potentiometer", id: "pot2", left: 250, top: 100, attrs: { value: "600" } },
    ],
    connections: [
      wire(`${b.id}:34`, "pot1:SIG", "blue"),
      wire(`${b.id}:3V3`, "pot1:VCC", "red"),
      wire(`${b.id}:${b.gnd[0]}`, "pot1:GND", "black"),
      wire(`${b.id}:35`, "pot2:SIG", "amber"),
      wire(`${b.id}:3V3`, "pot2:VCC", "red"),
      wire(`${b.id}:${b.gnd[1]}`, "pot2:GND", "black"),
    ],
    sensorControl: { partId: "pot1", attr: "value", normal: 1200, trigger: 3000, label: "Air Quality ADC" },
    hint: "Air Quality knob 3000 par karo (⚡ Alert Test) — Serial me 'OPEN WINDOWS!' aur SoftAP dashboard ka IP aayega.",
  }),

  "sign-glove": (b) => ({
    parts: [
      { type: b.type, id: b.id, left: 0, top: 0, attrs: {} },
      { type: "wokwi-potentiometer", id: "pot1", left: 250, top: -140, attrs: { value: "350" } },
      { type: "wokwi-potentiometer", id: "pot2", left: 250, top: 20, attrs: { value: "350" } },
      { type: "wokwi-potentiometer", id: "pot3", left: 250, top: 180, attrs: { value: "350" } },
    ],
    connections: [
      wire(`${b.id}:A0`, "pot1:SIG", "blue"),
      wire(`${b.id}:5V`, "pot1:VCC", "red"),
      wire(`${b.id}:${b.gnd[0]}`, "pot1:GND", "black"),
      wire(`${b.id}:A1`, "pot2:SIG", "green"),
      wire(`${b.id}:5V`, "pot2:VCC", "red"),
      wire(`${b.id}:${b.gnd[1]}`, "pot2:GND", "black"),
      wire(`${b.id}:A2`, "pot3:SIG", "amber"),
      wire(`${b.id}:5V`, "pot3:VCC", "red"),
      wire(`${b.id}:${b.gnd[2]}`, "pot3:GND", "black"),
    ],
    sensorControl: { partId: "pot1", attr: "value", normal: 350, trigger: 800, label: "Finger 1 Bend" },
    hint: "Flex knobs ko 520 se upar ghumao (⚡ Alert Test) — 350ms stable hold ke baad Serial me 'Hello!', 'Need Water' jaise phrase aayenge!",
  }),
};

function genericCircuit(b) {
  const isEsp = b.family === "esp32";
  const aPin = isEsp ? "34" : "A0";
  const ledPin = isEsp ? "18" : "13";
  const btnPin = isEsp ? "19" : "2";
  const vccPin = isEsp ? "3V3" : "5V";
  const parts = [
    { type: b.type, id: b.id, left: 0, top: 0, attrs: {} },
    { type: "wokwi-potentiometer", id: "pot1", left: 250, top: -100, attrs: { value: "400" } },
    { type: "wokwi-resistor", id: "r1", left: 250, top: 80, rotate: 90, attrs: { value: "220" } },
    { type: "wokwi-led", id: "led1", left: 315, top: 80, attrs: { color: "green", label: "Output LED" } },
    { type: "wokwi-pushbutton", id: "btn1", left: 250, top: 220, attrs: { color: "blue", label: "Trigger Button", bounce: "0" } },
  ];
  const connections = [
    wire(`${b.id}:${aPin}`, "pot1:SIG", "blue"),
    wire(`${b.id}:${vccPin}`, "pot1:VCC", "red"),
    wire(`${b.id}:${b.gnd[0]}`, "pot1:GND", "black"),
    wire(`${b.id}:${ledPin}`, "r1:1", "green"),
    wire("r1:2", "led1:A", "green"),
    wire("led1:C", `${b.id}:${b.gnd[1]}`, "black"),
    wire(`${b.id}:${btnPin}`, "btn1:1.l", "amber"),
    wire(`${b.id}:${b.gnd[2]}`, "btn1:2.l", "black"),
  ];
  return {
    parts,
    connections,
    sensorControl: { partId: "pot1", attr: "value", normal: 350, trigger: 900, label: "Sensor Input" },
    hint: "Sensor knob ghumao ya Trigger Button dabao — LED aur Serial Monitor me asli reaction dekho!",
  };
}

/**
 * Resolve board profile from a blueprint. Returns null for software-only plans.
 */
export function resolveBoardProfile(bp) {
  if (!bp || bp.mcu === "software") return null;
  return BOARD_PROFILES[bp.mcu] || BOARD_PROFILES["arduino-uno"];
}

/**
 * Build a genuine Wokwi diagram.json for the given blueprint.
 * @param {object} bp blueprint
 * @param {{sensorMode?: "normal"|"trigger"}} [opts]
 * @returns {{diagram: object, meta: object}|null}
 */
export function buildWokwiDiagram(bp, opts = {}) {
  const profile = resolveBoardProfile(bp);
  if (!profile) return null;
  const circuit = (CIRCUITS[bp.id] || genericCircuit)(profile);
  const parts = circuit.parts.map((p) => ({ ...p, attrs: { ...(p.attrs || {}) } }));
  const connections = circuit.connections.map((w) => [...w]);

  const sc = circuit.sensorControl;
  if (sc && (opts.sensorMode === "trigger" || opts.sensorMode === "normal")) {
    const part = parts.find((p) => p.id === sc.partId);
    if (part) part.attrs[sc.attr] = String(opts.sensorMode === "trigger" ? sc.trigger : sc.normal);
  }

  connections.unshift(
    wire(`${profile.id}:${profile.tx}`, "$serialMonitor:RX", ""),
    wire(`${profile.id}:${profile.rx}`, "$serialMonitor:TX", "")
  );

  return {
    diagram: {
      version: 1,
      author: "JugaadLab Studio",
      editor: "wokwi",
      parts,
      connections,
      // Hide the embedded simulator's own serial monitor panel so its white output box
      // never sits inside/over the circuit — real serial bytes still stream to our
      // separate "Asli Output — Seedha Samjho" card below the circuit.
      serialMonitor: { display: "never", newline: "lf" },
    },
    meta: {
      board: profile,
      partCount: parts.length,
      wireCount: connections.length,
      sensorControl: sc,
      hint: circuit.hint,
      diagramJson: JSON.stringify(
        { version: 1, author: "JugaadLab Studio", editor: "wokwi", parts, connections, serialMonitor: { display: "never", newline: "lf" } },
        null,
        2
      ),
    },
  };
}

/**
 * Translate raw compiler stderr into short, friendly Hinglish guidance.
 */
export function translateCompileError(stderr = "", stdout = "") {
  const text = `${stderr || ""}\n${stdout || ""}`;
  if (!text.trim()) return "";
  const tips = [];
  const libErr = text.match(/fatal error:\s*([^:\n]+\.h):\s*No such file or directory/i);
  if (libErr) tips.push(`Library '${libErr[1]}' online compiler me installed nahi hai — built-in code/Servo.h use karo ya bina external library wala version maango.`);
  const nameErr = text.match(/'([^']+)' was not declared in this scope/);
  if (nameErr) tips.push(`'${nameErr[1]}' likha gaya hai par define nahi hua — spelling check karo ya upar const int ${nameErr[1]} = ...; likho.`);
  if (/expected ';' before|expected ':' before/.test(text)) tips.push("Kisi line ke end par ';' (semicolon) missing hai.");
  if (/expected '}' at end of input|unexpected end of input/.test(text)) tips.push("Curly bracket } band nahi hua — setup() aur loop() dono close karo.");
  if (/expected '\)' before/.test(text)) tips.push("Bracket ( ya ) mismatch hai — function call check karo.");
  if (/cannot convert|invalid conversion/.test(text)) tips.push("Garawat type likha gaya hai (jaise text ko number me) — value check karo.");
  if (/not declared|undefined reference/.test(text) && !tips.length) tips.push("Koi function/library missing hai — #include ya pin name check karo.");
  if (!tips.length) tips.push("Arduino compiler ne error diya — neeche asli error padho ya ✨ Auto-Fix try karo.");
  return tips.join(" ");
}

/**
 * Compile real Arduino C++ into real firmware using Wokwi's public compiler.
 * AVR boards return Intel HEX text; ESP32 returns base64 binary image.
 */
export async function compileArduinoSketch(sketch, profile, fetchImpl = globalThis.fetch) {
  if (!profile) return { ok: false, tip: "Ye software-only project hai — circuit compile nahi hota." };
  // Clean accidental markdown fences if pasted from chat
  let cleanSketch = String(sketch || "").trim();
  const fenceMatch = cleanSketch.match(/^```[a-zA-Z0-9_+-]*\n([\s\S]*?)```$/);
  if (fenceMatch) cleanSketch = fenceMatch[1].trim();

  if (!cleanSketch) {
    return {
      ok: false,
      stderr: "Empty sketch",
      tip: "Code editor khaali hai! Chat me 'code do' likho ya ↺ Original Code dabao, phir ▶ Run karo.",
    };
  }
  if (!/\bvoid\s+setup\s*\(/.test(cleanSketch) || !/\bvoid\s+loop\s*\(/.test(cleanSketch)) {
    return {
      ok: false,
      stderr: "Missing setup() or loop()",
      tip: "Arduino code me `void setup()` aur `void loop()` dono hone chahiye. Chat me 'Arduino C++ code do' likho ya ✨ Auto-Fix dabao.",
    };
  }

  const timeoutMs = profile.family === "esp32" ? 65000 : 35000;
  const ac = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(HEXI_BUILD_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      ...(ac ? { signal: ac.signal } : {}),
      body: JSON.stringify({ sketch: cleanSketch, board: profile.hexi }),
    });
    const data = await res.json().catch(() => ({}));
    const stderr = String(data.stderr || "");
    const stdout = String(data.stdout || "");
    if (!res.ok || !data.hex) {
      return {
        ok: false,
        stderr,
        stdout,
        tip: translateCompileError(stderr, stdout) || `Compiler se jawab nahi mila (HTTP ${res.status}). Internet check karo.`,
      };
    }
    return {
      ok: true,
      firmware: data.hex,
      binary: profile.family === "esp32",
      stdout,
      stderr,
      flash: (stdout.match(/Sketch uses ([\d,]+) bytes/) || [])[1] || "",
      ram: (stdout.match(/Global variables use ([\d,]+) bytes/) || [])[1] || "",
    };
  } catch (err) {
    const timedOut = err?.name === "AbortError";
    return {
      ok: false,
      tip: timedOut
        ? `Compiler ne ${Math.round(timeoutMs / 1000)} second se zyada time liya (server busy). Thodi der baad ▶ dobara dabao ya ⚡ Offline Quick Check use karo.`
        : "Compiler se connection nahi hua (offline ya network block). ⚡ Offline Quick Check use karo ya baad me dobara ▶ dabao.",
      detail: String(err?.message || err),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const escHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * Turn raw Wokwi Serial.print() lines into friendly Hinglish meaning
 * for the separate "Asli Output — Seedha Samjho" panel. Always XSS-safe.
 */
export function explainWokwiLine(line) {
  const s = String(line || "").trim();
  if (!s) return "";
  let m;
  if ((m = s.match(/Moisture:\s*(\d+)%/))) {
    const dry = Number(m[1]) < 45;
    return `🌱 Soil moisture <strong>${escHtml(m[1])}%</strong> — ${dry ? "soil dry hai, Pump ON hoga!" : "soil theek hai, Pump band rahega."}`;
  }
  if (/Soil dry -> PUMP ON/i.test(s)) return "💧 Soil dry mila → <strong>Pump Relay 3s ke liye ON</strong> ho gaya!";
  if (/Soaking pause/i.test(s)) return "⏸ Pump ruk gaya — paani soil me absorb hone de raha hai.";
  if (/Hand detected -> LID OPEN/i.test(s)) return "🗑 Hath paas aaya → <strong>Dustbin ki Lid khul gayi!</strong>";
  if (/Clear -> LID CLOSED/i.test(s)) return "🗑 Hath hat gaya → Lid wapas band ho gayi.";
  if ((m = s.match(/Gas=(\d+).*Alarm=(\d+)/i))) {
    const on = Number(m[2]) > 0;
    return `🚨 Gas <strong>${escHtml(m[1])} ppm</strong> — ${on ? "<strong>Siren + Exhaust Fan ON!</strong>" : "Abhi sab safe hai."}`;
  }
  if ((m = s.match(/Open http:\/\/\S+/))) return `📶 ESP32 WiFi dashboard ready: <code>${escHtml(m[0])}</code>`;
  if (/Ready$/i.test(s)) return `✅ <strong>${escHtml(s)}</strong> — asli chip par code chal raha hai.`;
  if (/^Hello!|^Need Water|^Need Help|^Good/i.test(s)) return `👉 Sign Glove ne gesture samjha: <strong>"${escHtml(s)}"</strong>`;
  return "";
}

/**
 * Minimal Wokwi Embed protocol client (MIT, CodeMagic LTD).
 * Communicates over the MessagePort handed over by the iframe.
 */
export class WokwiEmbedClient extends EventTarget {
  constructor(port) {
    super();
    this.port = port;
    this.lastId = 0;
    this.pending = new Map();
    this.port.onmessage = (ev) => this._process(ev.data);
    this.port.start();
  }

  _process(msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "hello") {
      this.dispatchEvent(new CustomEvent("wokwi:connected", { detail: msg }));
    } else if (msg.type === "event") {
      this.dispatchEvent(new CustomEvent(msg.event, { detail: msg.payload }));
    } else if (msg.type === "response") {
      const id = String(msg.id ?? "");
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      const [resolve, reject] = entry;
      if (msg.error) reject(new Error(msg.result?.message || "Wokwi error"));
      else resolve(msg.result);
    }
  }

  send(command, params, timeoutMs = 12000) {
    return new Promise((resolve, reject) => {
      const id = String(this.lastId++);
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`Simulator response timed out (${command})`));
        }
      }, timeoutMs);
      this.pending.set(id, [
        (val) => { clearTimeout(timer); resolve(val); },
        (err) => { clearTimeout(timer); reject(err); },
      ]);
      try {
        this.port.postMessage({ type: "command", command, params, id });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  fileUpload(name, text) {
    return this.send("file:upload", { name, text });
  }

  fileUploadBinary(name, base64) {
    return this.send("file:upload", { name, binary: base64 });
  }

  serialMonitorListen() {
    return this.send("serial-monitor:listen");
  }

  simStart(params) {
    return this.send("sim:start", params);
  }

  simPause() {
    return this.send("sim:pause");
  }

  simResume() {
    return this.send("sim:resume", {});
  }

  simRestart() {
    return this.send("sim:restart", {});
  }

  simStatus() {
    return this.send("sim:status", {});
  }

  close() {
    this.pending.forEach(([, reject]) => reject(new Error("Wokwi client closed")));
    this.pending.clear();
    try { this.port.close(); } catch {}
  }
}
