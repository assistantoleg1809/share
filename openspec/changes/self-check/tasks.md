# Tasks

## 1. Скрипт самопроверки

- [x] 1.1 `skills/ship-kit-setup/hooks/check-contour.sh`: bash + python3-stdlib — корень проекта по пути скрипта; статика (движок exec-бит, python3, PreToolUse-регистрация с matcher/командой в settings.json, gates-файл push/target_branches/mcp-списки или дефолт, .gitignore); проба движка с `QWEN_PROJECT_DIR` (пуш `--dry-run` в целевую → deny «запрещён всегда»; MCP вне записей → без решения); `--dump` — маркер dump-events; LIVE-строка по events-dump.jsonl (события хоста с номером сессии); итог PASS/FAIL/КОНТУР + инструкция живого теста; exit ≠ 0 при FAIL. Верификация: мини-проект (mktemp: движок+скрипт+settings+gates+.gitignore) — все PASS, exit 0; пустой каталог — FAIL, exit ≠ 0.
- [x] 1.2 exec-бит скрипта в поставке. Верификация: `test -x`.

## 2. Скилл и документация

- [x] 2.1 `skills/ship-kit-setup/SKILL.md`: правила действий — «движок и скрипт самопроверки в `.qwen/hooks/`»; протокол шаг 4 — копия обоих файлов `cp -p`, `test -x` обоих; раздел «Проверка контура (read-only)» — быстрый путь `bash .qwen/hooks/check-contour.sh`; напоминание в «Отчёт». Верификация: grep «check-contour» в SKILL.md (≥3).
- [x] 2.2 `skills/ship-kit-setup/reference.md`, секция «Проверка контура (read-only)»: подсекция «Скрипт check-contour.sh» — запуск, слои (статика+проба / живой тест dry-run с 🔩-признаками: 🔒-причина и events-dump), `--dump`, границы (не правит настройки, не автоисполняется). Верификация: grep «check-contour» в reference.md.
- [x] 2.3 `dev/ship-kit/docs/ship-kit.md`, подраздел «Проверка контура гейтов (read-only)»: абзац про скрипт для участника. Верификация: grep «check-contour» в docs/ship-kit.md.
- [x] 2.4 `dev/ship-kit/docs/upgrade.md`: секция 5.15.0. Верификация: grep «5.15.0».
- [x] 2.5 `dev/ship-kit/review/review.md`: эталоны 8.48–8.49 — скрипт (установка, read-only, пробы, exit-код) и живой тест (dry-run, 🔒-признак, dump-events, поведение при провале). Верификация: grep «8.48».

## 3. Приёмка и поставка

- [x] 3.1 `dev/ship-kit/stand/check.sh`: детерминированный блок self-check — мини-проект из поставки (движок+скрипт+settings.json+gates.json), прогон скрипта, ожидание «КОНТУР:» и PASS, отсутствие FAIL; очистка временного каталога. Верификация: прогон check.sh — новый PASS, регресс зелёный.
- [x] 3.2 `openspec validate self-check --strict` — valid; `python3 dev/ship-kit/core/build.py --check` — 0 drift. Верификация: вывод команд.
- [x] 3.3 Коммит + ff-мерж в v4 + пуш в оба ремоута: `feat(skills): change self-check применён — ship-kit 5.15.0: скрипт самопроверки контура check-contour.sh (статика+проба движка, живой тест подхвата через git push --dry-run)`. Верификация: `git log -1`; ls-remote обоих ремоутов = HEAD.

## 4. Node-версия скрипта (правка по запросу владельца, 2026-12-28)

- [x] 4.1 `skills/ship-kit-setup/hooks/check-contour.mjs` (node, stdlib, без пакетов) вместо bash-версии: те же проверки, два слоя, `--dump`, exit-коды; `check-contour.sh` удалён из поставки. Верификация: `node dev/ship-kit/stand/self-check-test.mjs` — PASS (позитив + негатив).
- [x] 4.2 Тексты и приёмка на node: setup SKILL.md (запуск `node`, exec-бит — только движку), reference.md, docs/ship-kit.md, upgrade 5.15.0, эталоны 8.48, `check.sh` — блок вызывает `self-check-test.mjs` (логика теста — node); артефакты change (proposal/design/spec) синхронны. Верификация: `grep -r 'check-contour.sh' skills dev openspec` — только исторические строки задач 1.x–3.3; `openspec validate self-check --strict`.
- [x] 4.3 Коммит + ff-мерж в v4 + пуш в оба ремоута: `feat(skills): self-check — node вместо bash: check-contour.mjs (stdlib), стенд-тест self-check-test.mjs`. Верификация: `git log -1`; ls-remote обоих ремоутов = HEAD.

## Workflow follow-up

- Живой тест у реального участника (setup → скрипт → dry-run-проверка) — за человеком; итог — в e2e-run.md.
- Обновление установленных копий `~/.qwen/skills/ship-kit-*` — вне allowedEditRoots сессии.
- Архивация changes (mcp-updater, contour-check, self-check) — по конвенции после живой проверки.
