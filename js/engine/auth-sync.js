/**
 * JugaadLab Studio — Google (Gmail) Auth & Cloud History Sync Client
 * Gracefully degrades when GOOGLE_CLIENT_ID / SESSION_SECRET / USER_DATA KV
 * have not been added by the owner in Cloudflare yet.
 */

let gsiLoadPromise = null;

function loadGoogleScript() {
  if (typeof window === "undefined") return Promise.reject(new Error("No browser"));
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gsiLoadPromise) return gsiLoadPromise;
  gsiLoadPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gsiLoadPromise = null;
      reject(new Error("Could not load Google Sign-In"));
    };
    document.head.appendChild(s);
  });
  return gsiLoadPromise;
}

export async function fetchAuthState() {
  if (typeof window === "undefined" || !/^https?:$/i.test(window.location.protocol)) {
    return { authenticated: false, user: null, authConfigured: false, syncConfigured: false };
  }
  try {
    const res = await fetch("/api/auth/me", { method: "GET", credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return { authenticated: false, user: null, authConfigured: false, syncConfigured: false };
    return await res.json();
  } catch {
    return { authenticated: false, user: null, authConfigured: false, syncConfigured: false };
  }
}

export async function signInWithGoogleCredential(credential) {
  let visitorId = "";
  try { visitorId = localStorage.getItem("jl_vid") || ""; } catch {}
  const res = await fetch("/api/auth/google", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credential, visitorId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Login failed (${res.status})`);
  return data.user;
}

export async function signOutGoogle() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
}

export async function renderGoogleButton(containerEl, clientId, onCredential) {
  if (!containerEl || !clientId) return false;
  try {
    await loadGoogleScript();
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (resp) => {
        if (resp?.credential) onCredential(resp.credential);
      },
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    containerEl.innerHTML = "";
    window.google.accounts.id.renderButton(containerEl, {
      theme: document.documentElement.getAttribute("data-theme") === "dark" ? "filled_black" : "outline",
      size: "medium",
      shape: "pill",
      text: "signin_with",
      width: 240,
    });
    return true;
  } catch {
    return false;
  }
}

export async function pullCloudData() {
  const res = await fetch("/api/sync", { method: "GET", credentials: "same-origin", cache: "no-store" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Sync pull failed (${res.status})`);
  }
  const json = await res.json();
  return json?.data || null;
}

export async function pushCloudData({ threads, ownedPartIds, prefs }) {
  const slimThreads = (threads || []).map((t) => ({
    ...t,
    messages: (t.messages || []).map((m) =>
      m.attachments
        ? { ...m, attachments: m.attachments.map(({ name, kind, size }) => ({ name, kind, size })) }
        : m
    ),
  }));
  const res = await fetch("/api/sync", {
    method: "PUT",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ threads: slimThreads, ownedPartIds, prefs }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Sync push failed (${res.status})`);
  return data;
}

/**
 * Safely merges local and cloud project threads by id (most recently updated wins).
 * Never silently discards a student's offline project!
 */
export function mergeThreads(localThreads = [], cloudThreads = []) {
  const byId = new Map();
  for (const t of cloudThreads) {
    if (t?.id) byId.set(t.id, t);
  }
  for (const t of localThreads) {
    if (!t?.id) continue;
    const isEmptyStarter = (t.messages || []).length === 0 && t.title === "New Project Idea";
    const existing = byId.get(t.id);
    if (!existing) {
      if (!isEmptyStarter || byId.size === 0) byId.set(t.id, t);
    } else if ((t.updatedAt || 0) >= (existing.updatedAt || 0)) {
      byId.set(t.id, t);
    }
  }
  return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
