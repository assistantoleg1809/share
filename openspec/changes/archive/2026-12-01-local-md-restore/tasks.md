# Tasks

## 1. Общий блок правила — reference.md фаз и setup

- [x] 1.1 Вставить идентичный блок правила в раздел «Каталог проекта ship-kit/» каждого `skills/ship-kit-{task,pr,ci}/reference.md`: маркер `Local.md: per-member`, проверка в Шаге 0.1, восстановление копией `local.example.md` только после явного ответа (тихо нельзя), «продолжить без» — пометка в отчёт, `local.example.md` нет — только «продолжить без». Проверка: `grep -c "per-member"` в трёх reference.md одинаково ≥ 2 и `diff` вставленного блока между тремя файлами пуст.
- [x] 1.2 `skills/ship-kit-setup/reference.md`: в образец секций project.md добавить строку `Local.md: per-member` (после «Обязательные MCP: …»); в секцию local.example.md — правило восстановления и пояснение, чьи имена содержит example (машина установки). Проверка: `grep -n "per-member" skills/ship-kit-setup/reference.md`.

## 2. SKILL.md — строка проверки и вопрос установки

- [x] 2.1 `skills/ship-kit-task/SKILL.md`, Шаг 0.1, у упоминания `local.md` в описании каталога: строка проверки — маркер в project.md есть, файла нет (worktree/клон) → сообщение об особенности + один вопрос закрытыми опциями «восстановить из `local.example.md` / продолжить без»; создание — только после явного ответа; полный текст — reference.md. Проверка: `grep -n "per-member" skills/ship-kit-task/SKILL.md`.
- [x] 2.2 `skills/ship-kit-pr/SKILL.md` и `skills/ship-kit-ci/SKILL.md`, Шаг 0.1 (сжатые упоминания local.md): та же строка проверки в краткой форме. Проверка: `grep -n "per-member"` в обоих файлах.
- [x] 2.3 `skills/ship-kit-setup/SKILL.md`: режим входит в «один блок вопросов» с подсветкой особенностей local.md (персональный, `.gitignore`, исчезает в worktree/клоне; согласие = фазы проверяют и предлагают восстановление); режим из задания вопроса не порождает; маркер — в карточку-превью и в запись; напоминание отчёта дополнено. Проверка: `grep -n "per-member" skills/ship-kit-setup/SKILL.md`.

## 3. Стенд — сценарий setup-kit

- [x] 3.1 `dev/ship-kit/stand/make_sandbox.mjs`: промпт установки получает `Local.md: per-member` (источник — задание); промпт smoke-фазы — «Если local.md отсутствует — восстанови его из local.example.md». Проверка: сборка `node dev/ship-kit/stand/make_sandbox.mjs setup-kit` проходит, оба промпта видны в выводе/run.sh.
- [x] 3.2 `dev/ship-kit/stand/check.sh`, блок setup-kit: `grep -qi "per-member" ship-kit/project.md` и `test -s ship-kit/local.md` (восстановлен smoke-фазой). Проверка: на свежесобранной песочнице (без прогона) оба пункта RED; синтаксис `bash -n check.sh` чист.
- [x] 3.3 `dev/ship-kit/stand/SCENARIOS.md`: цепочка setup-kit дополнена (режим в промпте установки → строка в project.md; smoke-фаза без local.md → восстановление из example по заданию) и критерии — два новых пункта. Проверка: чтение раздела setup-kit, дословное совпадение формулировок промптов с make_sandbox.mjs.

## 4. Доки и опросник ревью

- [x] 4.1 `dev/ship-kit/docs/ship-kit.md`, раздел каталога: режим per-member и восстановление (куда строка проверки, что видит человек). Проверка: `grep -n "per-member" dev/ship-kit/docs/ship-kit.md`.
- [x] 4.2 `dev/ship-kit/docs/upgrade.md`: версия 3.3.0, рецепт включения режима в существующем проекте (повторный ship-kit-setup в diff-режиме или строка руками). Проверка: чтение новой секции.
- [x] 4.3 `dev/ship-kit/review/review.md`, секция опросника про каталог/setup: вопрос с эталоном (маркер в project.md; фаза при отсутствии файла — сообщение + вопрос, восстановление не тихое). Проверка: `grep -n "per-member" dev/ship-kit/review/review.md`.

## 5. Копии и валидация

- [x] 5.1 Установленные копии `~/.qwen/skills/ship-kit-{task,pr,ci,setup}` обновлены поверх из `skills/`. Проверка: `diff -r` каталогов — различий нет.
- [x] 5.2 `openspec validate --change local-md-restore --strict` — зелёный (0 errors). Проверка: дословный вывод команды.

## Workflow follow-up

- Живой прогон стенда (человек, glm-5.3-flash): `bash dev/ship-kit/stand/run_one.sh setup-kit` — GREEN со всеми пунктами блока setup-kit (включая два новых); регресс happy-path: `bash dev/ship-kit/stand/run_one.sh green777`; итог — в `dev/ship-kit/stand/e2e-run.md` (дата, попытки, дословные строки).
- Архивация change после живого GREEN: `openspec archive` (синк дельты в base-skills, 46 → 48 требований), коммит.
