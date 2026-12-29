/**
 * JugaadLab Studio v4 — Bright Illustrated Character Storyboard Simulator
 * Clean daylight cartoon aesthetic inspired by real science-exhibition storyboards:
 * - Moving student character (white shirt, backpack, navy pants, sneakers)
 * - Potted plant, sunlit wall, warm floor tiles, rounded blue/green status pills
 * - Works smoothly for EVERY project type via dedicated scenes + rich Universal Storyboard!
 * - Exports crisp 2-panel Before/After Storyboard canvases for PDF & Poster PNG!
 */

const VALID_SCENES = new Set([
  "dustbin", "voice-lamp", "car", "glove", "launcher", "plant", "gas",
  "blind-stick", "door", "solar", "drone", "traffic", "parking", "radar",
  "arm", "home", "water-tank", "custom",
]);

export function detectSimScene(bp) {
  const explicit = String(bp?.simulator?.scene || "").toLowerCase().trim();
  const blob = `${bp?.title || ""} ${bp?.domain || ""} ${bp?.projectBrief || ""} ${(bp?.components || []).map((c) => c.name).join(" ")}`.toLowerCase();

  if (/\b(voice|clap|sound|mic|ky-?037|ky-?038|noise)\b.*\b(lamp|light|bulb|led|fan|switch|room)\b|\b(voice[- ]activated|clap\s*switch)\b/.test(blob)) return "voice-lamp";
  if (VALID_SCENES.has(explicit) && explicit !== "circuit") return explicit;
  if (/\b(dustbin|trash|garbage|waste\s*bin|smart\s*bin|kachra)\b/.test(blob)) return "dustbin";
  if (/\b(glove|finger|hand\s*gesture|sign\s*language|flex\s*sensor|bionic\s*hand|prosthetic)\b/.test(blob)) return "glove";
  if (/\b(gun|turret|launcher|blaster|cannon|shooter|missile|dart|laser\s*tag|nerf|catapult)\b/.test(blob)) return "launcher";
  if (/\b(railway|crossing|train|traffic\s*light|signal\s*light|zebra\s*crossing)\b/.test(blob)) return "traffic";
  if (/\b(parking|toll|boom\s*barrier|slot\s*detector)\b/.test(blob)) return "parking";
  if (/\b(radar|sonar\s*scanner|180\s*degree|sweeping\s*sensor)\b/.test(blob)) return "radar";
  if (/\b(robotic\s*arm|robot\s*arm|pick\s*and\s*place|gripper|crane|hydraulic\s*arm)\b/.test(blob)) return "arm";
  if (/\b(water\s*tank|overhead\s*tank|tank\s*overflow|flood\s*alarm|rain\s*alarm|sump)\b/.test(blob)) return "water-tank";
  if (/\b(smart\s*home|home\s*automation|room\s*light|bluetooth\s*home|appliance|bulb\s*control)\b/.test(blob)) return "home";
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
  const autoBtn = { id: "toggleDemo", label: "Auto Story", type: "toggle" };
  switch (scene) {
    case "dustbin":
      return { label: "Live Storyboard Controls", buttons: [autoBtn, { id: "walkPerson", label: "Walk & Drop Trash", type: "action" }, { id: "toggleLid", label: "Open / Close Lid", type: "toggle" }, { id: "emptyBin", label: "Empty Bin", type: "action" }] };
    case "voice-lamp":
      return { label: "Voice / Clap Lamp Controls", buttons: [autoBtn, { id: "clapTrigger", label: "Clap / Speak!", type: "action" }, { id: "toggleLights", label: "Lamp ON/OFF", type: "toggle" }] };
    case "car":
      return { label: "Smart Car Controls", buttons: [{ id: "toggleDrive", label: "Drive / Stop", type: "toggle" }, { id: "toggleAuto", label: "Auto-Avoid", type: "toggle" }, { id: "steerLeft", label: "← Left", type: "action" }, { id: "steerRight", label: "Right →", type: "action" }, { id: "toggleLights", label: "Lights", type: "toggle" }, { id: "horn", label: "Horn", type: "pulse" }] };
    case "glove":
      return { label: "Tap Fingers to Test Gestures", buttons: [{ id: "f0", label: "Thumb", type: "finger", idx: 0 }, { id: "f1", label: "Index (1)", type: "finger", idx: 1 }, { id: "f2", label: "Middle (2)", type: "finger", idx: 2 }, { id: "f3", label: "Ring (3)", type: "finger", idx: 3 }, { id: "f4", label: "Pinky (4)", type: "finger", idx: 4 }, { id: "palm", label: "Open Palm", type: "preset" }, { id: "fist", label: "Fist", type: "preset" }] };
    case "launcher":
      return { label: "Smart Launcher (STEM Demo)", buttons: [{ id: "aimUp", label: "Aim Up ↑", type: "action" }, { id: "aimDown", label: "Aim Down ↓", type: "action" }, { id: "toggleSafety", label: "Safety Lock", type: "toggle" }, { id: "fire", label: "Launch / Fire", type: "fire" }, { id: "reload", label: "Reload", type: "action" }] };
    case "door":
      return { label: "Access Controls", buttons: [autoBtn, { id: "scanCard", label: "Valid Entry", type: "action" }, { id: "scanBad", label: "Wrong Card", type: "action" }] };
    case "solar":
      return { label: "Environment Controls", buttons: [{ id: "dayNight", label: "Day / Night", type: "toggle" }, { id: "autoTrack", label: "Sun Tracker", type: "toggle" }] };
    case "home":
      return { label: "Smart Room Controls", buttons: [autoBtn, { id: "toggleLights", label: "Room Light", type: "toggle" }, { id: "toggleDrive", label: "Fan ON/OFF", type: "toggle" }] };
    case "drone":
      return { label: "Motor / Fan Controls", buttons: [{ id: "toggleDrive", label: "Power ON/OFF", type: "toggle" }] };
    default:
      return { label: "Live Storyboard Controls", buttons: [autoBtn, { id: "walkPerson", label: "Replay Action", type: "action" }] };
  }
}

export function createInitialStageState(scene) {
  return {
    scene,
    t: 0,
    autoDemo: true,
    demoPhase: 0.12,
    personX: 0.22,
    lidAngle: 0,
    lidManual: false,
    lidTargetOpen: false,
    trashDropY: -1,
    binFill: 0.28,
    driving: true,
    autoAvoid: true,
    lightsOn: false,
    voiceBurst: 0,
    hornTimer: 0,
    carY: 0,
    carTargetY: 0,
    roadOffset: 0,
    obstacleX: 340,
    fingers: [0, 1, 0, 0, 0],
    fingerAnim: [0, 1, 0, 0, 0],
    aimAngle: 32,
    safetyLocked: false,
    ammo: 6,
    hits: 0,
    projectiles: [],
    doorOpen: 0,
    doorTarget: 0,
    doorMsg: "READY — Waiting for Card",
    doorOk: true,
    autoTrack: true,
    nightMode: false,
    trainX: -90,
  };
}

