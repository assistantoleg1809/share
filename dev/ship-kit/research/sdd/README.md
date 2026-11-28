# Исследование: AI-инструменты SDD и конфигурации со схемами OpenSpec

Дата: 2026-11-28. Метод: cheap-субагент (hugin web_search/web_read) + GitHub Search/REST API и
npm registry — все ★/даты/лицензии/размеры сняты API 2026-11-28, не снапшотами страниц.
Исчерпывающий каталог ресёрча (~120 позиций, каждая со ссылкой на код):
**[catalog-full.md](catalog-full.md)**.

Задача ресёрча: (1) ландшафт AI-инструментов spec-driven development — OpenSpec и конкуренты;
(2) конфигурации с использованием схем для OpenSpec (кастомные `schema.yaml`, живые
`config.yaml`, валидация, MCP/плагины поверх OpenSpec); (3) скачать репрезентативную выборку.

## Структура каталога

```
sdd/
├── README.md            — этот файл
├── catalog-full.md      — полный каталог ресёрча (ссылки на все позиции)
├── tools/               — основные SDD-инструменты (скачано)
├── openspec-schemas/    — конфигурации со схемами для OpenSpec (скачано)
└── awesome/             — индексы/awesome-списки (скачано)
```

Клоны без `.git` (снапшоты файлов); большие репо — sparse-checkout. Итого ~30 МБ.

## Скачано: tools/ — основные SDD-инструменты

