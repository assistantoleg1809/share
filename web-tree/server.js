#!/usr/bin/env node
'use strict';
/*
 * web-tree — веб-диспетчерская «дерево проектов → git worktree».
 * Node stdlib, ноль npm-зависимостей: node web-tree/server.js [--config файл]
 * и открой http://127.0.0.1:7843/ в Safari.
 *
 * API:
 *   GET  /api/state           версия, конфиг (путь+предупреждения), редакторы, режим терминала
 *   GET  /api/tree            [{name, path, exists, error, worktreeCount, worktrees:[…]}]
 *   GET  /api/branches        ?project=имя → локальные ветки (для формы создания)
 *   POST /api/worktree/create {project, branch, base?, path?}
 *   POST /api/worktree/remove {project, path}   (только не-основные чекауты)
 *   POST /api/open/ide        {path, editor, dryRun?} — allowlist, фолбэк open -a
 *   WS   /term?cwd=…&kind=shell|qwen&cols=N&rows=M — терминал/Qwen-сессия:
 *        текстовые кадры + JSON-опы ({"op":"resize",…}, {"op":"restart"}, {"op":"kill"})
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const { loadConfig, ConfigError } = require('./lib/config');
const gitApi = require('./lib/git');
const { openIde } = require('./lib/ide');
const { openTerminalWindow } = require('./lib/terminal-window');
const { TerminalManager } = require('./lib/terminal');
const { scanShipKit } = require('./lib/shipkit');
const wsLib = require('./lib/ws');
const { clampInt, isDirectory, pathExists, expandHome } = require('./lib/util');

const VERSION = require('./package.json').version;
const PUBLIC_DIR = path.join(__dirname, 'public');

/** Канонический путь (macOS: /var — симлинк на /private/var; git worktree list отдаёт реальные пути). */
function realPath(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}

/* ── CLI ─────────────────────────────────────────────────────────── */
const ARG = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    const v = process.argv[i + 1];
    if (v === undefined || v.startsWith('--')) ARG[k] = true;
    else { ARG[k] = v; i++; }
  }
}

function log() { console.log('[web-tree]', ...arguments); }

let CFG;
try {
  CFG = loadConfig({ explicitPath: ARG.config, serverDir: __dirname, cwd: process.cwd() });
} catch (e) {
  if (e instanceof ConfigError) { console.error('[web-tree] ' + e.message); process.exit(1); }
  throw e;
}
if (ARG.port) CFG.port = clampInt(ARG.port, CFG.port, 0, 65535);
if (ARG.host && typeof ARG.host === 'string') CFG.host = ARG.host;

const TERM = new TerminalManager({ shell: CFG.shell, qwen: CFG.qwen, qwenRowsMultiplier: CFG.qwenRowsMultiplier });

/* ── дерево ──────────────────────────────────────────────────────── */

let treeInFlight = null;
function getTree() {
  if (treeInFlight) return treeInFlight;
  treeInFlight = buildTree().finally(() => { treeInFlight = null; });
  return treeInFlight;
}

async function buildTree() {
  return Promise.all(CFG.projects.map(async (proj) => {
    const entry = {
      name: proj.name,
      path: proj.path,
      exists: isDirectory(proj.path),
      error: null,
      worktreeCount: 0,
      worktrees: [],
    };
    if (!entry.exists) {
      entry.error = 'каталог проекта не существует';
      return entry;
    }
    const wt = await gitApi.listWorktrees(proj.path);
    if (!wt.ok) {
      entry.error = 'это не git-репозиторий? ' + wt.error;
      return entry;
    }
    entry.worktrees = await Promise.all(wt.worktrees.map(async (w) => {
      const item = {
        path: w.path,
        branch: w.branch || (w.detached ? 'detached' : null),
        head: w.head ? w.head.slice(0, 7) : null,
        isMain: w.isMain,
        bare: w.bare,
        detached: !!w.detached,
        pathExists: true,
        dirty: null,
        ahead: null,
        behind: null,
        terminalAlive: false,
        shipkit: null,
        error: null,
      };
      if (w.bare) { item.pathExists = pathExists(w.path); return item; }
      item.pathExists = pathExists(w.path);
      if (!item.pathExists) {
        item.error = 'каталог ворктри отсутствует';
        return item;
      }
      const st = await gitApi.statusSummary(w.path);
      if (st.ok) {
        item.dirty = st.dirty;
        item.ahead = st.ahead;
        item.behind = st.behind;
        if (!item.branch || item.branch === 'detached') item.branch = st.branch || item.branch;
      } else {
        item.error = st.error;
      }
      item.terminalAlive = await TERM.isAlive(w.path);
      // ship-kit: нет каталога → null (в UI тихо)
      item.shipkit = scanShipKit(w.path);
      return item;
    }));
    entry.worktreeCount = entry.worktrees.length;
    return entry;
  }));
}

