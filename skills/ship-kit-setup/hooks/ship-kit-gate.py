#!/usr/bin/env python3
"""ship-kit-gate — детерминированный контур гейтов ship-kit (PreToolUse-хук).

stdin — JSON события хука (tool_name, tool_input, ...); stdout — решение
{"hookSpecificOutput": {"permissionDecision": "allow"|"deny", ...}}.
Любой внутренний отказ движка — молча (exit 0, без решения): контур
усиливает гейты, но не должен останавливать работу проектов.
"""
import json
import os
import shlex
import subprocess
import sys
from datetime import datetime, timedelta

GATES_REL = ("ship-kit", "ship-kit-gates.json")
TOKENS_REL = (".qwen", "tmp", "ship-kit", "gates")
LOG_NAME = "gates.log"
DEFAULT_TARGETS = ["main", "master", "develop", "release"]
DEFAULT_TTL = 3600
MAX_TTL = 86400
GIT_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"}
SEPARATORS = {"&&", "||", ";", "|", "&"}
ACTION_LOG_MAX = 200


def emit(decision):
    print(json.dumps(decision, ensure_ascii=False))


def decide(permission, reason):
    return {"hookSpecificOutput": {"hookEventName": "PreToolUse",
                                   "permissionDecision": permission,
                                   "permissionDecisionReason": reason}}


def audit(root, *parts):
    try:
        d = os.path.join(root, *TOKENS_REL)
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, LOG_NAME), "a", encoding="utf-8") as f:
            f.write(datetime.now().strftime("%Y-%m-%d %H:%M") + " · " + " · ".join(str(p) for p in parts) + "\n")
    except Exception:
        pass


def load_config(root):
    path = os.path.join(root, *GATES_REL)
    if not os.path.isfile(path):
        return None
    try:
        with open(path, encoding="utf-8") as f:
            cfg = json.load(f)
        return cfg if isinstance(cfg, dict) else None
    except Exception:
        return None


def tokenize(command):
    try:
        return shlex.split(command)
    except ValueError:
        return None


def find_git_push(tokens):
    """Индекс токена «push» после «git» (глобальные опции git пропускаются)."""
    i = 0
    while i < len(tokens):
        if tokens[i] == "git":
            j = i + 1
            while j < len(tokens) and tokens[j].startswith("-") and tokens[j] not in SEPARATORS:
                j += 2 if tokens[j] in GIT_OPTS_WITH_VALUE else 1
            if j < len(tokens) and tokens[j] == "push":
                return j
        i += 1
    return None


def push_refs(tokens, j):
    refs = []
    for t in tokens[j + 1:]:
        if t in SEPARATORS:
            break
        if t.startswith("-"):
            continue
        refs.append(t)
    return refs


def current_branch(root):
    for args in (["rev-parse", "--abbrev-ref", "HEAD"], ["symbolic-ref", "--short", "HEAD"]):
        try:
            out = subprocess.run(["git", "-C", root] + args,
                                 capture_output=True, text=True, timeout=5)
            if out.returncode == 0 and out.stdout.strip():
                return out.stdout.strip()
        except Exception:
            continue
    return None


def shell_patterns(cfg):
    out = {}
    for cls, spec in ((cfg or {}).get("classes") or {}).items():
        pats = (spec or {}).get("shell") or []
        if pats:
            out[cls] = pats
    return out or {"push": ["git push"]}


def shell_match(tokens, pattern):
    pat = shlex.split(pattern)
    if not pat:
        return None
    if pat[0] == "git":
        j = find_git_push(tokens) if len(pat) == 2 and pat[1] == "push" else None
        return j
    n = len(pat)
    for i in range(len(tokens) - n + 1):
        if tokens[i:i + n] == pat:
            return i
    return None


def parse_mcp(tool_name):
    rest = tool_name[len("mcp__"):]
    if "__" in rest:
        server, tool = rest.rsplit("__", 1)
        return server, tool
    return rest, None


def mcp_class_and_servers(cfg, server, tool):
    cls = None
    servers = set()
    for c, spec in ((cfg or {}).get("classes") or {}).items():
        for entry in (spec or {}).get("mcp") or []:
            s = entry.get("server")
            if s:
                servers.add(s)
                if s == server and tool in (entry.get("tools") or []):
                    cls = c
    return cls, servers


def load_tokens(root):
    out = []
    d = os.path.join(root, *TOKENS_REL)
    try:
        names = sorted(os.listdir(d))
    except Exception:
        return out
    for name in names:
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(d, name), encoding="utf-8") as f:
                tok = json.load(f)
            if isinstance(tok, dict):
                out.append((name, tok))
        except Exception:
            continue
    return out


def token_state(tok, now):
    try:
        created = datetime.fromisoformat(str(tok["created"]))
        if created.tzinfo is not None:
            created = created.astimezone().replace(tzinfo=None)
    except Exception:
        return "broken"
    try:
        ttl = min(int(tok.get("ttl", DEFAULT_TTL)), MAX_TTL)
    except Exception:
        ttl = DEFAULT_TTL
    if now > created + timedelta(seconds=max(ttl, 0)):
        return "expired"
    try:
        if int(tok.get("uses", 1)) < 1:
            return "spent"
    except Exception:
        return "broken"
    return "ok"


