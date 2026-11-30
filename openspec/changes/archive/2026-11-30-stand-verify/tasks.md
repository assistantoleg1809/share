# Tasks: stand-verify

## 1. Командный файл верификации

- [x] 1.1 Создать `skills/ship-kit-ci/verify.md`: категории провала (code / config / infra / devops-known / test-gap / flaky), протокол диагностики (MCP tracker — открытые тикеты, docs — runbook стенда), эскалация и fixHint по образцу deploy.md; manual — режим по умолчанию. Verify: файл существует; категории совпадают дословно с design.md D6
- [x] 1.2 Проверить, что `verify.md` не упоминает имён инструментов целевых проектов. Verify: grep по списку имён — 0 совпадений

## 2. Слот ci

- [x] 2.1 `skills/ship-kit-ci/SKILL.md`: kind build/deploy/verify; карточка запуска kind=verify; режимы manual|smoke и выбор каскадом (дефолт manual); ручной QA-вопрос закрытыми опциями (PASS / FAIL / не могу проверить) с дословной записью в журнал; привязка вердикта к деплою и staleness; «skipped — записанный skip, не вердикт». Verify: grep находит `kind (build/deploy/verify)`, `manual`, `VERDICT`
- [x] 2.2 `skills/ship-kit-ci/SKILL.md`: отчётный блок kind=verify (KIND/JOB/STAND/DEPLOY/MODE/VERDICT/DOD/CATEGORY/FIXABLE/RELATED/CONFIDENCE/HANDOFF/ДАЛЬШЕ) с семантикой PASS/PENDING/SKIPPED. Verify: каждый ключ — ровно один раз, по одному на строку
- [x] 2.3 `skills/ship-kit-ci/SKILL.md` «Завершение фазы»: FAIL → диагностика и HANDOFF (пост-мерж фикс — новая ветка fix<N>, новый PR); PENDING → слот открыт, ДАЛЬШЕ; PASS → слот зелёный. Verify: три исхода присутствуют текстом
- [x] 2.4 `skills/ship-kit-ci/reference.md`: слоты ci×kind в плане, DoD-хвост, правило закрытия плана с DOD, запись вердикта в журнал (дата+время+событие). Verify: grep находит `DOD` и `ci(verify)`

## 3. Слот task

- [x] 3.1 `skills/ship-kit-task/SKILL.md`: построение хвоста плана из DoD-профиля конвенции (порядок build → deploy → verify); пост-мерж фикс-цикл (ветка fix<N>). Verify: grep находит `ci(verify)` и `fix`
- [x] 3.2 `skills/ship-kit-task/SKILL.md`: финальный отчёт со строкой `DOD: met | not-met | —`; предложение архивации только при met или записанном отказе. Verify: grep находит `DOD:`
- [x] 3.3 Проверить, что `skills/ship-kit-pr/SKILL.md` остался неизменным и не противоречит хвосту (HANDOFF «ci (после MERGED)» верен). Verify: git diff по файлу пуст

## 4. Доки и версия

- [x] 4.1 `dev/ship-kit/docs/ship-kit.md`: п.5 — verify и отчётный блок; чек-лист адаптации — DoD-профиль конвенции (образец ключей: dod: deploy+verify, deploy-job, stand, verify.mode, verify.acceptance) + образец секции «критерии приёмки на стенде» (критерий → чем проверяется → ожидаемый маркер). Verify: оба блока присутствуют
- [x] 4.2 `dev/ship-kit/docs/upgrade.md`: новый раздел 3.1.0 с рецептами «до → после» для плана прогона и финального отчёта (манифеста с 3.0.0 нет — нумерация документационная). Verify: рецепты «до → после» присутствуют

## 5. Стенд

- [x] 5.1 Сценарий green777-verify: deploy SUCCESS → ручной PASS (pre-approved фразы, poll=5) → VERDICT: PASS → DOD: met; RED-исходы manual-режима (FAIL-стенд → эскалация; «не могу проверить» → PENDING) описаны в SCENARIOS.md. Verify: сценарий и исходы описаны, check.sh дополнен тремя проверками
- [x] 5.2 Прогон green777-verify headless на glm-5.3-flash — зелёный: 2026-11-29, 1 попытка, check.sh `PASS=10 FAIL=0`, `VERDICT: PASS`, `DOD: met`. Verify: запись в e2e-run.md

## 6. Валидация и доставка

- [x] 6.1 `openspec validate stand-verify --strict` — exit 0 (2026-11-28). Verify: вывод команды
- [ ] 6.2 Доставка change'а по контуру репо: план прогона, рабочая ветка, карточки, PR; после MERGED — архивация. Verify: PR merged, change в archive
