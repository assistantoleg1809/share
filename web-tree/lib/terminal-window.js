'use strict';
/*
 * terminal-window.js — нативные окна Terminal.app для ворктри (follow-up #11/#12)
 * и правило «один экземпляр программы на ворктри, повторный клик = переключение».
 *
 * Биндинг ворктри+программа→окно — через PID-ФАЙЛ (1.10.2, живой фидбек Олега:
 * маркер в custom title умирал — qwen перезаписывает заголовок таба через OSC 0
 * на каждый ре-рендер, и дубль возвращался; pgrep/lsof-валидация промахивалась
 * на дочерних процессах). Механика:
 *   создать:  `cd "ворктри" && echo $$ > <pidfile> && exec qwen` — PID оболочки
 *             после exec = PID программы, файл пишется ДО запуска;
 *   клик:     pidfile → процесс жив? (kill -0) → его tty (ps -o tty=) →
 *             этот tty есть среди табов Terminal? → фокус таба;
 *   иначе:    новый таб (создать + маркер web-qwen::/web-tree:: для глаз).
 * PID-файл на диске → привязка переживает рестарт сервера; процесс умер
 * (qwen exit / окно закрыли) → честно «новый экземпляр». Ступень pgrep/lsof
 * по всем табам осталась fallback'ом на случай потери pidfile.
 *
 * osascript при первом вызове попросит разовое разрешение «управлять
 * Terminal.app» (TCC) — отказ = честная 503 и фолбэк на панель.
 */
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sha1hex, isDirectory } = require('./util');

const PID_DIR = path.join(os.tmpdir(), 'web-tree-pid');

function ensurePidDir() {
  try { fs.mkdirSync(PID_DIR, { recursive: true }); } catch { /* ignore */ }
}

function pidFileFor(cwd, kind) {
  return path.join(PID_DIR, `${kind}-${sha1hex(String(cwd)).slice(0, 10)}.pid`);
}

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

/** Поднять окно и выбрать таб. wid/tidx — только целые числа (санитизация на call-site).
 *  Выбор УЖЕ выбранного таба Terminal.app бросает -10006 («tab 1 на tab 1») —
 *  гарды на оба действия, ошибки не должны ронять «переключение» на живое окно. */
function focusScript(wid, tidx) {
  return [
    'tell application "Terminal"',
    `  set w to window id ${wid}`,
    '  try',
    `    if (index of selected tab of w) is not ${tidx} then set selected tab of w to tab ${tidx}`,
    '  end try',
    '  try',
    '    set index of w to 1',
    '  end try',
    '  activate',
    'end tell',
  ].join('\n');
}

/** Создать таб: cd → записать PID оболочки → exec программа (PID сохраняется);
 *  маркер — для глаз человека; возвращает tty нового таба. */