def consume_token(root, name, tok):
    path = os.path.join(root, *TOKENS_REL, name)
    try:
        uses = int(tok.get("uses", 1)) - 1
        if uses < 1:
            os.remove(path)
        else:
            tok["uses"] = uses
            with open(path, "w", encoding="utf-8") as f:
                json.dump(tok, f, ensure_ascii=False, indent=1)
        return uses
    except Exception:
        return 0


def deny_no_token(root, cls, action):
    reason = ("🔒 ship-kit: класс «%s» без подтверждения. Вернись к 🔒-карточке "
              "(закрытые опции / текстовый канал / дословное «подтверждаю …» в задании), "
              "после явного «да» создай токен .qwen/tmp/ship-kit/gates/<имя>.json: "
              "{\"class\": \"%s\", \"action\": %s, \"uses\": 3, \"source\": \"<источник>\", "
              "\"created\": \"<ISO сейчас>\", \"ttl\": 3600} — и повтори вызов. "
              "Действие (скопируй дословно): %s" % (cls, cls, json.dumps(action, ensure_ascii=False), action))
    audit(root, "DENY", cls, action[:ACTION_LOG_MAX], "нет токена")
    emit(decide("deny", reason))


def deny_expired(root, cls, action):
    reason = ("🔒 ship-kit: токен для «%s» истёк — вернись к карточке и создай новый. "
              "Действие: %s" % (cls, action))
    audit(root, "DENY", cls, action[:ACTION_LOG_MAX], "токен истёк")
    emit(decide("deny", reason))


def handle_gated(root, cls, action, now, forbidden=None):
    if forbidden:
        targets = sorted(set(forbidden_list(root)))
        reason = ("🔒 ship-kit: пуш в целевую ветку «%s» запрещён всегда — токен это не "
                  "авторизует. Целевые ветки: %s" % (forbidden, ", ".join(targets)))
        audit(root, "DENY", cls, action[:ACTION_LOG_MAX], "целевая ветка " + forbidden)
        emit(decide("deny", reason))
        return
    matched_expired = False
    for name, tok in load_tokens(root):
        if str(tok.get("class")) != cls or str(tok.get("action")) != action:
            continue
        state = token_state(tok, now)
        if state == "expired":
            matched_expired = True
            continue
        if state != "ok":
            continue
        left = consume_token(root, name, tok)
        src = str(tok.get("source") or "—")
        audit(root, "ALLOW", cls, action[:ACTION_LOG_MAX], "токен %s (uses→%d, %s)" % (name, left, src[:60]))
        emit(decide("allow", "ship-kit: токен гейта (%s, uses→%d); источник: %s" % (cls, left, src)))
        return
    if matched_expired:
        deny_expired(root, cls, action)
    else:
        deny_no_token(root, cls, action)


_FORBIDDEN_CACHE = None


def forbidden_list(root):
    global _FORBIDDEN_CACHE
    if _FORBIDDEN_CACHE is None:
        cfg = load_config(root)
        _FORBIDDEN_CACHE = (cfg or {}).get("target_branches") or DEFAULT_TARGETS
    return _FORBIDDEN_CACHE


def main():
    try:
        event = json.loads(sys.stdin.read() or "{}")
    except Exception:
        return
    tool_name = str(event.get("tool_name") or "")
    tool_input = event.get("tool_input")
    root = os.environ.get("QWEN_PROJECT_DIR") or event.get("cwd") or os.getcwd()
    now = datetime.now()
    cfg = load_config(root)

    if tool_name.startswith("mcp__"):
        server, tool = parse_mcp(tool_name)
        cls, servers = mcp_class_and_servers(cfg, server, tool)
        if cls is None:
            # заметка только при существующем gates-файле: без файла MCP не гейтится by design
            if cfg and server and server not in servers:
                audit(root, "NOTE", server, "сервер вне gates-файла — контур его не гейтит")
            return
        action = "%s %s" % (tool_name, json.dumps(tool_input if isinstance(tool_input, dict) else {},
                                                  sort_keys=True, ensure_ascii=False))
        handle_gated(root, cls, action, now)
        return

    command = tool_input.get("command") if isinstance(tool_input, dict) else None
    if not isinstance(command, str):
        return
    tokens = tokenize(command)
    if tokens is None:
        return
    for cls, patterns in shell_patterns(cfg).items():
        for pattern in patterns:
            j = shell_match(tokens, pattern)
            if j is None:
                continue
            action = command.strip()
            if cls == "push":
                refs = push_refs(tokens, j)
                targets = forbidden_list(root)
                branches = [r.split(":")[-1].lstrip("+") for r in refs]
                if not any((":" in r or "/" in r) for r in refs):
                    cur = current_branch(root)
                    if cur:
                        branches.append(cur)
                hit = next((b for b in branches if b in targets), None)
                if hit:
                    handle_gated(root, cls, action, now, forbidden=hit)
                    return
            handle_gated(root, cls, action, now)
            return


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
