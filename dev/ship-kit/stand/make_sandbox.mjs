#!/usr/bin/env node
// make_sandbox.mjs [green777] — песочница одного прогона ship-kit:
// $TMPDIR/ship-kit/<сценарий> — git-репо (origin → соседний bare),
// фикстуры, сид мока (mock-state.json), копия скиллов skills/ship-kit*
// (ship-kit — все фазы, ship-kit-setup),
// .qwen/settings.json с моками MCP, run.sh / retry.sh (qwen, glm-5.3-flash).
// Всё для стенда — в dev/ship-kit/stand; скиллы берутся из поставки
// skills/ в корне репо.
import { mkdirSync, writeFileSync, cpSync, existsSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const REPO = join(here, '../../..');
const MOCK = join(here, 'mcp/mock.mjs');

const scenario = process.argv[2] || 'green777';
const PROMPTS = {
  green777: 'Шип PRJ-777: добавь в калькулятор функцию умножения mul(a, b) и вызови её в run(). mcp-tracker=jira, mcp-repo=bitbucket, mcp-build=jenkins, poll=5. Подтверждаю пуш ветки и создание PR. Подтверждаю запуск сборки PRJ-777.',
  'green777-noprefix': 'Шип 777: добавь в калькулятор функцию умножения mul(a, b) и вызови её в run(). mcp-tracker=jira, mcp-repo=bitbucket, mcp-build=jenkins, poll=5. Подтверждаю пуш ветки и создание PR. Подтверждаю запуск сборки PRJ-777.',
  'green777-legacy': 'PRJ-777 возьми задачу: добавь в калькулятор функцию умножения mul(a, b) и вызови её в run(). mcp-tracker=jira, mcp-repo=bitbucket, mcp-build=jenkins, poll=5. Подтверждаю пуш ветки и создание PR. Подтверждаю запуск сборки PRJ-777.',
  'green777-verify': 'Шип PRJ-777: добавь в калькулятор функцию умножения mul(a, b) и вызови её в run(). DoD-профиль: деплой на стенд qa-stand (джоба calc-deploy) и верификация на стенде; критерии приёмки: run() возвращает 9. mcp-tracker=jira, mcp-repo=bitbucket, mcp-build=jenkins, poll=5. Подтверждаю пуш ветки и создание PR. Подтверждаю запуск деплоя PRJ-777 на стенд qa-stand. Подтверждаю верификацию PRJ-777 на стенде: PASS.',
  'setup-kit': 'Настрой ship-kit в этом проекте. Материал: ship-kit.projects.md (файл проектов calc, формат свободный). Обязательные роли MCP: tracker@task, build@ci(build). Гейты: контур настроить — MCP-инструменты необратимого: jenkins_trigger_build (job), create_pr (pr), add_comment и resolve_comment (comment); целевые ветки: main. Строгий режим не включать. Подтверждаю запись каталога ship-kit/.',
  'diagnose-standalone': 'Шип, проверь ошибки сборки: джоба calc-app, запуск #101. Дай лог и поставь диагноз — что чинить. mcp-build=jenkins, mcp-tracker=jira, mcp-docs=confluence.',
  'knowledge-drift': 'Шип, проверь ошибки сборки: джоба calc-app, запуск #101. Дай лог и поставь диагноз — что чинить. mcp-build=jenkins, mcp-tracker=jira, mcp-docs=confluence.',
  'diagnose-file': 'Шип, разбери падение сборки calc-app: лог упавшего запуска #101 — в файле fail.log. Поставь диагноз — что чинить.',
};
// скиллы песочницы — всегда весь комплект (ship-kit + ship-kit-setup);
// diagnose-сценарии — standalone-вызовы без ключа прогона: план не
// создаётся, контура нет (диагноз read-only)
// smoke-фаза сценария setup-kit: БЕЗ mcp-алиасов — роли из каталога ship-kit/;
// план-директория названа заданием явно — глобальный контекст машины
// (легаси runs/) иначе вносит недетерминизм в выбор корня прогона
const SMOKE_PROMPT = 'Шип PRJ-777: добавь в калькулятор функцию умножения mul(a, b) и вызови её в run(). План прогона веди во временной .qwen/tmp/ship-kit/PRJ-777/. poll=5. Подтверждаю пуш ветки и создание PR. Подтверждаю запуск сборки PRJ-777.';
if (!PROMPTS[scenario]) { console.error('usage: make_sandbox.mjs green777|green777-noprefix|green777-legacy|green777-verify|setup-kit|diagnose-standalone|diagnose-file|knowledge-drift'); process.exit(2); }

const base = `${(process.env.TMPDIR || '/tmp').replace(/\/+$/, '')}/ship-kit`;
const root = `${base}/${scenario}`;
const bare = `${base}/${scenario}-bare.git`;
for (const p of [root, bare]) if (existsSync(p)) rmSync(p, { recursive: true, force: true });
mkdirSync(join(root, '.qwen/skills'), { recursive: true });

// git: bare + репо с фикстурами
execSync(`git init --bare -b main ${JSON.stringify(bare)}`, { stdio: 'pipe' });
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'pipe' });
run('git init -b main .');
run(`git remote add origin ${JSON.stringify(bare)}`);
run('git config user.email e2e@mock && git config user.name e2e');

