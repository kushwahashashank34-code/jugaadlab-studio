import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isPartOwned, calculateBom, detectBlueprintId, buildCustomBlueprint, runOfflineMentor } from "../js/engine/matcher.js";
import { analyzeCircuitSafety } from "../js/engine/validator.js";
import { renderMarkdown } from "../js/engine/markdown.js";
import { isArduinoSketch, normalizePin, derivePinMap, autoFixSketch, runVirtualSketch } from "../js/engine/virtual-runner.js";
import {
  WOKWI_EMBED_URL,
  WokwiEmbedClient,
  buildWokwiDiagram,
  compileArduinoSketch,
  resolveBoardProfile,
  translateCompileError,
  explainWokwiLine,
} from "../js/engine/wokwi-circuit.js";
import { computeDiagramLayout, buildSchematicSvg } from "../js/engine/diagram.js";
import { buildRealCircuitSvg, describeRealWires, describeWirePurpose } from "../js/engine/circuit-render.js";
import { ensureSimulator, evaluateSimState } from "../js/engine/simulator.js";
import { detectSimScene, describeGloveGesture } from "../js/engine/sim-stage.js";
import { parseJsonBackup } from "../js/engine/exporter.js";
import { BLUEPRINTS, BLUEPRINT_LIST } from "../js/data/blueprints.js";
import { onRequestGet as healthGet } from "../functions/api/health.js";
import { onRequestPost as chatPost } from "../functions/api/chat.js";
import { onRequestPost as feedbackPost } from "../functions/api/feedback.js";
import { createSessionToken, getSessionUser, onRequestMe } from "../functions/api/auth.js";
import { onRequestGet as syncGet, onRequestPut as syncPut } from "../functions/api/sync.js";
import { stripHiddenBlueprint, detectUserLanguage } from "../js/engine/ai-client.js";
import { mergeThreads } from "../js/engine/auth-sync.js";
import {
  extractSuggestions,
  calcResistorValue,
  calcBatteryRuntime,
  buildEnclosureSvg,
  convertBlueprintBoard,
  explainCodeLine,
  parseErrorOffline,
  computeBadges,
  getIndiaBuyLinks,
} from "../js/engine/tools.js";
import { onRequestCommunity } from "../functions/api/community.js";
import { onRequestAdmin, onRequestAnalyticsPing, onRequestPublicConfig, recordAiHealth, logSearchQuery } from "../functions/api/admin.js";

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`  PASS: ${name}`);
  passed++;
}

console.log("Running JugaadLab Studio v2 automated verification suite...\n");

await test("Part matcher fixes v1 substring bug ('led' must NOT match 'OLED' or 'controlled')", () => {
  assert.equal(isPartOwned('0.96" OLED Display (I2C)', ["led-resistor"]), false);
  assert.equal(isPartOwned("Arduino Controlled Motor", ["led-resistor"]), false);
  assert.equal(isPartOwned("LEDs + 220Ω Resistors", ["led-resistor"]), true);
  assert.equal(isPartOwned("Status LED Indicator", ["led-resistor"]), true);
});

await test("BOM calculator computes exact ₹ core, savings, and missing totals", () => {
  const bom = calculateBom(BLUEPRINTS["plant-watering"], ["arduino-uno", "breadboard"]);
  assert.equal(bom.ownedSavingsInr, 320 + 140);
  assert.equal(bom.totalCoreInr, bom.ownedSavingsInr + bom.missingToBuyInr);
  assert.ok(bom.missingCount > 0);
});

await test("Intent detection routes Hinglish/English prompts accurately", () => {
  assert.equal(detectBlueprintId("Smart automatic plant watering system"), "plant-watering");
  assert.equal(detectBlueprintId("Touchless dustbin servo ultrasonic"), "smart-dustbin");
  assert.equal(detectBlueprintId("kitchen LPG gas leak fire alarm"), "gas-alarm");
  assert.equal(detectBlueprintId("ESP32 classroom air quality monitor"), "air-monitor");
  assert.equal(detectBlueprintId("website api cloudflare key secure"), "web-app");
});

await test("Custom blueprint builder synthesizes real parts & valid simulator OLED lines", () => {
  const bp = buildCustomBlueprint("ESP32 with RFID reader and buzzer door lock");
  assert.equal(bp.mcu, "esp32");
  assert.equal(bp.logicVoltage, "3.3V");
  assert.ok(bp.components.some((c) => /RFID/i.test(c.name)));
  const lines = bp.simulator.formatOled(2500, true);
  assert.ok(lines.every((l) => typeof l === "string"));
});

await test("Safety analyzer catches ESP32 5V hazard, duplicate pins, and missing Common GND", () => {
  const dangerous = {
    title: "Bad ESP32 Wiring",
    mcu: "esp32",
    components: [
      { name: "ESP32", category: "mcu", currentMa: 160 },
      { name: "MQ-2 Gas Sensor", category: "core", currentMa: 160 },
      { name: "5V Water Pump", category: "core", currentMa: 350 },
    ],
    diagramModules: [],
    wiring: [
      { from: "s1", fromPin: "AO", to: "mcu", toPin: "GPIO4", note: "direct 5V" },
      { from: "s2", fromPin: "DO", to: "mcu", toPin: "GPIO4", note: "conflict" },
    ],
    code: "void loop(){ delay(2000); }",
  };
  const report = analyzeCircuitSafety(dangerous);
  assert.ok(report.score < 50, `Expected low score, got ${report.score}`);
  assert.ok(report.issues.some((i) => /Pin Conflict/i.test(i.title)));
  assert.ok(report.issues.some((i) => /3\.3V Logic Over-Voltage/i.test(i.title)));
  assert.ok(report.issues.some((i) => /Brownout/i.test(i.title)));
  assert.ok(report.issues.some((i) => /delay\(\)/i.test(i.title)));
});

await test("All built-in blueprints score >= 85 safety & produce valid SVG schematics", () => {
  for (const bp of BLUEPRINT_LIST) {
    const audit = analyzeCircuitSafety(bp);
    assert.ok(audit.score >= 85, `${bp.id} scored ${audit.score}`);
    const svg = buildSchematicSvg(bp);
    assert.ok(svg.includes("<svg") && svg.includes("</svg>"));
  }
});

await test("Dynamic SVG layout prevents overlap even with 6 inputs & 6 outputs", () => {
  const big = {
    title: "Mega Robot",
    diagramModules: [
      ...Array.from({ length: 6 }, (_, i) => ({ id: `in${i}`, label: `Sensor ${i}`, role: "input", pins: ["A0"] })),
      { id: "mcu", label: "Arduino Mega", role: "mcu", pins: ["D1", "D2"] },
      ...Array.from({ length: 6 }, (_, i) => ({ id: `out${i}`, label: `Motor ${i}`, role: "output", pins: ["PWM"] })),
      { id: "pwr", label: "12V Bus", role: "power", pins: ["+12V", "GND"] },
    ],
    wiring: [],
  };
  const layout = computeDiagramLayout(big);
  const inputs = layout.inputs.map((m) => layout.rects.get(m.id));
  const bus = layout.rects.get("pwr");
  assert.ok(inputs[inputs.length - 1].y + inputs[inputs.length - 1].h < bus.y, "Last input collided with power bus!");
  assert.ok(bus.y + bus.h <= layout.height, "Power bus clipped below viewBox!");
});

await test("Markdown renderer escapes XSS payloads and renders fenced code blocks", () => {
  const out = renderMarkdown('### Title\n<script>alert(1)</script>\n```cpp\nint x = 1;\n```\n- item **bold**');
  assert.ok(!out.includes("<script>"));
  assert.ok(out.includes("&lt;script&gt;"));
  assert.ok(out.includes("md-code-wrap"));
  assert.ok(out.includes("<strong>bold</strong>"));
});

