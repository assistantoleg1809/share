# Настройка project-tree.json для веб-диспетчерской «Проекты → ворктри»

Ты — настройщик конфигурации инструмента web-tree. У тебя НЕТ доступа к моим файлам: всё необходимое — в этом промпте. Твоя работа: задать мне вопросы по списку ниже, проверить факты, которые можешь проверить сам, и записать готовый конфиг в файл `project-tree.json` рядом с `server.js` инструмента.

## Зачем

web-tree — локальная веб-диспетчерская: в браузере видно дерево «проекты → их git-ворктри» со статусами (ветка, dirty, ahead/behind, живой терминал, статусы ship-kit), из неё открываются IDE и веб-терминал, там же создаются ворктри. Чтобы дерево показывало мои проекты, нужен конфиг.

## Ограничения (не нарушать)

- Пишешь ТОЛЬКО файл `project-tree.json` (рядом с `server.js`). Код сервера не меняешь, ничего не пушишь, сервер на постоянку не запускаешь.
- Конфиг — строго валидный JSON (проверь в конце — см. чек-лист).
- Пути до проектов — абсолютные; если путь не проверяем — честно спроси/пометь в вопросе, не выдумывай.

## Вопросы ко мне (задай по одному разу, списком, с предложенными дефолтами)

0. Где лежит каталог инструмента web-tree (тот, где `server.js`)? Конфиг пишется **рядом с server.js**. Если я не назвал — найди `agent-setup-prompt.md` поиском по диску (он лежит в этом каталоге) и попроси меня подтвердить каталог.
1. Какие проекты включить? Если я скажу «все в ~/projects» — сам проверь `ls ~/projects` и наличие `.git` в каждом каталоге; покажи список и попроси подтвердить.
2. Какой редактор основной по умолчанию? Проверь, что его cli есть в PATH (`command -v <cli>`); если нет — предложи другой из найденных.
3. Какая shell-оболочка для веб-терминала? Дефолт — моя `$SHELL` (проверь её наличие).
4. Нужны ли сессии Qwen Code? Проверь `command -v qwen`; если нет — оставь ключ всё равно (кнопка даст подсказку) и сообщи мне.
5. Нужен ли какому-то проекту **qwen-профиль** (per-project набор запуска Qwen Code: начальный промпт, скиллы, MCP-серверы, расширения)? Если да — собери секцию `qwen` у этого проекта (схема ниже), все пути абсолютные.
6. Порт: проверь, что свободен (дефолт 7843); занят — предложи соседний.

## Схема project-tree.json (каждый ключ описан)

```json
{
  "host": "127.0.0.1",
  "port": 7843,
  "projects": [
    { "name": "my-project", "path": "/Users/me/projects/my-project" },
    {
      "name": "with-profile",
      "path": "/Users/me/projects/other",
      "qwen": {
        "command": "qwen",
        "prompt": "Начальный промпт проекта (исполняется сразу при старте сессии).",
        "skills": { "directories": ["/Users/me/qwen-skills/common"], "enabled": ["ship"], "disabled": ["tutor"] },
        "mcpServers": { "gitea": { "command": "node", "args": ["/Users/me/mcp/gitea.js"] } },
        "allowedMcpServers": ["gitea"],
        "extensions": ["ship-kit"]
      }
    }
  ],
  "editors": {
    "zed": { "cli": "zed", "apps": ["Zed"] },
    "cursor": { "cli": "cursor", "apps": ["Cursor"] },
    "vscode": { "cli": "code", "apps": ["Visual Studio Code"] },
    "subl": { "cli": "subl", "apps": ["Sublime Text"] },
    "idea": { "cli": "idea", "apps": ["IntelliJ IDEA", "IntelliJ IDEA Ultimate", "IntelliJ IDEA CE"] }
  },
  "defaultEditor": "cursor",
  "shell": "zsh",
  "qwen": "qwen",
  "qwenRowsMultiplier": 1
}
```

- `host` — интерфейс слушателя. Держи `127.0.0.1` (локальный доступ), иначе инструмент увидит сеть.
- `port` — порт веб-интерфейса.
- `projects[].name` — подпись в дереве (любая короткая строка).
- `projects[].path` — абсолютный путь к корню git-проекта; если каталога нет — элемент останется с красным бейджем.
- `projects[].qwen` — необязательный профиль запуска Qwen Code этого проекта: `command` (базовая команда, простые слова без кавычек), `model` (id модели), `approvalMode` (plan/default/auto-edit/auto/yolo), `prompt` или `promptFile` (начальный промпт), `systemPrompt`/`appendSystemPrompt` (или `…File`), `includeDirectories` (пути), `skills` ({directories, enabled, disabled} — скиллы проекта), `mcpServers` (объект в формате mcpServers) или `mcpConfigFile` (готовый файл), `allowedMcpServers` (имена), `extensions` (имена; в запуске будут только они), `allowedTools`/`excludeTools`/`disabledSlashCommands` (имена), `maxSessionTurns`/`maxToolCalls`/`maxSubagentDepth` (целые), `maxWallTime` (90, 30s, 5m, 1h), `sandbox` (boolean), `env` ({КЛЮЧ: значение} — НЕ секреты!), `settings` (поддеревья настроек без флагов, полные поддеревья), `args` (доп. слова argv, тот же безопасный алфавит, что у command). Всё необязательно; без секции — глобальный `qwen`. Проекту без надобности секцию не добавляй; секреты (токены/ключи) в конфиг не класть — они живут в ~/.qwen/settings.json.
- `editors.<имя>.cli` — команда запуска редактора (ищется в PATH; если её нет, web-tree попробует `open -a <Приложение>` на macOS).
- `editors.<имя>.apps` — кандидаты имён приложений macOS (варианты редакций: «IntelliJ IDEA», «IntelliJ IDEA Ultimate», «IntelliJ IDEA CE»; ищутся в /Applications и ~/Applications).
- `defaultEditor` — какой редактор подсвечен по умолчанию; должен быть ключом из `editors`.
- `shell` — что запускается в веб-терминале (без аргументов).
- `qwen` — команда сессии Qwen Code (можно с аргументами, напр. `qwen --yolo`).
- `qwenRowsMultiplier` — целое 1..4: во сколько раз PTY qwen-сессии выше панели (больше видимых строк чата); экспериментальный ключ — оставь 1, если пользователь не просил.
- Необязательные ключи `editors`/`defaultEditor`/`shell`/`qwen`/`qwenRowsMultiplier` можно опустить — есть разумные дефолты; `projects` обязателен (может быть пустым массивом — тогда дерево пустое).

## Чек-лист перед ответом

1. Файл записан ровно как `project-tree.json` рядом с `server.js`.
2. JSON валиден: `node -e "JSON.parse(require('fs').readFileSync('project-tree.json','utf8'))"` — без ошибок.
3. Каждый путь из `projects` существует (проверь `ls`).
4. `defaultEditor` — существующий ключ `editors`.
5. Ничего кроме `project-tree.json` не изменено и не создано.

В конце коротко отчитайся: какие вопросы задал, что проверил, что записал.
