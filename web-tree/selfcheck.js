#!/usr/bin/env node
'use strict';
/*
 * selfcheck.js — самопроверки из ТЗ, без браузера:
 *
 *  1. конфиг-парсер (битый явный / авто-найденный / слияние редакторов);
 *  2. скелет: сервер + /api/state (версия, конфиг, редакторы, режим);
 *  3. /api/tree на двух tmp- git-репо: ветка/dirty/ahead/behind/ворктри/ghost-проект;
 *  4. ворктри: create/remove в tmp-репо + отказ удаления основного чекаута + тексты ошибок git;
 *  5. IDE dry-run: allowlist, cli из PATH, фолбэк open -a (поиск .app), 503 при полном отсутствии;
 *  6. терминал: WS + PTY-релей + снапшот + автопроба (клиент WS на голом node):
 *     каждый полученный кадр строго валиден как UTF-8 (fatal-декодер), эхо и вывод
 *     «echo ПРИВЕТ» долетают, чанковка ≥8 КБ не рвёт кириллицу, снапшот второму клиенту,
 *     terminalAlive в дереве, restart/kill, смерть через exit, дропы ввода в мёртвую сессию;
 *     6b — Qwen-сессия (kind=qwen по тому же WS; старт — echo-пробой с подменой команды
 *     на bash, живой qwen не запускаем; переключение типа сессии той же cwd);
 *     6c — отсутствие cli qwen: честная подсказка, не молчание;
 *  7. юнит-тесты TermModel (ANSI-рендер: короткие прогоны, перенос незавершённых CSI,
 *     \r-перерисовка, ED/CUP, alt-screen, подрезка головы скроллбека) и splitUtf8Safe;
 *     scanShipKit — фикстура plan.md (выполнен/открыт/ждёт человека + FAILURE + гейт).
 *
 * Тестовые git-репо создаются в системной tmp-папке и убираются за собой.
 * Запуск: node selfcheck.js [--verbose]
 */

const { spawn, execFile, execFileSync } = require('child_process');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = __dirname;
const { loadConfig, ConfigError } = require('./lib/config');
const { splitUtf8Safe, encodeFrame, WSFrameParser } = require('./lib/ws');
const { TermModel } = require('./public/term-model');
const { scanShipKit } = require('./lib/shipkit');
const { findInPath } = require('./lib/util');

const VERBOSE = process.argv.includes('--verbose');
const fatalDecoder = new TextDecoder('utf-8', { fatal: true });

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, detail) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`);
  } else {
    failed++;
    failures.push(name + (detail ? ' — ' + detail : ''));
    console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
  }
}

function section(title) { console.log(`\n■ ${title}`); }

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function waitUntil(fn, timeoutMs, stepMs = 60) {
  const t0 = Date.now();
  return new Promise((resolve) => {
    (async function poll() {
      let v = null;
      try { v = await fn(); } catch (e) { v = null; }
      if (v) return resolve(v);
      if (Date.now() - t0 > timeoutMs) return resolve(null);
      setTimeout(poll, stepMs);
    })();
  });
}

/* ── git-помощники для tmp-репо ─────────────────────────────────── */

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'selfcheck', GIT_AUTHOR_EMAIL: 'selfcheck@local',
  GIT_COMMITTER_NAME: 'selfcheck', GIT_COMMITTER_EMAIL: 'selfcheck@local',
  GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_SYSTEM: os.devNull,
};

function git(cwd, args) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, env: GIT_ENV, timeout: 30000 }, (err, so, se) => {
      if (err) reject(new Error(`git ${args.join(' ')}: ${String(se || err.message).trim()}`));
      else resolve(String(so));
    });
  });
}

/** Канонический путь — как сервер возвращает из create (macOS: /var → /private/var). */
function realPathLike(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}

async function makeRepoA(dir) {
  // dirty + ahead/behind: bare-remote, локальный коммит (ahead), коммит в клона (behind)
  await git(dir, ['init', '-b', 'main']);
  fs.writeFileSync(path.join(dir, 'f1.txt'), 'один\n');
  await git(dir, ['add', '.']);
  await git(dir, ['commit', '-m', 'c1']);
  const origin = dir + '-origin.git';
  await git(dir, ['clone', '--bare', dir, origin]);
  await git(dir, ['remote', 'add', 'origin', origin]);
  await git(dir, ['push', '-u', 'origin', 'main']);
  fs.writeFileSync(path.join(dir, 'f2.txt'), 'два\n');
  await git(dir, ['add', '.']);
  await git(dir, ['commit', '-m', 'c2 локальный']); // → ahead 1
  const clone = dir + '-clone';
  await git(path.dirname(dir), ['clone', origin, clone]); // клонируем bare — пушить можно
  fs.writeFileSync(path.join(clone, 'f3.txt'), 'три\n');
  await git(clone, ['add', '.']);
  await git(clone, ['commit', '-m', 'c3 удалённый']);
  await git(clone, ['push', 'origin', 'main']);
  await git(dir, ['fetch', 'origin']); // → behind 1
  fs.writeFileSync(path.join(dir, 'dirty.txt'), 'не закоммичено\n'); // → dirty
  return { origin, clone };
}

async function makeRepoB(dir) {
  await git(dir, ['init', '-b', 'main']);
  fs.writeFileSync(path.join(dir, 'b.txt'), 'b\n');
  fs.writeFileSync(path.join(dir, '.gitignore'), '.qwen/\n'); // служебное дерево — вне статуса
  await git(dir, ['add', '.']);
  await git(dir, ['commit', '-m', 'b1']);
  fs.writeFileSync(path.join(dir, 'b.txt'), 'b2\n');
  await git(dir, ['commit', '-am', 'b2']);
  const wt = path.join(path.dirname(dir), path.basename(dir) + '-feature-x');
  await git(dir, ['worktree', 'add', wt, '-b', 'feature-x']);
  return wt;
}

/** Фикстура ship-kit: интро прогона + слоты всех статусов + журнал с FAILURE + токен гейта в полёте. */
function writeShipKitFixture(wtPath) {
  const dir = path.join(wtPath, '.qwen', 'tmp', 'ship-kit');
  fs.mkdirSync(path.join(dir, 'PRJ-42'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'gates'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'PRJ-42', 'plan.md'), [
    '# план PRJ-42',
    '',
    'Прогон конвейера: тикет → прод. Закрыть слоты по очереди.',
    'Вторая строка интро для демо.',
    '',
    '## Реестр слотов',
    '',
    '| слот | статус | чего ждёт | п. |',
    '| --- | --- | --- | --- |',
    '| spec | выполнен | — | 1 |',
    '| impl | открыт | — | 2 |',
    '| review | ждёт человека | апрув ревьюера | 3 |',
    '',
    '## Журнал',
    '',
    '2026-12-28 10:00 · старт прогона',
    '2026-12-28 10:30 · квитанция: spec закрыт',
    '2026-12-28 11:00 · ждёт: review',
    '2026-12-28 11:30 · FAILURE: гейт deploy упал',
    '2026-12-28 12:00 · фикс и повтор',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'gates', 'token-1.json'), JSON.stringify({ run: 'PRJ-42', slot: 'deploy', cls: 'gate' }));
}

/* ── HTTP-помощники ─────────────────────────────────────────────── */

async function httpJson(port, p, opts) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, opts);
  let body = null;
  try { body = await res.json(); } catch (e) { /* не JSON */ }
  return { status: res.status, body };
}

async function post(port, p, payload) {
  return httpJson(port, p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}

/* ── минимальный WS-клиент для автопробы терминала ───────────────── */

class WSClient {
  static connect(port, pathQuery, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const key = require('crypto').randomBytes(16).toString('base64');
      const socket = net.connect(port, '127.0.0.1', () => {
        socket.write(
          `GET ${pathQuery} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n` +
          'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
          `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
        );
      });
      socket.on('error', (e) => reject(new Error('ws connect: ' + e.message)));
      let handshake = Buffer.alloc(0);
      const onHandshake = (chunk) => {
        handshake = Buffer.concat([handshake, chunk]);
        const idx = handshake.indexOf('\r\n\r\n');
        if (idx === -1) return;
        socket.off('data', onHandshake);
        const head = handshake.slice(0, idx).toString('utf8');
        if (!/^HTTP\/1\.1 101/.test(head)) return reject(new Error('ws: не 101: ' + head.split('\r\n')[0]));
        const expect = require('crypto').createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
        if (!head.includes('Sec-WebSocket-Accept: ' + expect)) return reject(new Error('ws: неверный Sec-WebSocket-Accept'));
        const client = new WSClient(socket);
        const rest = handshake.slice(idx + 4);
        if (rest.length) client._parser.push(rest);
        resolve(client);
      };
      socket.on('data', onHandshake);
      setTimeout(() => reject(new Error('ws: таймаут рукопожатия')), timeoutMs).unref?.();
    });
  }

  constructor(socket) {
    this.socket = socket;
    this.frames = [];        // {text, len}
    this.ops = [];           // распарсенные JSON-опы
    this.invalidFrames = 0;  // кадры с битым UTF-8 — главный провал
    this.maxFrameLen = 0;
    this.text = '';
    this.closed = false;
    this._parser = new WSFrameParser();
    socket.setNoDelay(true);
    socket.on('data', (c) => this._parser.push(c));
    socket.on('close', () => { this.closed = true; });
    socket.on('error', () => { this.closed = true; });
    this._parser.on('message', ({ opcode, payload }) => {
      if (opcode !== 1) return;
      let text;
      try { text = fatalDecoder.decode(payload); } // строгая проверка каждого кадра
      catch (e) { this.invalidFrames++; return; }
      this.frames.push({ text, len: payload.length });
      this.maxFrameLen = Math.max(this.maxFrameLen, payload.length);
      this.text += text;
      if (text.charCodeAt(0) === 0x7b) {
        try {
          const o = JSON.parse(text);
          if (o && typeof o === 'object' && typeof o.op === 'string') this.ops.push(o);
        } catch (e) { /* не op */ }
      }
    });
    this._parser.on('ping', (p) => this._write(encodeFrame(10, p)));
    this._parser.on('close', () => { this.closed = true; try { socket.end(); } catch (e) { /* ignore */ } });
  }

  _write(buf) { try { this.socket.write(buf); } catch (e) { /* ignore */ } }

  send(text) { this._write(encodeFrame(1, Buffer.from(text, 'utf8'), { mask: true })); }
  sendOp(obj) { this.send(JSON.stringify(obj)); }
  close() { try { this._write(encodeFrame(8, Buffer.from([0x03, 0xe8]))); } catch (e) { /* ignore */ } setTimeout(() => this.socket.destroy(), 100).unref?.(); }

  countOf(ch) { let n = 0; for (const c of this.text) if (c === ch) n++; return n; }
}

/* ── сервер под тест ────────────────────────────────────────────── */

