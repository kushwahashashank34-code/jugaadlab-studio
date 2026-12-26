/**
 * JugaadLab Studio — High-Level Interactive Animated Project Stage (HTML5 Canvas)
 * Automatically picks a custom animated scene for ANY project topic:
 * car | glove | launcher | plant | dustbin | gas | blind-stick | door | solar | drone | circuit
 * Students can demonstrate how their project looks & behaves even before buying parts!
 */

const VALID_SCENES = new Set([
  "car", "glove", "launcher", "plant", "dustbin", "gas",
  "blind-stick", "door", "solar", "drone", "circuit",
]);

export function detectSimScene(bp) {
  const explicit = String(bp?.simulator?.scene || "").toLowerCase().trim();
  if (VALID_SCENES.has(explicit)) return explicit;

  const blob = `${bp?.title || ""} ${bp?.domain || ""} ${bp?.projectBrief || ""} ${(bp?.components || []).map((c) => c.name).join(" ")}`.toLowerCase();

  if (/\b(glove|finger|hand\s*gesture|sign\s*language|flex\s*sensor|bionic\s*hand|prosthetic)\b/.test(blob)) return "glove";
  if (/\b(gun|turret|launcher|blaster|cannon|shooter|missile|dart|laser\s*tag|nerf|catapult)\b/.test(blob)) return "launcher";
  if (/\b(car|rc\s*car|rover|vehicle|truck|bus|robot\s*car|line\s*follower|obstacle\s*avoid|bluetooth\s*car|self\s*driving|smart\s*car|ambulance)\b/.test(blob)) return "car";
  if (/\b(plant|soil|moisture|irrigat|garden|watering|crop|farm|paudha|sinchai)\b/.test(blob)) return "plant";
  if (/\b(dustbin|trash|garbage|waste\s*bin|smart\s*bin)\b/.test(blob)) return "dustbin";
  if (/\b(gas|lpg|smoke|fire|flame|air\s*quality|aqi|pollution|co2|mq-?2|mq-?135)\b/.test(blob)) return "gas";
  if (/\b(blind\s*stick|smart\s*stick|cane|visually\s*impaired)\b/.test(blob)) return "blind-stick";
  if (/\b(door|lock|rfid|gate|barrier|attendance|fingerprint|entry)\b/.test(blob)) return "door";
  if (/\b(solar|sun\s*tracker|street\s*lamp|street\s*light|auto\s*lamp|ldr|night\s*light)\b/.test(blob)) return "solar";
  if (/\b(drone|quadcopter|fan|propeller|helicopter|cooling|ventilation)\b/.test(blob)) return "drone";
  return "circuit";
}

export function getSceneControls(scene) {
  switch (scene) {
    case "car":
      return {
        label: "Smart Car Controls",
        buttons: [
          { id: "toggleDrive", label: "Drive / Stop", type: "toggle" },
          { id: "toggleAuto", label: "Auto-Avoid", type: "toggle" },
          { id: "steerLeft", label: "← Left", type: "action" },
          { id: "steerRight", label: "Right →", type: "action" },
          { id: "toggleLights", label: "Lights", type: "toggle" },
          { id: "horn", label: "Horn", type: "pulse" },
        ],
      };
    case "glove":
      return {
        label: "Tap Fingers to Test Gestures",
        buttons: [
          { id: "f0", label: "Thumb", type: "finger", idx: 0 },
          { id: "f1", label: "Index (1)", type: "finger", idx: 1 },
          { id: "f2", label: "Middle (2)", type: "finger", idx: 2 },
          { id: "f3", label: "Ring (3)", type: "finger", idx: 3 },
          { id: "f4", label: "Pinky (4)", type: "finger", idx: 4 },
          { id: "palm", label: "Open Palm", type: "preset" },
          { id: "fist", label: "Fist", type: "preset" },
        ],
      };
    case "launcher":
      return {
        label: "Smart Launcher Controls (STEM Demo)",
        buttons: [
          { id: "aimUp", label: "Aim Up ↑", type: "action" },
          { id: "aimDown", label: "Aim Down ↓", type: "action" },
          { id: "toggleSafety", label: "Safety Lock", type: "toggle" },
          { id: "fire", label: "Launch / Fire", type: "fire" },
          { id: "reload", label: "Reload", type: "action" },
        ],
      };
    case "door":
      return {
        label: "Access Controls",
        buttons: [
          { id: "scanCard", label: "Scan Valid Card", type: "action" },
          { id: "scanBad", label: "Wrong Card", type: "action" },
        ],
      };
    case "solar":
      return {
        label: "Environment Controls",
        buttons: [
          { id: "dayNight", label: "Day / Night", type: "toggle" },
          { id: "autoTrack", label: "Sun Tracker", type: "toggle" },
        ],
      };
    case "drone":
      return {
        label: "Motor / Fan Controls",
        buttons: [
          { id: "toggleDrive", label: "Power On/Off", type: "toggle" },
        ],
      };
    default:
      return { label: "", buttons: [] };
  }
}