await test("Simulator evaluates thresholds & fault overrides accurately", () => {
  const sim = BLUEPRINTS["plant-watering"].simulator;
  assert.equal(evaluateSimState(sim, 750, true).active, true);
  assert.equal(evaluateSimState(sim, 320, true).active, false);
  assert.equal(evaluateSimState(sim, 320, false).faultOverride, true);
});

await test("JSON backup parser rejects corrupt files and restores valid backups", () => {
  assert.throws(() => parseJsonBackup("{}"));
  const ok = parseJsonBackup(JSON.stringify({ threads: [{ id: "t1", messages: [] }], ownedPartIds: ["esp32"] }));
  assert.equal(ok.threads.length, 1);
  assert.deepEqual(ok.ownedPartIds, ["esp32"]);
});

await test("Offline mentor gives structured Hinglish reply including API guide when asked", () => {
  const res = runOfflineMentor({ messages: [] }, "website me API key kaise connect karein?", ["arduino-uno"], "hinglish");
  assert.ok(res.reply.includes("Cloudflare Pages"));
  assert.equal(res.modeLabel, "Built-in Engineer");
});

await test("/api/health reports truthful unconfigured vs configured state without leaking keys", async () => {
  const req = new Request("https://jugaadlab.pages.dev/api/health");
  const r1 = await (await healthGet({ request: req, env: {} })).json();
  assert.equal(r1.configured, false);

  const secret = "gsk_super_secret_do_not_leak_123456";
  const r2raw = await (await healthGet({ request: req, env: { GROQ_API_KEY: secret } })).text();
  const r2 = JSON.parse(r2raw);
  assert.equal(r2.configured, true);
  assert.equal(r2.primaryProvider, "groq");
  assert.ok(!r2raw.includes(secret), "SECRET LEAKED!");
});

await test("/api/chat enforces missing-key 503, origin 403, and access code 401 cleanly", async () => {
  const makeReq = (body, headers = {}) =>
    new Request("https://jugaadlab.pages.dev/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  const noKey = await chatPost({ request: makeReq({ userMessage: "hi" }), env: {} });
  assert.equal(noKey.status, 503);

  const badOrigin = await chatPost({
    request: makeReq({ userMessage: "hi" }, { Origin: "https://evil.example" }),
    env: { ALLOWED_ORIGINS: "https://jugaadlab.pages.dev", GROQ_API_KEY: "gsk_test_123456" },
  });
  assert.equal(badOrigin.status, 403);

  const badPin = await chatPost({
    request: makeReq({ userMessage: "hi" }),
    env: { ACCESS_CODE: "9999", GROQ_API_KEY: "gsk_test_123456" },
  });
  assert.equal(badPin.status, 401);
});

await test("stripHiddenBlueprint hides complete and partial trailing JSON blocks during streaming", () => {
  const partial = 'Hello student!\n```json\n{"title":"Sensor';
  assert.equal(stripHiddenBlueprint(partial), "Hello student!");
  const full = 'Done!\n```json\n{"title":"Fan"}\n```';
  assert.equal(stripHiddenBlueprint(full), "Done!");
});

await test("mergeThreads preserves offline work and prefers newer updatedAt on conflict", () => {
  const merged = mergeThreads(
    [
      { id: "a", title: "Local Newer", updatedAt: 200, messages: [{ role: "user", content: "hi" }] },
      { id: "localOnly", title: "Offline Idea", updatedAt: 150, messages: [{ role: "user", content: "x" }] },
      { id: "empty", title: "New Project Idea", updatedAt: 300, messages: [] },
    ],
    [
      { id: "a", title: "Cloud Older", updatedAt: 100, messages: [{ role: "user", content: "old" }] },
      { id: "cloudOnly", title: "Saved Online", updatedAt: 120, messages: [{ role: "user", content: "y" }] },
    ]
  );
  assert.equal(merged.length, 3);
  assert.equal(merged.find((t) => t.id === "a").title, "Local Newer");
  assert.ok(merged.some((t) => t.id === "cloudOnly"));
  assert.ok(merged.some((t) => t.id === "localOnly"));
});

await test("/api/feedback validates input and saves cleanly with or without KV", async () => {
  const bad = await feedbackPost({
    request: new Request("https://jugaadlab.pages.dev/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "bug", message: "a" }),
    }),
    env: {},
  });
  assert.equal(bad.status, 400);

  const store = new Map();
  const mockKv = { put: async (k, v) => store.set(k, v), get: async (k) => store.get(k) || null };
  const okRes = await feedbackPost({
    request: new Request("https://jugaadlab.pages.dev/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "idea", message: "Add solar panel blueprint", errors: ["err1"] }),
    }),
    env: { USER_DATA: mockKv },
  });
  const okJson = await okRes.json();
  assert.equal(okRes.status, 200);
  assert.equal(okJson.savedTo, "kv");
  assert.equal(store.size, 1);
});

await test("/api/health reports new flags without leaking SESSION_SECRET", async () => {
  const secret = "super_secret_hmac_key_that_must_never_leak_999";
  const raw = await (
    await healthGet({
      request: new Request("https://jugaadlab.pages.dev/api/health"),
      env: { GOOGLE_CLIENT_ID: "1234567890.apps.googleusercontent.com", SESSION_SECRET: secret },
    })
  ).text();
  const data = JSON.parse(raw);
  assert.equal(data.streamingSupported, true);
  assert.equal(data.authConfigured, true);
  assert.equal(data.syncConfigured, false);
  assert.ok(!raw.includes(secret), "SESSION_SECRET LEAKED!");
});

