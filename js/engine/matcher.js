/**
 * JugaadLab Studio v2 — Inventory Matcher, BOM Calculator & Dynamic Offline Mentor
 */

import { PARTS_CATALOG, PART_BY_ID } from "../data/parts.js";
import { BLUEPRINTS, BLUEPRINT_LIST } from "../data/blueprints.js";

/**
 * Checks whether a component name matches any owned part using strict word-boundary regexes.
 * Fixes v1's bug where "led" falsely matched "OLED", "controlled", "installed", etc.
 */
export function isPartOwned(componentName, ownedPartIds = []) {
  const name = String(componentName || "");
  for (const id of ownedPartIds) {
    const part = PART_BY_ID[id];
    if (part && part.pattern.test(name)) return true;
  }
  return false;
}

/** Calculates exact ₹ INR budget breakdown across core, missing, and optional add-on parts. */
export function calculateBom(blueprint, ownedPartIds = []) {
  let totalCoreInr = 0;
  let ownedSavingsInr = 0;
  let missingToBuyInr = 0;
  let addonInr = 0;
  const rows = [];

  for (const comp of blueprint.components || []) {
    const cost = Number(comp.costInr || 0);
    const owned = isPartOwned(comp.name, ownedPartIds);
    if (comp.category === "addon") {
      addonInr += cost;
    } else {
      totalCoreInr += cost;
      if (owned) ownedSavingsInr += cost;
      else missingToBuyInr += cost;
    }
    rows.push({ ...comp, owned, costInr: cost });
  }

  return {
    rows,
    totalCoreInr,
    ownedSavingsInr,
    missingToBuyInr,
    addonInr,
    missingCount: rows.filter((r) => r.category !== "addon" && !r.owned).length,
    ownedCount: rows.filter((r) => r.owned).length,
  };
}

/** Detects best matching blueprint from user text using weighted keyword hits. */
export function detectBlueprintId(text) {
  const q = String(text || "").toLowerCase();
  let bestId = null;
  let bestScore = 0;

  for (const bp of BLUEPRINT_LIST) {
    let score = 0;
    for (const kw of bp.keywords || []) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`\\b${escaped}\\b`, "i");
      if (re.test(q)) score += kw.length >= 5 ? 3 : 2;
      else if (kw.length >= 6 && q.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = bp.id;
    }
  }
  // Avoid hijacking unrelated projects with a single generic word like "water"
  if (bestId === "plant-watering" && !/\b(plant|soil|moisture|garden|paudha|sinchai|irrigation|watering)\b/i.test(q)) {
    return "custom";
  }
  return bestScore >= 3 ? bestId : "custom";
}