export function createInitialStageState(scene) {
  return {
    scene,
    t: 0,
    driving: true,
    autoAvoid: true,
    lightsOn: true,
    hornTimer: 0,
    carY: 0, // -1 left, 0 center, +1 right
    carTargetY: 0,
    roadOffset: 0,
    obstacleX: 340,
    // Glove 5 fingers (0 = open, 1 = bent)
    fingers: [0, 1, 0, 0, 0],
    fingerAnim: [0, 1, 0, 0, 0],
    // Launcher
    aimAngle: 32,
    safetyLocked: false,
    ammo: 6,
    hits: 0,
    projectiles: [],
    // Door
    doorOpen: 0,
    doorTarget: 0,
    doorMsg: "READY — Tap Scan Card",
    doorOk: true,
    // Solar
    sunAngle: 0.42,
    autoTrack: true,
    nightMode: false,
  };
}

export function describeGloveGesture(fingers = [0, 0, 0, 0, 0]) {
  const key = fingers.map((f) => (f ? "1" : "0")).join("");
  const map = {
    "00000": { name: "OPEN PALM", action: "HELLO / ALL CLEAR", color: "#10b981" },
    "11111": { name: "CLOSED FIST", action: "STOP / EMERGENCY BRAKE", color: "#f43f5e" },
    "01000": { name: "1 FINGER (INDEX)", action: "LIGHT / FAN ON", color: "#3b82f6" },
    "01100": { name: "2 FINGERS (PEACE)", action: "PUMP / MODE 2 ON", color: "#8b5cf6" },
    "01110": { name: "3 FINGERS", action: "SPEED MEDIUM", color: "#f59e0b" },
    "01111": { name: "4 FINGERS", action: "NEED WATER / HELP", color: "#06b6d4" },
    "10000": { name: "THUMBS UP", action: "YES / OK CONFIRMED", color: "#10b981" },
    "10001": { name: "CALL SIGN", action: "SEND ALERT / SMS", color: "#ef4444" },
    "00001": { name: "PINKY UP", action: "LOW BATTERY ALERT", color: "#f59e0b" },
  };
  if (map[key]) return map[key];
  const bentCount = fingers.filter(Boolean).length;
  return { name: `${bentCount} FINGER(S) BENT`, action: `CUSTOM CMD #${parseInt(key, 2)}`, color: "#38bdf8" };
}

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawSimStage(canvas, st, sim, sensorVal, secondaryOk, bp) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(280, canvas.clientWidth || 420);
  const h = 230;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const range = Math.max(1, (sim.max ?? 100) - (sim.min ?? 0));
  const norm = Math.max(0, Math.min(1, (sensorVal - (sim.min ?? 0)) / range));
  const triggered = sim.compare === "lt" ? sensorVal <= sim.threshold : sensorVal >= sim.threshold;
  const active = triggered || !secondaryOk;

  st.t += 0.04;

  // Dark sleek studio background
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#0b1220");
  bg.addColorStop(1, "#132038");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle blueprint grid
  ctx.strokeStyle = "rgba(148,163,184,0.09)";
  ctx.lineWidth = 1;
  for (let gx = 0; gx < w; gx += 28) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke(); }
  for (let gy = 0; gy < h; gy += 28) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }

  const scene = st.scene;

  if (scene === "car") {
    drawCarScene(ctx, w, h, st, norm, active, secondaryOk, sensorVal, sim);
  } else if (scene === "glove") {
    drawGloveScene(ctx, w, h, st);
  } else if (scene === "launcher") {
    drawLauncherScene(ctx, w, h, st, norm);
  } else if (scene === "plant") {
    drawPlantScene(ctx, w, h, st, norm, active, secondaryOk);
  } else if (scene === "dustbin") {
    drawDustbinScene(ctx, w, h, st, norm, active, sensorVal);
  } else if (scene === "gas") {
    drawGasScene(ctx, w, h, st, norm, active, sensorVal);
  } else if (scene === "blind-stick") {
    drawBlindStickScene(ctx, w, h, st, norm, active, sensorVal);
  } else if (scene === "door") {
    drawDoorScene(ctx, w, h, st, active);
  } else if (scene === "solar") {
    drawSolarScene(ctx, w, h, st, norm, active);
  } else if (scene === "drone") {
    drawDroneScene(ctx, w, h, st, norm, active);
  } else {
    drawCircuitScene(ctx, w, h, st, norm, active, bp);
  }

  // Top-left live badge
  rrect(ctx, 10, 10, 112, 22, 11);
  ctx.fillStyle = "rgba(15,23,42,0.78)";
  ctx.fill();
  ctx.strokeStyle = active ? "#f43f5e" : "#10b981";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(22, 21, 4, 0, Math.PI * 2);
  ctx.fillStyle = active ? "#f43f5e" : "#10b981";
  ctx.fill();
  ctx.fillStyle = "#f8fafc";
  ctx.font = "700 10px system-ui, sans-serif";
  ctx.fillText(scene.toUpperCase() + " LIVE", 32, 24.5);
}

