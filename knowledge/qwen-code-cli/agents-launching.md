---
тема: агенты Qwen Code CLI — способы запуска
серверы: qwen-code (CLI), qwen serve (daemon), qwen-code-action (GitHub)
версии: Qwen Code 0.32.0 (Qwen Code Desktop runtime), доки-бандл Desktop от 2026-12
дата проверки: 2026-12-27
источники:
  - qc-helper docs/features/sub-agents.md
  - qc-helper docs/features/headless.md
  - qc-helper docs/qwen-serve-sessions.md, qwen-serve.md
  - qc-helper docs/features/scheduled-tasks.md
  - qc-helper docs/integration-github-action.md
  - qc-helper docs/features/arena.md, multi-agent-coordination.md
  - qc-helper docs/workflow-mode.md, workflow-intent.md
---

# Как запустить агентов Qwen Code CLI

## 0. Сводка способов

| Способ | Что запускает | Где |
| --- | --- | --- |
| Делегация Agent-инструментом | named-субагент, fork, внешнего исполнителя | внутри сессии |
| `/agents create` · `/agents manage` | создание/просмотр определений | интерактивно |
| `qwen -p` (headless) | одноразовый прогон со своими субагентами | скрипт/CI |
| `qwen --input-format stream-json` | многопоточный протокол (SDK) | интеграции |
| `qwen serve` + REST/ACP | daemon-сессии, sub-sessions, Web Shell | сервер/клиент |
| `/loop`, cron-инструменты | повторы и одноразовые напоминания | в сессии/канале |
| `qwen-code-action` | агент в GitHub Issues/PR | CI |
| IDE (VS Code, JetBrains, Zed) | сессия через ACP | IDE |
| `/arena` | 2–5 конкурирующих агентов | интерактивно |
| `/coordinate` | команда агентов (Agent Team) | интерактивно |

## 1. Делегация из главного агента (Agent tool)

- **Автоматическая делегация**: главный агент сам выбирает субагента по
  совпадению задачи с его `description`; слова «use PROACTIVELY»,
  «MUST BE USED» в description усиливают проактивность.
- **Явный вызов**: назвать агента в запросе («Let the testing-expert
  Subagents create unit tests…»).
- Ключевые аргументы вызова: `subagent_type` (имя агента | `fork`), `model`
  (модель или грейд), `run_in_background`, `working_dir` (зарегистрированный
  git-worktree текущего репо), `isolation: "worktree"`, `fork_turns`,
  `fork_tools`, `fork_profile`.
- Приоритет режима исполнения: явный `run_in_background` > `background` из
  определения агента > настройка `agents.defaultBackground`. Top-level обычные
  субагенты — фоновые по умолчанию.
- `working_dir` + `subagent_type: "fork"` несовместимы; безымянный агент с
  `working_dir` запускается только foreground (воркспейс не принадлежит Qwen),
  `working_dir` + `isolation` → переиспользование существующего worktree.

Источник: docs/features/sub-agents.md («Getting Started», «Using Subagents
Effectively», «Agent Working Directory», «How Fork Differs…»).

## 2. Создание и управление определениями

`/agents create` — пошаговый визард; `/agents manage` — диалог просмотра.
Файлы: `.qwen/agents/` (проект), `~/.qwen/agents/` (пользователь),
`agents/` расширения. Формат полей — см. `agents-types.md` §2.

Источник: docs/features/sub-agents.md («Management», «Storage Locations»).

## 3. Headless / автоматизация (`qwen -p`)

```bash
qwen --prompt "..."                      # текстовый вывод
echo "..." | qwen                        # stdin
qwen -p "..." --output-format json       # массив сообщений
qwen -p "..." --output-format stream-json --include-partial-messages
qwen --continue -p "..."                 # последняя сессия проекта
qwen --resume <sessionId> -p "..."       # конкретная сессия
```

Ключевые флаги и поведение:

- `--system-prompt` / `--append-system-prompt` / `--output-style` — замена/
  дополнение системного промпта и стиля вывода на прогон;
- режимы прав: `--approval-mode plan|default|auto-edit|auto|yolo`, `--yolo`,
  `--sandbox`;
- **one-shot никто не спрашивает**: вызовы без покрытия `permissions.allow`
  или `--allowed-tools` отклоняются; субагенты всегда наследуют режим прогона
  (их `approvalMode` и дефолт default→auto-edit не применяются); определения,
  стартующие программы (внешний `executor`, `mcpServers`, hooks), требуют
  правила вида `Agent(name)`;
- бюджеты: `--max-session-turns` (переполнение — exit 53), `--max-wall-time`,
  `--max-tool-calls` (переполнение — exit 55, `FatalBudgetExceededError`);
  `--max-tool-calls` считает только top-level вызовы — диспетч `agent` = 1,
  внутренние вызовы субагента не считаются (прижать: `--exclude-tools agent`);
- `--safe-mode` отключает кастомные субагенты (остаются только built-in),
  hooks, extensions, skills, MCP, memory, кросс-сессионные сообщения;
- ретраи 429/529: env `QWEN_CODE_UNATTENDED_RETRY=1` (бесконечно, backoff
  до 5 мин, heartbeat в stderr каждые 30 с); включать только явно, `CI=1`
  не активирует;
- `--yolo` без sandbox печатает предупреждение; глушится
  `QWEN_CODE_SUPPRESS_YOLO_WARNING=1` после осознанного решения;