/* ── POST-обработки ─────────────────────────────────────────────── */

function projectByName(name) {
  return CFG.projects.find((p) => p.name === name) || null;
}

async function handleCreate(body) {
  const proj = projectByName(body.project);
  if (!proj) return { code: 400, body: { ok: false, error: `неизвестный проект «${body.project}»` } };
  const branch = typeof body.branch === 'string' ? body.branch.trim() : '';
  if (!branch) return { code: 400, body: { ok: false, error: 'укажите имя новой ветки' } };
  const v = await gitApi.checkBranchName(branch);
  if (!v.ok) return { code: 400, body: { ok: false, error: `имя ветки не проходит git check-ref-format: ${v.error}` } };
  const base = typeof body.base === 'string' && body.base.trim() ? body.base.trim() : null;

  let wtPath;
  if (typeof body.path === 'string' && body.path.trim()) {
    const p = body.path.trim();
    wtPath = path.isAbsolute(expandHome(p)) ? path.resolve(expandHome(p)) : path.resolve(proj.path, p);
  } else {
    wtPath = path.join(proj.path, '.qwen', 'worktrees', branch);
  }
  if (wtPath === '/' || wtPath === proj.path) {
    return { code: 400, body: { ok: false, error: `недопустимый путь ворктри: ${wtPath}` } };
  }
  try {
    fs.mkdirSync(path.dirname(wtPath), { recursive: true });
  } catch (e) {
    return { code: 500, body: { ok: false, error: `не удалось создать каталог ${path.dirname(wtPath)}: ${e.message}` } };
  }
  const r = await gitApi.addWorktree(proj.path, wtPath, branch, base);
  if (!r.ok) return { code: 200, body: { ok: false, error: r.error } }; // текст git — человеку в UI
  return { code: 200, body: { ok: true, path: realPath(wtPath), branch, project: proj.name } };
}

async function handleRemove(body) {
  const proj = projectByName(body.project);
  if (!proj) return { code: 400, body: { ok: false, error: `неизвестный проект «${body.project}»` } };
  const raw = typeof body.path === 'string' ? body.path.trim() : '';
  if (!raw) return { code: 400, body: { ok: false, error: 'укажите path ворктри' } };
  const target = realPath(expandHome(raw)); // /var ↔ /private/var: git отдаёт реальные пути
  const wt = await gitApi.listWorktrees(proj.path);
  if (!wt.ok) return { code: 200, body: { ok: false, error: wt.error } };
  const found = wt.worktrees.find((w) => realPath(w.path) === target);
  if (!found) {
    return { code: 400, body: { ok: false, error: `${raw} — не ворктри проекта «${proj.name}» (список: ${wt.worktrees.map((w) => w.path).join(', ') || 'пусто'})` } };
  }
  if (found.isMain) {
    return { code: 400, body: { ok: false, error: `${found.path} — основной чекаут проекта «${proj.name}», удалить его нельзя` } };
  }
  const r = await gitApi.removeWorktree(proj.path, target);
  if (!r.ok) return { code: 200, body: { ok: false, error: r.error } };
  TERM.remove(target); // терминалы этого ворктри больше не нужны
  return { code: 200, body: { ok: true, path: target, project: proj.name } };
}

