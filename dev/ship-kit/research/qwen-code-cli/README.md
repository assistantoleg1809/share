# Исследование: эталонные и учебные опенсорс-проекты, рекомендованные Qwen Code CLI

Дата: **2026-12-04**. Метод: cheap-субагенты — точечные чтения страниц (hugin web_read), GitHub REST API и raw.githubusercontent.com через node-repl fetch. Bing web_search и SearXNG в день исследования деградировали — поиск шёл прямыми чтениями известных источников + GitHub Search API. Все ★/лицензии/pushed_at сняты из GitHub API **2026-12-04**.

Задача: какие **опенсорс**-проекты Qwen Code CLI (QwenLM/qwen-code, доки qwenlm.github.io/qwen-code-docs) официально рекомендует как эталонные/учебные примеры, и что есть в сообществе.

## TL;DR

1. **Официального «списка учебных проектов» в доках нет.** Официальный канал примеров — отдельный репо [QwenLM/qwen-code-examples](https://github.com/QwenLM/qwen-code-examples) («A collection of practical examples and best practices for Qwen Code», ★148, пуш 2026-05-19 — полгода, лицензии нет), на который ссылается showcase.
2. **README-секция Ecosystem — 5 официально рекомендованных сторонних проектов** (AionUi, Gemini CLI Desktop, qwen-audio-agent, acpx, bailian-cli). Это экосистемная обвязка (GUI, голос, ACP-делегирование, облако Aliyun), а не учебные кейсы.
3. **В тексте дока опенсорс упомянут точечно** — как примеры интеграции на конкретных страницах (13 позиций, раздел A.3).
4. **Выделенного awesome-списка по Qwen Code не существует** (GitHub Search `awesome qwen-code in:name` → 0 репо). Qwen Code живёт *пунктом в чужих списках* и одной коллекцией спек-агентов `awesome-qwen-agents` (★22).
5. **Русскоязычные гайды готовых репо не дают** — все советуют строить с нуля (бот на aiogram, прототип магазина, домашняя страничка).

---

## A. Официальные рекомендации

### A.1 Секция Ecosystem в README [QwenLM/qwen-code](https://github.com/QwenLM/qwen-code) (★31 114, Apache-2.0, пуш 2026-12-04)

| Имя | URL | Описание из README (дословно) | Язык | ★ | Лицензия | push |
|---|---|---|---|---|---|---|
| AionUi | [iOfficeAI/AionUi](https://github.com/iOfficeAI/AionUi) | «A modern GUI for command-line AI tools including Qwen Code» | TypeScript | 34 663 | Apache-2.0 | 2026-11-05 |
| Gemini CLI Desktop | [Piebald-AI/gemini-cli-desktop](https://github.com/Piebald-AI/gemini-cli-desktop) | «A cross-platform desktop/web/mobile UI for Qwen Code» | TypeScript | 524 | MIT | 2026-11-28 |
| qwen-audio-agent | [QwenAudio/qwen-audio-agent](https://github.com/QwenAudio/qwen-audio-agent) | «Realtime full-duplex voice frontend for Qwen Code over ACP — talk hands-free with barge-in and a local wake word» | JavaScript | 3 335 | Apache-2.0 | 2026-12-02 |
| Qwen Code Claw | [openclaw/acpx](https://github.com/openclaw/acpx) | «Let other agents (Claude, Codex, etc.) delegate coding tasks to Qwen Code via ACP» | TypeScript | 3 494 | MIT | 2026-11-30 |
| Aliyun Model Studio CLI | [modelstudioai/cli](https://github.com/modelstudioai/cli) | «Official CLI for Aliyun's AI platform (`bailian-cli`). Extends Qwen Code with image/video generation, knowledge retrieval, app orchestration, and model deployment» | TypeScript | 379 | Apache-2.0 | 2026-12-04 |

Не рекомендации: `google-gemini/gemini-cli` в README — благодарность за происхождение (fork от v0.8.2); Qwen Code Desktop — собственный продукт (ссылка на релизы).

### A.2 Showcase дока — официальный репо примеров

Страницы [showcase EN](https://qwenlm.github.io/qwen-code-docs/en/showcase/) / [RU](https://qwenlm.github.io/qwen-code-docs/ru/showcase/) (last updated 3 ноября 2026) — видео-карточки (taobao/alicdn), репо сидят внутри шагов демо, EN/RU идентичны:

| Репо | Что это | Где в showcase |
|---|---|---|
| [QwenLM/qwen-code-examples](https://github.com/QwenLM/qwen-code-examples) — ★148, TS, лицензии нет, пуш 2026-05-19 | **Официальный репо примеров и лучших практик** | «Using this skill: `…/tree/main/skills/youtube-transcript-extractor`, convert this video into a blog post»; второй путь `…/blob/main/skills/oss-styles/SKILL.md` — «generate a demo video for the open-source repository» (Remotion) |
| [vercel-labs/skills](https://github.com/vercel-labs/skills) — ★42 294, MIT, пуш 2026-12-04 | Сообществ-маркетплейс скиллов (`npx skills`) | шаги демо: «install it for me: `npx skills add https://github.com/vercel-labs/skills --skill find-skills -y -a qwen-code`» |

### A.3 Точечные опенсорс-ссылки в тексте дока (провенанс)

Скан 160 md-страниц `docs/users/**` + `docs/developers/**` репо QwenLM/qwen-code → 13 реальных внешних репо (ссылка в тексте/скобках, вне код-блоков):

| Репо | Страница дока |
|---|---|
| [dotnet/roslyn](https://github.com/dotnet/roslyn) | docs/users/features/lsp.md |
| [f/awesome-chatgpt-prompts](https://github.com/f/awesome-chatgpt-prompts) | docs/users/extension/introduction.md |
| [github/github-mcp-server](https://github.com/github/github-mcp-server) | docs/users/extension/introduction.md |
| [micromatch/picomatch](https://github.com/micromatch/picomatch) | docs/users/features/skills.md |
| [microsoft/node-pty](https://github.com/microsoft/node-pty) | docs/users/features/dual-output.md |
| [microsoft/terminal](https://github.com/microsoft/terminal) | docs/users/support/troubleshooting.md |
| [microsoft/vscode](https://github.com/microsoft/vscode) | docs/developers/tools/shell.md |
| [nvm-sh/nvm](https://github.com/nvm-sh/nvm) | docs/developers/contributing.md |
| [oven-sh/bun](https://github.com/oven-sh/bun) | docs/users/features/dual-output.md |
| [QwenLM/qwen-code-action](https://github.com/QwenLM/qwen-code-action) | docs/users/integration-github-action.md |
| [tavily-ai/tavily-mcp](https://github.com/tavily-ai/tavily-mcp) | docs/developers/tools/web-search.md |
| [tmux/tmux](https://github.com/tmux/tmux) | docs/users/support/troubleshooting.md |
| [vshulcz/deja-vu](https://github.com/vshulcz/deja-vu) | docs/users/features/memory.md |

Отфильтровано при скане: плейсхолдеры (`org/repo`, `owner/repo`, `other-org/other-repo`), модельные репо (`QwenLM/Qwen`, `QwenLM/Qwen2.5`, `QwenLM/Qwen3`, `QwQ`), сам `QwenLM/qwen-code`.

### A.4 Блог Qwen

[Анонс qwen3-coder](https://qwenlm.github.io/blog/qwen3-coder/): только модельный репо Qwen3-Coder и сам qwen-code («we're also open-sourcing a command-line tool … Qwen Code. Forked from Gemini Code»). Интерактивные use-case-демо — без репозиториев.

---

## B. Сообщество

### B.1 Awesome-списки

**Выделенного `awesome-qwen-code` нет.** GitHub Search API (2026-12-04): `awesome qwen-code in:name` → **0**; `awesome qwen in:name` → 27, но почти все — про чат-Qwen/промпты/изображения, не про CLI.

| Список | ★ | Как там Qwen Code |
|---|---|---|
| [Piebald-AI/awesome-gemini-cli](https://github.com/Piebald-AI/awesome-gemini-cli) | 710 | секция **Forks**: «Fork by the team behind Qwen LLM. Uses Qwen instead of Gemini»; тулы с поддержкой qwen-code: [opencode-mobile-next](https://github.com/Eslamasabry/opencode-mobile-next), [AutoHarness](https://github.com/D-Shey/autoharness), [postmortemthis](https://github.com/Softeria/postmortemthis) |
| [ahmadyan/awesome-coding-agents](https://github.com/ahmadyan/awesome-coding-agents) | 1 | секция **Model-lab agents**: «Alibaba's agent for Qwen models, with subagents and automatic memory…» |
| [jucish2019-a11y/awesome-qwen-agents](https://github.com/jucish2019-a11y/awesome-qwen-agents) — MIT, пуш 2026-04-09 | 22 | не список ссылок, а **коллекция 20 спек-агентов** (markdown в `agents/`): design-system-architect, pre-push-auditor, incident-response…; установка копированием в `~/.qwen/agents/`, гайд `guides/using-with-qwen.md`; v1.1.0, апрель 2026 |

### B.2 Русскоязычные гайды — все «с нуля», готовых репо нет

| Гайд | Учебный проект |
|---|---|
| [Habr/StudyAI](https://habr.com/ru/companies/studyai/articles/1022332/) | Telegram-бот на aiogram 3 + The Cat API — тестовый проект статьи, строится в пустой папке («При нажатии — запрашивает случайное фото через The Cat API») |
| [vc.ru](https://vc.ru/ai/2832703-besplatnyy-gayd-po-qwen-cli-dlya-razrabotki-prilozheniy) | прототип интернет-магазина / сайт-визитка «собирается по такой схеме примерно за 30–40 минут с нуля»; каталог скиллов mcpmarket.com/skills. ⚠ в статье опечатка в npm-пакете (`@anthropic-ai/qwen-code`; реальный — `@qwen-code/qwen-code`) |
| [HTML Academy](https://htmlacademy.ru/blog/ai/qwen-code-quick-start-guide) | домашняя страничка разработчика из трёх шагов промптов (структура → блоки → стили, колонка 820px, адаптив); платный курс «Разработка с AI-агентами» — практика вокруг интернет-магазина |

---

## Наблюдения (суждение, не факт)

- Официальные рекомендации — **обвязка вокруг CLI** (GUI/голос/ACP/облако), а не эталонные учебные проекты: ниша «репозиторий, на котором учат работать с Qwen Code» почти пуста; ближайшее — молодой `qwen-code-examples` (полгода без пуша, без лицензии).
- Доки ссылаются на опенсорс **как на примеры интеграции** (LSP-сервер, MCP-сервер, скиллы, память) — эти страницы годятся как точки входа для изучения фич, но это не «учебные проекты».
- В сообществе связка «Qwen Code + учебный репозиторий» не сложилась: awesome нет, RU-гайды строят проекты с нуля. Исключение — `awesome-qwen-agents` (спек-агенты под `~/.qwen/agents`), самый близкий к «готовому учебному материалу».

## Источники

- README QwenLM/qwen-code (raw, main, 2026-12-04), GitHub API по всем позициям (2026-12-04)
- Док: qwenlm.github.io/qwen-code-docs (sitemap, showcase EN/RU, docs/users + docs/developers — 160 md, скан ссылок)
- https://qwenlm.github.io/blog/qwen3-coder/
- GitHub Search API: awesome qwen / awesome qwen-code (2026-12-04); README Piebald-AI/awesome-gemini-cli, XiaomingX/awesome-qwen-prompt-insight, ahmadyan/awesome-coding-agents, jucish2019-a11y/awesome-qwen-agents
- RU-гайды: habr.com/ru/companies/studyai/articles/1022332/, vc.ru/ai/2832703-…, htmlacademy.ru/blog/ai/qwen-code-quick-start-guide

**Снимок зафиксирован на 2026-12-04** — звёзды/активность устареют; перед опорой на позицию сверять с живым GitHub API.

---

## Клонированные копии (2026-12-05)

Shallow-клоны (`git clone --depth 1`) снимались в этот каталог 2026-12-05 для статической сверки тестов; **удалены 2026-12-06 по решению пользователя** (мёртвый вес, больше не понадобятся) — от каждого репо остаётся таблица-выжимка ниже (ссылка, ★, HEAD, проверенный тест-контур; при нужде — `git clone --depth 1 <URL>`). Правило (уточнение 2026-12-06): клонировать и оставлять клоны на диске можно — главное, чтобы они не попадали в git (untracked, вложенный `.git` не добавляется) и в README были URL для клонирования и локальный путь каждого клона (колонка «Каталог»). Отбор: для Qwen Code CLI + **есть тесты** (жёсткий критерий) + популярность; учебность — желательна, но единственный учебный `qwen-code-examples` тестов не имеет и не прошёл. Наличие тестов проверено дважды: GitHub API до клонирования и статически в клонах (каталоги/конфиги/файлы); **сами сюиты не запускались** (e2e/conformance этих репо ходят в живых LLM/агентов — прогон дорого).

| Каталог | Репо | ★ (04.12) | Тесты — проверено в клоне | HEAD |
|---|---|---|---|---|
| `AionUi/` | [iOfficeAI/AionUi](https://github.com/iOfficeAI/AionUi) | 34 661 | `tests/` + 534 `*.test/*.spec`, vitest + playwright | e108b6b |
| `acpx/` | [openclaw/acpx](https://github.com/openclaw/acpx) | 3 496 | `test/` + `conformance/` + 223 файла, node:test + stryker (мутационное) | d035c0b |
| `qwen-audio-agent/` | [QwenAudio/qwen-audio-agent](https://github.com/QwenAudio/qwen-audio-agent) | 3 336 | `test/` + 440 файлов, node:test + playwright | 5cadefd |
| `vercel-skills/` | [vercel-labs/skills](https://github.com/vercel-labs/skills) | 42 402 | `tests/` + `e2e/` + 117 файлов, vitest | 71e158f |
| `bailian-cli/` | [modelstudioai/cli](https://github.com/modelstudioai/cli) | 379 | `packages/*/tests` (8 пакетов, вкл. core/cli/commands/e2e) + 503 файла, раннер `vp test` | ae2c61f |

Отклонены по критерию «есть тесты»: `QwenLM/qwen-code-examples` (официальный учебный — тестов нет ни на одном уровне: root/sdk/apps/skills), `jucish2019-a11y/awesome-qwen-agents` (справочник агентов, кода нет); `Piebald-AI/gemini-cli-desktop` — тесты только во frontend, Rust-ядро (инлайн `#[test]`) листингом не проверяется — не клонирован.

Вложенные `.git` клонов в родительский репо `share` не добавляются никогда (клоны — untracked); таблицы выше дают и URL, и локальный путь каждого клона (эти конкретные клоны удалены 2026-12-06 после сверки — re-clone по URL при нужде).

---

## Клонированные копии — живые LLM/агент-тесты (2026-12-05, партия 2)

Второй отбор: репозитории, где есть именно **живые тесты** — e2e/интеграционные против реальных LLM API / агент-CLI (образец паттерна — `gemini-acp-conversation.e2e.ts` у AionUi из партии 1). Проверка: GitHub API (cheap-агент, 8 кандидатов) + статически в клонах; **сами живые сюиты не запускались**. Клоны `--depth 1`; cline клонировался с `filter.lfs→cat` — git-lfs в песочнице нет, LFS-файлы лежат текстовыми указателями (первый чекаут без этого флага молча обрезал индекс).

| Каталог | Репо | ★ (05.12) | Живой контур — проверено в клоне | HEAD |
|---|---|---|---|---|
| `openhands/` | [OpenHands/OpenHands](https://github.com/OpenHands/OpenHands) | 94 909 | `tests/e2e/{live, live-acp, mock-llm}` — playwright «real LLM-backed Agent Server conversation through the UI»; skip-гейт `LIVE_E2E_LLM_API_KEY ?? OPENAI_API_KEY ?? ANTHROPIC_API_KEY ?? LLM_API_KEY`; в CI живые не гоняются (мок-LLM-сервер) | 4788dd6 |
| `cline/` | [cline/cline](https://github.com/cline/cline) | 72 070 | `evals/{e2e, smoke-tests, benchmarks}` — реальные задачи cline-bench (сабмодуль `evals/cline-bench`, без него задачи не поднять); гейт `ANTHROPIC_API_KEY`/`API_KEY` + `DAYTONA_API_KEY` (песочница), запуск вручную, вне CI | fa6a345 |
| `goose/` | [aaif-goose/goose](https://github.com/aaif-goose/goose) | 57 314 | Единственный из партии с живым агентом **по расписанию в CI**: `model-toolcall-conformance.yml` + `new-model-check.yml` (cron) с секретами `OPENROUTER_API_KEY`/`ANTHROPIC_API_KEY`; плюс `evals/harbor` | fa09753 |
| `qwen-code/` | [QwenLM/qwen-code](https://github.com/QwenLM/qwen-code) | 31 122 | Сам CLI: `integration-tests/` локально сидит на fake-openai/dashscope-серверах; живой контур — `.github/workflows/e2e.yml` (post-merge+nightly, trusted context) с секретами `OPENAI_API_KEY`/`OPENAI_BASE_URL`; на форках скипается | bd629f0d |
| `langchainjs/` | [langchain-ai/langchainjs](https://github.com/langchain-ai/langchainjs) | 18 381 | 235 `*.int.test.ts` по провайдерам; `standard-tests.yml` — ежедневный scheduled CI «Standard Tests (Integration)» с секретами `OPENAI_API_KEY`/`ANTHROPIC_API_KEY`/GOOGLE/GROQ/…; PR-CI моковый | 50dd27d |

Рядом-кандидаты, не склонированные: `Aider-AI/aider` (★50 371, активность упала после 2026-05) и `anthropics/claude-quickstarts` (★22 075, subdir `autonomous-coding`) — живые вызовы есть, но это benchmark/demo-харнессы, не автотесты (PARTIAL); `SWE-agent/SWE-agent` (★20 920) — все автотесты на моках (`litellm.completion` patched), живые прогоны — внешний SWE-bench (NO-LIVE-TESTS). Числа ★ — GitHub API 2026-12-05.
