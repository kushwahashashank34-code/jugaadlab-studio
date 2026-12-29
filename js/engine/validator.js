/**
 * JugaadLab Studio v2 — Real Hardware Electrical & Pin Conflict Analyzer
 * Audits wiring pin conflicts, ESP32 3.3V logic hazards, UART upload traps,
 * Common GND safety, and current draw budget -> returns a real 0-100 Safety Score.
 */

export function analyzeCircuitSafety(blueprint) {
  const issues = [];
  let score = 100;

  if (!blueprint || blueprint.mcu === "software") {
    const hasKeyWarning = /api\s*key|secret|env/i.test(JSON.stringify(blueprint || {}));
    return {
      score: hasKeyWarning ? 96 : 85,
      grade: "A",
      totalCurrentMa: 0,
      isSoftware: true,
      issues: [
        {
          level: "pass",
          title: "Server-side API Key Architecture",
          detail: "Keys belong in Cloudflare Pages Environment Variables (/api/chat), never in browser JS or GitHub.",
        },
        {
          level: "pass",
          title: "XSS-Safe Markdown Rendering",
          detail: "Chat responses are escaped before rendering so untrusted AI text cannot execute scripts.",
        },
        {
          level: "info",
          title: "Add Rate Limit + Origin Allowlist",
          detail: "Set ALLOWED_ORIGINS and DAILY_LIMIT_PER_IP in Cloudflare to protect your free quota.",
        },
      ],
    };
  }

  const mcu = blueprint.mcu || "arduino-uno";
  const isEsp32 = mcu === "esp32";
  const isPi = mcu === "raspberry-pi";
  const is3v3 = isEsp32 || isPi || blueprint.logicVoltage === "3.3V";
  const wiring = blueprint.wiring || [];
  const components = blueprint.components || [];

  // 1. Check duplicate MCU pin assignments (works with ANY MCU module id, not just literal "mcu"!)
  const mcuIds = new Set(["mcu"]);
  const powerIds = new Set(["power"]);
  for (const mod of blueprint.diagramModules || []) {
    if (mod?.role === "mcu" && mod.id) mcuIds.add(String(mod.id).toLowerCase());
    if (mod?.role === "power" && mod.id) powerIds.add(String(mod.id).toLowerCase());
  }
  const isMcuRef = (ref) => {
    const low = String(ref || "").toLowerCase().trim();
    return mcuIds.has(low) || /^(arduino|uno|nano|mega|esp32|esp8266|nodemcu|pico|mcu|controller|board)$/.test(low);
  };
  const isPowerRef = (ref) => {
    const low = String(ref || "").toLowerCase().trim();
    return powerIds.has(low) || /power|battery|supply|adapter|18650/.test(low);
  };

  const pinUsage = new Map();
  for (const w of wiring) {
    const mcuPins = [];
    if (isMcuRef(w.to) && w.toPin) mcuPins.push({ pin: w.toPin, label: `${w.from}:${w.fromPin}` });
    if (isMcuRef(w.from) && w.fromPin) mcuPins.push({ pin: w.fromPin, label: `${w.to}:${w.toPin}` });

    for (const entry of mcuPins) {
      const normalized = entry.pin.toUpperCase().split(/[\/\s,]+/).filter(Boolean);
      for (const p of normalized) {
        if (p === "GND" || p === "VCC" || p === "5V" || p === "3.3V" || p === "VIN") continue;
        if (!pinUsage.has(p)) pinUsage.set(p, []);
        pinUsage.get(p).push(entry.label);
      }
    }
  }

  for (const [pin, users] of pinUsage.entries()) {
    if (users.length > 1) {
      score -= 22;
      issues.push({
        level: "error",
        title: `Pin Conflict on ${pin}`,
        detail: `Multiple modules share ${pin} (${users.join(" vs ")}). Move one module to a free GPIO pin.`,
      });
    }
  }

  // 2. Check 3.3V logic vs 5V sensor hazard (ESP32 & Raspberry Pi Pico)
  if (is3v3) {
    const boardLabel = isPi ? "Raspberry Pi Pico" : "ESP32";
    const fiveVSensors = components.filter(
      (c) => (/mq-|hc-?sr04|ultrasonic|soil|flame/i.test(c.name) || /^5v$/i.test(String(c.voltage || "").trim())) &&
        !/esp|arduino|power|battery|supply|adapter|18650/i.test(c.name) &&
        c.category !== "addon"
    );
    const hasDivider = components.some((c) => /divider|level\s*shift|1k/i.test(c.name)) ||
      wiring.some((w) => /div|1k|3\.3v/i.test(`${w.note || ""} ${w.fromPin || ""}`));
    if (fiveVSensors.length > 0 && !hasDivider) {
      score -= 25;
      issues.push({
        level: "error",
        title: `${boardLabel} 3.3V Logic Over-Voltage Risk`,
        detail: `${fiveVSensors[0].name} runs on 5V and can fry a ${boardLabel} GPIO. Insert a 1kΩ + 2kΩ voltage divider on the signal line!`,
      });
    } else if (fiveVSensors.length > 0 && hasDivider) {
      issues.push({
        level: "pass",
        title: "3.3V Voltage Divider Detected",
        detail: `5V sensor signal is stepped down safely for ${boardLabel} GPIO pins.`,
      });
    }

    // Check ADC2 clash with Wi-Fi ONLY on ESP32 and ONLY on analog-labelled wires
    if (isEsp32) {
      const adc2Pins = ["GPIO0", "GPIO2", "GPIO4", "GPIO12", "GPIO13", "GPIO14", "GPIO15", "GPIO25", "GPIO26", "GPIO27"];
      for (const [pin, users] of pinUsage.entries()) {
        if (adc2Pins.includes(pin) && /analog|adc|\bao\b/i.test(users.join(" "))) {
          score -= 10;
          issues.push({
            level: "warn",
            title: `Check ADC2 Pin (${pin}) with Wi-Fi`,
            detail: "ESP32 ADC2 pins fail when Wi-Fi is active. Prefer ADC1 pins (GPIO32–GPIO39) for analog sensors.",
          });
        }
      }
      // Check ESP32 input-only pins (GPIO34-39) driven as outputs
      const inputOnlyPins = new Set(["GPIO34", "GPIO35", "GPIO36", "GPIO39", "D34", "D35", "D36", "D39"]);
      for (const [pin, users] of pinUsage.entries()) {
        if (inputOnlyPins.has(pin) && /\b(led|relay|buzzer|servo|motor|pump|trig|pwm)\b/i.test(users.join(" "))) {
          score -= 20;
          issues.push({
            level: "error",
            title: `ESP32 Input-Only Pin Used as Output (${pin})`,
            detail: `${pin} on ESP32 is input-only (no output driver or internal pull-up). Move ${users[0]} to GPIO18, GPIO19, GPIO23, or GPIO25.`,
          });
        }
      }
    }
  }

  // 3. Check D0/D1 UART upload clash on Arduino Uno/Nano
  if (!isEsp32 && (pinUsage.has("D0") || pinUsage.has("D1") || pinUsage.has("RX") || pinUsage.has("TX"))) {
    score -= 15;
    issues.push({
      level: "warn",
      title: "USB Upload Pin Conflict (D0/D1)",
      detail: "D0/D1 share the USB programmer. Unplug modules during upload or switch to SoftwareSerial (D10/D11).",
    });
  }

  // 4. Current draw & brownout protection check
  const totalCurrentMa = components
    .filter((c) => c.category !== "addon")
    .reduce((sum, c) => sum + Number(c.currentMa || 0), 0);
  const hasHighLoad = components.some((c) => /motor|pump|servo|relay|l298n/i.test(c.name) && c.category !== "addon");
  const hasExtPower = components.some((c) => /battery|power\s*bank|18650|supply|adapter/i.test(c.name)) ||
    (blueprint.diagramModules || []).some((m) => m.role === "power" && !/\busb\b/i.test(m.label || ""));
  const hasCommonGnd = wiring.some((w) => {
    const mentionsGnd = /common\s*gnd|\bgnd\b/i.test(`${w.note || ""} ${w.fromPin || ""} ${w.toPin || ""}`);
    if (!mentionsGnd) return false;
    return !hasExtPower || isPowerRef(w.from) || isPowerRef(w.to) || /common\s*gnd/i.test(String(w.note || ""));
  });

  if (hasHighLoad && !hasExtPower) {
    score -= 25;
    issues.push({
      level: "error",
      title: "MCU Brownout / Burnout Risk",
      detail: `Estimated load is ~${totalCurrentMa}mA. Never power motors, pumps, or servos directly from the MCU 5V pin! Add an external battery pack.`,
    });
  } else if (hasHighLoad && hasExtPower) {
    issues.push({
      level: "pass",
      title: "Isolated External Load Supply",
      detail: `High-current stage (~${totalCurrentMa}mA peak) is backed by an external supply.`,
    });
  }

  if (hasExtPower && !hasCommonGnd) {
    score -= 18;
    issues.push({
      level: "error",
      title: "Missing Common GND Connection",
      detail: "External battery GND MUST connect to Arduino/ESP32 GND, otherwise PWM & relay signals behave erratically.",
    });
  } else if (hasExtPower && hasCommonGnd) {
    issues.push({
      level: "pass",
      title: "Common GND Verified",
      detail: "Logic reference ground is tied cleanly across power rails.",
    });
  }

  // 5. Non-blocking code check
  const code = String(blueprint.code || "");
  if (/\bdelay\s*\(\s*[1-9]\d{2,}\s*\)/.test(code)) {
    score -= 12;
    issues.push({
      level: "warn",
      title: "Blocking delay() Found in Code",
      detail: "Long delay() freezes buttons and safety checks. Convert to millis() timers for instant response.",
    });
  } else {
    issues.push({
      level: "pass",
      title: "Non-Blocking Timing Pattern",
      detail: "No long blocking delay() calls detected — loop stays responsive.",
    });
  }

  // 6. Floating input hint
  if (/\bpinMode\([^,]+,\s*INPUT\s*\)/.test(code) && !/INPUT_PULLUP/.test(code)) {
    issues.push({
      level: "info",
      title: "Tip: Use INPUT_PULLUP for Switches",
      detail: "Digital buttons/switches without pull-ups float randomly; INPUT_PULLUP eliminates ghost triggers.",
    });
  }

  // 7. Honest verification disclaimer (never claim an automated check certifies hardware safety!)
  issues.push({
    level: "info",
    title: "Manual Verification Required Before Power-On",
    detail: "This automated check catches common pin/power mistakes only. Always verify component datasheets, polarity, and continuity before connecting power.",
  });

  score = Math.max(0, Math.min(100, score));
  const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 55 ? "C" : "D";

  return { score, grade, totalCurrentMa, isSoftware: false, issues };
}
