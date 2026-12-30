'use strict';
/*
 * Конфиг project-tree.json: поиск (явный --config → рядом с сервером → workspace),
 * дефолты, слияние редакторов с встроенными по ключам, предупреждения.
 *
 * Правила поведения при битом JSON: явный --config — падаем с понятной ошибкой;
 * авто-найденный — предупреждение в лог и /api/state, работаем на дефолтах.
 */

const fs = require('fs');
const path = require('path');
const { expandHome } = require('./util');
const { projectFileNames, ENV_KEY_RE } = require('./qwen-profile');

const CONFIG_FILENAME = 'project-tree.json';

/** Ключи секции projects[].qwen (per-project профиль запуска Qwen Code; 1.11 + 1.12). */
const QWEN_PROFILE_KEYS = [
  'command', 'prompt', 'promptFile', 'skills', 'mcpServers', 'mcpConfigFile', 'allowedMcpServers', 'extensions',
  'model', 'approvalMode', 'includeDirectories', 'systemPrompt', 'systemPromptFile',
  'appendSystemPrompt', 'appendSystemPromptFile', 'outputStyle', 'fallbackModels',
  'allowedTools', 'excludeTools', 'disabledSlashCommands',
  'maxSessionTurns', 'maxWallTime', 'maxToolCalls', 'maxSubagentDepth', 'sandbox',
  'env', 'settings', 'args',
];

const APPROVAL_MODES = ['plan', 'default', 'auto-edit', 'auto', 'yolo'];
const WALL_TIME_RE = /^[0-9]+(\.[0-9]+)?(s|m|h|d)?$/;

/** Целое в диапазоне [min, 1e9] или undefined (жёсткость проверки — на вызове). */
function intInRange(v, min) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() ? parseInt(v, 10) : NaN);
  return Number.isInteger(n) && n >= min && n <= 1e9 ? n : undefined;
}

/** Встроенные редакторы: только idea (решение Олега, follow-up #13) — остальные
 *  IDE человек добавляет сам ключом editors в project-tree.json, кнопка появится. */
const BUILTIN_EDITORS = {
  idea: { cli: 'idea', apps: ['IntelliJ IDEA', 'IntelliJ IDEA Ultimate', 'IntelliJ IDEA CE', 'IntelliJ IDEA Community Edition'] },
};

class ConfigError extends Error {
  constructor(msg) { super(msg); this.name = 'ConfigError'; }
}

function defaultShell() {
  const sh = process.env.SHELL;
  if (sh) return path.basename(sh);
  return process.platform === 'darwin' ? 'zsh' : 'bash';
}

/** Команда без кавычек/метасимволов shell — каждое слово попадает в
 *  expect/tmux-скрипт и лаунчер (то же правило для глобального qwen и профиля). */
function safeCommand(q) {
  return q.length < 512 && q.split(/\s+/).every((w) => /^[A-Za-z0-9_./:=,%@+~-]+$/.test(w));
}

/** Массив строк: не-строки/пустые отфильтровываются с одним предупреждением. */
function stringArray(v, warnPrefix, warnings) {
  if (!Array.isArray(v)) return null;
  const list = v.filter((x) => typeof x === 'string' && x.trim());
  if (list.length !== v.length) warnings.push(`${warnPrefix}: не-строки отфильтрованы`);
  return list;
}

/**
 * Разбор секции projects[].qwen — per-project профиль запуска Qwen Code.
 * Все проблемы — warning, секция не роняет сервер (стиль loadConfig).
 * @returns {object|null} профиль или null (секции нет/пустая/битая)
 */