/* ── HTTP ────────────────────────────────────────────────────────── */

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function text(res, code, msg) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(msg);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function serveStatic(req, res, rel) {
  const resolved = path.resolve(PUBLIC_DIR, rel);
  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) {
    return text(res, 403, 'forbidden');
  }
  fs.readFile(resolved, (err, data) => {
    if (err) return text(res, 404, `не найдено: ${rel}`);
    // etag по содержимому: браузер каждый раз сверяет кэш. Без валидатора Safari
    // показывал устаревший index.html вместе с новым app.js — «мёртвая страница»
    const etag = '"' + require('crypto').createHash('sha1').update(data).digest('hex').slice(0, 20) + '"';
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
      return res.end();
    }
    // index.html не хранить вовсе (no-store): страница всегда с сети — иначе
    // Chrome/Safari могут показать старую разметку вместе с новым app.js
    const noStore = rel === 'index.html';
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(resolved)] || 'application/octet-stream',
      'Cache-Control': noStore ? 'no-store' : 'no-cache',
      'ETag': etag,
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  });
}

/** Промпт «Настроить с агентом»: только фиксированный путь — никакого чтения по параметрам. */
const AGENT_SETUP_PROMPT_PATH = path.join(__dirname, 'agent-setup-prompt.md');
function serveAgentSetupPrompt(res) {
  fs.readFile(AGENT_SETUP_PROMPT_PATH, (err, data) => {
    if (err) return text(res, 404, 'файл agent-setup-prompt.md не найден рядом с server.js');
    res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let acc = '';
    req.setEncoding('utf8');
    req.on('data', (c) => {
      acc += c;
      if (acc.length > 256 * 1024) { reject(new Error('тело запроса больше 256 КБ')); req.destroy(); }
    });
    req.on('end', () => {
      if (!acc) return resolve({});
      try { resolve(JSON.parse(acc)); } catch (e) { reject(new Error('тело — не JSON: ' + e.message)); }
    });
    req.on('error', reject);
  });
}

async function handleApi(req, res, url) {
  const p = url.pathname;
  try {
    if (req.method === 'GET' && p === '/api/state') {
      return json(res, 200, {
        version: VERSION,
        config: { path: CFG.configPath, source: CFG.source, warnings: CFG.warnings },
        host: CFG.host,
        port: CFG.port,
        url: `http://${CFG.host}:${CFG.port}/`,
        projects: CFG.projects.map((x) => ({ name: x.name, path: x.path })),
        editors: CFG.editors,
        defaultEditor: CFG.defaultEditor,
        shell: CFG.shell,
        qwen: { command: TERM.qwenCommand, available: TERM.isQwenAvailable(), rowsMultiplier: TERM.qwenRowsMultiplier },
        terminalWindow: CFG.terminalWindow,
        terminalMode: TERM.mode,
        tmuxAvailable: !!TERM.tmuxPath,
        expectAvailable: !!TERM.expectPath,
        sessions: TERM.sessionsInfo(),
      });
    }
    if (req.method === 'GET' && p === '/api/tree') {
      // version в дереве: клиент следит за рассинхроном в своём 4-секундном
      // поллинге, отдельный запрос /api/state не нужен (follow-up #7)
      return json(res, 200, { ok: true, version: VERSION, tree: await getTree() });
    }
    if (req.method === 'GET' && p === '/api/branches') {
      const proj = projectByName(url.searchParams.get('project') || '');
      if (!proj) return json(res, 400, { ok: false, error: `неизвестный проект «${url.searchParams.get('project')}»` });
      const r = await gitApi.localBranches(proj.path);
      if (!r.ok) return json(res, 200, { ok: false, error: r.error });
      return json(res, 200, { ok: true, branches: r.branches });
    }
    if (req.method === 'POST' && (p === '/api/worktree/create' || p === '/api/worktree/remove' || p === '/api/open/ide' || p === '/api/open/terminal')) {
      let body;
      try { body = await readBody(req); } catch (e) { return json(res, 400, { ok: false, error: e.message }); }
      if (p === '/api/worktree/create') { const r = await handleCreate(body); return json(res, r.code, r.body); }
      if (p === '/api/worktree/remove') { const r = await handleRemove(body); return json(res, r.code, r.body); }
      if (p === '/api/open/terminal') {
        // нативное окно Terminal.app для ворктри: shell и qwen (follow-up #11/#12);
        // выключается ключом terminalWindow:false — кнопки работают через панель
        if (!CFG.terminalWindow) return json(res, 503, { ok: false, error: 'выключено: terminalWindow:false в конфиге' });
        const kind = body.kind == null ? 'shell' : body.kind;
        if (kind !== 'shell' && kind !== 'qwen') return json(res, 400, { ok: false, error: 'kind — shell или qwen' });
        const target = realPath(expandHome(typeof body.path === 'string' ? body.path : ''));
        const r = await openTerminalWindow({ path: target, kind, qwenCommand: CFG.qwen, dryRun: body.dryRun === true });
        return json(res, r.code, r.body);
      }
      const r = await openIde({ ...body, editors: CFG.editors, defaultEditor: CFG.defaultEditor });
      return json(res, r.code, r.body);
    }
    return json(res, 404, { ok: false, error: `нет такого API: ${req.method} ${p}` });
  } catch (e) {
    log('API ошибка', p, e.message);
    return json(res, 500, { ok: false, error: 'внутренняя ошибка сервера: ' + e.message });
  }
}

