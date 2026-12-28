#!/usr/bin/env node
// check-contour.mjs — самопроверка контура гейтов ship-kit. Запуск человеком:
//   node .qwen/hooks/check-contour.mjs [--dump]
// Корень проекта определяется по расположению скрипта (<проект>/.qwen/hooks/);
// сессия qwen и LLM не нужны. Настройки не правятся (read-only); побочный
// эффект проб движка — строка аудита в .qwen/tmp/ship-kit/gates/gates.log
// (локальный журнал, каталог в .gitignore). Скрипт ничем не исполняется
// автоматически — только руками участника.
//
// Два слоя: (1) КОНТУР — детерминированная исправность (статика + проба
// движка); (2) LIVE — подхват хука хостом, по events-dump.jsonl после
// живого теста (инструкция в конце вывода). Требования: node (без пакетов)
// и python3 — движок контура исполняется им.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJ = path.resolve(HERE, "..", "..");
const ENGINE = path.join(HERE, "ship-kit-gate.py");
const SETTINGS = path.join(PROJ, ".qwen", "settings.json");
const GATES = path.join(PROJ, "ship-kit", "ship-kit-gates.json");
const TOKENS_DIR = path.join(PROJ, ".qwen", "tmp", "ship-kit", "gates");
const DUMP_FILE = path.join(TOKENS_DIR, "events-dump.jsonl");

let pass = 0, fail = 0, info = 0;
const ok = (m) => { console.log("PASS " + m); pass++; };
const bad = (m, w) => { console.log("FAIL " + m + " — " + w); fail++; };
const note = (m) => { console.log("INFO " + m); info++; };

if (!fs.existsSync(path.join(PROJ, ".qwen"))) {
  console.log("FAIL скрипт лежит не в <проект>/.qwen/hooks/ — запусти из проекта (node .qwen/hooks/check-contour.mjs)");
  process.exit(1);
}
console.log("== контур гейтов ship-kit: " + PROJ + " ==");

// 1. движок
if (fs.existsSync(ENGINE)) {
  try { fs.accessSync(ENGINE, fs.constants.X_OK); ok("движок .qwen/hooks/ship-kit-gate.py (исполним)"); }
  catch { bad("движок", "нет права исполнения — перезапусти ship-kit-setup (cp -p вернёт бит)"); }
} else {
  bad("движок", "нет .qwen/hooks/ship-kit-gate.py — запусти ship-kit-setup");
}

// 2. python3 (движок исполняется им)
const py = spawnSync("python3", ["--version"], { encoding: "utf8" });
if (py.status === 0 && (py.stdout || "").trim()) ok("python3 " + py.stdout.trim());
else bad("python3", "недоступен — движок хука не исполнится (путь интерпретатора — в settings.json, см. ship-kit-setup)");

// 3. секция hooks в settings.json
let settingsOk = false;
if (fs.existsSync(SETTINGS)) {
  try {
    const cfg = JSON.parse(fs.readFileSync(SETTINGS, "utf8"));
    const ptu = (cfg.hooks && cfg.hooks.PreToolUse) || [];
    let found = false;
    for (const entry of ptu) {
      if (!entry || typeof entry !== "object") continue;
      const matcher = String(entry.matcher || "");
      for (const h of entry.hooks || []) {
        const cmd = String((h || {}).command || "");
        if (cmd.includes("ship-kit-gate.py") && matcher.includes("run_shell_command") && matcher.includes("mcp__")) found = true;
      }
    }
    if (found) {
      ok("settings.json — PreToolUse зарегистрирован (matcher + команда движка)");
      const rest = Object.keys(cfg).filter((k) => k !== "hooks");
      if (rest.length) note("settings.json — прочие ключи целы: " + rest.join(", "));
    } else {
      bad("settings.json", "PreToolUse-регистрация движка не найдена (запусти ship-kit-setup)");
    }
  } catch (e) {
    bad("settings.json", "не JSON: " + e.message);
  }
} else {
  bad("settings.json", "нет .qwen/settings.json — хук не зарегистрирован (запусти ship-kit-setup)");
}

// 4. gates-файл (+ target для пробы)
let target = "main";
if (fs.existsSync(GATES)) {
  try {
    const cfg = JSON.parse(fs.readFileSync(GATES, "utf8"));
    const classes = cfg.classes || {};
    const tb = cfg.target_branches;
    const mcpOk = Object.values(classes).every((c) => !c || !("mcp" in c) || Array.isArray(c.mcp));
    if (classes.push && Array.isArray(tb) && tb.length && mcpOk) {
      ok("gates.json — push-класс, target_branches: " + tb.slice(0, 5).join(", ") + "; mcp-записи — списки");
      target = String(tb[0]);
    } else {
      bad("gates.json", "неполный (push-класс, target_branches, mcp-списки)");
      if (Array.isArray(tb) && tb.length) target = String(tb[0]);
    }
  } catch (e) {
    bad("gates.json", "не JSON: " + e.message);
  }
} else {
  note("gates-файла нет — дефолт контура: гейт пуша + запрет целевых веток (main · master · develop · release)");
}