function parseQwenProfile(raw, warnings, label) {
  if (raw === undefined) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    warnings.push(`проект ${label}: qwen — не объект, секция проигнорирована`);
    return null;
  }
  for (const k of Object.keys(raw)) {
    if (!QWEN_PROFILE_KEYS.includes(k)) warnings.push(`проект ${label}: qwen.${k} — неизвестный ключ, проигнорирован`);
  }
  const prof = {};
  if (raw.command !== undefined) {
    if (typeof raw.command === 'string' && raw.command.trim() && safeCommand(raw.command.trim())) prof.command = raw.command.trim();
    else warnings.push(`проект ${label}: qwen.command — не простая команда без кавычек/; — используется глобальная qwen`);
  }
  if (raw.prompt !== undefined) {
    if (typeof raw.prompt === 'string' && raw.prompt.trim()) prof.prompt = raw.prompt;
    else warnings.push(`проект ${label}: qwen.prompt — не непустая строка, проигнорирован`);
  }
  if (raw.promptFile !== undefined) {
    if (typeof raw.promptFile === 'string' && raw.promptFile.trim()) {
      if (prof.prompt) warnings.push(`проект ${label}: заданы qwen.prompt и qwen.promptFile — используется prompt`);
      else prof.promptFile = raw.promptFile.trim();
    } else warnings.push(`проект ${label}: qwen.promptFile — не непустая строка, проигнорирован`);
  }
  if (raw.skills !== undefined) {
    if (raw.skills && typeof raw.skills === 'object' && !Array.isArray(raw.skills)) {
      const skills = {};
      for (const k of Object.keys(raw.skills)) {
        if (!['directories', 'enabled', 'disabled'].includes(k)) warnings.push(`проект ${label}: qwen.skills.${k} — неизвестный ключ, проигнорирован`);
      }
      const dirs = stringArray(raw.skills.directories, `проект ${label}: qwen.skills.directories`, warnings);
      const en = stringArray(raw.skills.enabled, `проект ${label}: qwen.skills.enabled`, warnings);
      const dis = stringArray(raw.skills.disabled, `проект ${label}: qwen.skills.disabled`, warnings);
      if (dirs && dirs.length) skills.directories = dirs;
      if (en && en.length) skills.enabled = en;
      if (dis && dis.length) skills.disabled = dis;
      if (Object.keys(skills).length) prof.skills = skills;
    } else warnings.push(`проект ${label}: qwen.skills — не объект, проигнорирован`);
  }
  if (raw.mcpServers !== undefined) {
    if (raw.mcpServers && typeof raw.mcpServers === 'object' && !Array.isArray(raw.mcpServers)) {
      const servers = {};
      for (const [n, v] of Object.entries(raw.mcpServers)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) servers[n] = v;
        else warnings.push(`проект ${label}: qwen.mcpServers.${n} — не объект, сервер пропущен`);
      }
      if (Object.keys(servers).length) prof.mcpServers = servers;
    } else warnings.push(`проект ${label}: qwen.mcpServers — не объект, проигнорирован`);
  }
  if (raw.mcpConfigFile !== undefined) {
    if (typeof raw.mcpConfigFile === 'string' && raw.mcpConfigFile.trim()) {
      if (prof.mcpServers) warnings.push(`проект ${label}: заданы qwen.mcpServers и qwen.mcpConfigFile — используется mcpServers`);
      else prof.mcpConfigFile = raw.mcpConfigFile.trim();
    } else warnings.push(`проект ${label}: qwen.mcpConfigFile — не непустая строка, проигнорирован`);
  }
  const allowed = stringArray(raw.allowedMcpServers, `проект ${label}: qwen.allowedMcpServers`, warnings);
  if (allowed && allowed.length) prof.allowedMcpServers = allowed;
  const exts = stringArray(raw.extensions, `проект ${label}: qwen.extensions`, warnings);
  if (exts && exts.length) prof.extensions = exts;

  /* ── 1.12: модель, режим approvals, каталоги, промпты, инструменты, лимиты, люки ── */
  if (raw.model !== undefined) {
    if (typeof raw.model === 'string' && raw.model.trim() && !/\s/.test(raw.model.trim()) && raw.model.trim().length < 512) prof.model = raw.model.trim();
    else warnings.push(`проект ${label}: qwen.model — не одиночное слово без пробелов, проигнорирован`);
  }
  if (raw.approvalMode !== undefined) {
    if (typeof raw.approvalMode === 'string' && APPROVAL_MODES.includes(raw.approvalMode.trim())) prof.approvalMode = raw.approvalMode.trim();
    else warnings.push(`проект ${label}: qwen.approvalMode — не из ${APPROVAL_MODES.join('/')} — проигнорирован`);
  }
  const incDirs = stringArray(raw.includeDirectories, `проект ${label}: qwen.includeDirectories`, warnings);
  if (incDirs && incDirs.length) prof.includeDirectories = incDirs;
  if (raw.systemPrompt !== undefined) {
    if (typeof raw.systemPrompt === 'string' && raw.systemPrompt.trim()) prof.systemPrompt = raw.systemPrompt;
    else warnings.push(`проект ${label}: qwen.systemPrompt — не непустая строка, проигнорирован`);
  }
  if (raw.systemPromptFile !== undefined) {
    if (typeof raw.systemPromptFile === 'string' && raw.systemPromptFile.trim()) {
      if (prof.systemPrompt) warnings.push(`проект ${label}: заданы qwen.systemPrompt и qwen.systemPromptFile — используется systemPrompt`);
      else prof.systemPromptFile = raw.systemPromptFile.trim();
    } else warnings.push(`проект ${label}: qwen.systemPromptFile — не непустая строка, проигнорирован`);
  }
  if (raw.appendSystemPrompt !== undefined) {
    if (typeof raw.appendSystemPrompt === 'string' && raw.appendSystemPrompt.trim()) prof.appendSystemPrompt = raw.appendSystemPrompt;
    else warnings.push(`проект ${label}: qwen.appendSystemPrompt — не непустая строка, проигнорирован`);
  }
  if (raw.appendSystemPromptFile !== undefined) {
    if (typeof raw.appendSystemPromptFile === 'string' && raw.appendSystemPromptFile.trim()) {
      if (prof.appendSystemPrompt) warnings.push(`проект ${label}: заданы qwen.appendSystemPrompt и qwen.appendSystemPromptFile — используется appendSystemPrompt`);
      else prof.appendSystemPromptFile = raw.appendSystemPromptFile.trim();
    } else warnings.push(`проект ${label}: qwen.appendSystemPromptFile — не непустая строка, проигнорирован`);
  }
  if (raw.outputStyle !== undefined) {
    if (typeof raw.outputStyle === 'string' && raw.outputStyle.trim()) prof.outputStyle = raw.outputStyle.trim();
    else warnings.push(`проект ${label}: qwen.outputStyle — не непустая строка, проигнорирован`);
  }
  const fb = stringArray(raw.fallbackModels, `проект ${label}: qwen.fallbackModels`, warnings);
  if (fb && fb.length) {
    if (fb.length > 3) warnings.push(`проект ${label}: qwen.fallbackModels — cli берёт максимум 3, остальные отброшены`);
    prof.fallbackModels = fb.slice(0, 3);
  }
  const at = stringArray(raw.allowedTools, `проект ${label}: qwen.allowedTools`, warnings);
  if (at && at.length) prof.allowedTools = at;
  const et = stringArray(raw.excludeTools, `проект ${label}: qwen.excludeTools`, warnings);
  if (et && et.length) prof.excludeTools = et;
  const dsc = stringArray(raw.disabledSlashCommands, `проект ${label}: qwen.disabledSlashCommands`, warnings);
  if (dsc && dsc.length) prof.disabledSlashCommands = dsc;
  if (raw.maxSessionTurns !== undefined) {
    const n = intInRange(raw.maxSessionTurns, 0);
    if (n !== undefined) prof.maxSessionTurns = n;
    else warnings.push(`проект ${label}: qwen.maxSessionTurns — не целое ≥ 0, проигнорирован`);
  }
  if (raw.maxWallTime !== undefined) {
    if (typeof raw.maxWallTime === 'string' && WALL_TIME_RE.test(raw.maxWallTime.trim())) prof.maxWallTime = raw.maxWallTime.trim();
    else warnings.push(`проект ${label}: qwen.maxWallTime — не длительность вида 90 / 30s / 5m / 1h / 1d, проигнорирован`);
  }
  if (raw.maxToolCalls !== undefined) {
    const n = intInRange(raw.maxToolCalls, -1);
    if (n !== undefined) prof.maxToolCalls = n;
    else warnings.push(`проект ${label}: qwen.maxToolCalls — не целое ≥ -1 (-1 = без лимита), проигнорирован`);
  }
  if (raw.maxSubagentDepth !== undefined) {
    const n = intInRange(raw.maxSubagentDepth, 1);
    if (n !== undefined) prof.maxSubagentDepth = n;
    else warnings.push(`проект ${label}: qwen.maxSubagentDepth — не целое ≥ 1, проигнорирован`);
  }
  if (raw.sandbox !== undefined) {
    if (typeof raw.sandbox === 'boolean') prof.sandbox = raw.sandbox;
    else warnings.push(`проект ${label}: qwen.sandbox — не boolean, проигнорирован`);
  }
  if (raw.env !== undefined) {
    if (raw.env && typeof raw.env === 'object' && !Array.isArray(raw.env)) {
      const env = {};
      for (const [k, v] of Object.entries(raw.env)) {
        if (!ENV_KEY_RE.test(k)) { warnings.push(`проект ${label}: qwen.env.${k} — ключ не похож на имя переменной, пропущен`); continue; }
        if (typeof v === 'string') env[k] = v;
        else if (typeof v === 'number' || typeof v === 'boolean') env[k] = String(v);
        else warnings.push(`проект ${label}: qwen.env.${k} — значение не строка/число/boolean, пропущено`);
      }
      if (Object.keys(env).length) prof.env = env;
    } else warnings.push(`проект ${label}: qwen.env — не объект, проигнорирован`);
  }
  if (raw.settings !== undefined) {
    if (raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings)) {
      const st = { ...raw.settings };
      if (st.skills !== undefined) {
        warnings.push(`проект ${label}: qwen.settings.skills — скиллы задаётся выделенным ключом qwen.skills, он сильнее; из settings.skills удалено`);
        delete st.skills;
      }
      if (Object.keys(st).length) prof.settings = st;
    } else warnings.push(`проект ${label}: qwen.settings — не объект, проигнорирован`);
  }
  if (raw.args !== undefined) {
    if (Array.isArray(raw.args) && raw.args.length) {
      // алфавит как у command (решение Олега 2026-12-30): одно плохое слово →
      // ВЕСЬ args отброшен — предсказуемо «либо полный набор, либо никакого»
      const ok = raw.args.every((w) => typeof w === 'string' && /^[A-Za-z0-9_./:=,%@+~-]+$/.test(w));
      if (ok) prof.args = raw.args.filter((w) => w !== '');
      else warnings.push(`проект ${label}: qwen.args — есть слово вне безопасного алфавита (нужны простые слова без кавычек/пробелов, как у qwen.command) — весь args отброшен`);
    } else warnings.push(`проект ${label}: qwen.args — не непустой массив строк, проигнорирован`);
  }
  return Object.keys(prof).length ? prof : null;
}

