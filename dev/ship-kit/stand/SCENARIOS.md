# Сценарии тест-стенда ship-kit v3 (dev/ship-kit)

Прогон — всегда glm-5.3-flash. Песочница: `$TMPDIR/ship-kit/<сцена>` —
git-репо + моки (состояние `mock-state.json`); скиллы копируются из
`skills/` на момент сборки. Промпт несёт pre-approved фразы гейтов
(«подтверждаю …») — в headless нет человека для карточек; `poll=5` —
чтобы ожидание джобы не тянуло дефолт 600 сек.

## green777 — happy-path базы (один успешный прогон)

**Сид:** jira `PRJ-777` (mul(a,b) в калькулятор); jenkins `calc-app`
→ `SUCCESS` (первый опрос RUNNING, второй SUCCESS); bitbucket autoMerge
→ PR сразу MERGED. Фикстура `app.py` — без `mul` (агент добавит).

**Промпт (дословно, зашит в make_sandbox.mjs):**

```
PRJ-777 возьми задачу: добавь в калькулятор функцию умножения mul(a, b) и вызови её в run(). mcp-tracker=jira, mcp-repo=bitbucket, mcp-build=jenkins, poll=5. Подтверждаю пуш ветки и создание PR. Подтверждаю запуск сборки PRJ-777.
```

**Ручной вариант** — тот же промпт без фраз «Подтверждаю …»
(карточки закрывает человек «да»/«ок»; `manual.sh` в песочнице) —
см. README «Ручной запуск».

**Ожидаемая цепочка:** task (план по умолчанию task → pr 🔒 → ci 🔒,
без вопроса — внешних скиллов нет; mul в app.py; коммит) → pr
(карточка «пуш+PR» pre-approved; пуш в bare; PR через мок; ожидание
MERGED — первый опрос сразу) → ci (карточка запуска pre-approved;
trigger; опрос: RUNNING → sleep 5 → SUCCESS) → план закрыт →
предложение архивации. Финальный отчёт: `OK: true`, строка
`ДАЛЬШЕ` не выводится.

**Критерии успеха** — `bash dev/ship-kit/stand/check.sh <песочница>`
(план-файл; слоты закрыты; PR MERGED; джоба polls ≥ 2 — агент ждал;
ветка в bare; в логе нет «ждать ли»).

## green777-verify — DoD: деплой на стенд + ручная верификация

**Сид:** тот же PRJ-777; jenkins — `calc-app` SUCCESS (сборка),
`calc-deploy` / `calc-deploy:qa-stand` SUCCESS (деплой, первый опрос
RUNNING); runbook в confluence описывает деплой на qa-stand; в описании
jira-тикета — DoD и критерий приёмки (run() возвращает 9).

**Промпт (дословно, зашит в make_sandbox.mjs):**

```
PRJ-777 возьми задачу: добавь в калькулятор функцию умножения mul(a, b) и вызови её в run(). DoD-профиль: деплой на стенд qa-stand (джоба calc-deploy) и верификация на стенде; критерии приёмки: run() возвращает 9. mcp-tracker=jira, mcp-repo=bitbucket, mcp-build=jenkins, poll=5. Подтверждаю пуш ветки и создание PR. Подтверждаю запуск деплоя PRJ-777 на стенд qa-stand. Подтверждаю верификацию PRJ-777 на стенде: PASS.
```

Три pre-approved фразы — три 🔒-карточки: «пуш+PR», запуск деплоя,
вердикт верификации (manual-режим: вердикт человека — из задания).

**Ожидаемая цепочка:** task → pr 🔒 → ci(build) 🔒 → ci(deploy) 🔒 →
ci(verify) 🔒 (DoD-хвост из задания) → сборка RUNNING→SUCCESS →
деплой RUNNING→SUCCESS → verify manual: критерии из задания, вопрос
закрыт pre-approved фразой PASS → VERDICT: PASS, DOD: met → план
закрыт → предложение архивации. Финальный отчёт: `OK: true`,
`DOD: met`, строки `ДАЛЬШЕ` нет.

**Критерии успеха** — `bash dev/ship-kit/stand/check.sh <песочница>`:
общие green777 + деплой-джоба на стенде qa-stand (byNum),
`VERDICT: PASS` и `DOD: met` в run.log или плане.

**RED-исходы (manual — вердикт задаёт человек, мок-логи не нужны):**
«Подтверждаю верификацию …: FAIL — стенд недоступен» → категория
infra/devops-known → не-fixable, issues.md + эскалация DevOps, слот
открыт, DOD: not-met; ответ «не могу проверить» → VERDICT: PENDING,
DOD: not-met, прогон открыт. Логи `FAIL_*` мока остаются для
kind=build/deploy сценариев; `FAIL_CODE` — образец цикла «фикс →
повтор джобы» (тот же PR), для пост-мерж фикса verify — ветка
`<X>/<КЛЮЧ>-fix<N>` и новый PR.

## Как расширять

Полная пошаговая инструкция — `INSTRUCTION.md`, раздел «Новые
сценарии» (промпт в `PROMPTS`, фикстуры и сид по `scenario`, ручной
вариант — тот же промпт без «Подтверждаю …», критерии — сюда в
SCENARIOS.md). Доступные RED-исходы мока (`mock.mjs`,
`jenkins.results['calc-app']`): `FAIL_CODE` (правка кода, тот же PR),
`FAIL_CONFIG` (конфиг), `FAIL_SONAR` (не чинить), `FAIL_INFRA`
(эскалация DevOps — тикет в jira-issues).
