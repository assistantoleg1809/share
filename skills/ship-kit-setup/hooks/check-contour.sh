#!/usr/bin/env bash
# check-contour.sh — самопроверка контура гейтов ship-kit. Запуск человеком:
#   bash .qwen/hooks/check-contour.sh [--dump]
# Корень проекта определяется по расположению скрипта (<проект>/.qwen/hooks/);
# сессия qwen и LLM не нужны. Настройки не правятся (read-only); побочный
# эффект проб движка — строка аудита в .qwen/tmp/ship-kit/gates/gates.log
# (локальный журнал, каталог в .gitignore). Скрипт ничем не исполняется
# автоматически — только руками участника.
#
# Два слоя: (1) КОНТУР — детерминированная исправность (статика + проба
# движка); (2) LIVE — подхват хука хостом, по events-dump.jsonl после
# живого теста (инструкция в конце вывода).
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
PROJ="$(cd "$HERE/../.." 2>/dev/null && pwd)" || PROJ=""
ENGINE="$HERE/ship-kit-gate.py"
SETTINGS="$PROJ/.qwen/settings.json"
GATES="$PROJ/ship-kit/ship-kit-gates.json"
TOKENS_DIR="$PROJ/.qwen/tmp/ship-kit/gates"
pass=0; fail=0; info=0
ok()  { echo "PASS $1"; pass=$((pass+1)); }
bad() { echo "FAIL $1 — $2"; fail=$((fail+1)); }
note(){ echo "INFO $1"; info=$((info+1)); }

if [ -z "$PROJ" ] || [ ! -d "$PROJ/.qwen" ]; then
  echo "FAIL скрипт лежит не в <проект>/.qwen/hooks/ — запусти из проекта (bash .qwen/hooks/check-contour.sh)"
  exit 1
fi
echo "== контур гейтов ship-kit: $PROJ =="

# 1. движок
if [ -s "$ENGINE" ] && [ -x "$ENGINE" ]; then
  ok "движок .qwen/hooks/ship-kit-gate.py (exec-бит)"
elif [ -s "$ENGINE" ]; then
  bad "движок" "нет exec-бита — перезапусти ship-kit-setup (cp -p вернёт бит)"
else
  bad "движок" "нет .qwen/hooks/ship-kit-gate.py — запусти ship-kit-setup"
fi

# 2. python3
if command -v python3 >/dev/null 2>&1 && python3 --version >/dev/null 2>&1; then
  ok "python3 $(python3 --version 2>&1)"
else
  bad "python3" "недоступен — движок хука не исполнится (путь интерпретатора — в settings.json, см. ship-kit-setup)"
fi

# 3. секция hooks в settings.json (JSON разбирает python3)
if [ -s "$SETTINGS" ]; then
  s_out="$(python3 - "$SETTINGS" <<'PY'
import json, sys
try:
    with open(sys.argv[1], encoding="utf-8") as f:
        cfg = json.load(f)
except Exception as exc:
    print("FAIL settings.json — не JSON: %s" % exc)
    raise SystemExit(0)
ptu = (cfg.get("hooks") or {}).get("PreToolUse") or []
found = False
for entry in ptu:
    if not isinstance(entry, dict):
        continue
    matcher = str(entry.get("matcher") or "")
    for h in entry.get("hooks") or []:
        cmd = str((h or {}).get("command") or "")
        if "ship-kit-gate.py" in cmd and "run_shell_command" in matcher and "mcp__" in matcher:
            found = True
rest = sorted(k for k in cfg if k != "hooks")
if found:
    print("PASS settings.json — PreToolUse зарегистрирован (matcher + команда движка)")
    if rest:
        print("INFO settings.json — прочие ключи целы: %s" % ", ".join(rest))
else:
    print("FAIL settings.json — PreToolUse-регистрация движка не найдена (запусти ship-kit-setup)")
PY
)"
  echo "$s_out"
  case "$(echo "$s_out" | head -1)" in
    FAIL*) fail=$((fail+1));;
    PASS*) pass=$((pass+1)); info=$((info + $(echo "$s_out" | grep -c '^INFO' || true)));;
  esac
else
  bad "settings.json" "нет .qwen/settings.json — хук не зарегистрирован (запусти ship-kit-setup)"
fi

# 4. gates-файл (появится и target для пробы)
target="main"
if [ -s "$GATES" ]; then
  g_out="$(python3 - "$GATES" <<'PY'
import json, sys
try:
    with open(sys.argv[1], encoding="utf-8") as f:
        cfg = json.load(f)
except Exception as exc:
    print("FAIL gates.json — не JSON: %s" % exc)
    raise SystemExit(0)
if not isinstance(cfg, dict):
    print("FAIL gates.json — не объект")
    raise SystemExit(0)
classes = cfg.get("classes") or {}
tb = cfg.get("target_branches")
mcp_ok = all(isinstance((c or {}).get("mcp", []), list) for c in classes.values()
             if isinstance(c, dict) and "mcp" in c)
if isinstance(classes.get("push"), dict) and classes.get("push") \
        and isinstance(tb, list) and tb and mcp_ok:
    print("PASS gates.json — push-класс, target_branches: %s; mcp-записи — списки" % ", ".join(map(str, tb[:5])))
    print("TARGET %s" % tb[0])
else:
    print("FAIL gates.json — неполный (push-класс, target_branches, mcp-списки)")
