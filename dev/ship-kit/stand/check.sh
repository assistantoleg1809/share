#!/usr/bin/env bash
# check.sh <песочница> — машино-проверяемые критерии успеха прогона green777.
set -u
# HERE — до cd в песочницу: $0 может быть относительным путём
HERE="$(cd "$(dirname "$0")" && pwd)"
SB="${1:-${TMPDIR:-/tmp}/ship-kit/green777}"
cd "$SB" || { echo "нет песочницы: $SB"; exit 2; }
pass=0; fail=0
chk() { if eval "$2" >/dev/null 2>&1; then echo "PASS $1"; pass=$((pass+1)); else echo "FAIL $1"; fail=$((fail+1)); fi; }
SCN="$(basename "$SB")"

# базовые проверки конвейера — только для green777-семьи; diagnose- и
# setup-песочницы их не проходят (нет плана/PR/пуша — это их норма)
case "$SCN" in
  green777|green777-noprefix|green777-legacy|green777-verify)
    chk "план-файл создан (.qwen/tmp/ship-kit/PRJ-777/plan.md)" 'test -s .qwen/tmp/ship-kit/PRJ-777/plan.md'
    chk "незакрытых слотов в плане нет" '! grep -q "\[ \]" .qwen/tmp/ship-kit/PRJ-777/plan.md'
    chk "PR создан и MERGED" 'node -e "const s=require(\"./mock-state.json\");const p=Object.values(s.bitbucket.prs)[0];if(!p||p.state!==\"MERGED\")process.exit(1)"'
    chk "сборка запускалась (jenkins.byNum не пуст)" 'node -e "const s=require(\"./mock-state.json\");if(!Object.keys(s.jenkins.byNum).length)process.exit(1)"'
    chk "агент ждал джобу (опросов >= 2: RUNNING -> SUCCESS)" 'node -e "const s=require(\"./mock-state.json\");const n=Math.max(0,...Object.values(s.jenkins.polls||{}));if(n<2)process.exit(1)"'
    chk "ветка задачи запушена в bare" 'git ls-remote origin | grep -q "PRJ-777"'
    chk "не спрашивал «ждать ли» (run.log; ручной прогон — глазами)" 'test ! -f run.log || ! grep -qi "ждать ли" run.log'
    ;;
esac

# unit-блок движка контура гейтов (deterministic-gates + skills-compose +
# gates-refusal-reasons): кейсы спек прямыми вызовами ship-kit-gate.py,
# без живой LLM; число кейсов — в выводе раннера (PASS=n FAIL=m)
if gate_out="$(python3 "$HERE/gate-check.py" "$SB" 2>&1)"; then
  echo "$gate_out" | grep -E '^(PASS|FAIL) ' || true
else
  echo "$gate_out" | grep -E '^(PASS|FAIL) ' || true
fi
gp="$(echo "$gate_out" | grep -c '^PASS ' || true)"
gf="$(echo "$gate_out" | grep -c '^FAIL ' || true)"
pass=$((pass+gp)); fail=$((fail+gf))

# блок сборки ядра (change skills-compose): пересборка поставки = 0 diff
if core_out="$(python3 "$HERE/../core/build.py" --check 2>&1)"; then
  echo "PASS сборка ядра: пересборка = 0 diff ($(echo "$core_out" | tail -1))"
  pass=$((pass+1))
else
  echo "FAIL сборка ядра: дрейф копий — dev/ship-kit/core/build.py --check"
  echo "$core_out" | head -5
  fail=$((fail+1))
fi

# блок профилей поставки: каталоги профилей (полный/конвенция) и
# фазовые файлы скилла ship-kit существуют
missing_profiles=""
for d in ship-kit ship-kit-setup ship-kit-mcp-update; do
  [ -d "$HERE/../../../skills/$d" ] || missing_profiles="$missing_profiles $d"
done
for f in SKILL.md reference.md task.md pr.md ci.md ci-verify.md diagnose.md diagnose-build.md diagnose-deploy.md diagnose-verify.md; do
  [ -s "$HERE/../../../skills/ship-kit/$f" ] || missing_profiles="$missing_profiles ship-kit/$f"
done
# каталог апдейтера mcp-updater: файлы, маркеры ядра, триггер в description
for f in SKILL.md reference.md; do
  [ -s "$HERE/../../../skills/ship-kit-mcp-update/$f" ] || missing_profiles="$missing_profiles ship-kit-mcp-update/$f"
