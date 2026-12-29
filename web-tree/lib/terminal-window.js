'use strict';
/*
 * terminal-window.js — нативное окно Terminal.app для ворктри (follow-up #11,
 * запрос Олега: «хочу окно терминала; повторный клик — переключение на него,
 * а не новый»).
 *
 * Привязка ворктри→окно живёт В САМИХ ОКНАХ: табу ставится custom title с
 * маркером web-tree::<хеш пути>. Клик = скан окон Terminal по маркеру: найдено
 * — окно выводится вперёд (фокус), не найдено — создаётся новое (cd в ворктри).
 * Привязка переживает рестарт сервера; умирает с закрытием окна/ребутом.
 *
 * osascript при первом вызове попросит разовое разрешение «управлять
 * Terminal.app» (TCC) — это ожидаемо, отказ = честная 503 и фолбэк на панель.
 */
const { execFile } = require('child_process');
const { sha1hex, isDirectory } = require('./util');

/** Маркер привязки ворктри→окно (custom title таба Terminal). */
function markerFor(cwd) {
  return 'web-tree::' + sha1hex(String(cwd)).slice(0, 10);
}

/** AppleScript: найти окно по маркеру → фокус; иначе новое окно с cd в ворктри.
 *  Чистая функция — юнит-тесты и dryRun проверяют строку без запуска osascript. */
function buildScript(cwd) {
  const marker = markerFor(cwd);
  const p = String(cwd).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return [
    'tell application "Terminal"',
    '  repeat with w in windows',
    '    try',
    `      if custom title of selected tab of w is "${marker}" then`,
    '        set frontmost of w to true',
    '        activate',
    '        return "switched"',
    '      end if',
    '    end try',
    '  end repeat',
    `  set t to do script "cd \\"${p}\\""`,
    `  set custom title of t to "${marker}"`,
    '  activate',
    '  return "opened"',
    'end tell',
  ].join('\n');
}

/**
 * Открыть/переключить нативное окно Terminal.app в ворктри.
 * @param {{path:string, dryRun?:boolean}} opts — dryRun возвращает скрипт без запуска.
 */
function openTerminalWindow({ path: dir, dryRun = false } = {}) {
  if (!dir || !isDirectory(dir)) {
    return Promise.resolve({ code: 400, body: { ok: false, error: 'не каталог: ' + (dir || '(пусто)') } });
  }
  if (process.platform !== 'darwin') {
    return Promise.resolve({ code: 503, body: { ok: false, error: 'нативные окна Terminal.app — только macOS' } });
  }
  const script = buildScript(dir);
  if (dryRun) return Promise.resolve({ code: 200, body: { ok: true, action: 'dry-run', script } });
  return new Promise((resolve) => {
    execFile('/usr/bin/osascript', ['-e', script], { timeout: 8000 }, (err, stdout, stderr) => {
      if (err) {
        const why = String(stderr || err.message).trim().slice(0, 200);
        return resolve({ code: 503, body: { ok: false, error: 'osascript: ' + why + ' — при первом запросе разрешите управление Terminal.app' } });
      }
      const action = String(stdout || '').trim() === 'switched' ? 'switched' : 'opened';
      resolve({ code: 200, body: { ok: true, action } });
    });
  });
}

module.exports = { markerFor, buildScript, openTerminalWindow };
