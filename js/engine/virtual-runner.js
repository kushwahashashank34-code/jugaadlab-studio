/**
 * JugaadLab Studio v2 — Virtual Arduino Test Lab (Real Arduino C++ Subset Interpreter)
 *
 * Runs a student's ACTUAL setup()/loop() sketch against a virtual Arduino/ESP32 board:
 * - Safe AST interpreter (NO eval / NO new Function / NO DOM access) -> zero XSS & zero lag.
 * - Auto-wired pins from the project's blueprint wiring (zero manual wire dragging).
 * - Live sensor slider + safety guard feed analogRead()/digitalRead()/pulseIn().
 * - Serial Monitor captures real Serial.print()/println() output.
 * - Hardware-faithful rules: digitalWrite() on a pin without pinMode(OUTPUT) does NOTHING,
 *   just like real hardware; infinite loops are stopped by a step budget.
 * - Hinglish error diagnosis + mechanical Auto-Fix suggestions + code-linked Viva questions.
 */

const TYPE_KEYWORDS = new Set([
  "void", "bool", "int", "long", "unsigned", "short", "byte", "float", "double",
  "char", "String", "size_t", "uint8_t", "uint16_t", "uint32_t", "int8_t", "int16_t",
  "int32_t", "word", "Servo", "SoftwareSerial", "WebServer", "WiFiServer",
  "const", "static", "volatile", "auto", "register", "extern", "struct", "class",
]);

const LIBRARY_CLASSES = new Set(["Servo", "SoftwareSerial", "WebServer", "WiFiServer"]);

const CONTROL_KEYWORDS = new Set([
  "if", "else", "for", "while", "do", "return", "break", "continue",
]);

const A0_CODES = Array.from({ length: 8 }, (_, i) => `A${i}`);

// ────────────────────────────── Public helpers ──────────────────────────────

/** True when the code looks like an Arduino C++ sketch (not Python/JS/HTML). */
export function isArduinoSketch(code) {
  const s = String(code || "");
  if (!s.trim()) return false;
  if (/^\s*(?:import\s+|from\s+|export\s+|def\s+|print\s*\(|const\s+\w+\s*=\s*async)/m.test(s) && !/\bvoid\s+(setup|loop)\s*\(/.test(s)) return false;
  return /\bvoid\s+(setup|loop)\s*\(/.test(s) ||
    (/\b(pinMode|digitalWrite|analogRead|Serial\.begin)\s*\(/.test(s) && /\{\s*[\s\S]*\}/.test(s));
}

/** Normalize every pin spelling (13, "D13", A0, 14, GPIO34) to one stable key. */
export function normalizePin(value) {
  if (value === undefined || value === null || value === "") return "";
  const raw = String(value).trim().toUpperCase().replace(/\s+/g, "");
  if (!raw) return "";
  if (/^A\d+$/.test(raw)) return raw;
  if (/^D\d+$/.test(raw)) return raw;
  if (/^GPIO\d+$/.test(raw)) return raw.replace(/^GPIO/, "D");
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    if (n >= 14 && n <= 21) return `A${n - 14}`;
    return `D${n}`;
  }
  const adc = raw.match(/^ADC(\d+)$/);
  if (adc) return `D${adc[1]}`;
  return raw;
}

/**
 * Derives the virtual board's auto-wiring from a blueprint's wiring table + sketch constants.
 * This is what makes the Lab 1-click: pins are ALREADY connected when code opens.
 */
export function derivePinMap(blueprint) {
  const wiring = Array.isArray(blueprint?.wiring) ? blueprint.wiring : [];
  const inputs = [];
  const outputs = [];
  const mcuPins = new Set();
  const byPin = new Map();

  const addPin = (pinRaw, info) => {
    const pin = normalizePin(pinRaw);
    if (!pin || pin === "GND" || pin === "5V" || pin === "3.3V" || pin === "VCC" || pin === "VIN") return;
    mcuPins.add(pin);
    const prev = byPin.get(pin) || { pin, inputs: [], outputs: [], labels: [] };
    if (info.side === "input") prev.inputs.push(info.label);
    else if (info.side === "output") prev.outputs.push(info.label);
    if (info.label && !prev.labels.includes(info.label)) prev.labels.push(info.label);
    byPin.set(pin, prev);
  };

  for (const w of wiring) {
    const modLabel = (id) => {
      const m = (blueprint.diagramModules || []).find((x) => x.id === id);
      return m?.label || id || "Module";
    };
    if (w.to === "mcu") {
      const label = modLabel(w.from);
      const splitFrom = String(w.fromPin || "").split(/[\/,]/).filter(Boolean);
      const splitTo = String(w.toPin || "").split(/[\/,]/).filter(Boolean);
      splitTo.forEach((p, i) => {
        addPin(p, { side: "input", label: `${label} (${splitFrom[i] || w.fromPin})` });
        inputs.push({ pin: normalizePin(p), label, fromPin: splitFrom[i] || w.fromPin, note: w.note || "" });
      });
    } else if (w.from === "mcu") {
      const label = modLabel(w.to);
      const kind = /servo/i.test(label) ? "servo" : /buzzer|alarm|beep|speaker/i.test(label) ? "buzzer" :
        /relay|pump|motor|fan|lamp|bulb|output/i.test(label) ? "relay" : /led|status/i.test(label) ? "led" : "output";
      const splitFrom = String(w.fromPin || "").split(/[\/,]/).filter(Boolean);
      splitFrom.forEach((p) => {
        addPin(p, { side: "output", label });
        outputs.push({ pin: normalizePin(p), label, kind, toPin: w.toPin || "" });
      });
    }
  }

  const analogInputs = inputs.filter((i) => /^A\d+$/.test(i.pin) || /^D(3[0-9]|4[0-9])$/.test(i.pin));
  const primaryAnalogPin = analogInputs[0]?.pin ||
    [...mcuPins].find((p) => /^A\d+$/.test(p) || /^D3[0-9]$/.test(p)) || "A0";

  const guardPin = inputs.find((i) => /tank|float|guard|safety|switch|empty|button|flame|water/i.test(`${i.label} ${i.note}`))?.pin ||
    inputs.find((i) => /INPUT_PULLUP/i.test(i.note))?.pin || "";

  const echoPin = inputs.find((i) => /echo/i.test(`${i.fromPin} ${i.label}`))?.pin || "";
  const trigPin = inputs.find((i) => /trig/i.test(`${i.fromPin} ${i.label}`))?.pin || "";

  // Pins mentioned in diagram module pin labels (e.g. "VCC -> D7*", "D13 (LED)")
  for (const mod of blueprint?.diagramModules || []) {
    for (const entry of mod.pins || []) {
      const tokens = String(entry).match(/\b(?:A[0-7]|D\d+|GPIO\d+|\d{1,2})\b/g) || [];
      for (const tok of tokens) {
        if (/^\d{1,2}$/.test(tok) && !entry.includes("->")) continue;
        const pin = normalizePin(tok);
        if (pin) mcuPins.add(pin);
      }
    }
  }

  // Pin constants declared in the sketch (e.g. const int PIN_SERVO = 6;)
  const codePinConstants = {};
  const constRe = /\b(?:const\s+)?(?:int|byte|long|unsigned\s+long|uint8_t)\s+(PIN_[A-Z0-9_]+|[A-Z_]*PIN[A-Z_0-9]*)\s*=\s*(A\d+|\d+)\s*;/g;
  let m;
  while ((m = constRe.exec(String(blueprint?.code || "")))) {
    codePinConstants[m[1]] = normalizePin(m[2]);
    mcuPins.add(codePinConstants[m[1]]);
  }

  return {
    mcuPins: [...mcuPins],
    byPin,
    inputs,
    outputs,
    analogInputs,
    primaryAnalogPin,
    guardPin,
    echoPin,
    trigPin,
    codePinConstants,
    adcMax: blueprint?.mcu === "esp32" ? 4095 : 1023,
  };
}

// ────────────────────────────── Preprocessor & Lexer ──────────────────────────────

function preprocess(source) {
  const defines = new Map();
  const outLines = [];
  for (const rawLine of String(source || "").replace(/\r\n?/g, "\n").split("\n")) {
    const def = rawLine.match(/^\s*#\s*define\s+([A-Za-z_]\w*)\s+(.+)$/);
    if (def) {
      defines.set(def[1], def[2].replace(/\/\/.*$/, "").trim());
      outLines.push("");
    } else if (/^\s*#/.test(rawLine)) {
      outLines.push("");
    } else {
      outLines.push(rawLine);
    }
  }
  // Single-pass comment stripper that RESPECTS string/char literals (e.g. "http://...")
  const text = outLines.join("\n");
  let out = "";
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        if (text[i] === "\\" && i + 1 < n) { out += text[i] + text[i + 1]; i += 2; continue; }
        out += text[i];
        if (text[i] === quote) { i++; break; }
        if (text[i] === "\n") break;
        i++;
      }
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      while (i < n && text[i] !== "\n") { out += " "; i++; }
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      out += "  "; i += 2;
      while (i < n && !(text[i] === "*" && text[i + 1] === "/")) {
        out += text[i] === "\n" ? "\n" : " ";
        i++;
      }
      if (i < n) { out += "  "; i += 2; }
      continue;
    }
    out += ch;
    i++;
  }
  return { text: out, defines, lineCount: outLines.length };
}

class CompileError extends Error {
  constructor(message, line, tip, fix = null) {
    super(message);
    this.line = line || 1;
    this.tip = tip || "Code syntax check karo — { } aur ; balanced hone chahiye.";
    this.fix = fix;
  }
}

function tokenize(text) {
  const tokens = [];
  const ops = [
    "<<=", ">>=", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=",
    "<<", ">>", "<=", ">=", "==", "!=", "&&", "||", "->", "::",
    "=", "+", "-", "*", "/", "%", "!", "~", "<", ">", "&", "|", "^",
    "?", ":", ".", ",", ";", "(", ")", "{", "}", "[", "]",
  ];
  let i = 0;
  let line = 1;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === "\n") { line++; i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const startLine = line;
      let buf = "";
      i++;
      while (i < n && text[i] !== quote) {
        if (text[i] === "\\" && i + 1 < n) {
          const esc = text[i + 1];
          buf += esc === "n" ? "\n" : esc === "t" ? "\t" : esc === "r" ? "\r" : esc;
          i += 2;
          continue;
        }
        if (text[i] === "\n") line++;
        buf += text[i++];
      }
      if (i >= n) throw new CompileError("String quote band nahi band hua", startLine, 'Line ke aakhir me " ya \' lagana bhool gaye?');
      i++;
      tokens.push({ type: quote === '"' ? "str" : "char", value: buf, line: startLine });
      continue;
    }
    const numMatch = text.slice(i).match(/^(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)[uUlLfF]*/);
    if (numMatch) {
      const raw = numMatch[0];
      const clean = raw.replace(/[uUlLfF]+$/, "");
      const value = /^0[xX]/.test(clean) ? parseInt(clean, 16) : Number(clean);
      tokens.push({ type: "num", value, line });
      i += raw.length;
      continue;
    }
    const idMatch = text.slice(i).match(/^[A-Za-z_]\w*/);
    if (idMatch) {
      tokens.push({ type: "ident", value: idMatch[0], line });
      i += idMatch[0].length;
      continue;
    }
    const op = ops.find((o) => text.startsWith(o, i));
    if (op) {
      tokens.push({ type: "op", value: op, line });
      i += op.length;
      continue;
    }
    throw new CompileError(`Unexpected character '${ch}'`, line, `Line ${line} me '${ch}' ka matlab clear nahi hai — typo check karo.`);
  }
  tokens.push({ type: "eof", value: "", line });
  return tokens;
}

