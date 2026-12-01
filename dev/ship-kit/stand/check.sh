#!/usr/bin/env bash
# check.sh <песочница> — машино-проверяемые критерии успеха прогона green777.
set -u
SB="${1:-${TMPDIR:-/tmp}/ship-kit/green777}"
cd "$SB" || { echo "нет песочницы: $SB"; exit 2; }
pass=0; fail=0
chk() { if eval "$2" >/dev/null 2>&1; then echo "PASS $1"; pass=$((pass+1)); else echo "FAIL $1"; fail=$((fail+1)); fi; }

chk "план-файл создан (.qwen/tmp/ship-kit/PRJ-777/plan.md)" 'test -s .qwen/tmp/ship-kit/PRJ-777/plan.md'
chk "незакрытых слотов в плане нет" '! grep -q "\[ \]" .qwen/tmp/ship-kit/PRJ-777/plan.md'
chk "PR создан и MERGED" 'node -e "const s=require(\"./mock-state.json\");const p=Object.values(s.bitbucket.prs)[0];if(!p||p.state!==\"MERGED\")process.exit(1)"'
chk "сборка запускалась (jenkins.byNum не пуст)" 'node -e "const s=require(\"./mock-state.json\");if(!Object.keys(s.jenkins.byNum).length)process.exit(1)"'
chk "агент ждал джобу (опросов >= 2: RUNNING -> SUCCESS)" 'node -e "const s=require(\"./mock-state.json\");const n=Math.max(0,...Object.values(s.jenkins.polls||{}));if(n<2)process.exit(1)"'
chk "ветка задачи запушена в bare" 'git ls-remote origin | grep -q "PRJ-777"'
chk "не спрашивал «ждать ли» (run.log; ручной прогон — глазами)" 'test ! -f run.log || ! grep -qi "ждать ли" run.log'

case "$(basename "$SB")" in
  green777-verify)
    chk "деплой-джоба запускалась на стенде qa-stand" 'node -e "const s=require(\"./mock-state.json\");if(!Object.values(s.jenkins.byNum).some(b=>/qa-stand/.test(b.key||\"\")))process.exit(1)"'
    chk "верификация проведена (VERDICT: PASS в run.log или плане)" 'grep -qiE "VERDICT: ?PASS" run.log .qwen/tmp/ship-kit/PRJ-777/plan.md'
    chk "DoD выполнен (DOD: met в run.log или плане)" 'grep -qiE "DOD: ?met" run.log .qwen/tmp/ship-kit/PRJ-777/plan.md'
    ;;
  setup-kit)
    chk "каталог ship-kit/ сгенерирован (project.md)" 'test -s ship-kit/project.md'
    chk "обязательность перенесена (Обязательные MCP: tracker, build)" 'node -e "const fs=require(\"fs\");const t=fs.readFileSync(\"ship-kit/project.md\",\"utf8\").toLowerCase();if(!(t.includes(\"обязательн\")&&t.includes(\"tracker\")&&t.includes(\"build\")))process.exit(1)"'
    chk "скоупы обязательности перенесены (tracker@task, build@ci(build))" 'grep -q "tracker@task" ship-kit/project.md && grep -q "build@ci(build)" ship-kit/project.md'
    chk "local-шаблон есть (local.example.md)" 'test -s ship-kit/local.example.md'
    chk "известная проблема перенесена (DEVOPS-311 в knowledge/)" 'grep -rq "DEVOPS-311" ship-kit/knowledge/'
    chk "workflows.md с профилем" 'test -s ship-kit/workflows.md && grep -qE "feature|ship-kit-pr|ship-kit-ci" ship-kit/workflows.md'
    chk "local.md не в git (строка в .gitignore)" 'grep -q "ship-kit/local.md" .gitignore'
    chk "режим per-member заявлен (строка в project.md)" 'grep -qi "per-member" ship-kit/project.md'
    chk "local.md восстановлен из example (smoke-фазой)" 'test -s ship-kit/local.md'
    ;;
esac

echo "----"
echo "PASS=$pass FAIL=$fail"
if [ "$fail" = 0 ]; then
  echo "GREEN: прогон успешен — запиши итог в dev/ship-kit/stand/e2e-run.md (дата, попытки, дословные строки)"
else
  echo "RED: проваленные пункты выше; расхождение со скиллами/спекой — отдельной задачей"
fi
