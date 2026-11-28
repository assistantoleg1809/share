# Полный каталог ресёрча: AI-инструменты SDD + конфигурации со схемами для OpenSpec

Дата ресёрча: 2026-11-28. Все числа (★, pushed_at, язык, license, size) сняты запросами
api.github.com/repos и api.github.com/search/repositories 2026-11-28; npm — registry.npmjs.org +
api.npmjs.org/downloads; raw-URL конфигов перепроверены (HTTP 200). Составил cheap-субагент
(hugin web_search/web_read + GitHub API), редакция без изменения чисел.

---

## ЧАСТЬ 1 — AI-инструменты SDD

### 1.1 Базовые четыре (проверены API)

- github/spec-kit · https://github.com/github/spec-kit · ★152412 · 2026-11-26 · Python · MIT · 24015 KB · Эталонный SDD-тулкит GitHub: `specify` CLI создаёт constitution/spec/plan/tasks и slash-команды для Copilot, Claude Code, Codex CLI, Gemini CLI, Cursor и др. · качать: README.md, templates/ (spec-plan-tasks шаблоны), scripts/ · пакет: нет (запуск `uvx --from git+https://github.com/github/spec-kit specify`)
- Fission-AI/OpenSpec · https://github.com/Fission-AI/OpenSpec · ★75913 · 2026-11-28 · TypeScript · MIT · 13491 KB · SDD для AI-ассистентов: каталог openspec/ (config.yaml, changes/, specs/), CLI + 12 workflow-скиллов, кастомные схемы. Сам предмет части 2. · качать: README.md, docs-lab/reference/configuration/config-yaml.md, docs-lab/reference/schemas/schema-yaml.md, docs-lab/customize/project-config.md, openspec/config.yaml (dogfood), src/core/templates/workflows/*.ts · пакет: npm `@fission-ai/openspec` 2.2.0 (~5.9M downloads/мес, Node ≥22.20)
- bmad-code-org/BMAD-METHOD · https://github.com/bmad-code-org/BMAD-METHOD · ★55847 · 2026-11-28 · Python · NOASSERTION (кастомная) · 58335 KB · Breakthrough Method for Agile AI-Driven Development — агентная методология (роли-агенты: PM/архитектор/разработ/QA), устанавливается в проект. · качать: README.md, docs/, bmad-core/ (агенты/воркфлоу), expansion-packs/ · пакет: npm `bmad-method` 6.12.4 (~107k downloads/мес)
- eyaltoledano/claude-task-master · https://github.com/eyaltoledano/claude-task-master · ★28565 · 2026-04-28 · JavaScript · NOASSERTION · 29288 KB · AI-powered task-management: PRD → задачи с зависимостями, MCP-сервер, интеграция с Cursor/Windsurf/Roo; проект двинулся в продукт tryhamster.com, пуш полгода назад. · качать: README.md, docs/, .cursor/rules, scripts/example_prd.txt, mcp-server/ · пакет: npm `task-master-ai` 0.43.1 (~62k downloads/мес)

### 1.2 Крупные SDD-платформы (★1000+)

- google/elephant-goldfish-model · https://github.com/google/elephant-goldfish-model · ★23455 · 2026-11-25 · Python · Apache-2.0 · 15281 KB · Опенсорс-плагин Google для проектирования и ревью софта агентами (adversarial review-подход). · качать: README.md, docs/, плагин-конфиги · пакет: —
- snarktank/ralph · https://github.com/snarktank/ralph · ★22356 · 2026-02-02 · TypeScript · MIT · 4705 KB · Автономный агентный цикл «Ralph»: гоняет агента по кругу, пока не выполнены все пункты PRD (взрослая версия ai-dev-tasks). · качать: README.md, воркфлоу/промпт-файлы репо · пакет: —
- snarktank/ai-dev-tasks · https://github.com/snarktank/ai-dev-tasks · ★7798 · 2025-11-05 · — · Apache-2.0 · 54 KB · Простейший markdown-воркфлоу PRD → задачи → имплементация для Cursor/Claude; не активен год (автор перешёл на ralph). · качать: README.md, prd.md-шаблоны · пакет: —
- MrLesk/Backlog.md · https://github.com/MrLesk/Backlog.md · ★7507 · 2026-11-25 · TypeScript · MIT · 102708 KB · Git-native таск-менеджмент для совместной работы людей и AI-агентов (CLI + плагины редакторов). · качать: README.md, docs/ (остальное — приложение) · пакет: npm/бинарники (см. README)
- open-gsd/gsd-core · https://github.com/open-gsd/gsd-core · ★11907 · 2026-11-28 · JavaScript · MIT · 96811 KB · «Git. Ship. Done» core — живое продолжение GSD-экосистемы (мета-промптинг + SDD для Claude Code). · качать: README.md, docs/, каталоги команд/агентов · пакет: —
- gsd-build/get-shit-done · https://github.com/gsd-build/get-shit-done · ★64111 · 2026-05-31 · JavaScript · MIT · 20286 KB · GSD: мета-промптинг, context engineering и SDD-система для Claude Code; пуш 6 мес. назад (развитие видно в open-gsd/*). · качать: README.md, каталоги команд · пакет: —
- gsd-build/gsd-2 · https://github.com/gsd-build/gsd-2 · ★7730 · 2026-05-22 · TypeScript · MIT · 106719 KB · Вторая итерация GSD-системы. · качать: README.md, docs/ · пакет: —
- open-gsd/gsd-pi · https://github.com/open-gsd/gsd-pi · ★1394 · 2026-11-27 · TypeScript · MIT · 103697 KB · Вариант GSD под Pi-coding агент. · качать: README.md, docs/ · пакет: —
- Gentleman-Programming/gentle-ai · https://github.com/Gentleman-Programming/gentle-ai · ★9625 · 2026-11-27 · Go · MIT · 98084 KB · Конфигуратор AI-агентов (Claude Code, Cursor, OpenCode, Codex, Pi) с методологией «Organic-Driven Development». · качать: README.md, docs/ · пакет: —
- Gentleman-Programming/gentle-shell · https://github.com/Gentleman-Programming/gentle-shell · ★3040 · 2026-11-27 · TypeScript · MIT · 81566 KB · Pi-native терминальный воркспейс: параллельные агенты, таски, память (Powered by ODD). · качать: README.md, docs/ · пакет: —
- Gentleman-Programming/agent-teams-lite · https://github.com/Gentleman-Programming/agent-teams-lite · ★1243 · 2026-03-26 · Shell · MIT · 339 KB · SDD с субагентами: оркестратор + 9 специализированных субагентов. · качать: README.md, каталог агентов/команд · пакет: —
- JetBrains/thinkrail · https://github.com/JetBrains/thinkrail · ★8481 · 2026-11-28 · TypeScript · Apache-2.0 · 108727 KB · «Agentic IDE, которая становится лучше с каждым использованием» — смежная позиция (IDE с воркфлоу-слоем). · качать: README.md, docs/ · пакет: —
- Q00/ouroboros · https://github.com/Q00/ouroboros · ★6389 · 2026-11-26 · Python · MIT · 88469 KB · «Agent OS»: интервью-гейты и стейджи — агент развивается сам, человек держит рамку. · качать: README.md, docs/ · пакет: —
- buildermethods/agent-os · https://github.com/buildermethods/agent-os · ★5643 · 2026-10-07 · Shell · MIT · 411 KB · Agent OS (Brian Kitano): система инжектинга стандартов кодовой базы и написания спек для агентов. · качать: README.md, setup-скрипты, каталоги standards/specs · пакет: —
- kirodotdev/KiroCrew · https://github.com/kirodotdev/KiroCrew · ★5116 · 2026-11-28 · Python · Apache-2.0 · 6580854 KB · Персистентный воркспейс для разработки, который сам улучшается и живёт дольше одной сессии (6.4 ГБ — см. блок sparse-checkout). · качать: README.md, docs/ · пакет: —
- Pimzino/spec-workflow-mcp · https://github.com/Pimzino/spec-workflow-mcp · ★4305 · 2026-07-03 · TypeScript · GPL-3.0 · 65256 KB · MCP-сервер структурированного spec-workflow (requirements→design→tasks) + веб-дашборд + VS Code расширение. · качать: README.md, docs/, src/ · пакет: npm `@pimzino/spec-workflow-mcp` 2.2.5 (~3k/мес)
- Pimzino/claude-code-spec-workflow · https://github.com/Pimzino/claude-code-spec-workflow · ★3851 · 2025-09-07 · TypeScript · MIT · 1784 KB · Предшественник spec-workflow-mcp: автоматические slash-воркфлоу для Claude Code; пуш год+. · качать: README.md, .claude/commands · пакет: —
- gemini-cli-extensions/conductor · https://github.com/gemini-cli-extensions/conductor · ★3815 · 2026-09-01 · Python · Apache-2.0 · 630 KB · Официальный плагин-расширение для AI-агентов (Antigravity, Claude Code): SDD «specify, plan, implement». · качать: README.md, команды расширения, GEMINI.md-шаблоны · пакет: —
- gotalab/cc-sdd · https://github.com/gotalab/cc-sdd · ★3782 · 2026-10-22 · TypeScript · MIT · 7538 KB · Минимальный адаптируемый SDD-харнесс на Agent Skills (порождён kiro-воркфлоу): утверждённые спеки → долгая автономная имплементация; 8 платформ (Claude Code, Codex, Cursor, Copilot, Windsurf, OpenCode, Gemini CLI, Antigravity). · качать: README.md, docs/, templates агентов · пакет: npm `cc-sdd` 3.1.0 (~77k/мес)
- maxritter/qualitylayer · https://github.com/maxritter/qualitylayer · ★2171 · 2026-11-28 · TypeScript · NOASSERTION · 4666387 KB · Plan → implement → verify с любимыми кодинг-агентами; работа в App/браузере/терминале (4.6 ГБ — sparse). · качать: README.md, docs/ · пакет: —
- mikeyobrien/ralph-orchestrator · https://github.com/mikeyobrien/ralph-orchestrator · ★3215 · 2026-11-13 · Rust · MIT · 15329 KB · Улучшенный «Ralph Wiggum»-оркестратор автономных агентов, бэкенды вкл. Kiro CLI. · качать: README.md, docs/ · пакет: —
- spec-kitty/spec-kitty · https://github.com/spec-kitty/spec-kitty · ★1746 · 2026-11-28 · Python · MIT · 311889 KB · SDD с организационным управлением: спеки говорят ЧТО строить, Charter — КАК; git-native миссии. · качать: README.md, docs/, src/ · пакет: —
- fynnfluegge/agtx · https://github.com/fynnfluegge/agtx · ★1752 · 2026-11-26 · Rust · Apache-2.0 · 1897 KB · «Blackboard» для кодинг-агентов — agentic dev environment (Claude Code, Codex, Cursor, OpenCode, Grok). · качать: README.md, docs/ · пакет: —
- dzhng/skills · https://github.com/dzhng/skills · ★1520 · 2026-11-13 · HTML · MIT · 19876 KB · Скиллы «software farms»: идея → спека → агенты строят без присмотра → курация результата. · качать: README.md, каталог skills/ · пакет: —
- GanyuanRan/Aegis · https://github.com/GanyuanRan/Aegis · ★1459 · 2026-11-22 · Python · MIT · 6032 KB · Делает агентов architecture-aware: baseline-first, evidence-verified, drift-checked. · качать: README.md, skills/hooks · пакет: —
- m0n0x41d/haft · https://github.com/m0n0x41d/haft · ★1401 · 2026-09-28 · Go · NOASSERTION · 371305 KB · «Движок инженерных решений, знающий, когда устарели» (evidence decay) для Claude Code/Cursor/Gemini CLI/Codex. · качать: README.md, docs/ · пакет: —
- modu-ai/moai-adk · https://github.com/modu-ai/moai-adk · ★1264 · 2026-11-28 · Go · Apache-2.0 · 496541 KB · Agentic-харнесс для Claude Code: SPEC-driven plan/run/sync, TRUST 5 quality gates, мульти-LLM cost control. · качать: README.md, docs/ · пакет: —
- lee-to/ai-factory · https://github.com/lee-to/ai-factory · ★1170 · 2026-11-19 · JavaScript · — · 25556 KB · Готовые контекст/промпты/воркфлоу для build-with-AI (не путать с Supporterino/AI-Factory→Loomwright). · качать: README.md, каталоги промптов · пакет: —
- JuliusBrussee/cavekit · https://github.com/JuliusBrussee/cavekit · ★1169 · 2026-11-17 · — · MIT · 3904 KB · «Сжатый» SDD-плагин для Claude Code; заморожен (развитие → JuliusBrussee/caveman). · качать: README.md, plugin-файлы · пакет: —
- withkynam/vibecode-pro-max-kit · https://github.com/withkynam/vibecode-pro-max-kit · ★1174 · 2026-06-21 · JavaScript · MIT · 14992 KB · Spec-driven coding harness для «vibecoders» и продакт-оунеров — «твой AI забывает, это помнит». · качать: README.md, kit-файлы · пакет: —
- asklokesh/loki-mode · https://github.com/asklokesh/loki-mode · ★1127 · 2026-11-28 · Shell · NOASSERTION · 304603 KB · «Автономная софт-фабрика»: GitHub issue / спека / одна строка → PR с квитанцией. · качать: README.md, docs/ · пакет: —