export function describeGloveGesture(fingers = [0, 0, 0, 0, 0]) {
  const key = fingers.map((f) => (f ? "1" : "0")).join("");
  const map = {
    "00000": { name: "OPEN PALM", action: "HELLO / ALL CLEAR", color: "#059669" },
    "11111": { name: "CLOSED FIST", action: "STOP / EMERGENCY BRAKE", color: "#e11d48" },
    "01000": { name: "1 FINGER (INDEX)", action: "LIGHT / FAN ON", color: "#2563eb" },
    "01100": { name: "2 FINGERS (PEACE)", action: "PUMP / MODE 2 ON", color: "#7c3aed" },
    "01110": { name: "3 FINGERS", action: "SPEED MEDIUM", color: "#d97706" },
    "01111": { name: "4 FINGERS", action: "NEED WATER / HELP", color: "#0284c7" },
    "10000": { name: "THUMBS UP", action: "YES / OK CONFIRMED", color: "#059669" },
    "10001": { name: "CALL SIGN", action: "SEND ALERT / SMS", color: "#e11d48" },
    "00001": { name: "PINKY UP", action: "LOW BATTERY ALERT", color: "#d97706" },
  };
  if (map[key]) return map[key];
  return { name: `${fingers.filter(Boolean).length} FINGER(S) BENT`, action: `CUSTOM CMD #${parseInt(key, 2)}`, color: "#2563eb" };
}