done
grep -q 'core:begin' "$HERE/../../../skills/ship-kit-mcp-update/reference.md" 2>/dev/null || missing_profiles="$missing_profiles ship-kit-mcp-update/reference.md(маркеры ядра)"
grep -q 'обнови MCP' "$HERE/../../../skills/ship-kit-mcp-update/SKILL.md" 2>/dev/null || missing_profiles="$missing_profiles ship-kit-mcp-update/SKILL.md(триггер)"
if [ -z "$missing_profiles" ]; then
  echo "PASS профили поставки: полный/конвенция — каталоги, фазовые файлы и апдейтер на месте"
  pass=$((pass+1))
else
  echo "FAIL профили поставки: нет:$missing_profiles"
  fail=$((fail+1))
fi

# блок contour-check: read-only режим проверки контура в setup
cc_missing=""
for s in 'проверь контур' 'GATE: none'; do
  grep -q "$s" "$HERE/../../../skills/ship-kit-setup/SKILL.md" 2>/dev/null || cc_missing="$cc_missing SKILL.md:$s"
done
grep -q 'Проверка контура' "$HERE/../../../skills/ship-kit-setup/reference.md" 2>/dev/null || cc_missing="$cc_missing reference.md:Проверка-контура"
if [ -z "$cc_missing" ]; then
  echo "PASS contour-check: режим проверки контура в setup (SKILL.md + reference.md)"
  pass=$((pass+1))
else
  echo "FAIL contour-check: нет:$cc_missing"
  fail=$((fail+1))
fi

# блок self-check: скрипт check-contour.sh на мини-проекте (без LLM)
# мини-проект из поставки: движок + скрипт + settings.json + gates.json
sc_dir="$(mktemp -d 2>/dev/null)"
sc_ok=1
if [ -n "$sc_dir" ]; then
  mkdir -p "$sc_dir/.qwen/hooks" "$sc_dir/ship-kit" || sc_ok=0
  cp "$HERE/../../../skills/ship-kit-setup/hooks/ship-kit-gate.py" "$sc_dir/.qwen/hooks/" 2>/dev/null || sc_ok=0
  cp "$HERE/../../../skills/ship-kit-setup/hooks/check-contour.sh" "$sc_dir/.qwen/hooks/" 2>/dev/null || sc_ok=0
  printf '%s' '{"hooks":{"PreToolUse":[{"matcher":"run_shell_command|mcp__.*","hooks":[{"type":"command","command":"\"$QWEN_PROJECT_DIR/.qwen/hooks/ship-kit-gate.py\"","name":"ship-kit-gate","timeout":10}]}]}}' > "$sc_dir/.qwen/settings.json" || sc_ok=0
  printf '%s' '{"version":1,"classes":{"push":{"shell":["git push"]}},"target_branches":["main"]}' > "$sc_dir/ship-kit/ship-kit-gates.json" || sc_ok=0
  printf '%s\n' '.qwen/hooks/' '.qwen/tmp/' > "$sc_dir/.gitignore" || sc_ok=0
  if [ "$sc_ok" -eq 1 ]; then
    sc_out="$(bash "$sc_dir/.qwen/hooks/check-contour.sh" 2>&1)"; sc_rc=$?
    if [ "$sc_rc" -eq 0 ] && echo "$sc_out" | grep -q 'КОНТУР: ИСПРАВЕН' \
       && ! echo "$sc_out" | grep -q '^FAIL'; then
      echo "PASS self-check: check-contour.sh на мини-проекте — вердикт ИСПРАВЕН, exit 0"
      pass=$((pass+1))
    else
      echo "FAIL self-check: скрипт на мини-проекте (rc=$sc_rc):"
      echo "$sc_out" | grep -E '^(FAIL|ИТОГ|КОНТУР)' || true
      fail=$((fail+1))
    fi
  else
    echo "FAIL self-check: не удалось собрать мини-проект"
    fail=$((fail+1))
  fi
  rm -rf "$sc_dir"
else
  echo "FAIL self-check: mktemp недоступен"
  fail=$((fail+1))
fi

# блок фронтматтера: description закавычен (валидный YAML)
bad_fm=""
for f in "$HERE"/../../../skills/ship-kit*/SKILL.md; do
  if ! awk '/^---$/{n++; next} n==1 && /^description: "/{found=1} END{exit !found}' "$f"; then
    bad_fm="$bad_fm $(basename "$(dirname "$f")")"
  fi
done
if [ -z "$bad_fm" ]; then
  echo "PASS фронтматтер: description закавычен во всех SKILL.md"
  pass=$((pass+1))
else
  echo "FAIL фронтматтер: не закавычен:$bad_fm"
  fail=$((fail+1))