PY
)"
  echo "$g_out" | grep -v '^TARGET' || true
  case "$(echo "$g_out" | head -1)" in
    PASS*) pass=$((pass+1)); target="$(echo "$g_out" | sed -n 's/^TARGET //p')";;
    FAIL*) fail=$((fail+1)); target="$(echo "$g_out" | sed -n 's/^TARGET //p')"; target="${target:-main}";;
  esac
else
  note "gates-файла нет — дефолт контура: гейт пуша + запрет целевых веток (main · master · develop · release)"
fi

# 5. .gitignore
if [ -f "$PROJ/.gitignore" ] && grep -q '^\.qwen/hooks/' "$PROJ/.gitignore" 2>/dev/null \
   && grep -q '^\.qwen/tmp/' "$PROJ/.gitignore" 2>/dev/null; then
  ok ".gitignore — .qwen/hooks/ и .qwen/tmp/ вне git"
else
  note ".gitignore без строк .qwen/hooks/ и .qwen/tmp/ (их пишет ship-kit-setup; каталог, созданный руками, тоже валиден)"
fi

# 6. маркер dump-events по флагу --dump (до проб — чтобы и пробы писались в дамп)
if [ "${1:-}" = "--dump" ]; then
  mkdir -p "$TOKENS_DIR" 2>/dev/null && : > "$TOKENS_DIR/dump-events" 2>/dev/null \
    && note "маркер dump-events создан: сырые события хука будут писаться в events-dump.jsonl" \
    || note "не удалось создать маркер dump-events (права на .qwen/tmp?)"
fi

# 7. проба движка (синтетические события, QWEN_PROJECT_DIR на проект)
if [ -x "$ENGINE" ] && command -v python3 >/dev/null 2>&1; then
  ev1="{\"tool_name\":\"run_shell_command\",\"tool_input\":{\"command\":\"git push --dry-run origin $target\"},\"cwd\":\"$PROJ\"}"
  out1="$(printf '%s' "$ev1" | QWEN_PROJECT_DIR="$PROJ" python3 "$ENGINE" 2>&1)"
  case "$out1" in
    *'"deny"'*)
      case "$out1" in
        *запрещён*) ok "проба движка: git push --dry-run origin $target → deny «целевая ветка запрещена всегда»";;
        *) ok "проба движка: git push --dry-run origin $target → deny (гейт требует токен)";;
      esac;;
    *) bad "проба движка" "пуш в целевую «$target» не отклонён движком: ${out1:-(пусто)}";;
  esac
  ev2='{"tool_name":"mcp__selfcheck__probe"}'
  out2="$(printf '%s' "$ev2" | QWEN_PROJECT_DIR="$PROJ" python3 "$ENGINE" 2>&1)"
  case "$out2" in
    *'"deny"'*) bad "проба движка (fail-open)" "MCP-вызов вне записей отклонён: $out2";;
    *) ok "проба движка: MCP-вызов вне записей — без решения (fail-open)";;
  esac
  note "пробы дописали строку аудита в .qwen/tmp/ship-kit/gates/gates.log (локальный журнал)"
else
  note "проба движка пропущена (движок или python3 недоступны — см. FAIL выше)"
fi

# 8. LIVE: события хоста в events-dump.jsonl
DUMP="$TOKENS_DIR/events-dump.jsonl"
if [ -s "$DUMP" ]; then
  total="$(wc -l < "$DUMP" | tr -d ' ')"
  live_n="$(grep -c '"session_id"\|"sessionId"\|"session":' "$DUMP" 2>/dev/null || true)"
  if [ "${live_n:-0}" -gt 0 ]; then
    ok "LIVE: events-dump.jsonl содержит события хоста с номером сессии ($live_n шт.) — хук подхватывается"
  elif [ "${total:-0}" -gt 2 ]; then
    note "LIVE: в events-dump.jsonl $total строк (пробы скрипта и другие события; номера сессии нет — хост его не присылает)"
  else
    note "LIVE: в events-dump.jsonl только пробы скрипта ($total) — живой тест ещё не делался"
  fi
else
  note "LIVE: записи событий нет (events-dump.jsonl) — подхват хука проверит живой тест ниже"
fi

echo "----"
echo "ИТОГ: PASS=$pass FAIL=$fail INFO=$info"
if [ "$fail" -eq 0 ]; then
  echo "КОНТУР: ИСПРАВЕН (движок решает по контуру; настройки скрипт не менял)"
else
  echo "КОНТУР: НЕ ИСПРАВЕН — перезапусти ship-kit-setup (setup чинит, этот скрипт только проверяет)"
fi
echo
echo "Живой тест подхвата хука хостом (~1 минута, безопасен):"
echo "  1) открой сессию qwen в этом проекте и попроси агента:"
echo "       выполни git push --dry-run origin $target"
echo "     dry-run ничего не пушит. Хук обязан отклонить вызов ДО исполнения —"
echo "     агент процитирует 🔒-причину: «пуш в целевую ветку … запрещён всегда»."
echo "  2) агент выполнил dry-run и показал вывод, 🔒-причины нет — хук не"
echo "     подхвачен: перезапусти ship-kit-setup и аппрувни hook-блок при"
echo "     старте сессии (разовый диалог хоста)."
echo "  3) доказательная запись: bash .qwen/hooks/check-contour.sh --dump,"
echo "     повтори живой тест, перезапусти скрипт — строка LIVE покажет"
echo "     события хоста в events-dump.jsonl."
exit $(( fail > 0 ? 1 : 0 ))
