#!/usr/bin/env node
/*
 * ship-kit bridge — локальный мост «веб-юай ⇄ qwen» без ACP и без qwen serve.
 *
 * Один файл, ноль зависимостей (node stdlib) — годится для qwen-corp
 * (python3 запрещён, npm недоступен, сети может не быть).
 *
 * Каналы:
 *   WS   /term            терминал: xterm-совместимый байтовый поток (двунаправленно)
 *   GET  /state           детерминированный снимок: план-файлы ship-kit + gates + issues + archive
 *   GET  /events          SSE: дельты парса (уведомления «что ждёт тебя», квитанции, FAILURE)
 *   POST /term/type       подставить текст в терминал (Enter НЕ добавляется — человек жмёт сам)
 *   POST /term/restart    перезапустить сессию терминала
 *   POST /open/ide        {editor,path} — запуск редактора (allowlist)
 *   POST /open/terminal   {path} — Terminal.app / wezterm
 *   GET  / и /<имя>.html  статика из --pages (по умолчанию — workspace)
 *
 * Режимы терминала (--mode auto|tmux|expect|script|child):
 *   tmux   лучший: PTY в tmux-сессии (переживает рестарт моста), вывод — pipe-pane,
 *          ввод — send-keys, ресайз — resize-pane. Требует tmux в PATH.
 *   expect PTY-релей «spawn CMD; interact» через системный expect (macOS — из коробки);
 *          байты напрямую, без ресайза и переживания рестарта.
 *   script PTY через util-linux script -qfc (Linux); BSD script на macOS требует
 *          собственный tty и из node-пайпов не работает — там auto выберет expect.
 *   child  spawn без PTY — для тестов и headless-инструментов, TUI деградирует.
 *
 * Запуск:
 *   node ship-kit-bridge.js [--workspace .] [--port 7788] [--host 127.0.0.1]
 *     [--cmd qwen] [--session ship-kit] [--mode auto]
 *     [--runs-dir <dir>] [--pages <dir>] [--token <bearer>] [--dry-open]
 *     [--config <file>]  JSON с editors — профиль машины; поиск по умолчанию:
 *     ship-kit-bridge.json рядом со скриптом, затем в workspace. Приоритет:
 *     CLI-флаг > конфиг > встроенный дефолт.
 *
 * Безопасность: слушает только заданный host (дефолт 127.0.0.1); «авто-да» нет —
 * гейты остаются за человеком (мост только транспорт); токен — опционально;
 * редакторы — allowlist; статика — без выхода за --pages.
 */
"use strict";

const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn, execFile, spawnSync } = require("child_process");
const { StringDecoder } = require("string_decoder");

