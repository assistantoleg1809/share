'use strict';
/*
 * terminal-window.js — нативные окна Terminal.app для ворктри (follow-up #11/#12)
 * и правило «один экземпляр программы на ворктри, повторный клик = переключение».
 *
 * Биндинг ворктри+программа→окно — ТРЁХСТУПЕНЧАТЫЙ, чтобы переживать то, что
 * qwen (ink) перезаписывает заголовок таба через OSC (симптом Олега 1.9: дубль):
 *   1. tty-биндинг: при создании таб возвращается вместе со своим tty — сервер
 *      хранит Map «kind|cwd → tty»; клик ищет таб ПО TTY (титул-независимо);
 *   2. custom title: маркер web-tree::/web-qwen::<хеш> — fallback, если tty
 *      из Map уже не существует (сервер перезапускали, tty-протух);
 *   3. иначе — новый таб (cd [+ qwen]) + маркер + запомнить tty.
 * Привязка переживает рестарт сервера только через custom title (Map в памяти);
 * мёртвый qwen-процесс = легитимно «новый экземпляр».
 *
 * osascript при первом вызове попросит разовое разрешение «управлять
 * Terminal.app» (TCC) — отказ = честная 503 и фолбэк на панель.
 */
const { execFile } = require('child_process');
const { sha1hex, isDirectory } = require('./util');

const ttyBindings = new Map(); // 'kind|/abs/cwd' → '/dev/ttys00N' — fast-path, валидируется перед фокусом

function markerFor(cwd, kind = 'shell') {
  const prefix = kind === 'qwen' ? 'web-qwen::' : 'web-tree::';
  return prefix + sha1hex(String(cwd)).slice(0, 10);
}

/** Список всех табов всех окон: «id окна | индекс таба | tty | custom title». */
function listScript() {
  return [
    'tell application "Terminal"',
    '  set out to ""',
    '  repeat with w in windows',
    '    set tidx to 0',
    '    repeat with t in tabs of w',
    '      set tidx to tidx + 1',
    '      set out to out & ((id of w) as string) & "|" & (tidx as string) & "|" & (tty of t) & "|" & (custom title of t) & linefeed',
    '    end repeat',
    '  end repeat',
    '  return out',
    'end tell',
  ].join('\n');
}

/** Поднять окно и выбрать таб. wid/tidx — только целые числа (санитизация на call-site). */
function focusScript(wid, tidx) {
  return [
    'tell application "Terminal"',
    `  set w to window id ${wid}`,
    `  set selected tab of w to tab ${tidx}`,
    '  set index of w to 1',
    '  activate',
    'end tell',
  ].join('\n');
}