// ────────────────────────────── Recursive-Descent Parser ──────────────────────────────

class Parser {
  constructor(tokens, defines) {
    this.tokens = tokens;
    this.pos = 0;
    this.defines = defines;
    this.missingSemis = [];
  }

  peek(offset = 0) { return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)]; }
  next() { return this.tokens[this.pos++]; }
  match(value) {
    if (this.peek().value === value) { this.pos++; return true; }
    return false;
  }
  expect(value, insertOnFail = false) {
    if (this.match(value)) return;
    if (insertOnFail && value === ";") {
      const t = this.peek();
      this.missingSemis.push({ line: t.line, prevLine: this.tokens[Math.max(0, this.pos - 1)].line });
      return;
    }
    const t = this.peek();
    throw new CompileError(`Expected '${value}' but got '${t.value || "end of code"}'`, t.line,
      value === ";" ? "Is line ke end par semicolon (;) lagana bhool gaye!" :
        `Line ${t.line} par '${value}' aana chahiye tha, '${t.value || "kuch nahi"}' mila.`,
      value === ";" ? "semi" : null);
  }
  isTypeStart(tok = this.peek()) {
    return tok.type === "ident" && TYPE_KEYWORDS.has(tok.value);
  }
  skipQualifiers() {
    while (this.isTypeStart() && ["const", "static", "volatile", "unsigned", "auto", "register", "extern"].includes(this.peek().value)) {
      this.next();
    }
  }
  parseType() {
    this.skipQualifiers();
    let base = this.peek();
    if (!this.isTypeStart()) return null;
    let name = this.next().value;
    if (name === "unsigned" && this.isTypeStart() && ["int", "long", "char", "short"].includes(this.peek().value)) {
      name += " " + this.next().value;
    } else if (name === "long" && this.peek().value === "long") {
      this.next();
      name = "long long";
    } else if (name === "long" && this.isTypeStart() && this.peek().value === "int") {
      this.next();
      name = "long int";
    }
    if (this.peek().value === "*") { while (this.match("*")) name += "*"; }
    if (this.peek().value === "&") this.next();
    return { name, line: base.line };
  }

  parseProgram() {
    const body = [];
    while (this.peek().type !== "eof") {
      const start = this.peek();
      // Skip stray prototypes/using statements
      if (start.value === "using" || start.value === "template") {
        while (this.peek().type !== "eof" && this.peek().value !== ";") this.next();
        this.match(";");
        continue;
      }
      if (start.value === "struct" || start.value === "class") {
        // Minimal: skip struct/class definition blocks (not needed for sketches)
        while (this.peek().type !== "eof" && this.peek().value !== "{") this.next();
        this.skipBalanced();
        this.match(";");
        continue;
      }
      const type = this.parseType();
      if (!type) {
        if (this.peek().value === ";") { this.next(); continue; }
        // Bare function definition (rare) or unsupported token
        if (this.peek().type === "ident" && this.peek(1).value === "(") {
          body.push(this.parseFunction({ name: "void", line: this.peek().line }));
          continue;
        }
        throw new CompileError(`Cannot understand '${this.peek().value}'`, this.peek().line,
          "Ye line Arduino C++ syntax me sahi nahi lagti — braces aur semicolon check karo.");
      }
      if (this.peek().value === ";") { this.next(); continue; } // forward declaration
      const nameTok = this.peek();
      if (nameTok.type !== "ident") {
        throw new CompileError("Declaration me name missing hai", nameTok.line, "Variable ya function ka naam likho.");
      }
      this.next();
      if (this.peek().value === "(" && this.isFunctionDefinitionAhead()) {
        body.push(this.parseFunction(type, nameTok));
      } else if (this.peek().value === "(" && /^(Servo|SoftwareSerial|WebServer|WiFiServer)$/.test(type.name)) {
        // Global library object instantiation: Servo lidServo; / WebServer server(80);
        this.next(); // (
        const args = [];
        while (this.peek().value !== ")" && this.peek().type !== "eof") {
          args.push(this.parseAssignment());
          if (!this.match(",")) break;
        }
        this.expect(")");
        this.expect(";", true);
        body.push({
          type: "VarDecl", varType: type.name, line: nameTok.line,
          decls: [{ name: nameTok.value, isArray: false, arraySize: null, line: nameTok.line,
            init: { type: "ObjectConstruct", className: type.name, args } }],
        });
      } else {
        body.push(this.parseVarDeclarators(type, nameTok));
      }
    }
    return { type: "Program", body };
  }

  /** Look ahead from '(' to its matching ')' and true if a function BODY follows. */
  isFunctionDefinitionAhead() {
    let depth = 0;
    for (let i = this.pos; i < this.tokens.length; i++) {
      const v = this.tokens[i].value;
      if (v === "(") depth++;
      else if (v === ")") {
        depth--;
        if (depth === 0) {
          const after = this.tokens[i + 1];
          return Boolean(after && (after.value === "{" || after.value === ":"));
        }
      } else if (v === "eof") break;
    }
    return false;
  }

  skipBalanced() {
    if (!this.match("{")) return;
    let depth = 1;
    while (depth > 0 && this.peek().type !== "eof") {
      const v = this.next().value;
      if (v === "{") depth++;
      else if (v === "}") depth--;
    }
  }

  parseFunction(type, nameTok) {
    this.expect("(");
    const params = [];
    while (this.peek().value !== ")") {
      const pType = this.parseType() || { name: "int" };
      const pName = this.next();
      if (pName.type !== "ident") throw new CompileError("Parameter name missing", pName.line, "Function parameter ka naam likho.");
      let isArray = this.match("[");
      if (isArray) this.expect("]");
      params.push({ name: pName.value, type: pType.name, isArray });
      if (!this.match(",")) break;
    }
    this.expect(")");
    // Constructor initializer list (: a(b), c(d))
    if (this.match(":")) {
      while (this.peek().type !== "eof" && this.peek().value !== "{") this.next();
    }
    if (this.peek().value === ";") { this.next(); return null; } // prototype
    const body = this.parseBlock();
    return { type: "FuncDecl", name: nameTok.value, returnType: type.name, params, body, line: nameTok.line };
  }

  parseVarDeclarators(type, firstTok) {
    const decls = [];
    let nameTok = firstTok;
    while (nameTok) {
      let isArray = false;
      let arraySize = null;
      let init = null;
      if (this.match("[")) {
        isArray = true;
        if (this.peek().value !== "]") arraySize = this.parseExpression();
        this.expect("]");
      }
      if (this.match("=")) {
        init = this.match("{") ? this.parseArrayInitializer() : this.parseExpression();
      }
      decls.push({ name: nameTok.value, isArray, arraySize, init, line: nameTok.line });
      if (!this.match(",")) break;
      nameTok = this.next();
      if (nameTok.type !== "ident") {
        throw new CompileError("Variable name expected after ','", nameTok.line, "Comma ke baad doosre variable ka naam likho.");
      }
    }
    this.expect(";", true);
    return { type: "VarDecl", varType: type.name, decls, line: firstTok.line };
  }

  parseArrayInitializer() {
    const elements = [];
    while (this.peek().value !== "}" && this.peek().type !== "eof") {
      elements.push(this.parseExpression());
      if (!this.match(",")) break;
    }
    this.expect("}");
    return { type: "ArrayLiteral", elements };
  }

  parseBlock() {
    const start = this.peek();
    this.expect("{");
    const body = [];
    while (this.peek().value !== "}" && this.peek().type !== "eof") {
      const stmt = this.parseStatement();
      if (stmt) body.push(stmt);
    }
    if (!this.match("}")) {
      throw new CompileError("Opening '{' ka matching '}' missing hai", start.line,
        "Har '{' ka ek '}' hona chahiye — function ya if-block band karo.");
    }
    return { type: "Block", body, line: start.line };
  }

  parseStatement() {
    const t = this.peek();
    if (t.value === "{") return this.parseBlock();
    if (t.value === ";") { this.next(); return { type: "Empty" }; }
    if (t.value === "if") {
      this.next(); this.expect("(");
      const test = this.parseExpression(); this.expect(")");
      const consequent = this.parseStatement();
      const alternate = this.match("else") ? this.parseStatement() : null;
      return { type: "If", test, consequent, alternate, line: t.line };
    }
    if (t.value === "for") {
      this.next(); this.expect("(");
      // Range-based for: for (int p : outs)
      if (this.isTypeStart() && this.peek(2).value === ":") {
        this.next(); // type
        const name = this.next().value;
        this.expect(":");
        const iterable = this.parseExpression();
        this.expect(")");
        return { type: "ForOf", name, iterable, body: this.parseStatement(), line: t.line };
      }
      let init = null;
      if (this.peek().value !== ";") {
        if (this.isTypeStart()) {
          const type = this.parseType();
          const nameTok = this.next();
          init = this.parseVarDeclarators(type, nameTok);
        } else {
          init = { type: "ExprStmt", expression: this.parseExpression() };
          this.expect(";");
        }
      } else this.next();
      const test = this.peek().value === ";" ? null : this.parseExpression();
      this.expect(";");
      const update = this.peek().value === ")" ? null : this.parseExpression();
      this.expect(")");
      return { type: "For", init, test, update, body: this.parseStatement(), line: t.line };
    }
    if (t.value === "while") {
      this.next(); this.expect("(");
      const test = this.parseExpression(); this.expect(")");
      return { type: "While", test, body: this.parseStatement(), line: t.line };
    }
    if (t.value === "do") {
      this.next();
      const body = this.parseStatement();
      this.expect("while");
      this.expect("(");
      const test = this.parseExpression(); this.expect(")");
      this.expect(";", true);
      return { type: "DoWhile", test, body, line: t.line };
    }
    if (t.value === "return") {
      this.next();
      const argument = this.peek().value === ";" ? null : this.parseExpression();
      this.expect(";", true);
      return { type: "Return", argument, line: t.line };
    }
    if (t.value === "break" || t.value === "continue") {
      this.next();
      this.expect(";", true);
      return { type: t.value === "break" ? "Break" : "Continue", line: t.line };
    }
    if (this.isTypeStart() && !(this.peek(1).value === "(" || this.peek(1).value === "[")) {
      const type = this.parseType();
      if (this.peek().type === "ident") return this.parseVarDeclarators(type, this.next());
      // e.g. "const int" alone -> skip
      this.expect(";", true);
      return { type: "Empty" };
    }
    const expr = this.parseExpression();
    this.expect(";", true);
    return { type: "ExprStmt", expression: expr, line: t.line };
  }

  parseExpression() { return this.parseAssignment(); }

  parseAssignment() {
    const left = this.parseConditional();
    const t = this.peek();
    if (["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="].includes(t.value)) {
      this.next();
      const right = this.parseAssignment();
      return { type: "Assign", op: t.value, left, right, line: t.line };
    }
    return left;
  }

  parseConditional() {
    const test = this.parseLogicalOr();
    if (this.match("?")) {
      const consequent = this.parseExpression();
      this.expect(":");
      const alternate = this.parseConditional();
      return { type: "Conditional", test, consequent, alternate, line: test.line };
    }
    return test;
  }

  makeBinary(fn, next, ops) {
    let node = next.call(this);
    while (ops.includes(this.peek().value)) {
      const op = this.next();
      const right = next.call(this);
      node = { type: "Binary", op: op.value, left: node, right, line: op.line };
    }
    return node;
  }
  parseLogicalOr() { return this.makeBinary(null, this.parseLogicalAnd, ["||"]); }
  parseLogicalAnd() { return this.makeBinary(null, this.parseBitOr, ["&&"]); }
  parseBitOr() { return this.makeBinary(null, this.parseBitXor, ["|"]); }
  parseBitXor() { return this.makeBinary(null, this.parseBitAnd, ["^"]); }
  parseBitAnd() { return this.makeBinary(null, this.parseEquality, ["&"]); }
  parseEquality() { return this.makeBinary(null, this.parseRelational, ["==", "!=", "==="]); }
  parseRelational() { return this.makeBinary(null, this.parseShift, ["<", ">", "<=", ">="]); }
  parseShift() { return this.makeBinary(null, this.parseAdditive, ["<<", ">>"]); }
  parseAdditive() { return this.makeBinary(null, this.parseMultiplicative, ["+", "-"]); }
  parseMultiplicative() { return this.makeBinary(null, this.parseUnary, ["*", "/", "%"]); }

  parseUnary() {
    const t = this.peek();
    if (["!", "-", "+", "~"].includes(t.value)) {
      this.next();
      return { type: "Unary", op: t.value, argument: this.parseUnary(), line: t.line };
    }
    if (["++", "--"].includes(t.value)) {
      this.next();
      return { type: "Unary", op: t.value, prefix: true, argument: this.parseUnary(), line: t.line };
    }
    // C-style cast: (long)(expr) or (int)expr
    if (t.value === "(" && this.peek(1).type === "ident" && TYPE_KEYWORDS.has(this.peek(1).value) &&
        (this.peek(2).value === ")" || (this.peek(2).value === "*" && this.peek(3).value === ")"))) {
      this.next(); this.next();
      while (this.peek().value === "*") this.next();
      this.expect(")");
      return { type: "Cast", argument: this.parseUnary(), line: t.line };
    }
    return this.parsePostfix();
  }

  parsePostfix() {
    let node = this.parsePrimary();
    while (true) {
      const t = this.peek();
      if (t.value === "(") {
        this.next();
        const args = [];
        while (this.peek().value !== ")" && this.peek().type !== "eof") {
          args.push(this.parseAssignment());
          if (!this.match(",")) break;
        }
        this.expect(")");
        node = { type: "Call", callee: node, args, line: t.line };
      } else if (t.value === "[") {
        this.next();
        const index = this.parseExpression();
        this.expect("]");
        node = { type: "Index", object: node, index, line: t.line };
      } else if (t.value === "." || t.value === "->") {
        this.next();
        const prop = this.next();
        node = { type: "Member", object: node, property: prop.value, line: t.line };
      } else if (t.value === "++" || t.value === "--") {
        this.next();
        node = { type: "Unary", op: t.value, prefix: false, argument: node, line: t.line };
      } else break;
    }
    return node;
  }

  parsePrimary() {
    const t = this.peek();
    if (t.type === "num" || t.type === "str" || t.type === "char") {
      this.next();
      // Adjacent C++ string literals concatenate: "a" "b" -> "ab"
      let val = t.value;
      if (t.type === "str") {
        while (this.peek().type === "str") val += this.next().value;
      }
      return { type: "Literal", value: val, raw: val, line: t.line };
    }
    if (t.value === "(") {
      this.next();
      const expr = this.parseExpression();
      this.expect(")");
      return expr;
    }
    if (t.value === "{") return this.parseArrayInitializer();
    if (t.type === "ident") {
      this.next();
      let value = t.value;
      // Simple #define macro expansion for constants like #define LED_PIN 13
      if (this.defines.has(value) && /^[A-Za-z_0-9.+\-*/ ()\s]+$/.test(this.defines.get(value))) {
        const expanded = this.defines.get(value).trim();
        if (/^-?\d+(?:\.\d+)?$/.test(expanded)) return { type: "Literal", value: Number(expanded), raw: t.value, line: t.line };
      }
      return { type: "Identifier", name: value, line: t.line };
    }
    throw new CompileError(`Unexpected '${t.value || "end of code"}'`, t.line,
      `Line ${t.line} me '${t.value || "code khatam"}' unexpected hai — koi bracket, comma ya semicolon miss hua?`);
  }
}

