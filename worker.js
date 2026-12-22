/**
 * Cloudflare Worker entrypoint with Static Assets.
 * Reuses the exact same handlers from functions/api/* so both
 * Cloudflare Workers Builds (`npx wrangler deploy`) and Pages work cleanly.
 */

import { onRequestGet as healthGet, onRequestOptions as healthOptions } from "./functions/api/health.js";
import { onRequestPost as chatPost, onRequestOptions as chatOptions } from "./functions/api/chat.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const context = { request, env, ctx };

    if (url.pathname === "/api/health") {
      if (request.method === "OPTIONS") return healthOptions(context);
      if (request.method === "GET") return healthGet(context);
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    if (url.pathname === "/api/chat") {
      if (request.method === "OPTIONS") return chatOptions(context);
      if (request.method === "POST") return chatPost(context);
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
};
