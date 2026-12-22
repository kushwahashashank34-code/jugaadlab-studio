/**
 * Zero-dependency bundler: compiles modular ES Modules + styles.css into
 * a single standalone HTML file for instant offline preview inside AntiGem / browsers.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.dirname(new URL(import.meta.url).pathname);
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const moduleOrder = [
  "js/data/parts.js",
  "js/data/blueprints.js",
  "js/engine/markdown.js",
  "js/engine/matcher.js",
  "js/engine/validator.js",
  "js/engine/diagram.js",
  "js/engine/simulator.js",
  "js/engine/exporter.js",
  "js/engine/ai-client.js",
  "js/app.js",
];

// Strip ES import/export keywords into one clean IIFE bundle (safe because symbol names are unique)
const stripped = moduleOrder.map((rel) => {
  let code = read(rel);
  code = code.replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "");
  code = code.replace(/^\s*export\s+(const|let|var|function|async function|class)\s+/gm, "$1 ");
  return `/* === ${rel} === */\n${code}`;
}).join("\n\n");

const css = read("styles.css");
let html = read("index.html");
html = html.replace(`<link rel="stylesheet" href="./styles.css" />`, () => `<style>\n${css}\n</style>`);
html = html.replace(`<script type="module" src="./js/app.js"></script>`, () => `<script>\n(() => {\n"use strict";\n${stripped}\n})();\n</script>`);

fs.mkdirSync(path.join(root, "dist"), { recursive: true });
const outFile = path.join(root, "dist", "jugaadlab-studio-preview.html");
fs.writeFileSync(outFile, html, "utf8");
console.log(`Built ${outFile} (${(html.length / 1024).toFixed(1)} KB)`);