/**
 * Загрузка конфига.
 * @param {{explicitPath?: string, serverDir?: string, cwd?: string}} opts
 * @returns {{host,port,projects,editors,defaultEditor,shell,configPath,source,warnings}}
 */
function loadConfig(opts = {}) {
  const warnings = [];
  let source = 'дефолты (конфиг не найден)';
  let file = null;
  let raw = null;

  const candidates = [];
  if (opts.explicitPath) candidates.push({ path: path.resolve(String(opts.explicitPath)), source: 'явный --config' });
  if (opts.serverDir) candidates.push({ path: path.join(opts.serverDir, CONFIG_FILENAME), source: 'рядом с сервером' });
  if (opts.cwd && opts.cwd !== opts.serverDir) candidates.push({ path: path.join(opts.cwd, CONFIG_FILENAME), source: 'workspace (cwd)' });

  for (const c of candidates) {
    let text;
    try { text = fs.readFileSync(expandHome(c.path), 'utf8'); } catch { continue; }
    file = c.path;
    source = c.source;
    raw = text;
    break;
  }

  const cfg = {
    host: '127.0.0.1',
    port: 7843,
    projects: [],
    editorsRaw: {},
    defaultEditor: 'idea',
    shell: defaultShell(),
    qwen: 'qwen',
    qwenRowsMultiplier: 1,
    terminalWindow: process.platform === 'darwin', // «⌨ терминал проекта» = окно Terminal.app
  };

  if (raw == null) {
    if (opts.explicitPath) throw new ConfigError(`конфиг не найден: ${opts.explicitPath}`);
    warnings.push('конфиг project-tree.json не найден (искали рядом с server.js и в workspace) — проектов нет, создайте конфиг');
  } else {
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('верхний уровень — не JSON-объект');
    } catch (e) {
      if (opts.explicitPath) throw new ConfigError(`битый конфиг ${file}: ${e.message}`);
      warnings.push(`битый конфиг ${file} (${e.message}) — используются дефолты`);
    }
    if (parsed) applyParsed(cfg, parsed, warnings);
  }

  const editors = resolveEditors(cfg.editorsRaw, warnings);
  let defaultEditor = cfg.defaultEditor;
  if (defaultEditor && !editors[defaultEditor]) {
    warnings.push(`defaultEditor «${defaultEditor}» не найден среди редакторов — используется первый доступный`);
  }
  if (!editors[defaultEditor]) defaultEditor = Object.keys(editors)[0] || null;

  if (!/^[A-Za-z0-9._-]+$/.test(cfg.shell)) {
    warnings.push(`shell «${cfg.shell}» не похож на простое имя оболочки — используется ${defaultShell()}`);
    cfg.shell = defaultShell();
  }

  // имена файлов-артефактов профилей (лаунчер/спутники); только у проектов с профилем
  const fileNames = projectFileNames(cfg.projects.filter((p) => p.qwen));
  for (const p of cfg.projects) if (p.qwen) p.qwenFile = fileNames.get(p.name);

  return {
    host: cfg.host,
    port: cfg.port,
    projects: cfg.projects,
    editors,
    defaultEditor,
    shell: cfg.shell,
    qwen: cfg.qwen,
    qwenRowsMultiplier: cfg.qwenRowsMultiplier,
    terminalWindow: cfg.terminalWindow,
    configPath: file,
    source,
    warnings,
  };
}