// ────────────────────────────── Virtual Hardware Board ──────────────────────────────

class RuntimeErrorStop extends Error {
  constructor(message, line, tip, fix = null) {
    super(message);
    this.line = line || 1;
    this.tip = tip || "Virtual Lab me error aaya — line number check karo.";
    this.fix = fix;
  }
}

class Env {
  constructor(parent = null) {
    this.vars = new Map();
    this.parent = parent;
  }
  get(name) {
    if (this.vars.has(name)) return this.vars.get(name);
    if (this.parent) return this.parent.get(name);
    return undefined;
  }
  has(name) {
    if (this.vars.has(name)) return true;
    return this.parent ? this.parent.has(name) : false;
  }
  set(name, value) {
    if (this.vars.has(name)) { this.vars.set(name, value); return; }
    if (this.parent && this.parent.has(name)) { this.parent.set(name, value); return; }
    this.vars.set(name, value);
  }
  declare(name, value) { this.vars.set(name, value); }
}

class VirtualBoard {
  constructor(options = {}, pinMap = {}) {
    this.options = options;
    this.pinMap = pinMap;
    this.pins = new Map();
    this.writes = new Map(); // pin -> { modeSet, digitalWrites, analogWrites, servoWrites, values }
    this.servos = new Map();
    this.serial = [];
    this.hardwareWarnings = [];
    this.timeMs = 0;
    this.toneState = null;
    this.adcMax = options.adcMax || pinMap.adcMax || 1023;
    this.primaryAnalog = normalizePin(options.sensorPin || pinMap.primaryAnalogPin || "A0");
    this.guardPin = normalizePin(options.guardPin || pinMap.guardPin || "");
    this.echoPin = normalizePin(options.echoPin || pinMap.echoPin || "D10");
    this.sensorValue = Number.isFinite(Number(options.sensorValue)) ? Number(options.sensorValue) : 500;
    this.guardOk = options.guardOk !== false;
    this.sensorThreshold = Number.isFinite(Number(options.sensorThreshold)) ? Number(options.sensorThreshold) : 500;
    this.pinResolver = null;
  }