- `/goal` работает и headless: `qwen -p "/goal ..."` +
  `qwen --continue -p "/goal"` для контроля; состояния — события
  `goal_state` в stream-json.

Рекомендованные связки для CI (из доков):

```bash
# изолированный CI-раннер
qwen -p "..." --yolo --max-session-turns 30 --max-wall-time 10m --output-format json
# локальная машина — добавить sandbox
qwen -p "..." --yolo --sandbox
# read-only аудит с потолком жадности
qwen -p "..." --max-tool-calls 25 --exclude-tools shell,write,edit
```

Источник: docs/features/headless.md (все разделы, включая «Tool approval in
one-shot runs», «Run-level budgets», «Recommended combinations», «Persistent
Retry Mode»).

## 4. Daemon (`qwen serve`)

- долгоживущий процесс: REST + ACP, несколько workspace (`--workspace` путь,
  повторить; первый — primary), preheat ACP-ребёнка;
- сессии: создание, `POST /session/:id/load` (реплей снапшота),
  `/resume`, `/transcript` (полная история страницами), `/export`
  (html/md/json/jsonl); SDK — `DaemonClient`, `DaemonSessionClient.load/resume`;
- sub-sessions: `create_sub_session` (детали — в interaction-файле);
  лимиты `serve.maxConcurrentSubSessionsTotal/PerCaller`,
  глубина `serve.maxSubSessionDepth`;
- каждый workspace держит один общий `qwen --acp` ребёнок: 5 сессий ≈
  30–50 МБ демон + 60–100 МБ ребёнок (таблица ресурсов в доке);
- сессии survive рестарт демона только как персистентные файлы — живые
  теряются, персистентные грузятся заново (`session/load`).

Источники: docs/qwen-serve.md; docs/qwen-serve-sessions.md («Loading and
resuming», «Durability model», «Known limits»).

## 5. Запуск по расписанию

- `/loop [интервал] <prompt>` — cron-джоба в сессии (дефолт 10m; единицы
  s/m/h/d; промпт исполняется и сразу первый раз); `/loop list`, `/loop clear`;
- `/loop` без промпта — автономный самопейс-цикл: продолжает уже начатое
  в разговоре, ничего не выдумывает и не делает необратимого без явного
  разрешения;
- one-shot напоминания естественным языком («remind me at 3pm to …») —
  самоуничтожающаяся задача;
- **gate**: шелл-команда при каждом тике вне модели; пусто+exit 0 → тик
  пропускается, вывод → промпт с пометкой «данные команды» (лимит 60 с,
  `&` и `bash -c '…'` обёртки запрещены);
- терминальные задачи живут в процессе сессии (на диск ничего); каналы
  (Telegram/Feishu/…) — отдельный персистентный планировщик с доставкой
  результата в чат; в Web Shell — страница Scheduled Tasks, до 16
  delivery-каналов на задачу, выбор workspace.

Источник: docs/features/scheduled-tasks.md; `experimental.cron: false` /
`QWEN_CODE_DISABLE_CRON=1` — выключение.

## 6. CI / GitHub (`qwen-code-action`)

- GitHub Action поверх CLI: авто-ревью PR, триаж issues, `@qwencoder …`
  в комментариях (`@qwencoder /review`, `@qwencoder /triage`);
- установка: `/setup-github` из интерактивной сессии, или вручную скопировать
  workflows из `examples/workflows` в `.github/workflows` (обязателен
  `qwen-dispatch.yml`); секрет `QWEN_API_KEY`; `.qwen/` и `gha-creds-*.json`
  — в `.gitignore`.

Источник: docs/integration-github-action.md.

## 7. IDE / ACP / SDK

- IDE-интеграции (VS Code extension, JetBrains, Zed) запускают сессии Qwen
  Code по ACP — см. доки `docs/integration-vscode.md`,
  `docs/integration-jetbrains.md`, `docs/integration-zed.md` (в бандле);
- SDK `@qwen-code/sdk`: `query()` со стримом событий, `workflowMode`-опция,
  daemon-клиенты (`DaemonClient`, `DaemonSessionClient`), объявление
  human-origin сообщений (`origin: { kind: 'human' }`) для активации
  keyword-триггеров;
- режим Workflow в сессии: `qwen --workflow-mode on` (нужен
  `tools.workflowsEnabled` / `QWEN_CODE_ENABLE_WORKFLOWS=1`), `/workflows mode on`;
  разовый триггер — слова `ultracode`/`workflow` в человеческом сообщении.

Источники: docs/workflow-mode.md; docs/workflow-intent.md;
docs/qwen-serve-sessions.md (SDK-примеры).

## Особенности версии 0.32.x

- Top-level субагенты — фоновые по умолчанию; foreground возвращается
  настройкой `agents.defaultBackground: false` (требует рестарт) или
  `run_in_background: false` в вызове.
- `--input-format stream-json` помечен в доках как «under construction»,
  предназначен для SDK: без `initialize`-запроса вызовы, требующие одобрения,
  отклоняются как в `qwen -p`.
- В JSON/stream-json выводе `tool_result.content` ограничен 65 536 UTF-8
  байтами (head/tail-превью) — то же для субагентных результатов.

Источник changelog: релизы GitHub QwenLM/qwen-code (см. sources.md).
