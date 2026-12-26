/**
 * JugaadLab Studio v3 — Rich Storyboarded Animated Live Simulation Engine
 * - Auto-Demo plays smoothly the instant a student opens Live Sim!
 * - Detailed real-life animated scenes:
 *   dustbin | car | glove | launcher | plant | gas | blind-stick | door | solar |
 *   drone | traffic | parking | radar | arm | home | water-tank | custom (universal!)
 * - Every custom/unknown project uses AI-provided `simSpec` (actor, device, sensor, output)
 *   so literally ANY project gets a meaningful, easy-to-understand animated simulation!
 */

const VALID_SCENES = new Set([
  "dustbin", "car", "glove", "launcher", "plant", "gas", "blind-stick",
  "door", "solar", "drone", "traffic", "parking", "radar", "arm",
  "home", "water-tank", "custom",
]);

export function detectSimScene(bp) {
  const explicit = String(bp?.simulator?.scene || "").toLowerCase().trim();
  if (VALID_SCENES.has(explicit) && explicit !== "circuit") return explicit;

  const blob = `${bp?.title || ""} ${bp?.domain || ""} ${bp?.projectBrief || ""} ${(bp?.components || []).map((c) => c.name).join(" ")}`.toLowerCase();

  if (/\b(dustbin|trash|garbage|waste\s*bin|smart\s*bin|kachra)\b/.test(blob)) return "dustbin";
  if (/\b(glove|finger|hand\s*gesture|sign\s*language|flex\s*sensor|bionic\s*hand|prosthetic)\b/.test(blob)) return "glove";
  if (/\b(gun|turret|launcher|blaster|cannon|shooter|missile|dart|laser\s*tag|nerf|catapult)\b/.test(blob)) return "launcher";
  if (/\b(railway|crossing|train|traffic\s*light|signal\s*light|zebra\s*crossing)\b/.test(blob)) return "traffic";
  if (/\b(parking|toll|boom\s*barrier|slot\s*detector)\b/.test(blob)) return "parking";
  if (/\b(radar|sonar\s*scanner|180\s*degree|sweeping\s*sensor)\b/.test(blob)) return "radar";
  if (/\b(robotic\s*arm|robot\s*arm|pick\s*and\s*place|gripper|crane|hydraulic\s*arm)\b/.test(blob)) return "arm";
  if (/\b(water\s*tank|overhead\s*tank|tank\s*overflow|flood\s*alarm|rain\s*alarm|sump)\b/.test(blob)) return "water-tank";
  if (/\b(smart\s*home|home\s*automation|clap\s*switch|room\s*light|bluetooth\s*home|voice\s*home|appliance|bulb\s*control)\b/.test(blob)) return "home";
  if (/\b(car|rc\s*car|rover|vehicle|truck|bus|robot\s*car|line\s*follower|obstacle\s*avoid|bluetooth\s*car|self\s*driving|smart\s*car|ambulance)\b/.test(blob)) return "car";
  if (/\b(plant|soil|moisture|irrigat|garden|watering|crop|farm|paudha|sinchai)\b/.test(blob)) return "plant";
  if (/\b(gas|lpg|smoke|fire|flame|air\s*quality|aqi|pollution|co2|mq-?2|mq-?135)\b/.test(blob)) return "gas";
  if (/\b(blind\s*stick|smart\s*stick|cane|visually\s*impaired)\b/.test(blob)) return "blind-stick";
  if (/\b(door|lock|rfid|gate|attendance|fingerprint|entry|intruder|pir|security|theft|burglar)\b/.test(blob)) return "door";
  if (/\b(solar|sun\s*tracker|street\s*lamp|street\s*light|auto\s*lamp|ldr|night\s*light)\b/.test(blob)) return "solar";
  if (/\b(drone|quadcopter|fan|propeller|helicopter|cooling|ventilation)\b/.test(blob)) return "drone";
  return "custom";
}

export function getSceneControls(scene) {
  const autoBtn = { id: "toggleDemo", label: "Auto Demo", type: "toggle" };
  switch (scene) {
    case "dustbin":
      return {
        label: "Touchless Dustbin Live Demo",
        buttons: [
          autoBtn,
          { id: "walkPerson", label: "Person Approach", type: "action" },
          { id: "toggleLid", label: "Open / Close Lid", type: "toggle" },
          { id: "emptyBin", label: "Empty Bin", type: "action" },
        ],
      };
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
          autoBtn,
          { id: "scanCard", label: "Valid Entry", type: "action" },
          { id: "scanBad", label: "Wrong Card / Intruder", type: "action" },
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
    case "home":
      return {
        label: "Smart Room Controls",
        buttons: [
          autoBtn,
          { id: "toggleLights", label: "Room Light", type: "toggle" },
          { id: "toggleDrive", label: "Fan ON/OFF", type: "toggle" },
          { id: "horn", label: "Clap Trigger!", type: "action" },
        ],
      };
    case "drone":
      return { label: "Motor / Fan Controls", buttons: [{ id: "toggleDrive", label: "Power ON/OFF", type: "toggle" }] };
    case "arm":
      return { label: "Robotic Arm Controls", buttons: [autoBtn, { id: "armPick", label: "Pick & Place", type: "action" }] };
    case "traffic":
      return { label: "Crossing / Signal Controls", buttons: [autoBtn, { id: "horn", label: "Send Train/Car", type: "action" }] };
    default:
      return {
        label: "Interactive Live Demo",
        buttons: [autoBtn, { id: "walkPerson", label: "Trigger Event", type: "action" }],
      };
  }
}