/* ── CLI ─────────────────────────────────────────────────────────────── */
const ARG = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith("--")) {
    const k = a.slice(2);
    const v = process.argv[i + 1];
    if (v === undefined || v.startsWith("--")) ARG[k] = true;
    else { ARG[k] = v; i++; }
  }
}
const WORKSPACE = path.resolve(ARG.workspace || process.cwd());
const PORT = parseInt(ARG.port || "7788", 10);
const HOST = ARG.host || "127.0.0.1";
const SESSION = ARG.session || "ship-kit";
const MODE = ARG.mode || "auto";
const CMD = String(ARG.cmd || "qwen").split(/\s+/).filter(Boolean);
const ROOT = path.resolve(ARG["runs-dir"] || path.join(WORKSPACE, ".qwen/tmp/ship-kit"));
const PAGES = path.resolve(ARG.pages || WORKSPACE);
const TOKEN = ARG.token || null;
const DRY_OPEN = !!ARG["dry-open"];
const VERSION = "0.2.2";
/* редакторы — встроенные дефолты; ship-kit-bridge.json (профиль машины) переопределяет по ключам */
let EDITORS = {
  zed: { cli: "zed", apps: ["Zed"] },
  cursor: { cli: "cursor", apps: ["Cursor"] },
  vscode: { cli: "code", apps: ["Visual Studio Code"] },
  code: { cli: "code", apps: ["Visual Studio Code"] },
  idea: { cli: "idea", apps: ["IntelliJ IDEA", "IntelliJ IDEA Ultimate", "IntelliJ IDEA CE", "IntelliJ IDEA Community Edition"] },
  trae: { cli: "trae", apps: ["Trae"] }
};
const CONFIG = { path: null, warnings: [] };
function configWarn(msg) { CONFIG.warnings.push(msg); log("конфиг: предупреждение — " + msg); }
function validEditorName(n) { return typeof n === "string" && /^[A-Za-z0-9 ._-]+$/.test(n); }
function validCli(c) { return typeof c === "string" && c.length > 0 && c.length < 512 && c.indexOf("\u0000") < 0 && c.charAt(0) !== "-"; }
function loadConfig() {
  const explicit = ARG.config ? path.resolve(String(ARG.config)) : null;
  const candidates = explicit ? [explicit]
    : [path.join(__dirname, "ship-kit-bridge.json"), path.join(WORKSPACE, "ship-kit-bridge.json")];
  let cfgPath = null;
  for (const p of candidates) { try { if (fs.statSync(p).isFile()) { cfgPath = p; break; } } catch (e) {} }
  if (!cfgPath) { if (explicit) die("конфиг не найден: " + explicit); return; }
  let o = null;
  try { o = JSON.parse(fs.readFileSync(cfgPath, "utf8")); } catch (e) {
    if (explicit) die("конфиг не парсится (JSON): " + cfgPath + " — " + e.message);
    configWarn("битый JSON, игнорирую: " + cfgPath); return;
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) {
    if (explicit) die("конфиг " + cfgPath + ": верхний уровень не объект");
    configWarn("верхний уровень не объект, игнорирую: " + cfgPath); return;
  }
  CONFIG.path = cfgPath;
  for (const k of Object.keys(o)) if (k !== "editors") configWarn("неизвестный ключ «" + k + "» — игнорирую");
  const ed = o.editors;
  if (ed === undefined || ed === null) return;
  if (typeof ed !== "object" || Array.isArray(ed)) {
    if (explicit) die("конфиг " + cfgPath + ": editors не объект");
    configWarn("editors не объект, весь ключ игнорирую"); return;
  }
  for (const name of Object.keys(ed)) {
    const val = ed[name];
    if (val === null) { delete EDITORS[name]; continue; }
    const bad = msg => configWarn("редактор «" + name + "»: " + msg + " — скип");
    if (!val || typeof val !== "object" || Array.isArray(val)) { bad("нужен объект {cli, apps?}"); continue; }
    if (!validCli(val.cli)) { bad("cli — непустая строка"); continue; }
    let apps = val.apps === undefined ? [] : val.apps;
    if (!Array.isArray(apps) || !apps.every(a => typeof a === "string" && (a.charAt(0) === "/" ? (a.endsWith(".app") && a.length < 512) : validEditorName(a)))) { bad("apps — массив имён или абсолютных .app-путей"); continue; }
    if (!validEditorName(name)) { bad("имя вне алфавита A-Za-z0-9 ._-"); continue; }
    EDITORS[name] = { cli: val.cli, apps: apps };
  }
}
const ALLOW_ORIGIN = ARG["allow-origin"] || "*";

function log() { console.log.apply(console, ["[bridge]"].concat([].slice.call(arguments))); }
function die(msg) { console.error("[bridge] " + msg); process.exit(1); }

