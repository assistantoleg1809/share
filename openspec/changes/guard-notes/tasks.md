# Tasks

## 1. Норма core — кап циклов фикса

- [x] 1.1 `dev/ship-kit/core/invariants.md`, секция «План-файл прогона»: правило капа — предел `fix-limit=N` конвенции (дефолт 2); исчерпание — новый fix-слот не дописывается, стоп + issues.md + HANDOFF: human + DOD: not-met; явное задание человека сбрасывает счётчик; FAILURE без диагноза в счёт не идёт. Пересборка `python3 dev/ship-kit/core/build.py`. Верификация: `build.py --check` — 0 drift; grep «fix-limit» в `skills/ship-kit/reference.md`.

## 2. Фазовые файлы

- [x] 2.1 `skills/ship-kit/ci.md`, «Завершение фазы»: перед дописыванием очередного fix-цикла — проверка счётчика против `fix-limit` (дефолт 2); исчерпан — стоп: issues.md, HANDOFF: human, DOD: not-met; явное задание сбрасывает. Верификация: grep «fix-limit» в ci.md.
- [x] 2.2 `skills/ship-kit/task.md`, «fix — по замечанию ревью или диагнозу»: счётчик циклов в плане (строка слота ×N) против `fix-limit`; исчерпан — не брать фикс: issues.md + HANDOFF: human; явное задание сбрасывает. Верификация: grep «fix-limit» в task.md.

## 3. Документация и версия

- [x] 3.1 `dev/ship-kit/docs/ship-kit.md`: секция «Предостережение: GitHub-Actions пайплайн на qwen-code-action» — 5 гэпов порта с датой замера 20.12.2026 (нет hardening #541; includeTools шире: push_files/delete_file/fork; релиз v0.1.1 2025-12-05 старый; формат апрува слабее — без id/автора/immutability; после апрува пуш в ветку вместо PR) + чек-лист внедрения (перенести #541, сузить includeTools, обновить версию, сменить формат апрува, вернуть branch→PR); правило капа фикс-циклов в описании плана. Верификация: grep «qwen-code-action» и «fix-limit» в docs/ship-kit.md.
- [x] 3.2 `dev/ship-kit/docs/upgrade.md`: секция 5.12.0 (кап циклов фикса — `fix-limit` в конвенции, дефолт 2, эскалация human; заметка qwen-code-action). Верификация: секция присутствует.

## 4. Валидация и поставка

- [x] 4.1 `openspec validate guard-notes --strict` — valid. Верификация: вывод команды.
- [x] 4.2 Детерминированные блоки `check.sh` зелёные (движок не менялся — регресс) + `openspec list` — guard-notes complete. Верификация: вывод check.sh. (PASS=67 FAIL=0 GREEN; greps: fix-limit в reference/ci/task по 1, qwen-code-action в docs ×2.)
- [x] 4.3 Коммит в ворктри: `feat(skills): change guard-notes применён — ship-kit 5.12.0: кап подряд идущих циклов фикса (fix-limit, дефолт 2, эскалация human) + заметка-предостережение qwen-code-action`. Верификация: `git log -1 --stat`.

## Workflow follow-up

- Обновление установленных копий `~/.qwen/skills/ship-kit-*` — вне allowedEditRoots сессии.
- Живые сценарии (green777: кап после двух провалов, эскалация human) — за человеком; итог — в e2e-run.md.
- Архивация change — по конвенции репо после живой проверки.