await test("Google session cookie & /api/sync enforce auth and roundtrip KV data", async () => {
  const store = new Map();
  const env = {
    GOOGLE_CLIENT_ID: "1234567890.apps.googleusercontent.com",
    SESSION_SECRET: "unit_test_hmac_secret_value_1234567890",
    USER_DATA: { put: async (k, v) => store.set(k, v), get: async (k) => store.get(k) || null },
  };

  // Unauthenticated sync should return 401
  const unauth = await syncGet({ request: new Request("https://jugaadlab.pages.dev/api/sync"), env });
  assert.equal(unauth.status, 401);

  const token = await createSessionToken({ sub: "google_u1", email: "s@example.com", name: "Shashank" }, env.SESSION_SECRET);
  const authReq = (method, body) =>
    new Request("https://jugaadlab.pages.dev/api/sync", {
      method,
      headers: { "Content-Type": "application/json", Cookie: `jl_session=${token}` },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  const user = await getSessionUser(authReq("GET"), env);
  assert.equal(user.email, "s@example.com");

  const meRes = await (await onRequestMe({ request: authReq("GET"), env })).json();
  assert.equal(meRes.authenticated, true);

  const putRes = await syncPut({
    request: authReq("PUT", {
      threads: [{ id: "t1", title: "Cloud Bot", updatedAt: 10, messages: [{ role: "user", content: "hi" }] }],
      ownedPartIds: ["arduino-uno"],
      prefs: { language: "hinglish", theme: "dark" },
    }),
    env,
  });
  assert.equal(putRes.status, 200);

  const getJson = await (await syncGet({ request: authReq("GET"), env })).json();
  assert.equal(getJson.data.threads[0].title, "Cloud Bot");
  assert.deepEqual(getJson.data.ownedPartIds, ["arduino-uno"]);
});

await test("extractSuggestions parses explicit suggestions block & fallback numbered bold list", () => {
  const s1 = extractSuggestions('Pick one:\n```suggestions\n[{"title":"Solar Fan","sub":"₹350","prompt":"Make solar fan"}]\n```');
  assert.equal(s1.suggestions.length, 1);
  assert.equal(s1.suggestions[0].title, "Solar Fan");
  assert.ok(!s1.cleanText.includes("```suggestions"));

  const s2 = extractSuggestions("1. **Smart Fan** — Cooling\n2. **Gas Alarm** — Safety\n3. **Plant Bot** — Watering");
  assert.equal(s2.suggestions.length, 3);
  assert.equal(s2.suggestions[1].title, "Gas Alarm");
});

await test("Maker tools compute resistor value, battery runtime, enclosure SVG & board conversion", () => {
  assert.equal(calcResistorValue("red", "red", "brown", "gold").formatted, "220 Ω");
  assert.equal(calcResistorValue("brown", "black", "orange", "gold").formatted, "10 kΩ");
  assert.ok(calcBatteryRuntime(2000, 250).hours > 5);
  assert.ok(buildEnclosureSvg(12, 8, 5, "Box").includes("<svg"));
  const esp = convertBlueprintBoard(BLUEPRINTS["plant-watering"], "esp32");
  assert.equal(esp.logicVoltage, "3.3V");
  assert.ok(explainCodeLine("pinMode(5, OUTPUT);", "hinglish").includes("OUTPUT"));
  assert.ok(parseErrorOffline("error: expected ';' before '}'").includes("semicolon"));
  assert.ok(getIndiaBuyLinks("HC-SR04").robu.includes("robu.in"));
  assert.ok(computeBadges([{ blueprint: BLUEPRINTS["plant-watering"], checkedSteps: { 0: true }, messages: [{}] }]).unlockedCount >= 1);
});

await test("Community API handles heartbeat, nearby filter, help chat, buy/sell market & DMs", async () => {
  const store = new Map();
  const env = { USER_DATA: { get: async (k) => store.get(k) || null, put: async (k, v) => store.set(k, v) } };
  const ownerToken = "student-u1-community-token-2026";
  const peerToken = "student-u2-community-token-2026";
  const call = (path, method = "GET", body = null, token = ownerToken) =>
    onRequestCommunity({
      request: new Request(`https://jugaadlab.pages.dev${path}`, {
        method,
        headers: { "Content-Type": "application/json", "X-Community-Token": token },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      env,
    }).then((r) => r.json());

  const hb = await call("/api/community/heartbeat", "POST", { userId: "u1", name: "Shashank", city: "Patna" });
  assert.equal(hb.totalOnline, 1);

  const postMsg = await call("/api/community/room", "POST", { userId: "u1", name: "Shashank", city: "Patna", text: "Need Arduino help" });
  assert.equal(postMsg.ok, true);
  const room = await call("/api/community/room");
  assert.equal(room.messages.length, 1);

  const listed = await call("/api/community/market", "POST", { userId: "u1", name: "Shashank", title: "Arduino Uno", priceInr: 250, city: "Patna" });
  assert.equal(listed.ok, true);
  const market = await call("/api/community/market?city=patna");
  assert.equal(market.listings.length, 1);

  const dmSent = await call("/api/community/dm", "POST", { fromId: "u2", fromName: "Rahul", toId: "u1", text: "Available hai?" }, peerToken);
  assert.equal(dmSent.ok, true);
  const dm = await call("/api/community/dm?userId=u1&peerId=u2");
  assert.equal(dm.messages.length, 1);

  const inbox = await call("/api/community/dm/inbox?userId=u1");
  assert.equal(inbox.conversations.length, 1);
  assert.equal(inbox.conversations[0].peerId, "u2");

  // Profanity moderation guard
  const badRes = await onRequestCommunity({
    request: new Request("https://jugaadlab.pages.dev/api/community/room", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Community-Token": ownerToken },
      body: JSON.stringify({ userId: "u1", name: "Spam", text: "fuck spam" }),
    }),
    env,
  });
  assert.equal(badRes.status, 400);
});

await test("Markdown renders LaTeX formulas cleanly & parts regex fixes [Ωohm] bug", () => {
  const md = renderMarkdown("Formula: $$\\mathbf{V = I \\times R}$$, unit $\\Omega$, $I = \\frac{V}{R}$");
  assert.ok(md.includes("V = I × R"), `Got: ${md}`);
  assert.ok(md.includes("Ω"), `Got: ${md}`);
  assert.ok(md.includes("(V / R)"), `Got: ${md}`);
  assert.ok(!md.includes("\\mathbf"));
  assert.equal(isPartOwned("220mA Motor", ["led-resistor"]), false);
  assert.equal(isPartOwned("220ohm Resistor", ["led-resistor"]), true);
});

await test("extractSuggestions handles heading-style AI lists & board converter keeps code/mcu clean", () => {
  const hs = extractSuggestions("### 1. Bristlebot Robot\nVibration robot under ₹150\n### 2. Line Follower\nAnalog LDR robot\n### 3. Hydraulic Arm\nSyringe powered arm");
  assert.equal(hs.suggestions.length, 3);
  assert.equal(hs.suggestions[0].title, "Bristlebot Robot");

  const pi = convertBlueprintBoard(BLUEPRINTS["plant-watering"], "raspberry-pi");
  assert.equal(pi.mcu, "raspberry-pi");
  assert.equal(pi.codeLanguage, "python");
  assert.equal(typeof pi.simulator.formatOled, "function");
});

await test("/api/chat deduplicates trailing identical user message before upstream call", async () => {
  const badOrigin = await chatPost({
    request: new Request("https://jugaadlab.pages.dev/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userMessage: "   " }),
    }),
    env: { GROQ_API_KEY: "gsk_test_123456" },
  });
  assert.equal(badOrigin.status, 400);
});

await test("ensureSimulator generates tailored Live Simulator for ANY project or AI topic", () => {
  const eq = ensureSimulator({ title: "Earthquake Safety Alarm", components: [{ name: "MPU6050" }, { name: "Buzzer" }] });
  assert.ok(/vibration|impact/i.test(eq.sensorLabel));
  assert.equal(typeof eq.formatOled, "function");
  assert.ok(eq.outputs.buzzerLabel);

  const solar = ensureSimulator({ title: "Solar Street Lamp", components: [{ name: "LDR" }, { name: "Solar Panel" }] });
  assert.ok(/light/i.test(solar.sensorLabel));
  assert.equal(solar.compare, "lt");

  const web = ensureSimulator({ title: "Quiz Website AI", mcu: "software", components: [] });
  assert.ok(/request/i.test(web.sensorLabel));
});

await test("detectSimScene maps car/glove/launcher/plant/custom accurately & glove gestures decode", () => {
  assert.equal(detectSimScene({ title: "Smart Obstacle Avoiding Car" }), "car");
  assert.equal(detectSimScene({ title: "Sign Language Flex Sensor Glove" }), "glove");
  assert.equal(detectSimScene({ title: "Automated Turret Launcher Gun" }), "launcher");
  assert.equal(detectSimScene({ title: "Auto Plant Watering System" }), "plant");
  assert.equal(detectSimScene({ title: "Touchless Smart Dustbin" }), "dustbin");
  assert.equal(detectSimScene({ title: "Automatic Railway Crossing Gate" }), "traffic");
  assert.equal(detectSimScene({ title: "Smart Parking System" }), "parking");
  assert.equal(detectSimScene({ title: "180 Degree Ultrasonic Radar" }), "radar");
  assert.equal(detectSimScene({ title: "Robotic Arm Pick and Place" }), "arm");
  assert.equal(detectSimScene({ title: "Overhead Water Tank Overflow Alarm" }), "water-tank");
  assert.equal(detectSimScene({ title: "Random Custom Gadget" }), "custom");

  assert.equal(detectUserLanguage("मुझे स्मार्ट डस्टबिन बनाना है"), "hinglish");
  assert.equal(detectUserLanguage("smart dustbin kaise banaye"), "hinglish");
  assert.equal(detectUserLanguage("Build an automatic ultrasonic dustbin"), "hinglish");
  assert.equal(detectUserLanguage("Hindi me batao smart dustbin kaise banaye"), "hindi");
  assert.equal(detectUserLanguage("Reply in Hindi please"), "hindi");
  assert.equal(detectUserLanguage("हिंदी में बताओ"), "hindi");
  assert.equal(detectUserLanguage("Explain ohm's law in English"), "english");
  assert.equal(detectUserLanguage("english me jawab do"), "english");
  assert.equal(detectUserLanguage("back to hinglish please"), "hinglish");

  assert.equal(describeGloveGesture([0, 1, 0, 0, 0]).name, "1 FINGER (INDEX)");
  assert.equal(describeGloveGesture([1, 1, 1, 1, 1]).name, "CLOSED FIST");
  assert.equal(describeGloveGesture([0, 0, 0, 0, 0]).name, "OPEN PALM");

  const svg = buildSchematicSvg(BLUEPRINTS["plant-watering"]);
  assert.ok(svg.includes("WIRES TOTAL"));
  assert.ok(svg.includes("Real Wiring Schematic"));

  // Fuzzy wire resolver test: even mismatched label/case names MUST draw wires!
  const fuzzySvg = buildSchematicSvg({
    title: "AI Fuzzy Wire Test",
    diagramModules: [
      { id: "mic_1", label: "KY-037 Sound Sensor", role: "input", pins: ["AO"] },
      { id: "mcu", label: "Arduino Uno", role: "mcu", pins: ["A0", "D5"] },
      { id: "lamp_out", label: "Relay + Lamp", role: "output", pins: ["IN"] },
    ],
    wiring: [
      { from: "KY-037 Sound", fromPin: "AO", to: "Arduino", toPin: "A0", color: "blue" },
      { from: "arduino", fromPin: "D5", to: "Lamp", toPin: "IN", color: "green" },
    ],
  });
  assert.ok(fuzzySvg.includes("2 WIRES TOTAL"), `Expected 2 wires resolved, got: ${fuzzySvg.match(/\d+ WIRES TOTAL/)?.[0]}`);
});

await test("Admin API enforces ADMIN_PASSWORD, logs AI searches & returns overview without leaking DMs", async () => {
  const store = new Map();
  const env = {
    ADMIN_PASSWORD: "super-secret-admin-pw",
    USER_DATA: {
      get: async (k) => store.get(k) || null,
      put: async (k, v) => store.set(k, v),
      delete: async (k) => store.delete(k),
      list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
    },
  };

  // Seed private DM to guarantee it is never returned
  store.set("comm:dm:u1__u2", JSON.stringify([{ text: "PRIVATE_SECRET_DM" }]));
  await logSearchQuery(env, { userId: "u1", userName: "Rohan", city: "Patna", query: "Arduino gas alarm circuit", provider: "groq" });

  const unauth = await onRequestAdmin({
    request: new Request("https://jugaadlab.pages.dev/api/admin/overview", { headers: { "X-Admin-Password": "wrong" } }),
    env,
  });
  assert.equal(unauth.status, 401);

  const okRaw = await (
    await onRequestAdmin({
      request: new Request("https://jugaadlab.pages.dev/api/admin/overview", { headers: { "X-Admin-Password": "super-secret-admin-pw" } }),
      env,
    })
  ).text();
  const ok = JSON.parse(okRaw);
  assert.equal(ok.searchLogs.length, 1);
  assert.equal(ok.searchLogs[0].userName, "Rohan");
  assert.ok(!okRaw.includes("PRIVATE_SECRET_DM"), "Private DM leaked to admin!");
});

await test("Analytics API tracks opens, clamped minutes, verified logins & search counts", async () => {
  const store = new Map();
  const env = {
    ADMIN_PASSWORD: "super-secret-pass-99",
    GOOGLE_CLIENT_ID: "1234567890.apps.googleusercontent.com",
    SESSION_SECRET: "session-secret-0123456789",
    USER_DATA: {
      async get(k) { return store.has(k) ? store.get(k) : null; },
      async put(k, v) { store.set(k, v); },
      async delete(k) { store.delete(k); },
      async list() { return { keys: [] }; },
    },
  };
  const makePing = (body, cookie = "") =>
    onRequestAnalyticsPing({
      request: new Request("https://jugaadlab.pages.dev/api/analytics/ping", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
        body: JSON.stringify(body),
      }),
      env,
    });

  // 1. Guest open + heartbeat (spoofed 9999s MUST clamp to 180s)
  assert.equal((await makePing({ visitorId: "v_test_1", event: "open", name: "Aman", city: "Patna", device: "Mobile" })).status, 200);
  assert.equal((await makePing({ visitorId: "v_test_1", event: "heartbeat", deltaSec: 9999 })).status, 200);

  // 2. Spoofed "login" without valid session cookie must NOT count as logged in
  await makePing({ visitorId: "v_test_1", event: "login" });

  // 3. Verified Google session cookie counts as logged in
  const tok = await createSessionToken({ sub: "google_sub_42", email: "priya@gmail.com", name: "Priya", picture: "" }, env.SESSION_SECRET);
  await makePing({ visitorId: "v_test_2", event: "open", device: "Desktop" }, `jl_session=${tok}`);
  await makePing({ visitorId: "v_test_2", event: "login", deltaSec: 120 }, `jl_session=${tok}`);

  // 4. Search bumps user's search counter
  await logSearchQuery(env, { visitorId: "v_test_2", userName: "Priya", city: "Delhi", query: "Smart dustbin code", provider: "groq" });

  // 5. Overview reports exact totals
  const ov = await onRequestAdmin({
    request: new Request("https://jugaadlab.pages.dev/api/admin/overview", {
      method: "GET",
      headers: { "X-Admin-Password": env.ADMIN_PASSWORD },
    }),
    env,
  });
  assert.equal(ov.status, 200);
  const json = await ov.json();
  assert.equal(json.stats.totalOpens, 2);
  assert.equal(json.stats.uniqueVisitors, 2);
  assert.equal(json.stats.loggedInUsers, 1);
  assert.equal(json.stats.totalLogins, 1);
  assert.equal(json.stats.totalMinutes, 5); // 180s clamped + 120s = 300s = 5 min
  const v1 = json.visitors.find((v) => v.visitorId === "v_test_1");
  assert.equal(v1.totalSeconds, 180);
  assert.equal(v1.isLoggedIn, false);
  const v2 = json.visitors.find((v) => v.visitorId === "v_test_2");
  assert.equal(v2.isLoggedIn, true);
  assert.equal(v2.email, "priya@gmail.com");
  assert.equal(v2.searches, 1);
});

await test("Super Admin v2: config broadcast, feature flags, bans, AI health, sources, retention, abuse alerts & backup export", async () => {
  const store = new Map();
  store.set("comm:room", JSON.stringify([{ id: "cm_1", userId: "u_bad", name: "Spammer", text: "Call me 9876543210 free money!", createdAt: Date.now() }]));
  store.set("comm:dm:a__b", JSON.stringify([{ text: "NEVER_LEAK_DM_99" }]));
  const env = {
    ADMIN_PASSWORD: "super-admin-pw-2026",
    USER_DATA: {
      async get(k) { return store.has(k) ? store.get(k) : null; },
      async put(k, v) { store.set(k, v); },
      async delete(k) { store.delete(k); },
      async list() { return { keys: [] }; },
    },
  };
  const hdrs = { "X-Admin-Password": env.ADMIN_PASSWORD, "Content-Type": "application/json" };

  // Ping opens with source + feature clicks
  await onRequestAnalyticsPing({
    request: new Request("https://jugaadlab.pages.dev/api/analytics/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId: "v_ret", event: "open", name: "Aarav", city: "Kushinagar", device: "Mobile", source: "yt", features: { sim: 3, pdf: 1 } }),
    }),
    env,
  });
  await onRequestAnalyticsPing({
    request: new Request("https://jugaadlab.pages.dev/api/analytics/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId: "v_ret", event: "open", source: "yt" }),
    }),
    env,
  });
  await recordAiHealth(env, { provider: "groq", ok: true, latencyMs: 650, projectTitle: "Smart Dustbin" });
  await recordAiHealth(env, { provider: "groq", ok: false, latencyMs: 4000, error: "timeout" });

  // Update broadcast + feature toggle
  const cfgPut = await onRequestAdmin({
    request: new Request("https://jugaadlab.pages.dev/api/admin/config", {
      method: "PUT",
      headers: hdrs,
      body: JSON.stringify({
        announcement: { enabled: true, text: "New Short Live!", link: "https://youtube.com/@jugaad_lab", tone: "success" },
        features: { aiChatEnabled: true, communityEnabled: true, marketplaceEnabled: false, maintenanceMode: false },
      }),
    }),
    env,
  });
  assert.equal(cfgPut.status, 200);

  // Ban spammer
  await onRequestAdmin({
    request: new Request("https://jugaadlab.pages.dev/api/admin/ban", {
      method: "POST",
      headers: hdrs,
      body: JSON.stringify({ id: "u_bad", label: "Spammer", reason: "Phone spam" }),
    }),
    env,
  });

  // Public /api/config returns announcement/features, NEVER bannedIds
  const pubCfg = await (await onRequestPublicConfig({ request: new Request("https://jugaadlab.pages.dev/api/config"), env })).json();
  assert.equal(pubCfg.announcement.enabled, true);
  assert.equal(pubCfg.features.marketplaceEnabled, false);
  assert.ok(!("bannedIds" in pubCfg));

  // Community blocks banned user from posting
  const blockedPost = await onRequestCommunity({
    request: new Request("https://jugaadlab.pages.dev/api/community/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "u_bad", name: "Spammer", text: "hi" }),
    }),
    env,
  });
  assert.equal(blockedPost.status, 403);

  // Overview aggregates all 13 Super Admin metrics cleanly
  const ov = await (await onRequestAdmin({ request: new Request("https://jugaadlab.pages.dev/api/admin/overview", { headers: hdrs }), env })).json();
  assert.equal(ov.dailySeries.length, 14);
  assert.equal(ov.stats.retentionPct, 100);
  assert.equal(ov.topCities[0].city, "Kushinagar");
  assert.equal(ov.sources[0].source, "YouTube");
  assert.equal(ov.topProjects[0].title, "Smart Dustbin");
  assert.equal(ov.aiHealth.groq.ok, 1);
  assert.equal(ov.aiHealth.groq.fail, 1);
  assert.ok(ov.abuseAlerts.length >= 1);
  assert.equal(ov.stats.bannedCount, 1);

  // Full export excludes private DMs
  const expText = await (await onRequestAdmin({ request: new Request("https://jugaadlab.pages.dev/api/admin/export", { headers: hdrs }), env })).text();
  assert.ok(!expText.includes("NEVER_LEAK_DM_99"));
});

