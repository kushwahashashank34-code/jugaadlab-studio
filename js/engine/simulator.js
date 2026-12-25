/**
 * JugaadLab Studio v2 — Live Virtual Circuit & Telemetry Simulator
 * Lets students drag a live sensor slider and immediately watch:
 * - Virtual 0.96" OLED SSD1306 readout
 * - Animated LED / Relay / Buzzer / Servo angle outputs
 * - Real-time HTML5 Canvas Oscilloscope / Serial Plotter waveform
 * - Live scrolling Serial Monitor output
 */

import { BLUEPRINTS } from "../data/blueprints.js";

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