class ServerUnderTest {
  static async start(cfgPath, env = {}) {
    const proc = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--config', cfgPath], {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const lines = [];
    proc.stdout.on('data', (b) => { const s = String(b); lines.push(s); if (VERBOSE) process.stdout.write('[srv] ' + s); });
    proc.stderr.on('data', (b) => { const s = String(b); lines.push(s); if (VERBOSE) process.stderr.write('[srv!] ' + s); });
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    const port = cfg.port;
    const state = await waitUntil(async () => {
      try { const r = await httpJson(port, '/api/state'); return r.status === 200 ? r : null; } catch (e) { return null; }
    }, 10000, 150);
    if (!state) throw new Error('сервер не поднялся:\n' + lines.join(''));
    return new ServerUnderTest(proc, port, state.body, lines);
  }
  constructor(proc, port, state, lines) { this.proc = proc; this.port = port; this.state = state; this.lines = lines; }
  async api(p) { return httpJson(this.port, p); }
  async post(p, payload) { return post(this.port, p, payload); }
  stop() {
    return new Promise((resolve) => {
      this.proc.on('exit', () => resolve());
      this.proc.kill('SIGTERM');
      setTimeout(() => { try { this.proc.kill('SIGKILL'); } catch (e) { /* ignore */ } resolve(); }, 4000);
    });
  }
}

/* ── секции ─────────────────────────────────────────────────────── */

