'use strict';
/*
 * qwen-profile.js — per-project профили запуска Qwen Code (1.11).
 *
 * Профиль проекта (секция qwen в projects[] конфига) превращается в
 * ЛАУНЧЕР-СКРИПТ вне ворктри (~/.web-tree/qwen/<проект>.sh и спутники:
 * <проект>.settings.json для скиллов, <проект>.mcp.json для MCP). Оба канала
 * запуска — нативное окно Terminal.app и веб-PTY (tmux/expect/pipe) —
 * выполняют `bash <лаунчер>` одинаково; внутри лаунчера:
 *   промпт      → qwen -i '<текст>'   (выполнить сразу, остаться интерактивным)
 *   MCP         → --mcp-config <файл> (мердж поверх юзерских серверов по имени)
 *   расширения  → -e <имя>            (в запуске только перечисленные)
 *   скиллы      → skills.directories/enabled/disabled в settings-файле,
 *                 поданном через env QWEN_CODE_SYSTEM_SETTINGS_PATH
 *
 * В ворктри не пишется ничего — dirty-статус дерева не трогается. Проект без
 * профиля: ни файлов, ни изменений в пути кода (argv как раньше).
 * Механика сверена с qwen 0.24.6 (Homebrew): --help, доки установленного
 * пакета (settings-слои, env QWEN_CODE_SYSTEM_SETTINGS_PATH, skills.directories,
 * семантика -e «только перечисленные»), живые пробы -l.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { sha1hex, expandHome } = require('./util');

const DEFAULT_GEN_DIR = path.join(os.homedir(), '.web-tree', 'qwen');

/** Каталог генерации: ~/.web-tree/qwen, override для самопроверки — env. */
function genDir() {
  const env = process.env.WEBTREE_QWEN_GEN_DIR;
  return env && env.trim() ? path.resolve(expandHome(env.trim())) : DEFAULT_GEN_DIR;
}

