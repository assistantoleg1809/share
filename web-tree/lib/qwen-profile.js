'use strict';
/*
 * qwen-profile.js — per-project профили запуска Qwen Code (1.11 + 1.12).
 *
 * Профиль проекта (секция qwen в projects[] конфига) превращается в
 * ЛАУНЧЕР-СКРИПТ вне ворктри (~/.web-tree/qwen/<проект>.sh и спутники:
 * <проект>.settings.json для скиллов и settings-поддеревьев, <проект>.mcp.json
 * для MCP). Оба канала запуска — нативное окно Terminal.app и веб-PTY
 * (tmux/expect/pipe) — выполняют `bash <лаунчер>` одинаково; внутри лаунчера:
 *   env-карта   → export-строки до exec
 *   модель      → -m <id>                режим approvals → --approval-mode X
 *   system/append-промпты → --system-prompt / --append-system-prompt (текст или файл)
 *   лимиты      → --max-session-turns / --max-wall-time / --max-tool-calls / --max-subagent-depth
 *   промпт      → qwen -i '<текст>'   (выполнить сразу, остаться интерактивным)
 *   MCP         → --mcp-config <файл> (мердж поверх юзерских серверов по имени)
 *   расширения  → -e <имя>            (в запуске только перечисленные)
 *   скиллы+settings → settings-файл, поданный через env QWEN_CODE_SYSTEM_SETTINGS_PATH
 *   args        → слова пользователя последними (алфавит как у command, решение Олега)
 *
 * В ворктри не пишется ничего — dirty-статус дерева не трогается. Проект без
 * профиля: ни файлов, ни изменений в пути кода (argv как раньше).
 * Механика сверена с qwen 0.24.6 (Homebrew): --help (полностью), доки
 * установленного пакета (settings-слои, env QWEN_CODE_SYSTEM_SETTINGS_PATH,
 * skills.directories, семантика -e), живые пробы -l и системного settings-слоя.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { sha1hex, expandHome } = require('./util');

const DEFAULT_GEN_DIR = path.join(os.homedir(), '.web-tree', 'qwen');

/** Допустимое имя env-переменной (один источник для конфига и чистой функции —
 *  урок В1: генератор защищается сам, прод-путь валидации не единственный). */
const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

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
 * Порядок argv фиксирован (дизайн v2 §5.2): базовая команда → модель/режим/песочница →
 * промпты/стиль → фолбэки/каталоги → инструменты/slash → лимиты → 1.11 (промпт/MCP/расширения)
 * → args пользователя ПОСЛЕДНИМИ (у однозначных флагов yargs последний выигрывает).
 * @param {{name:string, baseWords:string[], prompt?:string|null, mcpFile?:string|null,
 *          allowedMcpServers?:string[], extensions?:string[], settingsFile?:string|null,
 *          model?:string|null, approvalMode?:string|null, sandbox?:boolean,
 *          systemPrompt?:string|null, appendSystemPrompt?:string|null, outputStyle?:string|null,
 *          fallbackModels?:string[], includeDirectories?:string[], allowedTools?:string[],
 *          excludeTools?:string[], disabledSlashCommands?:string[],
 *          maxSessionTurns?:number|null, maxWallTime?:string|null, maxToolCalls?:number|null,
 *          maxSubagentDepth?:number|null, env?:object, args?:string[]}} spec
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
  for (const [k, v] of Object.entries(spec.env || {})) {
    if (!ENV_KEY_RE.test(k)) continue; // плохой ключ = исполняемая строка (класс В1) — чистая функция режет сама
    lines.push(`export ${k}=${shQuote(v)}`);
  }
  const args = (spec.baseWords && spec.baseWords.length ? spec.baseWords : ['qwen']).map(shQuote);
  if (spec.model) args.push('-m', shQuote(spec.model));
  if (spec.approvalMode) args.push('--approval-mode', shQuote(spec.approvalMode));
  if (spec.sandbox) args.push('-s');
  if (spec.systemPrompt) args.push('--system-prompt', shQuote(spec.systemPrompt));
  if (spec.appendSystemPrompt) args.push('--append-system-prompt', shQuote(spec.appendSystemPrompt));
  if (spec.outputStyle) args.push('--output-style', shQuote(spec.outputStyle));
  for (const m of spec.fallbackModels || []) args.push('--fallback-model', shQuote(m));
  for (const p of spec.includeDirectories || []) args.push('--include-directories', shQuote(p));
  for (const t of spec.allowedTools || []) args.push('--allowed-tools', shQuote(t));
  for (const t of spec.excludeTools || []) args.push('--exclude-tools', shQuote(t));
  for (const c of spec.disabledSlashCommands || []) args.push('--disabled-slash-commands', shQuote(c));
  if (spec.maxSessionTurns != null) args.push('--max-session-turns', String(spec.maxSessionTurns));
  if (spec.maxWallTime) args.push('--max-wall-time', shQuote(spec.maxWallTime));
  if (spec.maxToolCalls != null) args.push('--max-tool-calls', String(spec.maxToolCalls));
  if (spec.maxSubagentDepth != null) args.push('--max-subagent-depth', String(spec.maxSubagentDepth));
  if (spec.prompt) args.push('-i', shQuote(spec.prompt));
  if (spec.mcpFile) args.push('--mcp-config', shQuote(spec.mcpFile));
  for (const n of spec.allowedMcpServers || []) args.push('--allowed-mcp-server-names', shQuote(n));
  for (const e of spec.extensions || []) args.push('-e', shQuote(e));
  for (const a of spec.args || []) args.push(shQuote(a)); // пользовательские — всегда последними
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