  /** Resolves sketch constants like PIN_RELAY_PUMP -> 5 before normalizing pin names. */
  key(rawPin) {
    let v = rawPin;
    if (this.pinResolver) {
      for (let i = 0; i < 4; i++) {
        const next = this.pinResolver(v);
        if (next === undefined || next === v) break;
        v = next;
      }
    }
    return normalizePin(v);
  }

  pinInfo(key) {
    if (!this.pins.has(key)) this.pins.set(key, { mode: "INPUT", value: 0, pwm: 0 });
    return this.pins.get(key);
  }
  writeInfo(key) {
    if (!this.writes.has(key)) this.writes.set(key, { modeSet: false, digitalWrites: 0, analogWrites: 0, servoWrites: 0, values: [] });
    return this.writes.get(key);
  }
  warn(title, detail) {
    const msg = `${title} — ${detail}`;
    if (!this.hardwareWarnings.includes(msg)) this.hardwareWarnings.push(msg);
  }

  pinMode(rawPin, mode) {
    const key = this.key(rawPin);
    if (!key) return;
    const info = this.pinInfo(key);
    const m = String(mode).toUpperCase().includes("PULLUP") ? "INPUT_PULLUP" :
      Number(mode) === 1 || /OUTPUT/i.test(String(mode)) ? "OUTPUT" : "INPUT";
    info.mode = m;
    if (m === "INPUT_PULLUP") info.value = 1;
    this.writeInfo(key).modeSet = true;
  }

  digitalWrite(rawPin, value) {
    const key = this.key(rawPin);
    if (!key) return;
    const info = this.pinInfo(key);
    const w = this.writeInfo(key);
    w.digitalWrites++;
    // Hardware-faithful: writing to a pin never configured as OUTPUT does NOT drive the load!
    if (info.mode !== "OUTPUT") {
      this.warn(`pinMode(${key}, OUTPUT) missing`, `setup() me pinMode(${key}, OUTPUT) likho — warna digitalWrite(${key}, ${value}) ignore ho jayega aur LED/output nahi chalega.`);
      return;
    }
    const level = value ? 1 : 0;
    info.value = level;
    info.pwm = level ? 255 : 0;
    if (w.values.length < 24) w.values.push(level);
  }

  analogWrite(rawPin, value) {
    const key = this.key(rawPin);
    if (!key) return;
    const info = this.pinInfo(key);
    const w = this.writeInfo(key);
    w.analogWrites++;
    if (info.mode !== "OUTPUT") {
      this.warn(`pinMode(${key}, OUTPUT) missing`, `setup() me pinMode(${key}, OUTPUT) likho — warna analogWrite(${key}, ${value}) ignore ho jayega.`);
      return;
    }
    const pwm = Math.max(0, Math.min(255, Math.round(Number(value) || 0)));
    info.pwm = pwm;
    info.value = pwm > 127 ? 1 : 0;
    if (w.values.length < 24) w.values.push(pwm);
  }

  analogRead(rawPin) {
    const key = this.key(rawPin);
    const max = this.adcMax;
    if (!key || key === this.primaryAnalog || /^A[01]$/.test(key) && !this.pinMap.analogInputs?.length) {
      return Math.round(Math.max(0, Math.min(max, this.sensorValue)));
    }
    // For multi-sensor boards (glove A0/A1/A2, air A0/A1), derive distinct but slider-responsive readings
    const idx = this.pinMap.analogInputs?.findIndex((p) => p.pin === key);
    if (idx > 0) {
      const shift = ((this.sensorValue + idx * 173) % max);
      return Math.round(Math.max(0, Math.min(max, shift)));
    }
    if (this.pins.has(key)) return Math.round(this.pins.get(key).value * (max / 1023));
    return Math.round(Math.max(0, Math.min(max, this.sensorValue * 0.85 + 120)));
  }

  digitalRead(rawPin) {
    const key = this.key(rawPin);
    const info = this.pinInfo(key);
    if (this.options.digitalReads && Object.prototype.hasOwnProperty.call(this.options.digitalReads, key)) {
      return this.options.digitalReads[key] ? 1 : 0;
    }
    if (key === this.guardPin) return this.guardOk ? 1 : 0;
    // Digital flame / trigger sensor wired to MCU: reacts to the live sensor slider
    if (this.pinMap.inputs?.some((i) => i.pin === key && /flame|gas|do\b|digital/i.test(`${i.fromPin} ${i.label}`))) {
      return this.sensorValue >= this.sensorThreshold ? 0 : 1;
    }
    if (info.mode === "INPUT_PULLUP") return 1;
    if (info.mode === "INPUT") return 0;
    return info.value;
  }