/** POSIX-одинарные кавычки: ' → '\'' (безопасно в sh/bash/zsh, включая переводы строк). */
function shQuote(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

/** Имя файла проекта: [^A-Za-z0-9._-] → '-', пустое → 'project'. */
function sanitizeProjectName(name) {
  const s = String(name).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return s || 'project';
}

/** Базы имён файлов по проектам; коллизия санитизации → суффикс-хеш обоим. */
function projectFileNames(projects) {
  const baseOf = new Map();
  for (const p of projects) baseOf.set(p.name, sanitizeProjectName(p.name));
  const counts = new Map();
  for (const b of baseOf.values()) counts.set(b, (counts.get(b) || 0) + 1);
  const out = new Map();
  for (const [name, b] of baseOf) out.set(name, counts.get(b) > 1 ? b + '-' + sha1hex(name).slice(0, 6) : b);
  return out;
}

/** Ворктри → проект: точное совпадение в карте владельцев (из git worktree list),
 *  иначе самый длинный префикс пути проекта (основной чекаут, .qwen/worktrees/…).
 *  Точный корень (cwd == path) — тоже матч: иначе основной чекаут и вложенные
 *  проекты резолвились бы в null или в проект-родителя (ревью 2026-12-30, В2). */
function resolveProject(cwd, projects, ownerMap) {
  const c = String(cwd);
  if (ownerMap) {
    const n = ownerMap.get(c);
    if (n) return projects.find((p) => p.name === n) || null;
  }
  let best = null;
  let bestLen = 0;
  for (const p of projects) {
    let root;
    try { root = fs.realpathSync(p.path); } catch { root = path.resolve(p.path); }
    const hit = c === root || c.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
    if (hit && root.length > bestLen) { best = p; bestLen = root.length; }
  }
  return best;
}

/**
 * Чистая генерация текста лаунчера (без fs — юнит-тестируемая).
 * @param {{name:string, baseWords:string[], prompt?:string|null, mcpFile?:string|null,
 *          allowedMcpServers?:string[], extensions?:string[], settingsFile?:string|null}} spec
 */
function buildLauncherScript(spec) {
  // имя проекта — только в комментарий, но перенос строки в нём разрывал бы
  // комментарий и делал следующую строку исполняемой (ревью 2026-12-30, В1) —
  // управляющие символы вырезаются до интерполяции
  const safeName = String(spec.name).replace(/[\r\n\u0000-\u001f\u007f]/g, ' ');
  const lines = [
    '#!/bin/bash',
    `# web-tree · Qwen-профиль проекта «${safeName}» · сгенерирован ${new Date().toISOString()}`,
    '# Файл генерируется web-tree автоматически — ручные правки перезаписываются.',
  ];
  if (spec.settingsFile) lines.push(`export QWEN_CODE_SYSTEM_SETTINGS_PATH=${shQuote(spec.settingsFile)}`);
  const args = (spec.baseWords && spec.baseWords.length ? spec.baseWords : ['qwen']).map(shQuote);
  if (spec.prompt) args.push('-i', shQuote(spec.prompt));
  if (spec.mcpFile) args.push('--mcp-config', shQuote(spec.mcpFile));
  for (const n of spec.allowedMcpServers || []) args.push('--allowed-mcp-server-names', shQuote(n));
  for (const e of spec.extensions || []) args.push('-e', shQuote(e));
  lines.push('exec ' + args.join(' '));
  return lines.join('\n') + '\n';
}

/** Атомарная запись: tmp-файл + rename (два сервера пишут одинаковый контент). */
function writeFileAtomic(file, data) {
  const tmp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  fs.writeFileSync(tmp, data, { mode: 0o644 });
  fs.renameSync(tmp, file);
}

/** Каталоги скиллов из ~/.qwen/settings.json. Сбой чтения юзерского файла — не наша беда. */
function userSkillsDirectories(userSettingsPath) {
  try {
    const raw = JSON.parse(fs.readFileSync(userSettingsPath || path.join(os.homedir(), '.qwen', 'settings.json'), 'utf8'));
    const dirs = raw && raw.skills && Array.isArray(raw.skills.directories) ? raw.skills.directories : [];
    return dirs.filter((d) => typeof d === 'string' && d.trim()).map((d) => path.resolve(expandHome(d.trim())));
  } catch { return []; }
}

/**
 * Сгенерировать артефакты профиля (идемпотентно, атомарно), вернуть путь лаунчера.
 * Ошибки не бросаются: {error} — деградация «запуск без профиля», {warnings} — частичные потери.
 * write:false (dryRun) — только вычислить пути/скрипт, на диск не писать.
 * @param {{project:{name:string, qwenFile?:string}, profile:object, genDir?:string,
 *          baseWords:string[], userSettingsPath?:string, write?:boolean}} opts
 * @returns {{launcherPath?:string, settingsFile?:string|null, mcpFile?:string|null,
 *            warnings:string[], error?:string}}
 */
function ensureLauncher({ project, profile, genDir: dir, baseWords, userSettingsPath, write = true }) {
  const warnings = [];
  const d = dir || genDir();
  const base = project.qwenFile || sanitizeProjectName(project.name);
  const launcherPath = path.join(d, base + '.sh');
  if (write) {
    try {
      fs.mkdirSync(d, { recursive: true });
    } catch (e) {
      return { error: `не удалось создать каталог генерации ${d}: ${e.message}`, warnings };
    }
  }

  // промпт: строкой или из файла
  let prompt = typeof profile.prompt === 'string' && profile.prompt !== '' ? profile.prompt : null;
  if (!prompt && profile.promptFile) {
    const pf = path.resolve(expandHome(profile.promptFile));
    try {
      const text = fs.readFileSync(pf, 'utf8');
      if (text.trim()) prompt = text;
      else warnings.push(`promptFile пуст: ${pf} — промпт пропущен`);
    } catch {
      warnings.push(`promptFile не читается: ${pf} — промпт пропущен`);
    }
  }

  // MCP: inline-набор → свой файл; готовый файл пользователя → путь как есть
  let mcpFile = null;
  if (profile.mcpServers && Object.keys(profile.mcpServers).length) {
    mcpFile = path.join(d, base + '.mcp.json');
    try { if (write) writeFileAtomic(mcpFile, JSON.stringify({ mcpServers: profile.mcpServers }, null, 2) + '\n'); }
    catch (e) { warnings.push(`mcp.json не записан: ${e.message} — MCP-часть пропущена`); mcpFile = null; }
  } else if (profile.mcpConfigFile) {
    mcpFile = path.resolve(expandHome(profile.mcpConfigFile));
  }

  // скиллы: settings-файл только при непустой skills-части; directories — union
  // с юзерскими (system-слой может перекрывать массив вместо мерджа — union
  // на нашей стороне безопасен в обоих случаях)
  let settingsFile = null;
  const sk = profile.skills;
  if (sk) {
    const content = { skills: {} };
    if (sk.directories && sk.directories.length) {
      const ours = sk.directories.map((x) => path.resolve(expandHome(x)));
      content.skills.directories = [...new Set(ours.concat(userSkillsDirectories(userSettingsPath)))];
    }
    if (sk.enabled && sk.enabled.length) content.skills.enabled = sk.enabled;
    if (sk.disabled && sk.disabled.length) content.skills.disabled = sk.disabled;
    if (Object.keys(content.skills).length) {
      settingsFile = path.join(d, base + '.settings.json');
      try { if (write) writeFileAtomic(settingsFile, JSON.stringify(content, null, 2) + '\n'); }
      catch (e) { warnings.push(`settings-файл не записан: ${e.message} — скиллы пропущены`); settingsFile = null; }
    }
  }

  const script = buildLauncherScript({
    name: project.name,
    baseWords,
    prompt,
    mcpFile,
    allowedMcpServers: profile.allowedMcpServers || [],
    extensions: profile.extensions || [],
    settingsFile,
  });
  try {
    if (write) writeFileAtomic(launcherPath, script);
  } catch (e) {
    return { error: `лаунчер не записан (${e.message}) — запуск без профиля`, warnings };
  }
  return { launcherPath, settingsFile, mcpFile, warnings };
}

module.exports = {
  DEFAULT_GEN_DIR,
  genDir,
  shQuote,
  sanitizeProjectName,
  projectFileNames,
  resolveProject,
  buildLauncherScript,
  ensureLauncher,
  userSkillsDirectories,
};