/** Строка профиля ИЛИ содержимое файла (строка сильнее — правило конфига).
 *  Нечитаемый/пустой файл → null + warning. Для prompt/systemPrompt/appendSystemPrompt. */
function textOrFile(profile, base, noun, warnings) {
  let text = typeof profile[base] === 'string' && profile[base] !== '' ? profile[base] : null;
  if (!text && profile[base + 'File']) {
    const pf = path.resolve(expandHome(profile[base + 'File']));
    try {
      const read = fs.readFileSync(pf, 'utf8');
      if (read.trim()) text = read;
      else warnings.push(`${base}File пуст: ${pf} — ${noun} пропущен`);
    } catch {
      warnings.push(`${base}File не читается: ${pf} — ${noun} пропущен`);
    }
  }
  return text;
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
function ensureLauncher({ project, profile, genDir: dir, baseWords: rawBaseWords, userSettingsPath, write = true }) {
  const warnings = [];

  // -y/--yolo базовой команды × approvalMode (свой ключ или через args) — cli 0.24.6
  // отказывается стартовать «Cannot use both» (ревью v2, В3): вырезаем с warning
  let baseWords = rawBaseWords;
  if (profile.approvalMode || (profile.args || []).includes('--approval-mode')) {
    const filtered = baseWords.filter((w) => w !== '-y' && w !== '--yolo');
    if (filtered.length !== baseWords.length) {
      warnings.push('-y/--yolo убран из базовой команды: конфликтует с --approval-mode');
      baseWords = filtered;
    }
  }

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

  // промпты: строкой или из файла (prompt / systemPrompt / appendSystemPrompt)
  const prompt = textOrFile(profile, 'prompt', 'промпт', warnings);
  const systemPrompt = textOrFile(profile, 'systemPrompt', 'system-промпт', warnings);
  const appendSystemPrompt = textOrFile(profile, 'appendSystemPrompt', 'append-промпт', warnings);

  // MCP: inline-набор → свой файл; готовый файл пользователя → путь как есть
  let mcpFile = null;
  if (profile.mcpServers && Object.keys(profile.mcpServers).length) {
    mcpFile = path.join(d, base + '.mcp.json');
    try { if (write) writeFileAtomic(mcpFile, JSON.stringify({ mcpServers: profile.mcpServers }, null, 2) + '\n'); }
    catch (e) { warnings.push(`mcp.json не записан: ${e.message} — MCP-часть пропущена`); mcpFile = null; }
  } else if (profile.mcpConfigFile) {
    mcpFile = path.resolve(expandHome(profile.mcpConfigFile));
  }

  // settings-файл: слиянная часть профиля (settings поддеревьями, 1.12) + skills-часть 1.11
  // (skills сильнее: settings.skills уже отвергнут конфигом, здесь страховка присваиванием);
  // directories скиллов — union с юзерскими (system-слой может перекрывать массив)
  const settingsContent = {};
  if (profile.settings && typeof profile.settings === 'object') Object.assign(settingsContent, profile.settings);
  const sk = profile.skills;
  if (sk) {
    const skillsOut = {};
    if (sk.directories && sk.directories.length) {
      const ours = sk.directories.map((x) => path.resolve(expandHome(x)));
      skillsOut.directories = [...new Set(ours.concat(userSkillsDirectories(userSettingsPath)))];
    }
    if (sk.enabled && sk.enabled.length) skillsOut.enabled = sk.enabled;
    if (sk.disabled && sk.disabled.length) skillsOut.disabled = sk.disabled;
    if (Object.keys(skillsOut).length) settingsContent.skills = skillsOut;
  }
  let settingsFile = null;
  if (Object.keys(settingsContent).length) {
    settingsFile = path.join(d, base + '.settings.json');
    try { if (write) writeFileAtomic(settingsFile, JSON.stringify(settingsContent, null, 2) + '\n'); }
    catch (e) { warnings.push(`settings-файл не записан: ${e.message} — settings/skills-часть пропущены`); settingsFile = null; }
  }

  // доп. каталоги: раскрываем и оставляем только существующие (честная деградация)
  const includeDirs = [];
  for (const p of profile.includeDirectories || []) {
    const rp = path.resolve(expandHome(p));
    if (fs.existsSync(rp)) includeDirs.push(rp);
    else warnings.push(`includeDirectories не существует: ${rp} — каталог пропущен`);
  }

  const script = buildLauncherScript({
    name: project.name,
    baseWords,
    prompt,
    mcpFile,
    allowedMcpServers: profile.allowedMcpServers || [],
    extensions: profile.extensions || [],
    settingsFile,
    model: profile.model || null,
    approvalMode: profile.approvalMode || null,
    sandbox: !!profile.sandbox,
    systemPrompt,
    appendSystemPrompt,
    outputStyle: profile.outputStyle || null,
    fallbackModels: profile.fallbackModels || [],
    includeDirectories: includeDirs,
    allowedTools: profile.allowedTools || [],
    excludeTools: profile.excludeTools || [],
    disabledSlashCommands: profile.disabledSlashCommands || [],
    maxSessionTurns: profile.maxSessionTurns,
    maxWallTime: profile.maxWallTime || null,
    maxToolCalls: profile.maxToolCalls,
    maxSubagentDepth: profile.maxSubagentDepth,
    env: profile.env || {},
    args: profile.args || [],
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
  ENV_KEY_RE,
  genDir,
  shQuote,
  sanitizeProjectName,
  projectFileNames,
  resolveProject,
  buildLauncherScript,
  ensureLauncher,
  userSkillsDirectories,
  textOrFile,
};
