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

const CONFIG_FILENAME = 'project-tree.json';

/** Встроенные дефолты редакторов (macOS-ориентированные); конфиг перекрывает по ключам. */
const BUILTIN_EDITORS = {
  code:     { cli: 'code',     apps: ['Visual Studio Code', 'VSCodium'] },
  cursor:   { cli: 'cursor',   apps: ['Cursor'] },
  zed:      { cli: 'zed',      apps: ['Zed'] },
  subl:     { cli: 'subl',     apps: ['Sublime Text'] },
  idea:     { cli: 'idea',     apps: ['IntelliJ IDEA', 'IntelliJ IDEA Ultimate', 'IntelliJ IDEA CE', 'IntelliJ IDEA Community Edition'] },
  webstorm: { cli: 'webstorm', apps: ['WebStorm'] },
  goland:   { cli: 'goland',   apps: ['GoLand'] },
  pycharm:  { cli: 'pycharm',  apps: ['PyCharm', 'PyCharm CE'] },
};

class ConfigError extends Error {
  constructor(msg) { super(msg); this.name = 'ConfigError'; }
}

function defaultShell() {
  const sh = process.env.SHELL;
  if (sh) return path.basename(sh);
  return process.platform === 'darwin' ? 'zsh' : 'bash';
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
    defaultEditor: 'code',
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
      cfg.projects.push({ name, path: path.resolve(expandHome(p)) });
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
      if (q.length < 512 && q.split(/\s+/).every((w) => /^[A-Za-z0-9_./:=,%@+~-]+$/.test(w))) cfg.qwen = q;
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

module.exports = { loadConfig, ConfigError, BUILTIN_EDITORS, CONFIG_FILENAME, defaultShell };