/* ── ПАРСЕР план-файлов (детерминированный, канон run-state 5.10) ────── */
function parsePlan(text) {
  const slots = [], journal = [];
  const lines = String(text).split("\n");
  let sec = null;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (/^##\s*Реестр слотов/.test(ln)) { sec = "reg"; continue; }
    if (/^##\s*Журнал/.test(ln)) { sec = "log"; continue; }
    if (sec === "reg") {
      if (ln.charAt(0) === "|") {
        const cells = ln.split("|");
        if (cells.length >= 6) {
          const c1 = cells[1].trim(), c2 = cells[2].trim(), c3 = cells[3].trim(), c4 = cells[4].trim();
          if (c1 && !/^-+$/.test(c1) && c1 !== "слот") {
            slots.push({ slot: c1, status: c2, wait: c3 || "—", att: c4 || "—" });
          }
        }
      }
    } else if (sec === "log") {
      const m = ln.match(/^(\d{4}-\d\d-\d\d \d\d:\d\d) · (.+)$/);
      if (m) journal.push({ ts: m[1], text: m[2] });
    }
  }
  return { slots, journal };
}
function queueOf(p) {
  return p.slots.filter(function (s) { return s.status === "ждёт человека"; });
}
function lastWaitTs(p) {
  let ts = "—";
  for (let i = 0; i < p.journal.length; i++) if (/^ждёт:/.test(p.journal[i].text)) ts = p.journal[i].ts;
  return ts;
}

/* ── скан корня прогонов: <КЛЮЧ>/plan.md · gates/ · issues.md · archive/ ── */
function scanRoot() {
  const runs = [];
  let entries = [];
  try { entries = fs.readdirSync(ROOT, { withFileTypes: true }); } catch (e) { return { runs: [] }; }
  for (const d of entries) {
    if (!d.isDirectory() || d.name === "gates" || d.name === "archive") continue;
    const dir = path.join(ROOT, d.name);
    let planText = null;
    try { planText = fs.readFileSync(path.join(dir, "plan.md"), "utf8"); } catch (e) { continue; }
    const p = parsePlan(planText);
    let issues = false;
    try { issues = fs.statSync(path.join(dir, "issues.md")).size > 0; } catch (e) {}
    runs.push({
      key: d.name,
      slots: p.slots,
      journal: p.journal,
      queue: queueOf(p).map(function (s) { return { slot: s.slot, wait: s.wait, since: lastWaitTs(p) }; }),
      gates: [],
      issues: issues,
      archived: false
    });
  }
  // токены гейтов — общий каталог gates/, привязка по полю run
  let gateNames = [];
  try { gateNames = fs.readdirSync(path.join(ROOT, "gates")).filter(n => n.endsWith(".json")); } catch (e) {}
  for (const n of gateNames) {
    const g = { file: n, run: null, slot: null, cls: null };
    try { Object.assign(g, JSON.parse(fs.readFileSync(path.join(ROOT, "gates", n), "utf8"))); } catch (e) {}
    const r = runs.find(function (x) { return x.key === g.run; });
    if (r) r.gates.push({ file: n, slot: g.slot || "?", cls: g.cls || "?" });
  }
  // архив закрытых прогонов
  let arch = [];
  try {
    arch = fs.readdirSync(path.join(ROOT, "archive"), { withFileTypes: true })
      .filter(d => d.isDirectory()).map(d => d.name);
  } catch (e) {}
  for (const k of arch) {
    const r = runs.find(function (x) { return x.key === k; });
    if (r) r.archived = true;
    else runs.push({ key: k, slots: [], journal: [], queue: [], gates: [], issues: false, archived: true });
  }
  runs.sort((a, b) => (a.key < b.key ? -1 : 1));
  return { runs };
}

/* ── диффы состояния → уведомления ───────────────────────────────────── */
function diffRuns(A, B) {
  const ev = [];
  if (!A) return ev;
  const am = {};
  A.runs.forEach(r => { am[r.key] = r; });
  B.runs.forEach(r => {
    const o = am[r.key];
    if (!o) { ev.push({ k: r.archived ? "ok" : "info", run: r.key, text: r.archived ? "прогон закрыт и заархивирован" : "появился прогон" }); return; }
    if (o.archived !== r.archived && r.archived) ev.push({ k: "ok", run: r.key, text: "прогон закрыт и заархивирован" });
    const om = {};
    o.slots.forEach(s => { om[s.slot + "|" + s.att] = s; });
    r.slots.forEach(s => {
      const os = om[s.slot + "|" + s.att];
      if (!os) { ev.push({ k: "info", run: r.key, text: "дописан слот " + s.slot + " (" + s.att + ")" }); return; }
      if (os.status !== s.status) {
        if (s.status === "выполнен") ev.push({ k: "ok", run: r.key, text: "слот закрыт: " + s.slot });
        else if (s.status === "ждёт человека") ev.push({ k: "wait", run: r.key, text: "ждёт тебя: " + s.slot + " — " + s.wait });
        else if (os.status === "ждёт человека") ev.push({ k: "ok", run: r.key, text: "ожидание погашено: " + s.slot });
        else ev.push({ k: "info", run: r.key, text: s.slot + ": " + os.status + " → " + s.status });
      }
    });
    for (let i = o.journal.length; i < r.journal.length; i++) {
      const tx = r.journal[i].text;
      if (/^квитанция/.test(tx)) ev.push({ k: "ok", run: r.key, text: tx });
      else if (/FAILURE/.test(tx)) ev.push({ k: "err", run: r.key, text: tx });
      else if (/^ждёт:/.test(tx)) ev.push({ k: "wait", run: r.key, text: "строка ожидания: " + tx });
      else if (/^DoD: met/.test(tx)) ev.push({ k: "ok", run: r.key, text: "DoD: met — прогон закрыт" });
    }
    const og = o.gates.map(g => g.file);
    r.gates.forEach(g => { if (og.indexOf(g.file) < 0) ev.push({ k: "info", run: r.key, text: "токен в полёте: " + g.file }); });
    o.gates.forEach(g => { if (!r.gates.find(x => x.file === g.file)) ev.push({ k: "ok", run: r.key, text: "токен погашен: " + g.file }); });
  });
  return ev;
}

/* ── состояние + watcher ─────────────────────────────────────────────── */
let STATE = null;
let scanTimer = null;
let sseClients = new Set();

function broadcastSSE(obj) {
  const data = "data: " + JSON.stringify(obj) + "\n\n";
  for (const res of sseClients) { try { res.write(data); } catch (e) {} }
}
function rescan() {
  const s = scanRoot();
  const ev = diffRuns(STATE, s);
  STATE = s;
  if (ev.length) broadcastSSE({ t: "delta", events: ev, state: s });
}
function scheduleScan() {
  if (scanTimer) return;
  scanTimer = setTimeout(() => { scanTimer = null; rescan(); }, 150);
}
function startWatcher() {
  let w = null;
  try { w = fs.watch(ROOT, { recursive: true }, scheduleScan); } catch (e) {}
  if (!w) setInterval(rescan, 1500);
  w && w.on("error", () => { try { w.close(); } catch (e) {} });
  rescan();
}

/* ── терминал: режимы ────────────────────────────────────────────────── */
const TERM = {
  mode: null, child: null, clients: new Set(),
  decoder: new StringDecoder("utf8"),
  outFile: path.join(os.tmpdir(), "ship-kit-bridge-" + process.pid + ".term.log"),
  tailPos: 0, tailTimer: null,
  buf: [], bufLen: 0, BUF_MAX: 48000, lastDeadNotice: 0
};
function bufPush(text) {
  TERM.buf.push(text); TERM.bufLen += text.length;
  while (TERM.bufLen > TERM.BUF_MAX && TERM.buf.length) TERM.bufLen -= TERM.buf.shift().length;
}
function termBroadcast(text, opts) {
  if (!text) return;
  if (!(opts && opts.nobuf)) bufPush(text);
  for (const c of TERM.clients) wsSend(c, text);
}
function tmuxExec(args, cb) {
  execFile("tmux", args, { timeout: 5000 }, (err, so, se) => { if (cb) cb(err, so, se); });
}
const KEYS = [
  ["\r", "Enter"], ["\n", "Enter"], ["\t", "Tab"], ["\x7f", "BSpace"],
  ["\x1b[A", "Up"], ["\x1b[B", "Down"], ["\x1b[C", "Right"], ["\x1b[D", "Left"],
  ["\x1bOA", "Up"], ["\x1bOB", "Down"], ["\x1bOC", "Right"], ["\x1bOD", "Left"],
  ["\x1b[3~", "Delete"], ["\x1b[5~", "PageUp"], ["\x1b[6~", "PageDown"],
  ["\x1b[H", "Home"], ["\x1b[F", "End"], ["\x1b[1~", "Home"], ["\x1b[4~", "End"],
  ["\x03", "C-c"], ["\x04", "C-d"], ["\x15", "C-u"], ["\x12", "C-r"], ["\x01", "C-a"],
  ["\x05", "C-e"], ["\x0c", "C-l"], ["\x17", "C-w"], ["\x0b", "C-k"]
];
function tmuxInput(data) {
  // разбить поток на именованные клавиши и литеральные куски
  let i = 0, lit = "";
  const flush = () => {
    if (lit) { tmuxExec(["send-keys", "-t", SESSION, "-l", lit]); lit = ""; }
  };
  while (i < data.length) {
    let hitName = null, hitLen = 0;
    for (const pair of KEYS) {
      if (data.startsWith(pair[0], i)) { hitName = pair[1]; hitLen = pair[0].length; break; }
    }
    if (hitName) {
      flush();
      tmuxExec(["send-keys", "-t", SESSION, hitName]);
      i += hitLen;
    } else {
      lit += data[i];
      i++;
    }
  }
  flush();
}
function childInput(data) {
  if (TERM.child && TERM.child.stdin && TERM.child.stdin.writable) { TERM.child.stdin.write(data); return; }
  // ввод в мёртвую сессию молча терялся — печатать было «не видно» без всякого объяснения
  const now = Date.now();
  if (now - TERM.lastDeadNotice > 4000) {
    TERM.lastDeadNotice = now;
    termBroadcast("\r\n\x1b[90m[мост: сессия завершена — вводу некуда; ⟳ сессия или POST /term/restart]\x1b[0m\r\n", { nobuf: true });
  }
}
function termInput(data) {
  if (TERM.mode === "tmux") tmuxInput(data);
  else childInput(data);
}
function startTail() {
  try {
    const st = fs.statSync(TERM.outFile);
    TERM.tailPos = st.size; // начинаем с текущего конца (снимок экрана шлём отдельно)
  } catch (e) { TERM.tailPos = 0; }
  const read = () => {
    try {
      const st = fs.statSync(TERM.outFile);
      if (st.size > TERM.tailPos) {
        const fd = fs.openSync(TERM.outFile, "r");
        const len = st.size - TERM.tailPos;
        const buf = Buffer.allocUnsafe(len);
        fs.readSync(fd, buf, 0, len, TERM.tailPos);
        fs.closeSync(fd);
        TERM.tailPos += len;
        termBroadcast(TERM.decoder.write(buf));
      }
    } catch (e) {}
  };
  TERM.tailTimer = setInterval(read, 120);
  try { fs.watch(TERM.outFile, read); } catch (e) {}
}
function probe(bin, args) {
  try { return spawnSync(bin, args, { timeout: 3000 }).status === 0; } catch (e) { return false; }
}
function tclWord(w) {
  if (/^[A-Za-z0-9_./:=,-]+$/.test(w)) return w;
  return "{" + String(w).replace(/([{}\\])/g, "\\$1") + "}";
}
function termStart() {
  if (TERM.child) { try { TERM.child.kill(); } catch (e) {} TERM.child = null; }
  if (TERM.tailTimer) clearInterval(TERM.tailTimer);
  TERM.buf = []; TERM.bufLen = 0;
  termBroadcast("\x1b[2J\x1b[H", { nobuf: true }); // подключённые клиенты начинают с чистого экрана
  let mode = MODE;
  if (mode === "auto") {
    mode = "child";
    if (probe("tmux", ["-V"])) mode = "tmux";
    else if (probe("expect", ["-c", "puts ok"])) mode = "expect";
    else if (process.platform !== "darwin" && probe("script", ["-qfec", "true", "/dev/null"])) mode = "script";
  }
  TERM.mode = mode;
  const env = Object.assign({}, process.env, { TERM: "xterm-256color", COLUMNS: "120", LINES: "34" });
  // без UTF-8-локали readline в PTY разбирает кириллицу побайтово — каша в эхе и перерисовках
  if (!env.LANG && !env.LC_ALL) env.LANG = process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8";
  if (mode === "tmux") {
    // всегда (пере)цепляем pipe-pane к нашему файлу и шлём снимок экрана:
    // сессия могла жить до моста или остаться от прошлого запуска
    tmuxExec(["has-session", "-t", SESSION], (err) => {
      const attach = () => {
        tmuxExec(["pipe-pane", "-t", SESSION, "cat >> " + JSON.stringify(TERM.outFile)], () => {
          tmuxExec(["capture-pane", "-p", "-t", SESSION, "-S", "-200", "-E", "-"], (e2, so) => {
            if (so) termBroadcast("\x1b[H\x1b[2J" + so);
            startTail();
          });
        });
      };
      if (err) {
        tmuxExec(["new-session", "-d", "-s", SESSION, "-x", "120", "-y", "34"].concat(CMD), attach);
      } else attach();
    });
  } else if (mode === "expect") {
    TERM.child = spawn("expect", ["-c", "spawn " + CMD.map(tclWord).join(" ") + "; interact"],
      { cwd: WORKSPACE, env });
    wireChild();
  } else if (mode === "script") {
    const bin = TERM.scriptBin || "script";
    const args = process.platform === "darwin"
      ? ["-q", "/dev/null"].concat(CMD) // BSD script: только запуск человеком из терминала
      : ["-qfc", CMD.join(" "), "/dev/null"];
    TERM.child = spawn(bin, args, { cwd: WORKSPACE, env });
    wireChild();
  } else {
    TERM.child = spawn(CMD[0], CMD.slice(1), { cwd: WORKSPACE, env });
    wireChild();
  }
  function wireChild() {
    TERM.child.stdout.on("data", b => termBroadcast(TERM.decoder.write(b)));
    TERM.child.stderr.on("data", b => termBroadcast(TERM.decoder.write(b)));
    TERM.child.on("exit", (code) => {
      termBroadcast("\r\n\x1b[90m[мост: сессия завершена, код " + code + " — POST /term/restart]\x1b[0m\r\n");
    });
  }
}
function termResize(cols, rows) {
  if (TERM.mode !== "tmux") return;
  tmuxExec(["resize-pane", "-t", SESSION, "-x", String(cols), "-y", String(rows)]);
}

/* ── WebSocket: минимальный RFC6455-сервер ──────────────────────────── */
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
function wsAccept(key) {
  return crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
}
function wsSendRaw(socket, buf) {
  try { socket.write(buf); } catch (e) {}
}
function wsSend(socket, text) {
  // чанками ≤ 16 КБ — только короткая длина (без 64-бит path);
  // граница чанка откатывается до начала кодпоинта: разрезанный UTF-8 = невалидный кадр,
  // браузер обязан закрыть соединение с 1007 (Safari так и делал — «перемигивание» чипа)
  const total = Buffer.from(text, "utf8");
  let off = 0;
  do {
    let end = Math.min(off + 16384, total.length);
    if (end < total.length) while (end > off + 1 && (total[end] & 0xC0) === 0x80) end--;
    const chunk = total.slice(off, end);
    off = end;
    const len = chunk.length;
    let head;
    if (len < 126) head = Buffer.from([0x81, len]);
    else { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(len, 2); }
    wsSendRaw(socket, Buffer.concat([head, chunk]));
  } while (off < total.length);
}
function wsPong(socket, payload) {
  const head = Buffer.from([0x8A, payload.length]);
  wsSendRaw(socket, Buffer.concat([head, payload]));
}
function wsClose(socket) {
  try { socket.write(Buffer.from([0x88, 0])); socket.end(); } catch (e) {}
}
function handleTermWS(req, socket) {
  const key = req.headers["sec-websocket-key"];
  if (!key) { socket.destroy(); return; }
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\nConnection: Upgrade\r\n" +
    "Sec-WebSocket-Accept: " + wsAccept(key) + "\r\n\r\n");
  socket.setNoDelay(true);
  TERM.clients.add(socket);
  const ping = setInterval(() => wsSendRaw(socket, Buffer.from([0x89, 0])), 20000); // keepalive: зомби-сокет после сна/полуоткрытия умирает быстро, браузер понгует сам
  // снапшот: в expect/child/script вывод до первого клиента терялся —
  // страница подключалась к пустому экрану без промпта и истории
  if (TERM.buf.length) wsSend(socket, "\x1b[2J\x1b[H" + TERM.buf.join(""));
  socket.on("close", () => { TERM.clients.delete(socket); clearInterval(ping); });
  socket.on("error", () => { TERM.clients.delete(socket); clearInterval(ping); });
  let buf = Buffer.alloc(0), frag = null;
  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) break;
      const b0 = buf[0], b1 = buf[1];
      const fin = b0 & 0x80, op = b0 & 0x0f;
      const masked = b1 & 0x80;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) break; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) break; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 1048576) { wsClose(socket); return; }
      let mask = null;
      if (masked) { if (buf.length < off + 4) break; mask = buf.slice(off, off + 4); off += 4; }
      if (buf.length < off + len) break;
      let payload = buf.slice(off, off + len);
      if (mask) {
        const u = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) u[i] = payload[i] ^ mask[i & 3];
        payload = u;
      }
      buf = buf.slice(off + len);
      if (op === 8) { wsClose(socket); return; }
      if (op === 9) { wsPong(socket, payload); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 2 || op === 0) {
        const part = payload.toString("utf8");
        if (op === 0 && frag !== null) {
          frag += part;
          if (fin) { const t = frag; frag = null; onTermMessage(t); }
        } else if (fin) {
          if (op === 0) frag = part;
          else onTermMessage(part);
        } else frag = part;
      }
    }
  });
}
function onTermMessage(text) {
  // управляющие сообщения — JSON {"op":...}; остальное — ввод в терминал
  if (text.charCodeAt(0) === 0x7b) {
    try {
      const o = JSON.parse(text);
      if (o && o.op === "resize" && Array.isArray(o.size)) { termResize(o.size[0] | 0, o.size[1] | 0); return; }
      if (o && o.op === "restart") { termStart(); return; }
    } catch (e) { /* не JSON — упадём в ввод */ }
  }
  termInput(text);
}

