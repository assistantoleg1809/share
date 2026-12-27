---
тема: агенты Qwen Code CLI — типы агентов
серверы: qwen-code (CLI), qwen serve (daemon), claude-agent-acp, codex
версии: Qwen Code 0.32.0 (Qwen Code Desktop runtime), доки-бандл Desktop от 2026-12
дата проверки: 2026-12-27
источники:
  - qc-helper docs/features/sub-agents.md
  - qc-helper docs/features/multi-agent-coordination.md
  - qc-helper docs/features/arena.md
  - qc-helper docs/qwen-serve-sessions.md
  - qc-helper docs/workflow-mode.md, workflow-intent.md
  - qc-helper docs/managed-agent-configuration-reference.md
  - qc-helper docs/extension/agent-plugins.md
---

# Типы агентов Qwen Code CLI

Qwen Code — один главный агент сессии (main loop) с инструментами. «Агентами»
условно называют всё, чем он делегирует работу или чем запускают независимые
сессии. Ниже — все типы, известные на версию 0.32.0.

## 1. Встроенные субагенты (built-in, in-process)

Поставляются с CLI, определяются не файлами пользователя:

- `general-purpose` — универсальный исполнитель; дефолт при вызове Agent-инструмента
  без `subagent_type`;
- `Explore` — быстрый поиск по кодовой базе; модель наследуется от сессии,
  переопределяется настройкой `agents.builtin.exploreModel` (раньше был `fastModel`);
- `review-agent` — часть `/review`, для общего использования не предназначен;
- `statusline-setup` — настройка статус-строки;
- `fork` — особый тип, см. §4.

Источник: docs/features/sub-agents.md («Model Selection», «Fork Subagent»);
состав подтверждён roster живой сессии 0.32.0.

## 2. Именованные пользовательские субагенты (named subagents)

Markdown-файлы с YAML frontmatter. Расположения (приоритет сверху вниз):

- проект: `.qwen/agents/`
- пользователь: `~/.qwen/agents/`
- расширения: каталог `agents/` внутри расширения (см. `qwen-extension.json`)

Создание и управление: `/agents create` (визард), `/agents manage` (диалог).

Поля frontmatter:

| Поле | Значения |
| --- | --- |
| `name`, `description` | имя и условие использования (description влияет на авто-делегацию) |
| `model` | `inherit` (дефолт) · `fast` (fastModel) · `<modelId>` · `<authType>:<modelId>` |
| `approvalMode` | `default` · `plan` · `auto-edit` · `yolo` · `bubble` |
| `tools` / `disallowedTools` | allowlist / blocklist; MCP-паттерны `mcp__server`, `mcp__server__tool` |
| `background` | фон по умолчанию для этого агента |
| `maxTurns`, `color` | лимит ходов, цвет отображения |
| `mcpServers` | пер-агентные MCP-серверы (мержатся с сессионными) |
| `hooks` | пер-агентные хуки (SubagentStart/SubagentStop, PreToolUse, …) |

Совместимость с Claude Code: файлы агентов CC 2.1.168 кладутся в `.qwen/agents/`
как есть — поля `permissionMode` (маппится в `approvalMode`), `maxTurns`,
`color`, `mcpServers`, `hooks` парсятся идентично; невалидные опциональные
поля молча отбрасываются.

Грейды моделей: `agents.modelGrades` задаёт именованные грейды
(`{"small": "fast", "high": "qwen-max"}`), `agents.allowedGrades` ограничивает
набор; Agent-инструмент принимает `model: "small"` / `"high"`. Fork и
named-teammates грейды не принимают.

Источник: docs/features/sub-agents.md («Storage Locations», «File Format»,
«Model Selection», «Claude Code Compatibility Fields», «Permission Mode»,
«Tool Configuration», «Limits»).

## 3. Внешние исполнители (external executors)

Делегация в отдельно установленные нативные CLI-агенты со своими моделями
и аутентификацией:

- `claude-code` — через адаптер `claude-agent-acp` (ACP-исполнитель);
  сессия удерживается, поддерживает продолжение ввода;
- `codex` — через `codex app-server --stdio`; эфемерный поток на одну задачу,
  возвращает финальный ответ; продолжить/послать сообщение нельзя — новая задача.

Особенности:

- исполняемый файл должен быть на PATH; фолбэка на модель Qwen нет;
- требуется доверенный воркспейс; в `--safe-mode` недоступны;
- нативный запуск на Windows отклоняется с подсказкой (macOS/Linux/WSL — ок);
- кастомный агент задаётся полем `executor` во frontmatter
  (`kind: codex|acp`, `command`, опциональные `executor.args`);
- НЕ поддерживаются: Qwen-модельные переопределения, тул-листы, субагентные
  hooks, `maxTurns`, fork history, teams, workflows;
- права: без переопределения — read-only sandbox в режимах default/plan/auto;
  `auto-edit`/`yolo` из определения агента или сессии; в one-shot (`qwen -p`)
  режим выбирается флагами прогона; запросы нативного агента на допправа
  отклоняются.

Источник: docs/features/sub-agents.md («Claude Code and Codex subagents»).

## 4. Fork-субагент

Явный тип `subagent_type: "fork"` — копия родительского контекста:

- наследует всю историю родителя (`fork_turns: all` / число последних ходов
  пользователя; tool-результаты и system-reminders ходами не считаются);
- использует точный system prompt родителя — общий префикс запроса = попадания
  в prompt-cache (параллельные форки экономят 80%+ токенов);
- всегда detached (родитель продолжает сразу); в headless форки всегда фоновые;
- ограничение инструментов: `fork_tools` (список имён, `mcp__*`, префиксы
  `mcp__server__*`; `[]` = запрет всего) или сохранённый `fork_profile`
  (`.qwen/fork-profiles/<name>.md`, ≤64 KiB, только frontmatter, project-only);