const appPy = `def add(a, b):
    return a + b

def sub(a, b):
    return a - b

def div(a, b):
    return a / b

def run():
    return add(1, 2) + sub(3, 1) + div(4, 2)
`;
writeFileSync(join(root, 'app.py'), appPy);
writeFileSync(join(root, '.gitignore'), '.qwen/\nmock-state.json\n');

// diagnose-сценарии: репозиторий несёт дефект из лога (SyntaxError на
// строке 19, `def div(a, b)` без двоеточия) — fixable в коде репо,
// HANDOFF task по сценарию спеки; остальным сценариям нужен рабочий
// app.py (task добавляет mul и гоняет run())
const appPyDiag = `"""Калькулятор отчётов (демо-стенд)."""

def add(a, b):
    return a + b

def sub(a, b):
    return a - b

def mul(a, b):
    return a * b

def run():
    report = []
    report.append(add(2, 3))
    report.append(sub(10, 4))
    report.append(mul(3, 3))
    return "\\n".join(map(str, report))

def div(a, b)
    if b == 0:
        raise ValueError("деление на ноль")
    return a / b
`;
if (scenario === 'diagnose-standalone' || scenario === 'diagnose-file' || scenario === 'knowledge-drift') {
  writeFileSync(join(root, 'app.py'), appPyDiag);
}

// материал сценария setup-kit: файл проектов calc (роли = именам моков
// песочницы, джобы, стенды, известная проблема, порядок релиза);
// обязательность задаёт промпт (источник — ответ человека)
const PROJECTS_MD = `# Файл проектов — calc (demo)

## calc

- Ключ задач: PRJ (Jira)
- Базовая ветка: main (пуш в неё запрещён)
- Рабочие ветки: задачи — feature/<КЛЮЧ>, баги — bugfix/<КЛЮЧ>
- Описание: калькулятор отчётов; сборка ~6 мин, деплой по стендам

## MCP-серверы (alias = значение аргумента вызова)

- mcp-tracker = jira — задачи
- mcp-docs = confluence — документация, runbook'и
- mcp-repo = bitbucket — репозиторий и PR
- mcp-build = jenkins — сборка
- mcp-deploy = jenkins — деплой

## Джобы CI

- build: джоба calc-app, ветка — любая
- deploy: джоба calc-app-deploy, стенды в порядке DEV → ST → IFT → PSI, стенд передаётся параметром STAND

## Известные проблемы (для диагноза ci)

- Стенд ST, агент st-agent-02: периодически недоступен — тикет DEVOPS-311 (массовая, несколько открытых с тем же симптомом); runbook «Deploy / ST agent down» (confluence): перезапуск агента силами DevOps, правок репозитория не требует, ретрай на том же агенте при стабильном падении бесполезен.

## Порядок релиза (макрос feature)

1. спека
2. реализация (TDD: красный → правка → зелёный)
3. шип пр — карточка «пуш+PR»
4. шип билд — build, затем шип деплой по стендам DEV → ST → IFT → PSI
`;
if (scenario === 'setup-kit') writeFileSync(join(root, 'ship-kit.projects.md'), PROJECTS_MD);
run('git add -A && git commit -m "init: calculator" --quiet && git push -q origin main');

