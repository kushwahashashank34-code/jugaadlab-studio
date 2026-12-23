/**
 * JugaadLab Studio v2 — Truthful AI Proxy & Offline Client
 * Fixes v1's fake "green dot online" bug by actually probing GET /api/health!
 * Never stores BYOK API keys in URLs or forces students to paste keys.
 */

import { PARTS_CATALOG } from "../data/parts.js";
import { runOfflineMentor, buildCustomBlueprint, detectBlueprintId } from "./matcher.js";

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

export function stripHiddenBlueprint(rawText, hideCodeBlocks = false) {
  let out = String(rawText || "");
  out = out.replace(/```json\s*[\s\S]*?```/gi, "");
  out = out.replace(/```json[\s\S]*$/i, "");
  if (hideCodeBlocks) {
    out = out.replace(/```(?!json)[a-zA-Z0-9_+-]*\n[\s\S]{180,}?```/g, "");
  }
  return out.trim();
}

function detectsCodeRequest(text) {
  return /\b(code|coding|program|sketch|script|source\s*code|full\s*code|html|css|javascript|python|cpp|c\+\+)\b/i.test(String(text || ""));
}

function detectsProjectChange(text, currentBp) {
  if (!currentBp) return true;
  const q = String(text || "").trim();
  // Explicit new project intent
  if (/\b(new project|naya project|make a|build a|create a|banate hai|banana hai|banao|design a|idea:|project:)\b/i.test(q)) {
    return true;
  }
  const detected = detectBlueprintId(q);
  if (detected !== "custom" && detected !== currentBp.id) return true;
  return false;
}

function buildSystemPrompt(settings, ownedPartIds, userMessage, currentBp) {
  const ownedLabels = PARTS_CATALOG.filter((p) => ownedPartIds.includes(p.id)).map((p) => p.label).join(", ") || "None specified";
  const langRule = settings.language === "hinglish"
    ? "Reply in very simple, friendly Hinglish (Hindi in Roman script + easy English tech words). Talk like a helpful senior student."
    : "Reply in very simple, crisp, friendly English.";
  const wantsCode = detectsCodeRequest(userMessage);
  const needBlueprint = detectsProjectChange(userMessage, currentBp);

  const codeRule = wantsCode
    ? "The student explicitly asked for code. Provide ONE clean, well-commented, beginner-friendly code block (with brief 2-line explanation)."
    : "STRICT RULE: Do NOT put any source code block (no Arduino/C++/Python/JS code!) in your chat reply. Keep it short, easy, and non-overwhelming.";

  const lengthRule = wantsCode
    ? "Keep surrounding explanation short (3-4 short lines max)."
    : "STRICT LENGTH: Maximum 4 to 6 short lines or bullets (under 100 words total!). No long essays, no giant headings, no overwhelming walls of text. End with ONE short question asking what they want next (e.g., Wiring Diagram, Parts & ₹, or Code?).";

  const currentProjectLine = currentBp
    ? `Current project in workbench: "${currentBp.title}". If the student is still talking about this project, stay on THIS project — never switch to water pump or any unrelated project!`
    : "";

  const bpRule = needBlueprint
    ? `At the VERY END of your reply, append ONE hidden compact \`\`\`json blueprint block for THIS exact project (the app removes it from chat and uses it to update the Diagram, Live Sim, Parts, Safety, Code & Viva tabs):
{"title":"","domain":"","mcu":"arduino-uno|esp32|software","logicVoltage":"5V|3.3V|N/A","difficulty":"","estimatedTime":"","projectBrief":"","components":[{"name":"","qty":"1","purpose":"","category":"core|addon","costInr":100,"voltage":"5V","currentMa":20}],"substitutes":[{"missingPart":"","useInstead":"","howToAdapt":""}],"safetyWarnings":[""],"diagramModules":[{"id":"","label":"","role":"input|mcu|output|power","voltage":"5V","pins":[""]}],"wiring":[{"from":"","fromPin":"","to":"","toPin":"","color":"red|black|blue|green|amber","note":""}],"codeLanguage":"cpp|javascript|python","code":"","setupSteps":[""],"optimizationTips":[""],"upgrades":[{"level":"","title":"","details":""}],"dataStorage":"","realLifeUses":[""],"vivaQA":[{"question":"","answer":""}],"simulator":{"sensorLabel":"","unit":"","min":0,"max":100,"initial":40,"threshold":60,"compare":"gt|lt","secondaryLabel":"Power OK","oledTitle":"","relayLabel":"","ledLabel":"Status LED","buzzerLabel":"","servoLabel":""}}
Make sure every single component, wire, diagram module, code snippet, simulator slider, and viva Q&A strictly matches THIS exact project!`
    : "Do NOT include a ```json blueprint block on follow-up questions unless the student asks to switch to a different project.";

  return `You are JugaadLab Mentor — a calm, concise STEM & electronics helper for beginner students.
${langRule}
${currentProjectLine}
Student's Lab Kit (owned): ${ownedLabels}.
${lengthRule}
${codeRule}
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
        if (!sec) return ["STANDBY", "Guard OFF", "Outputs Safe"];
        const on = compare === "lt" ? v <= threshold : v >= threshold;
        return [`${v}${unit}`, on ? "STATE: ACTIVE" : "STATE: NORMAL", `Thr: ${threshold}${unit}`];
      },
    };
  }
  return {
    ...base,
    ...candidate,
    id: `ai_${Date.now()}`,
    simulator,
  };
}

export async function sendMentorMessage({ settings, cloudHealth, thread, userMessage, attachments = [], ownedPartIds, onChunk = null }) {
  const useProxy = settings.mode === "auto" && cloudHealth?.configured;
  const useByok = settings.mode === "byok" && Boolean(settings.byokKey?.trim());

  const effectiveMessage = (userMessage || "").trim() || (attachments.length > 0
    ? (settings.language === "hinglish" ? "Is photo/file ko dekho aur simple me samjhao." : "Analyze this photo/file simply.")
    : "");

  if (!useProxy && !useByok) {
    const offline = runOfflineMentor(thread, effectiveMessage, ownedPartIds, settings.language);
    if (attachments.length > 0) {
      const note = settings.language === "hinglish"
        ? `> 📎 File attached (${attachments.map((a) => a.name).join(", ")}), lekin abhi offline mode hai — photo/PDF padhne ke liye AI Ready hona chahiye.\n\n`
        : `> 📎 Attached (${attachments.map((a) => a.name).join(", ")}), but offline mode cannot read photos/PDFs.\n\n`;
      offline.reply = note + offline.reply;
    }
    return offline;
  }

  const systemPrompt = buildSystemPrompt(settings, ownedPartIds, effectiveMessage, thread.blueprint);
  const history = (thread.messages || []).slice(-6).map((m) => ({ role: m.role, content: m.content }));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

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
        const hideCode = !detectsCodeRequest(effectiveMessage);
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const events = buf.split("\n\n");
          buf = events.pop() || "";
          for (const block of events) {
            const line = block.split("\n").find((l) => l.trim().startsWith("data:"));
            if (!line) continue;
            const jsonStr = line.trim().slice(5).trim();
            if (!jsonStr) continue;
            try {
              const ev = JSON.parse(jsonStr);
              if (ev.type === "delta" && ev.text) {
                text += ev.text;
                if (onChunk) {
                  const visible = stripHiddenBlueprint(text, hideCode);
                  if (visible) onChunk(visible);
                }
              } else if (ev.type === "error") {
                streamError = ev.error || "Stream failed";
              }
            } catch {}
          }
        }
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
      const model = (settings.byokModel || (settings.byokProvider === "groq" ? "llama-3.3-70b-versatile" : "meta-llama/llama-3.3-70b-instruct:free")).trim();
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

    const jsonMatch = text.match(/```json\s*([\s\S]*?)```/i);
    let parsedBlueprint = null;
    let cleanReply = text;
    if (jsonMatch) {
      cleanReply = text.replace(jsonMatch[0], "").trim();
      try {
        const candidate = JSON.parse(jsonMatch[1]);
        if (candidate?.title && Array.isArray(candidate.components)) {
          const fallback = buildCustomBlueprint(candidate.title || userMessage);
          parsedBlueprint = hydrateAiBlueprint(candidate, fallback);
        }
      } catch {
        parsedBlueprint = null;
      }
    }
    // Strip any dangling/unclosed ```json block so raw JSON never leaks into chat
    cleanReply = cleanReply.replace(/```json[\s\S]*$/i, "").trim();

    // If user didn't ask for code, keep chat clean even if model added a huge block accidentally
    if (!detectsCodeRequest(effectiveMessage)) {
      cleanReply = cleanReply.replace(/```(?!json)[a-zA-Z0-9_+-]*\n[\s\S]{180,}?```/g, "").trim();
    }

    const shouldUpdateBlueprint = detectsProjectChange(effectiveMessage, thread.blueprint);
    let nextBlueprint = thread.blueprint;
    if (parsedBlueprint) {
      nextBlueprint = parsedBlueprint;
    } else if (shouldUpdateBlueprint && !thread.blueprint) {
      const detected = detectBlueprintId(effectiveMessage);
      nextBlueprint = detected !== "custom"
        ? runOfflineMentor(thread, effectiveMessage, ownedPartIds, settings.language).blueprint
        : buildCustomBlueprint(effectiveMessage);
    }

    return {
      reply: cleanReply || (settings.language === "hinglish"
        ? "Badhiya idea hai! Neeche ke tabs se **Parts**, **Diagram**, **Live Sim**, ya **Code** khol lo."
        : "Great idea! Use the buttons below to explore **Parts**, **Diagram**, **Live Sim**, or **Code**."),
      blueprint: nextBlueprint,
      modeLabel: label,
    };
  } catch (err) {
    const fallback = runOfflineMentor(thread, userMessage, ownedPartIds, settings.language);
    const reason = err?.name === "AbortError" ? "Timed out" : (err?.message || "Network error");
    return {
      ...fallback,
      reply: `> ⚠️ AI abhi connect nahi hua (${reason}) — offline mode me jawab diya hai.\n\n${fallback.reply}`,
      modeLabel: "Offline Mode",
    };
  } finally {
    clearTimeout(timer);
  }
}
