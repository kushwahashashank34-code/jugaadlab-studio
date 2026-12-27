# JugaadLab Studio v2 — STEM & Engineering Project Workbench

Upgrade of **JugaadLab Mentor** (`https://jugaadlab.pages.dev/`) designed for students, makers, and robotics teams — zero API key prompts for visitors, real electrical safety auditing, auto-layout interactive schematics, live virtual sensor simulation, and secure Cloudflare Pages server-side AI proxy.

## How to Connect Your API Key ONCE (So Everyone Uses It Automatically!)

> Never paste your API key inside frontend HTML/JS or commit it to GitHub.

1. Deploy this folder to **Cloudflare Pages**:
   - Build command: *(leave empty — zero build step needed!)*
   - Output directory: `.`
   - Cloudflare automatically compiles `functions/api/chat.js` and `functions/api/health.js`.
2. Open **Cloudflare Dashboard → Workers & Pages → your project → Settings → Environment variables → Production**.
3. Click **Add variable**, check **Encrypt**, and add **at least one** key:
   - `GROQ_API_KEY` *(recommended free tier — fast Llama 3.3 70B)*
   - `GEMINI_API_KEY` *(recommended free tier — Google AI Studio Gemini 2.5 Flash)*
   - `OPENROUTER_API_KEY` *(optional fallback)*
   - `OPENAI_API_KEY` *(optional fallback)*
4. Optional protection variables:
   - `ALLOWED_ORIGINS="https://jugaadlab.pages.dev"` (blocks other sites from stealing your quota)
   - `DAILY_LIMIT_PER_IP="60"` (daily limit per visitor IP)
   - `ACCESS_CODE="1234"` (optional PIN if you want only classmates to use your key)
5. Go to **Deployments → ⋯ → Retry deployment**.
6. Open `https://your-site.pages.dev/api/health` — you should see `"configured": true`, and the top-bar indicator turns **green** for every visitor!

## Local Testing

```bash
cp .dev.vars.example .dev.vars   # Add your local key here (gitignored)
node tests/run-tests.mjs         # Runs automated unit & security tests
node build-preview.mjs           # Generates dist/jugaadlab-studio-preview.html
npx wrangler pages dev .         # Local server with /api/health & /api/chat
```

## Key Upgrades Over v1
- **Truthful `/api/health` status dot** (no fake green dot when server returns 503!)
- **Server-side multi-provider failover** (`Groq → Gemini → OpenRouter → OpenAI`) using `x-goog-api-key` header (never URL query strings)
- **Word-boundary Lab Inventory matching** (fixes `"led"` falsely matching `"OLED"` and `"controlled"`)
- **₹ INR BOM Budget Calculator + WhatsApp-ready Shop List copy**
- **Auto-layout interactive SVG schematic** (dynamic height prevents 3+ module overlap; click any module to trace wires; SVG & 2× PNG download)
- **🔌 Asli Circuit Lab (Real Wokwi Hardware Simulation)** — auto-builds a real `diagram.json` with real Wokwi parts and pin-to-pin wires from every blueprint, compiles the exact sketch with Wokwi's compiler (`hexi.wokwi.com`) into real AVR HEX / ESP32 firmware, embeds the live Wokwi simulator, streams real Serial Monitor output, and offers 1-Tap "Alert Test" that changes a real component value (potentiometer / HC-SR04 distance / MQ-2 ppm). Includes Pause/Restart, `diagram.json` + `sketch.ino` downloads, Hinglish compile-error tips, Auto-Fix, and an offline Quick Check fallback.
- **Live Virtual Circuit Simulator** (0.96" OLED mockup, LED/Relay/Buzzer/Servo outputs, live Canvas Oscilloscope + Serial Monitor)
- **Automated Electrical & Pin Conflict Analyzer** (0–100 Safety Score checking 3.3V vs 5V ESP32 logic, duplicate pins, ADC2/Wi-Fi clashes, D0/D1 UART trap, Common GND, and blocking `delay()`)
- **XSS-safe Markdown renderer** (fenced code blocks, copy buttons, headings, lists, links)
- **Full Unicode Printable PDF Report** (preserves Hindi/Devanagari, `₹`, `Ω`, `°` and crisp vector SVG diagrams)
- **JSON Backup & Restore (Import)** + **URL-hash Project Sharing** + **Voice Input** + **Light/Dark Theme**