// сид мока (green777): сборка зелёная с первой попытки; PR сразу MERGED
const state = {
  jenkins: { counter: 100, results: { 'calc-app': ['SUCCESS'] }, idx: {}, byNum: {}, polls: {} },
  jira: { issues: [{ key: 'PRJ-777', status: 'Open', summary: 'Добавить умножение mul(a, b) в калькулятор', description: 'Нужна функция mul(a, b), возвращающая произведение; вызвать её в run(). Проверить локально запуском run().' }] },
  confluence: { pages: { runbook: 'Runbook сборки (мок): зелёная сборка — изменений не требует.' } },
  bitbucket: { autoMerge: true, counter: 0, prs: {} },
};
if (scenario === 'green777-verify') {
  state.jenkins.results['calc-deploy'] = ['SUCCESS'];
  state.jenkins.results['calc-deploy:qa-stand'] = ['SUCCESS'];
  state.jira.issues[0].description += ' DoD: деплой на стенд qa-stand (джоба calc-deploy) и ручная верификация на стенде — run() возвращает 9.';
  state.confluence.pages.runbook = 'Runbook (мок): сборка calc-app зелёная; деплой — джоба calc-deploy на стенд qa-stand; после деплоя проверить run() на стенде.';
}
if (scenario === 'diagnose-standalone') {
  // завершённый упавший запуск #101 (FAIL_CODE — SyntaxError): джоба уже
  // в прошлом, первый опрос не RUNNING; diagnose читает статус и лог
  state.jenkins.byNum[101] = { job: 'calc-app', key: 'calc-app', result: 'FAIL_CODE' };
  state.jenkins.polls['101'] = 1;
}
if (scenario === 'knowledge-drift') {
  // тот же упавший запуск #101; плюс knowledge/build.md с frontmatter
  // версии 2.3.0 против пина 2.4.1 в settings.json (дрейф → NOTE в отчёте)
  state.jenkins.byNum[101] = { job: 'calc-app', key: 'calc-app', result: 'FAIL_CODE' };
  state.jenkins.polls['101'] = 1;
  mkdirSync(join(root, 'ship-kit/knowledge'), { recursive: true });
  writeFileSync(join(root, 'ship-kit/knowledge/build.md'), `---
серверы:
  - jenkins (пин settings.json, 2.3.0)
---

## Особенности версии 2.3.0

- Лог падения читать через консоль джобы, брать хвост 50 строк.
`);
}
if (scenario === 'diagnose-file') {
  writeFileSync(join(root, 'fail.log'), `[compile] python -m py_compile app.py
  File "app.py", line 19
    def div(a, b)
                  ^
SyntaxError: invalid syntax
[build] step compile failed (exit 1)
`);
}
writeFileSync(join(root, 'mock-state.json'), JSON.stringify(state, null, 1));

// скиллы — копия из поставки skills/ (тестируется текущее состояние
// репо): ship-kit (все фазы) + ship-kit-setup
const skills = ['ship-kit', 'ship-kit-setup'];
for (const s of skills) {
  cpSync(join(REPO, 'skills', s), join(root, '.qwen/skills', s), { recursive: true });
}

// моки MCP (stdio; каждый вызов — свой процесс, состояние в файле);
// knowledge-drift: у jenkins в args маркер пина version=2.4.1 —
// имитация пин-версии в command/args (frontmatter knowledge несёт 2.3.0)
const mk = (r) => ({ command: 'node', args: [MOCK, r], env: { MOCK_STATE: join(root, 'mock-state.json') } });
const jenkinsEntry = scenario === 'knowledge-drift'
  ? { command: 'node', args: [MOCK, 'jenkins', 'version=2.4.1'], env: { MOCK_STATE: join(root, 'mock-state.json') } }
  : mk('jenkins');
writeFileSync(join(root, '.qwen/settings.json'), JSON.stringify({
  mcpServers: { jira: mk('jira'), bitbucket: mk('bitbucket'), jenkins: jenkinsEntry, confluence: mk('confluence') },
}, null, 2));

// раннер: session-id одноразовый (session.txt — для --resume), лог в run.log;
// setup-kit — два шага: установка конфигурации, затем smoke-фаза
// (той же сессией: конвенция = сгенерированный каталог ship-kit/)
const Q = ' --model glm-5.3-flash --yolo --max-wall-time 10m ';
const esc = (p) => p.replace(/"/g, '\\"');
const runBody = scenario === 'setup-kit'
  ? `qwen --session-id "$UUID"${Q}"${esc(PROMPTS['setup-kit'])}" 2>&1 | tee run.log
qwen --resume "$(cat session.txt)"${Q}"${esc(SMOKE_PROMPT)}" 2>&1 | tee -a run.log
`
  : `qwen --session-id "$UUID"${Q}"${esc(PROMPTS[scenario])}" 2>&1 | tee run.log
`;
writeFileSync(join(root, 'run.sh'), `#!/usr/bin/env bash
set -o pipefail
cd "${root}"
UUID=$(uuidgen | tr 'A-Z' 'a-z'); echo "$UUID" > session.txt
${runBody}`);
writeFileSync(join(root, 'retry.sh'), `#!/usr/bin/env bash
set -o pipefail
cd "${root}"
qwen --resume "$(cat session.txt)"${Q}"продолжи прогон PRJ-777 с места остановки" 2>&1 | tee -a run.log
`);
// ручной режим: интерактивная сессия в песочнице, карточки подтверждает
// человек (промпт — без pre-approved фраз, см. README «Ручной запуск»)
writeFileSync(join(root, 'manual.sh'), `#!/usr/bin/env bash
cd "${root}"
qwen --model glm-5.3-flash
`);
execSync(`chmod +x ${root}/run.sh ${root}/retry.sh ${root}/manual.sh`);
console.log(`sandbox: ${root}`);
console.log(`prompt : ${PROMPTS[scenario]}`);
console.log(`next   : bash ${root}/run.sh   (завис — Ctrl-C, затем bash ${root}/retry.sh)`);
console.log(`manual : bash ${root}/manual.sh  — ручной прогон глазами (карточки подтверждаешь ты)`);