  pulseIn(rawPin) {
    // HC-SR04: cm * 58.8us round-trip -> sketches using (us * 0.034 / 2) see the live slider value in cm!
    const key = this.key(rawPin);
    if (key && key !== this.echoPin && this.pinMap.echoPin) return 0;
    return Math.max(0, Math.round(this.sensorValue / 0.017));
  }

  servoAttach(rawPin) {
    const key = this.key(rawPin);
    this.writeInfo(key).modeSet = true;
    this.servos.set(key, 0);
  }
  servoWrite(rawPin, angle) {
    const key = this.key(rawPin);
    if (!this.servos.has(key)) this.servoAttach(key);
    const a = Math.max(0, Math.min(180, Number(angle) || 0));
    this.servos.set(key, a);
    const w = this.writeInfo(key);
    w.servoWrites++;
    if (w.values.length < 24) w.values.push(Math.round(a));
  }
  servoRead(rawPin) { return this.servos.get(normalizePin(rawPin)) || 0; }

  serialPrint(value, newline = false) {
    let str = value === undefined || value === null ? "" :
      typeof value === "object" && Array.isArray(value) ? value.join(",") : String(value);
    if (this.serial.length < 120) this.serial.push(str);
    if (newline && this.options.onSerialLine) this.options.onSerialLine(str);
  }
}

// ────────────────────────────── Interpreter ──────────────────────────────

class Interpreter {
  constructor(program, board, options = {}) {
    this.program = program;
    this.board = board;
    this.options = options;
    this.global = new Env();
    this.board.pinResolver = (raw) => {
      if (typeof raw === "string" && /^[A-Za-z_]\w*$/.test(raw) && this.global.has(raw)) {
        const val = this.global.get(raw);
        return typeof val === "number" || typeof val === "string" ? val : undefined;
      }
      return undefined;
    };
    this.functions = new Map();
    this.steps = 0;
    this.maxSteps = options.maxSteps || 120000;
    this.callDepth = 0;
    this.control = null; // { type:'return'|'break'|'continue', value }
    this.seed();
  }

  seed() {
    const g = this.global;
    g.declare("HIGH", 1); g.declare("LOW", 0);
    g.declare("INPUT", 0); g.declare("OUTPUT", 1); g.declare("INPUT_PULLUP", 2);
    g.declare("LED_BUILTIN", 13); g.declare("true", 1); g.declare("false", 0);
    g.declare("PI", Math.PI);
    A0_CODES.forEach((a, i) => g.declare(a, 14 + i));
  }

  tick(steps = 1) {
    this.steps += steps;
    if (this.steps > this.maxSteps) {
      throw new RuntimeErrorStop("Virtual Lab step limit hit (possible infinite loop)",
        0, "loop() andar aisa loop chal raha hai jo kabhi rukta nahi — for/while ki condition check karo!", "loop");
    }
  }

  installGlobals() {
    const board = this.board;
    const g = this.global;
    const lib = (name, methods) => ({ __lib: name, ...methods });

    const Serial = lib("Serial", {
      begin: () => {},
      print: (v) => board.serialPrint(v, false),
      println: (v) => board.serialPrint(v === undefined ? "" : v, true),
      write: (v) => board.serialPrint(typeof v === "number" ? String.fromCharCode(v) : v, false),
      flush: () => {},
      available: () => 0,
      read: () => -1,
    });
    g.declare("Serial", Serial);

    const ServoClass = {
      __constructor: (...args) => {
        const obj = { __lib: "Servo", pin: null, attach: (p) => { obj.pin = board.key(p); board.servoAttach(p); },
          write: (a) => board.servoWrite(obj.pin, a), writeMicroseconds: (us) => board.servoWrite(obj.pin, Math.round((us - 500) / 11.1)),
          read: () => board.servoRead(obj.pin), attached: () => obj.pin !== null, detach: () => { board.servos.delete(obj.pin); obj.pin = null; } };
        if (args.length) obj.attach(args[0]);
        return obj;
      },
    };
    g.declare("Servo", ServoClass);

    const makeSerialLib = (name) => ({
      __constructor: () => ({
        __lib: name,
        begin: () => {}, print: (v) => board.serialPrint(`[${name}] ${v}`, false),
        println: (v) => board.serialPrint(`[${name}] ${v === undefined ? "" : v}`, true),
        write: () => {}, available: () => 0, listen: () => {},
      }),
    });
    g.declare("SoftwareSerial", makeSerialLib("BT"));

    g.declare("WiFi", lib("WiFi", {
      softAP: (ssid) => board.serialPrint(`SoftAP started: ${ssid}`),
      softAPIP: () => "192.168.4.1",
      begin: () => {}, status: () => 3, localIP: () => "192.168.4.1",
    }));

    const WebServerClass = {
      __constructor: (port) => ({
        __lib: "WebServer", port,
        on: (route, handler) => { if (handler && handler.__fnRef) this.serverHandler = handler.__fnRef; },
        begin: () => {}, handleClient: () => {
          if (this.serverHandler && this.functions.has(this.serverHandler)) {
            this.callFunction(this.serverHandler, [], 0);
            this.serverHandler = null; // respond once per virtual session
          }
        },
        send: (code, type, body) => board.serialPrint(`HTTP ${code} (${type}): ${String(body).slice(0, 90)}`),
      }),
    };
    g.declare("WebServer", WebServerClass);
    g.declare("WiFiServer", WebServerClass);

    const natives = {
      pinMode: (p, m) => board.pinMode(p, m),
      digitalWrite: (p, v) => board.digitalWrite(p, v),
      analogWrite: (p, v) => board.analogWrite(p, v),
      digitalRead: (p) => board.digitalRead(p),
      analogRead: (p) => board.analogRead(p),
      analogReadResolution: () => {},
      pulseIn: (p, v, t) => board.pulseIn(p, v, t),
      delay: (ms) => {
        const d = Math.max(0, Number(ms) || 0);
        board.timeMs += Math.min(d, 60000);
        if (d >= 500) board.warn(`Blocking delay(${d} ms)`, "Ye delay code ko rok deta hai — buttons aur safety checks responsive rakhne ke liye millis() timer use karo.");
      },
      delayMicroseconds: (us) => { board.timeMs += Math.max(0, Number(us) || 0) / 1000; },
      millis: () => Math.round(board.timeMs),
      micros: () => Math.round(board.timeMs * 1000),
      tone: (p, f, d) => { const key = board.key(p); board.toneState = { pin: key, freq: Number(f) || 0 }; board.writeInfo(key).digitalWrites++; },
      noTone: (p) => { board.toneState = null; },
      map: (x, a, b, c, d) => Math.round(((Number(x) - a) * (d - c)) / (b - a || 1) + c),
      constrain: (x, a, b) => Math.min(b, Math.max(a, Number(x))),
      min: (a, b) => Math.min(Number(a), Number(b)),
      max: (a, b) => Math.max(Number(a), Number(b)),
      abs: (a) => Math.abs(Number(a)),
      fabs: (a) => Math.abs(Number(a)),
      sq: (a) => Number(a) * Number(a),
      round: (a) => Math.round(Number(a)),
      floor: (a) => Math.floor(Number(a)),
      ceil: (a) => Math.ceil(Number(a)),
      sqrt: (a) => Math.sqrt(Math.max(0, Number(a))),
      pow: (a, b) => Math.pow(Number(a), Number(b)),
      sin: (a) => Math.sin(Number(a)),
      cos: (a) => Math.cos(Number(a)),
      tan: (a) => Math.tan(Number(a)),
      log: (a) => Math.log(Number(a)),
      exp: (a) => Math.exp(Number(a)),
      random: (a, b) => b === undefined ? Math.floor(Math.random() * Math.max(1, Number(a) || 1)) :
        Math.floor(Number(a) + Math.random() * (Number(b) - Number(a))),
      randomSeed: () => {},
      bit: (n) => 1 << n,
      bitRead: (v, n) => (Number(v) >> n) & 1,
      bitSet: (v, n) => Number(v) | (1 << n),
      bitClear: (v, n) => Number(v) & ~(1 << n),
      sizeof: (v) => Array.isArray(v) ? v.length : typeof v === "string" ? v.length + 1 : 2,
      String: (v) => v === undefined || v === null ? "" : String(v),
      byte: (v) => Number(v) & 255,
      int: (v) => Math.trunc(Number(v) || 0),
      long: (v) => Math.trunc(Number(v) || 0),
      float: (v) => Number(v) || 0,
      bool: (v) => (v ? 1 : 0),
      constrainFloat: (v, a, b) => Math.min(b, Math.max(a, Number(v))),
    };
    for (const [k, v] of Object.entries(natives)) g.declare(k, v);
  }