function rrect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Rounded illustrated callout badge pill (like "Motion Detected!" / "Dustbin Opening...") */
function drawBadgePill(ctx, x, y, text, bg = "#2563eb", fg = "#ffffff", dotColor = null) {
  ctx.font = "800 11px system-ui, sans-serif";
  const tw = ctx.measureText(text).width;
  const padX = dotColor ? 22 : 12;
  const bw = tw + padX + 12;
  const bh = 25;
  ctx.save();
  ctx.shadowColor = "rgba(15,23,42,0.16)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  rrect(ctx, x, y, bw, bh, 12.5);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = 1.4;
  rrect(ctx, x, y, bw, bh, 12.5);
  ctx.stroke();

  if (dotColor) {
    ctx.beginPath();
    ctx.arc(x + 13, y + bh / 2, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.fill();
    ctx.fillStyle = bg;
    ctx.font = "900 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("✓", x + 13, y + bh / 2 + 3.2);
    ctx.textAlign = "left";
  }
  ctx.fillStyle = fg;
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.fillText(text, x + padX, y + 16.5);
  return bw;
}

/** Bright clean daylight courtyard/room backdrop with wall, sky strip, tiles & potted plant! */
function drawDaylightBackdrop(ctx, w, h, nightMode = false) {
  const floorY = h - 42;
  // Sky / upper window
  const sky = ctx.createLinearGradient(0, 0, 0, 44);
  if (nightMode) {
    sky.addColorStop(0, "#0f172a");
    sky.addColorStop(1, "#1e293b");
  } else {
    sky.addColorStop(0, "#bae6fd");
    sky.addColorStop(1, "#e0f2fe");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, 46);

  // Soft trees/bushes behind wall
  ctx.fillStyle = nightMode ? "#1e3a2f" : "#bbf7d0";
  for (let x = 20; x < w; x += 95) {
    ctx.beginPath();
    ctx.arc(x, 46, 26, Math.PI, 0);
    ctx.fill();
  }

  // Clean cream wall
  const wall = ctx.createLinearGradient(0, 46, 0, floorY);
  if (nightMode) {
    wall.addColorStop(0, "#1e293b");
    wall.addColorStop(1, "#334155");
  } else {
    wall.addColorStop(0, "#fefce8");
    wall.addColorStop(1, "#fef3c7");
  }
  ctx.fillStyle = wall;
  ctx.fillRect(0, 46, w, floorY - 46);
  ctx.fillStyle = nightMode ? "#475569" : "#d6d3d1";
  ctx.fillRect(0, 46, w, 3);

  // Floor tiles
  ctx.fillStyle = nightMode ? "#0f172a" : "#e7e5e4";
  ctx.fillRect(0, floorY, w, 42);
  ctx.strokeStyle = nightMode ? "rgba(148,163,184,0.16)" : "rgba(120,113,108,0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, floorY); ctx.lineTo(w, floorY);
  for (let tx = 0; tx < w; tx += 52) {
    ctx.moveTo(tx, floorY); ctx.lineTo(tx - 16, h);
  }
  ctx.stroke();

  // Friendly potted plant on far left for warm illustrated feel
  const px = 28;
  ctx.fillStyle = "#16a34a";
  [[-12, -26, -0.5], [10, -28, 0.45], [-5, -36, -0.15], [6, -34, 0.2]].forEach(([ox, oy, ang]) => {
    ctx.save();
    ctx.translate(px + ox, floorY - 22 + oy);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.ellipse(0, 0, 12, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  ctx.fillStyle = "#c2410c";
  ctx.beginPath();
  ctx.moveTo(px - 15, floorY - 28);
  ctx.lineTo(px + 15, floorY - 28);
  ctx.lineTo(px + 11, floorY - 2);
  ctx.lineTo(px - 11, floorY - 2);
  ctx.closePath();
  ctx.fill();
  rrect(ctx, px - 17, floorY - 32, 34, 6, 3);
  ctx.fillStyle = "#ea580c";
  ctx.fill();

  return floorY;
}

/** Friendly illustrated walking student character (supports facing left/right cleanly!) */
function drawStudent(ctx, x, footY, walkPhase = 0, armRaise = 0, holdingItem = null, facing = 1) {
  const bob = Math.abs(Math.sin(walkPhase)) * 3;
  const swing = Math.sin(walkPhase) * 10;

  // Ground shadow
  ctx.fillStyle = "rgba(15,23,42,0.14)";
  ctx.beginPath();
  ctx.ellipse(x, footY, 22, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(x, footY - bob);
  if (facing < 0) ctx.scale(-1, 1);

  // Backpack (behind back)
  rrect(ctx, -23, -82, 16, 34, 6);
  ctx.fillStyle = "#1e3a8a";
  ctx.fill();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Back leg
  ctx.save();
  ctx.strokeStyle = "#1e40af";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-2, -44); ctx.lineTo(-4 - swing, -8);
  ctx.stroke();
  // Sneaker
  rrect(ctx, -10 - swing, -10, 18, 9, 4);
  ctx.fillStyle = "#f8fafc";
  ctx.fill();
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Front leg
  ctx.save();
  ctx.strokeStyle = "#1d4ed8";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(4, -44); ctx.lineTo(4 + swing, -8);
  ctx.stroke();
  rrect(ctx, -2 + swing, -10, 19, 9, 4);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // White school shirt torso
  rrect(ctx, -13, -86, 26, 46, 8);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Backpack strap
  ctx.strokeStyle = "#1e3a8a";
  ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(-7, -84); ctx.lineTo(-3, -58); ctx.stroke();

  // Head
  ctx.beginPath();
  ctx.arc(0, -102, 14, 0, Math.PI * 2);
  ctx.fillStyle = "#fde68a";
  ctx.fill();
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Hair
  ctx.beginPath();
  ctx.arc(-1, -106, 14.5, Math.PI * 0.92, Math.PI * 2.08);
  ctx.fillStyle = "#1e293b";
  ctx.fill();
  // Eye + smile
  ctx.fillStyle = "#0f172a";
  ctx.beginPath(); ctx.arc(6, -103, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#92400e";
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(5, -97, 4, 0.2, Math.PI * 0.78); ctx.stroke();

  // Reaching arm
  const hx = 24 + armRaise * 22;
  const hy = -58 - armRaise * 16;
  ctx.strokeStyle = "#fde68a";
  ctx.lineWidth = 6.5;
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(8, -74); ctx.lineTo(hx, hy); ctx.stroke();
  // Sleeve
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(8, -76); ctx.lineTo(14 + armRaise * 6, -69 - armRaise * 4); ctx.stroke();

  if (holdingItem === "trash") {
    ctx.beginPath(); ctx.arc(hx + 6, hy - 1, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = "#f8fafc"; ctx.fill(); ctx.strokeStyle = "#475569"; ctx.lineWidth = 1.4; ctx.stroke();
  }
  ctx.restore();
}

export function drawSimStage(canvas, st, sim, sensorVal, secondaryOk, bp) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(300, canvas.clientWidth || 420);
  const h = 270;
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
  if (st.autoDemo) st.demoPhase = (st.demoPhase + 0.004) % 1;

  const scene = st.scene;
  if (scene === "dustbin") drawDustbinScene(ctx, w, h, st, norm, active);
  else if (scene === "voice-lamp") drawVoiceLampScene(ctx, w, h, st, norm, active);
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
  else if (scene === "home") drawVoiceLampScene(ctx, w, h, st, norm, active, true);
  else if (scene === "water-tank") drawWaterTankScene(ctx, w, h, st, norm, active, sensorVal);
  else drawUniversalScene(ctx, w, h, st, norm, active, sensorVal, sim, bp);
}

/** 1. BRIGHT ILLUSTRATED TOUCHLESS SMART DUSTBIN (Matches student storyboard!) */
function drawDustbinScene(ctx, w, h, st, norm, active) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  const binX = w * 0.65;
  const binW = 78, binH = 98;
  const binTop = floorY - binH;

  let badgeText = "Motion Detected!";
  let badgeBg = "#2563eb";
  let sideText = "Dustbin Opening…";
  let sideBg = "#16a34a";
  let armRaise = 0.08;
  let hold = "trash";
  let wantOpen = st.lidManual ? st.lidTargetOpen : active;
  let walk = 0;
  let facing = 1;
  let stepIdx = 0;
  let trashPos = null;

  if (st.autoDemo) {
    const p = st.demoPhase;
    if (p < 0.28) {
      const k = p / 0.28;
      st.personX = 0.14 + k * 0.27;
      walk = st.t * 4.8;
      facing = 1;
      stepIdx = k > 0.55 ? 1 : 0;
      badgeText = k > 0.55 ? "Hand / Motion Detected!" : "Person Approaching…";
      badgeBg = k > 0.55 ? "#2563eb" : "#475569";
      sideText = k > 0.55 ? "TRIG→ECHO Active" : "Scanning…";
      sideBg = k > 0.55 ? "#2563eb" : "#64748b";
      wantOpen = k > 0.72;
    } else if (p < 0.58) {
      st.personX = 0.41;
      facing = 1;
      armRaise = Math.min(1, (p - 0.28) / 0.11);
      wantOpen = true;
      stepIdx = 2;
      badgeText = "Servo D9 → 90° Lid Open!";
      badgeBg = "#16a34a";
      sideText = "Dropping Trash ✓";
      sideBg = "#059669";
      const k = (p - 0.36) / 0.22;
      if (k > 0 && k < 1) {
        hold = null;
        const startX = st.personX * w + 46;
        const startY = floorY - 78;
        const endX = binX - 4;
        const endY = binTop + 26;
        trashPos = {
          x: startX + (endX - startX) * k,
          y: startY + (endY - startY) * k - Math.sin(k * Math.PI) * 38,
        };
        if (k > 0.88 && st.binFill < 0.88) st.binFill += 0.005;
      } else if (k >= 1) {
        hold = null;
      }
    } else if (p < 0.82) {
      const k = (p - 0.58) / 0.24;
      st.personX = 0.41 - k * 0.25;
      walk = st.t * 4.8;
      facing = -1;
      hold = null;
      wantOpen = k < 0.22;
      stepIdx = 3;
      badgeText = k < 0.22 ? "Waiting 3s Timer…" : "Lid Closing Safely";
      badgeBg = "#0f766e";
      sideText = "Keep Clean ✓";
      sideBg = "#16a34a";
    } else {
      st.personX = 0.16;
      facing = 1;
      hold = null;
      wantOpen = false;
      stepIdx = 0;
      badgeText = "Auto-Closed · Ready";
      badgeBg = "#334155";
      sideText = "Standby (0°)";
      sideBg = "#475569";
    }
  } else {
    st.personX = 0.42 - norm * 0.24;
    facing = 1;
    armRaise = wantOpen ? 0.9 : 0.1;
    stepIdx = wantOpen ? 2 : 0;
    badgeText = wantOpen ? "Dustbin Opened!" : "Ready — Move Closer";
    badgeBg = wantOpen ? "#16a34a" : "#2563eb";
    sideText = wantOpen ? "Servo 90° OPEN" : "Servo 0° CLOSED";
    sideBg = wantOpen ? "#059669" : "#475569";
  }

  st.lidAngle += ((wantOpen ? -1.25 : 0) - st.lidAngle) * 0.15;

  // Walking student character (turns around properly when walking away!)
  const px = Math.max(66, st.personX * w);
  drawStudent(ctx, px, floorY, walk, armRaise, hold, facing);

  // Ultrasonic blue TX/RX echo waves
  const sx = binX - binW / 2;
  const sy = binTop + 20;
  for (let i = 0; i < 3; i++) {
    const r = ((st.t * 28 + i * 20) % 62) + 8;
    ctx.beginPath();
    ctx.arc(sx, sy, r, Math.PI * 0.78, Math.PI * 1.22);
    ctx.strokeStyle = wantOpen ? "#16a34a" : "#2563eb";
    ctx.globalAlpha = Math.max(0.22, 1 - r / 68);
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Smooth parabolic dropped paper trash
  if (trashPos) {
    ctx.beginPath(); ctx.arc(trashPos.x, trashPos.y, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.strokeStyle = "#334155"; ctx.lineWidth = 1.5; ctx.stroke();
  }

  // Green recycling dustbin body
  const left = binX - binW / 2;
  ctx.fillStyle = "rgba(15,23,42,0.14)";
  ctx.beginPath(); ctx.ellipse(binX, floorY, binW * 0.56, 6, 0, 0, Math.PI * 2); ctx.fill();

  ctx.beginPath();
  ctx.moveTo(left, binTop + 10);
  ctx.lineTo(left + binW, binTop + 10);
  ctx.lineTo(left + binW - 7, floorY - 2);
  ctx.lineTo(left + 7, floorY - 2);
  ctx.closePath();
  const bg = ctx.createLinearGradient(left, binTop, left + binW, binTop);
  bg.addColorStop(0, "#15803d"); bg.addColorStop(0.5, "#22c55e"); bg.addColorStop(1, "#16a34a");
  ctx.fillStyle = bg; ctx.fill();
  ctx.strokeStyle = "#14532d"; ctx.lineWidth = 2; ctx.stroke();

  // Recycle symbol
  ctx.fillStyle = "#ffffff"; ctx.font = "900 26px system-ui, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("♻", binX, binTop + 66); ctx.textAlign = "left";

  // Dark sensor rim & glowing blue ultrasonic eye
  rrect(ctx, left - 4, binTop, binW + 8, 22, 6);
  ctx.fillStyle = "#1e293b"; ctx.fill();
  rrect(ctx, binX - 10, binTop + 6, 20, 10, 3);
  ctx.fillStyle = "#0f172a"; ctx.fill();
  ctx.beginPath(); ctx.arc(binX, binTop + 11, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = wantOpen ? "#38bdf8" : "#60a5fa"; ctx.fill();

  // Hinged black lid (flips open!)
  ctx.save();
  ctx.translate(left + binW - 2, binTop + 2);
  ctx.rotate(-st.lidAngle);
  rrect(ctx, -binW - 2, -13, binW + 6, 15, 6);
  ctx.fillStyle = "#1e293b"; ctx.fill();
  ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();

  // Yellow motion burst when lid opens
  if (wantOpen) {
    ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(binX + 44, binTop - 16); ctx.lineTo(binX + 54, binTop - 28);
    ctx.moveTo(binX + 48, binTop - 4); ctx.lineTo(binX + 62, binTop - 6);
    ctx.stroke();
  }

  // Top-left, side callout pills & live step indicator!
  drawBadgePill(ctx, 12, 12, badgeText, badgeBg, "#ffffff", "#ffffff");
  drawBadgePill(ctx, Math.max(w - 148, binX - 18), 96, sideText, sideBg, "#ffffff", "#ffffff");
  const distCm = Math.max(4, Math.round((binX - binW / 2 - px) * 0.28));
  const steps = ["1.Scan", "2.Detect", "3.Open", "4.Close"];
  steps.forEach((lbl, i) => {
    const sxp = w - 216 + i * 52;
    rrect(ctx, sxp, h - 30, 48, 20, 10);
    ctx.fillStyle = i === stepIdx ? "#16a34a" : "rgba(15,23,42,0.12)";
    ctx.fill();
    ctx.fillStyle = i === stepIdx ? "#ffffff" : "#475569";
    ctx.font = "700 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(lbl, sxp + 24, h - 16.5);
  });
  ctx.textAlign = "left";
  ctx.fillStyle = "#334155";
  ctx.font = "700 10.5px system-ui, sans-serif";
  ctx.fillText(`Dist: ${distCm}cm · Fill: ${Math.round(st.binFill * 100)}% · D9: ${wantOpen ? "90°" : "0°"}`, 12, h - 16);
}

/** 2. BRIGHT ILLUSTRATED VOICE / CLAP-ACTIVATED LAMP (Screenshot 1 project!) */
function drawVoiceLampScene(ctx, w, h, st, norm, active, isHome = false) {
  const clapNow = st.voiceBurst > 0;
  if (st.voiceBurst > 0) st.voiceBurst -= 1;
  const lampOn = st.autoDemo ? st.demoPhase > 0.36 && st.demoPhase < 0.86 : (st.lightsOn || clapNow || active);
  const floorY = drawDaylightBackdrop(ctx, w, h, !lampOn);

  const px = st.autoDemo ? (0.18 + Math.min(0.22, st.demoPhase * 0.45)) * w : w * 0.28;
  drawStudent(ctx, px, floorY, st.autoDemo && st.demoPhase < 0.35 ? st.t * 4 : 0, lampOn ? 0.85 : 0.25, null);

  // Sound / voice waves traveling from student to mic sensor
  const lampX = w * 0.72;
  for (let i = 0; i < 3; i++) {
    const r = ((st.t * 36 + i * 24) % 86) + 10;
    ctx.beginPath();
    ctx.arc(px + 28, floorY - 94, r, -0.35, 0.35);
    ctx.strokeStyle = lampOn ? "#f59e0b" : "#38bdf8";
    ctx.globalAlpha = Math.max(0.2, 1 - r / 96);
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Floor / desk Smart Lamp
  ctx.strokeStyle = "#334155"; ctx.lineWidth = 7; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(lampX, floorY - 4); ctx.lineTo(lampX, floorY - 120); ctx.stroke();
  rrect(ctx, lampX - 24, floorY - 12, 48, 12, 5);
  ctx.fillStyle = "#475569"; ctx.fill();

  // Warm bulb glow when ON!
  if (lampOn) {
    const g = ctx.createRadialGradient(lampX, floorY - 124, 6, lampX, floorY - 124, 88);
    g.addColorStop(0, "rgba(253,224,71,0.92)");
    g.addColorStop(0.5, "rgba(253,224,71,0.35)");
    g.addColorStop(1, "rgba(253,224,71,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(lampX, floorY - 124, 88, 0, Math.PI * 2); ctx.fill();
  }
  // Lamp shade & bulb
  ctx.beginPath();
  ctx.moveTo(lampX - 28, floorY - 114);
  ctx.lineTo(lampX - 18, floorY - 146);
  ctx.lineTo(lampX + 18, floorY - 146);
  ctx.lineTo(lampX + 28, floorY - 114);
  ctx.closePath();
  ctx.fillStyle = lampOn ? "#facc15" : "#94a3b8";
  ctx.fill();
  ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 2; ctx.stroke();

  // Mic sensor module on lamp pole
  rrect(ctx, lampX - 22, floorY - 76, 44, 24, 6);
  ctx.fillStyle = "#0f766e"; ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.font = "700 8.5px ui-monospace,monospace"; ctx.textAlign = "center";
  ctx.fillText("MIC", lampX, floorY - 61); ctx.textAlign = "left";

  // Fan if general smart home
  if (isHome) {
    ctx.save(); ctx.translate(w * 0.56, 62); ctx.rotate(st.driving || lampOn ? st.t * 6 : 0);
    [0, 2.09, 4.18].forEach((a) => { ctx.save(); ctx.rotate(a); rrect(ctx, -4, -24, 8, 24, 4); ctx.fillStyle = "#38bdf8"; ctx.fill(); ctx.restore(); });
    ctx.restore();
  }

  drawBadgePill(ctx, 12, 12, lampOn ? "Voice / Clap Detected!" : "Listening for Sound…", lampOn ? "#16a34a" : "#2563eb", "#ffffff", "#ffffff");
  drawBadgePill(ctx, lampX - 58, floorY - 188, lampOn ? "Lamp ON!" : "Lamp OFF", lampOn ? "#d97706" : "#475569", "#ffffff");
  ctx.fillStyle = lampOn ? "#334155" : "#e2e8f0";
  ctx.font = "700 10.5px system-ui, sans-serif";
  ctx.fillText(lampOn ? "Relay triggered by sound — Lamp glowing bright!" : "Say something or tap 'Clap / Speak!' to turn lamp ON", 12, h - 14);
}

/** HIGH-LEVEL UNIVERSAL HARDWARE SIMULATION (Input Sensor -> Wire Pulse -> MCU Board -> Active Output!) */
function drawUniversalScene(ctx, w, h, st, norm, active, sensorVal, sim, bp) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  const spec = bp?.simSpec || {};
  const deviceName = spec.deviceLabel || String(bp?.title || "Smart Project").slice(0, 22);
  const sensorName = spec.sensorName || sim?.sensorLabel || "Sensor";
  const outputName = spec.outputName || sim?.outputs?.relayLabel || sim?.outputs?.buzzerLabel || sim?.outputs?.ledLabel || "Output";
  const isEsp = /esp/i.test(String(bp?.mcu || ""));

  const k = st.autoDemo ? (Math.sin(st.t * 0.85 - Math.PI / 2) + 1) / 2 : norm;
  const on = k > 0.5 || active;

  // Stage positions: Input (left) -> MCU (center) -> Output (right)
  const inX = w * 0.17, mcuX = w * 0.5, outX = w * 0.83;
  const midY = floorY - 76;

  // Animated wire connections with moving signal data pulses!
  const drawSignalWire = (x1, x2, y, col, isOn) => {
    ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 4.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
    if (isOn) {
      const p = (st.t * 0.9) % 1;
      const px = x1 + (x2 - x1) * p;
      ctx.beginPath(); ctx.arc(px, y, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff"; ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.stroke();
    }
  };
  drawSignalWire(inX + 42, mcuX - 54, midY - 8, "#2563eb", true);
  drawSignalWire(inX + 42, mcuX - 54, midY + 12, "#dc2626", false);
  drawSignalWire(mcuX + 54, outX - 42, midY - 8, on ? "#16a34a" : "#64748b", on);
  drawSignalWire(mcuX + 54, outX - 42, midY + 12, "#1e293b", false);

  // 1) Sensor Node (Left)
  rrect(ctx, inX - 42, midY - 40, 84, 82, 12);
  ctx.fillStyle = "#eff6ff"; ctx.fill();
  ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.fillStyle = "#2563eb"; ctx.font = "800 8.5px system-ui, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("INPUT SENSOR", inX, midY - 24);
  ctx.fillStyle = "#0f172a"; ctx.font = "800 13px ui-monospace,monospace";
  ctx.fillText(`${Math.round(sensorVal)}${sim?.unit || ""}`, inX, midY + 2);
  // Sensor bar
  rrect(ctx, inX - 30, midY + 16, 60, 8, 4); ctx.fillStyle = "#dbeafe"; ctx.fill();
  rrect(ctx, inX - 30, midY + 16, Math.max(6, 60 * k), 8, 4); ctx.fillStyle = on ? "#16a34a" : "#2563eb"; ctx.fill();
  ctx.fillStyle = "#475569"; ctx.font = "700 8.5px system-ui, sans-serif";
  ctx.fillText(sensorName.slice(0, 14), inX, midY + 36);

  // 2) Controller Board (Center — Arduino / ESP32 PCB!)
  rrect(ctx, mcuX - 54, midY - 48, 108, 98, 12);
  ctx.fillStyle = isEsp ? "#1e293b" : "#0f766e"; ctx.fill();
  ctx.strokeStyle = isEsp ? "#475569" : "#0d9488"; ctx.lineWidth = 2.4; ctx.stroke();
  // USB connector
  rrect(ctx, mcuX - 18, midY - 56, 36, 12, 3); ctx.fillStyle = "#94a3b8"; ctx.fill();
  // IC chip
  rrect(ctx, mcuX - 24, midY - 12, 48, 30, 4); ctx.fillStyle = "#0f172a"; ctx.fill();
  ctx.fillStyle = "#99f6e4"; ctx.font = "800 9.5px system-ui, sans-serif";
  ctx.fillText(isEsp ? "ESP32 BRAIN" : "ARDUINO UNO", mcuX, midY - 22);
  ctx.fillStyle = on ? "#4ade80" : "#cbd5e1"; ctx.font = "700 8.5px ui-monospace,monospace";
  ctx.fillText(on ? "LOGIC: HIGH" : "LOGIC: LOW", mcuX, midY + 6);
  // Blinking PWR / TX LEDs
  ctx.beginPath(); ctx.arc(mcuX - 30, midY + 34, 4, 0, Math.PI * 2); ctx.fillStyle = "#22c55e"; ctx.fill();
  ctx.beginPath(); ctx.arc(mcuX - 14, midY + 34, 4, 0, Math.PI * 2); ctx.fillStyle = (Math.sin(st.t * 8) > 0 && on) ? "#facc15" : "#475569"; ctx.fill();
  ctx.fillStyle = "#e2e8f0"; ctx.font = "600 7.5px ui-monospace,monospace";
  ctx.fillText("PWR  TX", mcuX - 22, midY + 46);

  // 3) Output Actuator (Right — glows/pulses when ON!)
  if (on) {
    const glow = ctx.createRadialGradient(outX, midY - 4, 8, outX, midY - 4, 58);
    glow.addColorStop(0, "rgba(34,197,94,0.42)");
    glow.addColorStop(1, "rgba(34,197,94,0)");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(outX, midY - 4, 58, 0, Math.PI * 2); ctx.fill();
  }
  rrect(ctx, outX - 42, midY - 40, 84, 82, 12);
  ctx.fillStyle = on ? "#ecfdf5" : "#f8fafc"; ctx.fill();
  ctx.strokeStyle = on ? "#16a34a" : "#94a3b8"; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = on ? "#15803d" : "#64748b"; ctx.font = "800 8.5px system-ui, sans-serif";
  ctx.fillText("OUTPUT ACTION", outX, midY - 24);
  ctx.beginPath(); ctx.arc(outX, midY + 1, 15, 0, Math.PI * 2);
  ctx.fillStyle = on ? "#22c55e" : "#cbd5e1"; ctx.fill();
  ctx.fillStyle = on ? "#ffffff" : "#475569"; ctx.font = "900 9px system-ui, sans-serif";
  ctx.fillText(on ? "ON" : "OFF", outX, midY + 4.5);
  ctx.fillStyle = "#334155"; ctx.font = "700 8.5px system-ui, sans-serif";
  ctx.fillText(outputName.slice(0, 14), outX, midY + 34);
  ctx.textAlign = "left";

  drawBadgePill(ctx, 12, 12, `${deviceName}: ${on ? "ACTIVE!" : "MONITORING"}`, on ? "#16a34a" : "#2563eb", "#ffffff", "#ffffff");
  const steps = ["1.Sense", "2.Signal", "3.Decide", "4.Act"];
  const activeStep = on ? 3 : 1;
  steps.forEach((lbl, i) => {
    const sxp = w - 216 + i * 52;
    rrect(ctx, sxp, h - 30, 48, 20, 10);
    ctx.fillStyle = i <= activeStep ? "#2563eb" : "rgba(15,23,42,0.12)";
    ctx.fill();
    ctx.fillStyle = i <= activeStep ? "#ffffff" : "#475569";
    ctx.font = "700 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(lbl, sxp + 24, h - 16.5);
  });
  ctx.textAlign = "left";
  ctx.fillStyle = "#334155";
  ctx.font = "700 10.5px system-ui, sans-serif";
  ctx.fillText(on ? (spec.activeText || `${sensorName} triggered → ${outputName} ON!`).slice(0, 38) : `Threshold: ${sim?.threshold ?? 50}${sim?.unit || ""}`, 12, h - 16);
}

function drawCarScene(ctx, w, h, st, norm, active, secondaryOk, sensorVal, sim) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  const roadTop = 76, roadH = floorY - 76;
  ctx.fillStyle = "#334155"; ctx.fillRect(0, roadTop, w, roadH);
  const speed = st.driving && secondaryOk ? (2.2 + norm * 4) : 0;
  st.roadOffset = (st.roadOffset + speed) % 52;
  ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 3; ctx.setLineDash([24, 24]); ctx.lineDashOffset = -st.roadOffset;
  ctx.beginPath(); ctx.moveTo(0, roadTop + roadH / 2); ctx.lineTo(w, roadTop + roadH / 2); ctx.stroke(); ctx.setLineDash([]);
  if (st.driving && secondaryOk) { st.obstacleX -= speed * 0.75; if (st.obstacleX < -40) st.obstacleX = w + 30; }
  if (st.autoAvoid && st.obstacleX > 90 && st.obstacleX < 250 && Math.abs(st.carY) < 0.4) st.carTargetY = -1;
  else if (st.autoAvoid && (st.obstacleX < 55 || st.obstacleX > 270) && st.carTargetY !== 0) st.carTargetY = 0;
  st.carY += (st.carTargetY - st.carY) * 0.12;
  const obsY = roadTop + roadH * 0.72;
  rrect(ctx, st.obstacleX - 15, obsY - 16, 30, 32, 6); ctx.fillStyle = "#f97316"; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.6; ctx.stroke();
  const cx = 104, cy = roadTop + roadH * 0.65 + st.carY * (roadH * 0.34);
  if (st.lightsOn) { const g = ctx.createLinearGradient(cx + 38, cy, cx + 150, cy); g.addColorStop(0, "rgba(253,224,71,0.5)"); g.addColorStop(1, "rgba(253,224,71,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx + 36, cy - 14); ctx.lineTo(cx + 145, cy - 36); ctx.lineTo(cx + 145, cy + 36); ctx.lineTo(cx + 36, cy + 14); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = "#0f172a"; [[-24, -22], [14, -22], [-24, 15], [14, 15]].forEach(([wx, wy]) => { rrect(ctx, cx + wx, cy + wy, 18, 7, 3); ctx.fill(); });
  rrect(ctx, cx - 38, cy - 18, 76, 36, 11); ctx.fillStyle = "#2563eb"; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.6; ctx.stroke();
  rrect(ctx, cx - 16, cy - 12, 32, 24, 6); ctx.fillStyle = "#bae6fd"; ctx.fill();
  if (st.hornTimer > 0) { st.hornTimer -= 1; ctx.strokeStyle = "#facc15"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, 42 + (20 - st.hornTimer) * 1.4, 0, Math.PI * 2); ctx.stroke(); }
  drawBadgePill(ctx, 12, 12, st.autoAvoid ? "Auto-Avoid Active" : "Manual Drive", st.autoAvoid ? "#16a34a" : "#2563eb", "#ffffff", "#ffffff");
  ctx.fillStyle = "#334155"; ctx.font = "700 10.5px system-ui, sans-serif";
  ctx.fillText(`Speed: ${Math.round(speed * 18)} km/h  |  Sensor: ${sensorVal}${sim.unit || ""}`, 12, h - 14);
}

function drawGloveScene(ctx, w, h, st) {
  drawDaylightBackdrop(ctx, w, h, false);
  const cx = w * 0.31, cy = h * 0.72;
  const specs = [{ ox: -48, oy: -14, len: 42, angle: -0.68, thick: 15 }, { ox: -28, oy: -50, len: 58, angle: -0.14, thick: 13 }, { ox: -7, oy: -56, len: 64, angle: 0, thick: 13 }, { ox: 13, oy: -52, len: 58, angle: 0.14, thick: 13 }, { ox: 32, oy: -42, len: 44, angle: 0.28, thick: 11 }];
  specs.forEach((sp, i) => {
    st.fingerAnim[i] += (st.fingers[i] - st.fingerAnim[i]) * 0.2;
    const bend = st.fingerAnim[i];
    ctx.save(); ctx.translate(cx + sp.ox, cy + sp.oy); ctx.rotate(sp.angle);
    const curLen = sp.len * (1 - bend * 0.52);
    rrect(ctx, -sp.thick / 2, -curLen, sp.thick, curLen + 10, sp.thick / 2);
    ctx.fillStyle = bend > 0.5 ? "#2563eb" : "#fde68a"; ctx.fill();
    ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = bend > 0.5 ? "#22c55e" : "#f59e0b"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -curLen + 8); ctx.stroke(); ctx.restore();
  });
  rrect(ctx, cx - 40, cy - 54, 80, 68, 20); ctx.fillStyle = "#1e293b"; ctx.fill(); ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.stroke();
  const g = describeGloveGesture(st.fingers);
  drawBadgePill(ctx, 12, 12, g.name, g.color, "#ffffff", "#ffffff");
  drawBadgePill(ctx, w * 0.52, 112, g.action, "#0f172a", "#ffffff");
}

function drawLauncherScene(ctx, w, h, st, norm) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  const tx = w - 62, ty = 92 + Math.sin(st.t * 0.9) * 26;
  [26, 17, 8].forEach((r, i) => { ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.fillStyle = i % 2 === 0 ? "#ef4444" : "#fff"; ctx.fill(); });
  const bx = 76, by = floorY - 22;
  const rad = -(st.aimAngle * Math.PI) / 180;
  ctx.save(); ctx.translate(bx, by); ctx.rotate(rad);
  rrect(ctx, -10, -10, 68, 20, 6); ctx.fillStyle = "#2563eb"; ctx.fill(); ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  st.projectiles = st.projectiles.filter((p) => { p.x += p.vx; p.y += p.vy; p.vy += 0.14; if (Math.hypot(p.x - tx, p.y - ty) < 26) { st.hits += 1; return false; } ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fillStyle = "#f59e0b"; ctx.fill(); return p.x < w + 20 && p.y < floorY; });
  drawBadgePill(ctx, 12, 12, `Hits: ${st.hits} · Ammo: ${st.ammo}`, st.safetyLocked ? "#64748b" : "#e11d48", "#ffffff");
  ctx.fillStyle = "#334155"; ctx.font = "700 10.5px system-ui, sans-serif";
  ctx.fillText(`Angle: ${st.aimAngle}°  |  Power: ${Math.round(norm * 100)}%`, 12, h - 14);
}

function drawPlantScene(ctx, w, h, st, norm, active, secondaryOk) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  const px = w * 0.65;
  drawStudent(ctx, w * 0.25, floorY, st.autoDemo ? st.t * 2 : 0, active ? 0.5 : 0.1, null);
  rrect(ctx, w * 0.40, floorY - 82, 48, 80, 8); ctx.fillStyle = "#0ea5e9"; ctx.fill(); ctx.strokeStyle = "#0369a1"; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = active && secondaryOk ? "#0284c7" : "#64748b"; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(w * 0.40 + 48, floorY - 62); ctx.lineTo(px, floorY - 62); ctx.lineTo(px, floorY - 96); ctx.stroke();
  if (active && secondaryOk) { for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(px + (i % 2 ? 5 : -5), floorY - 92 + ((st.t * 44 + i * 14) % 44), 3.6, 0, Math.PI * 2); ctx.fillStyle = "#0284c7"; ctx.fill(); } }
  rrect(ctx, px - 38, floorY - 50, 76, 48, 8); ctx.fillStyle = "#b45309"; ctx.fill();
  ctx.strokeStyle = "#16a34a"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(px, floorY - 48); ctx.lineTo(px, floorY - 102); ctx.stroke();
  [[-16, -78, -0.5], [16, -86, 0.5]].forEach(([ox, oy, ang]) => { ctx.save(); ctx.translate(px + ox, floorY + oy); ctx.rotate(ang); ctx.beginPath(); ctx.ellipse(0, 0, 16, 7, 0, 0, Math.PI * 2); ctx.fillStyle = "#22c55e"; ctx.fill(); ctx.restore(); });
  drawBadgePill(ctx, 12, 12, active && secondaryOk ? "Watering Plant!" : "Soil OK — Standby", active && secondaryOk ? "#16a34a" : "#2563eb", "#ffffff", "#ffffff");
}

function drawGasScene(ctx, w, h, st, norm, active, sensorVal) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  drawStudent(ctx, w * 0.25, floorY, active ? st.t * 5 : 0, active ? 0.9 : 0.1, null);
  for (let i = 0; i < 8 + Math.round(norm * 10); i++) { ctx.beginPath(); ctx.arc(w * 0.58 + Math.sin(st.t + i) * 32, floorY - 30 - ((st.t * 28 + i * 18) % 130), 10 + norm * 10, 0, Math.PI * 2); ctx.fillStyle = active ? "rgba(239,68,68,0.22)" : "rgba(100,116,139,0.16)"; ctx.fill(); }
  ctx.beginPath(); ctx.arc(w * 0.72, floorY - 90, 26, 0, Math.PI * 2); ctx.fillStyle = active ? "#ef4444" : "#16a34a"; ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "800 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText(active ? "ALARM" : "SAFE", w * 0.72, floorY - 86); ctx.textAlign = "left";
  drawBadgePill(ctx, 12, 12, active ? `GAS LEAK! (${sensorVal} ppm)` : "Air Safe", active ? "#e11d48" : "#16a34a", "#ffffff", "#ffffff");
}

function drawBlindStickScene(ctx, w, h, st, norm, active, sensorVal) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  drawStudent(ctx, 88, floorY, st.autoDemo ? st.t * 4 : 0, 0.3, null);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(116, floorY - 56); ctx.lineTo(176, floorY - 4); ctx.stroke();
  const ox = 200 + (st.autoDemo ? (Math.sin(st.t * 0.8) + 1) * 0.5 : norm) * (w - 255);
  rrect(ctx, ox, floorY - 58, 34, 58, 6); ctx.fillStyle = "#f97316"; ctx.fill();
  drawBadgePill(ctx, 12, 12, active ? `Obstacle! ${sensorVal}cm — Beep!` : "Path Clear", active ? "#e11d48" : "#16a34a", "#ffffff", "#ffffff");
}

function drawDoorScene(ctx, w, h, st, active) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  const open = st.autoDemo ? (st.demoPhase > 0.32 && st.demoPhase < 0.74) : (st.doorTarget || active);
  st.doorOpen += ((open ? 1 : 0) - st.doorOpen) * 0.14;
  drawStudent(ctx, w * (0.20 + (st.autoDemo ? st.demoPhase * 0.22 : 0.12)), floorY, st.autoDemo ? st.t * 3.5 : 0, open ? 0.6 : 0.1, null);
  const dx = w * 0.66 - 44;
  rrect(ctx, dx, floorY - 134, 88, 134, 8); ctx.fillStyle = "#0f172a"; ctx.fill();
  rrect(ctx, dx + 4 + st.doorOpen * 64, floorY - 130, 80, 126, 5); ctx.fillStyle = st.doorOk ? "#2563eb" : "#e11d48"; ctx.fill();
  drawBadgePill(ctx, 12, 12, open ? "Access Granted!" : "Door Locked", open ? "#16a34a" : "#2563eb", "#ffffff", "#ffffff");
}

function drawSolarScene(ctx, w, h, st, norm, active) {
  const isNight = st.nightMode || norm < 0.3;
  const floorY = drawDaylightBackdrop(ctx, w, h, isNight);
  const sx = w * 0.25 + (st.autoTrack ? Math.sin(st.t * 0.3) * 70 : 0);
  ctx.beginPath(); ctx.arc(sx, 36, 18, 0, Math.PI * 2); ctx.fillStyle = isNight ? "#cbd5e1" : "#facc15"; ctx.fill();
  ctx.save(); ctx.translate(w * 0.44, floorY - 40); ctx.rotate(st.autoTrack && !isNight ? Math.sin(st.t * 0.3) * 0.22 : -0.15);
  rrect(ctx, -46, -8, 92, 14, 4); ctx.fillStyle = "#1d4ed8"; ctx.fill(); ctx.restore();
  ctx.strokeStyle = "#334155"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(w * 0.78, floorY); ctx.lineTo(w * 0.78, floorY - 122); ctx.stroke();
  if (isNight || active) { const g = ctx.createRadialGradient(w * 0.78, floorY - 122, 4, w * 0.78, floorY - 122, 62); g.addColorStop(0, "rgba(253,224,71,0.85)"); g.addColorStop(1, "rgba(253,224,71,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w * 0.78, floorY - 122, 62, 0, Math.PI * 2); ctx.fill(); }
  drawBadgePill(ctx, 12, 12, isNight ? "Night — Lamp ON!" : "Day — Charging Battery", isNight ? "#d97706" : "#16a34a", "#ffffff", "#ffffff");
}

function drawDroneScene(ctx, w, h, st, norm, active) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  const cx = w * 0.56, hoverY = st.driving ? floorY - 82 - norm * 52 + Math.sin(st.t * 2.5) * 4 : floorY - 22;
  drawStudent(ctx, w * 0.22, floorY, 0, st.driving ? 0.6 : 0.1, null);
  ctx.strokeStyle = "#334155"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(cx - 64, hoverY); ctx.lineTo(cx + 64, hoverY); ctx.stroke();
  [-64, 64].forEach((ox) => { const bw = st.driving ? 28 + Math.sin(st.t * 16) * 14 : 24; ctx.fillStyle = "#2563eb"; rrect(ctx, cx + ox - bw / 2, hoverY - 10, bw, 5, 3); ctx.fill(); });
  rrect(ctx, cx - 22, hoverY - 8, 44, 18, 8); ctx.fillStyle = "#0f172a"; ctx.fill();
  drawBadgePill(ctx, 12, 12, st.driving ? `Flying (${Math.round(norm * 100)}%)` : "Landed", active ? "#16a34a" : "#2563eb", "#ffffff");
}

function drawTrafficScene(ctx, w, h, st) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  if (st.autoDemo || st.trainX > -85) { st.trainX += 2.6; if (st.trainX > w + 100) st.trainX = -100; }
  const approaching = st.trainX > -40 && st.trainX < w * 0.72;
  ctx.save(); ctx.translate(w * 0.65, floorY - 36); ctx.rotate(approaching ? 0 : -1.35);
  rrect(ctx, -88, -5, 88, 9, 4); ctx.fillStyle = approaching ? "#ef4444" : "#16a34a"; ctx.fill(); ctx.restore();
  rrect(ctx, st.trainX, floorY - 26, 74, 24, 6); ctx.fillStyle = "#f59e0b"; ctx.fill();
  drawBadgePill(ctx, 12, 12, approaching ? "Train Detected — Gate Closed!" : "Track Clear — Gate Open", approaching ? "#e11d48" : "#16a34a", "#ffffff", "#ffffff");
}

function drawParkingScene(ctx, w, h, st, active) {
  drawDaylightBackdrop(ctx, w, h, false);
  const occupied = st.autoDemo ? st.demoPhase > 0.35 && st.demoPhase < 0.85 : active;
  [0, 1, 2].forEach((i) => {
    const sx = 54 + i * 110, isFull = i === 0 || (i === 1 && occupied);
    rrect(ctx, sx, 74, 86, 120, 10); ctx.fillStyle = "#334155"; ctx.fill();
    ctx.strokeStyle = isFull ? "#ef4444" : "#22c55e"; ctx.lineWidth = 3; ctx.stroke();
    if (isFull) { rrect(ctx, sx + 16, 94, 54, 78, 10); ctx.fillStyle = i === 0 ? "#64748b" : "#2563eb"; ctx.fill(); }
    else { ctx.fillStyle = "#86efac"; ctx.font = "800 12px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText("FREE", sx + 43, 138); ctx.textAlign = "left"; }
  });
  drawBadgePill(ctx, 12, 12, `Free Slots: ${occupied ? "1 / 3" : "2 / 3"}`, "#2563eb", "#ffffff");
}

function drawRadarScene(ctx, w, h, st, norm, active, sensorVal) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  const cx = w / 2, cy = floorY - 6, maxR = 148;
  ctx.fillStyle = "rgba(15,23,42,0.88)"; ctx.beginPath(); ctx.arc(cx, cy, maxR, Math.PI, 0); ctx.closePath(); ctx.fill();
  [0.33, 0.66, 1].forEach((k) => { ctx.strokeStyle = "rgba(34,197,94,0.45)"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(cx, cy, maxR * k, Math.PI, 0); ctx.stroke(); });
  const ang = Math.PI + ((Math.sin(st.t * 1.1) + 1) / 2) * Math.PI;
  ctx.strokeStyle = "#4ade80"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR); ctx.stroke();
  drawBadgePill(ctx, 12, 12, `Radar Target: ${sensorVal} cm`, active ? "#e11d48" : "#16a34a", "#ffffff");
}

function drawArmScene(ctx, w, h, st) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  drawStudent(ctx, w * 0.2, floorY, 0, 0.3, null);
  const bx = w * 0.56, by = floorY - 10;
  const a1 = -1.2 + Math.sin(st.t * 0.8) * 0.5, a2 = 0.7 + Math.cos(st.t * 0.8) * 0.45;
  const x1 = bx + Math.cos(a1) * 74, y1 = by + Math.sin(a1) * 74, x2 = x1 + Math.cos(a1 + a2) * 62, y2 = y1 + Math.sin(a1 + a2) * 62;
  ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 10; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  [[bx, by], [x1, y1], [x2, y2]].forEach(([px, py]) => { ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.fillStyle = "#f59e0b"; ctx.fill(); });
  drawBadgePill(ctx, 12, 12, "Robotic Arm Active", "#2563eb", "#ffffff");
}

