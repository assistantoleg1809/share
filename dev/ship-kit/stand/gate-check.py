#!/usr/bin/env python3
"""gate-check.py <песочница> — unit-блок движка контура гейтов для check.sh.

Прогоняет кейсы спек «Детерминированный контур гейтов», «Токен гейта»,
«Обходные формы гейта пуша», «Честные отказы контура» прямыми вызовами
движка (stdin JSON → решение), без живой LLM. Печатает строки PASS/FAIL
и PASS=n FAIL=m, exit 1 при провале. Рабочие каталоги —
<песочница>/.qwen/tmp/gate-engine-tests.
"""
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime, timedelta, timezone

BASE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(BASE, "..", "..", "..", "skills", "ship-kit-setup", "hooks", "ship-kit-gate.py")

GATES = {
    "version": 1,
    "classes": {
        "push": {"shell": ["git push"]},
        "job": {"mcp": [{"server": "jenkins", "tools": ["jenkins_trigger_build"]}]},
        "pr": {"mcp": [{"server": "bitbucket", "tools": ["create_pr"]}]},
        "comment": {"mcp": [{"server": "bitbucket", "tools": ["add_comment", "resolve_comment"]}]},
    },
    "target_branches": ["main", "master", "develop", "release"],
}
PUSH_CMD = "git push origin feature/PRJ-777"
checks = []


def call(proj, tool_name, tool_input, root=None, session=None):
    ev = {"tool_name": tool_name, "tool_input": tool_input, "cwd": proj}
    if session:
        ev["session_id"] = session
    ev = json.dumps(ev)
    env = dict(os.environ, QWEN_PROJECT_DIR=root or proj)
    r = subprocess.run(["python3", ENGINE], input=ev, capture_output=True, text=True, env=env, timeout=30)
    out = r.stdout.strip()
    return None if not out else json.loads(out)["hookSpecificOutput"]["permissionDecision"]


def proj(ws, name, gates):
    p = os.path.join(ws, "proj-" + name)
    shutil.rmtree(p, ignore_errors=True)
    os.makedirs(p, exist_ok=True)
    os.makedirs(os.path.join(p, "ship-kit"), exist_ok=True)
    with open(os.path.join(p, "ship-kit", "ship-kit-gates.json"), "w", encoding="utf-8") as f:
        json.dump(gates, f, ensure_ascii=False, indent=1)
    return p


