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
 *   (удаления ворктри в API нет — диспетчер не удаляет, решает человек через git)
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
const { resolveProject, ensureLauncher, genDir } = require('./lib/qwen-profile');
const wsLib = require('./lib/ws');
const { clampInt, isDirectory, pathExists, expandHome, findInPath } = require('./lib/util');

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

/* ── qwen-профили проектов (1.11) ────────────────────────────────── */

// ворктри → имя проекта (заполняется в buildTree из git worktree list);
// до первого построения дерева работает prefix-fallback в resolveProject
const WT_OWNER = new Map();
// предупреждения генерации лаунчеров — видны в /api/state (qwen.profileWarnings)
const QWEN_PROFILE_WARNINGS = [];
// лаунчер исполняется фиксированным bash: файл генерируем сами, zsh-нюансов нет
const LAUNCHER_SHELL = 'bash';

/** Ворктри → запуск профиля: {argv:[bash, <лаунчер>], cmdword} или null.
 *  Лаунчер перегенерируется при каждом вызове (идемпотентно, контент из CFG —
 *  рассинхрона нет); dryRun — вычислить без записи на диск (контракт dryRun:
 *  без побочных эффектов, ревью 2026-12-30, М2). Ошибка генерации → null
 *  (запуск без профиля) + warning. */
function qwenProfileLaunch(cwd, { write = true } = {}) {
  const proj = resolveProject(cwd, CFG.projects, WT_OWNER);
  const profile = proj && proj.qwen;
  if (!profile) return null;
  const baseWords = String(profile.command || CFG.qwen || 'qwen').trim().split(/\s+/).filter(Boolean);
  const r = ensureLauncher({ project: proj, profile, genDir: genDir(), baseWords, write });
  for (const w of r.warnings) {
    if (!QWEN_PROFILE_WARNINGS.includes(w)) QWEN_PROFILE_WARNINGS.push(w);
    log('qwen-профиль:', w);
  }
  if (r.error) {
    if (!QWEN_PROFILE_WARNINGS.includes(r.error)) QWEN_PROFILE_WARNINGS.push(r.error);
    log('qwen-профиль:', r.error);
    return null;
  }
  return {
    argv: [LAUNCHER_SHELL, r.launcherPath],
    // слово процесса для pgrep-валидации tty: после exec лаунчера процесс — базовая команда
    cmdword: baseWords[0],
  };
}

/** Сводка профиля для /api/state (только счётчики/булевы, не тексты). */
function qwenSummary(q) {
  if (!q) return null;
  return {
    hasProfile: true,
    prompt: !!q.prompt,
    promptFile: !!q.promptFile,
    model: q.model || null,
    approvalMode: q.approvalMode || null,
    includeDirectories: (q.includeDirectories || []).length,
    systemPrompt: !!(q.systemPrompt || q.systemPromptFile),
    appendSystemPrompt: !!(q.appendSystemPrompt || q.appendSystemPromptFile),
    outputStyle: q.outputStyle || null,
    fallbackModels: (q.fallbackModels || []).length,
    allowedTools: (q.allowedTools || []).length,
    excludeTools: (q.excludeTools || []).length,
    disabledSlashCommands: (q.disabledSlashCommands || []).length,
    maxSessionTurns: q.maxSessionTurns != null ? q.maxSessionTurns : null,
    maxWallTime: q.maxWallTime || null,
    maxToolCalls: q.maxToolCalls != null ? q.maxToolCalls : null,
    maxSubagentDepth: q.maxSubagentDepth != null ? q.maxSubagentDepth : null,
    sandbox: !!q.sandbox,
    skillsDirectories: q.skills && q.skills.directories ? q.skills.directories.length : 0,
    skillsEnabled: q.skills && q.skills.enabled ? q.skills.enabled.length : 0,
    skillsDisabled: q.skills && q.skills.disabled ? q.skills.disabled.length : 0,
    mcpServers: q.mcpServers ? Object.keys(q.mcpServers).length : 0,
    mcpConfigFile: !!q.mcpConfigFile,
    allowedMcpServers: (q.allowedMcpServers || []).length,
    extensions: (q.extensions || []).length,
    envCount: q.env ? Object.keys(q.env).length : 0,
    settingsKeys: q.settings ? Object.keys(q.settings).length : 0,
    argsCount: (q.args || []).length,
    command: q.command || null,
  };
}

