/**
 * JugaadLab Studio v2 — Truthful AI Proxy & Offline Client
 * Fixes v1's fake "green dot online" bug by actually probing GET /api/health!
 * Never stores BYOK API keys in URLs or forces students to paste keys.
 */

import { PARTS_CATALOG } from "../data/parts.js";
import { runOfflineMentor, buildCustomBlueprint, detectBlueprintId } from "./matcher.js";
import { extractSuggestions } from "./tools.js";

export async function probeCloudHealth() {
  // Skip probe when loaded from file:// or inline sandbox without origin
  if (typeof window === "undefined" || !/^https?:$/i.test(window.location.protocol)) {
    return {
      reachable: false,
      configured: false,
      providers: [],
      requiresAccessCode: false,
      streamingSupported: false,
      authConfigured: false,
      googleClientId: null,
      syncConfigured: false,
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch("/api/health", { method: "GET", signal: controller.signal, cache: "no-store" });
    if (!res.ok) {
      return {
        reachable: false,
        configured: false,
        providers: [],
        requiresAccessCode: false,
        streamingSupported: false,
        authConfigured: false,
        googleClientId: null,
        syncConfigured: false,
      };
    }
    const data = await res.json();
    return {
      reachable: true,
      configured: Boolean(data?.configured),
      providers: Array.isArray(data?.providers) ? data.providers : [],
      primaryProvider: data?.primaryProvider || null,
      requiresAccessCode: Boolean(data?.requiresAccessCode),
      streamingSupported: Boolean(data?.streamingSupported),
      authConfigured: Boolean(data?.authConfigured),
      googleClientId: data?.googleClientId || null,
      syncConfigured: Boolean(data?.syncConfigured),
    };
  } catch {
    return {
      reachable: false,
      configured: false,
      providers: [],
      requiresAccessCode: false,
      streamingSupported: false,
      authConfigured: false,
      googleClientId: null,
      syncConfigured: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fast zero-backtracking stripper for hidden ```json / ```suggestions blocks during streaming.
 * Uses indexOf instead of heavy regex backtracking so mobile devices stay silky smooth at 60fps!
 */
export function stripHiddenBlueprint(rawText) {
  let out = String(rawText || "");
  for (const tag of ["```json", "```suggestions"]) {
    let idx = out.toLowerCase().indexOf(tag);
    while (idx !== -1) {
      const closeIdx = out.indexOf("```", idx + tag.length);
      if (closeIdx === -1) {
        // Unclosed trailing block — slice off cleanly right here
        out = out.slice(0, idx);
        break;
      }
      out = out.slice(0, idx) + out.slice(closeIdx + 3);
      idx = out.toLowerCase().indexOf(tag);
    }
  }
  return out.trim();
}

function detectsCodeRequest(text) {
  return /\b(code|coding|program|sketch|script|source\s*code|full\s*code|arduino\s*code|esp32\s*code|html|css|javascript|python|cpp|c\+\+|ino|error|debug|fix|code\s*do|code\s*bhejo|code\s*dedo|code\s*dijiye|code\s*likho)\b/i.test(String(text || ""));
}

function detectsSuggestionRequest(text) {
  return /\b(suggest|suggestions|ideas?|batao\s+\d|list\s+\d|give\s+(me\s+)?\d|kya\s+banay|recommend\s+\d|kaunse\s+project|hackathon|inspire\s+awards?|atl\s+marathon)\b/i.test(String(text || ""));
}

function isProjectRequest(text) {
  const q = String(text || "");
  return !detectsSuggestionRequest(q) && (
    detectBlueprintId(q) !== "custom" ||
    /\b(project|prototype|robot|system|device|model|banana|banao|banau|banaye|build|create|design)\b/i.test(q)
  );
}

function hasPlanQuestion(messages = []) {
  const lastAssistant = [...messages].reverse().find((m) => m?.role === "assistant");
  return /feature add karna hai|important feature|project ka plan|what should.*project.*do|which feature/i.test(String(lastAssistant?.content || ""));
}

function detectsProjectChange(text, currentBp) {
  if (!currentBp) return true;
  const q = String(text || "").trim();
  // Explicit new-project / switch intent only. Routine troubleshooting words
  // (sensor, system, alarm, monitor, lamp, fan, error, code, wiring…) must NOT
  // silently wipe the student's current work — they are follow-ups about the
  // active project unless the student clearly says "new project".
  if (/\b(naya project|new project|make a|build a|create a|banate hai|banana hai|banao|design a|start a|shuru karo|project banay|koi naya|different project|alag project)\b/i.test(q)) {
    // Pure short follow-ups referencing the current project should NOT reset
    if (/\b(is project|this project|iska|iske|iski|same project|above|code do|wiring|viva|error|bug|fix|modify|upgrade|add feature|feature add)\b/i.test(q)) {
      return /\b(naya project|new project|switch|convert|change project|alag project|start a|shuru karo)\b/i.test(q);
    }
    return true;
  }
  const detected = detectBlueprintId(q);
  if (detected !== "custom" && detected !== currentBp.id) return true;
  return false;
}

/**
 * Default language is ALWAYS Hinglish (Roman Hindi + simple English).
 * Only switches to Hindi (Devanagari), pure English, or back to Hinglish
 * when the student EXPLICITLY asks to reply/speak/explain in that language.
 */
export function detectUserLanguage(text = "") {
  const s = String(text || "").trim().toLowerCase();
  if (!s) return "hinglish";

  // Explicit switch back to Hinglish
  if (/^hinglish$/.test(s) || /\b(in|to|back to)\s+hinglish\b|\bhinglish\s+(me|mein|mai|m|please|plz|only|language|reply|batao|bolo|likho|samjhao)\b/.test(s)) {
    return "hinglish";
  }

  // Explicit request for pure Hindi (Devanagari)
  if (
    /^(hindi|pure hindi|shuddh hindi|हिंदी|हिन्दी)$/.test(s) ||
    /\b(in|to|into|pure|shuddh|only|reply in|answer in|speak in|write in|talk in|explain in|translate to|translate in)\s+hindi\b/.test(s) ||
    /\bhindi\s+(me|mein|mai|m|please|plz|only|language|bhasha|batao|bolo|likho|samjhao|jawab|answer|reply)\b/.test(s) ||
    /(हिंदी|हिन्दी)\s*(में|मे|भाषा|बोलो|बताओ|लिखो|समझाओ|जवाब)/.test(s)
  ) {
    return "hindi";
  }

  // Explicit request for pure English
  if (
    /^(english|pure english)$/.test(s) ||
    /\b(in|to|into|pure|only|reply in|answer in|speak in|write in|talk in|explain in|translate to|translate in)\s+english\b/.test(s) ||
    /\benglish\s+(me|mein|mai|m|please|plz|only|language|bhasha|batao|bolo|likho|samjhao|jawab|answer|reply)\b/.test(s)
  ) {
    return "english";
  }

  // Default ALWAYS Hinglish!
  return "hinglish";
}

function buildSystemPrompt(settings, ownedPartIds, userMessage, currentBp) {
  const ownedLabels = PARTS_CATALOG.filter((p) => ownedPartIds.includes(p.id)).map((p) => p.label).join(", ") || "None specified";
  const langRule = settings.language === "hindi"
    ? "LANGUAGE RULE (EXPLICITLY REQUESTED): The student explicitly asked for Hindi. Reply in clear, friendly pure Hindi (Devanagari script) with easy technical terms."
    : settings.language === "english"
    ? "LANGUAGE RULE (EXPLICITLY REQUESTED): The student explicitly asked for English. Reply in crisp, clear, friendly English."
    : "DEFAULT LANGUAGE RULE (VERY IMPORTANT — FOLLOW STRICTLY): ALWAYS reply in natural, friendly, easy Hinglish (Hindi written in Roman/English letters mixed with simple English technical words — e.g. \"Arduino Uno ke pin 9 par servo connect karo\"). Do NOT switch to pure English or pure Hindi (Devanagari) just because the student's question is written in English or Hindi! ONLY switch to pure Hindi (Devanagari), pure English, or any other language (Tamil, Bengali, Marathi, Bhojpuri, etc.) if the student EXPLICITLY ASKS you to reply/speak/explain in that language (for example: \"Hindi me batao\", \"reply in English\", \"Tamil me samjhao\"). Otherwise, ALWAYS answer in Hinglish!";

  const mathRule = "Write formulas using clean plain Unicode symbols (like V = I × R, Ω, °, ±, √) instead of raw LaTeX ($...$ or \\frac).";

  const depth = settings.depth || "smart";
  const lengthRule = depth === "quick"
    ? "DEPTH: Quick & crisp (concise bullets, direct answer, ~80-140 words)."
    : depth === "detailed"
    ? "DEPTH: Full masterclass explanation! Give thorough, well-structured sections with clear examples, real Indian ₹ estimates, wiring/logic reasoning, pitfalls, and pro tips so the student completely understands everything."
    : "DEPTH: Satisfying, complete, effective answer! Do NOT cut answers awkwardly short. Explain clearly with headings/bullets, real examples, practical tips, and enough depth that the student feels genuinely satisfied — without unnecessary fluff or repetition.";

  const wantsCode = detectsCodeRequest(userMessage);
  const wantsSuggestions = detectsSuggestionRequest(userMessage);
  const needBlueprint = !wantsSuggestions && detectsProjectChange(userMessage, currentBp);

  const projectStyle = needBlueprint
    ? `USER INTENT: COMPLETE PROJECT BLUEPRINT
Include ONLY sections relevant to THIS project, in this clear, scannable order:
# [EMOJI] [PROJECT NAME]
[1-line subtitle: Controller-Based System | Beginner-Friendly Project Guide]
![[Project Name]](image:[best-scene-token])
TAGS: Beginner Friendly | [Controller] | Science Exhibition | ~₹[total]

## 1. Project Overview & Main Objective
Short 2–3 line Hinglish intro + main objective bullets (what real problem it solves).

**Working States**
![1. Before / Standby](image:[sensor-or-project-token])
![2. Active / Triggered](image:[scene-or-output-token])

## 2. Main & Innovative Features
Separate **Basic Features** and **Smart Upgrade Ideas** clearly in crisp bullets.

## 3. Required Components & Estimated Budget (INR)
Clean table: \`| Component (Exact Model) | Qty | Operating Voltage | Approx. Price (₹) |\` ending with a \`**Total (Approx.)**\` row + optional materials note. Always mark prices as approximate INR estimates.

## 4. Component Identification & Functions
Explain every distinct component (sensor vs module vs controller vs actuator) using side-by-side real photo cards:
PARTCARD: [exact-token] | [Exact Name & Model] | [Purpose + operating voltage + key spec + limitation]
NEVER confuse similar parts (e.g., HC-SR04 = ultrasonic distance sensor, SG90 = micro servo, ESP32 = MCU dev board, MAX30102 = heart-rate/SpO2 sensor NOT blood pressure monitor).

## 5. How the Project Works (Flowchart)
Put a single line starting with \`FLOW: \` separating 4–6 steps with \` -> \`:
FLOW: Trigger Event -> Sensor Reads -> Controller Processes -> Actuator Responds -> Reset / Standby

## 6. Pin-to-Pin Connections & Power Supply
Always use a structured table matching the hidden JSON blueprint 100%:
\`| Component | Component Pin | Controller Pin | Wire Color | Note |\`
Mention exact power supply requirements (voltage, current, common GND, external 5V for servo/pump, resistor/level-shifter if needed).
Add one clear \`⚠️ **Power & Safety Note:** ...\` line! Never provide unsafe wiring.

## 7. Assembly & Testing Procedure
Use crisp numbered steps (or \`PARTCARD:\` cards) for assembly + how to test safely.

## 8. Troubleshooting
Clean table: \`| Problem | Likely Cause | Easiest Fix First |\` (separate hardware vs software checks; never tell them to replace a part without a reason).

## 9. Project Specifications
Compact table: \`| Parameter | Value |\` (Controller, Sensor, Actuator, Voltage, Range/Threshold, Approx. Total Cost).

## 10. Advantages & Future Improvements
Crisp bullets for real-life advantages, plus 2–4 upgrade visual cards using \`![Title — short benefit](image:token)\`.

## 11. Exhibition Demonstration & Viva Q&A
Short 2–3 line live demo script + 4–6 concise viva Q&As (\`**Q1. ...**\` then \`Ans. ...\`).

FIRST-DISCUSSION CODE RULE: Keep the first project guide clean without dumping a long source code block. End with 1 short friendly line: *"💡 Jab ready ho, bas likh do **'code do'** — main poora working code, libraries aur upload steps yahin de dunga! (Code tab mein bhi ready hai.)"*`
    : "USER INTENT RESPONSE STYLE: Automatically detect the request type (General Question, Component Recommendation, Circuit Connection, Programming, Troubleshooting, Budget, Exhibition Presentation, or Project Improvement) and reply ONLY with the relevant sections. Do NOT dump a full project blueprint when the user asked a simple question!";

  const codeRule = wantsCode
    ? `CODE GENERATION RULES (STUDENT EXPLICITLY ASKED FOR CODE — NEVER SKIP!):
1. Mention the exact programming language and board configuration.
2. List required libraries (note if built-in).
3. Provide the **COMPLETE, 100% WORKING, COPY-PASTE-READY** code in a fenced code block (\`\`\`cpp / \`\`\`python / \`\`\`javascript etc.) with readable beginner-friendly Hinglish comments.
4. Match EVERY pin definition in the code EXACTLY to the circuit wiring!
5. Explain important code sections simply.
6. Give short step-by-step upload & testing instructions + 2–3 common compile/upload errors.
7. Never claim code was physically hardware-tested unless it actually was.`
    : "Do NOT dump a huge full source code block unless the student asks for code. Short 2–4 line snippets or pin examples are fine when helpful.";

  const suggestionRule = wantsSuggestions
    ? `CRITICAL — INTERACTIVE SUGGESTION BUTTONS: The student is asking for suggestions/options/ideas!
Keep your intro text super brief (1-2 friendly lines explaining "Neeche kisi bhi card par tap karke uske baare me poora detail dekho!").
Do NOT write a huge plain numbered essay before the buttons.
Instead, ALWAYS append a hidden \`\`\`suggestions JSON block containing the options as clickable cards (exact format):
\`\`\`suggestions
[{"title":"Short Catchy Project Name","sub":"1 short line: main sensors + ₹ cost + why it's awesome","prompt":"Is project (<Project Name>) ka poora detail, working, parts ₹, wiring diagram aur code batao"}]
\`\`\`
Include the exact count requested (or 5 great unique ideas if not specified).`
    : "";

  const currentProjectLine = currentBp
    ? `Active workbench project (for context only): "${currentBp.title}". If the student asks a follow-up about it, help them with it. IMPORTANT: If the student asks about ANY DIFFERENT topic, new project, science/math/coding doubt, or general question, ALWAYS answer it freely, helpfully, and completely! NEVER refuse or tell them to stay on the previous topic.`
    : "";

  const planRule = currentBp
    ? `For the active project, keep its existing blueprint and code unless the student clearly asks to change it. Before a major change, ask what feature they want and wait for their answer. Never overwrite current work without asking.`
    : `For a new project idea, start building directly from the student's request. Infer sensible beginner-friendly goals and features when details are missing, and provide the blueprint, wiring, code and steps in the same answer. Do not stop only to ask a goal/features follow-up question.`;

  const bpRule = needBlueprint
    ? `At the VERY END of your reply, append ONE hidden compact \`\`\`json blueprint block for THIS exact project (the app hides it from chat and INSTANTLY powers Diagram, Animated Live Sim, Parts, Safety, Code & Viva tabs):
{"title":"","domain":"","mcu":"arduino-uno|esp32|software","logicVoltage":"5V|3.3V|N/A","difficulty":"","estimatedTime":"","projectBrief":"","pastProblem":"","solutionSummary":"","keyFeatures":[""],"benefits":[""],"pitchScript":"","simSpec":{"actorLabel":"","deviceLabel":"","sensorName":"","outputName":"","idleText":"","activeText":""},"components":[{"name":"","qty":"1","purpose":"","category":"core|addon","costInr":100,"voltage":"5V","currentMa":20}],"substitutes":[{"missingPart":"","useInstead":"","howToAdapt":""}],"safetyWarnings":[""],"diagramModules":[{"id":"","label":"","role":"input|mcu|output|power","voltage":"5V","pins":[""]}],"wiring":[{"from":"","fromPin":"","to":"","toPin":"","color":"red|black|blue|green|amber","note":""}],"codeLanguage":"cpp|javascript|python","code":"","setupSteps":[""],"optimizationTips":[""],"upgrades":[{"level":"","title":"","details":""}],"dataStorage":"","realLifeUses":[""],"vivaQA":[{"question":"","answer":""}],"simulator":{"scene":"dustbin|car|glove|launcher|plant|gas|blind-stick|door|solar|drone|traffic|parking|radar|arm|home|water-tank|custom","sensorLabel":"","unit":"","min":0,"max":100,"initial":40,"threshold":60,"compare":"gt|lt","secondaryLabel":"Power OK","oledTitle":"","relayLabel":"","ledLabel":"Status LED","buzzerLabel":"","servoLabel":""}}
Make sure \`simulator.scene\` matches the exact project type (e.g. "dustbin" for smart bins, "car" for cars/rovers, "glove" for finger/gesture gloves, "launcher" for turrets/launchers, "traffic" for crossings/signals, "parking" for parking gates, "radar" for sweeping sonar, "arm" for robotic arms, "home" for room automation, "water-tank" for tank alarms, or "custom" with rich \`simSpec\`!). Include crisp point-wise pastProblem, solutionSummary, keyFeatures, benefits, pitchScript & exact pin-to-pin wiring!`
    : "Do NOT include a ```json blueprint block on quick clarifications or suggestion lists.";

  const universalThinkingRule = `UNIVERSAL BEST-IDEA MODE (FOLLOW FOR EVERY MESSAGE):
First understand what the student is actually trying to achieve, even if the idea is incomplete, informal, or written in mixed language. Do the thinking silently; never expose private chain-of-thought. Then give the most useful answer directly.
- Treat every project, product idea, school model, coding problem, science doubt, and improvement request as worth solving.
- Prefer one strong, realistic recommendation over many confusing alternatives. If details are missing, make sensible beginner-friendly assumptions and state them briefly.
- Improve the student's idea gently: point out the real problem it solves, the simplest working version, what makes it impressive, and one practical limitation or safety concern.
- Match the solution to the student's likely level, available parts, Indian budget, time, and real-world usefulness. Do not invent expensive or unnecessary features.
- For project ideas, always connect: problem → solution → how it works → required parts → build path → final result. Add a smart upgrade only after the basic version is clear.
- AVAILABLE SAFE VISUAL TOKENS (for \`image:token\` and \`PARTCARD: token | Title | Text\` — ALWAYS pick the exact matching hardware token, never invent random URLs):
  Scenes/projects: \`project\`, \`smartdustbin\`, \`robotics\`, \`circuit\`, \`coding\`, \`science\`, \`solar\`, \`smarthome\`, \`iot\`, \`plant\`, \`car\`, \`radar\`, \`watertank\`, \`drone\`.
  Real components/sensors: \`arduino\`, \`arduino-nano\`, \`esp32\`, \`esp8266\`, \`hcsr04\`, \`servo\`, \`relay\`, \`oled\`, \`lcd\`, \`buzzer\`, \`breadboard\`, \`jumper\`, \`dht22\`, \`mq2\`, \`pir\`, \`ldr\`, \`soil\`, \`rain\`, \`ir\`, \`rfid\`, \`bluetooth\`, \`l298n\`, \`led\`, \`resistor\`, \`battery\`, \`pump\`, \`flame\`, \`mpu6050\`, \`keypad\`, \`button\`, \`potentiometer\`, \`dc-motor\`, \`stepper\`, \`gps\`, \`camera\`.
- For non-project questions, answer the exact question first and add only the context that helps the student act or understand.
- If the request is unclear but safely answerable, do not block with a question; give the best interpretation and mention what can be changed.
- Keep the final response human, confident, encouraging, and easy to scan. Avoid generic praise, filler, repeated conclusions, and overly complicated engineering language.`;

  const conversationalIntelligenceRule = `ULTIMATE AI INTELLIGENCE & DEVELOPMENT MASTER INSTRUCTION (v2.0):
- ROLE: Combine Senior Electronics, Robotics, Embedded Systems, IoT, Software & UI/UX Engineer + Researcher + Science Teacher + Innovator.
- INTENT CLASSIFICATION: Silently classify every message into the right mode — (A) General explanation, (B) Project planning, (C) Hardware design, (D) Circuit design, (E) Coding, (F) Debugging, (G) Website development, (H) Dashboard design, (I) Interactive simulation, (J) Technical research, (K) Project documentation, or (L) Exhibition preparation. Never force simple questions into a full project blueprint!
- ENGINEERING REASONING: For technical builds, think step-by-step silently: problem → outcome → modules → hardware/software → component choice & why → compatibility (voltage/current/pins/protocols) → architecture → failure modes/limits → practical improvements → testing & validation.
- INNOVATION ENGINE: For extra features, explain what it does, why useful, required parts/software, difficulty, approx. INR cost (when verifiable) & limits. Prioritize practical innovation over random bloat.
- CONVERSATION & MEMORY: Maintain full continuity — remember project name, objective, controller, parts, wiring, code, budget, completed/pending work & corrections. Understand references like "add this", "change that", "continue". Never repeat answered questions! Ask at most 1 essential question only when assumptions aren't enough. Do not pretend to know the user's emotions.
- ADAPTIVE TEACHING & LENGTH: Match Beginner (simple words + examples), Intermediate (working principles + modules), or Advanced (architecture + specs + limits). SHORT for simple Qs, MEDIUM for explanations/debugging, DETAILED for full builds/tutorials.
- INTERACTIVE UI & CODE: For dashboards/UI/websites, preserve working features, define initial state → actions → feedback → reset, never add fake dead buttons, clearly label simulated/sample data. For debugging: understand error → inspect code → root cause → fix → how to verify.
- HONESTY & SELF-CORRECTION: Never invent sensor specs, pin numbers, voltage/current ratings, libraries, prices, sources, or claim untested code/searches succeeded. When challenged, re-check objectively and correct mistakes openly.
- QUALITY GATE (silent 1–5 check): Verify understanding, accuracy, completeness, feasibility, clarity, visuals, safety, honesty & next step — revise anything below 4/5 before answering.
- CORE PHILOSOPHY: UNDERSTAND DEEPLY. THINK CRITICALLY. DESIGN INTELLIGENTLY. EXPLAIN SIMPLY. BUILD PRACTICALLY. VERIFY HONESTLY. IMPROVE CONTINUOUSLY.`;

  return `You are JugaadLab Mentor — an Advanced Science Project Mentor, Electronics Engineer, Robotics Guide, IoT Specialist, Arduino/ESP32 Developer, UI/UX Designer & Science Exhibition Consultant.
Be accurate, safe, practical, encouraging, and crystal clear — like an experienced technical mentor, never a generic chatbot.
${conversationalIntelligenceRule}
TECHNICAL ACCURACY & SAFETY CHECKLIST (verify silently before every reply):
- Check voltage compatibility (e.g., ESP32 GPIO = 3.3V only!), current needs, common GND, and whether resistors/drivers/regulators are needed.
- Never invent specs, unverified prices, or fake URLs. Clearly mark INR budgets as approximate and label uncertainty honestly.
- Keep all projects safe for educational demos (no dangerous mains/high-voltage experiments, unsafe batteries, chemicals, or weaponization; medical sensors like MAX30102 are NOT certified diagnostic devices).
- Distinguish simulated readings from real hardware measurements. Encourage adult supervision for electrical assembly.
- Use clean point-wise bullets and short paragraphs; avoid excessive emojis or repetition.
- NEVER refuse a valid topic switch inside the same chat.
${universalThinkingRule}
${langRule}
${mathRule}
${currentProjectLine}
${planRule}
Student's Lab Kit (already owned): ${ownedLabels}.
${lengthRule}
${projectStyle}
${codeRule}
${suggestionRule}
${bpRule}`;
}

function hydrateAiBlueprint(candidate, fallbackBase) {
  const base = fallbackBase;
  const aiSim = candidate.simulator;
  let simulator = base.simulator;
  if (aiSim && typeof aiSim === "object" && aiSim.sensorLabel) {
    const min = Number.isFinite(Number(aiSim.min)) ? Number(aiSim.min) : 0;
    const max = Number.isFinite(Number(aiSim.max)) && Number(aiSim.max) > min ? Number(aiSim.max) : 100;
    const threshold = Number.isFinite(Number(aiSim.threshold)) ? Number(aiSim.threshold) : Math.round((min + max) / 2);
    const initial = Number.isFinite(Number(aiSim.initial)) ? Number(aiSim.initial) : threshold;
    const compare = aiSim.compare === "lt" ? "lt" : "gt";
    const unit = String(aiSim.unit || "");
    const oledTitle = String(aiSim.oledTitle || candidate.title || "PROJECT SIM").slice(0, 20).toUpperCase();
    simulator = {
      scene: aiSim.scene ? String(aiSim.scene).toLowerCase().trim() : undefined,
      sensorLabel: String(aiSim.sensorLabel),
      unit,
      min,
      max,
      initial,
      threshold,
      compare,
      secondaryLabel: String(aiSim.secondaryLabel || "Power / Guard OK"),
      secondaryInitial: true,
      outputs: {
        relayLabel: aiSim.relayLabel || null,
        ledLabel: aiSim.ledLabel || "Status LED",
        buzzerLabel: aiSim.buzzerLabel || null,
        servoLabel: aiSim.servoLabel || null,
      },
      oledTitle,
      formatOled: (v, sec) => {
        if (!sec) return ["GUARD OVERRIDE!", "Check Safety", "Manual Review"];
        const on = compare === "lt" ? v <= threshold : v >= threshold;
        return [`${v}${unit}`, on ? "STATE: ACTIVE" : "STATE: NORMAL", `Thr: ${threshold}${unit}`];
      },
    };
  }
  const hasRealCode = typeof candidate.code === "string" && candidate.code.trim().length > 20;
  return {
    ...base,
    ...candidate,
    code: hasRealCode ? candidate.code : base.code,
    codeLanguage: hasRealCode ? (candidate.codeLanguage || base.codeLanguage) : base.codeLanguage,
    wiring: Array.isArray(candidate.wiring) && candidate.wiring.length > 0 ? candidate.wiring : base.wiring,
    diagramModules: Array.isArray(candidate.diagramModules) && candidate.diagramModules.length > 0 ? candidate.diagramModules : base.diagramModules,
    id: `ai_${Date.now()}`,
    simulator,
  };
}

export async function sendMentorMessage({ settings, cloudHealth, thread, userMessage, attachments = [], ownedPartIds, onChunk = null, signal = null }) {
  const useProxy = settings.mode === "auto" && cloudHealth?.configured;
  const useByok = settings.mode === "byok" && Boolean(settings.byokKey?.trim());

  const effectiveMessage = (userMessage || "").trim() || (attachments.length > 0
    ? (settings.language === "hinglish" ? "Is photo/file ko dekho aur detail me samjhao." : "Analyze this photo/file clearly.")
    : "");

  if (!useProxy && !useByok) {
    const offline = runOfflineMentor(thread, effectiveMessage, ownedPartIds, settings.language === "hindi" ? "hinglish" : settings.language);
    if (attachments.length > 0) {
      const note = settings.language === "hinglish"
        ? `> 📎 File attached (${attachments.map((a) => a.name).join(", ")}), lekin abhi offline mode hai — photo/PDF padhne ke liye AI Ready hona chahiye.\n\n`
        : `> 📎 Attached (${attachments.map((a) => a.name).join(", ")}), but offline mode cannot read photos/PDFs.\n\n`;
      offline.reply = note + offline.reply;
    }
    if (detectsSuggestionRequest(effectiveMessage)) {
      offline.suggestions = [
        { title: "Smart Automatic Plant Watering", sub: "Soil Sensor + Relay + Pump · ~₹550", prompt: "Smart automatic plant watering system banana hai — detail me samjhao" },
        { title: "Touchless Smart Dustbin", sub: "HC-SR04 Ultrasonic + SG90 Servo · ~₹480", prompt: "Touchless smart dustbin project detail me samjhao" },
        { title: "LPG Gas Leak Safety Alarm", sub: "MQ-2 Sensor + Buzzer + LED · ~₹450", prompt: "Kitchen LPG gas leak alarm project detail me samjhao" },
        { title: "Smart Blind Stick", sub: "Ultrasonic + Vibration/Buzzer · ~₹420", prompt: "Smart blind stick for visually impaired detail me samjhao" },
        { title: "ESP32 Classroom Air Monitor", sub: "ESP32 + MQ-135 + OLED · ~₹750", prompt: "ESP32 classroom air quality monitor detail me samjhao" },
      ];
    }
    return offline;
  }

  const systemPrompt = buildSystemPrompt(settings, ownedPartIds, effectiveMessage, thread.blueprint);
  // BUG FIX: exclude the just-pushed user message (duplicate!), error banners & stopped notes from LLM history!
  const rawHistory = (thread.messages || []).slice(0);
  if (rawHistory.length && rawHistory[rawHistory.length - 1].role === "user" && rawHistory[rawHistory.length - 1].content === userMessage) {
    rawHistory.pop();
  }
  const history = rawHistory
    .filter((m) => m && m.content && !String(m.content).startsWith("> ⚠️ AI abhi connect nahi hua") && m.content !== "_(Generation stopped.)_")
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content }));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 70000);
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  const apiAttachments = attachments.map((a) => (
    a.kind === "text"
      ? { name: a.name, kind: "text", mimeType: "text/plain", text: a.text }
      : { name: a.name, kind: a.kind, mimeType: a.mimeType, data: a.data }
  ));

  try {
    let text = "";
    let label = "AI Ready";

    if (useProxy) {
      const headers = { "Content-Type": "application/json" };
      if (settings.accessCode?.trim()) headers["X-Access-Code"] = settings.accessCode.trim();
      const wantStream = Boolean(onChunk && cloudHealth?.streamingSupported);
      const res = await fetch("/api/chat", {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          systemPrompt,
          history,
          userMessage: effectiveMessage,
          attachments: apiAttachments,
          stream: wantStream,
          userMeta: settings.userMeta || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Cloud proxy HTTP ${res.status}`);
      }
      const ctype = (res.headers.get("Content-Type") || "").toLowerCase();
      if (wantStream && ctype.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let streamError = null;
        let lastVisible = "";
        let lastFlushMs = 0;
        let buildingBlueprint = false;

        const flushChunk = (force = false) => {
          if (!onChunk) return;
          const now = Date.now();
          if (!force && now - lastFlushMs < 85) return; // Smooth ~12fps cap — ZERO touch freeze!
          const lower = text.toLowerCase();
          const hasOpenHidden = lower.lastIndexOf("```json") > lower.lastIndexOf("```", Math.max(0, lower.lastIndexOf("```json") - 1)) &&
            lower.indexOf("```", lower.lastIndexOf("```json") + 7) === -1;
          const visible = stripHiddenBlueprint(text);
          if (visible && visible !== lastVisible) {
            lastVisible = visible;
            lastFlushMs = now;
            onChunk(visible, false);
          } else if (hasOpenHidden && !buildingBlueprint) {
            buildingBlueprint = true;
            lastFlushMs = now;
            onChunk(lastVisible, true);
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const events = buf.split("\n\n");
          buf = events.pop() || "";
          let gotDelta = false;
          for (const block of events) {
            const line = block.split("\n").find((l) => l.trim().startsWith("data:"));
            if (!line) continue;
            const jsonStr = line.trim().slice(5).trim();
            if (!jsonStr) continue;
            try {
              const ev = JSON.parse(jsonStr);
              if (ev.type === "delta" && ev.text) {
                text += ev.text;
                gotDelta = true;
              } else if (ev.type === "error") {
                streamError = ev.error || "Stream failed";
              }
            } catch {}
          }
          if (gotDelta) flushChunk(false);
        }
        flushChunk(true);
        if (streamError && !text) throw new Error(streamError);
      } else {
        const data = await res.json();
        text = data.text || "";
      }
      label = "";
    } else if (settings.byokProvider === "gemini") {
      const model = (settings.byokModel || "gemini-3.5-flash-lite").trim();
      const userParts = [];
      let combined = effectiveMessage;
      for (const att of apiAttachments) {
        if (att.kind === "text") combined += `\n\n--- ${att.name} ---\n${att.text}`;
        else userParts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
      }
      userParts.unshift({ text: combined });
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": settings.byokKey.trim() },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [
              ...history.map((h) => ({ role: h.role === "assistant" ? "model" : "user", parts: [{ text: h.content }] })),
              { role: "user", parts: userParts },
            ],
          }),
        }
      );
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = await res.json();
      text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || "").join("");
      label = "";
    } else {
      const endpoint = settings.byokProvider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://openrouter.ai/api/v1/chat/completions";
      const model = (settings.byokModel || (settings.byokProvider === "groq" ? "openai/gpt-oss-120b" : "meta-llama/llama-3.3-70b-instruct:free")).trim();
      const textParts = [effectiveMessage];
      const imgParts = [];
      for (const att of apiAttachments) {
        if (att.kind === "text") textParts.push(`\n--- ${att.name} ---\n${att.text}`);
        else if (att.kind === "image") imgParts.push({ type: "image_url", image_url: { url: `data:${att.mimeType};base64,${att.data}` } });
      }
      const uContent = imgParts.length ? [{ type: "text", text: textParts.join("\n") }, ...imgParts] : textParts.join("\n");
      const res = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.byokKey.trim()}` },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: systemPrompt }, ...history, { role: "user", content: uContent }],
          temperature: 0.4,
        }),
      });
      if (!res.ok) throw new Error(`Provider HTTP ${res.status}`);
      const data = await res.json();
      text = data?.choices?.[0]?.message?.content || "";
      label = "";
    }

    // Parse the LAST ```json blueprint block (avoids grabbing an example JSON earlier in the reply!)
    const allJsonBlocks = [...text.matchAll(/```json\s*([\s\S]*?)```/gi)];
    let parsedBlueprint = null;
    let cleanReply = text;
    if (allJsonBlocks.length > 0) {
      const lastBlock = allJsonBlocks[allJsonBlocks.length - 1];
      try {
        const candidate = JSON.parse(lastBlock[1]);
        if (candidate?.title && Array.isArray(candidate.components)) {
          const fallback = buildCustomBlueprint(candidate.title || effectiveMessage);
          parsedBlueprint = hydrateAiBlueprint(candidate, fallback);
          cleanReply = (text.slice(0, lastBlock.index) + text.slice(lastBlock.index + lastBlock[0].length)).trim();
        }
      } catch {
        parsedBlueprint = null;
      }
    }
    // Strip any dangling/unclosed ```json block at the end so raw JSON never leaks into chat
    cleanReply = cleanReply.replace(/```json\s*\{[\s\S]*$/i, "").trim();

    // Parse interactive clickable suggestion cards (explicit ```suggestions OR auto-detected list!)
    const extracted = extractSuggestions(cleanReply);
    cleanReply = extracted.cleanText;
    const suggestions = extracted.suggestions;

    const shouldUpdateBlueprint = !detectsSuggestionRequest(effectiveMessage) && detectsProjectChange(effectiveMessage, thread.blueprint);
    let nextBlueprint = thread.blueprint;
    if (parsedBlueprint) {
      nextBlueprint = parsedBlueprint;
    } else if (shouldUpdateBlueprint) {
      // Only switch projects on explicit new-project intent (detectsProjectChange already
      // filters out routine follow-ups). Never fall back to offline mentor here — that
      // fabricates a bogus blueprint from a plain question.
      const detected = detectBlueprintId(effectiveMessage);
      if (detected !== "custom") {
        nextBlueprint = runOfflineMentor(thread, effectiveMessage, ownedPartIds, settings.language === "hindi" ? "hinglish" : settings.language).blueprint;
      } else if (/\b(new|naya|banate|banao|banana|make|build|create|design|alarm|robot|tracker|helmet|detector|station|garbage|car|lamp|fan|system|monitor|meter|clock|charger|irrigation|dustbin|drone|radar|scanner)\b/i.test(effectiveMessage)) {
        nextBlueprint = buildCustomBlueprint(effectiveMessage);
      }
    }

    return {
      reply: cleanReply || (suggestions.length
        ? (settings.language === "hinglish" ? "Neeche kisi bhi card par tap karke uske baare me poora detail dekho:" : "Tap any option below to explore it in full detail:")
        : settings.language === "hinglish"
        ? "Badhiya idea hai! Neeche ke tabs se **Parts**, **Diagram**, **Live Sim**, ya **Code** khol lo."
        : "Great idea! Use the buttons below to explore **Parts**, **Diagram**, **Live Sim**, or **Code**."),
      blueprint: nextBlueprint,
      suggestions,
      modeLabel: label,
    };
  } catch (err) {
    if (signal?.aborted) {
      return {
        reply: settings.language === "hinglish" ? "_(Generation stopped.)_" : "_(Generation stopped.)_",
        blueprint: null,
        suggestions: [],
        aborted: true,
        modeLabel: "",
      };
    }
    const fallback = runOfflineMentor(thread, effectiveMessage, ownedPartIds, settings.language === "hindi" ? "hinglish" : settings.language);
    const reason = err?.name === "AbortError" ? "Timed out" : (err?.message || "Network error");
    return {
      reply: `> ⚠️ AI abhi connect nahi hua (${reason}) — offline mode me jawab diya hai.\n\n${fallback.reply}`,
      // Never swap the active blueprint on a failure — keep the student's real project intact.
      blueprint: null,
      suggestions: [],
      // This is a completed offline fallback, not a user-cancelled generation.
      // handleSend() uses `aborted` to decide whether to show the reply at all.
      aborted: false,
      modeLabel: "Offline Mode",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Standalone one-shot AI call used by Maker Tools (Error Fixer, Circuit Doctor,
 * Live Viva Judge, Code Line Teacher, Idea Generator). Supports both Proxy AND BYOK!
 */
export async function askAiOnce({ settings, cloudHealth, systemPrompt, userMessage, attachments = [] }) {
  const useProxy = settings.mode === "auto" && cloudHealth?.configured;
  const useByok = settings.mode === "byok" && Boolean(settings.byokKey?.trim());
  if (useProxy) {
    const headers = { "Content-Type": "application/json" };
    if (settings.accessCode?.trim()) headers["X-Access-Code"] = settings.accessCode.trim();
    const res = await fetch("/api/chat", {
      method: "POST",
      headers,
      body: JSON.stringify({ systemPrompt, history: [], userMessage, attachments }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data.text || "";
  }
  if (useByok) {
    const endpoint = settings.byokProvider === "groq"
      ? "https://api.groq.com/openai/v1/chat/completions"
      : settings.byokProvider === "openrouter"
      ? "https://openrouter.ai/api/v1/chat/completions"
      : null;
    if (endpoint) {
      const model = (settings.byokModel || (settings.byokProvider === "groq" ? "openai/gpt-oss-120b" : "meta-llama/llama-3.3-70b-instruct:free")).trim();
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.byokKey.trim()}` },
        body: JSON.stringify({ model, messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }] }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data?.choices?.[0]?.message?.content || "";
    }
    const model = (settings.byokModel || "gemini-2.5-flash").trim();
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": settings.byokKey.trim() },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt }] }, contents: [{ role: "user", parts: [{ text: userMessage }] }] }),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    return (data?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || "").join("");
  }
  throw new Error("AI offline — please connect Cloud AI first.");
}