### 1.3 Средние и нишевые инструменты

- pullboard-dev/pullboard · https://github.com/pullboard-dev/pullboard · ★850 · 2026-11-23 · JavaScript · MIT · 86257 KB · «Объяви видение и уходи — оно построится»: автономная разработка по стандартам. · качать: README.md, docs/ · пакет: —
- kaochenlong/spectra-app · https://github.com/kaochenlong/spectra-app · ★778 · 2026-11-17 · TypeScript · NOASSERTION · 849009 KB · SDD как desktop-приложение + CLI + skills для Codex/Claude Code/Cursor/Copilot/Antigravity/Junie. · качать: README.md, docs/ · пакет: —
- AmazingAng/old-coder · https://github.com/AmazingAng/old-coder · ★769 · 2026-11-23 · Python · MIT · 8723 KB · «Evidence-first» скилл для агентов: не читай код — гоняй его через полигон. · качать: README.md, skill-файлы · пакет: —
- gmickel/flow-next · https://github.com/gmickel/flow-next · ★734 · 2026-11-28 · Python · MIT · 50396 KB · Workflow-плагин: берёт баг/идею/тикет и доводит быстрее и качественнее одиночного агента. · качать: README.md, docs/, плагин-команды · пакет: —
- Snowflake-Labs/cocoplus · https://github.com/Snowflake-Labs/cocoplus · ★729 · 2026-11-07 · JavaScript · MIT · 40388 KB · Agentic OS для Snowflake Coco — структурный мульти-агентный конвейер (смежная). · качать: README.md, docs/ · пакет: —
- shotgun-sh/shotgun · https://github.com/shotgun-sh/shotgun · ★687 · 2026-06-02 · Python · MIT · 5421 KB · Пишет codebase-aware спеки для AI-агентов, чтобы они не девиали. · качать: README.md, docs/ · пакет: —
- ThibautBaissac/rails_ai_agents · https://github.com/ThibautBaissac/rails_ai_agents · ★676 · 2026-06-01 · Shell · MIT · 1086 KB · Специализированные AI skills/agents/rules/hooks для Rails + spec-workflow. · качать: README.md, .claude/, .cursor/ каталоги · пакет: —
- ForceInjection/OpenSpec-practise · https://github.com/ForceInjection/OpenSpec-practise · ★658 · 2026-11-18 · — · Apache-2.0 · 13642 KB · Практический гайд по OpenSpec (учебный репозиторий). · качать: README.md, гайд-доки · пакет: —
- tzachbon/smart-ralph · https://github.com/tzachbon/smart-ralph · ★565 · 2026-10-28 · Shell · MIT · 3680 KB · SDD со smart compaction: Claude Code плагин, соединяющий Ralph-луп со spec-kit-дисциплиной. · качать: README.md, плагин-файлы · пакет: —
- EfimSafonov/best-sdd-tools · https://github.com/EfimSafonov/best-sdd-tools · ★559 · 2026-11-14 · — · CC0-1.0 · 219 KB · Опинионованный список «SDD-инструментов, которые имеют значение» — мета-каталог для сверки полноты. · качать: README.md (весь список в нём) · пакет: —
- aiblueprinthq/ai-blueprint · https://github.com/aiblueprinthq/ai-blueprint · ★524 · 2026-11-22 · TypeScript · MIT · 2704 KB · File-backed, spec-driven AI coding workflow framework для реального софта. · качать: README.md, docs/, шаблоны · пакет: —
- kaanozhan/Frame · https://github.com/kaanozhan/Frame · ★462 · 2026-11-27 · JavaScript · Apache-2.0 · 11696 KB · ADE (Agentic Development Environment): спека-ориентированная среда для AI-агентов. · качать: README.md, docs/ · пакет: —
- dsifry/metaswarm · https://github.com/dsifry/metaswarm · ★441 · 2026-11-27 · Shell · MIT · 2287 KB · Self-improving мультиагентная оркестрация для Claude Code, Gemini CLI, Codex. · качать: README.md, swarm-конфиги · пакет: —
- zhu1090093659/spec_driven_develop · https://github.com/zhu1090093659/spec_driven_develop · ★992 · 2026-07-26 · Shell · MIT · 208 KB · SDD-воркфлоу: architecture-first планирование, декомпозиция задач, трекинг через GitHub Issue/PR; Claude Code/Codex/Cursor. · качать: README.md, workflow-шаблоны · пакет: —
- MageByte-Zero/spec-superflow · https://github.com/MageByte-Zero/spec-superflow · ★899 · 2026-11-01 · JavaScript · MIT · 1610 KB · Исходниковая склейка «OpenSpec-планирование + Superpowers-дисциплина»: 17 платформ, 9 skills (кит./en). · качать: README.md, skills/ · пакет: —
- AkoliteZA/hermes-agent-idea-workflow · https://github.com/AkoliteZA/hermes-agent-idea-workflow · ★280 · 2026-05-05 · — · MIT · 48 KB · Idea → design docs → implementation specs → handoff: готовые skills для Hermes Agent. · качать: README.md, skills/ · пакет: —
- nschurmann/hola-ai · https://github.com/nschurmann/hola-ai · ★275 · 2026-11-11 · — · MIT · 12 KB · XP-вдохновлённые скиллы: backlog → story → pair. · качать: README.md, skills/ · пакет: —
- mouredev/hello-sdd · https://github.com/mouredev/hello-sdd · ★821 · 2026-08-27 · Python · Apache-2.0 · 75 KB · Курс «SDD с нуля» (es, MoureDev) — методология/обучение. · качать: README.md, конспекты курса · пакет: —
- kingkongshot/specs-workflow-mcp · https://github.com/kingkongshot/specs-workflow-mcp · ★127 · 2025-08-11 · TypeScript · MIT · 331 KB · MCP-сервер управления spec-воркфлоу (не пушится год). · качать: README.md, src/ · пакет: —
- alfredoperez/speckit-companion · https://github.com/alfredoperez/speckit-companion · ★111 · 2026-11-27 · HTML · MIT · 460144 KB · VS Code расширение для SDD: управление спеками, workflow и steering-доками (Claude Code/Gemini CLI/Copilot CLI). · качать: README.md, package.json (репо тяжёлое — sparse) · пакет: VS Code Marketplace
- ClipboardHealth/groundcrew · https://github.com/ClipboardHealth/groundcrew · ★69 · 2026-11-27 · TypeScript · MIT · 8211 KB · Диспетчер бэклога на локальных агентов: worktree на задачу, sandbox по умолчанию. · качать: README.md, docs/ · пакет: —
- mattgierhart/PRD-driven-context-engineering · https://github.com/mattgierhart/PRD-driven-context-engineering · ★179 · 2026-08-31 · HTML · MIT · 5519 KB · PRD как инфраструктура памяти: гейтированные PRD, markdown knowledge graph, skills+hooks для Claude Code. · качать: README.md, docs/, skills/hooks · пакет: —
- assimovt/productskills · https://github.com/assimovt/productskills · ★78 · 2026-02-18 · — · MIT · 36 KB · Продуктовые skills для агентов: discovery, стратегия, приоритизация, написание PRD. · качать: README.md, skills/ · пакет: —
- doncheli/don-cheli-sdd · https://github.com/doncheli/don-cheli-sdd · ★59 · 2026-08-10 · TypeScript · Apache-2.0 · 3761 KB · «Самый всеобъемлющий SDD-фреймворк»: 88+ команд, 51 skill, TDD обязателен; Claude Code/Gemini/Cursor/Codex/Warp/Amp/OpenCode. · качать: README.md, skills/, команды · пакет: —
- jonit-dev/night-watch-cli · https://github.com/jonit-dev/night-watch-cli · ★49 · 2026-06-24 · TypeScript · MIT · 6526 KB · Ночной агент: очередь из issues/PRD → PR + ревью к утру. · качать: README.md, docs/ · пакет: npm (см. README)
- naderelewa/Product-to-Prod · https://github.com/naderelewa/Product-to-Prod · ★47 · 2026-11-28 · Shell · MIT · 602 KB · Skills/plugin продакт-менеджера: evidence-tagged PRD, спеки, RICE, roadmap; Claude Code/Cowork/Codex. · качать: README.md, skills/ · пакет: —
- btahir/agent-order · https://github.com/btahir/agent-order · ★23 · 2026-04-29 · TypeScript · MIT · 20085 KB · «Совет агентов» (Codex+Claude) для выработки планов, PRD и решений. · качать: README.md, docs/ · пакет: —
- bdiasti/maestro-bundle-cli · https://github.com/bdiasti/maestro-bundle-cli · ★22 · 2026-04-01 · JavaScript · MIT · 231 KB · Одной командой ставит governance-бандл: skills + PRD-шаблоны + AGENTS.md + GitHub Spec Kit. · качать: README.md, bundle-шаблоны · пакет: npm (см. README)
- ejklock/living-docs-skill · https://github.com/ejklock/living-docs-skill · ★14 · 2026-11-28 · Rust · NOASSERTION · 4158 KB · «Живые» доки проекта как система: constitution, ADR/PRD, no-drift инварианты; Claude Code/Cursor/Copilot/OpenCode. · качать: README.md, skill/ · пакет: —
- pillip/claude-dev-kit · https://github.com/pillip/claude-dev-kit · ★11 · 2026-11-17 · Python · MIT · 4812 KB · Кит «PRD → shipped code»: 32 агента, 21 скилл, пайплайн implement-review-ship. · качать: README.md, agents/, skills/ · пакет: —
- AmElmo/SpecWright · https://github.com/AmElmo/SpecWright · ★7 · 2026-02-26 · TypeScript · MIT · 17615 KB · Оркестратор, пишущий PRD/design briefs/tech specs до кода. · качать: README.md, docs/ · пакет: —
- zdenham/anvil · https://github.com/zdenham/anvil · ★89 · 2026-03-31 · TypeScript · MIT · 15448 KB · Desktop-IDE для параллельной агентной работы: worktree в один клик, first-class спеки/планы (Show HN 2026-03). · качать: README.md, docs/ · пакет: —
- waywardgeek/ensemble · https://github.com/waywardgeek/ensemble · ★64 · 2026-11-21 · Go · Apache-2.0 · 477374 KB · «The book that builds an AI coding agent. The agent that builds the next» — DDS-подход «Development-Driven Specs» (контрапункт к SDD). · качать: README.md, docs/ (книга) · пакет: —
- av/facts · https://github.com/av/facts · ★208 · 2026-06-03 · Rust · — · 1542 KB · «Антидот для водянистых спек»: тулкит fact-driven development — альтернатива SDD (Show HN 2026-05). · качать: README.md, docs/ · пакет: —
- sermakarevich/sddw · https://github.com/sermakarevich/sddw · ★113 · 2026-06-06 · Shell · MIT · 1718 KB · SDD-воркфлоу плагин для Claude Code: многошаговые спеки + декомпозиция + чистка контекста между шагами. · качать: README.md, плагин-команды · пакет: —
- davidpv/opsx-spec-driven-development-toolkit · https://github.com/davidpv/opsx-spec-driven-development-toolkit · ★16 · 2026-11-03 · TypeScript · — · 1127 KB · CLI, принуждающий SDD с Claude Code/OpenCode/Codex. · качать: README.md, CLI-конфиги · пакет: —
- DyanGalih/architecture-guard · https://github.com/DyanGalih/architecture-guard · ★32 (из поиска) · 2026-11 · — · — · — · SDD-оркестрация поверх Spec Kit/OpenSpec/Markdown с гейтами архитектуры. · качать: README.md, конфиги адаптеров · пакет: npm `architecture-guard` 3.9.0

