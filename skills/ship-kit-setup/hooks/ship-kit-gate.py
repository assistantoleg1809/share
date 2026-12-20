#!/usr/bin/env python3
"""ship-kit-gate — детерминированный контур гейтов ship-kit (PreToolUse-хук).

stdin — JSON события хука (tool_name, tool_input, ...); stdout — решение
{"hookSpecificOutput": {"permissionDecision": "allow"|"deny", ...}}.
Внутренний отказ движка — fail-open (exit 0, без решения): контур
усиливает гейты, но не должен останавливать работу проектов. Отказы
конфигурации и токенов — честные: битый gates.json, мёртвый git-паттерн
класса push, битые и нечитаемые файлы токенов пишутся в журнал аудита,
класс push не отключается молча, причина отказа соответствует
состоянию файла (битый / истёкший / чужая сессия / нет токена).
Токен привязан к сессии (поле session сверяется с номером из события;
номера в событии нет — проверка пропускается с пометкой) и к прогону:
поле run (КЛЮЧ плана) обязательно — пустое/отсутствующее делает токен
битым (deny «токен битый: run», uses не тратится), строки аудита
allow-решений несут run. created
с хвостовым Z читается как UTC (python < 3.11 суффикс Z не разбирает).
Диагностика payload: файл-переключатель dump-events в каталоге токенов
включает запись сырого stdin в events-dump.jsonl, на решение не влияет.
Обходные формы пуша (полный refspec, --all/--mirror, URL-remote,
вложенный shell) отклоняются; «тихий пропуск» команды с git push
вне простой токенизации запрещён.
"""
import json
import os
import re
import shlex
import subprocess
import sys
from datetime import datetime, timedelta

GATES_REL = ("ship-kit", "ship-kit-gates.json")
TOKENS_REL = (".qwen", "tmp", "ship-kit", "gates")
LOG_NAME = "gates.log"
DUMP_SWITCH = "dump-events"
DUMP_FILE = "events-dump.jsonl"
SESSION_KEYS = ("session_id", "sessionId", "session")
DEFAULT_TARGETS = ["main", "master", "develop", "release"]
DEFAULT_TTL = 3600
MAX_TTL = 86400
GIT_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"}
SEPARATORS = {"&&", "||", ";", "|", "&"}
SUBSHELL = ("(", ")")
ENV_ASSIGN_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")
WRAPPERS = {"sudo", "nohup", "env", "command", "exec"}
GIT_PUSH_RE = re.compile(r"\bgit\s+push\b")
CANONICAL_PUSH = "git push"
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


_CFG_CACHE = {}


def maybe_dump(root, raw):
    try:
        d = os.path.join(root, *TOKENS_REL)
        if not os.path.isfile(os.path.join(d, DUMP_SWITCH)):
            return
        with open(os.path.join(d, DUMP_FILE), "a", encoding="utf-8") as f:
            f.write(raw.strip() + "\n")
    except Exception:
        pass


def load_config(root):
    key = os.path.abspath(root)
    if key in _CFG_CACHE:
        return _CFG_CACHE[key]
    path = os.path.join(root, *GATES_REL)
    cfg = None
    if os.path.isfile(path):
        try:
            with open(path, encoding="utf-8") as f:
                cfg = json.load(f)
            if not isinstance(cfg, dict):
                cfg = None
        except Exception:
            cfg = None
        if cfg is None:
            audit(root, "ERROR", "gates.json",
                  "shape-битый — контур по дефолту (push + целевые ветки)")
    _CFG_CACHE[key] = cfg
    return cfg


def tokenize(command):
    try:
        return shlex.split(command)
    except ValueError:
        return None


def command_starts(tokens):
    """Индексы токенов в позиции команды (начало, после разделителя/скобки,
    после env-присваиваний и sudo/env/nohup)."""
    starts = []
    i, n = 0, len(tokens)
    while i < n:
        if tokens[i] in SEPARATORS or tokens[i] in SUBSHELL:
            i += 1
            continue
        j = i
        while j < n and (ENV_ASSIGN_RE.match(tokens[j]) or tokens[j] in WRAPPERS):
            j += 1
        if j < n and tokens[j] not in SEPARATORS and tokens[j] not in SUBSHELL:
            starts.append(j)
        while j < n and tokens[j] not in SEPARATORS and tokens[j] not in SUBSHELL:
            j += 1
        i = j
    return starts


