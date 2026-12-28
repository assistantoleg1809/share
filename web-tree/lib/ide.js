'use strict';
/*
 * Запуск IDE: allowlist редакторов из конфига, cli в PATH, фолбэк macOS
 * `open -a <Приложение>` с поиском в /Applications и ~/Applications
 * (кандидаты — массив: «IntelliJ IDEA», «IntelliJ IDEA Ultimate», …; полный
 * путь .app из Toolbox-каталога тоже подходит).
 *
 * dryRun:true — не запускать, вернуть команду строкой (для самопроверки).
 * Не найдено ни cli, ни .app → HTTP 503 «не найдено: …».
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { expandHome, findInPath, isDirectory } = require('./util');

const APP_ROOTS = ['/Applications', path.join(os.homedir(), 'Applications')];

/** Кандидат «Имя» → ищем <Имя>.app в стандартных корнях; «/…/X.app» → как есть. */
function findApp(candidates) {
  for (const cand of candidates || []) {
    if (typeof cand !== 'string' || !cand.trim()) continue;
    const c = expandHome(cand.trim());
    if (c.endsWith('.app')) {
      try { if (fs.statSync(c).isDirectory()) return c; } catch { /* нет */ }
      continue;
    }
    for (const root of APP_ROOTS) {
      const p = path.join(root, c + '.app');
      try { if (fs.statSync(p).isDirectory()) return p; } catch { /* нет */ }
    }
  }
  return null;
}

/**
 * @param {{path: string, editor: string, dryRun?: boolean, editors: object, defaultEditor: string|null}} q
 * @returns {Promise<{code: number, body: object}>} — HTTP-код и JSON-ответ.
 */
async function openIde(q) {
  const editors = q.editors || {};
  if (!q.editor || typeof q.editor !== 'string' || !editors[q.editor]) {
    return { code: 400, body: { ok: false, error: `неизвестный редактор «${q.editor}» — allowlist: ${Object.keys(editors).join(', ') || '(пусто)'}` } };
  }
  const dir = typeof q.path === 'string' ? expandHome(q.path.trim()) : '';
  if (!dir || !isDirectory(dir)) {
    return { code: 400, body: { ok: false, error: `путь не существует или не каталог: ${dir || '(пусто)'}` } };
  }
  const ed = editors[q.editor];
  const cliPath = findInPath(ed.cli);
  let cmd;
  if (cliPath) cmd = [cliPath, dir];
  else {
    const app = findApp(ed.apps);
    if (app) cmd = ['open', '-a', app, dir];
    else {
      return {
        code: 503,
        body: { ok: false, error: `не найдено: ни cli «${ed.cli}» в PATH, ни приложения ${JSON.stringify(ed.apps)} в /Applications, ~/Applications` },
      };
    }
  }
  const cmdLine = cmd.join(' ');
  if (q.dryRun) return { code: 200, body: { ok: true, cmd: cmdLine, dryRun: true } };
  try {
    const child = spawn(cmd[0], cmd.slice(1), { detached: true, stdio: 'ignore' });
    child.unref();
    return { code: 200, body: { ok: true, cmd: cmdLine } };
  } catch (e) {
    return { code: 500, body: { ok: false, error: `не удалось запустить: ${cmdLine} — ${e.message}` } };
  }
}

module.exports = { openIde, findApp, APP_ROOTS };