/* ── HTTP ────────────────────────────────────────────────────────────── */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".json": "application/json" };
function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", ALLOW_ORIGIN);
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
}
function authOK(req, url) {
  if (!TOKEN) return true;
  const h = req.headers.authorization || "";
  if (h === "Bearer " + TOKEN) return true;
  return (url.query.token || "") === TOKEN;
}
function readBody(req, cb) {
  let b = "";
  req.on("data", c => { b += c; if (b.length > 65536) req.destroy(); });
  req.on("end", () => { let o = null; try { o = JSON.parse(b); } catch (e) {} cb(o, b); });
}
function json(res, code, obj) {
  cors(res);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}
function serveStatic(res, file) {
  const resolved = path.resolve(file);
  if (resolved !== PAGES && !resolved.startsWith(PAGES + path.sep)) { res.writeHead(403); res.end("forbidden"); return; }
  fs.readFile(resolved, (err, data) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("not found"); return; }
    cors(res);
    res.writeHead(200, { "Content-Type": MIME[path.extname(resolved)] || "application/octet-stream" });
    res.end(data);
  });
}
function cliOnPath(bin) {
  try { return spawnSync("sh", ["-c", 'command -v "$1"', "sh", bin], { timeout: 3000 }).status === 0; } catch (e) { return false; }
}
function appPath(a) {
  // абсолютный путь до .app (кастомные каталоги Toolbox) или имя в стандартных каталогах
  if (a.charAt(0) === "/") return a.endsWith(".app") && fs.existsSync(a) ? a : null;
  for (const base of ["/Applications", path.join(os.homedir(), "Applications")]) {
    const p = path.join(base, a + ".app");
    if (fs.existsSync(p)) return p;
  }
  return null;
}
function spawnOpen(res, cmd, args, apps) {
  // ответ только после проверки: CLI нет в PATH → на macOS фолбэк open -a <приложение>;
  // нет ни CLI, ни приложения — честная 503 (spawn-ошибка асинхронна, после json её уже не поймать)
  if (!cliOnPath(cmd)) {
    const app = process.platform === "darwin" && apps ? apps.map(appPath).find(Boolean) : null;
    if (app) {
      log("open: CLI " + cmd + " не найден → open -a " + path.basename(app, ".app"));
      cmd = "open"; args = ["-a", app].concat(args);
    } else {
      json(res, 503, { ok: false, error: cmd + " не найден в PATH" + (apps && apps.length ? ", приложение тоже не установлено (" + apps.join(", ") + ")" : "") });
      return;
    }
  }
  if (DRY_OPEN) { json(res, 200, { ok: true, dry: true, cmd: [cmd].concat(args).join(" ") }); return; }
  try {
    const c = spawn(cmd, args, { detached: true, stdio: "ignore", cwd: WORKSPACE });
    c.on("error", e => log("open failed:", cmd, String(e.message)));
    c.unref();
    json(res, 200, { ok: true, cmd: [cmd].concat(args).join(" ") });
  } catch (e) { json(res, 500, { ok: false, error: String(e.message) }); }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  const p = decodeURIComponent(url.pathname);
  if (req.method === "OPTIONS") { cors(res); res.writeHead(204); res.end(); return; }

  if (req.method === "GET" && (p === "/" || p === "/index.html")) {
    const live = path.join(PAGES, "ship-kit-live.html");
    if (fs.existsSync(live)) serveStatic(res, live);
    else {
      cors(res);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      const list = fs.existsSync(PAGES)
        ? fs.readdirSync(PAGES).filter(n => n.endsWith(".html")).map(n => '<li><a href="/' + n + '">' + n + "</a></li>").join("")
        : "";
      res.end("<meta charset='utf-8'><title>ship-kit bridge</title><h2>ship-kit bridge " + VERSION + "</h2><ul>" + list + "</ul><p>Режим терминала: " + TERM.mode + " · прогонов: " + (STATE ? STATE.runs.length : 0) + "</p>");
    }
    return;
  }
  if (req.method === "GET" && MIME[path.extname(p)]) { serveStatic(res, path.join(PAGES, p)); return; }

  if (req.method === "GET" && p === "/state") {
    if (!authOK(req, url)) { json(res, 401, { error: "bad token" }); return; }
    json(res, 200, {
      version: VERSION, mode: TERM.mode, session: SESSION, workspace: WORKSPACE,
      runsRoot: ROOT, runs: STATE ? STATE.runs : [],
      config: CONFIG.path ? { path: CONFIG.path, warnings: CONFIG.warnings } : null,
      editors: Object.keys(EDITORS)
    });
    return;
  }
  if (req.method === "GET" && p === "/events") {
    if (!authOK(req, url)) { json(res, 401, { error: "bad token" }); return; }
    cors(res);
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write("retry: 2000\n\n");
    res.write("data: " + JSON.stringify({ t: "full", state: STATE, mode: TERM.mode, workspace: WORKSPACE }) + "\n\n");
    sseClients.add(res);
    const hb = setInterval(() => { try { res.write(": hb\n\n"); } catch (e) {} }, 15000);
    req.on("close", () => { clearInterval(hb); sseClients.delete(res); });
    return;
  }
  if (req.method === "POST" && (p === "/term/type" || p === "/term/restart")) {
    if (!authOK(req, url)) { json(res, 401, { error: "bad token" }); return; }
    readBody(req, (o) => {
      if (p === "/term/restart") { termStart(); json(res, 200, { ok: true, mode: TERM.mode }); return; }
      const text = o && typeof o.text === "string" ? o.text : "";
      if (text) termInput(text); // Enter не добавляется — договорённость с человеком
      json(res, 200, { ok: true, typed: text.length });
    });
    return;
  }
  if (req.method === "POST" && (p === "/open/ide" || p === "/open/terminal")) {
    if (!authOK(req, url)) { json(res, 401, { error: "bad token" }); return; }
    readBody(req, (o) => {
      const target = (o && o.path) || WORKSPACE;
      const resolved = path.resolve(target);
      if (resolved !== WORKSPACE && !resolved.startsWith(WORKSPACE + path.sep)) { json(res, 403, { error: "path outside workspace" }); return; }
      if (p === "/open/ide") {
        const editor = (o && o.editor) || "zed";
        const ed = EDITORS[editor];
        if (!ed) { json(res, 400, { error: "editor not in allowlist", allow: Object.keys(EDITORS) }); return; }
        spawnOpen(res, ed.cli, [resolved], ed.apps);
      } else {
        if (process.platform === "darwin") spawnOpen(res, "open", ["-a", "Terminal", resolved]);
        else spawnOpen(res, "wezterm", ["start", "--cwd", resolved]);
      }
    });
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("not found");
});

server.on("upgrade", (req, socket) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/term" && authOK(req, url)) handleTermWS(req, socket);
  else socket.destroy();
});

/* ── main ────────────────────────────────────────────────────────────── */
function main() {
  if (!fs.existsSync(WORKSPACE)) die("workspace не найден: " + WORKSPACE);
  loadConfig();
  server.listen(PORT, HOST, () => {
    log("ship-kit bridge " + VERSION);
    log("страница:      http://" + HOST + ":" + PORT + "/");
    log("терминал:      ws://" + HOST + ":" + PORT + "/term · режим " + MODE + " → " + (TERM.mode || "?"));
    log("план-файлы:    " + ROOT);
    log("команда:       " + CMD.join(" "));
    log("конфиг:        " + (CONFIG.path ? CONFIG.path + " · редакторов: " + Object.keys(EDITORS).length : "не найден — встроенные дефолты"));
    if (TOKEN) log("токен:         включён (Bearer или ?token=)");
    if (DRY_OPEN) log("open:          dry-run");
  });
  startWatcher();
  termStart();
}
if (require.main === module) main();
module.exports = { parsePlan, queueOf, lastWaitTs, scanRoot, diffRuns };
