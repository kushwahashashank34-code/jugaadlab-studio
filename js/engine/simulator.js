/**
 * JugaadLab Studio v2 — Live Virtual Circuit & Telemetry Simulator
 * Lets students drag a live sensor slider and immediately watch:
 * - Virtual 0.96" OLED SSD1306 readout
 * - Animated LED / Relay / Buzzer / Servo angle outputs
 * - Real-time HTML5 Canvas Oscilloscope / Serial Plotter waveform
 * - Live scrolling Serial Monitor output
 */

import { BLUEPRINTS } from "../data/blueprints.js";

/**
 * Guarantees EVERY project (built-in, AI-generated, custom, converted, or software)
 * always has a realistic, interactive, topic-specific Live Simulator configuration!
 */
export function ensureSimulator(blueprint) {
  if (!blueprint) return null;
  const existing = blueprint.simulator;
  if (existing && typeof existing === "object" && existing.sensorLabel && Number.isFinite(Number(existing.max)) && Number(existing.max) > Number(existing.min || 0)) {
    return existing;
  }

  const blob = `${blueprint.title || ""} ${blueprint.domain || ""} ${(blueprint.components || []).map((c) => c.name).join(" ")}`.toLowerCase();
  const titleShort = String(blueprint.title || "PROJECT SIM").slice(0, 18).toUpperCase();
  const hasServo = /servo|sg90|door|lid|gate|arm|tracker|lock/.test(blob);
  const hasRelay = /relay|pump|fan|heater|bulb|lamp|motor|ac\s|valve/.test(blob);
  const hasBuzzer = /buzzer|alarm|alert|siren|gas|smoke|fire|leak|earthquake|seismic|blind|theft/.test(blob);

  let preset = {
    sensorLabel: "Primary Sensor Reading",
    unit: "",
    min: 0,
    max: 1023,
    initial: 580,
    threshold: 500,
    compare: "gt",
    secondaryLabel: "Power / Safety Guard OK",
    ledLabel: "Status LED",
  };

  if (/temp|heat|dht|bme|weather|incubator|fever|thermo/.test(blob)) {
    preset = { sensorLabel: "Temperature", unit: "°C", min: 10, max: 60, initial: 34, threshold: 32, compare: "gt", secondaryLabel: "Sensor Valid OK", ledLabel: "Heat Indicator" };
  } else if (/humid|moisture|soil|plant|irrigat|garden/.test(blob)) {
    preset = { sensorLabel: "Soil Moisture (Dry=High)", unit: "", min: 100, max: 1000, initial: 680, threshold: 550, compare: "gt", secondaryLabel: "Tank Level OK", ledLabel: "Pump LED" };
  } else if (/ultrasonic|hc-?sr04|distance|dustbin|blind|radar|parking|obstacle|sonar/.test(blob)) {
    preset = { sensorLabel: "Object Distance", unit: " cm", min: 2, max: 150, initial: 18, threshold: 25, compare: "lt", secondaryLabel: "Battery OK", ledLabel: "Alert LED" };
  } else if (/gas|lpg|smoke|mq-|air|co2|pollution|aqi/.test(blob)) {
    preset = { sensorLabel: "Gas / Air Concentration", unit: " ppm", min: 50, max: 1200, initial: 420, threshold: 350, compare: "gt", secondaryLabel: "Pre-heat Ready", ledLabel: "Hazard LED" };
  } else if (/ldr|light|dark|solar|sun|night|street\s*lamp|auto\s*lamp/.test(blob)) {
    preset = { sensorLabel: "Ambient Light", unit: " lux", min: 0, max: 1000, initial: 180, threshold: 300, compare: "lt", secondaryLabel: "Battery Charged", ledLabel: "Auto Lamp" };
  } else if (/rain|flood|water\s*level|tank|overflow|leak/.test(blob)) {
    preset = { sensorLabel: "Water Level", unit: "%", min: 0, max: 100, initial: 82, threshold: 75, compare: "gt", secondaryLabel: "Float Switch OK", ledLabel: "Overflow LED" };
  } else if (/sound|noise|clap|mic|decibel|voice/.test(blob)) {
    preset = { sensorLabel: "Sound Level", unit: " dB", min: 25, max: 110, initial: 72, threshold: 65, compare: "gt", secondaryLabel: "Mic Bias OK", ledLabel: "Trigger LED" };
  } else if (/earthquake|seismic|vibration|tilt|mpu|gyro|helmet|crash|fall|accident/.test(blob)) {
    preset = { sensorLabel: "Vibration / Impact", unit: " G", min: 0, max: 10, initial: 5, threshold: 4, compare: "gt", secondaryLabel: "IMU Calibrated", ledLabel: "Warning LED" };
  } else if (/fire|flame/.test(blob)) {
    preset = { sensorLabel: "Flame Intensity", unit: "%", min: 0, max: 100, initial: 65, threshold: 45, compare: "gt", secondaryLabel: "Sensor Armed", ledLabel: "Fire LED" };
  } else if (/pir|motion|intruder|theft|security|visitor|counter|door/.test(blob)) {
    preset = { sensorLabel: "Motion Confidence", unit: "%", min: 0, max: 100, initial: 75, threshold: 50, compare: "gt", secondaryLabel: "System Armed", ledLabel: "Motion LED" };
  } else if (/rfid|nfc|attendance|ticket|card/.test(blob)) {
    preset = { sensorLabel: "RFID Signal Match", unit: "%", min: 0, max: 100, initial: 88, threshold: 70, compare: "gt", secondaryLabel: "Reader Ready", ledLabel: "Access LED" };
  } else if (/speed|rpm|line|robot|car|bluetooth|bot/.test(blob)) {
    preset = { sensorLabel: "Track / Speed Input", unit: "%", min: 0, max: 100, initial: 62, threshold: 50, compare: "gt", secondaryLabel: "Motor Battery OK", ledLabel: "Drive LED" };
  } else if (blueprint.mcu === "software" || /web|app|api|website|ai|python|quiz|game/.test(blob)) {
    preset = { sensorLabel: "Active User Requests", unit: "/min", min: 0, max: 120, initial: 45, threshold: 60, compare: "gt", secondaryLabel: "API Key Healthy", ledLabel: "Server Live" };
  }

  return {
    ...preset,
    secondaryInitial: true,
    outputs: {
      ledLabel: preset.ledLabel,
      relayLabel: hasRelay ? "Main Output / Relay" : null,
      buzzerLabel: hasBuzzer ? "Alert Buzzer" : null,
      servoLabel: hasServo ? "Servo Actuator" : null,
    },
    oledTitle: titleShort,
    formatOled: (v, sec) => {
      if (!sec) return ["GUARD OVERRIDE!", "Check Safety", titleShort];
      const on = preset.compare === "lt" ? v <= preset.threshold : v >= preset.threshold;
      return [`${v}${preset.unit}`, on ? "STATE: ACTIVE" : "STATE: NORMAL", `Thr: ${preset.threshold}${preset.unit}`];
    },
  };
}

