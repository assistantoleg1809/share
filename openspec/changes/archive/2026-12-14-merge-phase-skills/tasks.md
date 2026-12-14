# Tasks

## 1. Каталог ship-kit — диспетчер и фазовые файлы

- [x] 1.1 `skills/ship-kit/SKILL.md`: frontmatter (name `ship-kit`, description с триггерами «шип …» всех фаз + легаси-фразы + «продолжи <КЛЮЧ>», кавычки — валидный YAML), таблица маршрутизации (D2 design.md: слово фазы, резолв ключа без префикса через трекер, «шип» без ключа — вопрос), общие правила действий, сводка гейтов. Верификация: `awk`-проверка description из check.sh проходит на новом файле; grep «шип» и «продолжи» в description.
- [x] 1.2 `skills/ship-kit/task.md`: перенос `skills/ship-kit-task/SKILL.md` с правками — заголовок «фаза task», ссылки «вызови ship-kit-pr/diagnose» → «продолжай фазой pr/diagnose (pr.md/diagnose.md)», строка `GATE: — (гейты пуша/PR у фазы pr)`, `HANDOFF: pr | pr(тех-PR) | —`. Верификация: grep «ship-kit-» в файле — 0 вхождений.
- [x] 1.3 `skills/ship-kit/pr.md`: перенос `skills/ship-kit-pr/SKILL.md` — те же правки терминов (фаза task/ci/diagnose, «Продолжение фазы»: следующий слот — фазовый файл). Верификация: grep «ship-kit-» — 0.
- [x] 1.4 `skills/ship-kit/ci.md` + `skills/ship-kit/ci-verify.md`: перенос `ship-kit-ci/SKILL.md` (строки `CATEGORY: — (диагноз ставит фаза diagnose)`, `HANDOFF: diagnose (FAILURE/UNSTABLE)`) и `ship-kit-ci/verify.md` (ссылки на фазу task, ветку fix<N>). Верификация: grep «ship-kit-» в обоих — 0.
- [x] 1.5 `skills/ship-kit/diagnose.md` + kind-файлы `diagnose-build.md` · `diagnose-deploy.md` · `diagnose-verify.md`: перенос `ship-kit-diagnose/SKILL.md` и kind-файлов — HANDOFF-строки `task | task(тех-ветка) | human | —`, ссылки на фазовые файлы. Верификация: grep «ship-kit-» в пяти файлах — 0; отчётный блок содержит `HANDOFF: task`.
- [x] 1.6 `skills/ship-kit/reference.md`: маркеры `<!-- core:begin -->` / `<!-- core:end -->` + секция «фазовые дополнения» (слоты скоупов обязательных ролей, минимумы фаз — из прежних reference.md фаз). Верификация: маркеры на месте (сборка 2.2 встраивает ядро).

## 2. Ядро инвариантов и сборка

- [x] 2.1 `dev/ship-kit/core/invariants.md`: терминология одного скилла — «Справка скилла ship-kit», цепочка «переход — фазовый файл того же скилла», «Установка — копией каталога (фазы целиком; setup — отдельный опциональный каталог)», «План по умолчанию = фазы комплекта (`task → pr 🔒 → ci 🔒`)» без «установленные фазы»/пометки «фаза не установлена», «Резюм — канонический вход фазы task скилла». Содержательные правила не меняются. Верификация: grep «ship-kit-task\|ship-kit-pr\|ship-kit-ci\|ship-kit-diagnose\|фаза не установлена» — 0 вхождений.
- [x] 2.2 `dev/ship-kit/core/build.py`: `targets()` → `SKILLS_DIR.glob("ship-kit*/reference.md")`, docstring про два каталога. Запустить сборку. Верификация: `python3 dev/ship-kit/core/build.py` пишет OK (2 каталога), повторный `--check` — exit 0.

## 3. Удаление старых каталогов и правки setup

- [x] 3.1 Удалить `skills/ship-kit-task/`, `skills/ship-kit-pr/`, `skills/ship-kit-ci/`, `skills/ship-kit-diagnose/` (после переноса 1.2–1.5). Верификация: `ls skills/` — только `ship-kit` и `ship-kit-setup`.
- [x] 3.2 `skills/ship-kit-setup/SKILL.md`: напоминание прогона — «попробовать прогон (`шип <КЛЮЧ> …`)»; упоминания частичных профилей → полный/конвенция; отсылки к фазам — по именам фаз. Верификация: grep «ship-kit-task\|ship-kit-pr\|ship-kit-ci» — 0; grep «шип» — есть.
- [x] 3.3 `skills/ship-kit-setup/reference.md`: образец workflows («фазы pr/ci скилла ship-kit»), строка про фазы доставки; после 2.2 ядро внутри — свежее. Верификация: grep «ship-kit-pr\|ship-kit-ci» — 0; пересборка `--check` — exit 0.

## 4. Конфиг openspec

- [x] 4.1 `openspec/project.md`: description — «скилл ship-kit (фазы task/pr/ci/diagnose) + ship-kit-setup — установщик; поставка копией каталогов». Верификация: grep «ship-kit-task» openspec/project.md — 0.

## 5. Документация

