/**
 * Cloudflare Worker entrypoint with Static Assets.
 * Reuses the exact same handlers from functions/api/* so both
 * Cloudflare Workers Builds (`npx wrangler deploy`) and Pages work cleanly.
 */

import { onRequestGet as healthGet, onRequestOptions as healthOptions } from "./functions/api/health.js";
import { onRequestPost as chatPost, onRequestOptions as chatOptions } from "./functions/api/chat.js";
import { onRequestPost as feedbackPost, onRequestOptions as feedbackOptions } from "./functions/api/feedback.js";
import {
  onRequestGoogleLogin,
  onRequestMe,
  onRequestLogout,
  onRequestOptions as authOptions,
} from "./functions/api/auth.js";
import {
  onRequestGet as syncGet,
  onRequestPut as syncPut,
  onRequestOptions as syncOptions,
} from "./functions/api/sync.js";
import { onRequestCommunity } from "./functions/api/community.js";
import { onRequestAdmin } from "./functions/api/admin.js";

function methodNotAllowed() {
  return new Response(JSON.stringify({ error: "Method not allowed" }), {
    status: 405,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const context = { request, env, ctx };

    if (url.pathname === "/api/health") {
      if (request.method === "OPTIONS") return healthOptions(context);
      if (request.method === "GET") return healthGet(context);
      return methodNotAllowed();
    }

    if (url.pathname === "/api/chat") {
      if (request.method === "OPTIONS") return chatOptions(context);
      if (request.method === "POST") return chatPost(context);
      return methodNotAllowed();
    }

    if (url.pathname === "/api/feedback") {
      if (request.method === "OPTIONS") return feedbackOptions(context);
      if (request.method === "POST") return feedbackPost(context);
      return methodNotAllowed();
    }

    if (url.pathname === "/api/auth/google") {
      if (request.method === "OPTIONS") return authOptions(context);
      if (request.method === "POST") return onRequestGoogleLogin(context);
      return methodNotAllowed();
    }

    if (url.pathname === "/api/auth/me") {
      if (request.method === "OPTIONS") return authOptions(context);
      if (request.method === "GET") return onRequestMe(context);
      return methodNotAllowed();
    }

    if (url.pathname === "/api/auth/logout") {
      if (request.method === "OPTIONS") return authOptions(context);
      if (request.method === "POST") return onRequestLogout(context);
      return methodNotAllowed();
    }

    if (url.pathname === "/api/sync") {
      if (request.method === "OPTIONS") return syncOptions(context);
      if (request.method === "GET") return syncGet(context);
      if (request.method === "PUT") return syncPut(context);
      return methodNotAllowed();
    }

    if (url.pathname.startsWith("/api/community/")) {
      return onRequestCommunity(context);
    }

    if (url.pathname.startsWith("/api/admin/")) {
      return onRequestAdmin(context);
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
};