export function createInitialStageState(scene) {
  return {
    scene,
    t: 0,
    autoDemo: true,
    // Shared event/demo progress (0..1 cycle)
    demoPhase: 0,
    // Dustbin
    personX: 0.08, // 0..1 normalized across scene
    lidAngle: 0,   // 0..1.25 rad
    lidManual: false,
    lidTargetOpen: false,
    trashDropY: -1,
    binFill: 0.35,
    // Car
    driving: true,
    autoAvoid: true,
    lightsOn: true,
    hornTimer: 0,
    carY: 0,
    carTargetY: 0,
    roadOffset: 0,
    obstacleX: 340,
    // Glove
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
    doorMsg: "SCANNING — Tap Valid Entry",
    doorOk: true,
    // Solar
    autoTrack: true,
    nightMode: false,
    // Arm
    armPhase: 0,
    // Traffic
    trainX: -90,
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

/** Draws a crisp animated walking person silhouette! */
function drawPerson(ctx, x, footY, walkCycle, armRaise = 0, holdingTrash = false) {
  const bob = Math.abs(Math.sin(walkCycle)) * 3;
  const legSwing = Math.sin(walkCycle) * 8;
  ctx.save();
  ctx.translate(x, footY - bob);

  // Legs
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-4, -36); ctx.lineTo(-4 + legSwing, -2);
  ctx.moveTo(4, -36); ctx.lineTo(4 - legSwing, -2);
  ctx.stroke();

  // Torso
  rrect(ctx, -13, -72, 26, 40, 8);
  ctx.fillStyle = "#3b82f6";
  ctx.fill();
  ctx.strokeStyle = "#bfdbfe";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Head
  ctx.beginPath();
  ctx.arc(0, -86, 12, 0, Math.PI * 2);
  ctx.fillStyle = "#fde68a";
  ctx.fill();
  // Hair cap
  ctx.beginPath();
  ctx.arc(0, -89, 12, Math.PI, 0);
  ctx.fillStyle = "#1e293b";
  ctx.fill();

  // Reaching arm
  ctx.strokeStyle = "#fde68a";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(9, -62);
  const hx = 28 + armRaise * 18;
  const hy = -54 - armRaise * 22;
  ctx.lineTo(hx, hy);
  ctx.stroke();

  // Crumpled paper / trash ball in hand
  if (holdingTrash) {
    ctx.beginPath();
    ctx.arc(hx + 5, hy - 2, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#f1f5f9";
    ctx.fill();
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSimStage(canvas, st, sim, sensorVal, secondaryOk, bp) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(280, canvas.clientWidth || 420);
  const h = 250;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const range = Math.max(1, (sim.max ?? 100) - (sim.min ?? 0));
  const norm = Math.max(0, Math.min(1, (sensorVal - (sim.min ?? 0)) / range));
  const triggered = sim.compare === "lt" ? sensorVal <= sim.threshold : sensorVal >= sim.threshold;
  const active = triggered || !secondaryOk;

  st.t += 0.045;
  if (st.autoDemo) st.demoPhase = (st.demoPhase + 0.0045) % 1;

  // Sleek dark stage background
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#0b1220");
  bg.addColorStop(1, "#16243d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Blueprint grid
  ctx.strokeStyle = "rgba(148,163,184,0.08)";
  ctx.lineWidth = 1;
  for (let gx = 0; gx < w; gx += 28) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke(); }
  for (let gy = 0; gy < h; gy += 28) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }

  const scene = st.scene;
  if (scene === "dustbin") drawDustbinScene(ctx, w, h, st, norm, active, sensorVal);
  else if (scene === "car") drawCarScene(ctx, w, h, st, norm, active, secondaryOk, sensorVal, sim);
  else if (scene === "glove") drawGloveScene(ctx, w, h, st);
  else if (scene === "launcher") drawLauncherScene(ctx, w, h, st, norm);
  else if (scene === "plant") drawPlantScene(ctx, w, h, st, norm, active, secondaryOk);
  else if (scene === "gas") drawGasScene(ctx, w, h, st, norm, active, sensorVal);
  else if (scene === "blind-stick") drawBlindStickScene(ctx, w, h, st, norm, active, sensorVal);
  else if (scene === "door") drawDoorScene(ctx, w, h, st, active);
  else if (scene === "solar") drawSolarScene(ctx, w, h, st, norm, active);
  else if (scene === "drone") drawDroneScene(ctx, w, h, st, norm, active);
  else if (scene === "traffic") drawTrafficScene(ctx, w, h, st);
  else if (scene === "parking") drawParkingScene(ctx, w, h, st, active);
  else if (scene === "radar") drawRadarScene(ctx, w, h, st, norm, active, sensorVal);
  else if (scene === "arm") drawArmScene(ctx, w, h, st);
  else if (scene === "home") drawHomeScene(ctx, w, h, st, active);
  else if (scene === "water-tank") drawWaterTankScene(ctx, w, h, st, norm, active, sensorVal);
  else drawUniversalScene(ctx, w, h, st, norm, active, sensorVal, sim, bp);

  // Top-left live indicator pill
  rrect(ctx, 10, 10, 134, 22, 11);
  ctx.fillStyle = "rgba(15,23,42,0.82)";
  ctx.fill();
  ctx.strokeStyle = active ? "#f43f5e" : "#10b981";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(22, 21, 4, 0, Math.PI * 2);
  ctx.fillStyle = active ? "#f43f5e" : "#10b981";
  ctx.fill();
  ctx.fillStyle = "#f8fafc";
  ctx.font = "700 9.5px system-ui, sans-serif";
  ctx.fillText(`${scene.toUpperCase()} · ${st.autoDemo ? "AUTO" : "LIVE"}`, 32, 24.5);
}

/** 1. STORYBOARDED TOUCHLESS SMART DUSTBIN SCENE! */
function drawDustbinScene(ctx, w, h, st, norm, active, sensorVal) {
  const floorY = h - 34;
  // Room floor
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, floorY, w, 34);
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, floorY, w, 3);

  const binX = w * 0.68;
  const binW = 94;
  const binH = 118;
  const binTop = floorY - binH;

  // Auto-Demo timeline (0..1): approach -> sense & open -> drop trash -> walk away -> close
  let phaseLabel = "Waiting for person…";
  let armRaise = 0;
  let holdingTrash = false;
  let wantOpen = st.lidManual ? st.lidTargetOpen : active;
  let distCm = Math.round(8 + norm * 90);
  let walkCycle = 0;

  if (st.autoDemo) {
    const p = st.demoPhase;
    if (p < 0.28) {
      // Person walks toward bin
      const k = p / 0.28;
      st.personX = 0.08 + k * 0.34;
      walkCycle = st.t * 5;
      holdingTrash = true;
      phaseLabel = "1. Person approaching dustbin with trash…";
      distCm = Math.round(95 - k * 78);
      wantOpen = false;
    } else if (p < 0.42) {
      // Sensed! Ultrasonic bounces, servo opens lid
      st.personX = 0.42;
      armRaise = (p - 0.28) / 0.14;
      holdingTrash = true;
      wantOpen = true;
      distCm = 14;
      phaseLabel = "2. HC-SR04 Sensed (14 cm)! Servo opening lid…";
    } else if (p < 0.62) {
      // Trash drops inside bin
      st.personX = 0.42;
      armRaise = 1;
      wantOpen = true;
      distCm = 12;
      const k = (p - 0.42) / 0.20;
      st.trashDropY = binTop - 28 + k * (binH * (1 - st.binFill) + 18);
      holdingTrash = false;
      phaseLabel = "3. Dropping trash inside (Touchless — 0 germs!)";
      if (k > 0.92 && st.binFill < 0.85) st.binFill += 0.004;
    } else if (p < 0.78) {
      // Person walks back
      const k = (p - 0.62) / 0.16;
      st.personX = 0.42 - k * 0.30;
      walkCycle = st.t * 5;
      wantOpen = false;
      st.trashDropY = -1;
      distCm = Math.round(18 + k * 75);
      phaseLabel = "4. Person left — Auto-closing lid in 3s…";
    } else {
      st.personX = 0.12;
      wantOpen = false;
      st.trashDropY = -1;
      distCm = 92;
      phaseLabel = "5. Lid CLOSED cleanly · Waiting for next person";
    }
  } else {
    st.personX = 0.46 - norm * 0.34;
    holdingTrash = true;
    armRaise = wantOpen ? 0.9 : 0.15;
    phaseLabel = wantOpen ? "LID OPEN — Sensor detected object!" : "LID CLOSED — Move slider closer!";
  }

  // Smooth servo lid animation (0 rad closed -> -1.25 rad wide open)
  st.lidAngle += ((wantOpen ? -1.25 : 0) - st.lidAngle) * 0.16;
  const servoDeg = Math.round(Math.abs(st.lidAngle) / 1.25 * 100);

  // Person
  const px = Math.max(36, st.personX * w);
  drawPerson(ctx, px, floorY, walkCycle, armRaise, holdingTrash);

  // Ultrasonic sonar waves from HC-SR04 sensor on front of bin
  const sx = binX - binW / 2;
  const sy = binTop + 26;
  const waveColor = wantOpen ? "#10b981" : "#38bdf8";
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const r = ((st.t * 34 + i * 28) % 90) + 8;
    ctx.beginPath();
    ctx.arc(sx, sy, r, Math.PI * 0.78, Math.PI * 1.22);
    ctx.strokeStyle = waveColor;
    ctx.globalAlpha = Math.max(0.15, 1 - r / 96);
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  ctx.restore();

  // Distance line & pill between person & sensor
  ctx.strokeStyle = wantOpen ? "rgba(16,185,129,0.55)" : "rgba(56,189,248,0.35)";
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(px + 22, sy);
  ctx.lineTo(sx - 6, sy);
  ctx.stroke();
  ctx.setLineDash([]);
  const midD = (px + 22 + sx - 6) / 2;
  rrect(ctx, midD - 28, sy - 22, 56, 17, 6);
  ctx.fillStyle = wantOpen ? "#065f46" : "#0f172a";
  ctx.fill();
  ctx.fillStyle = wantOpen ? "#6ee7b7" : "#7dd3fc";
  ctx.font = "700 9.5px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText(`${distCm} cm`, midD, sy - 10);
  ctx.textAlign = "left";

  // Falling trash paper ball
  if (st.trashDropY > 0) {
    ctx.beginPath();
    ctx.arc(binX, st.trashDropY, 8, 0, Math.PI * 2);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = "#475569";
    ctx.stroke();
  }

  // Dustbin body
  const left = binX - binW / 2;
  rrect(ctx, left, binTop, binW, binH, 10);
  const bGrad = ctx.createLinearGradient(left, binTop, left + binW, binTop);
  bGrad.addColorStop(0, "#1e293b");
  bGrad.addColorStop(0.5, "#334155");
  bGrad.addColorStop(1, "#1e293b");
  ctx.fillStyle = bGrad;
  ctx.fill();
  ctx.strokeStyle = wantOpen ? "#10b981" : "#64748b";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Internal fill-level indicator window
  const winW = 14, winH = 68;
  rrect(ctx, binX + 22, binTop + 34, winW, winH, 5);
  ctx.fillStyle = "#0b1220";
  ctx.fill();
  const fillH = Math.min(1, st.binFill) * (winH - 4);
  rrect(ctx, binX + 24, binTop + 34 + winH - 2 - fillH, winW - 4, fillH, 3);
  ctx.fillStyle = st.binFill > 0.78 ? "#ef4444" : "#10b981";
  ctx.fill();

  // HC-SR04 Ultrasonic Eyes on front
  rrect(ctx, left - 6, binTop + 14, 14, 24, 3);
  ctx.fillStyle = "#0284c7";
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.beginPath(); ctx.arc(left - 2, binTop + 21, 3.5, 0, Math.PI * 2); ctx.arc(left - 2, binTop + 31, 3.5, 0, Math.PI * 2); ctx.fill();

  // Status LED + Servo angle badge
  ctx.beginPath();
  ctx.arc(binX - 18, binTop + 24, 6, 0, Math.PI * 2);
  ctx.fillStyle = wantOpen ? "#22c55e" : "#ef4444";
  ctx.fill();
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "700 9.5px ui-monospace, monospace";
  ctx.fillText("BIN", binX - 8, binTop + 62);
  ctx.fillStyle = "#7dd3fc";
  ctx.fillText(`${Math.round(st.binFill * 100)}% FULL`, binX - 32, binTop + 82);

  // Hinged Servo Lid (hinge on right edge so it opens toward the person cleanly!)
  ctx.save();
  ctx.translate(left + binW - 4, binTop + 2);
  ctx.rotate(-st.lidAngle); // opens upward & right
  rrect(ctx, -binW + 2, -14, binW + 8, 15, 6);
  ctx.fillStyle = wantOpen ? "#10b981" : "#2563eb";
  ctx.fill();
  ctx.strokeStyle = "#e0f2fe";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Lid handle
  rrect(ctx, -binW / 2 - 12, -20, 26, 6, 3);
  ctx.fillStyle = "#cbd5e1";
  ctx.fill();
  ctx.restore();

  // Servo hinge dot
  ctx.beginPath();
  ctx.arc(left + binW - 4, binTop + 2, 7, 0, Math.PI * 2);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.strokeStyle = "#fbbf24";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top-right Servo readout
  rrect(ctx, w - 118, 10, 106, 22, 8);
  ctx.fillStyle = "rgba(15,23,42,0.82)";
  ctx.fill();
  ctx.fillStyle = "#fbbf24";
  ctx.font = "700 9.5px ui-monospace, monospace";
  ctx.fillText(`SERVO: ${servoDeg}°`, w - 104, 24.5);

  // Bottom story caption
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.fillText(phaseLabel, 14, h - 11);
}