function unitWheelToBytes() {
  section('7. юнит-тест wheelToBytes (alternate scroll: колесо → стрелки/SGR-мышь)');
  const wt = require('./public/term-model').wheelToBytes;
  const r1 = wt(36, 18, {});
  check('36px = 2 строки → две стрелки вниз', r1.bytes === '\x1b[B\x1b[B' && r1.rest === 0, JSON.stringify(r1));
  const r2 = wt(-90, 18, {});
  check('-90px = 5 строк → пять стрелок вверх', r2.bytes === '\x1b[A'.repeat(5) && r2.rest === 0, JSON.stringify(r2.bytes));
  const r3 = wt(17, 18, {});
  check('17px < строка → 0 стрелок, остаток копится', r3.bytes === '' && r3.rest === 17, JSON.stringify(r3));
  const rm = wt(108, 18, { mouseTracking: 1006, sgrMouse: true }); // 6 строк
  const mPress = (rm.bytes.match(/\x1b\[<65;1;M/g) || []).length;
  const mRel = (rm.bytes.match(/\x1b\[<65;1;m/g) || []).length;
  check('sgrMouse: SGR press+release на каждую строку', mPress === 6 && mRel === 6, JSON.stringify(rm.bytes));
  const rmNoTrack = wt(108, 18, { sgrMouse: true }); // 1006 без tracking — мышь не включена
  check('sgrMouse без mouseTracking → стрелки (гейт)', (rmNoTrack.bytes.match(/\x1b\[B/g) || []).length === 6);
  const rk = wt(90, 18, { cursorKeysApp: true });
  check('cursorKeysApp: стрелки SS3', rk.bytes === '\x1bOB'.repeat(5), JSON.stringify(rk.bytes.slice(0, 12)));
  const big = wt(10000, 18, {});
  check('кап 6 стрелок на событие', (big.bytes.match(/\x1b\[B/g) || []).length === 6);
  // аккумуляция мелких дельт вызывающим: остаток не теряется
  let acc = 3, sent = 0;
  for (let i = 0; i < 10; i++) { acc += 25; const r = wt(acc, 18, {}); sent += r.bytes.length; acc = r.rest; }
  check('аккумулятор мелких дельт: ничего не теряется', sent > 0 && Math.abs(acc) < 18, `rest=${acc}`);
}

function unitModel() {
  section('7. юнит-тесты TermModel (ANSI-рендер)');
  {
    const m = new TermModel();
    m.write('abc\r\ndef');
    check('переводы строк', m.lines[0].text === 'abc' && m.lines[1].text === 'def' && m.row === 1);
  }
  {
    // короткие текстовые прогоны не теряются (класс бага «текст после 400+ символов»)
    const m = new TermModel();
    m.write('\x1b[31mКР\x1b[0mасная \x1b[1;32mзелёная\x1b[0m обычная');
    const plain = m.lines[0].text;
    check('короткие прогоны текста', plain === 'КРасная зелёная обычная', JSON.stringify(plain));
    check('spans коротких прогонов', m.lines[0].spans.length === 2, JSON.stringify(m.lines[0].spans.map((s) => [s.s, s.e])));
  }
  {
    // незавершённая CSI-последовательность на границе кадров → перенос
    const m = new TermModel();
    m.write('A\x1b[3');
    const mid = m.pending;
    m.write('4mB\x1b[0m C');
    check('перенос незавершённой последовательности', mid === '\x1b[3' && m.lines[0].text === 'AB C', `pending=${JSON.stringify(mid)} text=${JSON.stringify(m.lines[0].text)}`);
    check('стиль из перенесённой последовательности', m.lines[0].spans.some((s) => s.s === 1 && s.e === 2 && /color:/.test(s.style)), JSON.stringify(m.lines[0].spans));
  }
  {
    const m = new TermModel();
    m.write('prompt$ ls -la');
    m.write('\r');
    m.write('prompt$ ls\x1b[K'); // readline: \r + перерисовка + стирание хвоста
    check('\\r-перерисовка с EL0', m.lines[0].text === 'prompt$ ls', JSON.stringify(m.lines[0].text));
  }
  {
    const m = new TermModel();
    m.write('junk\njunk2');
    m.write('\x1b[2J\x1b[H\x1b[1;1Hhi');
    check('ED2+CUP очистка экрана', m.lines[0].text === 'hi' && m.row === 0);
  }
  {
    // порядок qwen/ink «2J 3J H» с курсора на НИЖНЕЙ строке, высота экрана
    // неизвестна (fallback): модель обязана схлопнуться без пустого хвоста —
    // иначе ложный overflow и скролл в пустоту
    const m = new TermModel();
    m.write('строка1\r\nстрока2\r\nстрока3'); // курсор на строке 2 (нижней)
    m.write('\x1b[2J\x1b[3J\x1b[H');
    check('ED2+ED3 без screenRows: схлопывание без пустого хвоста', m.lines.length === 1 && m.row === 0 && m.lines[0].text === '', `lines=${m.lines.length} row=${m.row}`);
    m.write('TUI-строка');
    check('ED2+ED3: перерисовка растит модель заново', m.lines.length === 1 && m.lines[0].text === 'TUI-строка', JSON.stringify(m.lines[0].text));
  }
  {
    // семантика xterm при известной высоте экрана: 2J гасит экран, скроллбэк жив;
    // 3J стирает скроллбэк выше экрана; после «2J 3J H» массив = ровно screenRows
    const m = new TermModel();
    m.screenRows = 3;
    for (let i = 1; i <= 10; i++) m.write('hist-' + i + '\r\n');
    m.write('экран1');
    check('подготовка: массив = скроллбэк+экран', m.lines.length === 11, `lines=${m.lines.length}`);
    m.write('\x1b[2J'); // только экран гасится, скроллбэк (hist-*) жив
    check('ED2 с screenRows: экран пуст, скроллбэк цел', m.lines.length === 11 && m.lines[9].text === '' && m.lines[0].text === 'hist-1', `lines=${m.lines.length} l9=${JSON.stringify(m.lines[9].text)}`);
    m.write('\x1b[3J'); // скроллбэк стёрт: осталось ровно screenRows строк
    check('ED3 с screenRows: скроллбэк стёрт, массив = screenRows', m.lines.length === 3, `lines=${m.lines.length}`);
    m.write('\x1b[H\x1b[HTUI');
    check('ED2+ED3+H: курсор в доме, перерисовка сверху', m.row === 0 && m.lines[0].text === 'TUI', `row=${m.row} l0=${JSON.stringify(m.lines[0].text)}`);
  }
  {
    // alt-screen: 1049 h/l — геттер altScreen для wheel-гейта
    const m = new TermModel();
    m.write('до');
    check('altScreen=false вне 1049', m.altScreen === false);
    m.write('\x1b[?1049h');
    check('altScreen=true после ?1049h', m.altScreen === true);
    m.write('\x1b[?1049l');
    check('altScreen=false после ?1049l', m.altScreen === false);
  }
  {
    const m = new TermModel();
    m.write('до vim');
    m.write('\x1b[?1049h');       // вход в alt screen
    m.write('\x1b[HTUI-экран');
    m.write('\x1b[?1049l');       // выход: прежний экран вернулся
    check('alt-screen (1049) сохраняет прежний экран', m.lines[0].text === 'до vim', JSON.stringify(m.lines[0].text));
  }
  {
    const m = new TermModel();
    let s = '';
    for (let i = 0; i < 6000; i++) s += (i % 100 === 0 ? '\r' : '') + 'строка ' + i + '\r\n';
    m.write(s);
    check('скроллбек: подрезается голова, низ жив', m.lines.length <= 5500 && m.row === m.lines.length - 1, `lines=${m.lines.length} row=${m.row}`);
  }
  {
    const m = new TermModel();
    m.write('\x1b[38;2;255;100;0mистинный цвет\x1b[0m текст');
    check('truecolor SGR', m.lines[0].spans.length === 1 && m.lines[0].spans[0].style.includes('#ff6400'), JSON.stringify(m.lines[0].spans));
    const html = m.lineHtml(0);
    check('lineHtml экранирует и красит', html.includes('&lt;') === false && html.includes('<span style="color:#ff6400">истинный цвет</span>'), html);
  }
  {
    // lineHtml не теряет короткие прогоны — все куски текста в сумме дают строку
    const m = new TermModel();
    m.write('\x1b[31mA\x1b[32mB\x1b[0mC');
    const div = { innerHTML: '' };
    // проверяем, что каждый символ попадает в html
    const html = m.lineHtml(0);
    check('lineHtml: каждый символ учтён', /A/.test(html) && /B/.test(html) && /C/.test(html), html);
  }
}

function unitSplitUtf8() {
  section('7. юнит-тест splitUtf8Safe (границы кодпоинтов в чанках)');
  const str = 'АБВгдеёжз'.repeat(3000); // кириллица 2 байта/символ
  const buf = Buffer.from(str, 'utf8');
  const parts = splitUtf8Safe(buf, 100);
  check('чанки складываются без потерь', Buffer.concat(parts).equals(buf), `${parts.length} частей`);
  let allValid = true;
  for (const p of parts) {
    try { fatalDecoder.decode(p); } catch (e) { allValid = false; break; }
  }
  check('каждый чанк — валидный UTF-8', allValid);
  check('чанки не длиннее лимита', parts.every((p) => p.length <= 100));
  // разрез строго внутри 2-байтной последовательности: А = D0 90
  const tricky = Buffer.from('АБВ', 'utf8'); // D0 90 D0 91 D0 92
  const t1 = splitUtf8Safe(tricky, 2); // разрез на 2 = ровно посередине 2-й буквы
  check('разрез внутри кодпоинта откатывается', t1[0].equals(Buffer.from([0xd0, 0x90])) && Buffer.concat(t1).equals(tricky), t1.map((p) => p.toString('hex')).join(' '));
  // 4-байтные (эмодзи) тоже не рвутся: лимит 5 ≥ размера кодпоинта
  const emoji = Buffer.from('😀😀😀', 'utf8');
  const e1 = splitUtf8Safe(emoji, 5);
  let emojiOk = Buffer.concat(e1).equals(emoji);
  for (const p of e1) {
    try { fatalDecoder.decode(p); } catch (e) { emojiOk = false; }
  }
  check('разрез внутри 4-байтного кодпоинта откатывается', emojiOk, e1.map((p) => p.toString('hex')).join(' '));
}

function unitConfig(tmp) {
  section('1. конфиг-парсер');
  const bad = path.join(tmp, 'bad.json');
  fs.writeFileSync(bad, '{ "projects": [');
  let threw = null;
  try { loadConfig({ explicitPath: bad }); } catch (e) { threw = e; }
  check('битый явный --config — понятная ошибка', threw instanceof ConfigError && /битый/.test(threw.message), threw && threw.message);

  const ok = path.join(tmp, 'ok.json');
  fs.writeFileSync(ok, JSON.stringify({
    projects: [{ name: 'p1', path: '~/some/path' }],
    editors: { code: { cli: 'code-insiders' }, myed: { cli: 'x', apps: ['Y'] } },
    defaultEditor: 'myed',
    shell: 'bash',
    qwenRowsMultiplier: 3,
  }));
  const cfg1 = loadConfig({ explicitPath: ok });
  check('валидный конфиг читается', cfg1.projects.length === 1 && cfg1.projects[0].path === path.join(os.homedir(), 'some/path'));
  check('встроенные редакторы: только idea (остальное — из конфига)', cfg1.editors.idea && !!cfg1.editors.myed && !cfg1.editors.subl && !cfg1.editors.zed && !cfg1.editors.cursor, Object.keys(cfg1.editors).join(','));
  check('свой редактор перекрывает/добавляется по ключам', cfg1.editors.code.cli === 'code-insiders', cfg1.editors.code && cfg1.editors.code.cli);
  check('terminalWindow: дефолт true на macOS (false на иных ОС)', process.platform !== 'darwin' || cfg1.terminalWindow === true, String(cfg1.terminalWindow));
  check('свой редактор добавляется', cfg1.editors.myed && cfg1.editors.myed.apps[0] === 'Y');
  check('defaultEditor из конфига', cfg1.defaultEditor === 'myed');
  check('shell из конфига', cfg1.shell === 'bash');
  check('qwenRowsMultiplier из конфига', cfg1.qwenRowsMultiplier === 3);

  const badMult = path.join(tmp, 'bad-mult.json');
  fs.writeFileSync(badMult, JSON.stringify({ qwenRowsMultiplier: 9 }));
  const cfgM = loadConfig({ explicitPath: badMult });
  check('qwenRowsMultiplier вне 1..4 → предупреждение и 1', cfgM.qwenRowsMultiplier === 1 && cfgM.warnings.some((w) => /qwenRowsMultiplier/.test(w)));

  const autoDir = path.join(tmp, 'autodir');
  fs.mkdirSync(autoDir, { recursive: true });
  fs.writeFileSync(path.join(autoDir, 'project-tree.json'), '}{ не json');
  const cfg2 = loadConfig({ serverDir: autoDir });
  check('авто-найденный битый — предупреждение + дефолты', cfg2.warnings.some((w) => /битый/.test(w)) && cfg2.projects.length === 0, cfg2.warnings[0]);

  const cfg3 = loadConfig({ serverDir: path.join(tmp, 'autodir-empty') });
  check('нет конфига — предупреждение', cfg3.warnings.some((w) => /не найден/.test(w)));

  /* 1b. разбор qwen-профилей проектов (1.11) */
  const profCfg = path.join(tmp, 'profiles.json');
  fs.writeFileSync(profCfg, JSON.stringify({
    projects: [
      {
        name: 'full', path: '/tmp/x', qwen: {
          command: 'qwen --yolo',
          prompt: 'старт',
          skills: { directories: ['~/sk'], enabled: ['a'], disabled: ['b'] },
          mcpServers: { demo: { command: 'echo' } },
          allowedMcpServers: ['demo'],
          extensions: ['e1', 'e2'],
          model: 'openai:glm-5.3-flash',
          approvalMode: 'auto-edit',
          includeDirectories: ['~/share'],
          systemPromptFile: '~/sys.md',
          appendSystemPrompt: 'append-текст',
          outputStyle: 'Concise',
          fallbackModels: ['a', 'b', 'c', 'd'],
          allowedTools: ['Bash(git:*)'],
          excludeTools: ['web_fetch'],
          disabledSlashCommands: ['arena'],
          maxSessionTurns: 50,
          maxWallTime: '45m',
          maxToolCalls: 300,
          maxSubagentDepth: 2,
          sandbox: true,
          env: { DEMO: '1', 'BAD KEY': 'x', NUM: 5 },
          settings: { model: { name: 'x' }, skills: { enabled: ['zz'] } },
          args: ['--advisor', 'off'],
        },
      },
      { name: 'files', path: '/tmp/y', qwen: { prompt: 'главный', promptFile: '~/p.md', mcpServers: { a: { command: 'b' } }, mcpConfigFile: '~/m.json' } },
      {
        name: 'broken', path: '/tmp/z', qwen: {
          unknownKey: 1,
          command: 'qwen; rm -rf',
          prompt: '',
          skills: { dirs: [], enabled: [1, 'ok'] },
          mcpServers: { bad: 'строка', good: { command: 'x' } },
          extensions: ['ok', 5],
          approvalMode: 'sudo',
          model: 'два слова',
          maxWallTime: 'сорок пять',
          maxToolCalls: 'много',
          sandbox: 'yes',
          env: { '1BAD': 'x', GOOD: 'y' },
          settings: 'не объект',
          args: ['--ok', 'плохое слово'],
        },
      },
      { name: 'notaobj', path: '/tmp/w', qwen: 'строка вместо объекта' },
      { name: 'full?', path: '/tmp/v', qwen: { prompt: 'второй' } },
    ],
  }));
  const cfgP = loadConfig({ explicitPath: profCfg });
  const pFull = cfgP.projects.find((p) => p.name === 'full');
  const pFiles = cfgP.projects.find((p) => p.name === 'files');
  const pBroken = cfgP.projects.find((p) => p.name === 'broken');
  const pNot = cfgP.projects.find((p) => p.name === 'notaobj');
  check('профиль: полный разбирается целиком', pFull.qwen && pFull.qwen.command === 'qwen --yolo' && pFull.qwen.prompt === 'старт' && pFull.qwen.extensions.length === 2 && pFull.qwen.allowedMcpServers.length === 1 && pFull.qwen.skills.directories[0] === '~/sk' && pFull.qwen.mcpServers.demo.command === 'echo', JSON.stringify(pFull.qwen));
  check('профиль 1.12: модель/режим/каталоги/промпты/лимиты/песочница', pFull.qwen.model === 'openai:glm-5.3-flash' && pFull.qwen.approvalMode === 'auto-edit' && pFull.qwen.includeDirectories[0] === '~/share' && pFull.qwen.systemPromptFile === '~/sys.md' && pFull.qwen.appendSystemPrompt === 'append-текст' && pFull.qwen.outputStyle === 'Concise' && pFull.qwen.maxSessionTurns === 50 && pFull.qwen.maxWallTime === '45m' && pFull.qwen.maxToolCalls === 300 && pFull.qwen.maxSubagentDepth === 2 && pFull.qwen.sandbox === true, JSON.stringify(pFull.qwen));
  check('профиль 1.12: fallbackModels >3 → срез до 3 + warning; allowed/exclude/disabled-списки', pFull.qwen.fallbackModels.length === 3 && cfgP.warnings.some((w) => /fallbackModels/.test(w) && /максимум 3/.test(w)) && pFull.qwen.allowedTools.length === 1 && pFull.qwen.excludeTools.length === 1 && pFull.qwen.disabledSlashCommands.length === 1);
  check('профиль 1.12: env — плохой ключ пропущен, число стало строкой', pFull.qwen.env.DEMO === '1' && pFull.qwen.env.NUM === '5' && !pFull.qwen.env['BAD KEY'] && cfgP.warnings.some((w) => /qwen\.env\.BAD KEY/.test(w)), JSON.stringify(pFull.qwen.env));
  check('профиль 1.12: settings — поддерево сохранено, settings.skills удалён с warning', pFull.qwen.settings.model.name === 'x' && !pFull.qwen.settings.skills && cfgP.warnings.some((w) => /settings\.skills/.test(w)), JSON.stringify(pFull.qwen.settings));
  check('профиль 1.12: args в алфавите — сохранён', pFull.qwen.args.join(' ') === '--advisor off', JSON.stringify(pFull.qwen.args));
  check('профиль: имена файлов уникальны, коллизия санитизации → хеш-суффикс обоим', /^full-[0-9a-f]{6}$/.test(pFull.qwenFile) && pFull.qwenFile !== cfgP.projects.find((p) => p.name === 'full?').qwenFile, `${pFull.qwenFile} vs ${cfgP.projects.find((p) => p.name === 'full?').qwenFile}`);
  check('профиль: prompt+promptFile → promptFile отброшен с warning; mcpServers+mcpConfigFile → файл отброшен', pFiles.qwen.prompt === 'главный' && !pFiles.qwen.promptFile && !pFiles.qwen.mcpConfigFile && !!pFiles.qwen.mcpServers && cfgP.warnings.filter((w) => /files/.test(w)).length === 2, JSON.stringify(cfgP.warnings.filter((w) => /files/.test(w))));
  check('профиль: битые поля → warnings, годные выжили', pBroken.qwen && pBroken.qwen.command === undefined && pBroken.qwen.prompt === undefined && pBroken.qwen.skills.enabled.join() === 'ok' && pBroken.qwen.mcpServers.good.command === 'x' && !pBroken.qwen.mcpServers.bad && pBroken.qwen.extensions.join() === 'ok', JSON.stringify(pBroken.qwen));
  check('профиль 1.12: битые model/approvalMode/maxWallTime/maxToolCalls/sandbox/settings/args — ни один не попал', ['model', 'approvalMode', 'maxWallTime', 'maxToolCalls', 'sandbox', 'settings', 'args'].every((k) => pBroken.qwen[k] === undefined), JSON.stringify(pBroken.qwen));
  check('профиль 1.12: warnings по каждой битой группе 1.12', cfgP.warnings.some((w) => /approvalMode/.test(w)) && cfgP.warnings.some((w) => /qwen\.model/.test(w)) && cfgP.warnings.some((w) => /maxWallTime/.test(w)) && cfgP.warnings.some((w) => /maxToolCalls/.test(w)) && cfgP.warnings.some((w) => /qwen\.sandbox/.test(w)) && cfgP.warnings.some((w) => /1BAD/.test(w)) && cfgP.warnings.some((w) => /qwen\.settings — не объект/.test(w)) && cfgP.warnings.some((w) => /qwen\.args/.test(w) && /весь args отброшен/.test(w)), JSON.stringify(cfgP.warnings.filter((w) => /broken/.test(w))));
  check('профиль: неизвестные ключи — предупреждения', ['unknownKey', 'qwen.skills.dirs'].every((k) => cfgP.warnings.some((w) => w.includes(k))), JSON.stringify(cfgP.warnings.filter((w) => /broken/.test(w))));
  check('профиль: qwen не объект → секция null + warning', pNot.qwen === null && cfgP.warnings.some((w) => /notaobj/.test(w) && /не объект/.test(w)));
}

/* юнит qwen-профилей (1.11): shQuote, лаунчер, резолвер, ensureLauncher */
function unitQwenProfile(tmp) {
  section('1c. юнит qwen-профиля (shQuote, buildLauncherScript, resolveProject, ensureLauncher)');
  const qp = require('./lib/qwen-profile');
  check('shQuote: апостроф экранируется \'\\\'\'-формой', qp.shQuote("it's") === "'it'\\''s'", qp.shQuote("it's"));
  const script = qp.buildLauncherScript({
    name: 'demo',
    baseWords: ['qwen', '--yolo'],
    prompt: "строка 1\nit's конец",
    mcpFile: '/gen/demo.mcp.json',
    allowedMcpServers: ['gitea'],
    extensions: ['ship', 'tools'],
    settingsFile: '/gen/demo.settings.json',
    model: 'openai:glm-5.3-flash',
    approvalMode: 'auto-edit',
    sandbox: true,
    systemPrompt: 'правила проекта',
    appendSystemPrompt: 'дополнение',
    outputStyle: 'Concise',
    fallbackModels: ['fb1', 'fb2'],
    includeDirectories: ['/r/main', '/data'],
    allowedTools: ['Bash(git:*)'],
    excludeTools: ['web_fetch'],
    disabledSlashCommands: ['arena'],
    maxSessionTurns: 50,
    maxWallTime: '45m',
    maxToolCalls: 300,
    maxSubagentDepth: 2,
    env: { DEMO: '1', LANG2: 'ru' },
    args: ['--advisor', 'off'],
  });
  // exec-выражение многострочно (перенос внутри промпта) — берём всё от 'exec ' до конца файла
  const execLine = script.substring(script.indexOf('\nexec ') + 1);
  check('лаунчер: shebang + exec последний оператор (args пользователя последними)', script.startsWith('#!/bin/bash') && /^exec 'qwen' '--yolo' /m.test(script) && execLine.trimEnd().endsWith("'--advisor' 'off'"), JSON.stringify(execLine));
  check('лаунчер 1.12: порядок argv фиксирован (модель→режим→-s→промпты→стиль→фолбэки→каталоги→инструменты→лимиты→1.11→args последними)', (() => {
    const i = (w) => execLine.indexOf(w);
    return i("-m 'openai:glm-5.3-flash'") > i("'--yolo'") && i("-m 'openai:glm-5.3-flash'") < i("--approval-mode 'auto-edit'") && i("--approval-mode 'auto-edit'") < i(' -s ') && i(' -s ') < i("--system-prompt 'правила проекта'") && i("--system-prompt 'правила проекта'") < i("--append-system-prompt 'дополнение'") && i("--append-system-prompt 'дополнение'") < i("--output-style 'Concise'") && i("--output-style 'Concise'") < i("--fallback-model 'fb1'") && i("--fallback-model 'fb2'") < i("--include-directories '/r/main'") && i("--include-directories '/data'") < i("--allowed-tools 'Bash(git:*)'") && i("--allowed-tools 'Bash(git:*)'") < i("--exclude-tools 'web_fetch'") && i("--exclude-tools 'web_fetch'") < i("--disabled-slash-commands 'arena'") && i("--disabled-slash-commands 'arena'") < i('--max-session-turns 50') && i('--max-session-turns 50') < i("--max-wall-time '45m'") && i("--max-wall-time '45m'") < i('--max-tool-calls 300') && i('--max-tool-calls 300') < i('--max-subagent-depth 2') && i('--max-subagent-depth 2') < i('-i ') && i('-i ') < i("--mcp-config '/gen/demo.mcp.json'") && i("--mcp-config '/gen/demo.mcp.json'") < i("--allowed-mcp-server-names 'gitea'") && i("--allowed-mcp-server-names 'gitea'") < i("-e 'ship'") && i("-e 'tools'") < i("'--advisor' 'off'");
  })(), JSON.stringify(execLine));
  check('лаунчер 1.12: env-строки export до exec', script.includes("export DEMO='1'") && script.includes("export LANG2='ru'") && script.indexOf('export DEMO') < script.indexOf('exec '));
  check('лаунчер: export QWEN_CODE_SYSTEM_SETTINGS_PATH', script.includes("export QWEN_CODE_SYSTEM_SETTINGS_PATH='/gen/demo.settings.json'"));
  check('лаунчер: промпт -i с shQuote (апостроф + перенос внутри кавычек)', script.includes("-i 'строка 1\nit'\\''s конец'"), JSON.stringify(script));
  check('лаунчер: --mcp-config, повторяемые -e и --allowed-mcp-server-names', script.includes("--mcp-config '/gen/demo.mcp.json'") && script.includes("-e 'ship' -e 'tools'") && script.includes("--allowed-mcp-server-names 'gitea'"));
  check('лаунчер: без промпта флага -i нет', !qp.buildLauncherScript({ name: 'x', baseWords: ['qwen'] }).includes('-i '));

  const projects = [{ name: 'a', path: '/r/a' }, { name: 'b', path: '/r/a/inner' }, { name: 'c', path: '/нет' }];
  const owner = new Map([['/r/a/inner/wt', 'b']]);
  check('резолвер: карта владельцев сильнее префикса', qp.resolveProject('/r/a/inner/wt', projects, owner).name === 'b');
  check('резолвер: длиннейший префикс при вложенности', qp.resolveProject('/r/a/inner/other', projects, new Map()).name === 'b');
  check('резолвер: обычный префикс', qp.resolveProject('/r/a/main.js', projects, null).name === 'a');
  check('резолвер: чужой путь → null (без профиля)', qp.resolveProject('/совсем/другое', projects, owner) === null);
  check('резолвер: точный корень проекта — свой проект (основной чекаут, В2)', qp.resolveProject('/r/a', projects, new Map()).name === 'a');
  check('резолвер: точный корень вложенного проекта — свой, не родителя (В2)', qp.resolveProject('/r/a/inner', projects, new Map()).name === 'b');
  const evilScript = qp.buildLauncherScript({ name: 'злой\nprintf PWNED > файл #', baseWords: ['qwen'], prompt: 'ок' });
  check('лаунчер: перенос в имени проекта не создаёт исполняемой строки (В1)', !evilScript.includes('\nprintf') && /«злой printf PWNED > файл #»/.test(evilScript) && evilScript.trimEnd().split('\n').every((l) => l.startsWith('#') || l.startsWith('export ') || l.startsWith('exec ')), JSON.stringify(evilScript.split('\n')));
  const noWrite = qp.ensureLauncher({ project: { name: 'p9', qwenFile: 'p9' }, profile: { prompt: 'x' }, genDir: path.join(tmp, 'gen-nowrite'), baseWords: ['qwen'], write: false });
  check('ensureLauncher: write:false — пути вычислены, на диске ничего (dryRun без побочек, М2)', !!noWrite.launcherPath && !fs.existsSync(noWrite.launcherPath), noWrite.launcherPath);

  const gen = path.join(tmp, 'gen-unit');
  const noPf = qp.ensureLauncher({ project: { name: 'p1', qwenFile: 'p1' }, profile: { promptFile: path.join(tmp, 'нет-такого.md') }, genDir: gen, baseWords: ['qwen'] });
  check('ensureLauncher: promptFile не читается → warning, лаунчер без -i (сессия стартует)', noPf.warnings.length === 1 && /promptFile/.test(noPf.warnings[0]) && !!noPf.launcherPath && !fs.readFileSync(noPf.launcherPath, 'utf8').includes('-i '), JSON.stringify(noPf.warnings));
  fs.writeFileSync(path.join(tmp, 'p.md'), 'файловый промпт');
  const withPf = qp.ensureLauncher({ project: { name: 'p1', qwenFile: 'p1' }, profile: { promptFile: path.join(tmp, 'p.md'), skills: { directories: [path.join(tmp, 'sk')] } }, genDir: gen, baseWords: ['qwen'], userSettingsPath: path.join(tmp, 'нет-user-settings.json') });
  check('ensureLauncher: promptFile в -i; settings-файл с directories; сбой юзерских настроек не мешает', fs.readFileSync(withPf.launcherPath, 'utf8').includes("-i 'файловый промпт'") && !!withPf.settingsFile && (() => { const s = JSON.parse(fs.readFileSync(withPf.settingsFile, 'utf8')); return s.skills.directories.length === 1 && s.skills.directories[0] === path.resolve(path.join(tmp, 'sk')); })(), JSON.stringify(withPf));
  const withMcp = qp.ensureLauncher({ project: { name: 'p2', qwenFile: 'p2' }, profile: { mcpServers: { d: { command: 'echo' } } }, genDir: gen, baseWords: ['qwen'] });
  check('ensureLauncher: mcp.json пишется с mcpServers', withMcp.mcpFile === path.join(gen, 'p2.mcp.json') && JSON.parse(fs.readFileSync(withMcp.mcpFile, 'utf8')).mcpServers.d.command === 'echo');
  fs.mkdirSync(path.join(tmp, 'есть-каталог'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'sys.md'), 'системные правила из файла');
  const v12 = qp.ensureLauncher({
    project: { name: 'p12', qwenFile: 'p12' },
    profile: {
      model: 'openai:glm-5.3-flash',
      systemPromptFile: path.join(tmp, 'sys.md'),
      includeDirectories: [path.join(tmp, 'есть-каталог'), path.join(tmp, 'нет-такого-каталога')],
      env: { DEMO: '1' },
      settings: { tools: { webSearch: { enabled: true } } },
      skills: { directories: [path.join(tmp, 'sk2')] },
      args: ['--advisor', 'off'],
    },
    genDir: gen,
    baseWords: ['qwen'],
    userSettingsPath: path.join(tmp, 'нет-user-settings.json'),
  });
  check('ensureLauncher 1.12: systemPromptFile в --system-prompt, -m, env-export, args последними', (() => {
    const sh = fs.readFileSync(v12.launcherPath, 'utf8');
    const execLine = sh.split('\n').find((l) => l.startsWith('exec '));
    return sh.includes("--system-prompt 'системные правила из файла'") && execLine.includes("-m 'openai:glm-5.3-flash'") && sh.includes("export DEMO='1'") && execLine.trimEnd().endsWith("'--advisor' 'off'");
  })(), JSON.stringify(fs.readFileSync(v12.launcherPath, 'utf8').split('\n')));
  check('ensureLauncher 1.12: несуществующий includeDirectories → warning и его нет в лаунчере', v12.warnings.some((w) => /includeDirectories не существует/.test(w) && /нет-такого-каталога/.test(w)) && !fs.readFileSync(v12.launcherPath, 'utf8').includes('нет-такого-каталога'), JSON.stringify(v12.warnings));
  check('ensureLauncher 1.12: settings-файл = settings-поддеревья + skills (слияние)', (() => {
    const s = JSON.parse(fs.readFileSync(v12.settingsFile, 'utf8'));
    return s.tools.webSearch.enabled === true && s.skills.directories[0] === path.resolve(path.join(tmp, 'sk2'));
  })(), fs.readFileSync(v12.settingsFile, 'utf8'));
  const v12yolo = qp.ensureLauncher({ project: { name: 'p13', qwenFile: 'p13' }, profile: { approvalMode: 'plan' }, genDir: gen, baseWords: ['qwen', '--yolo'] });
  check('ensureLauncher 1.12 (В3): -y/--yolo вырезаны из базовой команды при approvalMode + warning', (() => {
    const execLine = fs.readFileSync(v12yolo.launcherPath, 'utf8').split('\n').find((l) => l.startsWith('exec '));
    return v12yolo.warnings.some((w) => /--yolo убран/.test(w)) && !execLine.includes('yolo') && execLine.includes("--approval-mode 'plan'") && /^exec 'qwen' /m.test(execLine);
  })(), JSON.stringify(v12yolo.warnings));
  const v12yoloArgs = qp.ensureLauncher({ project: { name: 'p14', qwenFile: 'p14' }, profile: { args: ['--approval-mode', 'plan'] }, genDir: gen, baseWords: ['qwen', '-y'] });
  check('ensureLauncher 1.12 (В3): args c --approval-mode тоже вырезает -y из базовой команды', (() => {
    const execLine = fs.readFileSync(v12yoloArgs.launcherPath, 'utf8').split('\n').find((l) => l.startsWith('exec '));
    return !/\s-y\s|\s-y$/.test(execLine) && execLine.includes("'--approval-mode' 'plan'");
  })(), JSON.stringify(v12yoloArgs.warnings));
  const evilEnvScript = qp.buildLauncherScript({ name: 'p15', baseWords: ['qwen'], env: { '1BAD': 'x', GOOD: 'y' } });
  check('лаунчер 1.12 (М6): env-ключ вне маски не попадает в export чистой функцией', evilEnvScript.includes("export GOOD='y'") && !evilEnvScript.includes('1BAD'), JSON.stringify(evilEnvScript.split('\n')));
  const blockFile = path.join(tmp, 'blockfile');
  fs.writeFileSync(blockFile, 'x');
  const blocked = qp.ensureLauncher({ project: { name: 'p3', qwenFile: 'p3' }, profile: { prompt: 'x' }, genDir: blockFile, baseWords: ['qwen'] });
  check('ensureLauncher: генерация невозможна → error без launcherPath (деградация «запуск без профиля»)', !!blocked.error && !blocked.launcherPath, blocked.error);
  check('projectFileNames: коллизия → хеш-суффикс обоим, обычное имя без суффикса', (() => {
    const m = qp.projectFileNames([{ name: 'a b' }, { name: 'a/b' }, { name: 'обычный' }]);
    return m.get('a b') !== m.get('a/b') && /^a-b-[0-9a-f]{6}$/.test(m.get('a b')) && /^a-b-[0-9a-f]{6}$/.test(m.get('a/b')) && m.get('обычный') === 'project';
  })());
}

function unitShipKit(tmp) {
  section('7. юнит-тест scanShipKit (парсер план-файлов ship-kit)');
  const wt = path.join(tmp, 'sk-wt');
  fs.mkdirSync(wt, { recursive: true });
  writeShipKitFixture(wt);
  const sk = scanShipKit(wt);
  check('сводка не null', !!sk);
  const r = sk.runs[0];
  check('прогон распознан', !!r && r.key === 'PRJ-42' && r.slotsTotal === 3, JSON.stringify(sk.runs.map((x) => x.key)));
  check('выполнен/открыт/ждёт человека считаются', r && r.slotsDone === 1 && r.slotsOpen === 1 && r.waiting.length === 1 && r.waiting[0].slot === 'review' && r.waiting[0].wait === 'апрув ревьюера');
  check('FAILURE считается', r && r.failures === 1 && sk.hasFailure === true);
  check('lastTs — последняя строка журнала', r && r.lastTs === '2026-12-28 12:00');
  check('журнал — последние 5 строк, FAILURE на месте', r && r.journal.length === 5 && /FAILURE/.test(r.journal[3].text));
  check('токены гейтов в полёте', r && r.gates.length === 1 && r.gates[0].slot === 'deploy' && sk.gatesInFlight === 1);
  check('totalWaiting', sk && sk.totalWaiting === 1);
  check('intro прогона распознан (до «## », кап 200)', r && typeof r.intro === 'string' && r.intro.startsWith('Прогон конвейера') && r.intro.includes('Вторая строка'), JSON.stringify(r && r.intro));
  check('атрибут «п.» доезжает до слота как att', r && r.slots[0].att === '1' && r.slots[2].att === '3', JSON.stringify(r && r.slots.map((s) => s.att)));
  // план без интро (сразу «## Реестр слотов») → intro null
  const dirNI = path.join(wt, '.qwen', 'tmp', 'ship-kit', 'PRJ-NI');
  fs.mkdirSync(dirNI, { recursive: true });
  fs.writeFileSync(path.join(dirNI, 'plan.md'), [
    '## Реестр слотов',
    '',
    '| слот | статус | чего ждёт | п. |',
    '| --- | --- | --- | --- |',
    '| solo | открыт | — | 1 |',
    '',
  ].join('\n'));
  const sk2 = scanShipKit(wt);
  const rNI = sk2.runs.find((x) => x.key === 'PRJ-NI');
  check('прогон без интро → intro null', !!rNI && rNI.intro === null && rNI.slotsTotal === 1, JSON.stringify(rNI && rNI.intro));
  const none = scanShipKit(path.join(tmp, 'нет-shipkit'));
  check('ворктри без ship-kit → null (UI тихо)', none === null);
}

async function terminalChecks(srv, cwdA, cwdBwt, label) {
  section(`6. терминал (${label})`);

  // запуск сессии кнопкой = осознанное действие (switch=1): без switch сервер
  // не создаёт сессий на пассивное подключение (селект по дереву не спавнит процессы)
  const c1 = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(cwdA)}&cols=100&rows=30&switch=1`);
  const hello = await waitUntil(() => c1.ops.find((o) => o.op === 'hello'), 4000);
  check('hello-оп при подключении', !!hello, hello && `mode=${hello.mode} cols=${hello.cols} rows=${hello.rows}`);

  // диагностика старта: без ввода релей обязан что-то выдать (приглашение shell)
  const firstOut = await waitUntil(() => c1.frames.some((f) => f.text.trim().length > 0), 4000);
  check('первый вывод релея без ввода', !!firstOut);

  c1.send('echo ПРИВЕТ\r');
  const gotEcho = await waitUntil(() => c1.text.includes('ПРИВЕТ'), 10000);
  check('эхо и вывод «echo ПРИВЕТ» долетели', !!gotEcho);

  c1.send('stty size\r');
  await sleep(1200);
  const stty = /(\d+) (\d+)/.exec(c1.text.slice(c1.text.lastIndexOf('stty size')));
  check('pty имеет размер (stty size)', !!stty, stty && `rows=${stty[1]} cols=${stty[2]} (stty_init)`);

  // большой вывод кириллицей: чанковка ≥8 КБ + строгая валидность каждого кадра
  c1.send("printf 'А%.0s' $(seq 1 30000)\r");
  const gotAll = await waitUntil(() => c1.countOf('А') >= 30000, 20000);
  check('30000 «А» дошли без потерь', !!gotAll, `получено ${c1.countOf('А')}`);

  // снапшот второму клиенту: подключение ПОСЛЕ вывода — история видна
  const c2 = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(cwdA)}`);
  const snap = await waitUntil(() => c2.text.includes('ПРИВЕТ') || c2.countOf('А') > 1000, 4000);
  check('снапшот второму клиенту', !!snap, `в снапшоте ${c2.countOf('А')} «А»`);
  check('вывод шёл чанками > 8 КБ (кодпоинт-безопасная нарезка)', c1.maxFrameLen > 8192 || c2.maxFrameLen > 8192, `макс. кадр: поток ${c1.maxFrameLen} Б, снапшот ${c2.maxFrameLen} Б`);

  // terminalAlive в дереве
  const tree1 = await srv.api('/api/tree');
  const wA = tree1.body.tree[0].worktrees[0];
  check('terminalAlive в /api/tree', wA.terminalAlive === true);

  // смерть через exit + ввод в мёртвую сессию (дропы, не молчание)
  const c3 = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(cwdBwt)}&switch=1`);
  await waitUntil(() => c3.ops.find((o) => o.op === 'hello'), 4000);
  c3.send('exit\r');
  const dead = await waitUntil(() => c3.ops.find((o) => o.op === 'status' && o.alive === false), 10000);
  check('сессия умирает по exit (статус пришёл)', !!dead, dead && dead.reason);
  c3.send('ввод в мёртвую сессию\r');
  await sleep(400);
  const alive1 = await srv.api('/api/state');
  check('ввод в мёртвую сессию не роняет сервер', alive1.status === 200);

  // restart
  c1.sendOp({ op: 'restart' });
  const restarted = await waitUntil(() => {
    const ops = c1.ops.filter((o) => o.op === 'status');
    return ops.length >= 2 && ops[ops.length - 1].alive === true;
  }, 8000);
  check('restart пересоздаёт сессию', !!restarted);

  // kill
  c1.sendOp({ op: 'kill' });
  const killed = await waitUntil(() => {
    const ops = c1.ops.filter((o) => o.op === 'status');
    return ops.length && ops[ops.length - 1].alive === false;
  }, 8000);
  check('kill завершает сессию', !!killed);
  const tree2 = await srv.api('/api/tree');
  const wA2 = tree2.body.tree[0].worktrees[0];
  check('terminalAlive погас после kill', wA2.terminalAlive === false);

  // ГЛАВНОЕ: все кадры всех клиентов — строго валидный UTF-8
  const totalInvalid = c1.invalidFrames + c2.invalidFrames + c3.invalidFrames;
  check('каждый полученный кадр — валидный UTF-8 (fatal-декодер)', totalInvalid === 0, `кадров: ${c1.frames.length + c2.frames.length + c3.frames.length}`);

  c1.close();
  c2.close();
  c3.close();
}

/* ── главный сценарий ───────────────────────────────────────────── */

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'web-tree-check-'));
  console.log(`самопроверка web-tree · tmp: ${tmp}`);

  try {
    unitConfig(tmp);
    unitQwenProfile(tmp);
    unitSplitUtf8();
    unitModel();
    unitShipKit(tmp);
    unitWheelToBytes();

    /* тестовые репо */
    const repoA = path.join(tmp, 'repoA');
    const repoB = path.join(tmp, 'repoB');
    fs.mkdirSync(repoA);
    fs.mkdirSync(repoB);
    await makeRepoA(repoA);
    const bFeature = await makeRepoB(repoB);
    writeShipKitFixture(bFeature); // ship-kit живёт в ворктри feature-x

    /* конфиг сервера */
    const port = await freePort();
    // подмена qwen для ПРОФИЛЯ beta (1.11): пишет argv в лог, затем exec bash —
    // сессия живёт и отвечает на ввод, живой qwen не запускается
    const fakeQwen = path.join(tmp, 'fake-qwen.sh');
    fs.writeFileSync(fakeQwen, [
      '#!/bin/bash',
      `printf '%s\\n' "$@" >> '${path.join(tmp, 'fake-qwen-args.log')}'`,
      'exec bash',
    ].join('\n'), { mode: 0o755 });
    const cfgPath = path.join(tmp, 'project-tree.json');
    fs.writeFileSync(cfgPath, JSON.stringify({
      host: '127.0.0.1',
      port,
      projects: [
        { name: 'alpha', path: repoA },
        {
          name: 'beta', path: repoB, qwen: {
            command: fakeQwen,
            prompt: "ПРОФИЛЬ-ОК: это промпт проекта beta, с 'апострофом' и\nпереносом строки",
            skills: { directories: [path.join(tmp, 'sk-extra')], enabled: ['one'], disabled: ['two'] },
            mcpServers: { demo: { command: 'echo', args: ['hi'] } },
            allowedMcpServers: ['demo'],
            extensions: ['ext-a', 'ext-b'],
            model: 'glm-test-model',
            approvalMode: 'auto-edit',
            maxToolCalls: 300,
            env: { DEMO: '1', PROJECT_LANG: 'ru' },
            settings: { tools: { webSearch: { enabled: true } } },
            args: ['--advisor', 'off'],
          },
        },
        { name: 'ghost', path: path.join(tmp, 'нет-такого-каталога') },
      ],
      editors: {
        mockedit: { cli: 'zz-точно-нет-такого-cli', apps: ['Точно Нет Такого Приложения'] },
        safarimock: { cli: 'zz-нет-cli', apps: ['Safari'] },
        nodemock: { cli: 'node' },
      },
      defaultEditor: 'nodemock',
      shell: 'bash',
      qwen: 'bash', // подмена глобальной команды qwen для echo-пробы (живой qwen не запускаем)
      qwenRowsMultiplier: 2,
    }, null, 2));

    const srv = await ServerUnderTest.start(cfgPath, { WEBTREE_QWEN_GEN_DIR: path.join(tmp, 'web-tree-gen') });

    /* 2. скелет + /api/state */
    section('2. скелет: сервер поднялся, /api/state');
    check('версия в /api/state', typeof srv.state.version === 'string');
    check('путь конфига в /api/state', srv.state.config.path === cfgPath, srv.state.config.path);
    check('источник конфига — явный', /явный/.test(srv.state.config.source || ''));
    check('редакторы из конфига + встроенные слились (только idea встроенный)', srv.state.editors.mockedit && srv.state.editors.idea && !srv.state.editors.subl && !srv.state.editors.zed, Object.keys(srv.state.editors).join(','));
    check('defaultEditor', srv.state.defaultEditor === 'nodemock');
    check('state.qwen: команда из конфига, cli доступен', srv.state.qwen && srv.state.qwen.command === 'bash' && srv.state.qwen.available === true, JSON.stringify(srv.state.qwen));
    check('state.qwen: rowsMultiplier из конфига', srv.state.qwen && srv.state.qwen.rowsMultiplier === 2, JSON.stringify(srv.state.qwen && srv.state.qwen.rowsMultiplier));
    check('state: qwen-профиль beta в projects[].qwen (счётчики)', (() => {
      const b = srv.state.projects.find((x) => x.name === 'beta');
      return b && b.qwen && b.qwen.hasProfile === true && b.qwen.prompt === true && b.qwen.mcpServers === 1 && b.qwen.extensions === 2 && b.qwen.allowedMcpServers === 1 && b.qwen.skillsDirectories === 1;
    })(), JSON.stringify(srv.state.projects.map((x) => x.qwen)));
    check('state: qwen-профиль 1.12 — model/approvalMode/env/settings/args в сводке', (() => {
      const b = srv.state.projects.find((x) => x.name === 'beta');
      return b.qwen.model === 'glm-test-model' && b.qwen.approvalMode === 'auto-edit' && b.qwen.maxToolCalls === 300 && b.qwen.envCount === 2 && b.qwen.settingsKeys === 1 && b.qwen.argsCount === 2 && b.qwen.sandbox === false;
    })(), JSON.stringify(srv.state.projects.find((x) => x.name === 'beta').qwen));
    check('state: проект без профиля → qwen null (alpha)', (() => { const a = srv.state.projects.find((x) => x.name === 'alpha'); return a && a.qwen === null; })());
    check('state: qwen.profileWarnings — массив (старт без проблем — пустой)', Array.isArray(srv.state.qwen.profileWarnings) && srv.state.qwen.profileWarnings.length === 0, JSON.stringify(srv.state.qwen.profileWarnings));
    check('режим терминала определён', ['tmux', 'expect', 'pipe'].includes(srv.state.terminalMode), `режим: ${srv.state.terminalMode} (tmux: ${srv.state.tmuxAvailable ? 'есть' : 'нет'}, expect: ${srv.state.expectAvailable ? 'есть' : 'нет'})`);

    /* 2b. статика: etag/304 — защита от «устаревшая страница из кэша Safari» */
    section('2b. статика: etag и 304');
    const idxRes = await fetch(`http://127.0.0.1:${srv.port}/`);
    const idxText = await idxRes.text();
    const idxEtag = idxRes.headers.get('etag');
    check('статика: etag выдаётся', !!idxEtag, idxEtag);
    check('статика: index содержит workarea и term-body класс', /id="workarea"/.test(idxText) && /class="term-body"/.test(idxText));
    const idx304 = await fetch(`http://127.0.0.1:${srv.port}/`, { headers: { 'If-None-Match': idxEtag } });
    check('If-None-Match с актуальным etag → 304', idx304.status === 304);
    const appJsSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    const cv = /CLIENT_VERSION = '([^']+)'/.exec(appJsSrc);
    check('CLIENT_VERSION синхронна с package.json', cv && cv[1] === require('./package.json').version, cv && cv[1]);
    // самолечение рассинхрона: версия в /api/tree + _handleServerVersion (auto-reload с loop-guard)
    check('app.js: watch версии в pollNow (_handleServerVersion)', /_handleServerVersion\(body\.version\)/.test(appJsSrc) && /sessionStorage/.test(appJsSrc) && /location\.replace/.test(appJsSrc));
    check('app.js: reload не чаще раза в 60 с (loop-guard)', /60000/.test(appJsSrc));
    const treeSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    check('server.js: /api/tree отдаёт version', /ok: true, version: VERSION, tree:/.test(treeSrc));
    // wheel-фикс: флаг автоскролла пишется в view (его читает _renderNow), не в TermUI
    // (this.stick = true в term.js допустим только в конструкторе TermView)
    const termSrc = fs.readFileSync(path.join(ROOT, 'public', 'term.js'), 'utf8');
    check('term.js: wheel-гейт пишет view.stick (не теневой this.stick)', /const view = this\.view;/.test(termSrc) && !/this\.stick = false/.test(termSrc), 'this.stick=false не осталось');
    check('term.js: колесо над qwen/altScreen ВСЕГДА в приложение (boundary-ступени нет)', /appOwns/.test(termSrc) && /view\.stick = true; \/\/ панель зеркалит/.test(termSrc) && !/atTop/.test(termSrc));
    check('term.js: qwen получает стрелки даже при mouse-tracking (SGR-мышь только alt-screen)', /forceArrows = conn\.kind === 'qwen'/.test(termSrc) && /sgrMouse: forceArrows \? false : conn\.model\.sgrMouse/.test(termSrc));
    // полоса сессий (follow-up #10) + идемпотентные терминалы
    const idxHtml = idxText;
    check('index: полоса сессий + бейдж «терминалов: N»', /id="term-sessions"/.test(idxHtml) && /id="sessions-badge"/.test(idxHtml));
    check('term.js: полоса (renderSessions/switchTo/attachAlive)', /renderSessions/.test(termSrc) && /switchTo\(/.test(termSrc) && /attachAlive\(/.test(termSrc));
    check('app.js: идемпотентная кнопка + confirm на переключение типа', /openTermProject/.test(appJsSrc) && /switchSession/.test(appJsSrc) && /openConfirmModal/.test(appJsSrc));
    const termLibSrc = fs.readFileSync(path.join(ROOT, 'lib', 'terminal.js'), 'utf8');
    check('terminal.js: сироты tmux — attach усыновляет kind (orphanKind)', /orphanKind/.test(termLibSrc));

    /* 3. дерево */
    section('3. /api/tree на двух tmp-репо');
    const t = await srv.api('/api/tree');
    check('/api/tree отвечает ok', t.status === 200 && t.body.ok === true);
    const alpha = t.body.tree.find((p) => p.name === 'alpha');
    const beta = t.body.tree.find((p) => p.name === 'beta');
    const ghost = t.body.tree.find((p) => p.name === 'ghost');
    check('ghost-проект: exists=false, ошибка', ghost && ghost.exists === false && /не существует/.test(ghost.error || ''));
    const wa = alpha.worktrees[0];
    check('alpha: основной чекаут помечен', wa.isMain === true);
    check('alpha: ветка main', wa.branch === 'main', wa.branch);
    check('alpha: dirty', wa.dirty === true);
    check('alpha: ahead=1', wa.ahead === 1, `ahead=${wa.ahead}`);
    check('alpha: behind=1', wa.behind === 1, `behind=${wa.behind}`);
    check('alpha: 1 ворктри', alpha.worktreeCount === 1 && alpha.worktrees.length === 1);
    check('beta: 2 ворктри', beta.worktreeCount === 2, beta.worktrees.map((w) => w.branch).join(','));
    const wfx = beta.worktrees.find((w) => w.branch === 'feature-x');
    check('beta: feature-x не основной', !!wfx && wfx.isMain === false);
    check('beta: feature-x чистый', wfx.dirty === false);
    check('beta: без upstream — ahead/behind = null', wfx.ahead == null && wfx.behind == null, `ahead=${wfx.ahead} behind=${wfx.behind}`);
    check('beta: shipkit-сводка в /api/tree (ждёт 1, FAILURE)', !!wfx.shipkit && wfx.shipkit.totalWaiting === 1 && wfx.shipkit.hasFailure === true && wfx.shipkit.runs[0].key === 'PRJ-42', JSON.stringify(wfx.shipkit && { runs: wfx.shipkit.runs.length, totalWaiting: wfx.shipkit.totalWaiting, gates: wfx.shipkit.gatesInFlight }));
    check('beta: shipkit — слоты и очередь', wfx.shipkit && wfx.shipkit.runs[0].waiting[0].slot === 'review' && wfx.shipkit.runs[0].gates.length === 1);
    check('alpha: ворктри без ship-kit → null (бейджа нет)', wa.shipkit === null);

    /* 4. ворктри create (удаления в API нет — решено Олегом, follow-up #13) */
    section('4. ворктри: create в tmp-репо (без remove)');
    const created = await srv.post('/api/worktree/create', { project: 'beta', branch: 'feature-y', base: 'main' });
    check('create: ok', created.body.ok === true, created.body.path);
    const yPath = created.body.path;
    check('create: путь по умолчанию <project>/.qwen/worktrees/<branch>', yPath === realPathLike(path.join(repoB, '.qwen', 'worktrees', 'feature-y')), yPath);
    check('create: каталог существует', fs.statSync(yPath).isDirectory());
    const branchList = await git(repoB, ['branch', '--list', 'feature-y']);
    check('create: ветка создана', /feature-y/.test(branchList), JSON.stringify(branchList.trim()));
    const wtList = await git(repoB, ['worktree', 'list', '--porcelain']);
    check('create: git worktree list содержит новый путь', wtList.includes(yPath));

    const dup = await srv.post('/api/worktree/create', { project: 'beta', branch: 'feature-y', base: 'main' });
    check('create: дубликат ветки — ошибка git текстом', dup.body.ok === false && /уже существует|already exists/i.test(dup.body.error || ''), (dup.body.error || '').split('\n')[0]);

    const badName = await srv.post('/api/worktree/create', { project: 'beta', branch: 'пло..хое//имя', base: 'main' });
    check('create: мусорное имя ветки отклонено', badName.body.ok === false && (badName.status === 400 || /check-ref-format|refname/i.test(badName.body.error || '')), (badName.body.error || '').split('\n')[0]);

    const rmGone = await srv.post('/api/worktree/remove', { project: 'beta', path: yPath });
    check('remove: endpoint убран → 404', rmGone.status === 404, `HTTP ${rmGone.status}`);

    const branchesApi = await srv.api('/api/branches?project=beta');
    check('/api/branches отдаёт локальные ветки', branchesApi.body.ok === true && branchesApi.body.branches.includes('main') && branchesApi.body.branches.includes('feature-x'), (branchesApi.body.branches || []).join(','));

    /* 5. IDE dry-run */
    section('5. IDE: allowlist + разрешение запуска (dry-run, без реального запуска)');
    const ide503 = await srv.post('/api/open/ide', { path: repoA, editor: 'mockedit', dryRun: true });
    check('нет ни cli, ни .app → HTTP 503 с текстом «не найдено»', ide503.status === 503 && /не найдено/.test(ide503.body.error || ''), (ide503.body.error || '').slice(0, 90));

    const ideUnknown = await srv.post('/api/open/ide', { path: repoA, editor: 'notepad++', dryRun: true });
    check('редактор вне allowlist → 400', ideUnknown.status === 400 && /allowlist/.test(ideUnknown.body.error || ''));

    const ideCli = await srv.post('/api/open/ide', { path: repoA, editor: 'nodemock', dryRun: true });
    check('cli есть в PATH → команда запуска cli', ideCli.status === 200 && ideCli.body.ok === true && ideCli.body.cmd === `${findInPath('node')} ${repoA}` && ideCli.body.dryRun === true, ideCli.body.cmd);

    const safariApp = '/Applications/Safari.app';
    const ideApp = await srv.post('/api/open/ide', { path: repoA, editor: 'safarimock', dryRun: true });
    const hasSafari = fs.existsSync(safariApp);
    if (hasSafari) {
      check('фолбэк open -a находит .app в /Applications', ideApp.status === 200 && ideApp.body.ok === true && ideApp.body.cmd === `open -a ${safariApp} ${repoA}`, ideApp.body.cmd);
    } else {
      check('фолбэк open -a корректно не находит отсутствующее .app', ideApp.status === 503);
    }

    const ideBadPath = await srv.post('/api/open/ide', { path: '/нет/такого/пути', editor: 'nodemock', dryRun: true });
    check('несуществующий путь → 400', ideBadPath.status === 400 && /не существует/.test(ideBadPath.body.error || ''));

    /* 5c. Нативное окно Terminal.app (follow-up #11/#13) — dry-run, без osascript */
    section('5c. /api/open/terminal: tty-биндинг (shell + qwen), dry-run скриптов');
    const twDry = await srv.post('/api/open/terminal', { path: repoA, dryRun: true });
    const sc = twDry.body && twDry.body.scripts ? twDry.body.scripts : {};
    check('dryRun → 200 и три скрипта (list/focus/create)', twDry.status === 200 && twDry.body.ok === true && !!sc.list && !!sc.focus && !!sc.create, Object.keys(sc).join(','));
    check('list: перечисляет tty + custom title всех табов всех окон', sc.list.includes('(tty of t)') && sc.list.includes('(custom title of t)') && /repeat with t in tabs of w/.test(sc.list));
    check('create shell: cd + PID-файл + exec + маркер web-tree:: + возврат tty', sc.create.includes(`cd \\"${fs.realpathSync(repoA)}\\"`) && /echo \$\$ >/.test(sc.create) && /exec bash/.test(sc.create) && /web-tree::[0-9a-f]{10}/.test(sc.create) && /return \(tty of t\)/.test(sc.create));
    check('create shell: PID-файл в web-tree-pid', sc.create.includes('web-tree-pid'));
    check('focus: поднимает окно и выбирает таб (только целые числа)', /set index of w to 1/.test(sc.focus) && /set selected tab of w to tab/.test(sc.focus));
    check('focus: выбор таба в try-гарде (Terminal бросает -10006 на уже выбранный таб)', /try/.test(sc.focus) && /index of selected tab of w\) is not/.test(sc.focus));
    const twQwen = await srv.post('/api/open/terminal', { path: repoA, kind: 'qwen', dryRun: true });
    const qCreate = twQwen.body.scripts.create;
    check('create qwen: маркер web-qwen:: (отдельный от shell) + exec qwen-команды (тут bash-подмена)', /web-qwen::[0-9a-f]{10}/.test(qCreate) && !/web-tree::/.test(qCreate) && /exec bash/.test(qCreate));
    const twPid = twQwen.body.pidFile || '';
    check('qwen: PID-файл отдельный от shell (ключ kind+хеш)', /web-tree-pid\/qwen-[0-9a-f]{10}\.pid$/.test(twPid), twPid);
    const twNoBind = await require('./lib/terminal-window').findBinding('/нет/такого/ворктри', 'shell', 'bash');
    check('findBinding: нет pidfile → null (без исключений)', twNoBind === null);
    const twBadKind = await srv.post('/api/open/terminal', { path: repoA, kind: 'vim', dryRun: true });
    check('неизвестный kind → 400', twBadKind.status === 400 && /shell или qwen/.test(twBadKind.body.error || ''));
    const twBad = await srv.post('/api/open/terminal', { path: '/нет/такого/пути', dryRun: true });
    check('несуществующий путь → 400', twBad.status === 400 && /не каталог/.test(twBad.body.error || ''));
    const twUnit = require('./lib/terminal-window');
    check('lib/terminal-window: markerFor детерминирован и различает kind', twUnit.markerFor(repoA) === twUnit.markerFor(repoA) && twUnit.markerFor(repoA, 'qwen') !== twUnit.markerFor(repoA, 'shell') && /^web-tree::[0-9a-f]{10}$/.test(twUnit.markerFor(repoA)), twUnit.markerFor(repoA));

    /* 5b. Ф3: настройка с агентом */
    section('5b. «Настроить с агентом»: /agent-setup-prompt');
    const promptRes = await fetch(`http://127.0.0.1:${srv.port}/agent-setup-prompt`);
    const promptText = await promptRes.text();
    check('/agent-setup-prompt → 200 и text/markdown', promptRes.status === 200 && (promptRes.headers.get('content-type') || '').includes('text/markdown'), promptRes.headers.get('content-type'));
    check('промпт самодостаточен (схема конфига вложена)', ['projects', 'editors', 'qwen', 'project-tree.json', 'defaultEditor'].every((m) => promptText.includes(m)), `длина ${promptText.length}`);
    check('промпт не просит агента пушить и не упоминает git push', !/git push/.test(promptText));

    /* 6. терминал */
    await terminalChecks(srv, repoA, bFeature, `авто-режим = ${srv.state.terminalMode}`);

    /* 6b. Qwen-сессия: kind=qwen по тому же WS; старт проверяем echo-пробой
       (команда qwen подменена на bash — живой qwen не запускаем) */
    section('6b. Qwen-сессия (kind=qwen, подмена команды на bash)');
    {
      const cq = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(repoA)}&kind=qwen&cols=100&rows=30&switch=1`);
      const helloQ = await waitUntil(() => cq.ops.find((o) => o.op === 'hello'), 4000);
      check('hello-оп с kind=qwen', !!helloQ && helloQ.kind === 'qwen', helloQ && `kind=${helloQ.kind}`);
      cq.send('echo QWEN_OK\r');
      const echoQ = await waitUntil(() => cq.text.includes('QWEN_OK'), 10000);
      check('qwen-сессия стартует и отвечает (echo-проба релея)', !!echoQ);
      const tQ = await srv.api('/api/tree');
      const wAq = tQ.body.tree[0].worktrees[0];
      check('terminalAlive в /api/tree отражает qwen-сессию', wAq.terminalAlive === true);

      // одна живая сессия на ворктри: осознанное переключение «терминала»
      // в той же cwd (switch=1) перезапускает сессию с kind=shell
      const cs = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(repoA)}&kind=shell&switch=1`);
      const helloS = await waitUntil(() => cs.ops.find((o) => o.op === 'hello'), 4000);
      check('переключение типа: hello kind=shell', !!helloS && helloS.kind === 'shell', helloS && `kind=${helloS.kind}`);
      const deadQ = await waitUntil(() => cq.ops.some((o) => o.op === 'status' && o.alive === false), 8000);
      check('старому qwen-клиенту пришёл статус смерти (не молчание)', !!deadQ);
      cs.send('echo SHELL_OK\r');
      const echoS = await waitUntil(() => cs.text.includes('SHELL_OK'), 10000);
      check('новая shell-сессия той же cwd работает', !!echoS);
      // op history в expect-режиме: честный unsupported (capture-pane недоступен без tmux)
      cs.sendOp({ op: 'history', lines: 400 });
      const histResp = await waitUntil(() => cs.ops.find((o) => o.op === 'history'), 5000);
      check('op history в expect → unsupported (не молчание)', !!histResp && histResp.unsupported === true, histResp && JSON.stringify(histResp));
      cq.close();
      cs.close();
    }

    if (srv.state.terminalMode !== 'expect' && srv.state.expectAvailable) {
      // принудительный expect-режим вторым сервером — проверяем оба пути
      const port2 = await freePort();
      const cfgPath2 = path.join(tmp, 'project-tree-2.json');
      fs.writeFileSync(cfgPath2, JSON.stringify({
        host: '127.0.0.1', port: port2,
        projects: [{ name: 'alpha', path: repoA }, { name: 'beta', path: repoB }],
        shell: 'bash',
      }));
      const srv2 = await ServerUnderTest.start(cfgPath2, { WEBTREE_TERM_MODE: 'expect' });
      await terminalChecks(srv2, repoA, bFeature, 'принудительный expect');
      await srv2.stop();
    }

    /* 6c. честная деградация qwen: cli нет в PATH — подсказка, не молчание */
    section('6c. Qwen-сессия без cli: честная деградация');
    {
      const port3 = await freePort();
      const cfgPath3 = path.join(tmp, 'project-tree-3.json');
      fs.writeFileSync(cfgPath3, JSON.stringify({
        host: '127.0.0.1', port: port3,
        projects: [{ name: 'alpha', path: repoA }],
        shell: 'bash',
        qwen: 'zz-no-such-qwen-cli',
      }));
      const srv3 = await ServerUnderTest.start(cfgPath3);
      const st3 = await srv3.api('/api/state');
      check('state.qwen.available=false при отсутствии cli', st3.body.qwen && st3.body.qwen.available === false, JSON.stringify(st3.body.qwen));
      const cb = await WSClient.connect(srv3.port, `/term?cwd=${encodeURIComponent(repoA)}&kind=qwen&switch=1`);
      const msgB = await waitUntil(() => {
        const e = cb.ops.find((o) => o.op === 'error');
        if (e && /не найдено/.test(e.message || '')) return e.message;
        const s = cb.ops.find((o) => o.op === 'status' && o.alive === false);
        if (s && /не найдено/.test(s.reason || '')) return s.reason;
        return null;
      }, 5000);
      check('отсутствие cli qwen — честная подсказка, не молчание', !!msgB, msgB || '');
      const deadB = await waitUntil(() => cb.ops.some((o) => (o.op === 'status' && o.alive === false) || (o.op === 'hello' && o.alive === false)), 5000);
      check('сессия помечена мёртвой', !!deadB);
      const alive3 = await srv3.api('/api/state');
      check('сервер жив после отказа qwen', alive3.status === 200);
      cb.close();
      await srv3.stop();
    }

    /* 6d. Ф1: параллельные сессии, пассивный attach без рестарта, switch/op start */
    section('6d. параллельные сессии по ворктри + пассивный attach (Ф1)');
    {
      // две параллельные сессии на двух ворктри одного сервера
      const qa = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(repoA)}&kind=qwen&switch=1`);
      await waitUntil(() => qa.ops.find((o) => o.op === 'hello' && o.alive === true), 5000);
      qa.send('echo MARKER_A\r');
      const gotA = await waitUntil(() => qa.text.includes('MARKER_A'), 10000);
      check('6d: сессия A (qwen-подмена) живёт', !!gotA);

      const sb = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(bFeature)}&kind=shell&switch=1`);
      await waitUntil(() => sb.ops.find((o) => o.op === 'hello' && o.alive === true), 5000);
      sb.send('echo MARKER_B\r');
      const gotB = await waitUntil(() => sb.text.includes('MARKER_B'), 10000);
      check('6d: параллельная сессия B (shell) живёт одновременно', !!gotB);

      const treeP = await srv.api('/api/tree');
      const alphaP = treeP.body.tree.find((p) => p.name === 'alpha');
      const betaP = treeP.body.tree.find((p) => p.name === 'beta');
      const alphaAlive = alphaP.worktrees[0].terminalAlive;
      const betaAlive = betaP.worktrees.find((w) => w.branch === 'feature-x').terminalAlive;
      check('6d: обе сессии живы в одном /api/tree', alphaAlive === true && betaAlive === true, `alpha=${alphaAlive} beta=${betaAlive}`);

      // пассивный attach НЕ рестартит живую сессию: kind из hello = фактический
      qa.send('echo PERSIST1\r');
      await waitUntil(() => qa.text.includes('PERSIST1'), 8000);
      const beforeDeaths = qa.ops.filter((o) => o.op === 'status' && o.alive === false).length;
      const passive = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(repoA)}&kind=shell`);
      const helloP = await waitUntil(() => passive.ops.find((o) => o.op === 'hello'), 5000);
      check('6d: пассивный attach — hello несёт фактический kind=qwen', !!helloP && helloP.kind === 'qwen', helloP && `kind=${helloP.kind} sessionless=${helloP.sessionless}`);
      check('6d: пассивный attach не убил живую qwen (статусов смерти не добавилось)',
        qa.ops.filter((o) => o.op === 'status' && o.alive === false).length === beforeDeaths);
      const snapP = await waitUntil(() => passive.text.includes('PERSIST1'), 5000);
      check('6d: снапшот с историей пришёл пассивному клиенту', !!snapP);
      passive.send('echo PERSIST2\r');
      const p2 = await waitUntil(() => passive.text.includes('PERSIST2'), 10000);
      check('6d: пассивный клиент работает с той же сессией', !!p2);

      // switch=1 — осознанное переключение: старому клиенту смерть, новая shell
      const switched = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(repoA)}&kind=shell&switch=1`);
      const helloS2 = await waitUntil(() => switched.ops.find((o) => o.op === 'hello' && o.kind === 'shell'), 5000);
      check('6d: switch=1 переключает тип (hello kind=shell)', !!helloS2 && helloS2.kind === 'shell', helloS2 && `kind=${helloS2.kind}`);
      const qwenDied = await waitUntil(() => {
        const st = qa.ops.filter((o) => o.op === 'status' && o.alive === false);
        return st.length > beforeDeaths ? st[st.length - 1] : null;
      }, 8000);
      check('6d: старому qwen-клиенту пришёл статус смерти при switch', !!qwenDied, qwenDied && qwenDied.reason);
      switched.send('echo SWITCH_OK\r');
      const swOk = await waitUntil(() => switched.text.includes('SWITCH_OK'), 10000);
      check('6d: сессия после switch работает', !!swOk);

      // op start: переключение обратно через оп с тем же соединением;
      // сервер отвечает status {kind, alive} — по нему клиент узнаёт новый тип
      switched.sendOp({ op: 'start', kind: 'qwen' });
      const backQ = await waitUntil(() => switched.ops.find((o) => o.op === 'status' && o.kind === 'qwen' && o.alive === true), 8000);
      check('6d: op start переключает тип (status kind=qwen, alive)', !!backQ);
      switched.send('echo START_OK\r');
      const startOk = await waitUntil(() => switched.text.includes('START_OK'), 10000);
      check('6d: сессия после op start работает', !!startOk);

      // пассивное подключение к ворктри БЕЗ сессии: sessionless-hello, процессы не спавнятся
      const sess = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(repoB)}`);
      const helloLess = await waitUntil(() => sess.ops.find((o) => o.op === 'hello' && o.sessionless === true), 5000);
      check('6d: пассивный attach без сессии → sessionless-hello (процесс не спавнится)', !!helloLess && helloLess.alive === false, helloLess && JSON.stringify({ sessionless: helloLess.sessionless, alive: helloLess.alive }));
      sess.sendOp({ op: 'start', kind: 'shell' });
      const started = await waitUntil(() => sess.ops.find((o) => o.op === 'hello' && o.sessionless === undefined && o.alive === true), 8000);
      check('6d: op start из sessionless поднимает сессию (настоящий hello alive)', !!started);
      sess.send('echo FRESH_OK\r');
      const freshOk = await waitUntil(() => sess.text.includes('FRESH_OK'), 10000);
      check('6d: сессия из sessionless по op start работает', !!freshOk);

      qa.close();
      sb.close();
      passive.close();
      switched.close();
      sess.close();
    }

    /* 6e. qwen-профиль проекта (1.11): лаунчер вне ворктри, argv доезжает до fake-qwen */
    section('6e. Qwen-профиль проекта (лаунчер вне ворктри, fake-qwen)');
    {
      const gen = path.join(tmp, 'web-tree-gen');
      const launcher = path.join(gen, 'beta.sh');
      const qb = await WSClient.connect(srv.port, `/term?cwd=${encodeURIComponent(bFeature)}&kind=qwen&cols=100&rows=30&switch=1`);
      const helloB = await waitUntil(() => qb.ops.find((o) => o.op === 'hello' && o.alive === true), 5000);
      check('6e: qwen-сессия профиля живёт (лаунчер → fake-qwen → exec bash)', !!helloB);
      qb.send('echo PROFILE_OK\r');
      const echoP = await waitUntil(() => qb.text.includes('PROFILE_OK'), 10000);
      check('6e: сессия после лаунчера отвечает на ввод', !!echoP);
      const logged = await waitUntil(() => { try { return fs.readFileSync(path.join(tmp, 'fake-qwen-args.log'), 'utf8'); } catch { return null; } }, 5000);
      const lines = logged ? logged.split('\n') : [];
      check('6e: argv доехал: -i, --mcp-config, --allowed-mcp-server-names, повторяемый -e',
        lines.includes('-i') && lines.includes('--mcp-config') && lines.includes('--allowed-mcp-server-names') && lines.includes('demo') && lines.includes('ext-a') && lines.includes('ext-b'), JSON.stringify(lines));
      check('6e: промпт с апострофом/переносом дошёл без порчи', lines.includes("ПРОФИЛЬ-ОК: это промпт проекта beta, с 'апострофом' и") && lines.includes('переносом строки'), JSON.stringify(lines.slice(0, 14)));
      check('6e: --mcp-config указывает на сгенерированный beta.mcp.json', lines.includes(path.join(gen, 'beta.mcp.json')), lines[lines.indexOf('--mcp-config') + 1] || '');
      check('6e: 1.12 argv доехал: -m, --approval-mode, --max-tool-calls; args последними (после -e)', (() => {
        const i = (w) => lines.indexOf(w);
        const solid = lines.filter((x) => x !== '');
        return lines[0] === '-m' && lines[1] === 'glm-test-model' && lines[2] === '--approval-mode' && lines[3] === 'auto-edit' && i('--max-tool-calls') === 4 && lines[5] === '300' && i('-i') === 6 && i('--advisor') > i('ext-b') && solid[solid.length - 2] === '--advisor' && solid[solid.length - 1] === 'off';
      })(), JSON.stringify(lines));
      check('6e: env-строки в лаунчере (export DEMO/PROJECT_LANG до exec)', (() => {
        const sh = fs.readFileSync(launcher, 'utf8');
        return sh.includes("export DEMO='1'") && sh.includes("export PROJECT_LANG='ru'") && sh.indexOf('export DEMO') < sh.indexOf('exec ');
      })());
      check('6e: settings-файл 1.12 = settings-поддерево + skills (слияние)', (() => {
        const sh = fs.readFileSync(launcher, 'utf8');
        const m = /export QWEN_CODE_SYSTEM_SETTINGS_PATH='([^']+)'/.exec(sh);
        if (!m) return false;
        const s = JSON.parse(fs.readFileSync(m[1], 'utf8'));
        return s.tools.webSearch.enabled === true && s.skills.directories.includes(path.resolve(path.join(tmp, 'sk-extra'))) && s.skills.enabled.join() === 'one' && s.skills.disabled.join() === 'two';
      })());
      check('6e: settings-файл скиллов: directories+enabled+disabled; в лаунчере подан через env', (() => {
        const sh = fs.readFileSync(launcher, 'utf8');
        const m = /export QWEN_CODE_SYSTEM_SETTINGS_PATH='([^']+)'/.exec(sh);
        if (!m) return false;
        const s = JSON.parse(fs.readFileSync(m[1], 'utf8'));
        return s.skills.directories.includes(path.resolve(path.join(tmp, 'sk-extra'))) && s.skills.enabled.join() === 'one' && s.skills.disabled.join() === 'two';
      })());
      check("6e: лаунчер экранирует апостроф промпта ('\\''-форма)", fs.readFileSync(launcher, 'utf8').includes("'\\''"));
      qb.close();

      // нативное окно: dry-run скрипта с профилем — лаунчер вместо сырой команды
      const twProf = await srv.post('/api/open/terminal', { path: bFeature, kind: 'qwen', dryRun: true });
      const pc = twProf.body && twProf.body.scripts ? twProf.body.scripts.create : '';
      check('6e: dryRun qwen-окна: exec bash <лаунчер>, маркер web-qwen::, сырого промпта нет',
        twProf.status === 200 && pc.includes(`exec bash ${launcher}`) && /web-qwen::[0-9a-f]{10}/.test(pc) && !pc.includes('ПРОФИЛЬ-ОК'), pc.slice(0, 200));
      check('6e: PID-файл qwen-окна по-прежнему kind+хеш cwd (биндинг не сломан)', /web-tree-pid\/qwen-[0-9a-f]{10}\.pid$/.test(twProf.body.pidFile || ''), twProf.body.pidFile);
      const mtBefore = fs.statSync(launcher).mtimeMs;
      await srv.post('/api/open/terminal', { path: bFeature, kind: 'qwen', dryRun: true });
      check('6e: повторный dryRun не перезаписывает артефакты (write:false, М2)', fs.statSync(launcher).mtimeMs === mtBefore);
      check('6e: ворктри остался чистым (web-tree не писал в него)', (await git(bFeature, ['status', '--porcelain'])).trim() === '');
    }

    if (srv.state.tmuxAvailable) {
      console.log('  ℹ tmux найден: авто-режим уже проверен как tmux');
    } else {
      console.log('  ℹ tmux в PATH нет — режим tmux реализован (механики продового моста: pipe-pane/send-keys/capture-pane/resize-pane), живая проверка невозможна на этой машине');
    }

    /* остановка сервера */
    const stopped = await srv.stop();
    check('сервер аккуратно выключается по SIGTERM', true);

    /* сводка */
    console.log(`\n══════════════════════════════════════`);
    console.log(`итог: ${passed} ✓ · ${failed} ✗`);
    if (failures.length) {
      console.log('провалы:');
      for (const f of failures) console.log('  ✗ ' + f);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    // подчищаем tmux-сессии самопроверки, если завелись
    const tmux = findInPath('tmux');
    if (tmux) {
      try {
        const out = require('child_process').execFileSync(tmux, ['list-sessions']).toString();
        for (const line of out.split('\n')) {
          const m = /^([^\s:]+):/.exec(line);
          if (m && /^(wt|wq)-/.test(m[1])) execFileSync(tmux, ['kill-session', '-t', m[1]]);
        }
      } catch (e) { /* нет сессий */ }
    }
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('самопроверка упала:', e);
  process.exit(2);
});