/** Synthesizes a tailored custom blueprint by detecting real parts mentioned in the prompt. */
export function buildCustomBlueprint(promptText) {
  const cleanTitle = String(promptText || "Custom STEM Prototype").trim().replace(/\s+/g, " ").slice(0, 56);
  const detectedParts = PARTS_CATALOG.filter((p) => p.pattern.test(cleanTitle) || p.pattern.test(String(promptText || "")));
  const usesEsp = detectedParts.some((p) => p.id === "esp32");
  const mcuId = usesEsp ? "esp32" : "arduino-uno";
  const logicV = usesEsp ? "3.3V" : "5V";

  const sensors = detectedParts.filter((p) => p.category === "sensor");
  const actuators = detectedParts.filter((p) => p.category === "actuator" || p.category === "output" || p.category === "display");

  const coreComponents = [
    {
      name: usesEsp ? "ESP32 Wi-Fi + BLE" : "Arduino Uno / Nano",
      qty: "1",
      purpose: "Main microcontroller",
      category: "core",
      costInr: usesEsp ? 380 : 320,
      voltage: logicV,
      currentMa: usesEsp ? 160 : 45,
    },
    { name: "Breadboard + Jumper Wires", qty: "1 set", purpose: "Solderless prototyping", category: "core", costInr: 140, voltage: "Passive", currentMa: 0 },
    ...sensors.slice(0, 3).map((s) => ({
      name: s.label,
      qty: "1",
      purpose: "Primary input sensor",
      category: "core",
      costInr: s.costInr,
      voltage: s.voltage,
      currentMa: s.currentMa,
    })),
    ...actuators.slice(0, 3).map((a) => ({
      name: a.label,
      qty: "1",
      purpose: "Output / feedback stage",
      category: "core",
      costInr: a.costInr,
      voltage: a.voltage,
      currentMa: a.currentMa,
    })),
  ];

  if (sensors.length === 0) {
    coreComponents.push({ name: "Ultrasonic Sensor (HC-SR04)", qty: "1", purpose: "Example input sensor (swap with your own)", category: "core", costInr: 95, voltage: "5V", currentMa: 15 });
  }
  if (actuators.length === 0) {
    coreComponents.push({ name: "LEDs + 220Ω Resistors", qty: "2", purpose: "Status output", category: "core", costInr: 30, voltage: "5V", currentMa: 20 });
    coreComponents.push({ name: "Active / Passive Buzzer", qty: "1", purpose: "Audible feedback", category: "core", costInr: 25, voltage: "5V", currentMa: 30 });
  }
  coreComponents.push({ name: "Power Bank / 18650 Battery", qty: "1", purpose: "Dedicated external power", category: "addon", costInr: 250, voltage: "5V", currentMa: 0 });

  const inMod = {
    id: "in1",
    label: (sensors[0]?.label || "Primary Sensor").slice(0, 26),
    role: "input",
    voltage: sensors[0]?.voltage || "5V",
    pins: usesEsp ? ["SIG -> GPIO34"] : ["SIG -> A0 / D2"],
  };
  const outMod = {
    id: "out1",
    label: (actuators[0]?.label || "Alert Actuator").slice(0, 26),
    role: "output",
    voltage: actuators[0]?.voltage || "5V",
    pins: usesEsp ? ["CTRL -> GPIO18"] : ["CTRL -> D5 (PWM)"],
  };

  return {
    id: "custom_" + Date.now(),
    title: cleanTitle.length > 4 ? cleanTitle : "Custom STEM Project",
    domain: usesEsp ? "ESP32 / Custom Build" : "Arduino / Custom Build",
    mcu: mcuId,
    logicVoltage: logicV,
    difficulty: "Custom Build",
    estimatedTime: "2–4 hours",
    keywords: [],
    projectBrief: `Tailored engineering blueprint for "${cleanTitle}". Uses modular non-blocking timing, isolated high-current power, and ${logicV} safe logic levels.`,
    components: coreComponents,
    substitutes: [
      { missingPart: "Dedicated High-Current Module", useInstead: "TIP122 Transistor / 5V Relay + Flyback Diode", howToAdapt: "Never drive motors/pumps directly from MCU GPIO pins — isolate with a driver stage." },
      { missingPart: "OLED Display", useInstead: "Serial Plotter + LED Blink Codes", howToAdapt: "1 blink = Ready, 2 blinks = Active, fast blink = Sensor Fault." },
    ],
    safetyWarnings: [
      usesEsp
        ? "ESP32 pins are 3.3V only! Use a 1kΩ + 2kΩ voltage divider for any 5V sensor output."
        : "Keep high-current loads (motors, pumps, servos) on an external battery with Common GND.",
      "Double-check VCC/GND polarity before applying power.",
    ],
    diagramModules: [
      inMod,
      { id: "mcu", label: usesEsp ? "ESP32 (3.3V)" : "Arduino Uno (5V)", role: "mcu", voltage: logicV, pins: usesEsp ? ["GPIO34", "GPIO18", "GND"] : ["A0/D2", "D5 PWM", "GND"] },
      outMod,
      { id: "pwr", label: "External 5V Supply", role: "power", voltage: "5V", pins: ["+5V Load", "Common GND"] },
    ],
    wiring: [
      { from: "in1", fromPin: "SIG", to: "mcu", toPin: usesEsp ? "GPIO34" : "A0", color: "blue", note: usesEsp ? "Use divider if 5V!" : "Analog/Digital signal" },
      { from: "mcu", fromPin: usesEsp ? "GPIO18" : "D5", to: "out1", toPin: "CTRL", color: "green", note: "Non-blocking control" },
      { from: "pwr", fromPin: "GND", to: "mcu", toPin: "GND", color: "black", note: "Common GND mandatory" },
    ],
    codeLanguage: "cpp",
    code: `// JugaadLab Studio v2 — Custom Non-Blocking Starter (${usesEsp ? "ESP32" : "Arduino"})
const int PIN_SENSOR = ${usesEsp ? "34" : "A0"};
const int PIN_OUTPUT = ${usesEsp ? "18" : "5"};
const int THRESHOLD  = ${usesEsp ? "2000" : "520"};
unsigned long lastSample = 0;

void setup() {
  Serial.begin(${usesEsp ? "115200" : "9600"});
  pinMode(PIN_OUTPUT, OUTPUT);
  Serial.println("Custom Prototype Initialized");
}

void loop() {
  unsigned long now = millis();
  if (now - lastSample >= 100) {
    lastSample = now;
    int val = analogRead(PIN_SENSOR);
    digitalWrite(PIN_OUTPUT, val > THRESHOLD ? HIGH : LOW);
    Serial.println(val);
  }
}`,
    setupSteps: [
      "Verify each sensor in Serial Monitor individually before connecting outputs.",
      "Confirm supply rail polarity and Common GND with a quick visual trace.",
      "Add tape strain-relief to jumper wires before moving the demo model.",
    ],
    optimizationTips: [
      "Use millis() timers instead of delay() so emergency buttons stay responsive.",
      "Average 5 consecutive sensor readings to kill noisy jumps.",
    ],
    upgrades: [
      { level: "v1 — Proof of Concept", title: "Core Sensor -> Action", details: "Clean working prototype." },
      { level: "v2 — Polished Demo", title: "OLED + Enclosure + Safety Guard", details: "Competition-ready build." },
      { level: "v3 — Connected", title: "Wi-Fi Telemetry Dashboard", details: "Logs readings to phone or Sheets." },
    ],
    dataStorage: "Runs live in SRAM; expand with EEPROM or ESP32 cloud logging.",
    realLifeUses: ["Student STEM exhibition prototype", "Classroom automation experiment", "Practical everyday jugaad tool"],
    vivaQA: [
      { question: "Why use non-blocking millis() timing?", answer: "delay() halts the entire microcontroller, missing sensors or safety interrupts. millis() multitasks cleanly." },
    ],
    simulator: {
      sensorLabel: `${sensors[0]?.label || "Sensor"} Reading`,
      unit: "",
      min: 0,
      max: usesEsp ? 4095 : 1023,
      initial: usesEsp ? 2300 : 610,
      threshold: usesEsp ? 2000 : 520,
      compare: "gt",
      secondaryLabel: "System Armed",
      secondaryInitial: true,
      outputs: { relayLabel: "Main Actuator", ledLabel: "Status LED", buzzerLabel: "Alert Buzzer", servoLabel: null },
      oledTitle: "CUSTOM BUILD",
      formatOled: (v, sec) => (!sec ? ["DISARMED", "Outputs Safe", "Standby"] : [`Val: ${v}`, v > (usesEsp ? 2000 : 520) ? "TRIGGER: ON" : "TRIGGER: OFF", `MCU: ${logicV}`]),
    },
  };
}