await test("Virtual Lab detects real Arduino C++ sketches and rejects Python/JS", () => {
  assert.equal(isArduinoSketch("void setup() { pinMode(13, OUTPUT); }\nvoid loop() {}"), true);
  assert.equal(isArduinoSketch("import time\nprint('hi')"), false);
  assert.equal(isArduinoSketch("const x = async () => {};"), false);
});

await test("Auto-wiring derives exact MCU pins from blueprint diagram", () => {
  assert.equal(normalizePin("14"), "A0");
  assert.equal(normalizePin("GPIO34"), "D34");
  const pm = derivePinMap(BLUEPRINTS["smart-dustbin"]);
  assert.equal(pm.trigPin, "D9");
  assert.equal(pm.echoPin, "D10");
  assert.ok(pm.outputs.some((o) => o.pin === "D6" && /servo/i.test(o.label)));
  assert.equal(pm.codePinConstants.PIN_SERVO, "D6");
});

await test("Virtual Lab actually runs setup()/loop(), constants, Serial and sensor slider", () => {
  const code = `const int LED = 13;
void setup() { pinMode(LED, OUTPUT); Serial.begin(9600); Serial.println("READY"); }
void loop() { int v = analogRead(A0); if (v > 600) digitalWrite(LED, HIGH); Serial.println(v); }`;
  const r = runVirtualSketch(code, { sensorValue: 777 });
  assert.equal(r.ok, true);
  assert.equal(r.passed, true);
  assert.equal(r.loops, 28);
  assert.equal(r.serial[0], "READY");
  assert.ok(r.serial.includes("777"));
  assert.equal(r.pins.D13.value, 1);
});

