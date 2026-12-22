/**
 * JugaadLab Studio v2 — Truthful AI Proxy & Offline Client
 * Fixes v1's fake "green dot online" bug by actually probing GET /api/health!
 * Never stores BYOK API keys in URLs or forces students to paste keys.
 */

import { PARTS_CATALOG } from "../data/parts.js";
import { runOfflineMentor, buildCustomBlueprint } from "./matcher.js";

export async function probeCloudHealth() {
  // Skip probe when loaded from file:// or inline sandbox without origin
  if (typeof window === "undefined" || !/^https?:$/i.test(window.location.protocol)) {
    return { reachable: false, configured: false, providers: [], requiresAccessCode: false };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch("/api/health", { method: "GET", signal: controller.signal, cache: "no-store" });
    if (!res.ok) return { reachable: false, configured: false, providers: [], requiresAccessCode: false };
    const data = await res.json();
    return {
      reachable: true,
      configured: Boolean(data?.configured),
      providers: Array.isArray(data?.providers) ? data.providers : [],
      primaryProvider: data?.primaryProvider || null,
      requiresAccessCode: Boolean(data?.requiresAccessCode),
    };
  } catch {
    return { reachable: false, configured: false, providers: [], requiresAccessCode: false };
  } finally {
    clearTimeout(timer);
  }
}

function buildSystemPrompt(settings, ownedPartIds) {
  const ownedLabels = PARTS_CATALOG.filter((p) => ownedPartIds.includes(p.id)).map((p) => p.label).join(", ") || "None specified";
  const langRule = settings.language === "hinglish"
    ? "Reply in friendly, crystal-clear Hinglish (Hindi in Roman script + English tech terms)."
    : "Reply in crisp, encouraging English.";
  return `You are JugaadLab Senior Engineer v2 — an expert STEM, Arduino, ESP32, robotics, and web-engineering mentor for students.
${langRule}
Student's Lab Kit (already owned): ${ownedLabels}.
Always highlight missing parts, real safety warnings (3.3V vs 5V, Common GND, external motor power), non-blocking millis() code, and practical jugaad substitutes.
Keep answers concise, structured with markdown headings/bullets.
When designing a new project, append ONE fenced \`\`\`json block matching:
{"title":"","domain":"","mcu":"arduino-uno|esp32|software","logicVoltage":"5V|3.3V|N/A","difficulty":"","estimatedTime":"","projectBrief":"","components":[{"name":"","qty":"1","purpose":"","category":"core|addon","costInr":100,"voltage":"5V","currentMa":20}],"substitutes":[{"missingPart":"","useInstead":"","howToAdapt":""}],"safetyWarnings":[""],"diagramModules":[{"id":"","label":"","role":"input|mcu|output|power","voltage":"5V","pins":[""]}],"wiring":[{"from":"","fromPin":"","to":"","toPin":"","color":"red|black|blue|green|amber","note":""}],"codeLanguage":"cpp|javascript|python","code":"","setupSteps":[""],"optimizationTips":[""],"upgrades":[{"level":"","title":"","details":""}],"dataStorage":"","realLifeUses":[""],"vivaQA":[{"question":"","answer":""}]}`;
}

export async function sendMentorMessage({ settings, cloudHealth, thread, userMessage, ownedPartIds }) {
  const useProxy = settings.mode === "auto" && cloudHealth?.configured;
  const useByok = settings.mode === "byok" && Boolean(settings.byokKey?.trim());

  if (!useProxy && !useByok) {
    return runOfflineMentor(thread, userMessage, ownedPartIds, settings.language);
  }

  const systemPrompt = buildSystemPrompt(settings, ownedPartIds);
  const history = (thread.messages || []).slice(-8).map((m) => ({ role: m.role, content: m.content }));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 26000);

  try {
    let text = "";
    let label = "Cloud AI";

    if (useProxy) {
      const headers = { "Content-Type": "application/json" };
      if (settings.accessCode?.trim()) headers["X-Access-Code"] = settings.accessCode.trim();
      const res = await fetch("/api/chat", {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({ systemPrompt, history, userMessage }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Cloud proxy HTTP ${res.status}`);
      }
      const data = await res.json();
      text = data.text || "";
      label = `Cloud AI (${String(data.provider || "Edge").toUpperCase()})`;
    } else if (settings.byokProvider === "gemini") {
      const model = (settings.byokModel || "gemini-2.5-flash").trim();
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
              { role: "user", parts: [{ text: userMessage }] },
            ],
          }),
        }
      );
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = await res.json();
      text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || "").join("");
      label = "BYOK Gemini";
    } else {
      const endpoint = settings.byokProvider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://openrouter.ai/api/v1/chat/completions";
      const model = (settings.byokModel || (settings.byokProvider === "groq" ? "llama-3.3-70b-versatile" : "meta-llama/llama-3.3-70b-instruct:free")).trim();
      const res = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.byokKey.trim()}` },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: systemPrompt }, ...history, { role: "user", content: userMessage }],
          temperature: 0.45,
        }),
      });
      if (!res.ok) throw new Error(`Provider HTTP ${res.status}`);
      const data = await res.json();
      text = data?.choices?.[0]?.message?.content || "";
      label = `BYOK ${settings.byokProvider.toUpperCase()}`;
    }

    const jsonMatch = text.match(/```json\s*([\s\S]*?)```/i);
    let parsedBlueprint = null;
    let cleanReply = text;
    if (jsonMatch) {
      cleanReply = text.replace(jsonMatch[0], "").trim();
      try {
        const candidate = JSON.parse(jsonMatch[1]);
        if (candidate?.title && Array.isArray(candidate.components)) {
          const fallback = buildCustomBlueprint(userMessage);
          parsedBlueprint = { ...fallback, ...candidate, id: `ai_${Date.now()}` };
        }
      } catch {
        parsedBlueprint = null;
      }
    }

    const offlineSeed = runOfflineMentor(thread, userMessage, ownedPartIds, settings.language);
    return {
      reply: cleanReply || offlineSeed.reply,
      blueprint: parsedBlueprint || thread.blueprint || offlineSeed.blueprint,
      modeLabel: label,
    };
  } catch (err) {
    const fallback = runOfflineMentor(thread, userMessage, ownedPartIds, settings.language);
    const reason = err?.name === "AbortError" ? "Timed out" : (err?.message || "Network error");
    return {
      ...fallback,
      reply: `> ⚠️ Online AI unreachable (${reason}) — switched cleanly to Built-in Engineer.\n\n${fallback.reply}`,
      modeLabel: "Offline Fallback",
    };
  } finally {
    clearTimeout(timer);
  }
}