- `ask_user_question` не исполняется — при потребности в вводе форк сообщает
  блокер родителю;
- рекурсия запрещена: форк не может вызвать Agent-инструмент (ошибка на рантайме);
- нет worktree-изоляции: форки делят cwd родителя.

Источник: docs/features/sub-agents.md («Fork Subagent», «Fork Context with
fork_turns», «Restricting Fork Tool Execution», «fork_profile», «How Fork
Differs from Named Subagents», «Prompt Cache Sharing», «Recursive Delegation
Prevention», «Current Limitation»).

## 5. Agent Team — команда (экспериментально)

- включение: `experimental.agentTeam: true` в настройках или env
  `QWEN_CODE_ENABLE_AGENT_TEAM=1` (+ рестарт);
- запуск: `/coordinate <цель>` — лидер создаёт команду, назначает до трёх
  независимых воркстримов; общий task list, peer-to-peer сообщения, вкладки
  Agent View;
- тиммейты по умолчанию read-only (без shell и записи файлов); при реализации —
  один writer, закреплённый за созданным лидером git-worktree; лидер —
  единственный merge-авторитет текущей ветки;
- без Agent Team `/coordinate` деградирует до обычных foreground-агентов
  (делегация, не команда: воркеры отвечают только лидеру).

Источник: docs/features/multi-agent-coordination.md.

## 6. Arena-агенты — соревнование (экспериментально)

- `/arena --models m1,m2,... "задача"` — 2–5 **полных независимых агентов**
  (не субагенты): каждый со своей моделью, контекстом и полным доступом к инструментам;
- изоляция: git-worktree на агента `~/.qwen/arena/<session-id>/worktrees/<model-name>/`
  (зеркало cwd вместе со staged/unstaged/untracked);
- межагентного общения нет; после завершения — сравнение (метрики, сводка по диффам),
  выбор победителя, применение его диффа к рабочей копии, очистка worktree;
- настройки `agents.arena.worktreeBaseDir`; `maxRoundsPerAgent` и
  `timeoutSeconds` принимаются схемой, но в `/arena` сейчас не применяются;
- требуется git-репозиторий; сессия не возобновляется после закрытия терминала.

Источник: docs/features/arena.md.

## 7. Sub-sessions (daemon)

Дочерние сессии того же движка через `create_sub_session` (доступно только
top-level сессии; глубина настраивается `serve.maxSubSessionDepth`, 1–100):
делегация в другой workspace, follow-up существующей сессии по `sessionId`,
связанные демоны. Детали — в `agents-interaction-schemes.md`.

Источник: docs/qwen-serve-sessions.md («Sub-session depth», «Multi-session &
multi-workspace deployment»).

## 8. Workflow-агенты (скриптовые прогоны)

- Workflow tool — скриптовые прогоны, в т.ч. вызовы `agent()` из скрипта;
  opt-in: `tools.workflowsEnabled` в настройках или `QWEN_CODE_ENABLE_WORKFLOWS=1`;
- триггеры: ключевые слова `ultracode` / `workflow` в сообщении (один ход) или
  сессионный Workflow mode (`qwen --workflow-mode on`, `/workflows mode on`);
- в workflow-скрипте вызов `agent()` с одновременно `workingDir` и `isolation`
  отклоняется;
- SDK: `options.workflowMode`, `getWorkflowMode()/setWorkflowMode()`;
  ACP: config option `workflow_mode` (`on`/`off`).

Источники: docs/workflow-intent.md; docs/workflow-mode.md;
docs/features/sub-agents.md («Agent Working Directory»).

## 9. Managed Agent server (серверный control-plane)

`qwen-managed-agent-server` — отдельный Spring Boot компонент для хостинга
агентных сессий: ACP `session/new` с built-in агентом `qwen-code`,
хранимые AgentDefinitions, каталог моделей сессий, automation-раннер
(расписания на стороне сервера), hosted workspaces, Session Store, артефакты
вывода инструментов. Конфигурация — `qwen.managed-agent.*` (env
`QWEN_MANAGED_AGENT_*`). Это серверная надстройка, а не часть локальной сессии.

Источник: docs/managed-agent-configuration-reference.md (генерируется из
packages/managed-agent-server; см. также deployment guide).

## 10. Agent Plugins v1 (портативные пакеты)

- формат [agent-plugins.org](https://agent-plugins.org/) v1: `plugin.json`
  (`$schema`), `mcp.json`, `skills/*/SKILL.md` (спека agent-skills.io);
- установка штатными командами расширений: `qwen extensions install|link`;
- ВАЖНО: каталоги `commands/`, `agents/`, `hooks/` (кроме корневого
  `hooks.json` драфта 1.1.0) пакетом v1 **игнорируются** — определения
  субагентов из agent-plugin не загружаются, только скиллы + MCP;
- workflows и settings-неймспейсы также не поддерживаются.

Источник: docs/extension/agent-plugins.md.

## Состав в живой сессии 0.32.0 (наблюдение)

Roster Agent-инструмента текущей сессии Qwen Code Desktop 0.32.0:
`claude-code`, `codex`, `Explore`, `general-purpose`, `review-agent`,
`statusline-setup` — плюс пользовательские определения и `fork`.

## Особенности версии 0.32.x

- top-level обычные субагенты — фоновые по умолчанию; `agents.defaultBackground`
  переключает глобально, `run_in_background` — точечно (см.
  docs/features/sub-agents.md, раздел о приоритетах режима исполнения).
- Explore наследует модель сессии (раньше — `fastModel`); миграция —
`agents.builtin.exploreModel: "fast"`.

Источник changelog: релизы GitHub QwenLM/qwen-code (см. sources.md).