function drawCarScene(ctx, w, h, st, norm, active, secondaryOk, sensorVal, sim) {
  // Road lanes
  const roadTop = 44;
  const roadH = h - 64;
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, roadTop, w, roadH);
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, roadTop, w, 4);
  ctx.fillRect(0, roadTop + roadH - 4, w, 4);

  const speed = st.driving && secondaryOk ? (2.2 + norm * 4.2) : 0;
  st.roadOffset = (st.roadOffset + speed) % 52;
  ctx.strokeStyle = "rgba(248,250,252,0.35)";
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 26]);
  ctx.lineDashOffset = -st.roadOffset;
  ctx.beginPath();
  ctx.moveTo(0, roadTop + roadH / 3);
  ctx.lineTo(w, roadTop + roadH / 3);
  ctx.moveTo(0, roadTop + (roadH * 2) / 3);
  ctx.lineTo(w, roadTop + (roadH * 2) / 3);
  ctx.stroke();
  ctx.setLineDash([]);

  // Obstacle movement
  if (st.driving && secondaryOk) {
    st.obstacleX -= speed * 0.75;
    if (st.obstacleX < -40) st.obstacleX = w + 30;
  }
  const obsY = roadTop + roadH / 2;
  // Auto-avoidance logic
  if (st.autoAvoid && st.obstacleX > 90 && st.obstacleX < 250 && Math.abs(st.carY) < 0.4) {
    st.carTargetY = -1;
  } else if (st.autoAvoid && (st.obstacleX < 55 || st.obstacleX > 270) && st.carTargetY !== 0) {
    st.carTargetY = 0;
  }
  st.carY += (st.carTargetY - st.carY) * 0.12;

  // Obstacle cone/box
  rrect(ctx, st.obstacleX - 16, obsY - 18, 32, 36, 7);
  ctx.fillStyle = "#f97316";
  ctx.fill();
  ctx.strokeStyle = "#fff7ed";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = "800 9px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("OBS", st.obstacleX, obsY + 3);
  ctx.textAlign = "left";

  // Car position
  const cx = 104;
  const cy = roadTop + roadH / 2 + st.carY * (roadH / 3.1);

  // Ultrasonic radar waves in front of car
  const beamLen = 58 + (1 - Math.min(1, Math.abs(st.obstacleX - cx) / 260)) * 45;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx + 38, cy);
  ctx.arc(cx + 38, cy, beamLen + 18, -0.34, 0.34);
  ctx.closePath();
  ctx.fillStyle = active ? "rgba(244,63,94,0.22)" : "rgba(56,189,248,0.18)";
  ctx.fill();
  const pulseR = ((st.t * 36) % (beamLen + 15));
  ctx.beginPath();
  ctx.arc(cx + 38, cy, pulseR, -0.32, 0.32);
  ctx.strokeStyle = active ? "rgba(244,63,94,0.75)" : "rgba(56,189,248,0.7)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Headlight beams
  if (st.lightsOn) {
    const beam = ctx.createLinearGradient(cx + 38, cy, cx + 160, cy);
    beam.addColorStop(0, "rgba(253,224,71,0.45)");
    beam.addColorStop(1, "rgba(253,224,71,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(cx + 36, cy - 16);
    ctx.lineTo(cx + 150, cy - 42);
    ctx.lineTo(cx + 150, cy + 42);
    ctx.lineTo(cx + 36, cy + 16);
    ctx.closePath();
    ctx.fill();
  }

  // Wheels
  ctx.fillStyle = "#020617";
  [[-26, -24], [14, -24], [-26, 17], [14, 17]].forEach(([wx, wy]) => {
    rrect(ctx, cx + wx, cy + wy, 18, 7, 3);
    ctx.fill();
  });

  // Car Chassis
  rrect(ctx, cx - 38, cy - 20, 76, 40, 12);
  const bodyGrad = ctx.createLinearGradient(cx - 38, cy - 20, cx + 38, cy + 20);
  bodyGrad.addColorStop(0, "#2563eb");
  bodyGrad.addColorStop(1, "#06b6d4");
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = "#e0f2fe";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Windshield + Roof
  rrect(ctx, cx - 18, cy - 14, 34, 28, 7);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  rrect(ctx, cx - 12, cy - 10, 20, 20, 5);
  ctx.fillStyle = "#38bdf8";
  ctx.fill();

  // HC-SR04 eyes on front bumper
  ctx.fillStyle = "#cbd5e1";
  ctx.beginPath();
  ctx.arc(cx + 35, cy - 6, 3.5, 0, Math.PI * 2);
  ctx.arc(cx + 35, cy + 6, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Horn ring
  if (st.hornTimer > 0) {
    st.hornTimer -= 1;
    ctx.strokeStyle = "rgba(250,204,21,0.85)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 42 + (20 - st.hornTimer) * 1.4, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Bottom HUD
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Speed: ${Math.round(speed * 18)} km/h  |  Sensor: ${sensorVal}${sim.unit || ""}  |  Auto-Avoid: ${st.autoAvoid ? "ON" : "OFF"}`, 14, h - 8);
}

function drawGloveScene(ctx, w, h, st) {
  const cx = w * 0.34;
  const cy = h * 0.72;
  const specs = [
    { name: "Thumb", ox: -54, oy: -18, len: 46, angle: -0.68, thick: 16 },
    { name: "Index", ox: -30, oy: -54, len: 62, angle: -0.14, thick: 14 },
    { name: "Middle", ox: -8, oy: -60, len: 70, angle: 0.0, thick: 14 },
    { name: "Ring", ox: 14, oy: -56, len: 62, angle: 0.14, thick: 14 },
    { name: "Pinky", ox: 34, oy: -46, len: 48, angle: 0.28, thick: 12 },
  ];

  // Animate each finger smoothly
  specs.forEach((sp, i) => {
    st.fingerAnim[i] += (st.fingers[i] - st.fingerAnim[i]) * 0.2;
    const bend = st.fingerAnim[i];
    ctx.save();
    ctx.translate(cx + sp.ox, cy + sp.oy);
    ctx.rotate(sp.angle);
    const curLen = sp.len * (1 - bend * 0.52);

    // Finger body
    rrect(ctx, -sp.thick / 2, -curLen, sp.thick, curLen + 10, sp.thick / 2);
    ctx.fillStyle = bend > 0.5 ? "#1d4ed8" : "#334155";
    ctx.fill();
    ctx.strokeStyle = bend > 0.5 ? "#60a5fa" : "#64748b";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Flex sensor glowing strip along finger
    ctx.strokeStyle = bend > 0.5 ? "#34d399" : "#fbbf24";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(0, -curLen + 8);
    ctx.stroke();

    // Tip sensor dot
    ctx.beginPath();
    ctx.arc(0, -curLen + 4, 4, 0, Math.PI * 2);
    ctx.fillStyle = bend > 0.5 ? "#34d399" : "#94a3b8";
    ctx.fill();
    ctx.restore();
  });

  // Palm & Wrist
  rrect(ctx, cx - 44, cy - 58, 88, 74, 22);
  ctx.fillStyle = "#1e293b";
  ctx.fill();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2;
  ctx.stroke();

  // ESP32/Arduino wrist PCB
  rrect(ctx, cx - 22, cy - 30, 44, 30, 6);
  ctx.fillStyle = "#0f766e";
  ctx.fill();
  ctx.fillStyle = "#e0f2fe";
  ctx.font = "700 8px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText("MCU", cx, cy - 12);
  ctx.textAlign = "left";

  // Right-side Gesture Output Display
  const g = describeGloveGesture(st.fingers);
  const rx = w * 0.56;
  const rw = w - rx - 18;
  rrect(ctx, rx, 44, rw, 146, 14);
  ctx.fillStyle = "#07131e";
  ctx.fill();
  ctx.strokeStyle = g.color;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#7dd3fc";
  ctx.font = "700 10px ui-monospace, monospace";
  ctx.fillText("DETECTED GESTURE", rx + 14, 68);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 15px system-ui, sans-serif";
  ctx.fillText(g.name, rx + 14, 96);

  ctx.fillStyle = g.color;
  ctx.font = "700 12.5px ui-monospace, monospace";
  ctx.fillText(g.action, rx + 14, 124);

  // Mini finger bars
  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 9.5px ui-monospace, monospace";
  ["T", "I", "M", "R", "P"].forEach((lbl, i) => {
    const bx = rx + 14 + i * 26;
    ctx.fillStyle = st.fingers[i] ? "#34d399" : "#334155";
    rrect(ctx, bx, 142, 18, 22, 4);
    ctx.fill();
    ctx.fillStyle = "#0f172a";
    ctx.font = "800 10px ui-monospace, monospace";
    ctx.fillText(lbl, bx + 5, 157);
  });
}

function drawLauncherScene(ctx, w, h, st, norm) {
  const groundY = h - 34;
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, groundY, w, 34);

  // Target on right
  const tx = w - 66;
  const ty = 78 + Math.sin(st.t * 0.9) * 26;
  [28, 19, 10].forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(tx, ty, r, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? "#ef4444" : "#f8fafc";
    ctx.fill();
  });

  // Base turret mount
  const bx = 78;
  const by = groundY - 24;
  rrect(ctx, bx - 30, groundY - 22, 60, 22, 6);
  ctx.fillStyle = "#334155";
  ctx.fill();

  // Barrel rotated by aimAngle
  const rad = -(st.aimAngle * Math.PI) / 180;
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(rad);
  // Aim laser guide
  if (!st.safetyLocked) {
    ctx.strokeStyle = "rgba(244,63,94,0.4)";
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(56, 0);
    ctx.lineTo(290, 0);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  rrect(ctx, -10, -10, 72, 20, 6);
  ctx.fillStyle = "#2563eb";
  ctx.fill();
  ctx.strokeStyle = "#93c5fd";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  rrect(ctx, 50, -7, 14, 14, 3);
  ctx.fillStyle = st.safetyLocked ? "#64748b" : "#f59e0b";
  ctx.fill();
  ctx.restore();

  // Servo hub
  ctx.beginPath();
  ctx.arc(bx, by, 14, 0, Math.PI * 2);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Update & draw projectiles
  st.projectiles = st.projectiles.filter((p) => {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.14; // gravity arc
    const dist = Math.hypot(p.x - tx, p.y - ty);
    if (dist < 28) {
      st.hits += 1;
      return false;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#fbbf24";
    ctx.fill();
    ctx.strokeStyle = "#fef3c7";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    return p.x < w + 20 && p.y < groundY;
  });

  // Charge bar & HUD
  rrect(ctx, w - 150, 12, 136, 26, 8);
  ctx.fillStyle = "rgba(15,23,42,0.82)";
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "700 10.5px ui-monospace, monospace";
  ctx.fillText(`AMMO:${st.ammo} | HITS:${st.hits}`, w - 140, 29);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Angle: ${st.aimAngle}°  |  Power: ${Math.round(norm * 100)}%  |  Safety: ${st.safetyLocked ? "LOCKED" : "ARMED"}`, 14, h - 10);
}

function drawPlantScene(ctx, w, h, st, norm, active, secondaryOk) {
  const groundY = h - 42;
  // Tank on left
  rrect(ctx, 28, 72, 68, 114, 10);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2;
  ctx.stroke();
  const tankLvl = secondaryOk ? 0.78 : 0.08;
  rrect(ctx, 32, 76 + (1 - tankLvl) * 106, 60, tankLvl * 106, 6);
  ctx.fillStyle = secondaryOk ? "#0284c7" : "#ef4444";
  ctx.fill();
  ctx.fillStyle = "#e0f2fe";
  ctx.font = "700 9.5px ui-monospace, monospace";
  ctx.fillText(secondaryOk ? "TANK OK" : "EMPTY!", 38, 134);

  // Pipe from tank to plant
  ctx.strokeStyle = active && secondaryOk ? "#38bdf8" : "#475569";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(96, 128);
  ctx.lineTo(w * 0.52, 128);
  ctx.lineTo(w * 0.52, 102);
  ctx.stroke();

  // Animated water droplets
  if (active && secondaryOk) {
    for (let i = 0; i < 6; i++) {
      const py = 104 + ((st.t * 48 + i * 16) % 52);
      ctx.beginPath();
      ctx.arc(w * 0.52 + (i % 2 === 0 ? -6 : 6), py, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = "#38bdf8";
      ctx.fill();
    }
  }

  // Pot & soil
  const px = w * 0.62;
  rrect(ctx, px - 46, groundY - 56, 92, 56, 10);
  ctx.fillStyle = "#b45309";
  ctx.fill();
  rrect(ctx, px - 40, groundY - 54, 80, 18, 5);
  ctx.fillStyle = norm > 0.6 ? "#92400e" : "#3f2e21"; // dry=lighter brown
  ctx.fill();

  // Plant stem & leaves
  ctx.strokeStyle = norm > 0.6 ? "#84cc16" : "#10b981";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(px, groundY - 54);
  ctx.lineTo(px, groundY - 116);
  ctx.stroke();
  [[-18, -86, -0.5], [18, -96, 0.5], [-16, -110, -0.4], [14, -118, 0.4]].forEach(([ox, oy, ang]) => {
    ctx.save();
    ctx.translate(px + ox, groundY + oy);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = norm > 0.65 ? "#a3e635" : "#22c55e";
    ctx.fill();
    ctx.restore();
  });

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Soil: ${norm > 0.6 ? "DRY" : "WET"}  |  Pump: ${active && secondaryOk ? "ON (Watering)" : "OFF"}`, 14, h - 12);
}

function drawDustbinScene(ctx, w, h, st, norm, active, sensorVal) {
  const bx = w * 0.5 - 48;
  const by = h - 134;
  // Bin body
  rrect(ctx, bx, by, 96, 108, 10);
  ctx.fillStyle = "#334155";
  ctx.fill();
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Swinging lid
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(active ? -1.15 : 0);
  rrect(ctx, -4, -12, 104, 14, 6);
  ctx.fillStyle = active ? "#10b981" : "#2563eb";
  ctx.fill();
  ctx.restore();

  // Approaching hand/person indicator based on distance slider
  const handX = bx - 22 - norm * 110;
  ctx.beginPath();
  ctx.arc(Math.max(24, handX), by - 16, 14, 0, Math.PI * 2);
  ctx.fillStyle = "#fbbf24";
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "700 11px ui-monospace, monospace";
  ctx.fillText(`Hand: ${sensorVal}cm  |  Lid: ${active ? "OPEN (100°)" : "CLOSED (10°)"}`, 14, h - 10);
}

function drawGasScene(ctx, w, h, st, norm, active, sensorVal) {
  // Animated rising gas cloud particles
  const count = Math.round(6 + norm * 18);
  for (let i = 0; i < count; i++) {
    const gx = 70 + ((i * 39 + st.t * 14) % (w - 140));
    const gy = h - 50 - ((st.t * 28 + i * 23) % 130);
    ctx.beginPath();
    ctx.arc(gx, gy, 10 + norm * 14, 0, Math.PI * 2);
    ctx.fillStyle = active ? `rgba(244,63,94,${0.12 + norm * 0.14})` : `rgba(148,163,184,0.12)`;
    ctx.fill();
  }
  // Siren dome
  const sx = w * 0.5, sy = h * 0.52;
  if (active) {
    const r = 34 + ((st.t * 45) % 44);
    ctx.strokeStyle = "rgba(244,63,94,0.65)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(sx, sy, 28, 0, Math.PI * 2);
  ctx.fillStyle = active ? "#ef4444" : "#10b981";
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(active ? "ALERT" : "SAFE", sx, sy + 4);
  ctx.textAlign = "left";
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Gas Level: ${sensorVal} ppm  |  Alarm: ${active ? "BUZZER + FAN ON" : "MONITORING"}`, 14, h - 10);
}

function drawBlindStickScene(ctx, w, h, st, norm, active, sensorVal) {
  const groundY = h - 38;
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, groundY, w, 38);
  // Stick
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(64, 58);
  ctx.lineTo(138, groundY - 4);
  ctx.stroke();
  // Pulse rings
  ctx.strokeStyle = active ? "rgba(244,63,94,0.8)" : "rgba(56,189,248,0.7)";
  ctx.lineWidth = 2.5;
  const pr = 16 + ((st.t * 48) % 85);
  ctx.beginPath();
  ctx.arc(138, groundY - 30, pr, -0.5, 0.35);
  ctx.stroke();
  // Obstacle
  const ox = 158 + norm * (w - 230);
  rrect(ctx, ox, groundY - 62, 34, 62, 6);
  ctx.fillStyle = "#f97316";
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Distance: ${sensorVal}cm  |  Buzzer/Vibration: ${active ? "FAST BEEP!" : "QUIET"}`, 14, h - 12);
}

function drawDoorScene(ctx, w, h, st, active) {
  st.doorOpen += ((st.doorTarget || (active ? 1 : 0)) - st.doorOpen) * 0.12;
  const dx = w * 0.5 - 52;
  const dy = 48;
  rrect(ctx, dx, dy, 104, 138, 8);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.strokeStyle = st.doorOk ? "#10b981" : "#f43f5e";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Sliding door leaf
  const slide = st.doorOpen * 76;
  rrect(ctx, dx + 4 + slide, dy + 4, 96, 130, 5);
  ctx.fillStyle = "#3b82f6";
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(st.doorMsg || (active ? "ACCESS GRANTED" : "LOCKED"), 14, h - 12);
}

function drawSolarScene(ctx, w, h, st, norm, active) {
  const isNight = st.nightMode || norm < 0.3;
  // Sun / Moon
  const sx = w * 0.25 + (st.autoTrack ? Math.sin(st.t * 0.3) * 80 : 0);
  ctx.beginPath();
  ctx.arc(sx, isNight ? 78 : 66, 22, 0, Math.PI * 2);
  ctx.fillStyle = isNight ? "#cbd5e1" : "#fbbf24";
  ctx.fill();
  // Panel
  ctx.save();
  ctx.translate(w * 0.42, 152);
  ctx.rotate(st.autoTrack && !isNight ? Math.sin(st.t * 0.3) * 0.2 : -0.15);
  rrect(ctx, -50, -10, 100, 16, 4);
  ctx.fillStyle = "#1d4ed8";
  ctx.fill();
  ctx.strokeStyle = "#93c5fd";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  // Street lamp
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(w * 0.78, h - 30);
  ctx.lineTo(w * 0.78, 86);
  ctx.stroke();
  if (isNight || active) {
    const glow = ctx.createRadialGradient(w * 0.78, 86, 4, w * 0.78, 86, 68);
    glow.addColorStop(0, "rgba(253,224,71,0.75)");
    glow.addColorStop(1, "rgba(253,224,71,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(w * 0.78, 86, 68, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Mode: ${isNight ? "NIGHT" : "DAY"}  |  Lamp: ${isNight || active ? "ON" : "OFF (Charging)"}`, 14, h - 10);
}