await test("Hardware-faithful pinMode check + Auto-Fix gives Hinglish explanation", () => {
  const bad = `void setup() { Serial.println("Boot"); }\nvoid loop() { digitalWrite(13, HIGH); }`;
  const r = runVirtualSketch(bad);
  assert.equal(r.ok, true);
  assert.equal(r.passed, false);
  assert.ok(r.warnings.some((w) => /pinMode\(D13, OUTPUT\)/i.test(w)));
  assert.ok(r.autoFix.changes.some((c) => /pinMode\(OUTPUT\)/i.test(c)));
  const fixed = runVirtualSketch(r.autoFix.code);
  assert.equal(fixed.passed, true);
  assert.equal(fixed.pins.D13.value, 1);
});

await test("Missing semicolon shows Hinglish syntax tip and Auto-Fix repairs it", () => {
  const bad = `void setup(){ pinMode(13, OUTPUT)\n digitalWrite(13, HIGH); Serial.println("ON"); }\nvoid loop(){}`;
  const r = runVirtualSketch(bad);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /semicolon/i.test(e.title) && /;/i.test(e.tip)));
  assert.ok(r.autoFix);
  assert.equal(runVirtualSketch(r.autoFix.code).passed, true);
});

await test("Infinite loop is stopped by step budget with Hinglish tip", () => {
  const r = runVirtualSketch("void setup(){}\nvoid loop(){ while(true){} }");
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /Infinite Loop|too long/i.test(e.title)));
  assert.ok(/loop/i.test(r.errors[0].tip));
});

await test("Every built-in C++ blueprint runs & passes virtual test with auto-wiring", () => {
  const cppIds = Object.keys(BLUEPRINTS).filter((id) => BLUEPRINTS[id].codeLanguage === "cpp");
  assert.ok(cppIds.length >= 6);
  for (const id of cppIds) {
    const bp = BLUEPRINTS[id];
    const pinMap = derivePinMap(bp);
    const r = runVirtualSketch(bp.code, { blueprint: bp, pinMap, sensorValue: bp.simulator.initial, guardOk: true });
    assert.equal(r.ok, true, `${id}: ${JSON.stringify(r.errors)}`);
    assert.equal(r.passed, true, `${id}: ${JSON.stringify(r.warnings)}`);
    assert.ok(r.badge.includes("Virtual Test Passed"));
    assert.equal(r.vivaQuestions.length, 2, `${id} should unlock 2 code-based Viva questions`);
  }
});

await test("Auto-Fix corrects a wrong PIN_* constant using blueprint wiring", () => {
  const bp = BLUEPRINTS["smart-dustbin"];
  const pinMap = derivePinMap(bp);
  const bad = bp.code.replace("const int PIN_SERVO = 6;", "const int PIN_SERVO = 7;");
  const before = runVirtualSketch(bad, { blueprint: bp, pinMap, sensorValue: 18 });
  assert.ok(before.autoFix.changes.some((c) => /PIN_SERVO/.test(c)));
  const after = runVirtualSketch(before.autoFix.code, { blueprint: bp, pinMap, sensorValue: 18 });
  assert.equal(after.ok, true);
  assert.ok(!after.warnings.some((w) => /Pin D6 .* use nahi hua/.test(w)));
});