  constructClass(className, args = [], env = this.global) {
    const ctor = env.get(className);
    return ctor && ctor.__constructor ? ctor.__constructor(...args) : { __lib: className };
  }

  collect(node) {
    if (!node) return;
    if (node.type === "FuncDecl") {
      this.functions.set(node.name, node);
    } else if (node.type === "VarDecl") {
      for (const d of node.decls) {
        let value = d.init ? this.eval(d.init, this.global)
          : d.isArray ? [] : LIBRARY_CLASSES.has(node.varType) ? this.constructClass(node.varType) : 0;
        if (d.isArray && Array.isArray(value)) value = value.slice();
        this.global.declare(d.name, value);
      }
    }
  }

  eval(node, env, asRef = false) {
    this.tick();
    switch (node.type) {
      case "Literal": return node.value;
      case "Identifier": {
        if (env.has(node.name)) return env.get(node.name);
        if (asRef && this.functions.has(node.name)) return { __fnRef: node.name };
        throw new RuntimeErrorStop(`'${node.name}' undefined hai`, node.line,
          `Line ${node.line} par '${node.name}' kahan bana hai? Variable ka naam spelling check karo.`, "undefined");
      }
      case "ArrayLiteral": return node.elements.map((e) => this.eval(e, env));
      case "ObjectConstruct": {
        const args = (node.args || []).map((a) => this.eval(a, env));
        return this.constructClass(node.className, args, env);
      }
      case "Cast": return this.eval(node.argument, env);
      case "Unary": {
        if (node.op === "++" || node.op === "--") {
          const delta = node.op === "++" ? 1 : -1;
          const old = Number(this.eval(node.argument, env)) || 0;
          this.assignTo(node.argument, old + delta, env);
          return node.prefix ? old + delta : old;
        }
        const v = this.eval(node.argument, env);
        if (node.op === "!") return v ? 0 : 1;
        if (node.op === "-") return -Number(v);
        if (node.op === "+") return Number(v);
        if (node.op === "~") return ~Number(v);
        return v;
      }
      case "Binary": {
        const l = this.eval(node.left, env);
        const r = this.eval(node.right, env);
        const n = Number(l), m = Number(r);
        switch (node.op) {
          case "+": return typeof l === "string" || typeof r === "string" ? String(l) + String(r) : n + m;
          case "-": return n - m;
          case "*": return n * m;
          case "/": if (m === 0) throw new RuntimeErrorStop("Division by zero", node.line, "Kisi number ko 0 se divide nahi kar sakte — denominator check karo!"); return n / m;
          case "%": if (m === 0) throw new RuntimeErrorStop("Modulo by zero", node.line, "% ke baad wala number 0 nahi hona chahiye."); return n % m;
          case "==": case "===": return l == r ? 1 : 0;
          case "!=": return l != r ? 1 : 0;
          case "<": return n < m ? 1 : 0;
          case ">": return n > m ? 1 : 0;
          case "<=": return n <= m ? 1 : 0;
          case ">=": return n >= m ? 1 : 0;
          case "&&": return l && r ? 1 : 0;
          case "||": return l || r ? 1 : 0;
          case "&": return n & m;
          case "|": return n | m;
          case "^": return n ^ m;
          case "<<": return n << m;
          case ">>": return n >> m;
          default: return 0;
        }
      }
      case "Logical": return 0;
      case "Conditional": return this.eval(node.test, env) ? this.eval(node.consequent, env) : this.eval(node.alternate, env);
      case "Assign": {
        const r = this.eval(node.right, env);
        const target = node.op === "=" ? r : (() => {
          const l = this.eval(node.left, env);
          const n = Number(l), m = Number(r);
          switch (node.op) {
            case "+=": return typeof l === "string" ? String(l) + String(r) : n + m;
            case "-=": return n - m; case "*=": return n * m;
            case "/=": return m === 0 ? n : n / m;
            case "%=": return m === 0 ? 0 : n % m;
            case "&=": return n & m; case "|=": return n | m; case "^=": return n ^ m;
            case "<<=": return n << m; case ">>=": return n >> m;
            default: return r;
          }
        })();
        this.assignTo(node.left, target, env);
        return target;
      }
      case "Member": {
        const obj = this.eval(node.object, env);
        if (obj && typeof obj === "object" && node.property in obj) return obj[node.property];
        if (obj && typeof obj === "string" && node.property === "length") return obj.length;
        return undefined;
      }
      case "Index": {
        const obj = this.eval(node.object, env);
        const idx = this.eval(node.index, env);
        if (Array.isArray(obj) || typeof obj === "string") return obj[idx];
        throw new RuntimeErrorStop("Index accessible nahi hai", node.line, "Array ya String par hi [index] use kar sakte ho.");
      }
      case "Call": return this.evalCall(node, env, asRef);
      default: return undefined;
    }
  }

  assignTo(target, value, env) {
    if (target.type === "Identifier") { env.set(target.name, value); return; }
    if (target.type === "Index") {
      const obj = this.eval(target.object, env);
      const idx = this.eval(target.index, env);
      if (Array.isArray(obj)) { obj[idx] = value; return; }
    }
    if (target.type === "Member") {
      const obj = this.eval(target.object, env);
      if (obj && typeof obj === "object") { obj[target.property] = value; return; }
    }
    throw new RuntimeErrorStop("Assignment target invalid hai", target.line, "Left side par variable ya array element hona chahiye.");
  }

  evalCall(node, env, asRef = false) {
    const callee = node.callee;
    // Function pointer ONLY when a function name is passed as an argument (e.g. server.on("/", handleRoot))
    if (asRef && callee.type === "Identifier" && !env.has(callee.name) && !this.global.has(callee.name) && this.functions.has(callee.name)) {
      return { __fnRef: callee.name };
    }
    const args = node.args.map((a) => this.eval(a, env, true));

    if (callee.type === "Member") {
      const obj = this.eval(callee.object, env);
      if (obj && typeof obj[callee.property] === "function") return obj[callee.property](...args);
      if (obj && typeof obj === "string" && callee.property === "toInt") return parseInt(obj, 10) || 0;
      return undefined; // unknown library method -> graceful no-op
    }
    if (callee.type === "Identifier") {
      const direct = env.get(callee.name);
      if (typeof direct === "function") return direct(...args);
      if (direct && direct.__constructor) return direct.__constructor(...args);
      if (this.functions.has(callee.name)) return this.callFunction(callee.name, args, node.line);
      // Unknown library function -> graceful no-op
      return undefined;
    }
    return undefined;
  }

  callFunction(name, args, line) {
    const fn = this.functions.get(name);
    if (!fn) throw new RuntimeErrorStop(`Function '${name}()' nahi mila`, line, `Line ${line} par ${name}() call hua par definition nahi mili.`);
    if (++this.callDepth > 40) throw new RuntimeErrorStop("Recursion too deep", line, "Function khud ko baar baar call kar raha hai — recursion rokho.");
    const scope = new Env(this.global);
    fn.params.forEach((p, i) => scope.declare(p.name, args[i] === undefined ? 0 : args[i]));
    const prevControl = this.control;
    this.control = null;
    this.exec(fn.body, scope);
    const ret = this.control && this.control.type === "return" ? this.control.value : undefined;
    this.control = prevControl;
    this.callDepth--;
    return ret;
  }