def find_git_push(tokens):
    """(индекс «push» после «git» в позиции команды, каталог из «-C») или (None, None)."""
    for start in command_starts(tokens):
        if tokens[start] != "git":
            continue
        j = start + 1
        c_dir = None
        while j < len(tokens) and tokens[j].startswith("-") and tokens[j] not in SEPARATORS:
            if tokens[j] in GIT_OPTS_WITH_VALUE:
                if tokens[j] == "-C" and j + 1 < len(tokens):
                    c_dir = tokens[j + 1]
                j += 2
            else:
                j += 1
        if j < len(tokens) and tokens[j] == "push":
            return j, c_dir
    return None, None


def looks_like_url(token):
    return "://" in token or "@" in token or token.startswith("/") or token.startswith(".")


def push_args(tokens, j):
    """(remote, dst-ветки нормализованы, флаги) — до первого разделителя."""
    rest = []
    for t in tokens[j + 1:]:
        if t in SEPARATORS or t in SUBSHELL:
            break
        rest.append(t)
    flags = [t for t in rest if t.startswith("-")]
    args = [t for t in rest if not t.startswith("-")]
    remote = args[0] if args else None
    dsts = []
    for r in args[1:]:
        r = r.lstrip("+")
        dst = r.split(":", 1)[1] if ":" in r else r
        if dst.startswith("refs/heads/"):
            dst = dst[len("refs/heads/"):]
        elif dst.startswith("refs/"):
            continue  # tags/remotes — не ветка
        if dst:
            dsts.append(dst)
    return remote, dsts, flags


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


def command_dir(event, tool_input, root):
    if isinstance(tool_input, dict):
        d = tool_input.get("directory")
        if isinstance(d, str) and d:
            return d
    d = event.get("cwd")
    if isinstance(d, str) and d:
        return d
    return root


def shell_patterns(cfg, root):
    out = {}
    for cls, spec in ((cfg or {}).get("classes") or {}).items():
        pats = (spec or {}).get("shell") or []
        if pats:
            out[cls] = list(pats)
    push_cfg = out.get("push") or []
    if CANONICAL_PUSH not in push_cfg:
        if push_cfg:
            audit(root, "NOTE", "push",
                  "git-паттерн ≠ канонический «git push» — класс не отключается")
        out["push"] = [CANONICAL_PUSH] + [p for p in push_cfg if p != CANONICAL_PUSH]
    return out


def shell_match(tokens, pattern):
    pat = shlex.split(pattern)
    if not pat:
        return None
    if pat[0] == "git":
        if len(pat) == 2 and pat[1] == "push":
            return find_git_push(tokens)[0]
        return None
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
    """(токены-словари, имена нечитаемых .json-файлов)."""
    out, unreadable = [], []
    d = os.path.join(root, *TOKENS_REL)
    try:
        names = sorted(os.listdir(d))
    except Exception:
        return out, unreadable
    for name in names:
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(d, name), encoding="utf-8") as f:
                tok = json.load(f)
            if isinstance(tok, dict):
                out.append((name, tok))
            else:
                unreadable.append(name)
        except Exception:
            unreadable.append(name)
    return out, unreadable


def token_state(tok, now):
    """(состояние, битое поле); created с хвостовым Z/z — UTC.
    Поле run (КЛЮЧ прогона) обязательно: пустое/отсутствующее — «битый: run»."""
    if not str(tok.get("run") or "").strip():
        return "broken", "run"
    try:
        created = str(tok["created"]).strip()
    except Exception:
        return "broken", "created"
    if created.endswith(("Z", "z")):
        created = created[:-1] + "+00:00"
    try:
        created = datetime.fromisoformat(created)
        if created.tzinfo is not None:
            created = created.astimezone().replace(tzinfo=None)
    except Exception:
        return "broken", "created"
    try:
        ttl = min(int(tok.get("ttl", DEFAULT_TTL)), MAX_TTL)
    except Exception:
        ttl = DEFAULT_TTL
    if now > created + timedelta(seconds=max(ttl, 0)):
        return "expired", ""
    try:
        if int(tok.get("uses", 1)) < 1:
            return "spent", ""
    except Exception:
        return "broken", "uses"
    return "ok", ""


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


def deny_reason(root, cls, action, reason):
    audit(root, "DENY", cls, action[:ACTION_LOG_MAX], reason)
    emit(decide("deny", "🔒 ship-kit: " + reason +
                " Вернись к 🔒-карточке. Действие: " + action))


