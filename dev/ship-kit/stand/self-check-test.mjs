#!/usr/bin/env node
// self-check-test.mjs — детерминированная приёмка check-contour.mjs без LLM:
// мини-проект из поставки (движок + скрипт + settings.json + gates.json),
// позитивный и негативный прогоны. Печатает ровно одну строку PASS/FAIL
// для подсчёта в check.sh. Запуск: node dev/ship-kit/stand/self-check-test.mjs
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SUPPLY = path.resolve(HERE, "..", "..", "..", "skills", "ship-kit-setup", "hooks");
const ENGINE_SRC = path.join(SUPPLY, "ship-kit-gate.py");
const SCRIPT_SRC = path.join(SUPPLY, "check-contour.mjs");

function buildMini(withContour) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ship-kit-selfcheck-"));
  fs.mkdirSync(path.join(dir, ".qwen", "hooks"), { recursive: true });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true }); // запуск из вложенного каталога
  fs.copyFileSync(SCRIPT_SRC, path.join(dir, ".qwen", "hooks", "check-contour.mjs"));
  if (withContour) {
    fs.copyFileSync(ENGINE_SRC, path.join(dir, ".qwen", "hooks", "ship-kit-gate.py"));
    fs.mkdirSync(path.join(dir, "ship-kit"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".qwen", "settings.json"), JSON.stringify({
      hooks: { PreToolUse: [{ matcher: "run_shell_command|mcp__.*",
        hooks: [{ type: "command", command: '"$QWEN_PROJECT_DIR/.qwen/hooks/ship-kit-gate.py"',
          name: "ship-kit-gate", timeout: 10 }] }] },
    }));
    fs.writeFileSync(path.join(dir, "ship-kit", "ship-kit-gates.json"), JSON.stringify({
      version: 1, classes: { push: { shell: ["git push"] } }, target_branches: ["main"],
    }));
    fs.writeFileSync(path.join(dir, ".gitignore"), ".qwen/hooks/\n.qwen/tmp/\n");
  }
  return dir;
}

function run(dir) {
  const r = spawnSync(process.execPath, [path.join(dir, ".qwen", "hooks", "check-contour.mjs")],
    { encoding: "utf8", cwd: path.join(dir, "src") });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}

let verdict = "PASS self-check: check-contour.mjs — позитив (КОНТУР: ИСПРАВЕН, exit 0) и негатив (НЕ ИСПРАВЕН, exit 1)";
let problem = "";
try {
  const pos = buildMini(true);
  const rPos = run(pos);
  if (rPos.code !== 0 || !rPos.out.includes("КОНТУР: ИСПРАВЕН") || /^FAIL /m.test(rPos.out)
      || !rPos.out.includes("проба движка: git push --dry-run origin main → deny")
      || !rPos.out.includes("MCP-вызов вне записей — без решения")) {
    problem = "позитивный прогон: exit=" + rPos.code + "; " + (rPos.out.split("\n").filter((l) => /^(FAIL|ИТОГ|КОНТУР)/.test(l)).join(" | ") || "(пусто)");
  }
  const neg = buildMini(false);
  const rNeg = run(neg);
  if (rNeg.code === 0 || !rNeg.out.includes("КОНТУР: НЕ ИСПРАВЕН")) {
    problem = (problem ? problem + "; " : "") + "негативный прогон: exit=" + rNeg.code;
  }
  fs.rmSync(pos, { recursive: true, force: true });
  fs.rmSync(neg, { recursive: true, force: true });
} catch (e) {
  problem = "исключение: " + e.message;
}
if (problem) verdict = "FAIL self-check: " + problem;
console.log(verdict);
process.exit(problem ? 1 : 0);