  exec(node, env) {
    this.tick();
    if (!node) return;
    switch (node.type) {
      case "Empty": return;
      case "Block":
        for (const s of node.body) { this.exec(s, env); if (this.control) return; }
        return;
      case "VarDecl":
        for (const d of node.decls) {
          let value = d.init ? this.eval(d.init, env)
            : d.isArray ? [] : LIBRARY_CLASSES.has(node.varType) ? this.constructClass(node.varType, [], env) : 0;
          if (d.isArray) {
            const size = d.arraySize ? Number(this.eval(d.arraySize, env)) : 0;
            const arr = Array.isArray(value) ? value.slice() : [];
            if (size > 0) while (arr.length < size) arr.push(0);
            value = arr;
          }
          env.declare(d.name, value);
        }
        return;
      case "ExprStmt": this.eval(node.expression, env); return;
      case "If":
        if (this.eval(node.test, env)) this.exec(node.consequent, env);
        else if (node.alternate) this.exec(node.alternate, env);
        return;
      case "For": {
        if (node.init) this.exec(node.init, env);
        let guard = 0;
        while (!node.test || this.eval(node.test, env)) {
          this.tick();
          if (++guard > 5000) throw new RuntimeErrorStop("for loop too long", node.line, "for-loop ki condition kabhi false nahi ho rahi — counter check karo!");
          this.exec(node.body, env);
          if (this.control?.type === "return") return;
          if (this.control?.type === "break") { this.control = null; break; }
          if (this.control?.type === "continue") this.control = null;
          if (node.update) this.eval(node.update, env);
        }
        return;
      }
      case "ForOf": {
        const iterable = this.eval(node.iterable, env);
        if (!Array.isArray(iterable)) return;
        for (const item of iterable) {
          this.tick();
          env.set(node.name, item);
          this.exec(node.body, env);
          if (this.control?.type === "return") return;
          if (this.control?.type === "break") { this.control = null; break; }
          if (this.control?.type === "continue") this.control = null;
        }
        return;
      }
      case "While": {
        let guard = 0;
        while (this.eval(node.test, env)) {
          this.tick();
          if (++guard > 5000) throw new RuntimeErrorStop("while loop too long", node.line, "while-loop ki condition kabhi false nahi ho rahi — condition check karo!");
          this.exec(node.body, env);
          if (this.control?.type === "return") return;
          if (this.control?.type === "break") { this.control = null; break; }
          if (this.control?.type === "continue") this.control = null;
        }
        return;
      }
      case "DoWhile": {
        let guard = 0;
        do {
          this.tick();
          if (++guard > 5000) throw new RuntimeErrorStop("do-while loop too long", node.line, "Loop condition check karo!");
          this.exec(node.body, env);
          if (this.control?.type === "return") return;
          if (this.control?.type === "break") { this.control = null; break; }
          if (this.control?.type === "continue") this.control = null;
        } while (this.eval(node.test, env));
        return;
      }
      case "Return":
        this.control = { type: "return", value: node.argument ? this.eval(node.argument, env) : undefined };
        return;
      case "Break": this.control = { type: "break" }; return;
      case "Continue": this.control = { type: "continue" }; return;
      default: return;
    }
  }

  run() {
    this.installGlobals();
    for (const node of this.program.body) this.collect(node);
    const loops = [];
    const tickMs = this.options.tickMs !== undefined ? this.options.tickMs : 500;
    const loopCycles = this.options.loopCycles !== undefined ? this.options.loopCycles : 28;

    if (this.functions.has("setup")) this.callFunction("setup", [], 0);
    if (this.functions.has("loop")) {
      for (let i = 0; i < loopCycles; i++) {
        this.board.timeMs += tickMs;
        this.callFunction("loop", [], 0);
        loops.push(Math.round(this.board.timeMs));
        if (this.options.stopWhen && this.options.stopWhen(this.board)) break;
      }
    }
    return { loops: loops.length, virtualMs: Math.round(this.board.timeMs), steps: this.steps };
  }
}

// ────────────────────────────── Hinglish Diagnosis & Auto-Fix ──────────────────────────────

function hintForError(err) {
  if (/Expected ';'/i.test(err.message)) return {
    title: "Syntax Error: Semicolon (;) missing",
    tip: `Line ${err.line} ke end par ';' lagao — C++ me har statement semicolon par khatam hota hai.`,
    fix: "semi",
  };
  if (/Undefined|undefined/i.test(err.message)) return {
    title: "Undefined Variable / Function",
    tip: err.tip || "Naam spelling check karo aur use karne se pehle declare karo.",
    fix: null,
  };
  if (/step limit|too long|infinite/i.test(err.message)) return {
    title: "Infinite Loop / Code Too Heavy",
    tip: "loop() andar while/for aise mat chalao jo kabhi ruke nahi — millis() timer ya limit lagao.",
    fix: "loop",
  };
  return { title: "Compilation / Runtime Error", tip: err.tip || "Line number check karo.", fix: err.fix || null };
}

function insertIntoSetup(code, linesToAdd) {
  const m = String(code).match(/void\s+setup\s*\([^)]*\)\s*\{/);
  if (!m) return code + `\nvoid setup() {\n${linesToAdd.map((l) => "  " + l).join("\n")}\n}\n`;
  const idx = m.index + m[0].length;
  return code.slice(0, idx) + "\n" + linesToAdd.map((l) => "  " + l).join("\n") + code.slice(idx);
}

function lineHas(code, regex) {
  return regex.test(String(code || ""));
}

/**
 * Applies safe, mechanical fixes to a sketch and returns { code, changes }.
 * Every change is explained in Hinglish so students learn, not just copy.
 */