### 1.4 Awesome-списки SDD

- Engineering4AI/awesome-spec-driven-development · https://github.com/Engineering4AI/awesome-spec-driven-development · ★331 · 2026-11-24 · — · — · 154 KB · Курируемый список ресурсов SDD. · качать: README.md целиком · пакет: —
- speclib/awesome-openspec · https://github.com/speclib/awesome-openspec · ★93 · 2026-10-27 · JavaScript · CC0-1.0 · 325 KB · Awesome по OpenSpec + общие SDD-ресурсы (тот же owner, что плагин OpenCode-sidepanel). · качать: README.md · пакет: —
- aabs/awesome-specification-driven-development · https://github.com/aabs/awesome-specification-driven-development · ★15 · 2026-03-02 · — · MIT · 62 KB · Список ресурсов Specification-Driven Development. · качать: README.md · пакет: —
- rerewang/awesome-context-engineering · https://github.com/rerewang/awesome-context-engineering · ★8 · 2025-09-02 · — · MIT · 24 KB · Контекст-инжиниринг: секции BMAD, AGENTS.md, Claude Code Spec Workflow, Kiro Specs. · качать: README.md · пакет: —
- josedacosta/awesome-spec-driven-development · https://github.com/josedacosta/awesome-spec-driven-development · ★3 · 2026-10-19 · Python · MIT · 21 KB · Небольшой awesome SDD. · качать: README.md · пакет: —
- healthkowshik/awesome-spec-kit · https://github.com/healthkowshik/awesome-spec-kit · ★2 · 2026-02-24 · Shell · MIT · 111 KB · Ресурсы вокруг GitHub spec-kit. · качать: README.md · пакет: —
- Toni77777/Awesome-Spec-Driven-Development · https://github.com/Toni77777/Awesome-Spec-Driven-Development · ★1 · 2026-10-01 · — · MIT · 7 KB · SDD-инструменты и ресурсы. · качать: README.md · пакет: —
- sdd-labs/awesome-spec-driven-development · https://github.com/sdd-labs/awesome-spec-driven-development · ★0 · 2026-08-04 · JavaScript · NOASSERTION · 151 KB · «Open Knowledge Base» SDD. · качать: README.md · пакет: —
- blackPeanut/awesome-sdd · https://github.com/blackPeanut/awesome-sdd · ★0 · 2026-10-22 · Python · MIT · 663 KB · SDD-плагин для Claude Code и Codex в формате awesome. · качать: README.md, плагин · пакет: —

### 1.5 AWS Kiro-экосистема (kiro.dev)