/* ── HTTP-сервер ─────────────────────────────────────────────────── */

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;
  if (p === '/api/healthz') return text(res, 200, 'ok');
  if (p === '/agent-setup-prompt') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return text(res, 405, 'только GET');
    return serveAgentSetupPrompt(res);
  }
  if (p.startsWith('/api/')) return handleApi(req, res, url);
  if (req.method !== 'GET' && req.method !== 'HEAD') return text(res, 405, 'только GET');
  return serveStatic(req, res, p === '/' ? 'index.html' : p.replace(/^\/+/, ''));
});

/* ── WebSocket: /term?cwd=…&cols=N&rows=M ───────────────────────── */
server.on('upgrade', (req, socket) => {
  let url;
  try { url = new URL(req.url, `http://${req.headers.host || 'localhost'}`); } catch { socket.destroy(); return; }
  if (url.pathname !== '/term') { socket.destroy(); return; }
  const cwd = url.searchParams.get('cwd');
  if (!cwd || !isDirectory(cwd)) {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nтерминал: путь не существует или не каталог: ' + (cwd || '(пусто)'));
    socket.destroy();
    return;
  }
  const ws = wsLib.acceptUpgrade(req, socket);
  if (!ws) return;
  // канонический путь = ключу сессии: дерево отдаёт реальные пути из git worktree list;
  // kind — тип сессии: shell (терминал) или qwen (сессия Qwen Code)
  const cols = clampInt(url.searchParams.get('cols'), 80, 10, 500);
  const rows = clampInt(url.searchParams.get('rows'), 24, 4, 300);
  const kind = url.searchParams.get('kind') === 'qwen' ? 'qwen' : 'shell';
  const switchReq = url.searchParams.get('switch') === '1'; // осознанный запуск/переключение кнопкой;
  // без switch — пассивное подключение: живую сессию не трогаем, не создаём
  TERM.attach(ws, realPath(cwd), { cols, rows }, kind, { switch: switchReq }).catch((e) => {
    try { ws.sendOp({ op: 'error', message: 'не удалось запустить терминал: ' + e.message }); } catch { /* ignore */ }
  });
});

/* ── старт ───────────────────────────────────────────────────────── */

server.on('error', (e) => {
  console.error(`[web-tree] не удалось слушать ${CFG.host}:${CFG.port} — ${e.message}`);
  process.exit(1);
});

server.listen(CFG.port, CFG.host, () => {
  const addr = server.address();
  const url = `http://${CFG.host}:${addr.port}/`;
  log(`v${VERSION} · слушаю ${url} — открой в Safari`);
  log(`конфиг: ${CFG.configPath || '(нет — дефолты)'} · источник: ${CFG.source}`);
  for (const w of CFG.warnings) log('предупреждение:', w);
  log(`терминал: режим «${TERM.mode}» (tmux: ${TERM.tmuxPath ? 'есть' : 'нет'}, expect: ${TERM.expectPath ? 'есть' : 'нет'}, shell: ${CFG.shell})`);
  log(`qwen-сессии: «${TERM.qwenCommand}» ${TERM.isQwenAvailable() ? '— cli найден' : '— cli НЕ найден в PATH (кнопка даст подсказку)'}`);
  log(`редакторы: ${Object.keys(CFG.editors).join(', ') || '(нет)'}${CFG.defaultEditor ? ` · по умолчанию: ${CFG.defaultEditor}` : ''}`);
  log(`проектов: ${CFG.projects.length}`);
});

function shutdown() {
  log('выключаюсь: убиваю expect/pipe-сессии (tmux-сессии остаются жить)');
  TERM.shutdown();
  try { server.close(); } catch { /* ignore */ }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