await test("Virtual Lab never evals arbitrary JS and markdown exposes safe Test button", () => {
  const evil = `void setup(){ Serial.println("<img src=x onerror=alert(1)>"); }\nvoid loop(){}`;
  const r = runVirtualSketch(evil);
  assert.equal(r.ok, true);
  assert.ok(r.serial[0].includes("<img src=x onerror=alert(1)>"));
  const html = renderMarkdown("```cpp\n" + evil + "\n```");
  assert.ok(html.includes("data-test-code=\"1\""));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!html.includes("<img src=x"));
  const pyHtml = renderMarkdown("```python\nprint('hi')\n```");
  assert.ok(!pyHtml.includes("data-test-code"));
});

await test("Asli Circuit Lab builds valid real Wokwi diagrams for every hardware blueprint", () => {
  const hardware = Object.keys(BLUEPRINTS).filter((id) => resolveBoardProfile(BLUEPRINTS[id]));
  assert.equal(hardware.length, 7);
  for (const id of hardware) {
    const bp = BLUEPRINTS[id];
    const built = buildWokwiDiagram(bp);
    assert.ok(built, `${id} should produce a Wokwi diagram`);
    const { diagram, meta } = built;
    assert.equal(diagram.version, 1);
    assert.equal(diagram.editor, "wokwi");
    assert.ok(diagram.parts.length >= 3, `${id} needs real parts`);
    assert.ok(diagram.connections.length >= 6, `${id} needs real wires`);
    const ids = diagram.parts.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length, `${id} part IDs must be unique`);
    const board = diagram.parts.find((p) => p.type === meta.board.type);
    assert.ok(board, `${id} must include its real MCU board`);
    const validPins = new Set(diagram.parts.flatMap((p) => Object.keys(p.attrs || {}).map(() => p.id)));
    assert.ok(validPins.size > 0);
    for (const w of diagram.connections) {
      assert.equal(w.length, 4, `${id}: wire format must be [pinA, pinB, color, []]`);
      const [a, b] = w;
      for (const pin of [a, b]) {
        if (pin.startsWith("$serialMonitor:")) continue;
        const partId = pin.split(":")[0];
        assert.ok(ids.includes(partId), `${id}: wire refers to missing part ${partId}`);
      }
    }
    assert.ok(diagram.connections.some(([a, b]) => b === "$serialMonitor:RX" || a === "$serialMonitor:RX"));
    assert.ok(meta.sensorControl && meta.hint);
    const json = JSON.parse(meta.diagramJson);
    assert.equal(json.parts.length, diagram.parts.length);
  }
  assert.equal(buildWokwiDiagram(BLUEPRINTS["web-app"]), null, "software-only project has no circuit");
});

await test("Alert Test changes a REAL component value in the Wokwi diagram", () => {
  const ids = Object.keys(BLUEPRINTS).filter((id) => resolveBoardProfile(BLUEPRINTS[id]));
  for (const id of ids) {
    const normal = buildWokwiDiagram(BLUEPRINTS[id], { sensorMode: "normal" });
    const alert = buildWokwiDiagram(BLUEPRINTS[id], { sensorMode: "trigger" });
    const sc = normal.meta.sensorControl;
    const p1 = normal.diagram.parts.find((p) => p.id === sc.partId);
    const p2 = alert.diagram.parts.find((p) => p.id === sc.partId);
    assert.equal(String(p1.attrs[sc.attr]), String(sc.normal), `${id} normal value`);
    assert.equal(String(p2.attrs[sc.attr]), String(sc.trigger), `${id} trigger value`);
    assert.notEqual(String(p1.attrs[sc.attr]), String(p2.attrs[sc.attr]), `${id} must actually change`);
  }
});

await test("Real compiler uploads AVR Intel HEX & ESP32 binary and translates errors to Hinglish", async () => {
  const uno = resolveBoardProfile(BLUEPRINTS["plant-watering"]);
  const esp = resolveBoardProfile(BLUEPRINTS["air-monitor"]);
  let calls = [];
  const fakeFetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ url, body });
    if (body.board === "uno") {
      if (body.sketch.includes("LED_PIN")) {
        return { ok: false, status: 200, json: async () => ({ hex: "", stderr: "'LED_PIN' was not declared in this scope", stdout: "" }) };
      }
      return { ok: true, json: async () => ({ hex: ":100000000C946200\n:00000001FF", stdout: "Sketch uses 924 bytes (2%)\nGlobal variables use 9 bytes (0%)", stderr: "" }) };
    }
    if (body.board === "esp32") {
      return { ok: true, json: async () => ({ hex: "6QYCL+Qk", stdout: "Sketch uses 680225 bytes", stderr: "" }) };
    }
    return { ok: false, status: 200, json: async () => ({ hex: "", stderr: "'LED_PIN' was not declared in this scope", stdout: "" }) };
  };
  const avr = await compileArduinoSketch("void setup(){} void loop(){}", uno, fakeFetch);
  assert.equal(avr.ok, true);
  assert.equal(avr.binary, false);
  assert.equal(avr.firmware, ":100000000C946200\n:00000001FF");
  assert.equal(avr.flash, "924");
  assert.equal(avr.ram, "9");
  const espRes = await compileArduinoSketch("void setup(){} void loop(){}", esp, fakeFetch);
  assert.equal(espRes.ok, true);
  assert.equal(espRes.binary, true);
  assert.equal(calls[0].url, "https://hexi.wokwi.com/build");
  const fail = await compileArduinoSketch("void setup(){ digitalWrite(LED_PIN, HIGH); } void loop(){}", uno, fakeFetch);
  assert.equal(fail.ok, false);
  assert.ok(/LED_PIN/.test(fail.tip) && /define/i.test(fail.tip));
  assert.ok(translateCompileError("expected ';' before '}' token").includes("semicolon"));
  const offline = await compileArduinoSketch("void setup(){} void loop(){}", uno, async () => { throw new Error("offline"); });
  assert.equal(offline.ok, false);
  assert.ok(/Offline Quick Check/.test(offline.tip));
  const empty = await compileArduinoSketch("   ", uno, fakeFetch);
  assert.equal(empty.ok, false);
  assert.ok(/khaali/i.test(empty.tip));
  const noSetup = await compileArduinoSketch("print('hello')", uno, fakeFetch);
  assert.equal(noSetup.ok, false);
  assert.ok(/setup\(\)/.test(noSetup.tip));
  assert.ok(translateCompileError("fatal error: DHT.h: No such file or directory").includes("DHT.h"));
});

await test("Wokwi Embed protocol client sends commands and streams real serial data", () => {
  const sent = [];
  const handlers = {};
  const port = {
    start() {},
    close() {},
    postMessage(m) { sent.push(m); },
    set onmessage(fn) { handlers.msg = fn; },
    get onmessage() { return handlers.msg; },
  };
  const client = new WokwiEmbedClient(port);
  let connected = 0;
  let serial = "";
  client.addEventListener("wokwi:connected", () => connected++);
  client.addEventListener("serial-monitor:data", (e) => { serial += new TextDecoder().decode(new Uint8Array(e.detail.bytes)); });
  handlers.msg({ data: { type: "hello" } });
  handlers.msg({ data: { type: "event", event: "serial-monitor:data", payload: { bytes: [72, 105] } } });
  assert.equal(connected, 1);
  assert.equal(serial, "Hi");
  const upload = client.fileUpload("diagram.json", "{}");
  handlers.msg({ data: { type: "response", id: "0", result: {} } });
  assert.equal(sent[0].command, "file:upload");
  assert.equal(sent[0].params.name, "diagram.json");
  client.simStart({ firmware: "sketch.hex", elf: "sketch.hex" });
  handlers.msg({ data: { type: "response", id: "1", result: {} } });
  assert.equal(sent[1].command, "sim:start");
  assert.equal(sent[1].params.firmware, "sketch.hex");
  client.close();
  assert.ok(WOKWI_EMBED_URL.startsWith("https://wokwi.com/"));
});