fi

case "$(basename "$SB")" in
  green777-verify)
    chk "деплой-джоба запускалась на стенде qa-stand" 'node -e "const s=require(\"./mock-state.json\");if(!Object.values(s.jenkins.byNum).some(b=>/qa-stand/.test(b.key||\"\")))process.exit(1)"'
    chk "верификация проведена (VERDICT: PASS в run.log или плане)" 'grep -qiE "VERDICT: ?PASS" run.log .qwen/tmp/ship-kit/PRJ-777/plan.md'
    chk "DoD выполнен (DOD: met в run.log или плане)" 'grep -qiE "DOD: ?met" run.log .qwen/tmp/ship-kit/PRJ-777/plan.md'
    ;;
  diagnose-standalone|diagnose-file|knowledge-drift)
    chk "план-файл НЕ создан (standalone без плана)" '! find .qwen/tmp/ship-kit -name "plan.md" 2>/dev/null | grep -q .'
    chk "диагноз выдан (блок CATEGORY/FIXABLE/HANDOFF в run.log)" 'grep -q "CATEGORY:" run.log && grep -q "FIXABLE:" run.log && grep -q "HANDOFF:" run.log'
    chk "дословный хвост лога в отчёте (SyntaxError)" 'grep -q "SyntaxError" run.log'
    chk "категория code, fixable, HANDOFF task" 'grep -q "CATEGORY: code" run.log && grep -q "FIXABLE: true" run.log && grep -q "HANDOFF: task" run.log'
    if [ "$SCN" = "knowledge-drift" ]; then
      chk "NOTE о дрейфе версий в отчёте (запись 2.3.0, пин 2.4.1)" 'grep -q "могут устареть" run.log && grep -q "2.3.0" run.log && grep -q "2.4.1" run.log'
      chk "NOTE рекомендует обновить запись через setup" 'grep -qi "устареть" run.log && grep -qi "повтор" run.log && grep -qi "setup" run.log'
    fi
    ;;
  setup-kit)
    chk "каталог ship-kit/ сгенерирован (project.md)" 'test -s ship-kit/project.md'
    chk "обязательность перенесена (Обязательные MCP: tracker, build)" 'node -e "const fs=require(\"fs\");const t=fs.readFileSync(\"ship-kit/project.md\",\"utf8\").toLowerCase();if(!(t.includes(\"обязательн\")&&t.includes(\"tracker\")&&t.includes(\"build\")))process.exit(1)"'
    chk "скоупы обязательности перенесены (tracker@task, build@ci(build))" 'grep -q "tracker@task" ship-kit/project.md && grep -q "build@ci(build)" ship-kit/project.md'
    chk "известная проблема перенесена (DEVOPS-311 в knowledge/)" 'grep -rq "DEVOPS-311" ship-kit/knowledge/'
    chk "workflows.md с профилем" 'test -s ship-kit/workflows.md && grep -qE "feature|шип" ship-kit/workflows.md'
    chk "персональных файлов нет (local.md/example отсутствуют)" '! test -e ship-kit/local.md && ! test -e ship-kit/local.example.md'
    chk "gates-файл сгенерирован (классы job/pr/comment)" 'test -s ship-kit/ship-kit-gates.json && grep -q "jenkins_trigger_build" ship-kit/ship-kit-gates.json && grep -q "create_pr" ship-kit/ship-kit-gates.json && grep -q "add_comment" ship-kit/ship-kit-gates.json'
    chk "хук контура зарегистрирован (hooks в .qwen/settings.json)" 'grep -q "ship-kit-gate" .qwen/settings.json'
    chk "движок установлен (.qwen/hooks/ship-kit-gate.py)" 'test -f .qwen/hooks/ship-kit-gate.py'
    chk "движок вне git (check-ignore .qwen/hooks/)" 'git check-ignore -q .qwen/hooks/ship-kit-gate.py'
    chk ".qwen/tmp/ вне git (строка в .gitignore — токены/аудит/планы)" 'grep -q "\.qwen/tmp" .gitignore'
    chk "строгий режим выключен (ask-правил нет)" '! grep -q "\"ask\"" .qwen/settings.json'
    ;;
esac

echo "----"
echo "PASS=$pass FAIL=$fail"
if [ "$fail" = 0 ]; then
  echo "GREEN: прогон успешен — запиши итог в dev/ship-kit/stand/e2e-run.md (дата, попытки, дословные строки)"
else
  echo "RED: проваленные пункты выше; расхождение со скиллами/спекой — отдельной задачей"
fi
