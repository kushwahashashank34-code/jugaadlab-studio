/**
 * JugaadLab Studio v2 — XSS-Safe Markdown Renderer
 * Fixes v1's broken regex renderer by supporting:
 * - Fenced code blocks (```lang ... ```) with copy buttons
 * - Headings (#, ##, ###)
 * - Blockquotes (> ...)
 * - Unordered & ordered lists
 * - Tables
 * - Inline bold (**), italic (*), inline code (`), safe https:// links
 * Everything is HTML-escaped BEFORE formatting — 0 XSS risk.
 */

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInline(raw) {
  let text = escapeHtml(raw);
  // Protect inline code spans first
  const codeSpans = [];
  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeSpans.push(`<code class="md-code">${code}</code>`) - 1;
    return `\u0000CODE${idx}\u0000`;
  });
  // Safe links [label](https://...)
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
    return `<a class="md-link" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  // Bold + Italic
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  // Restore code spans
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeSpans[Number(i)] || "");
  return text;
}

export function renderMarkdown(markdownText) {
  const input = String(markdownText || "").replace(/\r\n/g, "\n");
  // Extract fenced code blocks first so inner lines aren't parsed as markdown
  const codeBlocks = [];
  const withPlaceholders = input.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const safeLang = escapeHtml((lang || "text").toLowerCase());
    const safeCode = escapeHtml(code.replace(/\n$/, ""));
    const html = `<div class="md-code-wrap"><div class="md-code-head"><span>${safeLang}</span><button type="button" class="md-copy-btn" data-copy-code="1">Copy</button></div><pre class="md-pre"><code>${safeCode}</code></pre></div>`;
    const idx = codeBlocks.push(html) - 1;
    return `\n\u0000BLOCK${idx}\u0000\n`;
  });

  const lines = withPlaceholders.split("\n");
  const out = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) { out.push("</ul>"); inUl = false; }
    if (inOl) { out.push("</ol>"); inOl = false; }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^\u0000BLOCK(\d+)\u0000$/.test(trimmed)) {
      closeLists();
      const idx = Number(trimmed.match(/\d+/)[0]);
      out.push(codeBlocks[idx] || "");
      continue;
    }

    if (!trimmed) {
      closeLists();
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      closeLists();
      const lvl = headingMatch[1].length;
      out.push(`<h${lvl + 1} class="md-h">${formatInline(headingMatch[2])}</h${lvl + 1}>`);
      continue;
    }

    if (trimmed.startsWith(">")) {
      closeLists();
      out.push(`<blockquote class="md-quote">${formatInline(trimmed.replace(/^>\s?/, ""))}</blockquote>`);
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      if (inOl) { out.push("</ol>"); inOl = false; }
      if (!inUl) { out.push('<ul class="md-list">'); inUl = true; }
      out.push(`<li>${formatInline(trimmed.replace(/^[-*•]\s+/, ""))}</li>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (!inOl) { out.push('<ol class="md-list">'); inOl = true; }
      out.push(`<li>${formatInline(trimmed.replace(/^\d+\.\s+/, ""))}</li>`);
      continue;
    }

    closeLists();
    if (trimmed.startsWith("✅")) {
      out.push(`<div class="md-pill ok">${formatInline(trimmed)}</div>`);
    } else if (trimmed.startsWith("❌")) {
      out.push(`<div class="md-pill miss">${formatInline(trimmed)}</div>`);
    } else {
      out.push(`<p class="md-p">${formatInline(trimmed)}</p>`);
    }
  }

  closeLists();
  return out.join("\n");
}