export function autoFixSketch(code, blueprint = null) {
  let out = String(code || "");
  const changes = [];
  const lines = out.replace(/\r\n?/g, "\n").split("\n");

  // 1. Insert missing semicolon on the exact statement line flagged by the parser
  const probe = compileSketch(out);
  const semiLines = (probe.errors || []).filter((e) => e.fix === "semi").map((e) => e.line);
  if (semiLines.length) {
    const fixed = lines.map((ln, i) => {
      const no = i + 1;
      if (semiLines.some((target) => no === target || no === target - 1) &&
          /[A-Za-z0-9_)\]"']\s*$/.test(ln) && !/[;{},]\s*$/.test(ln) && !/^\s*(?:\/\/|#)/.test(ln)) {
        return ln.replace(/\s+$/, "") + ";";
      }
      return ln;
    }).join("\n");
    if (fixed !== out) {
      out = fixed;
      changes.push("Missing semicolon (;) add kiya — C++ statements ';' par khatam hote hain.");
    }
  }

  // 2. Add pinMode(..., OUTPUT) for every pin driven by digitalWrite/analogWrite
  const missingModes = [];
  const writeRe = /\b(?:digitalWrite|analogWrite)\s*\(\s*(A\d+|D\d+|[A-Z_][A-Z0-9_]*|\d+)\s*,/g;
  let m;
  while ((m = writeRe.exec(out))) {
    const token = m[1];
    if (["HIGH", "LOW"].includes(token)) continue;
    const key = normalizePin(token);
    if (!key) continue;
    if (!new RegExp(`\\bpinMode\\s*\\(\\s*${token}\\s*,`).test(out) && !missingModes.includes(token)) {
      missingModes.push(token);
    }
  }
  if (missingModes.length) {
    const additions = missingModes.slice(0, 8).map((p) => `pinMode(${p}, OUTPUT);`);
    out = insertIntoSetup(out, additions);
    changes.push(`pinMode(OUTPUT) add kiya: ${missingModes.slice(0, 4).join(", ")} — bina iske LED/output nahi chalte.`);
  }

  // 3. Add Serial.begin(9600) when Serial.print is used but begin is missing
  if (/\bSerial\.(print|println)\s*\(/.test(out) && !/\bSerial\.begin\s*\(/.test(out)) {
    out = insertIntoSetup(out, ["Serial.begin(9600);"]);
    changes.push("Serial.begin(9600) add kiya — Serial Monitor kaam karne ke liye zaroori hai.");
  }

  // 4. Fix obviously wrong PIN_* constants when blueprint wiring says otherwise
  if (blueprint) {
    const pinMap = derivePinMap(blueprint);
    const constRe = /\bconst\s+int\s+(PIN_[A-Z0-9_]+)\s*=\s*(\d+|A\d+)\s*;/g;
    while ((m = constRe.exec(out))) {
      const name = m[1];
      const key = normalizePin(m[2]);
      const role = name.replace(/^PIN_/, "");
      const candidates = [];
      const pinEntries = pinMap.byPin instanceof Map ? [...pinMap.byPin.entries()] : Object.entries(pinMap.byPin || {});
      for (const [p, info] of pinEntries) {
        if (info.labels.some((l) => new RegExp(role.split("_")[0], "i").test(l))) candidates.push(p);
      }
      if (candidates.length === 1 && candidates[0] !== key && pinMap.mcuPins.includes(candidates[0])) {
        const expected = /^A\d+$/.test(candidates[0]) ? candidates[0] : candidates[0].replace(/^D/, "");
        out = out.replace(m[0], m[0].replace(m[2], expected));
        changes.push(`${name} = ${m[2]} ko ${expected} kiya — Diagram me ye pin ${candidates[0]} se juda hai.`);
      }
    }
  }
  return { code: out, changes };
}

function compileSketch(code) {
  const errors = [];
  let ast = null;
  try {
    const { text, defines } = preprocess(code);
    const parser = new Parser(tokenize(text), defines);
    ast = parser.parseProgram();
    for (const semi of parser.missingSemis) {
      errors.push({
        line: semi.line,
        title: "Syntax Error: Semicolon (;) missing",
        tip: `Line ${semi.line} ke end par ';' lagana bhool gaye — C++ me har statement ke baad ';' chahiye.`,
        fix: "semi",
      });
    }
  } catch (err) {
    const h = hintForError(err);
    errors.push({ line: err.line || 1, title: h.title, tip: h.tip, fix: h.fix });
  }
  return { ast, errors };
}

function makeVivaQuestions(code, blueprint, pinMap) {
  const qs = [];
  const src = String(code || "");
  const consts = [];
  const pinRe = /\b(?:const\s+)?(?:int|byte|long|unsigned\s+long|uint8_t)\s+(PIN_[A-Z0-9_]+|[A-Z_]*PIN[A-Z_0-9]*)\s*=\s*(A\d+|\d+)\s*;/g;
  let m;
  while ((m = pinRe.exec(src))) consts.push([m[1], normalizePin(m[2])]);
  if (!consts.length) consts.push(...Object.entries(pinMap.codePinConstants || {}));
  if (consts.length) {
    const [name, pin] = consts[0];
    qs.push({
      question: `Aapne code me ${name} = ${pin.replace(/^D/, "")} kyun set kiya hai?`,
      answer: `Diagram ke hisaab se ye pin MCU ke ${pin} se juda hai. Galat pin likhne par output nahi chalega, isliye wiring aur code ka pin match karna zaroori hai.`,
    });
  }
  const numeric = src.match(/\b(?:const\s+)?(?:int|long|unsigned\s+long|float)\s+([A-Za-z_]\w*(?:THRESHOLD|TH|TRIGGER_CM|LID_OPEN|LID_CLOSED|BASE_SPD|BEND_TH)\w*)\s*=\s*(\d+)/i);
  if (numeric) {
    qs.push({
      question: `Agar ${numeric[1]} = ${numeric[2]} ko badal kar ${Math.max(1, Math.round(Number(numeric[2]) * 0.6))} kar dein to kya hoga?`,
      answer: "Sensor trigger point badal jayega — project jaldi ya der se react karega. Isliye real circuit me pehle calibrate karke threshold set karte hain.",
    });
  }
  if (qs.length < 2) {
    qs.push({
      question: "setup() aur loop() me kya farq hai?",
      answer: "setup() sirf ek baar power-on par chalta hai (pinMode, Serial.begin), jabki loop() baar-baar chalta hai aur sensors read karke outputs control karta hai.",
    });
  }
  if (qs.length < 2) {
    qs.push({
      question: "pinMode(pin, OUTPUT) kyun zaroori hai?",
      answer: "Bina OUTPUT set kiye microcontroller pin input mode me rehta hai aur LED/relay ko drive nahi kar sakta — yahi Virtual Lab me bhi check hota hai.",
    });
  }
  return qs.slice(0, 2);
}

/**
 * Main entry: runs a sketch on the virtual board and returns a full test report.
 */
export function runVirtualSketch(code, options = {}) {
  const pinMap = options.pinMap || derivePinMap(options.blueprint || {});
  const board = new VirtualBoard({ ...options, pinMap }, pinMap);
  const { ast, errors } = compileSketch(code);
  const warnings = [];

  if (!ast || !isArduinoSketch(code)) {
    if (!errors.length) errors.push({
      line: 1,
      title: "Arduino C++ sketch nahi mila",
      tip: "Asli Circuit Lab / Offline Quick Check me setup() aur loop() wala Arduino/ESP32 C++ code daalo. Python/JS code yahan nahi chalega.",
      fix: null,
    });
    return {
      ok: false, passed: false, errors, warnings, serial: [], pins: {}, outputs: {},
      loops: 0, virtualMs: 0, steps: 0, badge: "❌ Arduino sketch load karo",
      pinChecks: [], vivaQuestions: [], autoFix: null,
    };
  }

  let stats = { loops: 0, virtualMs: 0, steps: 0 };
  try {
    const interpreter = new Interpreter(ast, board, options);
    stats = interpreter.run();
  } catch (err) {
    const h = hintForError(err);
    errors.push({ line: err.line || 1, title: h.title, tip: h.tip, fix: h.fix });
  }

  // Pin-map & wiring checks (only when code compiled)
  const pinChecks = [];
  if (!errors.length) {
    const expectedOuts = pinMap.outputs || [];
    const wired = new Set(pinMap.mcuPins || []);
    for (const out of expectedOuts) {
      const w = board.writes.get(out.pin);
      const servoAttached = Boolean(w && w.modeSet && out.kind === "servo" && board.servos.has(out.pin));
      const driven = Boolean(w && (w.digitalWrites || w.analogWrites || w.servoWrites) || servoAttached);
      pinChecks.push({
        pin: out.pin, label: out.label, kind: out.kind, driven,
        status: driven ? "ok" : "warn",
        tip: driven ? "Code se driven ✓" : `Diagram me ${out.pin} → ${out.label} juda hai, par code is pin par output nahi de raha.`,
      });
      if (!driven) warnings.push(`Pin ${out.pin} (${out.label}) code me use nahi hua — wiring aur code match karo.`);
    }
    for (const [pin, w] of board.writes.entries()) {
      if ((w.digitalWrites || w.analogWrites || w.servoWrites) && !wired.has(pin) && wired.size > 0) {
        warnings.push(`Pin ${pin} is project ke Diagram me nahi juda — check karo ki sahi pin number likha hai ya nahi.`);
        pinChecks.push({ pin, label: "Unwired pin in code", kind: "unknown", driven: true, status: "warn", tip: `Diagram me ${pin} nahi mila.` });
      }
    }
    if (!board.serial.length) warnings.push("Serial Monitor par koi output nahi aaya — Serial.println() se step logs print karo.");
  }

  for (const hw of board.hardwareWarnings) warnings.push(hw);

  const dedupWarnings = [...new Set(warnings)];
  const boardOutputs = {
    ledOn: false, relayOn: false, buzzerOn: false, servoAngle: null, pwmPins: {},
  };
  for (const [pin, info] of board.pins.entries()) {
    const matches = (pinMap.byPin.get(pin)?.outputs || []);
    if (info.value && matches.some((l) => /led|status/i.test(l))) boardOutputs.ledOn = true;
    if (info.value && matches.some((l) => /relay|pump|motor|fan|lamp|output/i.test(l))) boardOutputs.relayOn = true;
    if ((info.value || board.toneState?.pin === pin) && matches.some((l) => /buzzer|alarm|beep/i.test(l))) boardOutputs.buzzerOn = true;
    if (info.pwm) boardOutputs.pwmPins[pin] = info.pwm;
  }
  if (board.servos.size) boardOutputs.servoAngle = [...board.servos.values()][0];

  const hasOutput = boardOutputs.ledOn || boardOutputs.relayOn || boardOutputs.buzzerOn || boardOutputs.servoAngle !== null || Object.keys(boardOutputs.pwmPins).length > 0;
  const criticalHardware = board.hardwareWarnings.some((w) => /pinMode/i.test(w));
  const passed = !errors.length && !criticalHardware && (hasOutput || board.serial.length > 0);
  const ok = !errors.length;

  const pinState = {};
  for (const [pin, info] of board.pins.entries()) {
    const w = board.writes.get(pin);
    pinState[pin] = {
      mode: info.mode, value: info.value, pwm: info.pwm,
      writes: (w?.digitalWrites || 0) + (w?.analogWrites || 0) + (w?.servoWrites || 0),
      servo: board.servos.get(pin) ?? null,
    };
  }

  const fixCandidate = autoFixSketch(code, options.blueprint || {});
  const autoFix = fixCandidate.changes.length ? fixCandidate : null;

  return {
    ok,
    passed,
    errors,
    warnings: dedupWarnings,
    serial: board.serial.slice(-40),
    pins: pinState,
    outputs: boardOutputs,
    loops: stats.loops,
    virtualMs: stats.virtualMs,
    steps: stats.steps,
    pinChecks,
    vivaQuestions: passed ? makeVivaQuestions(code, options.blueprint || {}, pinMap) : [],
    autoFix,
    badge: passed
      ? "✅ Virtual Test Passed — Ready for Exhibition!"
      : errors.length
        ? `❌ ${errors.length} Code Error — neeche Hinglish tip dekho`
        : "⚠️ Test chal gaya, par kuch output check karo",
  };
}