| Каталог | Репо | ★ (2026-11-28) | Размер | Что внутри |
|---|---|---|---|---|
| `openspec/` | [Fission-AI/OpenSpec](https://github.com/Fission-AI/OpenSpec) | 75 913 | 8.4 МБ | CLI OpenSpec: `docs-lab/reference/` (config-yaml.md, schema-yaml.md, config-json.md), живой dogfood-каталог `openspec/` (config.yaml + changes/specs/initiatives), встроенная схема `schemas/spec-driven/`, `skills/`, `src/` (без тестов/сайта/asset-ов) |
| `spec-kit/` | [github/spec-kit](https://github.com/github/spec-kit) | 152 412 | 524 КБ | `templates/` — шаблоны constitution/spec/plan/tasks, `scripts/` — установка; эталонный SDD GitHub |
| `bmad-method/` | [bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) | 55 847 | 964 КБ | `docs/` (49 md: plan/reference/customize/existing-codebases) — агентная методология PM→архитектор→dev→QA; исполняемое ядро v6 живёт в npm-пакете `bmad-method`, в корне репо каталога `bmad-core/` больше нет |
| `cc-sdd/` | [gotalab/cc-sdd](https://github.com/gotalab/cc-sdd) | 3 782 | 4.5 МБ | SDD-харнесс на Agent Skills (8 платформ: Claude Code, Codex, Cursor, Gemini CLI…) |
| `spec-workflow-mcp/` | [Pimzino/spec-workflow-mcp](https://github.com/Pimzino/spec-workflow-mcp) | 4 305 | 4.7 МБ | MCP-сервер spec-workflow requirements→design→tasks + дашборд; `docs/` с CONFIGURATION на 11 языках |
| `kiro-style-sdd/` | [amaynez/kiro-style-sdd](https://github.com/amaynez/kiro-style-sdd) | 81 | 140 КБ | «Kiro Style SDD using any LLM» — промпты kiro-воркфлоу без привязки к Kiro IDE |

## Скачано: openspec-schemas/ — конфигурации со схемами для OpenSpec

| Каталог | Репо | ★ | Что внутри |
|---|---|---|---|
| `intent-driven-template/` | [intent-driven-dev/intent-driven-template](https://github.com/intent-driven-dev/intent-driven-template) | — | **Главная находка**: живой проект с кастомной схемой — `openspec/config.yaml` (schema: intent-driven, rules на 5 артефактов, apply.guidance TDD, skillsScope) + `openspec/schemas/intent-driven/{schema.yaml, templates/, README.md}` — цепочка proposal → specs (дельты) → design → adr → tasks |
| `openspec-schema-egm/` | [lutfi-zain/openspec-schema-egm](https://github.com/lutfi-zain/openspec-schema-egm) | 4 | Schema-пакет EGM (adversarial-review по мотивам google/elephant-goldfish) |
| `openspec-sdlc-starter/` | [sambasiva-dev/openspec-sdlc-starter](https://github.com/sambasiva-dev/openspec-sdlc-starter) | 0 | Ставит схему sdlc-workflow + agent-bindings Claude Code + bootstrap-промпты |
| `sandy-skills/` | [sandyhq/sandy-skills](https://github.com/sandyhq/sandy-skills) | 0 | «Проверенная OpenSpec schema + agent skills + чекер» (`schema/`, `skills/`) |
| `openspec-mcp/` | [Lumiaqian/openspec-mcp](https://github.com/Lumiaqian/openspec-mcp) | 33 | MCP-сервер поверх OpenSpec: spec-driven с real-time дашбордом и approval workflow |
| `nx-openspec-validate/` | [nx-devkit/nx.ts](https://github.com/nx-devkit/nx.ts) | 0 | Nx-плагин: из openspec/config.yaml генерирует цели `spec-validate` (валидация в CI) |
| `config-inversify-monorepo/` | [inversify/monorepo](https://github.com/inversify/monorepo) | 306 | Живой минимальный config.yaml крупного потребителя (pnpm/Vitest/Turbo), без rules |
| `config-pylob/` | [DrAshBooth/PyLOB](https://github.com/DrAshBooth/PyLOB) | 203 | Живой config.yaml с большим context: фиксированные ограничения, ADR-политика, definition-of-done |

Канонические контракты схем — в локальной копии `tools/openspec/`:
- `openspec/config.yaml`: `schema` (обяз.; `spec-driven` или кастомная из `openspec/schemas/`),
  `context` (≤50KB, инжектится во все артефакты), `rules` (артефакт→список строк),
  `operations.apply/archive.guidance`, `store`, `references`, `skillsScope`; легаси `config.yml` — алиас.
- `openspec/schemas/<name>/schema.yaml`: `name`, `version`, `description`, `artifacts[]`
  (`id`, `generates`, `template`, `instruction`, `requires[]`), `apply` (`requires[]`, `tracks`,
  `instruction`); валидация `openspec schema validate <name>`.
- CLI-настройки `~/.config/openspec/config.json`: `workflows`, `defaultStore`, `skillsScope`, `openers`…
- JSON-схемы в SchemaStore **нет** (json.schemastore.org/openspec.json → 404, проверено 2026-11-28):
  валидация императивная (`openspec validate`, exit 1 в CI); config.yaml парсится zod-ом «resilient»
  (битое поле = warning, не фейл).

Документация: `tools/openspec/docs-lab/reference/configuration/config-yaml.md`,
`.../configuration/config-json.md`, `.../schemas/schema-yaml.md`, `.../schemas/spec-driven/index.md`.

## Скачано: awesome/ — индексы

| Каталог | Репо | ★ |
|---|---|---|
| `awesome-spec-driven-development/` | [Engineering4AI/awesome-spec-driven-development](https://github.com/Engineering4AI/awesome-spec-driven-development) | 331 |
| `awesome-openspec/` | [speclib/awesome-openspec](https://github.com/speclib/awesome-openspec) | 93 |
| `best-sdd-tools/` | [EfimSafonov/best-sdd-tools](https://github.com/EfimSafonov/best-sdd-tools) | 559 |
| `awesome-specification-driven-development/` | [aabs/awesome-specification-driven-development](https://github.com/aabs/awesome-specification-driven-development) | 15 |

## Главное из ресёрча (кратко)

- **Ландшафт**: spec-kit (★152k, шаблоны+slash-команды) и OpenSpec (★76k, CLI с артефакт-графом и
  схемами) — два центра тяжести; BMAD (★56k) — агентная методология; экосистема вокруг OpenSpec
  разрослась: 91 репо по «openspec mcp», десятки npm-плагинов под каждую платформу
  (pi, OpenCode, Kilo, Codex, DeepSeek Harness) — детали в [catalog-full.md](catalog-full.md).
- **Kiro** (закрытая AI-IDE AWS) породила де-факто формат `.kiro/specs/<feature>/requirements.md +
  design.md + tasks.md` и «steering»-документы; сообщество клонирует воркфлоу под другие агенты.
  Разбор трёх подходов: martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html.
- **Схемы OpenSpec**: кастомная схема — это каталог `openspec/schemas/<name>/` со `schema.yaml`
  (граф артефактов с `requires` + instruction + шаблоны) — примеры в `openspec-schemas/`.
  Живых кастомных конфигураций в открытом доступе мало (intent-driven — самый полный);
  сотни проектов потребляют дефолтную `spec-driven` (grep.app: ~688 вхождений `openspec/config.yaml`).
- **Ложные друзья**: npm `@tsed/openspec` — это OpenAPI-интерфейсы TsED, не OpenSpec; npm `openspec`
  0.0.0 — нейм-сквот 2019 года. Список мёртвых имён — в catalog-full.md §2.7.

## Ограничения

- Снапшот 2026-11-28: звёзды/версии/структура репо меняются быстро; молодые проекты (★0–16,
  пуш ноябрь 2026) не проверялись на зрелость.
- Клоны без `.git` — история не сохранена; для истории — родные репозитория по ссылкам из
  [catalog-full.md](catalog-full.md).
- Скачана репрезентативная выборка (14 позиций); остальной каталог — только ссылками.