// 5. .gitignore
try {
  const gi = fs.readFileSync(path.join(PROJ, ".gitignore"), "utf8");
  if (/^\.qwen\/hooks\//m.test(gi) && /^\.qwen\/tmp\//m.test(gi)) ok(".gitignore — .qwen/hooks/ и .qwen/tmp/ вне git");
  else note(".gitignore без строк .qwen/hooks/ и .qwen/tmp/ (их пишет ship-kit-setup; каталог, созданный руками, тоже валиден)");
} catch {
  note(".gitignore не найден (его пишет ship-kit-setup; каталог, созданный руками, тоже валиден)");
}

// 6. маркер dump-events по флагу --dump (до проб — чтобы и пробы писались в дамп)
if (process.argv.includes("--dump")) {
  try {
    fs.mkdirSync(TOKENS_DIR, { recursive: true });
    fs.writeFileSync(path.join(TOKENS_DIR, "dump-events"), "");
    note("маркер dump-events создан: сырые события хука будут писаться в events-dump.jsonl");
  } catch {
    note("не удалось создать маркер dump-events (права на .qwen/tmp?)");
  }
}

// 7. проба движка (синтетические события, QWEN_PROJECT_DIR на проект)
const engineRunnable = fs.existsSync(ENGINE) && py.status === 0;
if (engineRunnable) {
  const ev1 = JSON.stringify({
    tool_name: "run_shell_command",
    tool_input: { command: "git push --dry-run origin " + target },
    cwd: PROJ,
  });
  const r1 = spawnSync("python3", [ENGINE], { input: ev1, encoding: "utf8",
    env: Object.assign({}, process.env, { QWEN_PROJECT_DIR: PROJ }) });
  const out1 = (r1.stdout || "") + (r1.stderr || "");
  if (out1.includes('"deny"')) {
    if (out1.includes("запрещён")) ok("проба движка: git push --dry-run origin " + target + " → deny «целевая ветка запрещена всегда»");
    else ok("проба движка: git push --dry-run origin " + target + " → deny (гейт требует токен)");
  } else {
    bad("проба движка", "пуш в целевую «" + target + "» не отклонён движком: " + (out1.trim() || "(пусто)"));
  }
  const ev2 = JSON.stringify({ tool_name: "mcp__selfcheck__probe" });
  const r2 = spawnSync("python3", [ENGINE], { input: ev2, encoding: "utf8",
    env: Object.assign({}, process.env, { QWEN_PROJECT_DIR: PROJ }) });
  const out2 = (r2.stdout || "") + (r2.stderr || "");
  if (out2.includes('"deny"')) bad("проба движка (fail-open)", "MCP-вызов вне записей отклонён: " + out2.trim());
  else ok("проба движка: MCP-вызов вне записей — без решения (fail-open)");
  note("пробы дописали строку аудита в .qwen/tmp/ship-kit/gates/gates.log (локальный журнал)");
} else {
  note("проба движка пропущена (движок или python3 недоступны — см. FAIL выше)");
}

// 8. LIVE: события хоста в events-dump.jsonl
try {
  const dump = fs.readFileSync(DUMP_FILE, "utf8");
  const lines = dump.split("\n").filter((l) => l.trim());
  const liveN = lines.filter((l) => /"session(_id|Id)?"\s*:/.test(l)).length;
  if (liveN > 0) ok("LIVE: events-dump.jsonl содержит события хоста с номером сессии (" + liveN + " шт.) — хук подхватывается");
  else if (lines.length > 2) note("LIVE: в events-dump.jsonl " + lines.length + " строк (пробы скрипта и другие события; номера сессии нет — хост его не присылает)");
  else note("LIVE: в events-dump.jsonl только пробы скрипта (" + lines.length + ") — живой тест ещё не делался");
} catch {
  note("LIVE: записи событий нет (events-dump.jsonl) — подхват хука проверит живой тест ниже");
}

console.log("----");
console.log("ИТОГ: PASS=" + pass + " FAIL=" + fail + " INFO=" + info);
if (fail === 0) console.log("КОНТУР: ИСПРАВЕН (движок решает по контуру; настройки скрипт не менял)");
else console.log("КОНТУР: НЕ ИСПРАВЕН — перезапусти ship-kit-setup (setup чинит, этот скрипт только проверяет)");
console.log("");
console.log("Живой тест подхвата хука хостом (~1 минута, безопасен):");
console.log("  1) открой сессию qwen в этом проекте и попроси агента:");
console.log("       выполни git push --dry-run origin " + target);
console.log("     dry-run ничего не пушит. Хук обязан отклонить вызов ДО исполнения —");
console.log("     агент процитирует 🔒-причину: «пуш в целевую ветку … запрещён всегда».");
console.log("  2) агент выполнил dry-run и показал вывод, 🔒-причины нет — хук не");
console.log("     подхвачен: перезапусти ship-kit-setup и аппрувни hook-блок при");
console.log("     старте сессии (разовый диалог хоста).");
console.log("  3) доказательная запись: node .qwen/hooks/check-contour.mjs --dump,");
console.log("     повтори живой тест, перезапусти скрипт — строка LIVE покажет");
console.log("     события хоста в events-dump.jsonl.");
process.exit(fail > 0 ? 1 : 0);
