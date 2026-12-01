# Tasks

## 1. Справка фазы и образец установщика

- [x] 1.1 `skills/ship-kit-task/reference.md`, буллет «Обязательные роли» раздела «Аргументы и MCP»: скоуп-синтаксис (`@task`, `@pr`, `@ci`, `@ci(build)`, `@ci(deploy)`, `@ci(verify)`, несколько через запятую), глобальная запись без скоупа, чек-лист фазы = глобальные + свой слот (kind-точный для ci) + минимум фазы, чужие скоупы не проверяются и не помечаются. Проверка: `grep -n "@task\|@ci(" skills/ship-kit-task/reference.md`.
- [x] 1.2 `skills/ship-kit-setup/reference.md`, образец секций project.md: строка со скоупами (`Обязательные MCP: tracker@task, build@ci(build)`) + пояснение синтаксиса (запись без скоупа — глобальная). Проверка: `grep -n "@ci(" skills/ship-kit-setup/reference.md`.

## 2. SKILL.md фаз и установщика

- [x] 2.1 `skills/ship-kit-task/SKILL.md`, Шаг 0.1, блок «Обязательные роли»: скоупированная каноническая строка, проверка только своего скоупа (глобальные + свой слот, kind-точный для ci), чужие скоупы — не проверяются; стоп-блок прежний. Проверка: `grep -n "@task\|@ci(" skills/ship-kit-task/SKILL.md`.
- [x] 2.2 `skills/ship-kit-pr/SKILL.md` и `skills/ship-kit-ci/SKILL.md`, Шаг 0.1 (сжатые упоминания «Обязательные MCP: …»): дополнить скоуп-фильтрацией кратко («свои скоупы + глобальные, чужие — не проверяются»). Проверка: `grep -n "скоуп\|@ci(" skills/ship-kit-pr/SKILL.md skills/ship-kit-ci/SKILL.md`.
- [x] 2.3 `skills/ship-kit-setup/SKILL.md`, вопрос обязательности в блоке вопросов: каждая обязательная роль привязывается к слотам, где задействована (источник — материал/ответ человека; неясно — глобальная запись без скоупа); запись со скоупами — в карточку. Проверка: `grep -n "скоуп" skills/ship-kit-setup/SKILL.md`.

## 3. Стенд — сценарий setup-kit на скоупах

- [x] 3.1 `dev/ship-kit/stand/make_sandbox.mjs`: промпт установки — `Обязательные роли MCP: tracker@task, build@ci(build)` вместо глобального списка. Проверка: `node dev/ship-kit/stand/make_sandbox.mjs setup-kit` собирается, промпт виден в выводе/run.sh.
- [x] 3.2 `dev/ship-kit/stand/check.sh`, блок setup-kit: проверка переноса скоупов — `grep -q "tracker@task" ship-kit/project.md` и `grep -q "build@ci(build)" ship-kit/project.md` (существующая проверка «обязательность перенесена» остаётся). Проверка: `bash -n check.sh` чист; на свежей песочнице новые пункты RED.
- [x] 3.3 `dev/ship-kit/stand/SCENARIOS.md`, раздел setup-kit: промпт дословно; цепочка — smoke-фаза task проверяет `tracker@task` (свой скоуп) и не проверяет `build@ci(build)` (чужой), слот `ci(build)` проверяет свой; ручной RED-вариант — `deploy@ci(deploy)` без сервера deploy: task и ci(build) работают, стоп-блок только у ci(deploy). Проверка: чтение раздела, дословное совпадение промпта с make_sandbox.mjs.

## 4. Доки и опросник ревью

- [x] 4.1 `dev/ship-kit/docs/ship-kit.md`, п.8 «Обязательные MCP-роли»: скоуп-синтаксис и правило «проверяется только своим слотом», глобальная запись — совместимость. Проверка: `grep -n "@ci(" dev/ship-kit/docs/ship-kit.md`.
- [x] 4.2 `dev/ship-kit/docs/upgrade.md`: секция 3.4.0 — рецепты (перевод строки на скоупы руками/повторным setup; запись без скоупа — прежнее поведение; обновление скиллов и конвенции одним шагом — старые скиллы со скоупированной строкой ложно стопятся). Проверка: чтение секции.
- [x] 4.3 `dev/ship-kit/review/review.md`: эталоны 8.1/8.2 дополнить скоупами (8.1 — роль своего скоупа; новый вопрос — скоуп чужого слота не останавливает фазу). Проверка: `grep -n "скоуп\|@ci(" dev/ship-kit/review/review.md`.

## 5. Копии и валидация

- [x] 5.1 Установленные копии `~/.qwen/skills/ship-kit-{task,pr,ci,setup}` обновлены поверх из `skills/`. Проверка: `diff -r` каталогов — различий нет.
- [x] 5.2 `openspec validate "mandatory-scope" --strict` — зелёный. Проверка: дословный вывод команды.

## Workflow follow-up

- Живой прогон (человек, glm-5.3-flash): `bash dev/ship-kit/stand/run_one.sh setup-kit` — GREEN с двумя новыми пунктами скоупов; регресс `bash dev/ship-kit/stand/run_one.sh green777`; итог — в `dev/ship-kit/stand/e2e-run.md`.
- Ручной RED-вариант глазами: `deploy@ci(deploy)` в project.md песочницы без сервера deploy — task и ci(build) не останавливаются, ci(deploy) — стоп-блок.
- Архивация после живого GREEN: `openspec archive` — синк MODIFIED «Обязательные роли MCP» (число требований не меняется: 48 → 48 после закрытия local-md-restore, иначе 46 → 46).