/** Safe clone that preserves simulator.formatOled functions (unlike structuredClone). */
export function cloneBlueprint(bp) {
  if (!bp) return null;
  const copy = {
    ...bp,
    keywords: [...(bp.keywords || [])],
    components: (bp.components || []).map((c) => ({ ...c })),
    substitutes: (bp.substitutes || []).map((s) => ({ ...s })),
    safetyWarnings: [...(bp.safetyWarnings || [])],
    diagramModules: (bp.diagramModules || []).map((m) => ({ ...m, pins: [...(m.pins || [])] })),
    wiring: (bp.wiring || []).map((w) => ({ ...w })),
    setupSteps: [...(bp.setupSteps || [])],
    optimizationTips: [...(bp.optimizationTips || [])],
    upgrades: (bp.upgrades || []).map((u) => ({ ...u })),
    realLifeUses: [...(bp.realLifeUses || [])],
    vivaQA: (bp.vivaQA || []).map((q) => ({ ...q })),
    simulator: bp.simulator
      ? { ...bp.simulator, outputs: { ...(bp.simulator.outputs || {}) } }
      : null,
  };
  return copy;
}

/** Generates a friendly, structured offline mentor reply in Hinglish or English. */
export function runOfflineMentor(thread, userMessage, ownedPartIds = [], language = "hinglish") {
  const q = String(userMessage || "").toLowerCase();
  const hasPrev = Boolean(thread?.blueprint && (thread.messages?.length || 0) > 0);
  const detectedId = detectBlueprintId(userMessage);

  let blueprint;
  if (!hasPrev || detectedId !== "custom") {
    blueprint = detectedId === "custom" ? buildCustomBlueprint(userMessage) : cloneBlueprint(BLUEPRINTS[detectedId]);
  } else {
    blueprint = thread.blueprint;
  }

  const bom = calculateBom(blueprint, ownedPartIds);
  const missingList = bom.rows.filter((r) => r.category !== "addon" && !r.owned);
  const haveList = bom.rows.filter((r) => r.owned);

  const isFollowupMissing = /\b(miss|ghat|nahi|jugaad|substit|alternative|price|cost|budget|kharcha|rupee|bom)\b/i.test(q);
  const isFollowupCode = /\b(code|fast|millis|delay|wire|wiring|pin|connect|setup|debug|error|reset)\b/i.test(q);
  const isFollowupApi = /\b(api\s*key|cloudflare|deploy|env\s*var|proxy|secret\s*key|hosting)\b/i.test(q);

  if (isFollowupApi) {
    const reply =
      language === "hinglish"
        ? `### API Key ko Securely Kaise Connect Karein (0 Leak!)\n- **Kabhi bhi frontend HTML/JS me key mat daalna** — DevTools se koi bhi 2 second me chura lega.\n- Cloudflare Pages me jao → **Settings → Environment variables → Production**.\n- \`GROQ_API_KEY\` ya \`GEMINI_API_KEY\` add karo aur **Save + Redeploy** dabao.\n- Iske baad \`/api/chat\` server-side se chalega aur **kisi bhi visitor ko API key form nahi dikhega!**\n\n> Tip: **Settings → Owner API Setup Guide** me step-by-step commands ready hain.`
        : `### How to Connect Your API Key Securely\n- **Never hardcode API keys in frontend JS** — anyone can inspect and steal them.\n- Open **Cloudflare Pages → Settings → Environment variables → Production**.\n- Add \`GROQ_API_KEY\` or \`GEMINI_API_KEY\`, save, and trigger a **Redeploy**.\n- \`/api/chat\` handles every user server-side so visitors never see an API key prompt!`;
    return { blueprint, reply, modeLabel: "Built-in Engineer" };
  }

  if (hasPrev && detectedId === "custom" && isFollowupMissing) {
    const subs = (blueprint.substitutes || [])
      .map((s) => `- **${s.missingPart}** nahi hai? → Use **${s.useInstead}** (${s.howToAdapt})`)
      .join("\n");
    const reply =
      language === "hinglish"
        ? `### ${blueprint.title} — Budget & Jugaad Breakdown\n- **Core total:** ₹${bom.totalCoreInr} | **Aapke paas bacha:** ₹${bom.ownedSavingsInr}\n- **Khareedna baaki:** **₹${bom.missingToBuyInr}** (${bom.missingCount} core parts missing)\n\n${
            missingList.length ? missingList.map((m) => `❌ **${m.name}** (₹${m.costInr})`).join("\n") : "✅ Saare core parts tumhare Lab Kit me hain!"
          }\n\n### Smart Substitutes\n${subs}\n\n> **Parts & ₹ BOM** tab se ek click me WhatsApp-ready shop list copy kar sakte ho!`
        : `### ${blueprint.title} — Budget & Substitutes\n- **Core total:** ₹${bom.totalCoreInr} | **Already owned:** ₹${bom.ownedSavingsInr}\n- **Remaining to buy:** **₹${bom.missingToBuyInr}** (${bom.missingCount} missing)\n\n${
            missingList.length ? missingList.map((m) => `❌ **${m.name}** (₹${m.costInr})`).join("\n") : "✅ You already own every core part!"
          }\n\n### Smart Substitutes\n${subs}`;
    return { blueprint, reply, modeLabel: "Built-in Engineer" };
  }

  if (hasPrev && detectedId === "custom" && isFollowupCode) {
    const tips = (blueprint.optimizationTips || []).map((t) => `- ${t}`).join("\n");
    const reply =
      language === "hinglish"
        ? `### ${blueprint.title} — Fast Code & Wiring Tips\n${tips}\n\n- **Golden Rule:** \`delay()\` hata ke \`millis()\` use karo, aur motors/pumps ke liye **alag battery + Common GND** lagao.\n- Right side ke **Diagram**, **Live Sim**, aur **Safety Check** tabs khol kar real-time testing karo!`
        : `### ${blueprint.title} — Speed & Wiring Tips\n${tips}\n\n- Avoid blocking \`delay()\` and always share a Common GND with external load power.\n- Open **Diagram**, **Live Sim**, and **Safety Check** to validate before plugging USB!`;
    return { blueprint, reply, modeLabel: "Built-in Engineer" };
  }

  const haveSummary =
    haveList.length > 0
      ? haveList.map((p) => `✅ ${p.name}`).join("\n")
      : language === "hinglish"
      ? "- Sidebar ke **My Lab Kit** me apne owned parts tick karo!"
      : "- Tick owned parts in **My Lab Kit** to track savings!";

  const missSummary =
    missingList.length > 0
      ? missingList.map((p) => `❌ ${p.name} — **₹${p.costInr}**`).join("\n")
      : "✅ Saare core parts ready hain!";

  const reply =
    language === "hinglish"
      ? `Badhiya idea hai! Maine **${blueprint.title}** ka complete blueprint, **₹${bom.missingToBuyInr}** ka remaining budget, **Electrical Safety Score**, **Interactive Diagram**, aur **Live Sensor Simulator** ready kar diya hai! 🚀\n\n### Tumhare Lab Kit me hai (${haveList.length})\n${haveSummary}\n\n### Missing Core Parts (${missingList.length})\n${missSummary}\n\n### Quick Safety Rule\n- ${blueprint.safetyWarnings[0]}\n\n> Neeche ke buttons se **Parts & ₹ BOM**, **Diagram**, **Live Sim**, ya **Safety Check** kholo — sensor slider hila ke real-time output dekho!`
      : `Awesome project! I built the full blueprint for **${blueprint.title}** — including an estimated **₹${bom.missingToBuyInr}** remaining BOM, **Electrical Safety Analyzer**, **Auto-Layout Schematic**, and a **Live Sensor Simulator**.\n\n### Already in Your Kit (${haveList.length})\n${haveSummary}\n\n### Missing Core Parts (${missingList.length})\n${missSummary}\n\n### Key Safety Check\n- ${blueprint.safetyWarnings[0]}\n\n> Open **Parts & ₹ BOM**, **Diagram**, **Live Sim**, or **Safety Check** below to test it live!`;

  return { blueprint, reply, modeLabel: "Built-in Engineer" };
}
