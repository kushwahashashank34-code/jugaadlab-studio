/**
 * Cloudflare Pages Function: POST /api/chat
 * Secure server-side multi-provider AI proxy so students NEVER need to paste an API key.
 *
 * Features:
 * - Zero secrets exposed to client (keys live strictly in Cloudflare Env Variables).
 * - Automatic failover: Groq -> Gemini -> OpenRouter -> OpenAI.
 * - Gemini uses `x-goog-api-key` header (never leaks key in URL query string).
 * - Per-isolate sliding-window rate limiter + optional ACCESS_CODE protection.
 * - Origin allowlist (ALLOWED_ORIGINS) to prevent quota theft from foreign sites.
 * - Strict payload validation & message length clamping.
 */

import { buildCorsHeaders } from "./health.js";
import { logSearchQuery, getAdminConfig, isEntityBanned, recordAiHealth } from "./admin.js";
import { getSessionUser } from "./auth.js";

// Lightweight per-isolate rate limiter (burst + daily bucket).
// For multi-region strict quotas, bind Cloudflare KV or Turnstile.
const rateBuckets = new Map();
const MAX_HISTORY_MESSAGES = 24;
const MAX_MESSAGE_CHARS = 10000;
const MAX_SYSTEM_CHARS = 16000;
const MAX_ATTACHMENTS = 4;
const MAX_ATTACHMENT_B64_CHARS = 5200000; // ~3.8 MB raw file
const MAX_TEXT_ATTACHMENT_CHARS = 16000;
const UPSTREAM_TIMEOUT_MS = 55000;
const ALLOWED_BINARY_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
]);

function sanitizeAttachments(raw) {
  if (!Array.isArray(raw)) return [];
  const clean = [];
  for (const item of raw.slice(0, MAX_ATTACHMENTS)) {
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "file").replace(/[^\w.\- ()]/g, "_").slice(0, 80);
    const kind = item.kind;
    if (kind === "text" && typeof item.text === "string" && item.text.trim()) {
      clean.push({ name, kind: "text", mimeType: "text/plain", text: item.text.slice(0, MAX_TEXT_ATTACHMENT_CHARS) });
    } else if ((kind === "image" || kind === "pdf") && typeof item.data === "string") {
      const mimeType = String(item.mimeType || "").toLowerCase();
      if (!ALLOWED_BINARY_MIMES.has(mimeType)) continue;
      if (item.data.length === 0 || item.data.length > MAX_ATTACHMENT_B64_CHARS) continue;
      clean.push({ name, kind, mimeType, data: item.data });
    }
  }
  return clean;
}

function checkRateLimit(ip, env) {
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute burst
  const burstLimit = Number(env.BURST_LIMIT_PER_MIN || 12);
  const dayMs = 24 * 60 * 60 * 1000;
  const dayLimit = Number(env.DAILY_LIMIT_PER_IP || 60);

  let entry = rateBuckets.get(ip);
  if (!entry) {
    entry = { hits: [], dayStart: now, dayCount: 0 };
    rateBuckets.set(ip, entry);
  }
  if (now - entry.dayStart > dayMs) {
    entry.dayStart = now;
    entry.dayCount = 0;
  }
  entry.hits = entry.hits.filter((ts) => now - ts < windowMs);

  // Periodic cleanup to avoid unbounded memory growth
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets) {
      if (now - v.dayStart > dayMs) rateBuckets.delete(k);
    }
  }

  if (entry.hits.length >= burstLimit) {
    return { ok: false, reason: "Too many messages per minute. Please wait a few seconds.", code: "RATE_LIMIT_BURST" };
  }
  if (entry.dayCount >= dayLimit) {
    return { ok: false, reason: "Daily free quota reached for this IP. Try again tomorrow or switch to Built-in Engineer.", code: "RATE_LIMIT_DAILY" };
  }
  entry.hits.push(now);
  entry.dayCount += 1;
  return { ok: true, remainingToday: Math.max(0, dayLimit - entry.dayCount) };
}

function sanitizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-MAX_HISTORY_MESSAGES)
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }));
}

function sanitizeMeta(raw) {
  if (!raw || typeof raw !== "object") return {};
  return {
    userId: String(raw.userId || "").trim().slice(0, 64),
    visitorId: String(raw.visitorId || "").trim().slice(0, 64),
    name: String(raw.name || "Guest").trim().slice(0, 60),
    city: String(raw.city || "").trim().slice(0, 60),
    language: String(raw.language || "hinglish").trim().slice(0, 20),
    activeProject: String(raw.activeProject || "").trim().slice(0, 100),
  };
}