function drawDroneScene(ctx, w, h, st, norm, active) {
  const cx = w * 0.5;
  const hoverY = st.driving ? 132 - norm * 62 + Math.sin(st.t * 2.5) * 4 : 172;
  // Arms
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - 72, hoverY);
  ctx.lineTo(cx + 72, hoverY);
  ctx.stroke();
  // Rotors
  [-72, 72].forEach((ox) => {
    const bw = st.driving ? 28 + Math.sin(st.t * 16) * 14 : 26;
    ctx.fillStyle = active ? "#38bdf8" : "#cbd5e1";
    rrect(ctx, cx + ox - bw / 2, hoverY - 12, bw, 5, 3);
    ctx.fill();
  });
  // Core body
  rrect(ctx, cx - 26, hoverY - 10, 52, 22, 9);
  ctx.fillStyle = "#2563eb";
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Power: ${st.driving ? "ON" : "OFF"}  |  Thrust: ${Math.round(norm * 100)}%`, 14, h - 10);
}

function drawCircuitScene(ctx, w, h, st, norm, active, bp) {
  const y = h * 0.52;
  // Animated data flow dots
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(74, y);
  ctx.lineTo(w - 74, y);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const fx = 80 + ((st.t * 60 + i * 48) % (w - 160));
    ctx.beginPath();
    ctx.arc(fx, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = active ? "#f43f5e" : "#38bdf8";
    ctx.fill();
  }
  // Sensor, MCU, Output nodes
  const nodes = [
    { x: 64, lbl: "SENSOR", col: "#2563eb" },
    { x: w / 2, lbl: (bp?.mcu || "MCU").toUpperCase(), col: "#059669" },
    { x: w - 64, lbl: active ? "ACTIVE" : "READY", col: active ? "#f43f5e" : "#d97706" },
  ];
  nodes.forEach((n) => {
    rrect(ctx, n.x - 44, y - 28, 88, 56, 12);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
    ctx.strokeStyle = n.col;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 10.5px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(n.lbl.slice(0, 10), n.x, y + 4);
    ctx.textAlign = "left";
  });
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Input Level: ${Math.round(norm * 100)}%  |  Output: ${active ? "TRIGGERED ON" : "STANDBY"}`, 14, h - 12);
}

/** Captures a static high-res snapshot of the project's animated stage for PDF / Poster PNG! */
export function renderStageSnapshotCanvas(bp, sim, value, secondaryOk) {
  const c = document.createElement("canvas");
  c.width = 560;
  c.height = 230;
  Object.defineProperty(c, "clientWidth", { value: 560 });
  const st = createInitialStageState(detectSimScene(bp));
  drawSimStage(c, st, sim, value, secondaryOk, bp);
  return c;
}