function drawWaterTankScene(ctx, w, h, st, norm, active, sensorVal) {
  const floorY = drawDaylightBackdrop(ctx, w, h, false);
  const level = st.autoDemo ? (Math.sin(st.t * 0.6 - 1.5) + 1) / 2 : norm;
  rrect(ctx, w / 2 - 58, 56, 116, floorY - 62, 12); ctx.fillStyle = "#0f172a"; ctx.fill();
  const fh = Math.max(8, level * (floorY - 72));
  rrect(ctx, w / 2 - 54, floorY - 8 - fh, 108, fh, 8); ctx.fillStyle = level > 0.85 ? "#ef4444" : "#0ea5e9"; ctx.fill();
  drawBadgePill(ctx, 12, 12, level > 0.85 ? "TANK FULL — Motor OFF!" : `Water Level: ${Math.round(level * 100)}% (${sensorVal})`, level > 0.85 ? "#e11d48" : "#2563eb", "#ffffff");
}

/** Captures a crisp 2-panel BEFORE / AFTER illustrated storyboard canvas for PDF & PNG! */
export function renderStoryboardSheetCanvas(bp, sim, value, secondaryOk) {
  const W = 1040, H = 560;
  const sheet = document.createElement("canvas");
  sheet.width = W; sheet.height = H;
  const sctx = sheet.getContext("2d");
  sctx.fillStyle = "#ffffff";
  sctx.fillRect(0, 0, W, H);

  const panels = [
    { label: "STEP 1: DETECTING / BEFORE", phase: 0.16, val: sim.min ?? 0, y: 0 },
    { label: "STEP 2: ACTION / AFTER", phase: 0.50, val: sim.max ?? 100, y: 284 },
  ];
  for (const p of panels) {
    const c = document.createElement("canvas");
    c.width = W; c.height = 270;
    Object.defineProperty(c, "clientWidth", { value: W });
    const st = createInitialStageState(detectSimScene(bp));
    st.demoPhase = p.phase;
    st.t = p.phase * 12;
    drawSimStage(c, st, sim, p.val, secondaryOk, bp);
    sctx.drawImage(c, 0, p.y, W, 270);
    sctx.strokeStyle = "#cbd5e1";
    sctx.lineWidth = 2;
    sctx.strokeRect(1, p.y + 1, W - 2, 268);
  }
  return sheet;
}

export function renderStageSnapshotCanvas(bp, sim, value, secondaryOk) {
  return renderStoryboardSheetCanvas(bp, sim, value, secondaryOk);
}
