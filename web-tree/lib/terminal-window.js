'use strict';
/*
 * terminal-window.js — нативные окна Terminal.app для ворктри (follow-up #11,
 * запрос Олега: «хочу окно терминала; повторный клик — переключение на него»;
 * follow-up #12: то же для qwen — «заморозим открытие qwen в браузере») + правило
 * «один экземпляр программы на ворктри, повторный клик = переключение».
 *
 * Привязка ворктри+программа→окно живёт В САМИХ ОКНАХ: табу ставится custom
 * title с маркером web-tree::<хеш> (shell) / web-qwen::<хеш> (qwen). Клик =
 * скан ВСЕХ табов всех окон по маркеру: найдено — окно поднимается и таб
 * выбирается (фокус), не найдено — новый таб с командой. Привязка переживает
 * рестарт сервера; умирает с закрытием окна/ребутом.
 *
 * osascript при первом вызове попросит разовое разрешение «управлять
 * Terminal.app» (TCC) — это ожидаемо, отказ = честная 503 и фолбэк на панель.
 */
const { execFile } = require('child_process');
const { sha1hex, isDirectory } = require('./util');

/** Маркер привязки ворктри+программа→окно (custom title таба Terminal). */
function markerFor(cwd, kind = 'shell') {
  const prefix = kind === 'qwen' ? 'web-qwen::' : 'web-tree::';
  return prefix + sha1hex(String(cwd)).slice(0, 10);
}

/** AppleScript: скан всех табов всех окон по маркеру → поднять окно + выбрать
 *  таб (switched); иначе новый таб с командой (opened). Чистая функция — юниты
 *  и dryRun проверяют строку без запуска osascript. kind: 'shell' (cd) |
 *  'qwen' (cd && qwen-команда из конфига). */
function buildScript(cwd, { kind = 'shell', qwenCommand = 'qwen' } = {}) {
  const marker = markerFor(cwd, kind);
  const p = String(cwd).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const qwen = String(qwenCommand || 'qwen').replace(/["\\]/g, '');
  const command = kind === 'qwen' ? `cd \\"${p}\\" && ${qwen}` : `cd \\"${p}\\"`;
  return [
    'tell application "Terminal"',
    '  repeat with w in windows',
    '    repeat with t in tabs of w',
    '      try',
    `        if custom title of t is "${marker}" then`,
    '          set index of w to 1',
    '          set selected tab of w to t',
    '          activate',
    '          return "switched"',
    '        end if',
    '      end try',
    '    end repeat',
    '  end repeat',
    `  set t to do script "${command}"`,
    `  set custom title of t to "${marker}"`,
    '  activate',
    '  return "opened"',
    'end tell',
  ].join('\n');
}

/**
 * Открыть/переключить нативное окно Terminal.app для ворктри.
 * @param {{path:string, kind?:'shell'|'qwen', qwenCommand?:string, dryRun?:boolean}} opts
 *   dryRun возвращает скрипт без запуска osascript.
 */
function openTerminalWindow({ path: dir, kind = 'shell', qwenCommand = 'qwen', dryRun = false } = {}) {
  if (!dir || !isDirectory(dir)) {
    return Promise.resolve({ code: 400, body: { ok: false, error: 'не каталог: ' + (dir || '(пусто)') } });
  }
  if (process.platform !== 'darwin') {
    return Promise.resolve({ code: 503, body: { ok: false, error: 'нативные окна Terminal.app — только macOS' } });
  }
  if (kind !== 'shell' && kind !== 'qwen') {
    return Promise.resolve({ code: 400, body: { ok: false, error: 'kind — shell или qwen' } });
  }
  const script = buildScript(dir, { kind, qwenCommand });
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
