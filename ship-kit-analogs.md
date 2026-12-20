# Аналоги ship-kit: каталог решений класса «тикет → прод»

Составлено 2026-12-20. Статусы и числа сняты живьём: страницы GitHub (HTML + atom-фиды), shields.io-бейджи, доки из raw.githubusercontent main, HN Algolia; api.github.com в этот день упёрся в 403-лимит, поэтому часть звёзд взята с HTML-страниц. Сниппет-факты и непроверенное помечены явно (см. «Не проверено» в конце).

ship-kit в этом документе — скилл Qwen Code: тикет трекера (Jira) → спека → TDD-реализация → PR по человеко-гейту 🔒 (карточка с закрытыми опциями + токен, валидация хуком) → джобы Jenkins build/deploy → верификация стенда → диагноз падения (read-only) → слот фикса → резюм по план-файлу со слотами. Работает внутри CLI-агента, без сервисной обвязки.

## Главный вывод

- Класс «тикет → PR» — мейнстрим 2026: облачные боты (Copilot, Codex, Devin, Factory, Cursor), GitHub-экшены, self-host платформы (Optio, Cowork).
- **Весь конвейер ship-kit не закрывает никто**: Jenkins-джобы как оркестрируемая фаза, верификация стенда и diagnose-слот не встречаются ни в одном найденном решении — все либо GitHub Actions-centric, либо останавливаются на PR.
- Жёсткий план-апрув до кода — только у [run-gemini-cli](https://github.com/google-github-actions/run-gemini-cli) (`/approve`) и у умирающего Google Jules.
- Токен-валидация гейтов ship-kit (канон-строка + хук) строже всех найденных механик подтверждения; ближайший по строгости — security-hardening #541 у run-gemini-cli.

## 1. Облачные боты «тикет → реализация → PR»

| Решение | Ссылка | Ключевое vs ship-kit | Статус (20.12.2026) |
|---|---|---|---|
| GitHub Copilot coding agent | https://docs.github.com/copilot/concepts/agents/coding-agent/about-coding-agent | assign issue → PR, гоняет GHA, сам чинит только упавшие чеки; гейтов кроме PR-ревью нет | жив |
| OpenAI Codex cloud | https://developers.openai.com/codex/cloud | Linear нативно (assign/@Codex/triage), Slack; мониторинг CI + review-агент | жив (CLI [openai/codex](https://github.com/openai/codex) 139k★ Apache-2.0) |
| Devin (Cognition) | https://devin.ai | **Jira Cloud нативно** (Enterprise), Linear; диагноз check-run'ов; self-host «Outposts» | жив — ближайший по Jira |
| Factory (droids) | https://factory.ai | «Ticket to PR»: Jira+Linear, поллинг 15 мин, исполнение прямо в GHA | жив |
| Cursor background agents | https://cursor.com/docs/cloud/background-agents | Slack/Linear/GitHub-триггеры, self-host workers (GA 25.03.2026), автофикс CI | жив (брендинг «Grok Build» — snippet-based) |
| Atlassian Rovo Dev | https://www.atlassian.com/software/rovo | Jira нативно | **standalone EOL, вливается в «Jira.dev»** |
| Codegen | https://www.codegen.com | Slack/Linear/Jira/ClickUp, автофиксер checks (3 ретрая) | полужив |
| Choji | https://choji.ai | Slack-тред как тикет → PR со статусом в тред | жив, SaaS |
| Google Jules | https://jules.google | был план-апрув | **умирает: read-only с 11.11.2026, wind down 31.12.2026, наработки → Antigravity** |

## 2. CI/GitHub-Action агенты (self-run, свой ключ)

| Решение | Ссылка | ★ / коммит | Ключевое |
|---|---|---|---|
| claude-code-action | [anthropics/claude-code-action](https://github.com/anthropics/claude-code-action) | 10.4k / 18.12 | @claude в issue/PR, читает логи GHA для фикса; PR сам не открывает; MIT |
| **run-gemini-cli** | [google-github-actions/run-gemini-cli](https://github.com/google-github-actions/run-gemini-cli) | 2.2k / 18.12 | **единственный с план-апрувом (`/approve`) до кода**; Apache-2.0 |
| codex-action | [openai/codex-action](https://github.com/openai/codex) (@v1) | — | поверх Codex CLI |
| **qwen-code-action** | [QwenLM/qwen-code-action](https://github.com/QwenLM/qwen-code-action) | 44 / 26.11 | **родной экшен для Qwen Code** (`@qwencoder`), порт run-gemini-cli; инпуты OpenAI-совместимые (base_url/model — любой бэкенд, вкл. NanoGPT) |
| PR-Agent (Qodo) | [qodo-ai/pr-agent](https://github.com/qodo-ai/pr-agent) | 17.2k / 19.12 | только ревью/описания — вне класса issue→реализация; MIT |
| Sweep | [sweepai/sweep](https://github.com/sweepai/sweep) | 7.7k, пуш 09.2025 | **закрыт** (issue→PR-продукт закрыт, пивот в JetBrains-плагин) |

## 3. Self-host оркестраторы (open source)

| Решение | Ссылка | ★ / коммит | Ключевое |
|---|---|---|---|
| **Optio** | [jonwiggins/optio](https://github.com/jonwiggins/optio) | MIT, v0.29.x, релизы каждые 1–3 дня | **ближе всех к циклу ship-kit**: платформа «issue→PR» с worktree, слежением CI, резюмом по фидбеку, авто-мержем, триггерами PagerDuty/Datadog/Sentry/failed-CI (подробнее — §5.1) |
| Cowork | [slashman413/cowork](https://github.com/slashman413/cowork) | HN 28.11.2026 | self-host «task queue + orchestration server for AI coding agents»; звёзды не сняты |
| OpenHands | [OpenHands/OpenHands](https://github.com/OpenHands/OpenHands) | 95.9k / 20.12 | org переехала (All-Hands-AI→OpenHands); issue→PR-автоматизации, ACP-агенты; MIT |
| ruflo (экс-claude-flow) | [ruvnet/ruflo](https://github.com/ruvnet/ruflo) | 84.8k / 14.12 | редирект ruvnet/claude-flow подтверждён; swarm-оркестратор, watchers «жди CI»; MIT |
| mini-swe-agent | [SWE-agent/mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent) | 10.7k / 18.12 | минимальный харнесс запуска агента (~100 строк), не оркестратор; MIT |
| Backlog.md | [MrLesk/Backlog.md](https://github.com/MrLesk/Backlog.md) | 7.8k / 19.12 | тикеты как .md-файлы в репо, агент-агностик CLI/MCP; MIT |
| agent-os (saadnvd1) | [saadnvd1/agent-os](https://github.com/saadnvd1/agent-os) | 18 / 11.12 | микропроект «агенты с телефона»; MIT |
| claude-task-master | [eyaltoledano/claude-task-master](https://github.com/eyaltoledano/claude-task-master) | 28.6k, коммит 23.04.2026 | **застыл ~8 мес** (автор ушёл в коммерческий Hamster) |
| vibe-kanban | [BloopAI/vibe-kanban](https://github.com/BloopAI/vibe-kanban) | 29k | sunsetting подтверждён в README (с сентября 2026) |
| container-use | [dagger/container-use](https://github.com/dagger/container-use) | — | **badge archived** |
| claude-squad | [smtg-ai/claude-squad](https://github.com/smtg-ai/claude-squad) | — | переехал smtg-0→smtg-ai |
| goose | [aaif-goose/goose](https://github.com/aaif-goose/goose) | — | бренд теперь «oi-kit and goose»; recipes/Scheduler (агент, не оркестратор) |
| Nightshift | — | — | **не найден**: GitHub-поиск даёт 0 репо (возможно, снят) |

### Судьбы с октября 2026 (дельты)

- Закрылись/архив: container-use, Sweep (продукт), Jules (wind down 31.12.2026), Rovo Dev standalone.
- Переименования/переезды: claude-flow→**ruflo**, claude-squad→**smtg-ai**, OpenHands org→**OpenHands**, goose→«**oi-kit and goose**».
- Застыли: task-master (23.04.2026), buildermethods/agent-os (07.10.2026).
- Новые с октября: Cowork (HN 28.11.2026), Optio (обрел популярность, HN 25.03.2026), ApolloOffice, Choji, Agent Smith.

Свежие issue→PR-боты 2026 вне таблиц: [Silvertree2010/ApolloOffice](https://github.com/Silvertree2010/ApolloOffice) (Rust-бинарник, AGPL, цикл reproduce→фикс+регресс-тест→PR — TDD как у ship-kit), [jonwiggins/optio](https://github.com/jonwiggins/optio) (см. §5.1), Choji (SaaS), Agent Smith (https://codingsoul.org — ранний).

## 4. Спека/workflow-фреймворки внутри CLI-агентов

| Решение | Ссылка | ★ / коммит | Ключевое |
|---|---|---|---|
| **spec-kit** | [github/spec-kit](https://github.com/github/spec-kit) | 156k / 17.12 (v1.5.1) | **самый близкий по механике пауз/гейтов**: YAML-workflows, шаги gate/slot/if/switch/while/fan-out, pause→resume, оверлеи, qwen-интеграция; нет трекера/PR/CI (подробнее — §5.2); MIT |
| OpenSpec | [Fission-AI/OpenSpec](https://github.com/Fission-AI/OpenSpec) | 77k / 19.12 | proposal→apply→archive, дельта-спеки; **движка гейтов нет** (pause/resume=0 в README); MIT |
| BMAD-METHOD | [bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) | 57k / 13.12 | фазы анализ→PRD→архитектура→dev→QA, оркестратор BMad Loop; **Qwen официально**; лицензия кастомная (GitHub не распознал) |
| superpowers | [obra/superpowers](https://github.com/obra/superpowers) | 341k / 12.12 (v7.1.0) | скиллы brainstorm→plan→TDD→verify→review; реализационная половина ship-kit без тикетов/CI; Qwen-установка есть; MIT |
| Agent OS | [buildermethods/agent-os](https://github.com/buildermethods/agent-os) | 5.7k, коммит 07.10 | застыл 2,5 мес; слэш-команды mission/context/specs/plan/tasks; MIT |
| aidlc-workflows | [awslabs/aidlc-workflows](https://github.com/awslabs/aidlc-workflows) | 6.6k / 20.12 | AWS AI-DLC: **гейты после стадий + резюм** — концептуально родственный; MIT-0 |
| **spec-kitty** | [open-kitty/spec-kitty](https://github.com/open-kitty/spec-kitty) | 1.8k / 20.12 | «specs, plans, work packages, **reviews and merge decisions**» — ближайший по фазам, молодой; MIT |
| spectra-app | [kaochenlong/spectra-app](https://github.com/kaochenlong/spectra-app) | 782 / 18.12 | SDD desktop+CLI+skills для Codex/Claude/Cursor (Qwen не упомянут) |
| Kiro | https://kiro.dev | — | жив; Free 50 кредитов → Power $200; spec mode requirements→design→tasks (IDE+сервис, не Qwen) |
| Tessl | https://tessl.io | — | пивот в «Software Factory» (Registry скиллов, versioned context) |
| thinkrail | [JetBrains/thinkrail](https://github.com/JetBrains/thinkrail) | 8.6k / 18.12 | агентская IDE, не CLI-фреймворк; Apache-2.0 |
| ralph-wiggum | [anthropics/ralph-wiggum](https://github.com/anthropics/ralph-wiggum) | — | **404**; переименование в ralph-loop — snippet-based, не проверено |

## 5. Deep-dive трёх ближайших (доки main, прочитаны 20.12.2026)

### 5.1 Optio — [jonwiggins/optio](https://github.com/jonwiggins/optio)

«CI/CD, где билд-шаг — AI-агент» (из их AGENTS.md). Платформа, не скилл: Fastify 5 + Next.js 15 + Postgres/Drizzle + Redis/BullMQ + **K8s pod-per-repo** (внутри пода — git worktree); Helm-чарт, локально K8s-in-Docker (`setup-local.sh`, web :30310, API :30400); iOS/Android-клиенты.

- **Триггеры (15 типов, одна таблица `workflow_triggers`)**: `ticket` (GitHub/GitLab/Linear/**Jira**/Notion), события github/gitlab/slack/pagerduty/sentry/alertmanager/datadog/**jenkins**, cron, webhook, агент-агент. Комментарий-команда `/optio retry` через фильтр `bodyMatches`; `ignoreLogins` — агент не будит сам себя.
- **Рантаймы**: claude-code, codex, copilot, gemini, cursor, opencode, pi, openclaw, shell — **Qwen Code в списке нет**. Запуск headless-CLI в поде (stream-json Claude Code, `exec --json` Codex).
- **Жизненный цикл**: `pending→queued→provisioning→running→pr_opened→completed` (+needs_attention/failed/cancelled). Спеки как артефакта нет (промпт-шаблоны с `{{params}}`), TDD-требований нет. Агент останавливается после открытия PR.
- **CI**: watcher чеков (панель, поллинг 30с) — **следит, но не исполняет**: Jenkins только триггер события, деплой не оркестрируется. Падение → auto-resume (cap `OPTIO_MAX_AUTO_RESUMES` + бюджеты).
- **Авто-мерж**: по passing checks (grace 60с), re-read перед мержем, draft/requested changes/cautious блокируют; обязательный human approval к мержу.
- **Резюм**: follow-up в чат сессии = новый supervised turn в том же checkout; кнопки «Fix/Address with agent» из PR-инбокса; комментарии `/optio …` из гит-платформы.
- **Гейты**: гейта «до PR» нет — waits-for-me, cautious mode + draft, approval к мержу, колонка «Needs you» на борде (вкладка UI «Plan approval» упоминается, механика не раскрыта — не проверено).
- **Config-as-code**: YAML (`apiVersion: optio/v1`, kinds Work/Prompt/Repo/McpServer/Skill/Connection), `optio apply/export/schema`; `then: exits|until-merged|waits-for-messages`.
- **Git**: GitHub/GitLab/self-hosted GitLab/CodeCommit — **Gitea не заявлена**.

### 5.2 spec-kit workflows — [github/spec-kit](https://github.com/github/spec-kit)

Декларативный YAML-движок прогонов (`specify workflow run/resume/status --json`).

- **Шаги**: command/prompt/shell (**без песочницы** — права пользователя; только `env`/`timeout`)/github (**только add-label через gh**, явно «не постит комментарии, не чекаутит PR»)/init/**slot**/**gate**/if/switch/while/do-while/fan-out/fan-in/вызов workflow (глубина ≤16, ромбы можно).
- **Gate**: пауза → TTY-промпт **или** headless: `specify workflow resume <run_id> --input <verdict_input>=approve`; `on_reject: abort/skip/retry`. Вердикт — строка CLI-флага: **ни токена, ни хук-валидации, ни закрытых опций**.
- **Резюм — сильнейший в классе**: чекпоинт каждого вхождения шага на диск до/после исполнения; resume реиграет завершённое без переисполнения; стейт в `.specify/workflows/runs/<id>/` (state.json + log.jsonl); `status --json` отдаёт активный гейт (step_id, options, scope_path).
- **Слот ≠ слот ship-kit**: статический якорь для replace-оверлея (автор заполняет до запуска), не динамический пункт плана прогона.
- **Оверлеи**: `.specify/workflows/overlays/<id>/*.yml`, операции insert_after/insert_before/replace/remove по id шага, lower priority wins; снос гейта = replace на command → автономный SDD штатно.
- **Built-in**: `speckit` = specify→gate review-spec→plan→gate review-plan→tasks→implement (**конец — implement, не PR**); bundle `bugfix` = assess→gate review-assessment→fix→test (структурно ближе всего к diagnose→fix ship-kit); bundle `assess`.
- **Qwen-интеграция**: `specify init --integration qwen` → `.qwen/commands/` (нотация `/speckit.specify`), runtime events в `.qwen/settings.json`, command/prompt-шаги гоняются headless `qwen -p` (+`--model`, `--output-format json`).
- **Нет**: трекер (Jira/Gitea), создание PR, CI-джобы, верификация стенда, диагноз, токен-гейты, песочница shell.

### 5.3 run-gemini-cli — [google-github-actions/run-gemini-cli](https://github.com/google-github-actions/run-gemini-cli) + порт [QwenLM/qwen-code-action](https://github.com/QwenLM/qwen-code-action)

GitHub Action + диспетчер `gemini-dispatch` (роутит `/review`, `/triage`, свободный инвок по комментариям; триггеры: issue opened/reopened, issue_comment, PR opened, PR review/review_comment).

- **План-апрув — единственный в классе**: план = комментарий бота («AI Assistant: Plan of Action»); апрув = **`/approve <comment-id>`** — голый `/approve` отклоняется.
- **Верификация детерминированная** (#541, 19.11.2026): автор плана = бот (`EXPECTED_PLAN_AUTHOR`), апрувер OWNER/MEMBER/COLLABORATOR, план не отредактирован (immutability), таймштамп апрува позже плана, fetch комментария + проверка `issue_url`; результат в `.gemini/approved_plan.json`; **fail-closed** — агент не стартует при любой неудаче. 22 security-теста.
- **После апрува**: feature branch → commits → PR. MCP github-server в Docker (`ghcr.io/github/github-mcp-server`) с жёстким `includeTools` — push_files/delete_file/fork убраны; `GEMINI_CLI_TRUST_WORKSPACE=true`, trust-guidance делит данные на trusted/untrusted.
- **Замена модели**: только семейство Gemini (AI Studio/Vertex/Code Assist); сам CLI не заменяется.
- **qwen-code-action = прямой порт**, но: релиз v0.1.1 (2025-12-05, старый), MCP v0.18.0, `includeTools` шире (**push_files/delete_file/fork остались**), **hardening #541 не перенесён**, свой формат апрува (`@qwencoder plan#123 approved`) и после апрува push в ветку вместо PR; инпуты OpenAI-совместимые (`openai_base_url`/`openai_model` — любой бэкенд).
- **Чего нет**: трекеры кроме GitHub Issues, Jenkins/внешние CI-джобы, верификация стенда, резюм многошагового прогона (стейт живёт в комментариях и approved_plan.json); отдельной роли «следить за чеками PR и чинить» в прочитанном main не видно (внутренний `gemini-issue-fixer` — агент-чинитель issues, approval-шаг туда только анонсирован; хвост отчёта агента оборвался — реконструкция из прочитанных фрагментов).

## 6. Фазы ship-kit vs три ближайших

| Фаза ship-kit | Optio | spec-kit workflows | run-gemini-cli (+qwen-порт) |
|---|---|---|---|
| Тикеты трекера | ✅ шире (15 триггеров, Jira) | ❌ (вход — текст) | ⚠️ только GitHub Issues |
| Спека | ❌ (промпт-шаблоны) | ✅ specify+gate | ✅ план-комментарий + /approve |
| Реализация + TDD | ⚠️ агент в worktree, TDD нет | ⚠️ implement (TDD внутри команды) | ⚠️ обычное исполнение |
| PR-доставка | ✅ до pr_opened | ❌ | ✅ branch→PR |
| Замечания ревью | ✅ auto-resume + кнопки | ❌ | ✅ review-триггеры |
| CI build+deploy (Jenkins) | ⚠️ только watcher/триггер | ❌ | ❌ |
| Верификация стенда | ❌ (roadmap) | ❌ | ❌ |
| Диагноз падения | ⚠️ auto-resume, нет роли | ⚠️ примитивы if/exit_code | ⚠️ issue-fixer внутренний |
| Фикс | ✅ resume/новая задача | ⚠️ while/повтор | ⚠️ новый инвок |
| Резюм | ⚠️ тот же checkout | ✅✅ чекпоинты+replay | ❌ (стейт в комментариях/файле) |
| Человеко-гейты | ⚠️ waits-for-me/draft/approval к мержу | ✅ gate, но вердикт=строка флага | ✅✅ /approve с id+автором+immutability |
| Git-платформа | GitHub/GitLab/CodeCommit, **Gitea нет** | агностик (но gh-шаг = GitHub) | GitHub-only |

## 7. Выводы для ship-kit

1. **Ниша подтверждена**: Jenkins-джобы как оркестрируемая фаза, верификация стенда и diagnose-слот не делает никто — в связке с каталогом Jenkins MCP (`jenkins-mcp-servers.md`) это уникальное ядро ship-kit.
2. **Гейт ship-kit сильнее чужих**: токен+хук+закрытые опции жёстче строки-вердикта spec-kit; ближайший по строгости — #541 run-gemini (привязка апрува к id/автору/immutability — та же идея, что канон-строка ship-kit-gate).
3. **Что подсмотреть**: чекпоинт-модель резюме spec-kit (реигра завершённых шагов) — эталон для сравнения с план-файлом; колонка «Needs you» Optio ≈ квитанции гейтов (ship-kit 5.7.0); `ignoreLogins` Optio — защита от самовозбуждения в цикле правка→проверка; fail-closed-принцип #541 — валидация подтверждения до выполнения действия.
4. **Осторожно с qwen-code-action**: порт дырявее оригинала (нет #541, разрешены push_files/delete_file/fork, релиз годовалый) — если понадобится Actions-пайплайн для Qwen, учитывать gaps.

## 8. Не проверено

- Звёзды/лицензия Cowork; брендинг «Grok Build» у Cursor (snippet-based); rename ralph-wiggum→ralph-loop (snippet-based); точная лицензия BMAD (GitHub не распознал); глубина spec-механики Kiro (взята одной строкой с pricing/главной); судьба Nightshift (0 результатов поиска); механика вкладки «Plan approval» в Optio; хвост deep-dive run-gemini-cli (реконструирован из прочитанных фрагментов).
- Метод-замечание: unauth GitHub API в этот день отдавал 403 (часовой лимит) — звёзды/даты сняты с HTML-страниц, atom-фидов и shields.io; это эквивалентные источники, но число звёзд может расходиться на часы между замерами.