export function evaluateSimState(sim, sensorValue, secondaryOk, blueprintId = null) {
  const triggeredRaw = sim.compare === "lt" ? sensorValue <= sim.threshold : sensorValue >= sim.threshold;
  const faultOverride = !secondaryOk;
  const active = triggeredRaw || faultOverride;
  const formatter =
    (typeof sim.formatOled === "function" ? sim.formatOled : null) ||
    (blueprintId && BLUEPRINTS[blueprintId]?.simulator?.formatOled) ||
    null;
  const lines = formatter
    ? formatter(sensorValue, secondaryOk)
    : [
        `VAL: ${sensorValue}${sim.unit || ""}`,
        faultOverride ? "SAFETY OVERRIDE!" : active ? "TRIGGER: ON" : "STATE: READY",
        `TH: ${sim.threshold}`,
      ];
  const servoAngle = sim.outputs?.servoLabel ? (active ? 100 : 10) : null;
  return {
    triggered: triggeredRaw,
    faultOverride,
    active,
    oledLines: Array.isArray(lines) ? lines : [String(lines)],
    servoAngle,
  };
}

export function drawOscilloscope(canvas, samples, sim) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 380;
  const h = 112;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Scope background
  ctx.fillStyle = "#0b1220";
  ctx.fillRect(0, 0, w, h);

  // Grid lines
  ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
  ctx.lineWidth = 1;
  for (let gx = 0; gx < w; gx += 32) {
    ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
  }
  for (let gy = 0; gy < h; gy += 28) {
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
  }

  const range = Math.max(1, sim.max - sim.min);
  const mapY = (v) => h - 14 - ((v - sim.min) / range) * (h - 28);

  // Threshold dashed line
  const thY = mapY(sim.threshold);
  ctx.strokeStyle = "rgba(244, 63, 94, 0.78)";
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(0, thY);
  ctx.lineTo(w, thY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#fda4af";
  ctx.font = "600 10px ui-monospace, monospace";
  ctx.fillText(`TH=${sim.threshold}`, 6, Math.max(11, thY - 4));

  // Waveform line
  if (samples.length > 1) {
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    samples.forEach((v, i) => {
      const x = (i / Math.max(1, samples.length - 1)) * (w - 8) + 4;
      const y = mapY(v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}