def token_template(cls, action, session):
    tmpl = {"class": cls, "action": action, "uses": 3, "source": "<источник>",
            "run": "<КЛЮЧ прогона>", "slot": "<слот>",
            "created": "<ISO сейчас>", "ttl": 3600}
    if session:
        tmpl["session"] = session
    return json.dumps(tmpl, ensure_ascii=False)


def deny_no_token(root, cls, action, session=None):
    reason = ("🔒 ship-kit: класс «%s» без подтверждения. Вернись к 🔒-карточке "
              "(закрытые опции / текстовый канал / дословное «подтверждаю …» в задании), "
              "после явного «да» создай токен .qwen/tmp/ship-kit/gates/<имя>.json: "
              "%s — и повтори вызов. Действие (скопируй дословно): %s"
              % (cls, token_template(cls, action, session), action))
    audit(root, "DENY", cls, action[:ACTION_LOG_MAX], "нет токена")
    emit(decide("deny", reason))


def deny_expired(root, cls, action):
    reason = ("🔒 ship-kit: токен для «%s» истёк — вернись к карточке и создай новый. "
              "Действие: %s" % (cls, action))
    audit(root, "DENY", cls, action[:ACTION_LOG_MAX], "токен истёк")
    emit(decide("deny", reason))


def deny_broken(root, cls, action, fields):
    fields = sorted(fields)
    reason = ("🔒 ship-kit: токен для «%s» битый — не читаются поля: %s. "
              "Перепиши токен с валидными значениями или вернись к карточке; "
              "причина без токена содержит шаблон. Действие: %s"
              % (cls, ", ".join(fields), action))
    audit(root, "DENY", cls, action[:ACTION_LOG_MAX], "токен битый: " + ", ".join(fields))
    emit(decide("deny", reason))


def deny_session(root, cls, action, session, kind):
    label = "токен другой сессии" if kind == "foreign" else "токен без привязки"
    reason = ("🔒 ship-kit: %s — подтверждение не переносится между сессиями. "
              "Вернись к карточке и создай токен этой сессии: "
              "%s — и повтори вызов. Действие (скопируй дословно): %s"
              % (label, token_template(cls, action, session), action))
    audit(root, "DENY", cls, action[:ACTION_LOG_MAX], label)
    emit(decide("deny", reason))


def handle_gated(root, cls, action, now, forbidden=None, session=None):
    if forbidden:
        targets = sorted(set(forbidden_list(root)))
        reason = ("🔒 ship-kit: пуш в целевую ветку «%s» запрещён всегда — токен это не "
                  "авторизует. Целевые ветки: %s" % (forbidden, ", ".join(targets)))
        deny_reason(root, cls, action, reason)
        return
    tokens, unreadable = load_tokens(root)
    for name in unreadable:
        audit(root, "NOTE", "token", "файл токена %s не читается" % name)
    relevant = any(str(tok.get("class")) == cls and str(tok.get("action")) == action
                   for _, tok in tokens)
    if relevant and session is None:
        audit(root, "NOTE", "session", "событие без номера сессии — привязка токена не проверяется")
    matched_broken = set()
    matched_foreign = matched_unbound = matched_expired = False
    for name, tok in tokens:
        if str(tok.get("class")) != cls or str(tok.get("action")) != action:
            continue
        relevant = True
        if session:
            tok_session = str(tok.get("session") or "").strip()
            if not tok_session:
                matched_unbound = True
                continue
            if tok_session != session:
                matched_foreign = True
                continue
        state, field = token_state(tok, now)
        if state == "expired":
            matched_expired = True
            continue
        if state == "broken":
            matched_broken.add(field or "created")
            continue
        if state != "ok":
            continue
        left = consume_token(root, name, tok)
        src = str(tok.get("source") or "—")
        run = str(tok.get("run") or "—")
        audit(root, "ALLOW", cls, action[:ACTION_LOG_MAX],
              "токен %s (uses→%d, %s, run=%s)" % (name, left, src[:60], run))
        emit(decide("allow", "ship-kit: токен гейта (%s, uses→%d); источник: %s" % (cls, left, src)))
        return
    if matched_broken:
        deny_broken(root, cls, action, matched_broken)
    elif matched_foreign:
        deny_session(root, cls, action, session, "foreign")
    elif matched_unbound:
        deny_session(root, cls, action, session, "unbound")
    elif matched_expired:
        deny_expired(root, cls, action)
    else:
        deny_no_token(root, cls, action, session)


_FORBIDDEN_CACHE = None


