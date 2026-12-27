# Tasks

## 1. Каталог скилла

- [x] 1.1 `skills/ship-kit-mcp-update/SKILL.md`: description с триггерами («обнови MCP», «проверь версии MCP», «обнови серверы конвенции», «обнови mcp-<роль>»); правила действий (чтение — allow; запись пинов `.qwen/settings.json` и knowledge — ask · всегда, карточка; коммит/пуш/код/CI — deny); протокол: вход (cwd с конвенцией `ship-kit/`; нет — стоп без выдумки) → сбор (settings.json, project.md, knowledge frontmatter, gates.json) → каскад источников свежей версии (человек > наблюдение serverInfo/server/discover > реестр registry.modelcontextprotocol.io > changelog knowledge; недоступно — «версия не установлена» с датой; без сетевых инструментов — один блок закрытых опций) → сверка (таблица, расхождение пин/frontmatter строкой «версия: A → B») → карточка → запись (merge + read-back, frontmatter с источником и датой, пометка «Особенности версии X.Y» — перепроверить, заготовка новой секции «не проверено») → отчёт (таблица сверки, напоминания, строки OK/WROTE/SKIPPED/GATE/SUMMARY). Верификация: файл на месте; grep триггеров и «deny» в нём.
- [x] 1.2 `skills/ship-kit-mcp-update/reference.md`: специфичная справка (каскад источников, формат карточки обновления, границы, миграция gates.json «старый и новый») + маркеры `<!-- core:begin -->` / `<!-- core:end -->` для встраивания ядра. Верификация: grep маркеров в файле.

## 2. Ядро инвариантов и пересборка

- [x] 2.1 `dev/ship-kit/core/invariants.md`, шапка: справка скиллов комплекта — три скилла (`ship-kit` (фазы) · `ship-kit-setup` · `ship-kit-mcp-update` — обновление версий MCP-серверов, не фаза); строка «Установка — копией каталогов» дополнена: `ship-kit-mcp-update` — отдельно (опционально, совместим с обоими профилями). Верификация: grep «ship-kit-mcp-update» в invariants.md (2 вхождения).
- [x] 2.2 Пересборка поставки: `python3 dev/ship-kit/core/build.py` — три reference.md несут ядро; затем `python3 dev/ship-kit/core/build.py --check` — 0 drift (exit 0). Верификация: вывод обеих команд.

## 3. Поставка и документация

- [x] 3.1 `skills/ship-kit-setup/SKILL.md`, блок «Вход» (профили поставки): полный — `ship-kit` + `ship-kit-setup` + `ship-kit-mcp-update`, конвенция — только `ship-kit-setup`. Верификация: grep «ship-kit-mcp-update» в SKILL.md setup.
- [x] 3.2 `dev/ship-kit/docs/ship-kit.md`: раздел «ship-kit-mcp-update — обновление версий MCP-серверов» — назначение, вызов, каскад источников, карточка, границы (без коммита, секреты за скобками, миграция gates.json). Верификация: grep раздела в docs/ship-kit.md.
- [x] 3.3 `dev/ship-kit/docs/upgrade.md`: секция 5.13.0 — новый каталог `skills/ship-kit-mcp-update/` (опционален, совместим с обоими профилями), новый вход «обнови MCP»; обязательных проектных действий нет. Верификация: grep «5.13.0» в upgrade.md.
- [x] 3.4 `dev/ship-kit/review/review.md`: эталоны опросника для mcp-update — вызов и «не фаза», каскад источников и «версия не установлена», карточка обновления (merge + read-back, отказ = стоп), границы (коммита нет, «передать владельцу», миграция gates.json). Верификация: grep «mcp-update» в review.md.

## 4. Приёмка

- [x] 4.1 `dev/ship-kit/stand/check.sh`, блок профилей поставки: каталог `ship-kit-mcp-update` в списке + проверки его файлов (SKILL.md, reference.md, маркеры ядра, триггер в description). Верификация: прогон `bash dev/ship-kit/stand/check.sh` на существующей песочнице green777 — регресс зелёный, новые PASS в выводе; `python3 dev/ship-kit/core/build.py --check` — 0 drift.
- [x] 4.2 `openspec validate mcp-updater --strict` — valid. Верификация: вывод команды.
- [x] 4.3 Коммит в ворктри по конвенции репо: `feat(skills): change mcp-updater применён — ship-kit 5.13.0: скилл ship-kit-mcp-update — обновление версий MCP-серверов (каскад источников, карточка, профили поставки)`. Верификация: `git log -1 --stat`.

## Workflow follow-up

- Живой сценарий (песочница: пин 2.3.0 → свежая 2.4.1, карточка, read-back) — за человеком; итог — в `dev/ship-kit/stand/e2e-run.md`.
- Обновление установленных копий `~/.qwen/skills/ship-kit-*` — вне allowedEditRoots сессии.
- Архивация change — по конвенции репо после живой проверки.