function getClientIp(request) {
  const cfIp = request.headers.get("CF-Connecting-IP");
  if (cfIp && cfIp.trim()) return cfIp.trim().slice(0, 64);
  const xff = request.headers.get("X-Forwarded-For") || "";
  const first = xff.split(",")[0].trim();
  return first ? first.slice(0, 64) : "local";
}

function readWithTimeout(reader, ms = 30000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Upstream stream stalled")), ms);
  });
  return Promise.race([reader.read(), timeout]).finally(() => clearTimeout(timer));
}

async function fetchWithTimeout(url, options, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function buildOpenAIMessages({ systemPrompt, history, userMessage, attachments = [] }) {
  const textParts = [userMessage || "Analyze the attached file simply."];
  const imageParts = [];
  for (const att of attachments) {
    if (att.kind === "text") {
      textParts.push(`\n--- Attached file: ${att.name} ---\n${att.text}`);
    } else if (att.kind === "image") {
      imageParts.push({
        type: "image_url",
        image_url: { url: `data:${att.mimeType};base64,${att.data}` },
      });
    } else if (att.kind === "pdf") {
      textParts.push(`\n[Note: PDF "${att.name}" was attached — switch to Gemini for full PDF reading.]`);
    }
  }
  const userContent = imageParts.length > 0
    ? [{ type: "text", text: textParts.join("\n") }, ...imageParts]
    : textParts.join("\n");
  return [
    ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
    ...history,
    { role: "user", content: userContent },
  ];
}

function buildGeminiBody({ systemPrompt, history, userMessage, attachments = [] }) {
  const userParts = [];
  let combinedText = userMessage || "Analyze the attached file simply.";
  for (const att of attachments) {
    if (att.kind === "text") {
      combinedText += `\n\n--- Attached file: ${att.name} ---\n${att.text}`;
    } else if (att.kind === "image" || att.kind === "pdf") {
      userParts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
    }
  }
  userParts.unshift({ text: combinedText });
  const contents = [
    ...history.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: userParts },
  ];
  const body = {
    contents,
    generationConfig: { temperature: 0.55, maxOutputTokens: 8192 },
  };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }
  return body;
}

async function callOpenAICompatible({ endpoint, apiKey, model, systemPrompt, history, userMessage, attachments = [], extraHeaders = {} }) {
  const messages = buildOpenAIMessages({ systemPrompt, history, userMessage, attachments });
  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.55,
      max_tokens: 8192,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || "";
  if (!text) throw new Error("Empty model response");
  return { text, model };
}

async function streamOpenAICompatible({ endpoint, apiKey, model, systemPrompt, history, userMessage, attachments = [], extraHeaders = {}, onDelta }) {
  const messages = buildOpenAIMessages({ systemPrompt, history, userMessage, attachments });
  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.55,
      max_tokens: 8192,
      stream: true,
    }),
  });
  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let fullText = "";
  while (true) {
    const { value, done } = await readWithTimeout(reader, 30000);
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === "[DONE]") continue;
      try {
        const parsed = JSON.parse(dataStr);
        const delta = parsed?.choices?.[0]?.delta?.content || "";
        if (delta) {
          fullText += delta;
          onDelta(delta);
        }
      } catch {}
    }
  }
  if (!fullText) throw new Error("Empty streamed response");
  return { text: fullText, model };
}

async function callGemini({ apiKey, model, systemPrompt, history, userMessage, attachments = [] }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = buildGeminiBody({ systemPrompt, history, userMessage, attachments });
  // Security: send key in header instead of URL query string
  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  const text = (data?.candidates?.[0]?.content?.parts || [])
    .map((p) => p?.text || "")
    .join("")
    .trim();
  if (!text) throw new Error("Empty Gemini response");
  return { text, model };
}

async function streamGemini({ apiKey, model, systemPrompt, history, userMessage, attachments = [], onDelta }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const body = buildGeminiBody({ systemPrompt, history, userMessage, attachments });
  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let fullText = "";
  while (true) {
    const { value, done } = await readWithTimeout(reader, 30000);
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        const delta = (parsed?.candidates?.[0]?.content?.parts || [])
          .map((p) => p?.text || "")
          .join("");
        if (delta) {
          fullText += delta;
          onDelta(delta);
        }
      } catch {}
    }
  }
  if (!fullText) throw new Error("Empty streamed Gemini response");
  return { text: fullText, model };
}