def forbidden_list(root):
    global _FORBIDDEN_CACHE
    if _FORBIDDEN_CACHE is None:
        cfg = load_config(root)
        _FORBIDDEN_CACHE = (cfg or {}).get("target_branches") or DEFAULT_TARGETS
    return _FORBIDDEN_CACHE


def event_session(event):
    for key in SESSION_KEYS:
        v = event.get(key)
        if isinstance(v, str) and v.strip():
            return v.strip()
    return None


def analyze_push(root, tokens, command, cmd_dir, now, session=None):
    """Разбор пуша в позиции команды. True — решение вынесено."""
    j, git_c = find_git_push(tokens)
    if j is None:
        return False
    action = command.strip()
    remote, dsts, flags = push_args(tokens, j)
    if "--all" in flags or "--mirror" in flags:
        deny_reason(root, "push", action,
                    "пуш --all/--mirror запрещён всегда (включает целевые ветки).")
        return True
    if remote and looks_like_url(remote):
        deny_reason(root, "push", action,
                    "пуш в URL-remote «%s» запрещён — гейт пуша не обходится через адрес." % remote)
        return True
    branch_dir = git_c or cmd_dir or root
    resolved = []
    for d in dsts:
        if d == "HEAD":
            resolved.append(current_branch(branch_dir) or d)
        else:
            resolved.append(d)
    if not resolved:
        cur = current_branch(branch_dir)
        if cur:
            resolved.append(cur)
    targets = forbidden_list(root)
    hit = next((b for b in resolved if b in targets), None)
    if hit:
        handle_gated(root, "push", action, now, forbidden=hit, session=session)
        return True
    handle_gated(root, "push", action, now, session=session)
    return True


def ambiguous_push(tokens, command):
    """git push вне простой токенизации: внутри одного токена (кавычки,
    вложенный shell) или в подстановке $()/``. Токены-аргументы echo — нет."""
    if not GIT_PUSH_RE.search(command):
        return False
    for t in tokens:
        if t not in ("git", "push") and "git push" in t:
            return True
    if "$(" in command or "`" in command:
        return True
    return False


def main():
    raw = sys.stdin.read()
    try:
        event = json.loads(raw or "{}")
    except Exception:
        event = {}
    cwd = event.get("cwd")
    root = os.environ.get("QWEN_PROJECT_DIR") or (cwd if isinstance(cwd, str) and cwd else None) or os.getcwd()
    maybe_dump(root, raw)
    session = event_session(event)
    tool_name = str(event.get("tool_name") or "")
    tool_input = event.get("tool_input")
    now = datetime.now()
    cfg = load_config(root)

    if tool_name.startswith("mcp__"):
        server, tool = parse_mcp(tool_name)
        cls, servers = mcp_class_and_servers(cfg, server, tool)
        if cls is None:
            # заметки только при существующем gates-файле: без файла MCP не гейтится by design
            if cfg and server:
                if server not in servers:
                    audit(root, "NOTE", server, "сервер вне gates-файла — контур его не гейтит")
                else:
                    audit(root, "NOTE", server,
                          "инструмент «%s» не в gates-файле — рассинхрон имён?" % tool)
            return
        action = "%s %s" % (tool_name, json.dumps(tool_input if isinstance(tool_input, dict) else {},
                                                  sort_keys=True, ensure_ascii=False))
        handle_gated(root, cls, action, now, session=session)
        return

    command = tool_input.get("command") if isinstance(tool_input, dict) else None
    if not isinstance(command, str) or not command.strip():
        return
    tokens = tokenize(command)
    if tokens is None:
        if GIT_PUSH_RE.search(command):
            deny_reason(root, "push", command.strip(),
                        "неоднозначная форма пуша (нетокенизируемая команда) — упрости до плоской.")
        return
    cmd_dir = command_dir(event, tool_input, root)
    patterns_by_class = shell_patterns(cfg, root)

    if analyze_push(root, tokens, command, cmd_dir, now, session=session):
        return

    if ambiguous_push(tokens, command):
        deny_reason(root, "push", command.strip(),
                    "неоднозначная форма пуша (вложенный shell / подстановки / кавычки) — "
                    "упрости команду до плоской и вернись к 🔒-карточке.")
        return

    for cls, patterns in patterns_by_class.items():
        if cls == "push":
            continue  # разобрано analyze_push
        for pattern in patterns:
            j = shell_match(tokens, pattern)
            if j is not None:
                handle_gated(root, cls, command.strip(), now, session=session)
                return


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