const TERM = new TerminalManager({ shell: CFG.shell, qwen: CFG.qwen, qwenRowsMultiplier: CFG.qwenRowsMultiplier, qwenResolver: (cwd) => qwenProfileLaunch(cwd) });

/* ── дерево ──────────────────────────────────────────────────────── */

let treeInFlight = null;
function getTree() {
  if (treeInFlight) return treeInFlight;
  treeInFlight = buildTree().finally(() => { treeInFlight = null; });
  return treeInFlight;
}

async function buildTree() {
  WT_OWNER.clear(); // карта пересобирается целиком: удалённые ворктри не копятся (ревью М3)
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
        upstream: null,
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
        item.upstream = st.upstream || null; // тултип чипа ↑N ↓M в деталях (1.13)
        if (!item.branch || item.branch === 'detached') item.branch = st.branch || item.branch;
      } else {
        item.error = st.error;
      }
      WT_OWNER.set(realPath(w.path), proj.name); // карта владельцев для qwen-профилей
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

// удаление ворктри сознательно НЕ реализовано (решение Олега, follow-up #13):
// диспетчер создаёт ворктри/терминалы/IDE, удаляет человек сам через git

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
        projects: CFG.projects.map((x) => ({ name: x.name, path: x.path, qwen: qwenSummary(x.qwen) })),
        editors: CFG.editors,
        defaultEditor: CFG.defaultEditor,
        shell: CFG.shell,
        qwen: { command: TERM.qwenCommand, available: TERM.isQwenAvailable(), rowsMultiplier: TERM.qwenRowsMultiplier, profileWarnings: QWEN_PROFILE_WARNINGS },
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
    if (req.method === 'POST' && (p === '/api/worktree/create' || p === '/api/open/ide' || p === '/api/open/terminal')) {
      let body;
      try { body = await readBody(req); } catch (e) { return json(res, 400, { ok: false, error: e.message }); }
      if (p === '/api/worktree/create') { const r = await handleCreate(body); return json(res, r.code, r.body); }
      if (p === '/api/open/terminal') {
        // нативное окно Terminal.app для ворктри: shell и qwen (follow-up #11/#12/#13);
        // выключается ключом terminalWindow:false — кнопки работают через панель
        if (!CFG.terminalWindow) return json(res, 503, { ok: false, error: 'выключено: terminalWindow:false в конфиге' });
        const kind = body.kind == null ? 'shell' : body.kind;
        if (kind !== 'shell' && kind !== 'qwen') return json(res, 400, { ok: false, error: 'kind — shell или qwen' });
        const target = realPath(expandHome(typeof body.path === 'string' ? body.path : ''));
        // cmdword — слово процесса для pgrep-валидации tty (shell: оболочка; qwen: его cli);
        // у проекта с профилем запускается лаунчер, процесс после exec — базовая команда профиля;
        // dryRun — профиль вычисляется без записи артефактов
        const prof = kind === 'qwen' ? qwenProfileLaunch(target, { write: body.dryRun !== true }) : null;
        const qwenCommand = prof ? `${LAUNCHER_SHELL} ${prof.argv[1]}` : CFG.qwen;
        const cmdword = kind === 'qwen'
          ? ((prof && prof.cmdword) || String(CFG.qwen || 'qwen').split(/\s+/)[0])
          : String(CFG.shell || 'bash');
        const r = await openTerminalWindow({ path: target, kind, qwenCommand, shellCommand: CFG.shell, cmdword, dryRun: body.dryRun === true });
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
  const profProjects = CFG.projects.filter((p) => p.qwen);
  if (profProjects.length) {
    log('qwen-профили: ' + profProjects.map((p) => {
      const q = p.qwen;
      const parts = [];
      if (q.prompt || q.promptFile) parts.push('промпт');
      if (q.model) parts.push(`модель ${q.model}`);
      if (q.approvalMode) parts.push(q.approvalMode);
      if (q.skills) parts.push('скиллы');
      if (q.mcpServers || q.mcpConfigFile) parts.push('MCP');
      if ((q.extensions || []).length) parts.push(`расширений: ${q.extensions.length}`);
      if (q.env && Object.keys(q.env).length) parts.push(`env: ${Object.keys(q.env).length}`);
      if (q.settings && Object.keys(q.settings).length) parts.push(`settings: ${Object.keys(q.settings).length}`);
      if ((q.args || []).length) parts.push(`args: ${q.args.length}`);
      return `«${p.name}» (${parts.join('+') || 'пусто'})`;
    }).join(', ') + ` · генерация: ${genDir()}`);
  }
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
