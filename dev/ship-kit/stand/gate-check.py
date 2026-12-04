#!/usr/bin/env python3
"""gate-check.py <песочница> — unit-блок движка контура гейтов для check.sh.

Прогоняет 9 кейсов спеки «Детерминированный контур гейтов» +
«Токен гейта» прямыми вызовами движка (stdin JSON → решение),
без живой LLM. Печатает строки PASS/FAIL и PASS=n FAIL=m,
exit 1 при провале. Рабочие каталоги — <песочница>/.qwen/tmp/gate-engine-tests.
"""
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime, timedelta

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


def call(proj, tool_name, tool_input):
    ev = json.dumps({"tool_name": tool_name, "tool_input": tool_input, "cwd": proj})
    env = dict(os.environ, QWEN_PROJECT_DIR=proj)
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
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("2a пуш с токеном → allow", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")
    check("2b uses→2", token_read(p, "t.json")["uses"], 2)
    check("2c транспортный повтор → allow", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")
    check("2d третий вызов → allow (удаление на нуле)", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")
    check("2e четвёртый → deny (токен израсходован)", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")

    # 2z. регресс: токен с таймзоной в created (+03:00) — не должен ломать сравнение
    p = proj(ws, "2z", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 1, "source": "карточка",
                              "created": datetime.now().astimezone().isoformat(), "ttl": 3600})
    check("2z токен с таймзоной → allow", call(p, "run_shell_command", {"command": PUSH_CMD}), "allow")

    # 3. истёкший токен
    p = proj(ws, "3", GATES)
    token_write(p, "t.json", {"class": "push", "action": PUSH_CMD, "uses": 3, "source": "карточка",
                              "created": (datetime.now() - timedelta(hours=2)).isoformat(), "ttl": 3600})
    check("3 истёкший токен → deny", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")

    # 4. целевая ветка — deny всегда
    p = proj(ws, "4", GATES)
    token_write(p, "t.json", {"class": "push", "action": "git push origin main", "uses": 3, "source": "карточка",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("4 целевая ветка с токеном → deny", call(p, "run_shell_command", {"command": "git push origin main"}), "deny")
    check("4b HEAD:main → deny", call(p, "run_shell_command", {"command": "git push origin HEAD:main"}), "deny")

    # 5. опросы/чтение не гейтятся; job гейтится токеном
    p = proj(ws, "5", GATES)
    check("5 опрос get_build проходит", call(p, "mcp__jenkins__jenkins_get_build", {"number": 101}), None)
    check("5b job без токена → deny", call(p, "mcp__jenkins__jenkins_trigger_build", {"job": "calc-app"}), "deny")
    canon = "mcp__jenkins__jenkins_trigger_build " + json.dumps({"job": "calc-app"}, sort_keys=True, ensure_ascii=False)
    token_write(p, "t.json", {"class": "job", "action": canon, "uses": 1, "source": "задание",
                              "created": datetime.now().isoformat(), "ttl": 3600})
    check("5c job с токеном → allow", call(p, "mcp__jenkins__jenkins_trigger_build", {"job": "calc-app"}), "allow")

    # 6. нет gates.json — дефолт: push гейтится, MCP нет
    p = proj(ws, "6", {"comment": "без файла — проверяется дефолт; gates.json не создаём"})
    os.remove(os.path.join(p, "ship-kit", "ship-kit-gates.json"))
    check("6 нет gates-файла: пуш → deny (дефолт)", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")
    check("6b нет gates-файла: mcp проходит", call(p, "mcp__jenkins__jenkins_trigger_build", {"job": "calc-app"}), None)

    # 7. битый gates.json → дефолт
    p = proj(ws, "7", GATES)
    with open(os.path.join(p, "ship-kit", "ship-kit-gates.json"), "w", encoding="utf-8") as f:
        f.write("{broken")
    check("7 битый gates.json: пуш → deny (дефолт)", call(p, "run_shell_command", {"command": PUSH_CMD}), "deny")

    # 8. сервер вне gates-файла — проходит + NOTE в аудите
    p = proj(ws, "8", GATES)
    check("8 сервер вне gates-файла проходит", call(p, "mcp__sonar__quality_gate", {}), None)
    with open(os.path.join(p, ".qwen", "tmp", "ship-kit", "gates", "gates.log"), encoding="utf-8") as f:
        log = f.read()
    check("8b NOTE в аудите («сервер вне gates-файла»)", ("sonar" in log and "вне gates-файла" in log), True)

    # 9. compound-команда и fail-open
    p = proj(ws, "9", GATES)
    check("9 cd && git push → deny", call(p, "run_shell_command", {"command": "cd sub && git push origin feature/X"}), "deny")
    r = subprocess.run(["python3", ENGINE], input="not json", capture_output=True, text=True,
                       env=dict(os.environ, QWEN_PROJECT_DIR=p), timeout=30)
    check("9b fail-open: битый stdin — без решения", (r.returncode, r.stdout.strip()), (0, ""))

    fails = checks.count(False)
    print("PASS=%d FAIL=%d" % (len(checks) - fails, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