function applyParsed(cfg, parsed, warnings) {
  if (typeof parsed.host === 'string' && parsed.host.trim()) cfg.host = parsed.host.trim();
  if (parsed.port !== undefined) {
    const p = parseInt(parsed.port, 10);
    if (Number.isInteger(p) && p >= 0 && p <= 65535) cfg.port = p;
    else warnings.push(`port=${JSON.stringify(parsed.port)} не число 0..65535 — используется ${cfg.port}`);
  }
  if (Array.isArray(parsed.projects)) {
    const seen = new Set();
    for (const e of parsed.projects) {
      if (!e || typeof e !== 'object') { warnings.push('элемент projects не объект — пропущен'); continue; }
      const name = typeof e.name === 'string' ? e.name.trim() : '';
      const p = typeof e.path === 'string' ? e.path.trim() : '';
      if (!name || !p) { warnings.push(`проект ${JSON.stringify(e.name || '')}: нужны непустые name и path — пропущен`); continue; }
      if (seen.has(name)) { warnings.push(`проект «${name}»: дублирующееся имя — пропущен второй`); continue; }
      seen.add(name);
      const qwenProfile = parseQwenProfile(e.qwen, warnings, `«${name}»`);
      cfg.projects.push({ name, path: path.resolve(expandHome(p)), qwen: qwenProfile });
    }
  } else if (parsed.projects !== undefined) {
    warnings.push('projects — не массив, проигнорирован');
  }
  if (parsed.editors !== undefined) {
    if (parsed.editors && typeof parsed.editors === 'object' && !Array.isArray(parsed.editors)) cfg.editorsRaw = parsed.editors;
    else warnings.push('editors — не объект, проигнорирован');
  }
  if (typeof parsed.defaultEditor === 'string' && parsed.defaultEditor.trim()) cfg.defaultEditor = parsed.defaultEditor.trim();
  if (parsed.qwenRowsMultiplier !== undefined) {
    const m = parseInt(parsed.qwenRowsMultiplier, 10);
    if (Number.isInteger(m) && m >= 1 && m <= 4) cfg.qwenRowsMultiplier = m;
    else warnings.push(`qwenRowsMultiplier=${JSON.stringify(parsed.qwenRowsMultiplier)} — нужно целое 1..4, используется ${cfg.qwenRowsMultiplier}`);
  }
  if (typeof parsed.shell === 'string' && parsed.shell.trim()) cfg.shell = parsed.shell.trim();
  if (parsed.terminalWindow !== undefined) {
    if (typeof parsed.terminalWindow === 'boolean') cfg.terminalWindow = parsed.terminalWindow;
    else warnings.push(`terminalWindow=${JSON.stringify(parsed.terminalWindow)} — не boolean, проигнорирован`);
  }
  if (parsed.qwen !== undefined) {
    if (typeof parsed.qwen === 'string' && parsed.qwen.trim()) {
      // команда без кавычек/метасимволов shell — каждое слово попадает в expect/tmux-скрипт
      const q = parsed.qwen.trim();
      if (safeCommand(q)) cfg.qwen = q;
      else warnings.push(`qwen «${q.slice(0, 60)}» содержит недопустимые символы (нужно: простая команда с аргументами без кавычек/;) — используется «qwen»`);
    } else if (parsed.qwen != null) {
      warnings.push(`qwen ${JSON.stringify(parsed.qwen).slice(0, 40)} — не строка, используется «qwen»`);
    }
  }
}