/** UNIVERSAL ANIMATED STORYBOARD SCENE (For ANY Custom Project Idea!) */
function drawUniversalScene(ctx, w, h, st, norm, active, sensorVal, sim, bp) {
  const floorY = h - 36;
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, floorY, w, 36);

  const spec = bp?.simSpec || {};
  const actorName = spec.actorLabel || "Trigger / User";
  const deviceName = spec.deviceLabel || String(bp?.title || "Smart Device").slice(0, 22);
  const sensorName = spec.sensorName || sim?.sensorLabel || "Sensor";
  const outputName = spec.outputName || sim?.outputs?.relayLabel || sim?.outputs?.buzzerLabel || sim?.outputs?.ledLabel || "Smart Output";

  let k = norm;
  if (st.autoDemo) {
    k = (Math.sin(st.t * 0.9 - Math.PI / 2) + 1) / 2;
  }
  const triggered = k > 0.55 || active;

  // 1) Animated approaching user/trigger on left
  const px = 38 + k * (w * 0.24);
  drawPerson(ctx, px, floorY, st.autoDemo ? st.t * 4 : 0, triggered ? 0.9 : 0.1, false);
  ctx.fillStyle = "#93c5fd";
  ctx.font = "700 9.5px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(actorName.slice(0, 16), px, floorY + 16);

  // 2) Sensor wave beam
  const devX = w * 0.62;
  const devY = floorY - 76;
  const beamX = devX - 58;
  for (let i = 0; i < 3; i++) {
    const r = ((st.t * 30 + i * 24) % 72) + 8;
    ctx.beginPath();
    ctx.arc(beamX, devY, r, Math.PI * 0.78, Math.PI * 1.22);
    ctx.strokeStyle = triggered ? "#10b981" : "#38bdf8";
    ctx.globalAlpha = Math.max(0.15, 1 - r / 80);
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // 3) Smart device enclosure with animated MCU & output glow
  rrect(ctx, devX - 60, floorY - 122, 160, 122, 14);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.strokeStyle = triggered ? "#10b981" : "#3b82f6";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Status glow ring on top of device
  if (triggered) {
    const glow = ctx.createRadialGradient(devX + 20, floorY - 128, 4, devX + 20, floorY - 128, 46);
    glow.addColorStop(0, "rgba(16,185,129,0.75)");
    glow.addColorStop(1, "rgba(16,185,129,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(devX + 20, floorY - 128, 46, 0, Math.PI * 2); ctx.fill();
  }
  rrect(ctx, devX - 18, floorY - 134, 76, 16, 6);
  ctx.fillStyle = triggered ? "#10b981" : "#334155";
  ctx.fill();

  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 11.5px system-ui, sans-serif";
  ctx.fillText(deviceName.slice(0, 20), devX + 20, floorY - 92);

  ctx.fillStyle = "#7dd3fc";
  ctx.font = "600 9.5px ui-monospace, monospace";
  ctx.fillText(`IN: ${sensorName.slice(0, 18)}`, devX + 20, floorY - 68);
  ctx.fillStyle = triggered ? "#6ee7b7" : "#94a3b8";
  ctx.fillText(`OUT: ${triggered ? "ACTIVE ON" : "STANDBY"}`, devX + 20, floorY - 46);

  // Live level bar inside device
  rrect(ctx, devX - 42, floorY - 30, 124, 12, 6);
  ctx.fillStyle = "#1e293b";
  ctx.fill();
  rrect(ctx, devX - 40, floorY - 28, Math.max(8, 120 * k), 8, 4);
  ctx.fillStyle = triggered ? "#10b981" : "#38bdf8";
  ctx.fill();

  ctx.textAlign = "left";
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "600 11px system-ui, sans-serif";
  const statusLine = triggered
    ? (spec.activeText || `ACTIVE: ${sensorName} triggered → ${outputName} ON!`)
    : (spec.idleText || `MONITORING: Waiting for ${actorName}… (${sensorVal}${sim?.unit || ""})`);
  ctx.fillText(statusLine.slice(0, 62), 14, h - 11);
}

function drawCarScene(ctx, w, h, st, norm, active, secondaryOk, sensorVal, sim) {
  const roadTop = 44, roadH = h - 76;
  ctx.fillStyle = "#1e293b"; ctx.fillRect(0, roadTop, w, roadH);
  ctx.fillStyle = "#334155"; ctx.fillRect(0, roadTop, w, 4); ctx.fillRect(0, roadTop + roadH - 4, w, 4);
  const speed = st.driving && secondaryOk ? (2.2 + norm * 4.2) : 0;
  st.roadOffset = (st.roadOffset + speed) % 52;
  ctx.strokeStyle = "rgba(248,250,252,0.35)"; ctx.lineWidth = 3; ctx.setLineDash([26, 26]); ctx.lineDashOffset = -st.roadOffset;
  ctx.beginPath(); ctx.moveTo(0, roadTop + roadH / 3); ctx.lineTo(w, roadTop + roadH / 3); ctx.moveTo(0, roadTop + (roadH * 2) / 3); ctx.lineTo(w, roadTop + (roadH * 2) / 3); ctx.stroke();
  ctx.setLineDash([]);
  if (st.driving && secondaryOk) { st.obstacleX -= speed * 0.75; if (st.obstacleX < -40) st.obstacleX = w + 30; }
  const obsY = roadTop + roadH / 2;
  if (st.autoAvoid && st.obstacleX > 90 && st.obstacleX < 250 && Math.abs(st.carY) < 0.4) st.carTargetY = -1;
  else if (st.autoAvoid && (st.obstacleX < 55 || st.obstacleX > 270) && st.carTargetY !== 0) st.carTargetY = 0;
  st.carY += (st.carTargetY - st.carY) * 0.12;
  rrect(ctx, st.obstacleX - 16, obsY - 18, 32, 36, 7); ctx.fillStyle = "#f97316"; ctx.fill(); ctx.strokeStyle = "#fff7ed"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.font = "800 9px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText("OBS", st.obstacleX, obsY + 3); ctx.textAlign = "left";
  const cx = 104, cy = roadTop + roadH / 2 + st.carY * (roadH / 3.1);
  const beamLen = 58 + (1 - Math.min(1, Math.abs(st.obstacleX - cx) / 260)) * 45;
  ctx.save(); ctx.beginPath(); ctx.moveTo(cx + 38, cy); ctx.arc(cx + 38, cy, beamLen + 18, -0.34, 0.34); ctx.closePath();
  ctx.fillStyle = active ? "rgba(244,63,94,0.22)" : "rgba(56,189,248,0.18)"; ctx.fill(); ctx.restore();
  if (st.lightsOn) {
    const beam = ctx.createLinearGradient(cx + 38, cy, cx + 160, cy);
    beam.addColorStop(0, "rgba(253,224,71,0.45)"); beam.addColorStop(1, "rgba(253,224,71,0)");
    ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(cx + 36, cy - 16); ctx.lineTo(cx + 150, cy - 42); ctx.lineTo(cx + 150, cy + 42); ctx.lineTo(cx + 36, cy + 16); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#020617";
  [[-26, -24], [14, -24], [-26, 17], [14, 17]].forEach(([wx, wy]) => { rrect(ctx, cx + wx, cy + wy, 18, 7, 3); ctx.fill(); });
  rrect(ctx, cx - 38, cy - 20, 76, 40, 12);
  const bodyGrad = ctx.createLinearGradient(cx - 38, cy - 20, cx + 38, cy + 20);
  bodyGrad.addColorStop(0, "#2563eb"); bodyGrad.addColorStop(1, "#06b6d4"); ctx.fillStyle = bodyGrad; ctx.fill();
  ctx.strokeStyle = "#e0f2fe"; ctx.lineWidth = 1.6; ctx.stroke();
  rrect(ctx, cx - 18, cy - 14, 34, 28, 7); ctx.fillStyle = "#0f172a"; ctx.fill();
  rrect(ctx, cx - 12, cy - 10, 20, 20, 5); ctx.fillStyle = "#38bdf8"; ctx.fill();
  if (st.hornTimer > 0) { st.hornTimer -= 1; ctx.strokeStyle = "rgba(250,204,21,0.85)"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, 42 + (20 - st.hornTimer) * 1.4, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Speed: ${Math.round(speed * 18)} km/h  |  Sensor: ${sensorVal}${sim.unit || ""}  |  Auto-Avoid: ${st.autoAvoid ? "ON" : "OFF"}`, 14, h - 10);
}

function drawGloveScene(ctx, w, h, st) {
  const cx = w * 0.34, cy = h * 0.74;
  const specs = [
    { ox: -54, oy: -18, len: 46, angle: -0.68, thick: 16 },
    { ox: -30, oy: -54, len: 62, angle: -0.14, thick: 14 },
    { ox: -8, oy: -60, len: 70, angle: 0.0, thick: 14 },
    { ox: 14, oy: -56, len: 62, angle: 0.14, thick: 14 },
    { ox: 34, oy: -46, len: 48, angle: 0.28, thick: 12 },
  ];
  specs.forEach((sp, i) => {
    st.fingerAnim[i] += (st.fingers[i] - st.fingerAnim[i]) * 0.2;
    const bend = st.fingerAnim[i];
    ctx.save(); ctx.translate(cx + sp.ox, cy + sp.oy); ctx.rotate(sp.angle);
    const curLen = sp.len * (1 - bend * 0.52);
    rrect(ctx, -sp.thick / 2, -curLen, sp.thick, curLen + 10, sp.thick / 2);
    ctx.fillStyle = bend > 0.5 ? "#1d4ed8" : "#334155"; ctx.fill();
    ctx.strokeStyle = bend > 0.5 ? "#60a5fa" : "#64748b"; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = bend > 0.5 ? "#34d399" : "#fbbf24"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -curLen + 8); ctx.stroke();
    ctx.restore();
  });
  rrect(ctx, cx - 44, cy - 58, 88, 74, 22); ctx.fillStyle = "#1e293b"; ctx.fill(); ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.stroke();
  rrect(ctx, cx - 22, cy - 30, 44, 30, 6); ctx.fillStyle = "#0f766e"; ctx.fill();
  ctx.fillStyle = "#e0f2fe"; ctx.font = "700 8px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillText("MCU", cx, cy - 12); ctx.textAlign = "left";
  const g = describeGloveGesture(st.fingers);
  const rx = w * 0.56, rw = w - rx - 18;
  rrect(ctx, rx, 48, rw, 152, 14); ctx.fillStyle = "#07131e"; ctx.fill(); ctx.strokeStyle = g.color; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#7dd3fc"; ctx.font = "700 10px ui-monospace, monospace"; ctx.fillText("DETECTED GESTURE", rx + 14, 74);
  ctx.fillStyle = "#f8fafc"; ctx.font = "800 14.5px system-ui, sans-serif"; ctx.fillText(g.name, rx + 14, 104);
  ctx.fillStyle = g.color; ctx.font = "700 12px ui-monospace, monospace"; ctx.fillText(g.action, rx + 14, 132);
  ["T", "I", "M", "R", "P"].forEach((lbl, i) => {
    const bx = rx + 14 + i * 26;
    ctx.fillStyle = st.fingers[i] ? "#34d399" : "#334155"; rrect(ctx, bx, 152, 18, 22, 4); ctx.fill();
    ctx.fillStyle = "#0f172a"; ctx.font = "800 10px ui-monospace, monospace"; ctx.fillText(lbl, bx + 5, 167);
  });
}

function drawLauncherScene(ctx, w, h, st, norm) {
  const groundY = h - 34;
  ctx.fillStyle = "#1e293b"; ctx.fillRect(0, groundY, w, 34);
  const tx = w - 66, ty = 84 + Math.sin(st.t * 0.9) * 28;
  [28, 19, 10].forEach((r, i) => { ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.fillStyle = i % 2 === 0 ? "#ef4444" : "#f8fafc"; ctx.fill(); });
  const bx = 78, by = groundY - 24;
  rrect(ctx, bx - 30, groundY - 22, 60, 22, 6); ctx.fillStyle = "#334155"; ctx.fill();
  const rad = -(st.aimAngle * Math.PI) / 180;
  ctx.save(); ctx.translate(bx, by); ctx.rotate(rad);
  if (!st.safetyLocked) { ctx.strokeStyle = "rgba(244,63,94,0.4)"; ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(56, 0); ctx.lineTo(290, 0); ctx.stroke(); ctx.setLineDash([]); }
  rrect(ctx, -10, -10, 72, 20, 6); ctx.fillStyle = "#2563eb"; ctx.fill(); ctx.strokeStyle = "#93c5fd"; ctx.lineWidth = 1.5; ctx.stroke();
  rrect(ctx, 50, -7, 14, 14, 3); ctx.fillStyle = st.safetyLocked ? "#64748b" : "#f59e0b"; ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.arc(bx, by, 14, 0, Math.PI * 2); ctx.fillStyle = "#0f172a"; ctx.fill(); ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.stroke();
  st.projectiles = st.projectiles.filter((p) => {
    p.x += p.vx; p.y += p.vy; p.vy += 0.14;
    if (Math.hypot(p.x - tx, p.y - ty) < 28) { st.hits += 1; return false; }
    ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fillStyle = "#fbbf24"; ctx.fill();
    return p.x < w + 20 && p.y < groundY;
  });
  ctx.fillStyle = "#e2e8f0"; ctx.font = "700 10.5px ui-monospace, monospace";
  ctx.fillText(`AMMO:${st.ammo} | HITS:${st.hits}`, w - 138, 26);
  ctx.fillText(`Angle: ${st.aimAngle}°  |  Power: ${Math.round(norm * 100)}%  |  Safety: ${st.safetyLocked ? "LOCKED" : "ARMED"}`, 14, h - 10);
}

function drawPlantScene(ctx, w, h, st, norm, active, secondaryOk) {
  const groundY = h - 42;
  rrect(ctx, 28, 72, 68, 124, 10); ctx.fillStyle = "#0f172a"; ctx.fill(); ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.stroke();
  const tankLvl = secondaryOk ? 0.78 : 0.08;
  rrect(ctx, 32, 76 + (1 - tankLvl) * 116, 60, tankLvl * 116, 6); ctx.fillStyle = secondaryOk ? "#0284c7" : "#ef4444"; ctx.fill();
  ctx.strokeStyle = active && secondaryOk ? "#38bdf8" : "#475569"; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(96, 132); ctx.lineTo(w * 0.54, 132); ctx.lineTo(w * 0.54, 104); ctx.stroke();
  if (active && secondaryOk) {
    for (let i = 0; i < 6; i++) {
      ctx.beginPath(); ctx.arc(w * 0.54 + (i % 2 === 0 ? -6 : 6), 106 + ((st.t * 48 + i * 16) % 56), 3.6, 0, Math.PI * 2);
      ctx.fillStyle = "#38bdf8"; ctx.fill();
    }
  }
  const px = w * 0.64;
  rrect(ctx, px - 46, groundY - 58, 92, 58, 10); ctx.fillStyle = "#b45309"; ctx.fill();
  ctx.strokeStyle = "#10b981"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(px, groundY - 56); ctx.lineTo(px, groundY - 122); ctx.stroke();
  [[-18, -88, -0.5], [18, -98, 0.5], [-16, -114, -0.4], [14, -122, 0.4]].forEach(([ox, oy, ang]) => {
    ctx.save(); ctx.translate(px + ox, groundY + oy); ctx.rotate(ang);
    ctx.beginPath(); ctx.ellipse(0, 0, 18, 8, 0, 0, Math.PI * 2); ctx.fillStyle = norm > 0.65 ? "#a3e635" : "#22c55e"; ctx.fill(); ctx.restore();
  });
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Soil: ${norm > 0.6 ? "DRY" : "WET"}  |  Pump: ${active && secondaryOk ? "ON (Watering)" : "OFF"}`, 14, h - 12);
}

function drawGasScene(ctx, w, h, st, norm, active, sensorVal) {
  const count = Math.round(6 + norm * 18);
  for (let i = 0; i < count; i++) {
    ctx.beginPath(); ctx.arc(70 + ((i * 39 + st.t * 14) % (w - 140)), h - 50 - ((st.t * 28 + i * 23) % 140), 10 + norm * 14, 0, Math.PI * 2);
    ctx.fillStyle = active ? `rgba(244,63,94,${0.12 + norm * 0.14})` : `rgba(148,163,184,0.12)`; ctx.fill();
  }
  const sx = w * 0.5, sy = h * 0.52;
  if (active) { ctx.strokeStyle = "rgba(244,63,94,0.65)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(sx, sy, 34 + ((st.t * 45) % 44), 0, Math.PI * 2); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(sx, sy, 28, 0, Math.PI * 2); ctx.fillStyle = active ? "#ef4444" : "#10b981"; ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "800 11px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText(active ? "ALERT" : "SAFE", sx, sy + 4); ctx.textAlign = "left";
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Gas: ${sensorVal} ppm  |  Alarm: ${active ? "BUZZER + FAN ON" : "MONITORING"}`, 14, h - 10);
}

function drawBlindStickScene(ctx, w, h, st, norm, active, sensorVal) {
  const groundY = h - 38;
  ctx.fillStyle = "#1e293b"; ctx.fillRect(0, groundY, w, 38);
  drawPerson(ctx, 68, groundY, st.autoDemo ? st.t * 3.5 : 0, 0.3, false);
  ctx.strokeStyle = "#f8fafc"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(92, groundY - 56); ctx.lineTo(154, groundY - 4); ctx.stroke();
  ctx.strokeStyle = active ? "rgba(244,63,94,0.85)" : "rgba(56,189,248,0.75)"; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(154, groundY - 28, 16 + ((st.t * 48) % 85), -0.5, 0.35); ctx.stroke();
  const ox = 188 + (st.autoDemo ? (Math.sin(st.t * 0.8) + 1) * 0.5 : norm) * (w - 260);
  rrect(ctx, ox, groundY - 62, 34, 62, 6); ctx.fillStyle = "#f97316"; ctx.fill();
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Distance: ${sensorVal}cm  |  Buzzer/Vibration: ${active ? "FAST BEEP!" : "QUIET"}`, 14, h - 12);
}

function drawDoorScene(ctx, w, h, st, active) {
  const autoOpen = st.autoDemo && st.demoPhase > 0.35 && st.demoPhase < 0.72;
  st.doorOpen += (((st.doorTarget || autoOpen || active) ? 1 : 0) - st.doorOpen) * 0.12;
  const px = w * 0.25 + (st.autoDemo ? st.demoPhase * 60 : 20);
  drawPerson(ctx, px, h - 36, st.autoDemo ? st.t * 3 : 0, st.doorOpen > 0.2 ? 0.5 : 0.1, false);
  const dx = w * 0.58 - 44, dy = 52;
  rrect(ctx, dx, dy, 104, 162, 8); ctx.fillStyle = "#0f172a"; ctx.fill(); ctx.strokeStyle = st.doorOk ? "#10b981" : "#f43f5e"; ctx.lineWidth = 2.5; ctx.stroke();
  rrect(ctx, dx + 4 + st.doorOpen * 76, dy + 4, 96, 154, 5); ctx.fillStyle = "#3b82f6"; ctx.fill();
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(st.doorMsg || (st.doorOpen > 0.3 ? "ACCESS GRANTED — OPEN" : "LOCKED"), 14, h - 12);
}

function drawSolarScene(ctx, w, h, st, norm, active) {
  const isNight = st.nightMode || norm < 0.3;
  const sx = w * 0.25 + (st.autoTrack ? Math.sin(st.t * 0.3) * 80 : 0);
  ctx.beginPath(); ctx.arc(sx, isNight ? 80 : 66, 22, 0, Math.PI * 2); ctx.fillStyle = isNight ? "#cbd5e1" : "#fbbf24"; ctx.fill();
  ctx.save(); ctx.translate(w * 0.44, 164); ctx.rotate(st.autoTrack && !isNight ? Math.sin(st.t * 0.3) * 0.2 : -0.15);
  rrect(ctx, -50, -10, 100, 16, 4); ctx.fillStyle = "#1d4ed8"; ctx.fill(); ctx.strokeStyle = "#93c5fd"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  ctx.strokeStyle = "#64748b"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(w * 0.8, h - 30); ctx.lineTo(w * 0.8, 92); ctx.stroke();
  if (isNight || active) {
    const glow = ctx.createRadialGradient(w * 0.8, 92, 4, w * 0.8, 92, 68);
    glow.addColorStop(0, "rgba(253,224,71,0.75)"); glow.addColorStop(1, "rgba(253,224,71,0)");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(w * 0.8, 92, 68, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Mode: ${isNight ? "NIGHT" : "DAY"}  |  Lamp: ${isNight || active ? "ON" : "OFF (Charging)"}`, 14, h - 10);
}

function drawDroneScene(ctx, w, h, st, norm, active) {
  const cx = w * 0.5, hoverY = st.driving ? 136 - norm * 62 + Math.sin(st.t * 2.5) * 4 : 186;
  ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(cx - 72, hoverY); ctx.lineTo(cx + 72, hoverY); ctx.stroke();
  [-72, 72].forEach((ox) => { const bw = st.driving ? 28 + Math.sin(st.t * 16) * 14 : 26; ctx.fillStyle = active ? "#38bdf8" : "#cbd5e1"; rrect(ctx, cx + ox - bw / 2, hoverY - 12, bw, 5, 3); ctx.fill(); });
  rrect(ctx, cx - 26, hoverY - 10, 52, 22, 9); ctx.fillStyle = "#2563eb"; ctx.fill();
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Power: ${st.driving ? "ON" : "OFF"}  |  Thrust: ${Math.round(norm * 100)}%`, 14, h - 10);
}

function drawTrafficScene(ctx, w, h, st) {
  const roadY = h - 68;
  ctx.fillStyle = "#1e293b"; ctx.fillRect(0, roadY, w, 34);
  if (st.autoDemo || st.trainX > -85) { st.trainX += 2.6; if (st.trainX > w + 100) st.trainX = -100; }
  const approaching = st.trainX > -40 && st.trainX < w * 0.72;
  // Railway gate arm
  ctx.save(); ctx.translate(w * 0.65, roadY - 4); ctx.rotate(approaching ? 0 : -1.35);
  rrect(ctx, -95, -5, 95, 9, 4); ctx.fillStyle = approaching ? "#ef4444" : "#10b981"; ctx.fill(); ctx.restore();
  // Train / Vehicle
  rrect(ctx, st.trainX, roadY - 26, 78, 28, 6); ctx.fillStyle = "#f59e0b"; ctx.fill();
  // Signal Pole
  rrect(ctx, w - 58, 52, 24, 68, 6); ctx.fillStyle = "#0f172a"; ctx.fill();
  [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(w - 46, 68 + i * 18, 6, 0, Math.PI * 2); ctx.fillStyle = i === 0 && approaching ? "#ef4444" : i === 2 && !approaching ? "#22c55e" : "#334155"; ctx.fill(); });
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(approaching ? "TRAIN DETECTED — Gate CLOSED & RED Signal!" : "TRACK CLEAR — Gate OPEN & GREEN", 14, h - 10);
}

function drawParkingScene(ctx, w, h, st, active) {
  const occupied = st.autoDemo ? st.demoPhase > 0.4 && st.demoPhase < 0.85 : active;
  const slots = [0, 1, 2];
  slots.forEach((i) => {
    const sx = 46 + i * 116;
    const isFull = i === 0 || (i === 1 && occupied);
    rrect(ctx, sx, 64, 92, 118, 10); ctx.fillStyle = "#1e293b"; ctx.fill();
    ctx.strokeStyle = isFull ? "#ef4444" : "#22c55e"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(sx + 46, 52, 7, 0, Math.PI * 2); ctx.fillStyle = isFull ? "#ef4444" : "#22c55e"; ctx.fill();
    if (isFull) { rrect(ctx, sx + 18, 86, 56, 78, 10); ctx.fillStyle = i === 0 ? "#64748b" : "#2563eb"; ctx.fill(); }
    else { ctx.fillStyle = "#6ee7b7"; ctx.font = "700 11px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText("FREE", sx + 46, 128); ctx.textAlign = "left"; }
  });
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Available Slots: ${occupied ? "1 / 3" : "2 / 3"}`, 14, h - 12);
}

function drawRadarScene(ctx, w, h, st, norm, active, sensorVal) {
  const cx = w / 2, cy = h - 38, maxR = 148;
  [0.33, 0.66, 1].forEach((k) => { ctx.strokeStyle = "rgba(16,185,129,0.28)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, maxR * k, Math.PI, 0); ctx.stroke(); });
  const ang = Math.PI + ((Math.sin(st.t * 1.1) + 1) / 2) * Math.PI;
  ctx.strokeStyle = "#10b981"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR); ctx.stroke();
  const blipR = 32 + norm * (maxR - 42);
  ctx.beginPath(); ctx.arc(cx + Math.cos(Math.PI * 1.35) * blipR, cy + Math.sin(Math.PI * 1.35) * blipR, 7, 0, Math.PI * 2);
  ctx.fillStyle = active ? "#ef4444" : "#fbbf24"; ctx.fill();
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Sweep Angle: ${Math.round(((ang - Math.PI) / Math.PI) * 180)}°  |  Target: ${sensorVal} cm`, 14, h - 10);
}

function drawArmScene(ctx, w, h, st) {
  const groundY = h - 36;
  ctx.fillStyle = "#1e293b"; ctx.fillRect(0, groundY, w, 36);
  const bx = w * 0.45, by = groundY - 12;
  const a1 = -1.2 + Math.sin(st.t * 0.8) * 0.5;
  const a2 = 0.7 + Math.cos(st.t * 0.8) * 0.45;
  const x1 = bx + Math.cos(a1) * 76, y1 = by + Math.sin(a1) * 76;
  const x2 = x1 + Math.cos(a1 + a2) * 64, y2 = y1 + Math.sin(a1 + a2) * 64;
  ctx.strokeStyle = "#3b82f6"; ctx.lineWidth = 10; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  [[bx, by], [x1, y1], [x2, y2]].forEach(([px, py]) => { ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fillStyle = "#fbbf24"; ctx.fill(); });
  rrect(ctx, x2 - 9, y2 + 4, 18, 18, 3); ctx.fillStyle = "#10b981"; ctx.fill();
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Robotic Arm — Pick & Place Servo Sweep Active`, 14, h - 10);
}

function drawHomeScene(ctx, w, h, st, active) {
  const on = st.autoDemo ? st.demoPhase > 0.35 : (st.lightsOn || active);
  rrect(ctx, w * 0.16, 48, w * 0.68, 152, 12); ctx.fillStyle = on ? "#1e293b" : "#0b1220"; ctx.fill(); ctx.strokeStyle = "#475569"; ctx.lineWidth = 2; ctx.stroke();
  // Bulb
  if (on) { const g = ctx.createRadialGradient(w * 0.36, 92, 6, w * 0.36, 92, 74); g.addColorStop(0, "rgba(253,224,71,0.65)"); g.addColorStop(1, "rgba(253,224,71,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w * 0.36, 92, 74, 0, Math.PI * 2); ctx.fill(); }
  ctx.beginPath(); ctx.arc(w * 0.36, 92, 14, 0, Math.PI * 2); ctx.fillStyle = on ? "#fde047" : "#475569"; ctx.fill();
  // Fan
  ctx.save(); ctx.translate(w * 0.66, 92); ctx.rotate(st.driving || on ? st.t * 5 : 0);
  [0, 2.09, 4.18].forEach((r) => { ctx.save(); ctx.rotate(r); rrect(ctx, -4, -30, 8, 30, 4); ctx.fillStyle = "#38bdf8"; ctx.fill(); ctx.restore(); }); ctx.restore();
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Light: ${on ? "ON" : "OFF"}  |  Fan: ${st.driving || on ? "RUNNING" : "OFF"}`, 14, h - 12);
}

function drawWaterTankScene(ctx, w, h, st, norm, active, sensorVal) {
  const level = st.autoDemo ? (Math.sin(st.t * 0.6 - 1.5) + 1) / 2 : norm;
  rrect(ctx, w / 2 - 64, 52, 128, 148, 12); ctx.fillStyle = "#0f172a"; ctx.fill(); ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2.5; ctx.stroke();
  const fh = Math.max(8, level * 140);
  rrect(ctx, w / 2 - 60, 52 + 144 - fh, 120, fh, 8); ctx.fillStyle = level > 0.85 ? "#ef4444" : "#0284c7"; ctx.fill();
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 11px ui-monospace, monospace";
  ctx.fillText(`Tank Level: ${Math.round(level * 100)}% (${sensorVal})  |  Motor: ${level > 0.85 || active ? "AUTO OFF + ALARM!" : "FILLING"}`, 14, h - 12);
}

export function renderStageSnapshotCanvas(bp, sim, value, secondaryOk) {
  const c = document.createElement("canvas");
  c.width = 560;
  c.height = 250;
  Object.defineProperty(c, "clientWidth", { value: 560 });
  const st = createInitialStageState(detectSimScene(bp));
  st.demoPhase = 0.48; // Show the coolest mid-action frame in PDF & Poster!
  drawSimStage(c, st, sim, value, secondaryOk, bp);
  return c;
}
