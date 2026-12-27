---
тема: агенты Qwen Code CLI — рекомендуемые источники
серверы: qwen-code (CLI)
версии: Qwen Code 0.32.0 (Qwen Code Desktop runtime), доки-бандл Desktop от 2026-12
дата проверки: 2026-12-27
источники:
  - qc-helper SKILL.md (индекс доков)
  - qc-helper docs/overview.md
  - skills/ship-kit/reference.md (конвенция ведения знаний)
---

# Рекомендуемые источники по агентам Qwen Code

## Основные

| Источник | Что это | Как проверено |
| --- | --- | --- |
| Офлайн-бандл доков: `/Applications/Qwen Code Desktop.app/Contents/Resources/runtime/qwen-code/lib/bundled/qc-helper/docs/` | локальная копия официальной документации; вход через `SKILL.md` с индексом тем; скилл `qc-helper` | файлы прочитаны 2026-12-27 |
| Онлайн-дока: `https://qwenlm.github.io/qwen-code-docs/` | официальный сайт документации (навигация с этой страницы) | глубокая ссылка `…/en/users/configuration/auth/` подтверждена в docs/overview.md |
| GitHub: `https://github.com/QwenLM/qwen-code` | исходники, issues, релизы | ссылка подтверждена в docs/qwen-serve-sessions.md (issue #3803) |
| npm: `@qwen-code/qwen-code` | пакет CLI | бейджи версии/downloads в docs/overview.md |

## Спецификации (для agent plugins)

| Источник | Что это | Как проверено |
| --- | --- | --- |
| `https://agent-plugins.org/` | спецификация Agent Plugins v1 (plugin.json, mcp.json) | ссылка в docs/extension/agent-plugins.md |
| `https://agentskills.io/specification` | спецификация Agent Skills (SKILL.md) | ссылка в docs/extension/agent-plugins.md |

## Карта доков бандла по теме «агенты»

Пути относительно `qc-helper/docs/` (индекс всех тем — `../SKILL.md`):

| Тема | Файл |
| --- | --- |
| Субагенты, fork, внешние исполнители claude-code/codex | `features/sub-agents.md` |
| Multi-agent координация, Agent Team, `/coordinate` | `features/multi-agent-coordination.md` |
| Arena (`/arena`), сравнение с Team/Swarm | `features/arena.md` |
| Headless/CI-запуск, бюджеты, stream-json, SDK-вход | `features/headless.md` |
| Daemon (`qwen serve`) | `qwen-serve.md` + `qwen-serve-manage.md`, `qwen-serve-sessions.md`, `qwen-serve-security.md`, `qwen-serve-config.md`, `qwen-serve-channels.md` |
| Расписания (`/loop`, cron, gates) | `features/scheduled-tasks.md` |
| Workflow (режим и keyword-триггер) | `workflow-mode.md`, `workflow-intent.md` |
| GitHub Action (`qwen-code-action`) | `integration-github-action.md` |
| Agent Plugins v1 | `extension/agent-plugins.md` |
| Managed Agent server (control-plane) | `managed-agent-configuration-reference.md` (+ deployment guide) |
| Настройки агентов (grades, defaultBackground, arena) | `configuration/settings.md` |
| Хуки (SubagentStart/SubagentStop и др.) | `features/hooks.md` |

## Changelog и версии

По конвенции знаний (frontmatter «версии, дата проверки») при смене версии
Qwen Code сверять поведение по Releases репозитория `QwenLM/qwen-code` и
записывать отличия секциями «Особенности версии X.Y» с датой проверки.

## Конвенция ведения этой базы знаний

Формат записей (frontmatter «тема/серверы/версии/дата проверки», секции
«Особенности версии X.Y», свободное содержимое, канонические имена файлов)
унаследован от конвенции `ship-kit/knowledge`; канон описан в этом репо:
`skills/ship-kit/reference.md` и `dev/ship-kit/core/invariants.md`
(разделы про каталог `ship-kit/` и запись `knowledge/<роль>.md`).