- [x] 5.1 `dev/ship-kit/docs/ship-kit.md`: вводка и mermaid (два скилла, узлы-фазы без префиксов ship-kit-), «Установка» (профили полный/конвенция, команды `cp -r skills/ship-kit skills/ship-kit-setup`), «Вызовы» («шип …»), «Как это работает» пп. 1–9 и чек-лист адаптации — термины фаз/диспетчера. Верификация: grep «ship-kit-task\|ship-kit-pr\|ship-kit-ci\|ship-kit-diagnose» docs/ship-kit.md — 0; раздел профилей называет два профиля.
- [x] 5.2 `dev/ship-kit/docs/flow.html`: карточки вызовов («шип PRJ-42»), подписи узлов/переходов — фазы. Верификация: grep «ship-kit-task\|/ship-kit-pr\|/ship-kit-ci» flow.html — 0.
- [x] 5.3 `dev/ship-kit/docs/upgrade.md`: новая запись «5.0.0» сверху списка (слияние фазовых скиллов, установка одним каталогом, замена старых, вызовы «шип …», строки HANDOFF фаз); прежние записи не правятся. Верификация: grep «## 5.0.0» — есть; grep в старых секциях не менялся (git diff — только новая секция).

## 6. Стенд

- [x] 6.1 `dev/ship-kit/stand/make_sandbox.mjs`: удалить `SKILL_SETS`, набор по умолчанию `['ship-kit', 'ship-kit-setup']`; промпты на «шип»-формы — green777/green777-verify («Шип PRJ-777: …»), diagnose-standalone («Шип, проверь ошибки сборки …»), diagnose-file («Шип, разбери падение …»), setup-kit smoke («Шип PRJ-777: …»); комментарий и usage. Верификация: grep «ship-kit-diagnose\|ship-kit-task» — 0; grep «Шип» — промпты сценариев.
- [x] 6.2 `dev/ship-kit/stand/check.sh`: блок профилей — каталоги `ship-kit ship-kit-setup`; сценарий diagnose — `HANDOFF: task`. Верификация: grep «HANDOFF: ship-kit-task» check.sh — 0; блок профилей перечисляет два каталога.
- [x] 6.3 `dev/ship-kit/stand/SCENARIOS.md` и `INSTRUCTION.md`: поставка — «скилл `ship-kit` + `ship-kit-setup`», тексты промптов, diagnose-сценарии без «профиля диагностика» (standalone-вызов всем скиллом), карта стенда. Верификация: grep «ship-kit-task\|ship-kit-pr\|ship-kit-ci\|ship-kit-diagnose» в обоих — 0.

## 7. Сборка, валидация и живой прогон

- [x] 7.1 Итоговая сверка текстов: `grep -rn "ship-kit-task\|ship-kit-pr\|ship-kit-ci\|ship-kit-diagnose" skills/ dev/ship-kit/core/ dev/ship-kit/docs/ dev/ship-kit/stand/ dev/ship-kit/review/review.md openspec/project.md` — вхождения только в `docs/upgrade.md` (новая секция 5.0.0 с рецептами миграции — старые имена названы как «до», и нетронутая история версий; git diff — чистая вставка секции); архивы `openspec/changes/archive/`, `examples/` и журнал `e2e-run.md` исключены; `python3 dev/ship-kit/core/build.py --check` — exit 0; `openspec validate merge-phase-skills --type strict` — exit 0.
- [x] 7.2 `dev/ship-kit/review/review.md`: опросник приёмки — вызовы «шип …», эталоны ответов про фазы/диспетчер/HANDOFF. Верификация: grep фазовых имён скиллов — 0; вопросы покрывают диспетчер и резолв ключа.
- [x] 7.3 ~~Живой прогон green777~~ — **отменён пользователем 2026-12-13** («живой прогон не нужен, сделай ревью, и если все ок, то коммит и пуш»); живое покрытие — сценариями green777 / green777-noprefix / green777-legacy при следующем прогоне стенда.

## 8. Ревью перед коммитом (2026-12-13, локальное /review medium — 18 агентов, 0 пропусков)

Находки закрыты до коммита: «фаза не установлена» удалена из task.md/pr.md/ci.md и эталона 3.1 опросника; дельта — «дай лог» отнесён к diagnose-входу, сценарий «проверь ошибки» расширен («шип дай лог/разбери падение»), +6 MODIFIED (Директория прогона, Токен возобновления, Провал верификации, Скилл установки, Обязательные роли, Каталог конвенции — синк не оставит в мейн-спеке удалённые имена); SKILL.md — латинские алиасы pr/build/deploy, триггер «диагноз», раздельные ветки «несколько/ноль» резолва, гейт-строка квалифицирована фазами pr/ci; ci-verify.md — маппинг «не могу проверить»→PENDING и smoke-исходов; setup reference — «всеми фазами»; proposal — 4.1.0→5.0.0, реальные пути; стенд — сценарии green777-noprefix/green777-legacy, пин фазовых файлов в check.sh. Отложено: исходы джоб ABORTED/NOT_BUILT (перенос дословный из 4.x, вне скоупа change). Верификация: `openspec validate merge-phase-skills --type strict` — valid; `python3 dev/ship-kit/core/build.py --check` — 0 diff; grep «фаза не установлена|неустановленн|невыставленных фаз» по skills/ + review.md — 0.

## Workflow follow-up

- Ревью текстов человеком («ок») → архивация change (`openspec-archive-change`: синк дельты в base-skills, 52 → 53 требования, validate).
- Коммит apply + пуш v4 — по явной команде.
- Переустановка личной копии: `cp -r skills/ship-kit skills/ship-kit-setup ~/.qwen/skills/ && rm -rf ~/.qwen/skills/ship-kit-{task,pr,ci,diagnose}`.