Сам Kiro — закрытая AI-IDE AWS (формат: .kiro/specs/&lt;feature&gt;/requirements.md+design.md+tasks.md; steering — .kiro/steering/*.md). Ключевой разбор формата: https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html (Janpio/Fowler: Kiro vs Spec-Kit vs Tessl).

**Официальное/полуофициальное:**
- kirodotdev/Kiro · https://github.com/kirodotdev/Kiro · ★4501 · 2026-11-23 · TypeScript · — · 1671 KB · Публичное репо Kiro IDE (docs/feedback). · качать: README.md, docs/ · пакет: —
- kirodotdev/powers · https://github.com/kirodotdev/powers · ★403 · 2026-11-27 · Python · — · 1931 KB · Официальные Powers — плагины контекста/тулз для Kiro-агентов. · качать: README.md, каталог powers/ · пакет: —
- kirodotdev-labs/awesome-kiro · https://github.com/kirodotdev-labs/awesome-kiro · ★68 · 2026-05-10 · — · NOASSERTION · 29 KB · Полу-официальный awesome: steerings, skills, hooks, orchestrators, extensions. · качать: README.md (весь индекс) · пакет: —
- kirodotdev-labs/dotkiro · https://github.com/kirodotdev-labs/dotkiro · ★34 · 2026-09-09 · JavaScript · Apache-2.0 · 120 KB · CLI: синхронизация team steering/skills/hooks из центрального Git-репо в .kiro/ любого проекта (менеджер kiro-конвенций). · качать: README.md, манифест-примеры · пакет: —
- kirodotdev-labs/config-control-kiro · https://github.com/kirodotdev-labs/config-control-kiro · ★41 · 2026-11-12 · JavaScript · Apache-2.0 · 838 KB · GUI-менеджер конфигурации Kiro CLI: agents, MCP, steering, skills, workspaces. · качать: README.md · пакет: —
- kirodotdev-labs/kiro-action · https://github.com/kirodotdev-labs/kiro-action · ★30 · 2026-11-24 · TypeScript · Apache-2.0 · 1359 KB · GitHub Action для Kiro (CI). · качать: README.md, action.yml · пакет: —
- clouatre-labs/setup-kiro-action · https://github.com/clouatre-labs/setup-kiro-action · ★17 · 2026-11-23 · — · Apache-2.0 · 192 KB · GitHub Action: установка и кэширование Kiro CLI. · качать: README.md, action.yml · пакет: —
- aws-samples/sample-kiro-harness-hive · https://github.com/aws-samples/sample-kiro-harness-hive · ★23 · 2026-03-29 · Shell · MIT-0 · 60 KB · Скилл генерации кастомных multi-agent harnesses (plan-execute-evaluate). · качать: README.md, скилл-файлы · пакет: —
- aws-samples/sample-specship · https://github.com/aws-samples/sample-specship · ★258 · 2026-09-16 · Shell · MIT · 261 KB · SDD-воркфлоу recon→plan→build→validate→ship как Kiro Power. · качать: README.md, power-файлы · пакет: —
- aws-samples/sample-reverse-spec-flow · https://github.com/aws-samples/sample-reverse-spec-flow · ★80 · 2026-11-13 · Shell · MIT-0 · 1712 KB · Реверс-спека: существующий код → AI-friendly спецификации (Claude Code/Kiro) с verifier-агентом. · качать: README.md, workflow-файлы · пакет: —
- aws-samples/sample-kiro-steering-studio · https://github.com/aws-samples/sample-kiro-steering-studio · ★7 · 2026-05-04 · TypeScript · MIT-0 · 726 KB · Генератор steering-файлов голосом (Nova Sonic). · качать: README.md, src/ · пакет: —
- aws-samples/sample-kiro-custom-agent-templates · https://github.com/aws-samples/sample-kiro-custom-agent-templates · ★5 · 2026-07-22 · — · MIT-0 · 64 KB · Шаблоны кастомных агентов Kiro. · качать: README.md, templates/ · пакет: —
- aws-samples/sample-kiro-cli-prompts-for-product-teams · https://github.com/aws-samples/sample-kiro-cli-prompts-for-product-teams · ★48 · 2026-11-06 · HTML · MIT-0 · 863 KB · Продуктовый workflow-тулкит с PM-агентами для Kiro CLI. · качать: README.md, промпты · пакет: —
- aws-samples/sample-aidlc-kiro-power · https://github.com/aws-samples/sample-aidlc-kiro-power · ★25 · 2026-01-07 · — · MIT-0 · 75 KB · AIDLC Power для Kiro (методология Amazon AIDLC). · качать: README.md, power/ · пакет: —
- aws-samples/sample-well-architected-skills-and-steering · https://github.com/aws-samples/sample-well-architected-skills-and-steering · ★283 · 2026-10-26 · Python · MIT-0 · 7840 KB · Skills+steering AWS Well-Architected для 14 инструментов. · качать: README.md, skills/, steering/ · пакет: —
- aws-samples/sample-ai-powered-sdlc-patterns-with-aws · https://github.com/aws-samples/sample-ai-powered-sdlc-patterns-with-aws · ★92 · 2026-09-09 · Python · MIT-0 · 672084 KB · Паттерны AI-SDLC с Kiro/Q/Bedrock (672 МБ — sparse). · качать: README.md, docs/, выбранные pattern-папки · пакет: —

**Steering-шаблоны и стартеры:**
- mikeartee/kiro-steering-docs · https://github.com/mikeartee/kiro-steering-docs · ★33 · 2026-06-04 · TypeScript · MIT · 401 KB · Сообщество kiro steering-документов по категориям. · качать: README.md, каталоги steering/ · пакет: —
- mbonig/kiro-steering-docs · https://github.com/mbonig/kiro-steering-docs · ★10 · 2025-07-22 · — · — · 1 KB · Одноимённый набор steering-доков (минимальный, пуш 2025). · качать: README.md · пакет: —
- BinarySword/kiro-project-template · https://github.com/BinarySword/kiro-project-template · ★20 · 2026-09-16 · TypeScript · MIT · 605 KB · Шаблон + npx-скэффолдер: 40+ steering-доков, 34 hooks, sample specs, 13 stack-пресетов. · качать: README.md, templates/, steering/ · пакет: npm (npx, см. README)
- seandkendall/kiro-config · https://github.com/seandkendall/kiro-config · ★10 · 2026-11-27 · Shell · Apache-2.0 · 82444 KB · Multi-agent конфиг Kiro CLI: master-оркестратор, 12 субагентов, 16 steering, 24 skills (82 МБ — sparse). · качать: README.md, каталоги .kiro/ · пакет: —
- yuening8080/everything-kiro · https://github.com/yuening8080/everything-kiro · ★18 · 2026-03-06 · Shell · MIT · 36 KB · Коллекция steering-доков по мотивам everything-claude-code. · качать: README.md, steering/ · пакет: —
- nirmal84/kiro-for-cloud-engineering · https://github.com/nirmal84/kiro-for-cloud-engineering · ★18 · 2026-04-18 · — · MIT-0 · 1470 KB · Стартер-кит Cloud/SRE: steering, guardrails, skills, MCP. · качать: README.md, steering/, skills/ · пакет: —
- timwukp/Kiro-SDLC-Scrum-best-practics · https://github.com/timwukp/Kiro-SDLC-Scrum-best-practics · ★9 · 2026-05-17 · Shell · MIT · 369 KB · Энтерпрайз SDLC-конфиги Kiro (phase-based 14 ролей; Scrum DevSecOps). · качать: README.md, .kiro/ конфиги · пакет: —
- 5capeg0at/kiro-tdd-workflow-files · https://github.com/5capeg0at/kiro-tdd-workflow-files · ★15 · 2025-07-24 · — · — · 13 KB · Готовый TDD-воркфлоу для Kiro: steering + hooks + specs. · качать: README.md, .kiro/ файлы · пакет: —
- Burly-Mingo/modernization-kit · https://github.com/Burly-Mingo/modernization-kit · ★12 · 2026-03-05 · — · MIT · 113 KB · Методология модернизации легаси для Kiro: specs, steering, hooks. · качать: README.md, методология/ · пакет: —
- gkhantyln/kiro-professional-toolkit · https://github.com/gkhantyln/kiro-professional-toolkit · ★26 · 2026-03-14 · Python · MIT · 302 KB · «34 агента, 32 hooks, 50 skills, 22 steering, 44 MCP» одним инсталлом. · качать: README.md, каталоги toolkit/ · пакет: —
- hebertzhu/vibecoding-rules-skills · https://github.com/hebertzhu/vibecoding-rules-skills · ★4 · 2026-01-23 · — · — · 104 KB · Steering-правила, hooks, шаблоны для Kiro (vibe coding, zh). · качать: README.md, правила · пакет: —
- andiupn/andy-universal-agent-rules · https://github.com/andiupn/andy-universal-agent-rules · ★3 · 2026-06-13 · Python · MIT · 3042 KB · «Gold standard» правила/гейты, совместимы с Kiro. · качать: README.md, rules/ · пакет: —
- fabricioctelles/skills · https://github.com/fabricioctelles/skills · ★149 · 2026-11-25 · TypeScript · Apache-2.0 · 12010 KB · Коллекция скиллов для Kiro/Cursor/Windsurf/Claude Code. · качать: README.md, skills/ · пакет: —
- Vanszs/AntiSlopUI · https://github.com/Vanszs/AntiSlopUI · ★45 · 2026-11-27 · Python · MIT · 1291 KB · Anti-slop UI/UX steering-скиллы (Kiro и др.). · качать: README.md, steering/ · пакет: —
- delphicleancode/lazarus-spec-kit · https://github.com/delphicleancode/lazarus-spec-kit · ★26 · 2026-04-05 · — · — · 119 KB · Rules/skills/steerings для FreePascal/Lazarus + ИИ (доменно-специфичный). · качать: README.md, steering/ · пакет: —
- cremich/promptz.lib · https://github.com/cremich/promptz.lib · ★29 · 2026-02-10 · — · MIT-0 · 253 KB · Коммьюнити-библиотека prompts/powers/agents/steering для Kiro. · качать: README.md, библиотека промптов · пакет: —
- coleam00/dynamous-kiro-hackathon · https://github.com/coleam00/dynamous-kiro-hackathon · ★64 · 2026-01-03 · — · — · 200 KB · Quickstart + project template хакатона Dynamous×Kiro. · качать: README.md, шаблоны · пакет: —
- uratmangun/kiro-starter-pack · https://github.com/uratmangun/kiro-starter-pack · ★9 · 2025-10-14 · HTML · MIT · 212 KB · Kiro & Windsurf starter pack. · качать: README.md, шаблоны · пакет: —
- jcarriolaa/kiro-starter-kit · https://github.com/jcarriolaa/kiro-starter-kit · ★3 · 2026-03-12 · Shell · MIT · 127 KB · Методология, шаблоны, гайды для AI-разработки с Kiro. · качать: README.md, шаблоны · пакет: —
- johnmbergman/kiro-project-template · https://github.com/johnmbergman/kiro-project-template · ★2 · 2026-04-30 · — · MIT · 16 KB · Template для Kiro spec-driven проекта. · качать: README.md, .kiro/ · пакет: —
- johnfmorton/kiro-laravel-skeleton-template · https://github.com/johnfmorton/kiro-laravel-skeleton-template · ★2 · 2026-11-13 · Blade · MIT · 4499 KB · Laravel-скелет с «refined Kiro specs» (DDEV/Vite/Tailwind). · качать: README.md, .kiro/ · пакет: —
- FelixFeli/Kiro-AIDLC-workflow-template · https://github.com/FelixFeli/Kiro-AIDLC-workflow-template · ★7 · 2026-03-03 · — · MIT-0 · 114 KB · Шаблон AIDLC-проекта для Kiro IDE. · качать: README.md, шаблоны · пакет: —
- NavidArd/wordcamp-ai-development-resources · https://github.com/NavidArd/wordcamp-ai-development-resources · ★8 · 2025-11-23 · — · — · 19 KB · Kiro-шаблоны и security-конфиги с WordCamp NL 2025. · качать: README.md, шаблоны · пакет: —
- Fei2-Labs/skill-genie · https://github.com/Fei2-Labs/skill-genie · ★13 · 2026-11-26 · Python · MIT · 1257 KB · Skills, global rules, project templates, one-command setup для Kiro/Claude Code/Codex. · качать: README.md, шаблоны · пакет: —
- ai-plugin-marketplace/template · https://github.com/ai-plugin-marketplace/template · ★13 · 2026-11-25 · TypeScript · MIT · 172 KB · Маркетплейс-репо, совместимое с claude/cursor/kiro/gemini/agent skills. · качать: README.md, manifest · пакет: —
- seed-forge/harness-ai-kit · https://github.com/seed-forge/harness-ai-kit · ★26 · 2026-08-31 · Python · Apache-2.0 · 2385 KB · Пакет-менеджер AI-агент-ассетов (skills/CLIs), рантаймы вкл. Kiro. · качать: README.md, реестр пакетов · пакет: —
- staneslevski/Kiro-Settings-Manager · https://github.com/staneslevski/Kiro-Settings-Manager · ★5 · 2026-05-15 · Python · Apache-2.0 · 1014 KB · Python CLI управления бандлами skills+steering+hooks. · качать: README.md · пакет: —
- prabhugr/kiro-cli-history · https://github.com/prabhugr/kiro-cli-history · ★13 · 2026-04-06 · Python · MIT · 5511 KB · TUI: fuzzy-поиск и resume сессий Kiro CLI. · качать: README.md · пакет: —
- 13shivam/park · https://github.com/13shivam/park · ★7 · 2025-12-31 · TypeScript · MIT · 7016 KB · Electron-приложение параллельных сессий Kiro CLI. · качать: README.md · пакет: —
- davide-desio-eleva/kirograph · https://github.com/davide-desio-eleva/kirograph · ★167 · 2026-11-24 · TypeScript · MIT · 63202 KB · Семантический код-граф для Kiro: tree-sitter индексация, MCP-инструменты. · качать: README.md, docs/ · пакет: —
- johndiv/kiro-adr-skill · https://github.com/johndiv/kiro-adr-skill · ★4 · 2026-04-29 · — · NOASSERTION · 10 KB · Spec-driven генератор Architecture Decision Records. · качать: README.md, skill/ · пакет: —
- stevenjmiklovic/kiro-spec-library · https://github.com/stevenjmiklovic/kiro-spec-library · ★0 · 2026-10-19 · JavaScript · Apache-2.0 · 13235 KB · Индексация/браузинг/курация Kiro Specs между репо: граф связей, AI-метаданные, MCP + UI. · качать: README.md, docs/ · пакет: npm `kiro-spec-library` 0.2.0

**Kiro-workflow клоны для других агентов:**
- FredAntB/Spec-Driven-Development · https://github.com/FredAntB/Spec-Driven-Development · ★160 · 2026-05-23 · Python · MIT · 100 KB · Claude-скилл SDD «based off kiro's SDD management» (Show HN 2026-05). · качать: README.md, skill/ · пакет: —
- amaynez/kiro-style-sdd · https://github.com/amaynez/kiro-style-sdd · ★81 · 2026-10-26 · JavaScript · GPL-3.0 · 48 KB · «Kiro Style Spec Driven Development using any LLM». · качать: README.md, промпты · пакет: —
- wirelessr/kiro-workflow-prompts · https://github.com/wirelessr/kiro-workflow-prompts · ★59 · 2025-09-02 · — · — · 25 KB · Коллекция промптов, реализующих kiro SDD-воркфлоу (requirements→implementation) для любых агентов. · качать: README.md, промпты/ · пакет: —
- kingchen95272025/kiro_workflow · https://github.com/kingchen95272025/kiro_workflow · ★58 · 2025-09-25 · — · — · 108 KB · «Kiro Spec-воркфлоу в Cursor и Claude Code» (zh). · качать: README.md · пакет: —
- 1nhann/oh-my-kiro · https://github.com/1nhann/oh-my-kiro · ★37 · 2026-03-01 · — · — · 57 KB · SDD-плагин для OpenCode: графовое исполнение спек, stateful JS runtime. · качать: README.md, plugin/ · пакет: —
- ylubi/traeSpec · https://github.com/ylubi/traeSpec · ★28 · 2026-01-25 · PowerShell · MIT · 56 KB · Kiro-подобный spec-режим в Trae (zh). · качать: README.md, правила · пакет: —
- spenceriam/OpenSpecification · https://github.com/spenceriam/OpenSpecification · ★31 · 2025-11-03 · TypeScript · — · 1354 KB · «Nano web» версия Spec Mode Kiro. · качать: README.md, src/ · пакет: —
- kazini/yask-spec-kit · https://github.com/kazini/yask-spec-kit · ★25 · 2026-11-27 · Python · Apache-2.0 · 443 KB · «Yet Another SDD Kit»: workspace-шаблон с lifecycle-менеджментом, вдохновлён практиками Kiro. · качать: README.md, шаблоны · пакет: —
- connerohnesorge/spectr · https://github.com/connerohnesorge/spectr · ★5 · 2026-05-29 · Go · MIT · 35815 KB · Валидируемый SDD «inspired by openspec and kiro». · качать: README.md, docs/ · пакет: —
- ayberkyasa/tripod · https://github.com/ayberkyasa/tripod · ★3 · 2026-08-16 · — · MIT · 13 KB · Минимальный SDD-воркфлоу, вдохновлён spec-kit. · качать: README.md · пакет: —
- joshuakatt/Bob-The-Builder · https://github.com/joshuakatt/Bob-The-Builder · ★67 · 2026-02-20 · Python · MIT · 2198 KB · Автономный оркестратор выполнения тасков из Kiro + Claude спек. · качать: README.md, docs/ · пакет: —
- requix/kiro-team · https://github.com/requix/kiro-team · ★44 · 2026-11-16 · Python · MIT · 207 KB · Multi-agent оркестрация Kiro CLI с worktree-изоляцией. · качать: README.md, docs/ · пакет: —
- awslabs/cli-agent-orchestrator · https://github.com/awslabs/cli-agent-orchestrator · ★1730 · 2026-11-28 · Python · Apache-2.0 · 68899 KB · Мультиагентная оркестрация coding-CLI (Kiro по умолчанию; Claude Code, Codex…) в tmux — от AWS Labs. · качать: README.md, docs/, src/ · пакет: —
- RohanGlitched/golem · https://github.com/RohanGlitched/golem · ★0 · 2026-11-20 · TypeScript · Apache-2.0 · 77855 KB · EARS acceptance-criteria из Kiro-спеки → property-тесты MuJoCo (falsify/shrink/gate). · качать: README.md, docs/ · пакет: npm `golem-spec` 0.1.3

**Конвертеры форматов:**
- lucasocosta/convert-to-kiro · https://github.com/lucasocosta/convert-to-kiro · ★1 · 2026-05-16 · — · — · 34 KB · Конвертер любого agent-skill в kiro-cli mode; компаньон convert-to-kiro-tdad (валидация, ★0). · качать: README.md, конвертер · пакет: —
- dwrtz/kiro-codec · https://github.com/dwrtz/kiro-codec · ★0 · 2026-11-27 · Python · MIT · 73 KB · Lossless-конвертер Spekkr specs ↔ Kiro spec-папки (agent skill + Python). · качать: README.md, skill/ · пакет: —
- bonarjs/kiro-bmad-setup · https://github.com/bonarjs/kiro-bmad-setup · ★11 · 2025-09-17 · TypeScript · ISC · 540 KB · NPX-инсталлер методологии BMAD в kiro-проект (BMAD → .kiro). · качать: README.md · пакет: npm (npx)
- hanifalkauni/confluence-prd-converter · https://github.com/hanifalkauni/confluence-prd-converter · ★0 · 2026-10-26 · Python · Apache-2.0 · 181 KB · Confluence PRD → AI-ready Markdown (+MCP), целевые агенты вкл. Kiro. · качать: README.md, src/ · пакет: —
- charlesmsiegel/llm-converter · https://github.com/charlesmsiegel/llm-converter · ★0 · 2026-07-10 · Python · — · 314 KB · Конвертация ассетов между kiro cli / claude code / codex (описание туманное). · качать: README.md · пакет: —

**MCP-серверы kiro-style SDD:**
- feiyun0112/spec-coding-mcp · https://github.com/feiyun0112/spec-coding-mcp · ★50 · 2026-01-08 · C# · MIT · 349 KB · Идеи → production-код через систематический SDD (MCP). · качать: README.md, src/ · пакет: —
- TokenRollAI/SPEC-mcp · https://github.com/TokenRollAI/SPEC-mcp · ★31 · 2025-08-22 · Python · — · 150 KB · «Kiro SPEC mode» на MCP (не пушится год). · качать: README.md, src/ · пакет: —
- kevinlin/spec-coding-mcp · https://github.com/kevinlin/spec-coding-mcp · ★22 · 2026-01-13 · TypeScript · — · 107 KB · MCP: kiro-style SDD в любой IDE кроме Kiro. · качать: README.md, src/ · пакет: —
- robin-collins/mcp-server-kiro-spec-driven-development · https://github.com/robin-collins/mcp-server-kiro-spec-driven-development · ★3 · 2025-07-30 · TypeScript · MIT · 35 KB · «Kiro inspired SDD MCP Server, not just Vibe Coding». · качать: README.md, src/ · пакет: npm `mcp-server-kiro-spec-driven-development` 0.3.8

**Интероп (kiro + spec-kit + OpenSpec в одной тулзе):**
- phodal/routa · https://github.com/phodal/routa · ★1844 · 2026-11-11 · TypeScript · MIT · 23173 KB · Workspace-first мультиагентная платформа; spec_detector.rs детектит OpenSpec-артефакты (openspec/config.yaml как evidence) среди SDD-форматов. · качать: README.md, docs/, routa-core/ · пакет: —
- SuperagenticAI/specmem · https://github.com/SuperagenticAI/specmem · ★36 · 2026-09-17 · Python · Apache-2.0 · 1891 KB · «Унифицированный опыт/когнитивная память» для кодинг-агентов поверх спек (kiro-метаданные). · качать: README.md, docs/ · пакет: —
- hjer/visual-wiggum · https://github.com/hjer/visual-wiggum · ★3 · 2026-02-13 · Python · — · 371 KB · Дашборд SDD: TUI + web UI для spec-kit, Kiro, OpenSpec и plain markdown. · качать: README.md, src/ · пакет: —
- gi-runner/gi · https://github.com/gi-runner/gi · ★1 · 2026-11-23 · Go · Apache-2.0 · 3013 KB · Генерирует API-тесты (Karate for Go) из директории Spec Kit / Kiro / OpenSpec. · качать: README.md, docs/ · пакет: —
- josluimg/unboringspec · https://github.com/josluimg/unboringspec · ★0 · 2026-11-26 · Python · MIT · 28538 KB · UX-ревью спек для SDD (spec-kit, Kiro, OpenSpec). · качать: README.md, docs/ · пакет: —
- bao96-bioinfo/SpecViz · https://github.com/bao96-bioinfo/SpecViz · ★1 · 2026-10-15 · Python · Apache-2.0 · 3916 KB · Спеки → текстовые диаграммы. · качать: README.md · пакет: —
- dmoutinho/sdd-timeline · https://github.com/dmoutinho/sdd-timeline · ★0 · 2026-06-02 · HTML · — · 5 KB · Интерактивная таймлайн-визуализация истории SDD (Kiro, Spec Kit, BMAD, OpenSpec). · качать: index.html/README · пакет: —
- vunm-io/passdown · https://github.com/vunm-io/passdown · ★8 · 2026-09-30 · Shell · MIT · 1054 KB · Shift-handover для агентов: идея → инкремент знаний; композируется с superpowers и OpenSpec. · качать: README.md, воркфлоу · пакет: —

**Референсы (промпты/анализ):**
- x1xhlol/system-prompts-and-models-of-ai-tools · https://github.com/x1xhlol/system-prompts-and-models-of-ai-tools · ★144903 · 2026-10-12 · — · GPL-3.0 · 1725 KB · Системные промпты 20+ тулз, включая Kiro — референс для понимания SDD-поведения. · качать: README.md, папка Kiro · пакет: —
- jasonkneen/kiro · https://github.com/jasonkneen/kiro · ★760 · 2026-01-12 · TypeScript · MIT · 636 KB · Полные system prompts Kiro IDE. · качать: README.md, промпт-файлы · пакет: —
- ghuntley/amazon-kiro.kiro-agent-source-code-analysis · https://github.com/ghuntley/amazon-kiro.kiro-agent-source-code-analysis · ★370 · 2025-08-20 · JavaScript · — · 90864 KB · Анализ исходников kiro-агента (91 МБ — sparse). · качать: README.md, анализ-доки · пакет: —
- JohnVersus/Awesome-Kiro-Hackathon · https://github.com/JohnVersus/Awesome-Kiro-Hackathon · ★4 · 2025-09-08 · — · NOASSERTION · 34 KB · Галерея проектов Code with Kiro Hackathon. · качать: README.md · пакет: —
- Друзья-списки: friends-of-kiro/awesome-kiro (https://github.com/friends-of-kiro/awesome-kiro) · ★9 · 2025-12-27 · — · CC0-1.0 · 53 KB; tomzhi919/awesome-kiro (https://github.com/tomzhi919/awesome-kiro) · ★1 · 2026-06-27 · — · CC0-1.0 · 7 KB (самый широкий охват тулз); Danithub/awesome-kiro (https://github.com/Danithub/awesome-kiro) · ★1 · 2026-10-19 · JavaScript · MIT · 108 KB (кор.); kirodubes/kiro-awesome (https://github.com/kirodubes/kiro-awesome) · ★2 · 2026-10-22 · Lua · GPL-3.0 · 10917 KB. · качать: README.md · пакет: —

---

## ЧАСТЬ 2 — Конфигурации со схемами для OpenSpec

### 2.0 Канонические контракты (все raw-URL перепроверены 2026-11-28, HTTP 200)

- **openspec/config.yaml** — документированные поля: `schema` (обяз., `spec-driven` или кастомная из openspec/schemas/), `context` (строка ≤50KB, инжектится во все артефакты), `rules` (map артефакт→строки), `operations.apply/archive.guidance`, `store` (fallback-корень), `references` (чужие specs-хранилища), `skillsScope: project`; недокументированное `githubCopilot.cloudAgent: false` (наблюдено в живом конфиге и src/core/github-copilot/cloud-agent.ts). Легаси `config.yml` — алиас.
  - схема полей: https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs-lab/reference/configuration/config-yaml.md (4064B)
- **openspec/schemas/&lt;name&gt;/schema.yaml** (кастомная схема) — поля `name`, `version`, `description`, `artifacts[]` (id, generates, template, instruction, requires[]), `apply` (requires[], tracks, instruction); валидация `openspec schema validate &lt;name&gt;`.
  - https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs-lab/reference/schemas/schema-yaml.md (9708B)
- **~/.config/openspec/config.json** (CLI-настройки) — `profile`, `workflows` (propose, explore, new, continue, apply, update, ff, sync, archive, bulk-archive, verify, onboard), `delivery` (retired в 2.0), `featureFlags`, `defaultStore`, `skillsScope`, `openers`, `telemetry`. — https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/docs-lab/reference/configuration/config-json.md
- **JSON-схемы в SchemaStore НЕТ**: https://json.schemastore.org/openspec.json → 404 (проверено). Валидация императивная: `openspec validate` (exit 1 в CI), парсинг config.yaml — zod safeParse «resilient» (битое поле = warning, не фейл). Формат инструкций агенту — XML-конверт `openspec instructions` (`&lt;artifact id=… schema=…&gt;&lt;project_context&gt;…&lt;rules&gt;…`). Парсер задач в apply.tracks считает чекбоксы `- [ ]`, `* [X]`, `N) [x]`.

### 2.1 Живые примеры openspec/config.yaml из GitHub (raw проверены)

- Fission-AI/OpenSpec (dogfood): https://raw.githubusercontent.com/Fission-AI/OpenSpec/main/openspec/config.yaml — `schema: spec-driven`; большой `context` (TS/Node ≥22.20/pnpm/Commander); rules для specs/tasks/design.
- inversify/monorepo (InversifyJS, крупный потребитель): https://raw.githubusercontent.com/inversify/monorepo/main/openspec/config.yaml · https://github.com/inversify/monorepo · ★306 · 2026-11-27 · TypeScript · MIT · 21322 KB — минимальный context (pnpm/Vitest/Rollup/Turbo, conventional commits), без rules.
- intent-driven-dev/intent-driven-template · https://github.com/intent-driven-dev/intent-driven-template · https://raw.githubusercontent.com/intent-driven-dev/intent-driven-template/main/openspec/config.yaml — **кастомная схема `intent-driven`**; rules по proposal/design/adr/specs/tasks («Must use grill-me skill»), operations.apply.guidance (TDD), skillsScope: project, githubCopilot.cloudAgent: false.
- DrAshBooth/PyLOB · https://github.com/DrAshBooth/PyLOB · ★203 · 2026-08-14 · Python · NOASSERTION · 9401 KB — https://raw.githubusercontent.com/DrAshBooth/PyLOB/master/openspec/config.yaml — огромный context: фиксированные ограничения, ADR-политика (docs/adr/), definition-of-done через ./verify.
- Полная кастомная schema.yaml (пример): https://raw.githubusercontent.com/intent-driven-dev/intent-driven-template/main/openspec/schemas/intent-driven/schema.yaml (11789B) — цепочка proposal → specs (delta-формат ADDED/MODIFIED/REMOVED/RENAMED) → design → adr (с supersession) → tasks; `apply.tracks: tasks.md`.
- Ещё сотни потребителей — grep.app: https://grep.app/api/search?q=openspec%2Fconfig.yaml (~688 hits в коде).

### 2.2 Валидация/схемы (сторонние)

- nx-devkit/nx.ts · https://github.com/nx-devkit/nx.ts · ★0 · 2026-11-25 · TypeScript · MIT · 2806 KB · Nx-плагин: из openspec/config.yaml генерирует кешированные цели spec-validate и spec-validate:&lt;id&gt;. · качать: README.md, nx.ts · пакет: npm `@nx-devkit/openspec` 0.0.10
- tsnee/ears-checker · https://github.com/tsnee/ears-checker · ★0 · 2026-11-23 · Scala · CC0-1.0 · 1476 KB · EARS-линтер требований: plain text, Markdown и «OpenSpec JSON». · качать: README.md · пакет: npm `@tsnee/ears-checker-cli` 0.2.0
- @ojson/spec-coverage — покрытие OpenSpec-сценариев из vitest-регистраций; repo не указан · пакет: npm `@ojson/spec-coverage` 0.0.3 · https://www.npmjs.com/package/@ojson/spec-coverage
- spekhq/spek · https://github.com/spekhq/spek · ★0 · 2026 · · пакет: npm `@spekjs/core` 1.16.0 (~2.6k/мес) — «framework-agnostic engine для чтения OpenSpec-репо»: сканер, парсер tasks, worktree-агрегация (числа API не снимал отдельно — npm-only первое знакомство)
- sandyhq/sandy-skills · https://github.com/sandyhq/sandy-skills · ★0 · 2026-11-13 · JavaScript · MIT · 433 KB · «Проверенная OpenSpec schema + agent skills + чекер proven». · качать: README.md, schema/, skills/ · пакет: npm `@sandyhq/sandy-skills` 0.7.1
- Orchardxyz/openspec-stat · https://github.com/Orchardxyz/openspec-stat · ★1 · 2026-02-19 · TypeScript · — · 289 KB · Git-статистика по proposals/изменениям. · качать: README.md · пакет: npm `openspec-stat`

### 2.3 MCP-серверы поверх OpenSpec

- Lumiaqian/openspec-mcp · https://github.com/Lumiaqian/openspec-mcp · ★33 · 2026-01-12 · TypeScript · MIT · 557 KB · MCP-сервер: spec-driven с real-time дашбордом и approval workflow. · качать: README.md, src/ · пакет: npm `openspec-mcp` 0.4.2 (~764/мес)
- igor-olikh/openspec-mcp-server · https://github.com/igor-olikh/openspec-mcp-server · ★2 · 2026-04-29 · TypeScript · — · 329 KB · MCP-сервер, подключает OpenSpec к Codex/Claude/Cursor. · качать: README.md, src/ · пакет: npm `@igor-olikh/openspec-mcp-server` 2.2.1
- leon30083/trae-openspec-mcp · https://github.com/leon30083/trae-openspec-mcp · ★26 · 2025-10-31 · JavaScript · — · 63 KB · MCP-обвязка OpenSpec для Trae-IDE (zh). · качать: README.md · пакет: —
- (всего по «openspec mcp» на GitHub 91 репо — большинство потребители)

### 2.4 CLI-плагины и скиллы по платформам

**Pi-кластер:**
- tobias-weiss-ai-xr/pi-openspec · https://github.com/tobias-weiss-ai-xr/pi-openspec · ★0 · 2026-10-04 · TypeScript · MIT · 194 KB · Нативный openspec-tool для pi: авто-инжект контекста, /ospec + opsx-промпты. · качать: README.md · пакет: npm `openspec-pi` 0.2.1
- Philogag/pi-random-stuffs · https://github.com/Philogag/pi-random-stuffs · ★0 · 2026-11-03 · TypeScript · — · 1022 KB · pi-экстеншн: CLI-bridge + статус-бар. · качать: README.md · пакет: npm `@philogag/pi-openspec-bridge` 0.1.2
- xzzpig/pi-extensions · https://github.com/xzzpig/pi-extensions · ★1 · 2026-11-21 · TypeScript · — · 36703 KB · pi: сабагентное планирование, sandbox /opsx:plan|implement. · качать: README.md · пакет: npm `@xzzpig/pi-openspec-x` 0.2.3
- mattoopie/pi-openspec-status · https://github.com/mattoopie/pi-openspec-status · ★6 · 2026-11-18 · TypeScript · — · 299 KB · TUI-виджет статуса изменений. · качать: README.md · пакет: npm `pi-openspec-status` 1.0.0
- diniket/pi-openspec-status · https://github.com/diniket/pi-openspec-status · ★0 · 2026-11-12 · JavaScript · MIT · 1054 KB · Web-вкладка статуса. · качать: README.md · пакет: npm `pi-openspec-status-web` 0.2.0
- @aemonge-dev/pi-openspec-gate — «eospec»: свой CLI (new/focus/approve/close) поверх change-цикла, .ledger-квитанции; **репо aemonge/eospec 404 (приватно/удалён), пакет жив** · пакет: npm `@aemonge-dev/pi-openspec-gate` 1.18.0 · https://www.npmjs.com/package/@aemonge-dev/pi-openspec-gate
- @genee/omp-opsx-addon — pi-оркестрация coder/reviewer/planner; **репо iamfat/genee-teams 404, пакет жив** · пакет: npm `@genee/omp-opsx-addon` 0.24.0 · https://www.npmjs.com/package/@genee/omp-opsx-addon
- BlackBeltTechnology/pi-agent-dashboard · https://github.com/BlackBeltTechnology/pi-agent-dashboard · ★355 · 2026-11-27 · TypeScript · MIT · 296314 KB · Real-time web-дашборд pi-сессий; skills spec-coherence-check, pre-scaffold-guard, fix-worktree. · качать: README.md, docs/ · пакет: npm `@blackbelt-technology/pi-dashboard-openspec-workflow` 0.11.0
- huangyxi/pi-packages · https://github.com/huangyxi/pi-packages · ★1 · 2026-11-22 · TypeScript · — · 432 KB · Скиллы + /opsx-* промпты как pi-пакет. · качать: README.md · пакет: npm `@hyxi/pi-openspec` 0.1.2

**OpenCode-кластер:**
- Octane0411/opencode-plugin-openspec · https://github.com/Octane0411/opencode-plugin-openspec · ★169 · 2026-03-24 · TypeScript · MIT · 43 KB · Плагин OpenCode. · качать: README.md · пакет: npm `opencode-plugin-openspec` 0.1.4
- alexeyco/oh-my-openspec · https://github.com/alexeyco/oh-my-openspec · ★10 · 2026-11-26 · TypeScript · MIT · 1065 KB · OpenCode & Codex CLI agentic flow: /omos.plan + /omos.apply (параллельные волны субагентов + механический openspec-валид). · качать: README.md · пакет: npm `oh-my-openspec` 2.1.1
- moyaspace/openspec-superpowers-opencode · https://github.com/moyaspace/openspec-superpowers-opencode · ★19 · 2026-11-16 · JavaScript · MIT · 26682 KB · OpenSpec + Superpowers skills для OpenCode. · качать: README.md · пакет: npm `@moyaspace/openspec-superpowers-opencode` 1.1.2
- vladislavlad/opencode-openspec-plugin · https://github.com/vladislavlad/opencode-openspec-plugin · ★1 · 2026-11-26 · TypeScript · MIT · 1214 KB · TUI-сайдбар на SolidJS. · качать: README.md · пакет: npm `@vladislavlad/opencode-openspec-plugin` 1.0.0
- speclib/opencode-openspec-sidepanel · https://github.com/speclib/opencode-openspec-sidepanel · ★1 · 2026-10-26 · TypeScript · MIT · 176 KB · Плагин OpenCode v2: статистика OpenSpec в сайдпейнеле. · качать: README.md · пакет: npm `opencode-openspec-sidepanel` 0.1.0
- besil/opencode-2-openspec-plugin · https://github.com/besil/opencode-2-openspec-plugin · ★0 · 2026-10-28 · TypeScript · MIT · 32 KB · Плагин OpenCode. · качать: README.md · пакет: npm `opencode-2-openspec-plugin` 0.1.0
- devcxl/opencode-spec · https://github.com/devcxl/opencode-spec · ★7 · 2026-10-09 · TypeScript · — · 389 KB · Плагин OpenCode. · качать: README.md · пакет: npm `@devcxl/opencode-spec` 0.2.0

**Другие платформы:**
- DeepSeek Harness: IDrinkMoreWater/dsh-openspec-opsx (https://github.com/IDrinkMoreWater/dsh-openspec-opsx · ★0 · 2026-11-03 · NOASSERTION · 111 KB · npm `dsh-openspec-opsx` 1.0.0), dragonTalon/dsh-openspec (https://github.com/dragonTalon/dsh-openspec · ★1 · 2026-10-11 · TypeScript · MIT · 158 KB · npm `@dragon-talon/dsh-openspec` 0.4.0), anzihenry/dsh-openspec (https://github.com/anzihenry/dsh-openspec · ★1 · 2026-08-18 · JavaScript · MIT · 198 KB · npm `dsh-openspec` 0.0.3) · качать: README.md
- Kilo: ChengZiiii/kilo-openspec-libretto · https://github.com/ChengZiiii/kilo-openspec-libretto · ★0 · 2026-09-11 · JavaScript · MIT · 159 KB · Оркестратор-libretto: 2 сабагента, 8 скиллов. · пакет: npm `kilo-openspec-libretto` 0.3.2
- Codex: FE-runner/ly-workflow-codex · https://github.com/FE-runner/ly-workflow-codex · ★0 · 2026-11-19 · TypeScript · MIT · 7146 KB · ly-workflow-codex (кит.). · пакет: npm `ly-workflow-codex` 0.16.0
- Процесс-плагин: ifrankwang/openspec-agents · https://github.com/ifrankwang/openspec-agents · ★9 · 2026-11-24 · TypeScript · MIT · 3098 KB · Ревью-проход, изолированные worktree по task-unit, dev/review на разных агентах (zh). · качать: README.md · пакет: npm `@ifrankwang/openspec-agents` 1.11.0
- Автоматизация issues/PR: yong-wei/openspec-buddy · https://github.com/yong-wei/openspec-buddy · ★2 · 2026-09-04 · JavaScript · MIT · 1207 KB · Скиллы OpenSpec + GitHub Issues/PR. · качать: README.md · пакет: npm `openspec-buddy` 0.31.1
- Supporterino/Loomwright · https://github.com/Supporterino/Loomwright · ★0 · 2026-11-26 · TypeScript · MIT · 5246 KB · «Repo-local AI software factory» (OpenSpec+Graphify+opencode v2); один репо на два пакета, старое имя AI-Factory редиректит сюда. · качать: README.md · пакет: npm `@supporterino/ai-factory` 0.12.0 и `@loomwright/cli` 1.4.0
- Дистрибуция скиллов: oleksandr-antoniuk/ai-aleks-tool — **репо 404, пакет жив** · пакет: npm `ai-aleks-tool` 2.5.4 · https://www.npmjs.com/package/ai-aleks-tool
- Исполнительная дисциплина: TanglmChris/keel · https://github.com/TanglmChris/keel · ★2 · 2026-11-26 · Python · MIT · 7498 KB · «Execution discipline CLI» поверх OpenSpec (Claude Code, Codex…). · качать: README.md, docs/ · пакет: npm `@christang/keel` 5.231.13 (~9.1k/мес)
- E2E-верификация: wxhou/openspec-playwright · https://github.com/wxhou/openspec-playwright · ★10 · 2026-11-28 · TypeScript · MIT · 7772 KB · OpenSpec + Playwright Test Agents для 16 AI-редакторов. · качать: README.md · пакет: npm `openspec-playwright` 0.3.126 (~4.6k/мес)
- BMAD-мост: briginas/MadOpenSpec · https://github.com/briginas/MadOpenSpec · ★0 · 2026-11-26 · TypeScript · MIT · 343 KB · BMAD-истории → OpenSpec changes, версионированный CLI. · качать: README.md · пакет: npm `mad-openspec` 0.4.0
- Knowledge-graph мост: klc/graphify-openspec-bridge · https://github.com/klc/graphify-openspec-bridge · ★1 · 2026-05-29 · JavaScript · MIT · 17 KB · OpenSpec ↔ Graphify. · качать: README.md · пакет: npm `graphify-openspec-bridge` 1.0.1
- Агент-скрипты: jtaylorcpp/specsesh-agent · https://github.com/jtaylorcpp/specsesh-agent · ★0 · 2026-11-09 · TypeScript · — · 3478 KB · Durable task loops для OpenSpec changes на pi. · качать: README.md · пакет: npm `specsesh` 0.5.1
- Context engine: sonqh/spec-ctx · https://github.com/sonqh/spec-ctx · ★0 · 2026-11-24 · TypeScript · MIT · 2752 KB · «Детерминированный context engine». · качать: README.md · пакет: npm `spec-ctx` 0.6.0
- Framework: b4san/AC-framework · https://github.com/B4san/AC-framework · ★2 · 2026-10-16 · Python · NOASSERTION · 6429 KB · Agentic coding framework (skills, workflow). · качать: README.md · пакет: npm `ac-framework` 2.4.1
- SDLC-governance: akjamie/agentic-sdlc · https://github.com/akjamie/agentic-sdlc · ★1 · 2026-11-26 · JavaScript · Apache-2.0 · 1304 KB · 7-стадийный SDLC с CI-энфорсом. · качать: README.md · пакет: npm `@akjamie/agentic-sdlc` 1.12.0
- Ревью-система: writebyhumans1/openspec-goldfish · https://github.com/writebyhumans1/openspec-goldfish · ★2 · 2026-11-20 · JavaScript · MIT · 1971 KB · Adversarial cold-read ревью proposals (по мотивам elephant-goldfish). · качать: README.md · пакет: npm `openspec-goldfish` 0.1.4
- Grille-ревью: jzh19930420/Openspec-grill · https://github.com/jzh19930420/Openspec-grill · ★1 · 2026-11-24 · JavaScript · MIT · 20 KB · Grill-ревью proposals. · качать: README.md · пакет: npm `openspec-grill` 1.1.0
- Продукт-шауп: juangcarmona/productshape · https://github.com/juangcarmona/productshape · ★5 · 2026-11-26 · TypeScript · Apache-2.0 · 62691 KB · PDaC-цитирование спек (@prodshape/integration-openspec). · качать: README.md, docs/ · пакет: npm `@prodshape/integration-openspec` 0.6.9
- npm-only (repo не указан/не найден): `openspec-loop` 0.10.1 (pfa230), `openspec-shipper` 1.0.19, `@telpin-sistemas/orqen` 0.1.54 (мульти-агентная оркестрация), `@eworkbase/plugin-openspec` 0.9.0 (референсы+валидация доков), `openspec-matt` 0.1.0, `spec-fusion` 0.4.0, `create-specfuse` 0.21.0, `@sudocode-ai/integration-openspec` 0.2.0 — страницы npmjs.com/package/&lt;имя&gt; (исходники — вкладка Repository)

### 2.5 UI/дашборды для OpenSpec

- jixoai/openspecui · https://github.com/jixoai/openspecui · ★140 · 2026-11-11 · TypeScript · MIT · 21140 KB · OpenSpec UI (openspecui 17.x + @openspecui/core). · качать: README.md · пакет: npm `openspecui` 17.0.0, `@openspecui/core` 17.0.0
- ToruAI/openspec-ui · https://github.com/ToruAI/openspec-ui · ★47 · 2026-11-11 · Rust · MIT · 4897 KB · Web-дашборд: живой канбан изменений по всем репо. · качать: README.md, docs/ · пакет: npm `openspec-web` 0.3.0
- oioi555/openspec-webui · https://github.com/oioi555/openspec-webui · ★17 · 2026-11-27 · TypeScript · MIT · 5526 KB · Web UI. · качать: README.md · пакет: npm `openspec-webui` 2.1.0
- VeryComplexAndLongName/OpenSpec-UI · https://github.com/VeryComplexAndLongName/OpenSpec-UI · ★16 · 2026-11-27 · TypeScript · MIT · 60601 KB · Запуск и супервизия кодинг-агентов (Claude, Copilot, Codex, Gemini…) + OpenSpec CLI. · качать: README.md, docs/ · пакет: npm `@openspec-ui/cli` 0.34.0 (openspec-ui.dev)
- stefanoslig/openspec-dashboard · https://github.com/stefanoslig/openspec-dashboard · ★0 · 2026-10-11 · TypeScript · MIT · 4052 KB · Дашборд артефактов: changes, specs, прогресс задач; статик-сайт. · качать: README.md · пакет: npm `openspec-desk` 0.3.0
- baabullah/openspec-studio · https://github.com/baabullah/openspec-studio · ★0 · 2026-11-13 · TypeScript · MIT · 4452 KB · Ревью «как Google Doc». · качать: README.md · пакет: npm `openspec-studio` 0.3.1
- morhaf-ko/spectater · https://github.com/morhaf-ko/spectater · ★1 · 2026-11-17 · JavaScript · MIT · 826 KB · Браузер-ревью с отправкой выделенного текста агенту. · качать: README.md · пакет: npm `spectater` 0.8.3
- wingfold-ai/spec-tacular · https://github.com/wingfold-ai/spec-tacular · ★0 · 2026-11-27 · TypeScript · Apache-2.0 · 1323 KB · TUI: ревью каждого требования до того, как агент строит. · качать: README.md · пакет: npm `@spec-tacular/cli` 0.7.0
- stritti/vitepress-plugin-openspec · https://github.com/stritti/vitepress-plugin-openspec · ★1 · 2026-11-24 · TypeScript · MIT · 1657 KB · Доки OpenSpec в VitePress. · качать: README.md · пакет: npm `@stritti/vitepress-plugin-openspec` 0.8.8

### 2.6 Форки/расширения со своими схемами/шаблонами

- studyzy/OpenSpec-cn · https://github.com/studyzy/OpenSpec-cn · ★1262 · 2026-11-26 · TypeScript · MIT · 14060 KB · Полный китайский (упрощ.) форк/локализация CLI, синхронизирован с upstream v2.2.0. · качать: README.md, docs/ · пакет: npm `@studyzy/openspec-cn` 2.2.0 (~2.9k/мес)
- intent-driven-dev/intent-driven-template · https://github.com/intent-driven-dev/intent-driven-template · (шаблон проекта) · Собственная схема `intent-driven` (proposal→specs→design→adr→tasks) — см. 2.1 raw-ссылки. · качать: openspec/config.yaml, openspec/schemas/intent-driven/schema.yaml · пакет: —
- lutfi-zain/openspec-schema-egm · https://github.com/lutfi-zain/openspec-schema-egm · ★4 · 2026-11-09 · JavaScript · Apache-2.0 · 43 KB · «Google Elephant-Goldfish Model (EGM) schema for OpenSpec» — schema-пакет с adversarial-review. · качать: README.md, schema/ · пакет: npm `openspec-schema-egm` 1.0.1
- sambasiva-dev/openspec-sdlc-starter · https://github.com/sambasiva-dev/openspec-sdlc-starter · ★0 · 2026-11-11 · Python · Apache-2.0 · 171 KB · Ставит OpenSpec **sdlc-workflow schema** + agent-bindings Claude Code + bootstrap-промпты. · качать: README.md, schema/ · пакет: npm `openspec-sdlc-starter` 0.1.1
- @dijkspicy/openspec-ipd — workflow-схема требований IR→SR→AR (декомпозиция до микросервисов), specs baseline, Stores; исходники на gitcode.com/dijkspicy/kapibara-work · пакет: npm `@dijkspicy/openspec-ipd` 0.1.1 · https://www.npmjs.com/package/@dijkspicy/openspec-ipd
- pjhpeter/openspec-extensions · https://github.com/pjhpeter/openspec-extensions · ★3 · 2026-06-17 · TypeScript · — · 1104 KB · «Issue-mode extensions», npm-first дистрибуция. · качать: README.md · пакет: npm `openspec-extensions` 1.4.5
- cliewen-openspec/cliewen-openspec · https://github.com/cliewen-openspec/cliewen-openspec · ★0 · 2026-11-27 · JavaScript · MIT · 3705 KB · «OpenSpec workflows with durable decisions and behavioral evidence». · качать: README.md · пакет: npm `cliewen-openspec` 0.7.0
- DyanGalih/architecture-guard — SDD-агностик governance-оркестратор с адаптерами Spec Kit/OpenSpec/Markdown (числа: ★32 из поиска) · пакет: npm `architecture-guard` 3.9.0
- phodal/routa — Rust-детектор SDD-форматов (openspec/config.yaml как evidence) — см. 1.5 интероп.
- Свежие ванильные форки без своих схем (для полноты): GamerDubz/OpenSpec, ammarakatbi/openspec, benyamin-persia/OpenSpec (форки Fission-AI/OpenSpec от 2026-11-27/28 — числа не снимал, forks API).

### 2.7 Ложные друзья и мёртвые имена (важно при подборе пакетов)

- npm `@tsed/openspec` 8.50.2 (127k downloads/мес) — https://github.com/tsedio/tsed — **не экосистема OpenSpec**: это OpenAPI 2/3-интерфейсы фреймворка TsED.
- npm `openspec` 0.0.0 (2019, akerust/openspecio) — нейм-сквот; репо openspecio/openspec — 404. К Fission-AI отношения не имеет.
- Репо 404 при живых npm-пакетах (пометить «repo недоступен»): aemonge/eospec, iamfat/genee-teams, kiro-generator/kiro-generator, gaebalai/k-sdd (npm `k-sdd` 3.0.7 — приватный клон cc-sdd), oleksandr-antoniuk/ai-aleks-tool.

---

## БЛОК: большие репо (size > 50000 KB) — sparse-checkout вместо полного клона

Рецепт: `git clone --filter=blob:none --no-checkout &lt;URL&gt; && cd &lt;repo&gt; && git sparse-checkout init --cone && git sparse-checkout set &lt;пути&gt;`

| Репо | size | sparse-checkout пути |
|---|---|---|
| kirodotdev/KiroCrew | 6 580 854 KB (6.4 ГБ) | `README.md docs/` (остальное — данные воркспейса/медиа) |
| maxritter/qualitylayer | 4 666 387 KB (4.6 ГБ) | `README.md docs/` (приложение не нужно) |
| aws-samples/sample-ai-powered-sdlc-patterns-with-aws | 672 084 KB | `README.md docs/` + 1–2 конкретные pattern-папки по выбору |
| kaochenlong/spectra-app | 849 009 KB | `README.md docs/` |
| modu-ai/moai-adk | 496 541 KB | `README.md docs/` |
| waywardgeek/ensemble | 477 374 KB | `README.md docs/` (книга) |
| alfredoperez/speckit-companion | 460 144 KB | `README.md package.json` (бандлы расширения не нужны) |
| m0n0x41d/haft | 371 305 KB | `README.md docs/` |
| spec-kitty/spec-kitty | 311 889 KB | `README.md docs/ src/` |
| asklokesh/loki-mode | 304 603 KB | `README.md docs/` |
| BlackBeltTechnology/pi-agent-dashboard | 296 314 KB | `README.md docs/` |
| JetBrains/thinkrail | 108 727 KB | `README.md docs/` |
| gsd-build/gsd-2 | 106 719 KB | `README.md docs/` |
| open-gsd/gsd-pi | 103 697 KB | `README.md docs/` |
| MrLesk/Backlog.md | 102 708 KB | `README.md docs/` |
| open-gsd/gsd-core | 96 811 KB | `README.md docs/` + каталог команд |
| ghuntley/amazon-kiro.kiro-agent-source-code-analysis | 90 864 KB | `README.md` + анализ-доки |
| Gentleman-Programming/gentle-ai | 98 084 KB | `README.md docs/` |
| Gentleman-Programming/gentle-shell | 81 566 KB | `README.md docs/` |
| pullboard-dev/pullboard | 86 257 KB | `README.md docs/` |
| seandkendall/kiro-config | 82 444 KB | `README.md` + выбранные `.kiro/` подкаталоги |
| RohanGlitched/golem | 77 855 KB | `README.md docs/` |
| awslabs/cli-agent-orchestrator | 68 899 KB | `README.md docs/ src/` |
| Pimzino/spec-workflow-mcp | 65 256 KB | `README.md docs/ src/` |
| davide-desio-eleva/kirograph | 63 202 KB | `README.md docs/` |
| juangcarmona/productshape | 62 691 KB | `README.md docs/` |
| VeryComplexAndLongName/OpenSpec-UI | 60 601 KB | `README.md docs/` |
| bmad-code-org/BMAD-METHOD | 58 335 KB | `README.md docs/ bmad-core/ expansion-packs/` |

---

## Метод, грабли и отклонённое

- Все числа (★, pushed_at, язык, license, size) сняты запросами api.github.com/repos и api.github.com/search/repositories 2026-11-28; npm — registry.npmjs.org + api.npmjs.org/downloads. Сырые raw-URL конфигов перепроверены (HTTP 200, размер файла указан).
- Вычеркнуты как несуществующие (404): kiro-generator/kiro-generator, aemonge/eospec, iamfat/genee-teams, Supporterino/ai-factory + loomwright-cli (оба редиректят на Supporterino/Loomwright), gaebalai/k-sdd, openspecio/openspec, oleksandr-antoniuk/ai-aleks-tool. Ложный 404 из батча исправлен прямым вызовом: studyzy/OpenSpec-cn жив (★1262).
- Исключено из каталога как не-SDD (шум поисковых запросов): kiro-прокси-кластер (bestK/kiro2cc, petehsu/KiroProxy, Quorinex/Kiro-Go, caidaoli/kiro2api, jwadow/kiro-gateway ★2361, hank9999/kiro.rs ★2026, justlovemaki/AIClient2API), аккаунт-менеджеры (jlcodes99/cockpit-tools, hj01857655/kiro-account-manager, lxf746/any-auto-register, QLHazyCoder/FlowPilot), nextlevelbuilder/ui-ux-pro-max-skill (★155306, UI-скиллы), zhaoxuya520/reverse-skill (security), sickn33/agentic-awesome-skills (★50460, реестр 3000+ скиллов, 487 МБ — не SDD), colbymchenry/codegraph, mksglu/context-mode, фреймворки с SDD-маркетингом (zeromicro/go-zero, cabloy/cabloy), gamedev/blender-скиллы, jnMetaCode/superpowers-zh.
- Снапшот-неточности субагентов исправлены API-числами (например, gsd-build/get-shit-done реально 64111★, а не «64.1k замер 2026-05»; davidpv/opsx… — ★16; make-описания с null-desc заменены описаниями из ресёрча).
- Reddit-сниппеты не понадобились (API-метод закрыл всё); PDF не читались. Нестабильные молодые позиции (★0–16, пуш ноябрь 2026) существуют по API, но зрелость не проверялась — в каталоге помечены контекстом.
