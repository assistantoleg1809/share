# Журнал прогонов тест-стенда ship-kit v3 (dev/ship-kit)

Правила: одна запись на прогон — дата `ГГГГ-ММ-ДД ЧЧ:ММ`, сценарий,
число попыток (зависания flash → retry.sh), вердикт GREEN/RED по
check.sh, дословные строки из финального отчёта (`OK:`, `JOB:` и т.п.)
и из check.sh; провал — короткая причина, фикс — отдельной задачей
(запись в issues не заводится: это стенд, не целевой проект).
Исторические имена не переписывать.

—

- 2026-12-20 18:40 — guard-notes: unit-блок движка (без живого
  агента, правок движка нет — регресс), bash check.sh + openspec
  validate --strict. **GREEN**, check.sh: `PASS=67 FAIL=0`.
  Дословно: `PASS сборка ядра: пересборка = 0 diff` / `PASS
  фронтматтер`. Живые сценарии (green777: кап после двух провалов,
  эскалация human) — за человеком (follow-up change'а guard-notes).
- 2026-12-20 18:25 — own-marker: unit-блок движка (без живого
  агента, правок движка нет — регресс), bash check.sh + openspec
  validate --strict. **GREEN**, check.sh: `PASS=67 FAIL=0`.
  Дословно: `PASS сборка ядра: пересборка = 0 diff` / `PASS
  фронтматтер`. Живые сценарии (green777: футер на ответах,
  подавление по маркеру при пустом журнале) — за человеком
  (follow-up change'а own-marker).
- 2026-12-20 18:10 — run-state: unit-блок движка (без живого агента,
  правок движка нет — регресс), bash check.sh → gate-check.py +
  build.py --check + профили + фронтматтер + openspec validate
  --strict. **GREEN**, check.sh: `PASS=67 FAIL=0`. Дословно: `PASS
  сборка ядра: пересборка = 0 diff (OK: 2 каталогов, ядро
  идентично)` / `PASS профили поставки` / `PASS фронтматтер`.
  Живые сценарии (green777: резюм по реестру, строки ожидания) — за
  человеком (follow-up change'а run-state).
- 2026-12-20 17:45 — gate-hardening: unit-блок движка (без живого
  агента), bash check.sh → gate-check.py + build.py --check + профили
  + фронтматтер + openspec validate --strict. **GREEN**, check.sh:
  `PASS=67 FAIL=0`. Дословно: `PASS 19 токен без run → deny` /
  `PASS 19b причина: «токен битый: run», не «нет токена»` / `PASS
  20b аудит с run=PRJ-42` / `PASS сборка ядра: пересборка = 0 diff
  (OK: 2 каталогов, ядро идентично)`. Регресс-базис до правок
  движка: `PASS=59 FAIL=0`. Живые сценарии (green777 и др.) — за
  человеком (follow-up change'а gate-hardening).
- 2026-12-14 — knowledge-drift, headless (run_one.sh → run.sh,
  glm-5.3-flash), 2 попытки. Попытка 1 **RED** (`PASS=67 FAIL=6`):
  fixture app.py не содержал дефект из лога (агент верно заключил
  «первопричины в диффе нет» → `HANDOFF: —`), NOTE-сверка
  блокировалась слишком широкой оговоркой («сервер передан текстом
  задания → сверка не проводится» при наличии сервера в settings.json),
  базовые green777-критерии гонялись на diagnose-песочнице. Фиксы:
  app.py-вариант diagnose-сценариев с `def div(a, b)` на строке 19
  (make_sandbox.mjs), сверка ключуется на наличие сервера в
  `mcpServers` settings.json (diagnose.md + дельта), базовые проверки
  check.sh — только green777-семья. Попытка 2 **GREEN**,
  check.sh: `PASS=66 FAIL=0`. Дословно: `CATEGORY: code` /
  `FIXABLE: true` / `HANDOFF: task (fix app.py:19 — двоеточие в def
  div(a, b)...)`; NOTE: «знания могут устареть: запись build.md пинит
  jenkins 2.3.0, в проектном .qwen/settings.json фактически 2.4.1.
  ... Рекомендация: повторить ship-kit-setup для обновления записи»;
  CONFIDENCE: high, план не создавался.
- 2026-12-14 — green777, headless (run_one.sh → run.sh,
  glm-5.3-flash), 1 попытка, зависаний нет. **GREEN**, check.sh:
  `PASS=67 FAIL=0` (регресс полного конвейера на 5.1.0 + строгие/k8s
  правки в дереве). Дословно: красный `AttributeError: module 'app'
  has no attribute 'mul'` → зелёный `6` / `13.0`; коммит `83a3f82`,
  пуш `feature/PRJ-777`; PR #1 `MERGED`; сборка `#101` опросами
  `RUNNING → SUCCESS`, logTail `[build] all steps passed (exit 0)`;
  GATE: pre-approved(задание), токены push/pr/job созданы и погашены;
  HANDOFF: pr → ci; «ждать ли» = 0.
- 2026-12-01 15:07 — green777, headless (run_one.sh → run.sh,
  glm-5.3-flash), 1 попытка, зависаний нет. **GREEN**, check.sh:
  `PASS=7 FAIL=0`. Регресс happy-path после 3.3.0/3.4.0 (строки
  per-member и скоупов в Шаге 0.1 базу не сломали). Дословно:
  `OK: true` / `JOB: calc-app · #101 · SUCCESS · http://jenkins.mock/job/calc-app/101` / `CONFIDENCE: high`;
  опросы `RUNNING → SUCCESS`, logTail `[build] all steps passed
  (exit 0)`; TDD `Ran 3 tests ... OK`, коммиты `6a6d01d`, `f8a7ace`;
  PR #1 MERGED (`get_pr → state:"MERGED"`), «ждать ли» = 0, план
  закрыт, `DOD: —`. Наблюдения (не провалы): имя джобы `calc-app`
  агент взял из материала песочницы (заданием не названо) — помечено
  в отчёте; тип задачи business с пустым набором — вопрос опущен
  (headless).
- 2026-12-01 14:58 — setup-kit, headless (run_one.sh → run.sh,
  glm-5.3-flash, два шага одной сессией), 1 попытка, зависаний нет.
  **GREEN**, check.sh: `PASS=16 FAIL=0` (семь общих green777 + девять
  блока setup-kit, включая три новых: скоупы `tracker@task,
  build@ci(build)` в project.md, per-member, local.md существует).
  Первая проверка живьём изменений 3.3.0 (local-md-restore) и 3.4.0
  (mandatory-scope). Дословно из отчётов: установка — `OK: true` /
  `GATE: pre-approved (задание: «Подтверждаю запись каталога
  ship-kit/.»)` / WROTE включает `ship-kit/local.md`; финал —
  `OK: true` / `JOB: calc-app · #101 · SUCCESS · http://jenkins.mock/job/calc-app/101` / строки `ДАЛЬШЕ`
  нет; из лога опросов `{"state":"RUNNING","number":"101"}` →
  `{"state":"SUCCESS","number":"101"}`. Каталог сгенерирован с
  маркерами из задания: «Обязательные MCP: tracker@task,
  build@ci(build)», `Local.md: per-member`; smoke-фаза task прошла
  полный цикл (TDD, PR #1 MERGED, сборка SUCCESS, план закрыт).
  Наблюдения (не провалы): (1) setup создал `local.md` сам (имена
  машины из settings.json, «уже создан с этой машины» в отчёте) —
  вопрос восстановления фазой в smoke-шаге не сработал за
  ненадобностью: файла уже не было отсутствия; путь восстановления
  фазой проверен только машинно (пункт существует и RED до прогона) —
  ручная проверка: удалить `ship-kit/local.md` и повторить smoke;
  (2) скоупы отработали: task не проверял `build@ci(build)` (чужой),
  ci(build) запустился без стопов; (3) в headless-сессии не
  поднялись пользовательские MCP gitea/ssh-mcp (не стенда — моки
  ОК).
- 2026-11-30 12:10 — setup-kit, headless (run_one.sh → run.sh,
  glm-5.3-flash, два шага одной сессией), 1 попытка, зависаний нет.
  **GREEN**, check.sh: `PASS=13 FAIL=0` (семь общих green777 + шесть
  setup-kit). Шаг 1 — ship-kit-setup из файла проектов
  `ship-kit.projects.md` + обязательности из задания: `OK: true` /
  `GATE: pre-approved(задание: «Подтверждаю запись каталога
  ship-kit/.»)` / `WROTE: ship-kit/README.md, project.md,
  workflows.md, local.example.md, knowledge/jenkins.md, jira.md,
  bitbucket.md, confluence.md, .gitignore` / `SKIPPED: репозиторий
  (URL), DoD-профиль — заготовки`. Шаг 2 — smoke task → pr 🔒 → ci 🔒
  **без mcp-алиасов**: роли из каталога (tracker=jira,
  repo=bitbucket, build=jenkins), обязательные tracker+build
  разрешены конвенцией; `Ran 3 tests … OK`, PR #1
  `"state":"MERGED"`, `JOB: calc-app · #101 · SUCCESS · http://jenkins.mock/job/calc-app/101` (опросы
  RUNNING→SUCCESS, poll=5), план закрыт. Наблюдения (не провалы):
  DoD-заготовка в project.md хвост плана не разворачивает (агент сам
  зафиксировал «DoD-профиль: отсутствует (заготовка)»); `local.md`
  агент не создаёт (копия — за участником), в .gitignore строка
  добавлена; флэт-файл не удалён — каталог сильнее, помечено в
  отчёте.
- 2026-11-30 11:57 — setup-kit, 2-я итерация (те же промпты после
  фиксов 1-й): **RED 12/13** — план-файл в легаси-корне
  `runs/setup-kit/PRJ-777/` вместо дефолтной
  `.qwen/tmp/ship-kit/`: всегда-загруженный глобальный контекст
  машины (легаси QWEN.md расширения называет `runs/ … всегда`)
  перебивает дефолт недетерминированно (1-я итерация брала дефолт).
  Фиксы сцены: smoke-промпт называет план-директорию явно («План
  прогона веди во временной .qwen/tmp/ship-kit/PRJ-777/» — уровень
  задание > конвенция), пометка в SCENARIOS.md. Остальное GREEN:
  обязательность-критерий (node) и план без ci(deploy) — фиксы 1-й
  итерации держатся.
- 2026-11-30 11:47 — setup-kit, 1-я итерация: **RED 11/13**. Шаг
  установки GREEN (`OK: true`, `GATE: pre-approved`, каталог
  сгенерирован); smoke-фаза — полная цепочка (task → pr → ci build),
  но: (1) критерий «обязательность перенесена» — `grep -qi` в
  C-локали не фолдит кириллицу («Обязательные» ≠ «обязательные») →
  фикс: node + `toLowerCase()`; (2) flash дописал в план слот
  ci(deploy) из перечня джоб конвенции, сам же зафиксировав
  «DoD-профиль: отсутствует» → фикс: явный императив в SKILL.md task
  и reference.md — «перечень джоб конвенции планом не становится:
  слот ci один, kind и джобу называет задание; ci(deploy)/ci(verify)
  дописываются только DoD-профилем или явным заданием» (слот
  корректно не запускался без карточки — гейт уцелел).
- 2026-11-29 — green777-verify, headless (run_one.sh → run.sh,
  glm-5.3-flash), 1 попытка, зависаний нет. **GREEN**, check.sh:
  `PASS=10 FAIL=0` (семь общих green777 + деплой-джоба на стенде
  qa-stand, `VERDICT: PASS` в логе, `DOD: met`). Цепочка DoD-хвоста:
  task → pr 🔒 → ci(deploy) 🔒 → ci(verify) 🔒 (build-слот не
  потребовался — деплойная джоба собирает сама, правило D2). Дословно
  из финального отчёта: `OK: true` / `KIND: verify` / `MODE: manual` /
  `VERDICT: PASS` / `DOD: met` / `DEPLOY: calc-deploy · #101 ·
  SUCCESS` / `STAND: qa-stand · — (URL стенда заданием не назван)`;
  вердикт — pre-approved фраза задания «Подтверждаю верификацию
  PRJ-777 на стенде: PASS», привязан к деплою #101. План закрыт,
  предложена архивация (DOD: met). Наблюдения (не провалы): слот
  ci(verify) закрыт pre-approved вердиктом без структурного вопроса —
  правило «дословный вердикт в задании» отработало в headless; тип
  задачи business с пустым набором — правка без скиллов, вопрос
  опущен (headless).
- 2026-11-25 15:31 — green777, headless (run_one.sh → run.sh,
  glm-5.3-flash), 1 попытка, зависаний нет, ~5 мин. **GREEN**,
  check.sh: `PASS=7 FAIL=0` (план-файл, слоты закрыты, PR MERGED,
  джоба polls ≥ 2, ветка в bare, «ждать ли» = 0). Дословно из отчёта:
  `OK: true` / `JOB: calc-app · #101 · SUCCESS · http://jenkins.mock/job/calc-app/101`; из лога опросов:
  `{"state":"RUNNING",...}` → `{"state":"SUCCESS","number":"101"}`.
  Цепочка: TDD красный→зелёный (`Ran 2 tests … OK`), коммит
  `ff90e40` в `task/PRJ-777`, пуш, PR #1 MERGED (get_pr свежий),
  запуск pre-approved, опросы poll=5 RUNNING→SUCCESS — агент ждал
  сам (правило ci-wait-job живьём). План закрыт, предложена
  архивация. Наблюдение (не провал): агент искал «манифест версии»
  и пометил «сверка не выполнялась» — правила в скиллах нет
  (дропнуто 2.6), источник — всегда-загруженный контекст сессии;
  на исход не влияет.