/** Создать таб: cd [+ && qwen] + маркер; возвращает tty нового таба. */
function createScript(cwd, { kind = 'shell', qwenCommand = 'qwen' } = {}) {
  const marker = markerFor(cwd, kind);
  const p = String(cwd).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const qwen = String(qwenCommand || 'qwen').replace(/["\\]/g, '');
  const command = kind === 'qwen' ? `cd \\"${p}\\" && ${qwen}` : `cd \\"${p}\\"`;
  return [
    'tell application "Terminal"',
    `  set t to do script "${command}"`,
    `  set custom title of t to "${marker}"`,
    '  activate',
    '  return (tty of t)',
    'end tell',
  ].join('\n');
}

function runOsascript(script) {
  return new Promise((resolve) => {
    execFile('/usr/bin/osascript', ['-e', script], { timeout: 8000 }, (err, stdout, stderr) => {
      if (err) resolve({ ok: false, error: String(stderr || err.message).trim().slice(0, 200) });
      else resolve({ ok: true, out: String(stdout || '').trim() });
    });
  });
}

function parseTabs(out) {
  const rows = [];
  for (const line of String(out).split('\n')) {
    if (!line) continue;
    const parts = line.split('|');
    if (parts.length < 3) continue;
    rows.push({ wid: parts[0], tidx: parts[1], tty: parts[2], custom: parts.slice(3).join('|') });
  }
  return rows;
}

/** На этом tty живёт процесс нашей команды И его cwd == ворктри?
 *  Вердикт агента #13: tty-номера переиспользуются системой — без pgrep+lsof
 *  фокус уедет в чужое окно. pgrep -f (полная командная строка: qwen — это
 *  node-процесс с именем 'node'), cwd — через lsof. */
function processOnTty(tty, cmdword, dir) {
  const shortTty = String(tty).replace(/^\/dev\//, '');
  if (!/^ttys\d+$/.test(shortTty)) return Promise.resolve(false);
  const pg = new Promise((resolve) => {
    execFile('/usr/bin/pgrep', ['-t', shortTty, '-f', cmdword], { timeout: 5000 }, (err, stdout) => {
      resolve(err ? null : String(stdout || '').trim());
    });
  });
  const lo = (pid) => new Promise((resolve) => {
    execFile('/usr/bin/lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'], { timeout: 5000 }, (err, stdout) => {
      if (err) return resolve(false);
      const line = String(stdout || '').split('\n').find((l) => l.startsWith('n/'));
      resolve(!!line && line.slice(1) === dir);
    });
  });
  return pg.then((pids) => {
    if (!pids) return false;
    const first = pids.split('\n')[0].trim();
    return first ? lo(first) : false;
  });
}

/**
 * Открыть/переключить нативное окно Terminal.app для ворктри.
 * @param {{path:string, kind?:'shell'|'qwen', qwenCommand?:string, cmdword?:string, dryRun?:boolean}} opts
 *   cmdword — слово процесса для pgrep-валидации (shell: CFG.shell; qwen: первое
 *   слово CFG.qwen). dryRun возвращает все три скрипта без запуска osascript.
 */
async function openTerminalWindow({ path: dir, kind = 'shell', qwenCommand = 'qwen', cmdword = 'qwen', dryRun = false } = {}) {
  if (!dir || !isDirectory(dir)) {
    return { code: 400, body: { ok: false, error: 'не каталог: ' + (dir || '(пусто)') } };
  }
  if (process.platform !== 'darwin') {
    return { code: 503, body: { ok: false, error: 'нативные окна Terminal.app — только macOS' } };
  }
  if (kind !== 'shell' && kind !== 'qwen') {
    return { code: 400, body: { ok: false, error: 'kind — shell или qwen' } };
  }
  const create = createScript(dir, { kind, qwenCommand });
  const list = listScript();
  const focus = focusScript('WINDOW_ID', 'TAB_INDEX'); // пример для dryRun
  if (dryRun) {
    return { code: 200, body: { ok: true, action: 'dry-run', scripts: { list, focus, create } } };
  }

  const listed = await runOsascript(list);
  if (!listed.ok) {
    return { code: 503, body: { ok: false, error: 'osascript: ' + listed.error + ' — при первом запросе разрешите управление Terminal.app' } };
  }
  const tabs = parseTabs(listed.out);
  const key = kind + '|' + dir;

  // ступень 1: fast-path по tty из Map — с ОБЯЗАТЕЛЬНОЙ валидацией, что на этом
  // tty живёт наш процесс в нашем ворктри (tty-номера переиспользуются системой,
  // вердикт агента #13); протух — стираем и ищем честным сканом
  const boundTty = ttyBindings.get(key);
  if (boundTty) {
    const t = tabs.find((x) => x.tty === boundTty);
    if (t && await processOnTty(boundTty, cmdword, dir)) {
      const focused = await runOsascript(focusScript(parseInt(t.wid, 10), parseInt(t.tidx, 10)));
      if (!focused.ok) return { code: 503, body: { ok: false, error: 'osascript: ' + focused.error } };
      return { code: 200, body: { ok: true, action: 'switched' } };
    }
    ttyBindings.delete(key);
  }
  // ступень 2: stateless-скан — живой процесс нашей команды в нашем cwd среди
  // всех табов (переживает рестарт сервера: не зависит ни от Map, ни от титулов)
  for (const t of tabs) {
    if (await processOnTty(t.tty, cmdword, dir)) {
      const focused = await runOsascript(focusScript(parseInt(t.wid, 10), parseInt(t.tidx, 10)));
      if (!focused.ok) return { code: 503, body: { ok: false, error: 'osascript: ' + focused.error } };
      ttyBindings.set(key, t.tty);
      return { code: 200, body: { ok: true, action: 'switched' } };
    }
  }
  // ступень 3: живого экземпляра нет — создаём и запоминаем его tty
  const created = await runOsascript(create);
  if (!created.ok) {
    return { code: 503, body: { ok: false, error: 'osascript: ' + created.error + ' — при первом запросе разрешите управление Terminal.app' } };
  }
  const m = created.out.match(/\/dev\/ttys\d+/);
  if (m) ttyBindings.set(key, m[0]);
  else ttyBindings.delete(key);
  return { code: 200, body: { ok: true, action: 'opened' } };
}

module.exports = { markerFor, buildScript: createScript, listScript, focusScript, openTerminalWindow, ttyBindings };