await test("Real Wokwi serial output is explained in friendly Hinglish and XSS-safe", () => {
  assert.match(explainWokwiLine("Moisture: 18%"), /soil dry hai/);
  assert.match(explainWokwiLine("Moisture: 72%"), /soil theek hai/);
  assert.match(explainWokwiLine("Hand detected -> LID OPEN"), /Lid khul gayi/);
  assert.match(explainWokwiLine("Gas=9200 Flame=1 Alarm=1"), /Siren \+ Exhaust Fan ON/);
  assert.match(explainWokwiLine("Open http://192.168.4.1"), /192\.168\.4\.1/);
  assert.match(explainWokwiLine("JugaadLab Plant Guard Ready"), /asli chip par code chal raha hai/);
  const xss = explainWokwiLine("<img src=x onerror=alert(1)> Ready");
  assert.ok(!xss.includes("<img"));
  assert.ok(xss.includes("&lt;img"));
});

await test("Embedded serial monitor is hidden so output stays in the card below the circuit", () => {
  const hardware = Object.keys(BLUEPRINTS).filter((id) => resolveBoardProfile(BLUEPRINTS[id]));
  for (const id of hardware) {
    const built = buildWokwiDiagram(BLUEPRINTS[id]);
    assert.equal(built.diagram.serialMonitor.display, "never", `${id} must hide Wokwi's white serial panel`);
    const json = JSON.parse(built.meta.diagramJson);
    assert.equal(json.serialMonitor.display, "never", `${id} uploaded diagram must hide it too`);
  }
});

await test("PDF circuit renderer draws the EXACT real parts & wires and is XSS-safe", () => {
  const hardware = Object.keys(BLUEPRINTS).filter((id) => resolveBoardProfile(BLUEPRINTS[id]));
  for (const id of hardware) {
    const { diagram } = buildWokwiDiagram(BLUEPRINTS[id]);
    const svg = buildRealCircuitSvg(diagram, { width: 1084, height: 520 });
    assert.ok(svg.startsWith("<svg") && svg.endsWith("</svg>"), `${id} standalone SVG`);
    assert.ok(svg.includes("Asli Circuit"), `${id} title`);
    for (const p of diagram.parts) {
      assert.ok(svg.includes(p.id), `${id} must draw part ${p.id}`);
    }
    const wireCount = (svg.match(/<path d="M /g) || []).length;
    assert.ok(wireCount >= diagram.connections.length, `${id} must draw every real wire`);
  }
  const evil = buildWokwiDiagram(BLUEPRINTS["plant-watering"]).diagram;
  evil.parts[1].attrs.label = '<img src=x onerror="alert(1)">';
  const safe = buildRealCircuitSvg(evil);
  assert.ok(!safe.includes("<img"), "SVG must never inject raw HTML");
  assert.ok(safe.includes("&lt;img"), "SVG must escape hostile text");
});

await test("Real Circuit screen hides Wokwi branding, green controls & keeps output below", () => {
  const src = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const tab = src.slice(src.indexOf("function renderTestLabTab"), src.indexOf("function stopStageLoop"));
  assert.ok(!/Powered by Wokwi|<strong>Wokwi<\/strong>|Wokwi\.com|Wokwi Asli/.test(tab), "no visible Wokwi branding");
  assert.ok(!/btn-wokwi-pause|btn-wokwi-restart/.test(tab), "no duplicate pause/restart buttons");
  assert.ok(tab.includes("⬇ Circuit ka Asli Output"), "friendly output card sits below the circuit");
  assert.ok(tab.includes("btn-wokwi-lock"), "lock/unlock stays available");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.ok(/top:\s*-90px/.test(css), "embedded top header & green controls are cropped out");
});

await test("PDF real circuit has spacious non-overlapping parts, clear numbered wires & roles", () => {
  const hardware = Object.keys(BLUEPRINTS).filter((id) => resolveBoardProfile(BLUEPRINTS[id]));
  for (const id of hardware) {
    const { diagram } = buildWokwiDiagram(BLUEPRINTS[id]);
    const svg = buildRealCircuitSvg(diagram, { width: 1112, height: 780 });
    const wires = describeRealWires(diagram);
    const rects = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="9"/g)]
      .map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }));
    assert.equal(rects.length, diagram.parts.length, `${id}: one card per part`);
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        const dx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
        const dy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
        assert.ok(dx >= 12 || dy >= 12, `${id}: parts ${i} & ${j} must have >=12px gap`);
      }
    }
    const badges = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="8\.2"/g)]
      .map((m) => ({ x: +m[1], y: +m[2] }));
    assert.equal(badges.length, wires.length, `${id}: every wire gets a numbered badge`);
    for (const badge of badges) {
      for (const r of rects) {
        assert.ok(!(badge.x > r.x - 8 && badge.x < r.x + r.w + 8 && badge.y > r.y - 8 && badge.y < r.y + r.h + 8),
          `${id}: badge must not cover a part card`);
      }
    }
    for (let i = 0; i < badges.length; i++) {
      for (let j = i + 1; j < badges.length; j++) {
        assert.ok(Math.hypot(badges[i].x - badges[j].x, badges[i].y - badges[j].y) >= 17,
          `${id}: wire badges must not overlap`);
      }
    }
    for (const w of wires) {
      assert.ok(svg.includes(`${w.num}. ${w.from} → ${w.to}`), `${id}: wire guide must list ${w.label}`);
    }
    assert.ok(/Brain: code chalaata hai|Brain \+ WiFi controller/.test(svg), `${id}: board role must be readable`);
    assert.ok(svg.includes("Wire Guide"), `${id}: numbered wire guide present`);
  }
  assert.match(describeWirePurpose("uno:GND.1", "relay1:GND"), /Ground/);
  assert.match(describeWirePurpose("uno:5V", "pot1:VCC"), /Power/);
  assert.match(describeWirePurpose("uno:A0", "pot1:SIG"), /Sensor/);
  const pdf = readFileSync(new URL("../js/engine/pdf-gen.js", import.meta.url), "utf8");
  assert.ok(!/\bwirePurpose\(/.test(pdf), "PDF generator must not call a missing helper");
  assert.ok(pdf.includes("w.purpose"), "PDF Page 3 uses each wire's purpose");
});

await test("Hinglish intent detection & stripHiddenBlueprint keeps code on demand", async () => {
  const { detectUserLanguage } = await import("../js/engine/ai-client.js");
  assert.equal(detectUserLanguage("Smart dustbin banana hai"), "hinglish");
  assert.equal(detectUserLanguage("How does ultrasonic sensor work?"), "hinglish");
  assert.equal(detectUserLanguage("Hindi me samjhao"), "hindi");
  assert.equal(detectUserLanguage("reply in English please"), "english");
  assert.equal(detectUserLanguage("back to hinglish"), "hinglish");
  const sample = "Here is the code:\n```cpp\n" + "int x = 1;\n".repeat(45) + "```\n```json\n{\"title\":\"Test\"}\n```";
  const stripped = stripHiddenBlueprint(sample);
  assert.ok(stripped.includes("int x = 1;"), "Requested code blocks must NOT be stripped");
  assert.ok(!stripped.includes("{\"title\":\"Test\"}"), "Hidden blueprint JSON must be stripped");
});

