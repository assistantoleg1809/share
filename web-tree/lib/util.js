'use strict';
/* Мелкие общие помощники: без зависимостей. */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

/** ~ → домашний каталог (остальное как есть). */
function expandHome(p) {
  if (typeof p !== 'string') return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(os.homedir(), p.slice(2));
  return p;
}

/**
 * Поиск исполняемого файла в PATH — эквивалент `sh -c 'command -v <name>'`,
 * но без запуска shell: сканируем каталоги PATH и проверяем бит +x.
 * Возвращает абсолютный путь или null.
 */
function findInPath(name) {
  if (!name || typeof name !== 'string' || name.includes('/') || name.includes('\0')) return null;
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    const full = path.join(expandHome(dir), name);
    try {
      const st = fs.statSync(full);
      if (st.isFile() && (st.mode & 0o111) !== 0) return full;
    } catch { /* нет так нет */ }
  }
  return null;
}

/** SHA1-хеш строки в hex (для устойчивых имён tmux-сессий). */
function sha1hex(s) {
  return crypto.createHash('sha1').update(String(s)).digest('hex');
}

/** Число из чего угодно с clamp; невалидное → def. */
function clampInt(v, def, min, max) {
  const n = typeof v === 'number' ? v : parseInt(String(v == null ? '' : v), 10);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

/** Первые n строк текста (для человекочитаемых ошибок git). */
function firstLines(text, n = 8) {
  return String(text || '')
    .split('\n')
    .map((s) => s.trimEnd())
    .filter((s, i, a) => s.length || i < a.length - 1)
    .slice(0, n)
    .join('\n')
    .trim();
}

/** Каталог существует и это каталог? */
function isDirectory(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

/** Каталог существует (файл или каталог)? */
function pathExists(p) {
  try { fs.statSync(p); return true; } catch { return false; }
}

module.exports = { expandHome, findInPath, sha1hex, clampInt, firstLines, isDirectory, pathExists };
