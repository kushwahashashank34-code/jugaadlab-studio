/**
 * Cloudflare Pages Functions catch-all router for nested /api/* endpoints.
 * Ensures /api/community/*, /api/admin/*, and /api/auth/* work seamlessly on
 * Cloudflare Pages (`jugaadlab.pages.dev`) identically to `worker.js`!
 * (Direct files health.js, chat.js, feedback.js, sync.js are matched automatically first.)
 */

import { onRequestCommunity } from "./community.js";
import { onRequestAdmin, onRequestAnalyticsPing, onRequestPublicConfig } from "./admin.js";
import {
  onRequestGoogleLogin,
  onRequestMe,
  onRequestLogout,
  onRequestOptions as authOptions,
} from "./auth.js";

function methodNotAllowed() {
  return new Response(JSON.stringify({ error: "Method not allowed" }), {
    status: 405,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  if (path.startsWith("/api/community/")) {
    return onRequestCommunity(context);
  }

  if (path.startsWith("/api/admin/")) {
    return onRequestAdmin(context);
  }

  if (path === "/api/analytics/ping") {
    return onRequestAnalyticsPing(context);
  }

  if (path === "/api/config") {
    return onRequestPublicConfig(context);
  }

  if (path === "/api/auth/google") {
    if (request.method === "OPTIONS") return authOptions(context);
    if (request.method === "POST") return onRequestGoogleLogin(context);
    return methodNotAllowed();
  }

  if (path === "/api/auth/me") {
    if (request.method === "OPTIONS") return authOptions(context);
    if (request.method === "GET") return onRequestMe(context);
    return methodNotAllowed();
  }

  if (path === "/api/auth/logout") {
    if (request.method === "OPTIONS") return authOptions(context);
    if (request.method === "POST") return onRequestLogout(context);
    return methodNotAllowed();
  }

  return new Response(JSON.stringify({ error: "API route not found" }), {
    status: 404,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