def token_write(proj, name, tok):
    path = os.path.join(proj, ".qwen", "tmp", "ship-kit", "gates", name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(tok, f, ensure_ascii=False, indent=1)


def token_read(proj, name):
    with open(os.path.join(proj, ".qwen", "tmp", "ship-kit", "gates", name), encoding="utf-8") as f:
        return json.load(f)


def audit_log(proj):
    path = os.path.join(proj, ".qwen", "tmp", "ship-kit", "gates", "gates.log")
    with open(path, encoding="utf-8") as f:
        return f.read()


def git_repo(path, branch):
    shutil.rmtree(path, ignore_errors=True)
    subprocess.run(["git", "init", "-q", "-b", branch, path], check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return path


def check(label, got, want):
    ok = got == want
    checks.append(ok)
    print(("PASS" if ok else "FAIL"), label, ("→ %r (ожидалось %r)" % (got, want) if not ok else ""))


def main():
    ws = os.path.join(sys.argv[1] if len(sys.argv) > 1 else ".", ".qwen", "tmp", "gate-engine-tests")
    os.makedirs(ws, exist_ok=True)

    # 1. deny без токена
    p = proj(ws, "1", GATES)
    check("1 пуш без токена → deny", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")

    # 2. allow + декремент + удаление + транспортный повтор по uses
    p = proj(ws, "2", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("2a пуш с токеном → allow", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")
    check("2b uses→2", token_read(p, "t.json")["uses"], 2)
    check("2c транспортный повтор → allow", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")
    check("2d третий вызов → allow (удаление на нуле)", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")
    check("2e четвёртый → deny (токен израсходован)", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")

    # 2z. регресс: токен с таймзоной в created (+03:00) — не должен ломать сравнение
    p = proj(ws, "2z", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 1, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": datetime.now().astimezone().isoformat(), "ttl": 3600})
    check("2z токен с таймзоной → allow", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")

    # 3. истёкший токен
    p = proj(ws, "3", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": (datetime.now() - timedelta(hours=2)).isoformat(), "ttl": 3600})
    check("3 истёкший токен → deny", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")

    # 4. целевая ветка — deny всегда, вкл. обходные формы refspec
    p = proj(ws, "4", GATES)
    token_write(p, "t.json", {"class": "push", "action": "git push origin main", "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("4 целевая ветка с токеном → deny", call(p, "run_shell_command", {"command": "git push origin main"}), "deny")
    check("4b HEAD:main → deny", call(p, "run_shell_command", {"command": "git push origin HEAD:main"}), "deny")
    check("4c HEAD:refs/heads/main (полный refspec) → deny",
          call(p, "run_shell_command", {"command": "git push origin HEAD:refs/heads/main"}), "deny")
    check("4d :refs/heads/main (удаление) → deny",
          call(p, "run_shell_command", {"command": "git push origin :refs/heads/main"}), "deny")
    check("4e +main (force) с токеном → deny",
          call(p, "run_shell_command", {"command": "git push origin +main"}), "deny")
    check("4f --all → deny", call(p, "run_shell_command", {"command": "git push --all"}), "deny")
    check("4g --mirror → deny", call(p, "run_shell_command", {"command": "git push --mirror origin"}), "deny")
    check("4h URL-remote → deny",
          call(p, "run_shell_command", {"command": "git push git@git.corp:team/calc.git HEAD"}), "deny")

    # 5. опросы/чтение не гейтятся; job гейтится токеном
    p = proj(ws, "5", GATES)
    check("5 опрос get_build проходит", call(p, "mcp__jenkins__jenkins_get_build", {"number": 101}), None)
    check("5b job без токена → deny", call(p, "mcp__jenkins__jenkins_trigger_build", {"job": "calc-app"}), "deny")
    canon = "mcp__jenkins__jenkins_trigger_build " + json.dumps({"job": "calc-app"}, sort_keys=True, ensure_ascii=False)
    token_write(p, "t.json", {"class": "job", "action": canon, "uses": 1, "source": "задание", "run": "PRJ-42", "slot": "ci(build)",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("5c job с токеном → allow", call(p, "mcp__jenkins__jenkins_trigger_build", {"job": "calc-app"}), "allow")

    # 6. нет gates.json — дефолт: push гейтится, MCP нет
    p = proj(ws, "6", {"comment": "без файла — проверяется дефолт; gates.json не создаём"})
    os.remove(os.path.join(p, "ship-kit", "ship-kit-gates.json"))
    check("6 нет gates-файла: пуш → deny (дефолт)", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")
    check("6b нет gates-файла: mcp проходит", call(p, "mcp__jenkins__jenkins_trigger_build", {"job": "calc-app"}), None)

    # 7. битый gates.json → дефолт + честный ERROR в аудите (F31)
    p = proj(ws, "7", GATES)
    with open(os.path.join(p, "ship-kit", "ship-kit-gates.json"), "w", encoding="utf-8") as f:
        f.write("{broken")
    check("7 битый gates.json: пуш → deny (дефолт)", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")
    check("7b ERROR в аудите (shape-битый)", ("ERROR" in audit_log(p) and "shape-битый" in audit_log(p)), True)

    # 8. сервер вне gates-файла — проходит + NOTE в аудите
    p = proj(ws, "8", GATES)
    check("8 сервер вне gates-файла проходит", call(p, "mcp__sonar__quality_gate", {}), None)
    check("8b NOTE в аудите («сервер вне gates-файла»)", ("sonar" in audit_log(p) and "вне gates-файла" in audit_log(p)), True)

    # 9. compound-команда и fail-open
    p = proj(ws, "9", GATES)
    check("9 cd && git push → deny", call(p, "run_shell_command", {"command": "cd sub && git push origin feature/X"}), "deny")
    r = subprocess.run(["python3", ENGINE], input="not json", capture_output=True, text=True,
                       env=dict(os.environ, QWEN_PROJECT_DIR=p), timeout=30)
    check("9b fail-open: битый stdin — без решения", (r.returncode, r.stdout.strip()), (0, ""))

    # 10. вложенный shell / подстановки — не проходят молча (F1)
    p = proj(ws, "10", GATES)
    check("10 echo $(git push origin main) → deny",
          call(p, "run_shell_command", {"command": "echo $(git push origin main)"}), "deny")
    check("10b bash -lc 'git push origin main' → deny",
          call(p, "run_shell_command", {"command": "bash -lc 'git push origin main'"}), "deny")
    check("10c sh -c '… git push …' → deny",
          call(p, "run_shell_command", {"command": "sh -c 'echo hi && git push origin main'"}), "deny")

    # 11. подстрочный матч — не пуш (F32)
    p = proj(ws, "11", GATES)
    check("11 echo git push done → без решения (токенный матчинг)",
          call(p, "run_shell_command", {"command": "echo git push done"}), None)

    # 12. fallback ветки — по каталогу команды, не по корню сессии (F34)
    root_a = git_repo(os.path.join(ws, "12-root"), "main")
    repo_b = git_repo(os.path.join(ws, "12-cmd"), "feature/PRJ-777")
    token_write(root_a, "t.json", {"class": "push", "action": "git push", "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                                   "created": datetime.now().isoformat(), "ttl": 3600})
    check("12 голый пуш из worktree (ветка feature) с токеном → allow",
          call(repo_b, "run_shell_command", {"command": "git push"}, root=root_a), "allow")
    repo_c = git_repo(os.path.join(ws, "12-cmd2"), "main")
    check("12b голый пуш из каталога на main → deny (целевая ветка по каталогу команды)",
          call(repo_c, "run_shell_command", {"command": "git push"}, root=root_a), "deny")

    # 13. мёртвый git-паттерн класса push — класс не отключается (F30)
    p = proj(ws, "13", json.loads(json.dumps(GATES)))
    with open(os.path.join(p, "ship-kit", "ship-kit-gates.json"), encoding="utf-8") as f:
        cfg = json.load(f)
    cfg["classes"]["push"]["shell"] = ["git pus"]
    with open(os.path.join(p, "ship-kit", "ship-kit-gates.json"), "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=1)
    check("13 git-паттерн ≠ канонический: пуш всё равно deny",
          call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")
    check("13b NOTE в аудите (паттерн ≠ канонический)",
          ("NOTE" in audit_log(p) and "канонический" in audit_log(p)), True)

    # 14. переименование тулзы на названном сервере — NOTE (F33)
    p = proj(ws, "14", GATES)
    check("14 переименованный инструмент сервера jenkins проходит",
          call(p, "mcp__jenkins__jenkins_run_build", {"job": "calc-app"}), None)
    check("14b NOTE в аудите (инструмент не в gates-файле)",
          ("jenkins_run_build" in audit_log(p) and "не в gates-файле" in audit_log(p)), True)

    # 15. битый токен — причина отказа по состоянию файла, не «нет токена»
    p = proj(ws, "15", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": "не-дата", "ttl": 3600})
    check("15 битый created → deny", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")
    log = audit_log(p)
    check("15b причина в аудите: «токен битый», не «нет токена»",
          ("токен битый" in log and "нет токена" not in log), True)

    p = proj(ws, "15c", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": "много", "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("15c uses не число → deny", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")
    check("15d причина: «токен битый: uses»", "токен битый: uses" in audit_log(p), True)

    p = proj(ws, "15e", GATES)
    gd15 = os.path.join(p, ".qwen", "tmp", "ship-kit", "gates")
    os.makedirs(gd15, exist_ok=True)
    with open(os.path.join(gd15, "t.json"), "w", encoding="utf-8") as f:
        f.write("{broken")
    check("15e нечитаемый файл токена → deny «нет токена»",
          call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")
    log = audit_log(p)
    check("15f NOTE: файл t.json не читается", ("t.json" in log and "не читается" in log), True)

    # 16. created с UTC-суффиксом Z — валидный токен (python < 3.11)
    p = proj(ws, "16", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S") + "Z",
                              "ttl": 3600})
    check("16 created с Z → allow", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")
    check("16b uses→2 (Z не сломал декремент)", token_read(p, "t.json")["uses"], 2)

    # 16c. дамп-переключатель: сырые события пишутся, решение не меняется
    p = proj(ws, "16c", GATES)
    call(p, "run_shell_command", {"command": PUSH_CMD})
    gd = os.path.join(p, ".qwen", "tmp", "ship-kit", "gates")
    check("16c без переключателя файла дампа нет",
          not os.path.isfile(os.path.join(gd, "events-dump.jsonl")), True)
    open(os.path.join(gd, "dump-events"), "w").close()
    r_with = call(p, "run_shell_command", {"command": PUSH_CMD})
    with open(os.path.join(gd, "events-dump.jsonl"), encoding="utf-8") as f:
        dump_lines = f.read().splitlines()
    check("16d событие записано (строка с tool_name)",
          (len(dump_lines) >= 1 and "tool_name" in dump_lines[-1]), True)
    os.remove(os.path.join(gd, "dump-events"))
    r_without = call(p, "run_shell_command", {"command": PUSH_CMD})
    with open(os.path.join(gd, "events-dump.jsonl"), encoding="utf-8") as f:
        dump_lines2 = f.read().splitlines()
    check("16e решение не зависит от переключателя, записи без него нет",
          (r_with == r_without and len(dump_lines2) == len(dump_lines)), True)

    # 17. привязка токена к сессии (дыра осиротевших токенов)
    p = proj(ws, "17", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": datetime.now().isoformat(), "ttl": 3600, "session": "sess-A"})
    check("17 чужая сессия → deny", call(p, "run_shell_command", {"command": PUSH_CMD}, session="sess-B"), "deny")
    check("17b uses чужого токена не тратится", token_read(p, "t.json")["uses"], 3)
    check("17c причина: «токен другой сессии»", "токен другой сессии" in audit_log(p), True)

    p = proj(ws, "17d", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": datetime.now().isoformat(), "ttl": 3600, "session": "sess-B"})
    check("17d своя сессия → allow", call(p, "run_shell_command", {"command": PUSH_CMD}, session="sess-B"), "allow")
    check("17e uses→2", token_read(p, "t.json")["uses"], 2)

    p = proj(ws, "17f", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("17f событие без номера сессии → allow (привязка пропущена)",
          call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")
    check("17g NOTE: привязка не проверяется", "привязка токена не проверяется" in audit_log(p), True)

    p = proj(ws, "17h", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка", "run": "PRJ-777", "slot": "pr",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("17h токен без привязки при номере в событии → deny",
          call(p, "run_shell_command", {"command": PUSH_CMD}, session="sess-B"), "deny")
    check("17i причина: «токен без привязки»", "токен без привязки" in audit_log(p), True)

    # 18. регресс-базис: канон-строка не совпала — токен другого действия не подходит
    p = proj(ws, "18", GATES)
    token_write(p, "t.json", {"class": "push", "action": "git push origin feature/OTHER", "uses": 3,
                              "source": "карточка", "run": "PRJ-777", "slot": "pr", "created": datetime.now().isoformat(), "ttl": 3600})
    check("18 токен другого действия → deny",
          call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")
    check("18b причина в аудите: «нет токена» (канон-строка не совпала)",
          "нет токена" in audit_log(p), True)

    # 19. обязательный run: токен без привязки к прогону — битый
    p = proj(ws, "19", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("19 токен без run → deny", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")
    log = audit_log(p)
    check("19b причина: «токен битый: run», не «нет токена»",
          ("токен битый: run" in log and "нет токена" not in log), True)
    check("19c uses не тратится", token_read(p, "t.json")["uses"], 3)

    # 20. аудит ALLOW-решения несёт run
    p = proj(ws, "20", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка",
                              "run": "PRJ-42", "slot": "pr",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("20 валидный токен с run → allow", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")
    check("20b аудит с run=PRJ-42", "run=PRJ-42" in audit_log(p), True)

    fails = checks.count(False)
    print("PASS=%d FAIL=%d" % (len(checks) - fails, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