function resolveEditors(raw, warnings) {
  const editors = {};
  for (const [k, v] of Object.entries(BUILTIN_EDITORS)) editors[k] = { cli: v.cli, apps: [...v.apps] };
  for (const [k, v] of Object.entries(raw || {})) {
    if (!/^[A-Za-z0-9 ._-]+$/.test(k)) { warnings.push(`редактор «${k}»: имя вне алфавита A-Za-z0-9 ._- — пропущен`); continue; }
    if (v == null) { delete editors[k]; continue; } // null — способ выключить встроенный
    if (typeof v !== 'object' || Array.isArray(v)) { warnings.push(`редактор «${k}»: нужен объект {cli, apps} — пропущен`); continue; }
    const base = editors[k] || { cli: k, apps: [] };
    let cli = base.cli;
    if (v.cli !== undefined) {
      if (typeof v.cli === 'string' && v.cli.trim() && v.cli.length < 512 && !v.cli.includes('\0') && !v.cli.startsWith('-')) cli = v.cli.trim();
      else warnings.push(`редактор «${k}»: cli — непустая строка — оставлен ${base.cli}`);
    }
    let apps = base.apps;
    if (v.apps !== undefined) {
      if (Array.isArray(v.apps)) {
        const list = v.apps.filter((a) => typeof a === 'string' && a.trim() && a.length < 512);
        if (list.length !== v.apps.length) warnings.push(`редактор «${k}»: часть apps не строки — отфильтрованы`);
        apps = list;
      } else warnings.push(`редактор «${k}»: apps — не массив — оставлены ${JSON.stringify(base.apps)}`);
    }
    editors[k] = { cli, apps };
  }
  return editors;
}

module.exports = { loadConfig, ConfigError, BUILTIN_EDITORS, CONFIG_FILENAME, defaultShell, parseQwenProfile, safeCommand, QWEN_PROFILE_KEYS, APPROVAL_MODES };