function buildProviderChain(env) {
  const chain = [];
  if (env.GROQ_API_KEY && String(env.GROQ_API_KEY).trim().length > 5) {
    const apiKey = String(env.GROQ_API_KEY).trim();
    const model = String(env.GROQ_MODEL || "openai/gpt-oss-120b").trim();
    const endpoint = "https://api.groq.com/openai/v1/chat/completions";
    chain.push({
      name: "groq",
      run: (payload) => callOpenAICompatible({ ...payload, endpoint, apiKey, model }),
      stream: (payload, onDelta) => streamOpenAICompatible({ ...payload, endpoint, apiKey, model, onDelta }),
    });
  }
  if (env.GEMINI_API_KEY && String(env.GEMINI_API_KEY).trim().length > 5) {
    const apiKey = String(env.GEMINI_API_KEY).trim();
    const model = String(env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
    chain.push({
      name: "gemini",
      run: (payload) => callGemini({ ...payload, apiKey, model }),
      stream: (payload, onDelta) => streamGemini({ ...payload, apiKey, model, onDelta }),
    });
  }
  if (env.OPENROUTER_API_KEY && String(env.OPENROUTER_API_KEY).trim().length > 5) {
    const apiKey = String(env.OPENROUTER_API_KEY).trim();
    const model = String(env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free").trim();
    const endpoint = "https://openrouter.ai/api/v1/chat/completions";
    const extraHeaders = { "X-Title": "JugaadLab Studio" };
    chain.push({
      name: "openrouter",
      run: (payload) => callOpenAICompatible({ ...payload, endpoint, apiKey, model, extraHeaders }),
      stream: (payload, onDelta) => streamOpenAICompatible({ ...payload, endpoint, apiKey, model, extraHeaders, onDelta }),
    });
  }
  if (env.OPENAI_API_KEY && String(env.OPENAI_API_KEY).trim().length > 5) {
    const apiKey = String(env.OPENAI_API_KEY).trim();
    const model = String(env.OPENAI_MODEL || "gpt-4o-mini").trim();
    const endpoint = "https://api.openai.com/v1/chat/completions";
    chain.push({
      name: "openai",
      run: (payload) => callOpenAICompatible({ ...payload, endpoint, apiKey, model }),
      stream: (payload, onDelta) => streamOpenAICompatible({ ...payload, endpoint, apiKey, model, onDelta }),
    });
  }
  return chain;
}

export async function onRequestOptions(context) {
  const { headers } = buildCorsHeaders(context.request, context.env);
  return new Response(null, { status: 204, headers });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const { headers, allowed } = buildCorsHeaders(request, env);

  if (!allowed) {
    return new Response(
      JSON.stringify({ error: "Origin not allowed by server policy.", code: "FORBIDDEN_ORIGIN" }),
      { status: 403, headers }
    );
  }

  // Optional class/team PIN gate
  if (env.ACCESS_CODE && String(env.ACCESS_CODE).trim().length > 0) {
    const provided = request.headers.get("X-Access-Code") || "";
    if (provided.trim() !== String(env.ACCESS_CODE).trim()) {
      return new Response(
        JSON.stringify({ error: "Valid Lab Access Code required.", code: "ACCESS_CODE_REQUIRED" }),
        { status: 401, headers }
      );
    }
  }

  const chain = buildProviderChain(env);
  if (chain.length === 0) {
    return new Response(
      JSON.stringify({
        error: "Owner has not added GROQ_API_KEY or GEMINI_API_KEY in Cloudflare Pages Environment Variables yet. Using Built-in Engineering Engine instead.",
        code: "NO_SERVER_KEY",
      }),
      { status: 503, headers }
    );
  }

  const ip = getClientIp(request);
  const quota = checkRateLimit(ip, env);
  if (!quota.ok) {
    return new Response(
      JSON.stringify({ error: quota.reason, code: quota.code }),
      { status: 429, headers }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(
      JSON.stringify({ error: "Invalid JSON body.", code: "BAD_REQUEST" }),
      { status: 400, headers }
    );
  }

  const attachments = sanitizeAttachments(body?.attachments);
  const rawUserMessage = typeof body?.userMessage === "string" ? body.userMessage.trim().slice(0, MAX_MESSAGE_CHARS) : "";
  const userMessage = rawUserMessage || (attachments.length > 0 ? "Is file/photo ko dekho aur simple me samjhao." : "");
  if (!userMessage) {
    return new Response(
      JSON.stringify({ error: "userMessage is required.", code: "EMPTY_MESSAGE" }),
      { status: 400, headers }
    );
  }

  const systemPrompt = typeof body?.systemPrompt === "string" ? body.systemPrompt.slice(0, MAX_SYSTEM_CHARS) : "";
  const history = sanitizeHistory(body?.history);
  const meta = sanitizeMeta(body?.userMeta);
  const sessionUser = await getSessionUser(request, env).catch(() => null);
  const adminCfg = await getAdminConfig(env);
  if (adminCfg.features?.maintenanceMode) {
    return new Response(
      JSON.stringify({ error: "JugaadLab abhi short maintenance par hai — thodi der me wapas try karo!", code: "MAINTENANCE" }),
      { status: 503, headers }
    );
  }
  if (adminCfg.features?.aiChatEnabled === false) {
    return new Response(
      JSON.stringify({ error: "AI Chat temporarily paused hai admin dwara. Built-in Workbench tools use kar sakte ho!", code: "FEATURE_DISABLED" }),
      { status: 503, headers }
    );
  }
  if (isEntityBanned(adminCfg, [meta.visitorId, meta.userId, sessionUser?.email, sessionUser?.sub])) {
    return new Response(
      JSON.stringify({ error: "Account temporarily suspended for policy violation.", code: "BANNED" }),
      { status: 403, headers }
    );
  }
  const trackAi = (providerName, ok, latencyMs, errMsg = "") => {
    const task = recordAiHealth(env, { provider: providerName, ok, latencyMs, error: errMsg, projectTitle: meta.activeProject || "" });
    if (context?.ctx && typeof context.ctx.waitUntil === "function") context.ctx.waitUntil(task);
  };
  const logQuery = (providerName, modelName) => {
    const task = logSearchQuery(env, {
      userId: meta.userId,
      visitorId: meta.visitorId,
      userName: meta.name && meta.name !== "Guest" ? meta.name : (sessionUser?.name || "Guest"),
      city: meta.city,
      authUser: sessionUser,
      query: rawUserMessage || `[Attachment: ${attachments.map((a) => a.name).join(", ")}]`,
      provider: providerName,
      model: modelName,
      language: meta.language,
      hasAttachments: attachments.length > 0,
    });
    if (context?.ctx && typeof context.ctx.waitUntil === "function") {
      context.ctx.waitUntil(task);
    }
  };
  // Defensive dedup: never send the exact same user message twice back-to-back!
  if (history.length > 0 && history[history.length - 1].role === "user" && history[history.length - 1].content.trim() === userMessage) {
    history.pop();
  }
  const wantStream = Boolean(body?.stream);

  if (wantStream) {
    const encoder = new TextEncoder();
    const sseHeaders = {
      ...headers,
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    };
    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (obj) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        };
        const errors = [];
        for (const provider of chain) {
          let emittedAny = false;
          const tStart = Date.now();
          try {
            const result = await provider.stream(
              { systemPrompt, history, userMessage, attachments },
              (delta) => {
                emittedAny = true;
                sendEvent({ type: "delta", text: delta });
              }
            );
            sendEvent({
              type: "done",
              provider: provider.name,
              model: result.model,
              remainingToday: quota.remainingToday,
            });
            logQuery(provider.name, result.model);
            trackAi(provider.name, true, Date.now() - tStart);
            controller.close();
            return;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            errors.push(`${provider.name}: ${msg}`);
            trackAi(provider.name, false, Date.now() - tStart, msg);
            // If chunks were already streamed, stop cleanly rather than mixing two providers
            if (emittedAny) {
              sendEvent({ type: "error", error: "Stream interrupted.", details: errors.slice(0, 2) });
              controller.close();
              return;
            }
          }
        }
        sendEvent({
          type: "error",
          error: "All configured AI providers failed or timed out.",
          code: "UPSTREAM_FAILED",
          details: errors.slice(0, 3),
        });
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: sseHeaders });
  }

  const errors = [];
  for (const provider of chain) {
    const tStart = Date.now();
    try {
      const result = await provider.run({ systemPrompt, history, userMessage, attachments });
      logQuery(provider.name, result.model);
      trackAi(provider.name, true, Date.now() - tStart);
      const resHeaders = { ...headers };
      if (errors.length > 0) {
        resHeaders["X-JL-Provider-Warning"] = errors.map((e) => e.slice(0, 120)).join(" | ");
      }
      return new Response(
        JSON.stringify({
          text: result.text,
          provider: provider.name,
          model: result.model,
          remainingToday: quota.remainingToday,
          ...(errors.length > 0 ? { fallbackFrom: errors.map((e) => e.split(":")[0]) } : {}),
        }),
        { status: 200, headers: resHeaders }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${provider.name}: ${msg}`);
      trackAi(provider.name, false, Date.now() - tStart, msg);
    }
  }

  return new Response(
    JSON.stringify({
      error: "All configured AI providers failed or timed out.",
      code: "UPSTREAM_FAILED",
      details: errors.slice(0, 3),
    }),
    { status: 502, headers }
  );
}