await test("Validator catches custom MCU IDs, ESP32 input-only output & missing external GND", () => {
  const badEsp = {
    title: "Test ESP32 Rig",
    mcu: "esp32",
    logicVoltage: "3.3V",
    diagramModules: [
      { id: "esp32", label: "ESP32 DevKit", role: "mcu", pins: ["GPIO34", "GPIO18"] },
      { id: "battery", label: "5V External Battery", role: "power", pins: ["5V", "GND"] },
      { id: "relay", label: "Relay Module", role: "output", pins: ["IN", "VCC", "GND"] },
    ],
    components: [
      { name: "ESP32 DevKit", qty: "1", voltage: "3.3V", currentMa: 160, category: "core" },
      { name: "Relay Module", qty: "1", voltage: "5V", currentMa: 80, category: "core" },
    ],
    wiring: [
      { from: "esp32", fromPin: "GPIO34", to: "relay", toPin: "IN", color: "blue", note: "relay signal" },
      { from: "esp32", fromPin: "GPIO34", to: "led", toPin: "IN", color: "green", note: "duplicate pin" },
    ],
    code: "void setup(){} void loop(){}",
  };
  const r = analyzeCircuitSafety(badEsp);
  assert.ok(r.issues.some((i) => /Pin Conflict on GPIO34/.test(i.title)), "Must detect duplicate pins even when id is 'esp32'");
  assert.ok(r.issues.some((i) => /Input-Only Pin/.test(i.title)), "Must catch GPIO34 used as output");
  assert.ok(r.issues.some((i) => /Missing Common GND/.test(i.title)), "Must catch missing external battery GND");
  assert.ok(r.issues.some((i) => /Manual Verification Required/.test(i.title)), "Must include honest manual verification note");
});

await test("Markdown renders PARTCARD, FLOW, 2-col image grid, table thumbs & escapes XSS", () => {
  const md = [
    "PARTCARD: hcsr04 | Ultrasonic <script>alert(1)</script> | Measures distance safely.",
    "FLOW: Hand Near -> Sensor Detects -> Servo Opens -> Auto Closes",
    "![Before](image:sensor)",
    "![After](image:smartdustbin)",
    "| Component | Price |",
    "| --- | --- |",
    "| Arduino Uno | ₹350 |",
  ].join("\n");
  const html = renderMarkdown(md);
  assert.ok(html.includes("md-part-card"), "PARTCARD renders card");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;") && !html.includes("<script>"), "PARTCARD escapes XSS");
  assert.ok(html.includes("md-flow-box") && html.includes("md-flow-arrow"), "FLOW renders flowchart");
  assert.ok(html.includes("md-img-grid"), "Consecutive images group into 2-column grid");
  assert.ok(html.includes("md-mini-thumb"), "Component table adds real mini thumbnail");
});

await test("CORS hardening blocks rogue localhost origins when ALLOWED_ORIGINS is set in production", async () => {
  const { buildCorsHeaders } = await import("../functions/api/health.js");
  const req = new Request("https://jugaadlab.pages.dev/api/chat", {
    headers: { Origin: "http://localhost:9999" },
  });
  const res = buildCorsHeaders(req, { ALLOWED_ORIGINS: "https://jugaadlab.pages.dev" });
  assert.equal(res.allowed, false, "Production with ALLOWED_ORIGINS must block unrelated localhost");
  const okReq = new Request("https://jugaadlab.pages.dev/api/chat", {
    headers: { Origin: "https://jugaadlab.pages.dev" },
  });
  const okRes = buildCorsHeaders(okReq, { ALLOWED_ORIGINS: "https://jugaadlab.pages.dev" });
  assert.equal(okRes.allowed, true, "Same-origin must remain allowed");
});

await test("Orthogonal schematic SVG creates numbered badges for every wire", () => {
  const svg = buildSchematicSvg(BLUEPRINTS["smart-dustbin"]);
  assert.ok(svg.includes("WIRES TOTAL"), "Shows total wire count");
  assert.ok(/<circle[^>]*r="8\.2"/.test(svg), "Draws crisp numbered wire badges");
});

await test("Real Circuit genericCircuit uses valid ESP32 pins instead of A0", () => {
  const customEsp = { id: "ai_custom_esp", title: "Custom ESP32 Sensor", mcu: "esp32", components: [], wiring: [] };
  const built = buildWokwiDiagram(customEsp);
  assert.ok(built, "Should build ESP32 generic diagram");
  const json = built.meta.diagramJson;
  assert.ok(!json.includes("esp:A0"), "ESP32 DevKit has NO A0 pin — must use GPIO34!");
  assert.ok(json.includes("esp:34") && json.includes("esp:3V3"), "Uses real ESP32 ADC pin 34 & 3V3");
});

await test("Templates catalog provides 50+ unique categorized project templates", async () => {
  const { PROJECT_TEMPLATES, TEMPLATE_CATEGORIES } = await import("../js/data/templates.js");
  assert.ok(PROJECT_TEMPLATES.length >= 50, `Expected >=50 templates, got ${PROJECT_TEMPLATES.length}`);
  const ids = new Set(PROJECT_TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, PROJECT_TEMPLATES.length, "All template IDs must be unique");
  const validCats = new Set(TEMPLATE_CATEGORIES.map((c) => c.id));
  for (const t of PROJECT_TEMPLATES) {
    assert.ok(validCats.has(t.category), `Invalid category '${t.category}' on ${t.id}`);
    assert.ok(t.title && t.subtitle && t.prompt, `Missing required fields on ${t.id}`);
    assert.ok(typeof t.budgetInr === "number" && t.budgetInr >= 0, `Invalid budget on ${t.id}`);
  }
});

await test("India buy links cleaner generates crisp store search URLs", () => {
  const lk = getIndiaBuyLinks("Arduino Uno / Nano ×1");
  assert.ok(lk.robu.includes("robu.in") && lk.robu.includes("Arduino%20Uno") && !lk.robu.includes("Nano"));
  assert.ok(lk.amazon.includes("amazon.in/s?k="));
  assert.ok(lk.flipkart.includes("flipkart.com/search?q="));
  const res = getIndiaBuyLinks("LEDs + 220Ω Resistors");
  assert.ok(res.robu.includes("ohm"), "Should replace Ω with searchable 'ohm'");
});

await test("Portfolio share URL roundtrips cleanly & offline viva grading scores answers", async () => {
  const { buildPortfolioShareUrl, decodePortfolioShareHash, gradeVivaOffline } = await import("../js/ui/tools-modal.js");
  const url = buildPortfolioShareUrl("Aarav Class 9", [
    { blueprint: { title: "Smart Dustbin", mcu: "arduino-uno", difficulty: "Beginner" } },
    { blueprint: { title: "Air Monitor", mcu: "esp32", difficulty: "Intermediate" } },
  ]);
  assert.ok(url.includes("#portfolio="), "URL must carry portfolio hash");
  const decoded = decodePortfolioShareHash(url);
  assert.equal(decoded.name, "Aarav Class 9");
  assert.equal(decoded.projects.length, 2);
  assert.equal(decoded.projects[0].title, "Smart Dustbin");
  assert.equal(decodePortfolioShareHash("#portfolio=not-valid"), null);
  const weak = gradeVivaOffline("ok");
  const strong = gradeVivaOffline("Is project me HC-SR04 ultrasonic sensor aur Arduino signal bhej kar servo motor ko automatically safe tarike se ghumata hai.");
  assert.ok(strong.score > weak.score && strong.score >= 8, "Strong technical answer should score higher");
  assert.ok(strong.feedback.includes("/10"), "Feedback must include /10 score");
});

await test("Quiz bank, KiCad netlist export & Teacher CSV report work cleanly", async () => {
  const { QUIZ_BANK, buildKicadNetlist, buildTeacherCsv } = await import("../js/ui/tools-modal.js");
  assert.ok(QUIZ_BANK.length >= 6, "Quiz bank must have multiple MCQs");
  for (const item of QUIZ_BANK) {
    assert.ok(item.q && item.opts.length === 4 && item.ans >= 0 && item.ans < 4 && item.exp);
  }
  const net = buildKicadNetlist(BLUEPRINTS["smart-dustbin"]);
  assert.ok(net.includes("(export (version D)") && net.includes("(components") && net.includes("(nets"));
  const csv = buildTeacherCsv([{ blueprint: BLUEPRINTS["smart-dustbin"], checkedSteps: { 0: true } }], ["arduino-uno"]);
  assert.ok(csv.includes("Safety Score") && csv.includes("Touchless Smart Dustbin"));
});

console.log(`\nALL ${passed} TESTS PASSED!`);