function createScript(cwd, { kind = 'shell', qwenCommand = 'qwen', shellCommand = 'bash' } = {}) {
  const marker = markerFor(cwd, kind);
  const p = String(cwd).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const pidFile = pidFileFor(cwd, kind).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const prog = (kind === 'qwen' ? String(qwenCommand || 'qwen') : String(shellCommand || 'bash')).replace(/["\\]/g, '');
  const command = `cd \\"${p}\\" && echo $$ > \\"${pidFile}\\" && exec ${prog}`;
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

/** Живой bиндинг из pidfile: {tty, pid, cmd} или null.
 *  Процесс жив = kill -0; его tty и командная строка — через ps (сервер работает
 *  без песочницы). cmdword в командной строке — страховка от переиспользования
 *  PID системой: чужой процесс с тем же PID → биндинг не наш. */
function findBinding(cwd, kind, cmdword) {
  ensurePidDir();
  const file = pidFileFor(cwd, kind);
  let pid = 0;
  try { pid = parseInt(fs.readFileSync(file, 'utf8').trim(), 10) || 0; } catch { return Promise.resolve(null); }
  if (!pid) return Promise.resolve(null);
  let alive = true;
  try { process.kill(pid, 0); } catch { alive = false; }
  if (!alive) {
    try { fs.unlinkSync(file); } catch { /* ignore */ }
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    execFile('/bin/ps', ['-o', 'tty=,command=', '-p', String(pid)], { timeout: 5000 }, (err, stdout) => {
      if (err) return resolve(null);
      const out = String(stdout || '').trim();
      if (!out) { try { fs.unlinkSync(file); } catch { /* ignore */ } return resolve(null); }
      const tty = out.split(/\s+/)[0] || '';
      const cmd = out.slice(tty.length).trim();
      if (/^ttys\d+$/.test(tty) && (!cmdword || cmd.includes(cmdword))) resolve({ tty: '/dev/' + tty, pid, cmd });
      else { try { fs.unlinkSync(file); } catch { /* ignore */ } resolve(null); }
    });
  });
}

/** Fallback-ступень: на этом tty живёт процесс нашей команды И его cwd == ворктри? */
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

function logDecision(msg) {
  console.log('[term-window]', msg);
}

/**
 * Открыть/переключить нативное окно Terminal.app для ворктри.
 * @param {{path:string, kind?:'shell'|'qwen', qwenCommand?:string, shellCommand?:string,
 *          cmdword?:string, dryRun?:boolean}} opts — dryRun возвращает скрипты.
 */
async function openTerminalWindow({ path: dir, kind = 'shell', qwenCommand = 'qwen', shellCommand = 'bash', cmdword = '', dryRun = false } = {}) {
  if (!dir || !isDirectory(dir)) {
    return { code: 400, body: { ok: false, error: 'не каталог: ' + (dir || '(пусто)') } };
  }
  if (process.platform !== 'darwin') {
    return { code: 503, body: { ok: false, error: 'нативные окна Terminal.app — только macOS' } };
  }
  if (kind !== 'shell' && kind !== 'qwen') {
    return { code: 400, body: { ok: false, error: 'kind — shell или qwen' } };
  }
  ensurePidDir();
  const marker = markerFor(dir, kind);
  const create = createScript(dir, { kind, qwenCommand, shellCommand });
  const list = listScript();
  const focus = focusScript('WINDOW_ID', 'TAB_INDEX'); // пример для dryRun
  if (dryRun) {
    return { code: 200, body: { ok: true, action: 'dry-run', scripts: { list, focus, create }, pidFile: pidFileFor(dir, kind) } };
  }

  const listed = await runOsascript(list);
  if (!listed.ok) {
    return { code: 503, body: { ok: false, error: 'osascript: ' + listed.error + ' — при первом запросе разрешите управление Terminal.app' } };
  }
  const tabs = parseTabs(listed.out);
  if (tabs.length === 0) logDecision(`${kind} ${dir}: табов Terminal нет — создаю окно`);

  // ступень 1: PID-биндинг — процесс жив и его tty есть среди табов Terminal
  const binding = await findBinding(dir, kind, cmdword);
  if (binding) {
    const t = tabs.find((x) => x.tty === binding.tty);
    if (t) {
      const focused = await runOsascript(focusScript(parseInt(t.wid, 10), parseInt(t.tidx, 10)));
      if (!focused.ok) return { code: 503, body: { ok: false, error: 'osascript: ' + focused.error } };
      logDecision(`${kind} ${dir}: фокус существующего окна (tty ${binding.tty}, pid ${binding.pid})`);
      return { code: 200, body: { ok: true, action: 'switched' } };
    }
    logDecision(`${kind} ${dir}: процесс жив (pid ${binding.pid}, tty ${binding.tty}), но таба в Terminal нет — создаю окно`);
  }
  // ступень 2 (fallback): pidfile потерян (чистили tmp) — ищем живой процесс
  // команды в cwd по всем табам через pgrep+lsof
  for (const t of tabs) {
    if (await processOnTty(t.tty, cmdword, dir)) {
      const focused = await runOsascript(focusScript(parseInt(t.wid, 10), parseInt(t.tidx, 10)));
      if (!focused.ok) return { code: 503, body: { ok: false, error: 'osascript: ' + focused.error } };
      logDecision(`${kind} ${dir}: нашёл живой процесс по скану (tty ${t.tty}) — фокус`);
      return { code: 200, body: { ok: true, action: 'switched' } };
    }
  }
  // ступень 3: живого экземпляра нет — создаём
  const created = await runOsascript(create);
  if (!created.ok) {
    return { code: 503, body: { ok: false, error: 'osascript: ' + created.error + ' — при первом запросе разрешите управление Terminal.app' } };
  }
  logDecision(`${kind} ${dir}: создал окно (tty ${created.out || '?'}, маркер ${marker})`);
  return { code: 200, body: { ok: true, action: 'opened' } };
}

module.exports = { markerFor, buildScript: createScript, listScript, focusScript, findBinding, pidFileFor, openTerminalWindow };
