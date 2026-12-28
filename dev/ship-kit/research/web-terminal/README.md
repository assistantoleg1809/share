# web-terminal — эталоны для моста ship-kit-bridge.js

Ресёрч 2026-12-28. Цель — переиспользовать зрелые механизмы вместо самодельных:
браузерный ANSI-рендер (сейчас собственный мини-эмулятор), PTY-релей (сейчас
`expect -c "spawn CMD; interact"`), серверная часть (node-stdlib HTTP+WS).

Цифры — живые ответы api.github.com на 2026-12-28 (cheap-агент). Клоны shallow
(`--depth 1`), в git родителя **не добавляются** (см. .gitignore рядом).

## Склонированные копии

| путь клона | repo | ★ | pushed | license | HEAD | зачем |
|---|---|---|---|---|---|---|
| `xterm.js/` | xtermjs/xterm.js | 21468 | 2026-12-07 | MIT | 196f7bc | (а) браузерный эмулятор-терминала — кандидат на замену мини-ANSI-рендера страницы; addons: attach (WS), fit, webgl, serialize |
| `node-pty/` | microsoft/node-pty | 2075 | 2026-12-28 | NOASSERTION (сверить LICENSE-файл) | 5727cd4 | (б) каноническая PTY для node (forkpty/ConPTY); связка `pty.onData → term.write` из README xterm.js — замена expect-релея там, где npm доступен |
| `wetty/` | butlerx/wetty | 5504 | 2026-12-26 | MIT | 8a5e649 | (в) ближайший node-референс архитектуры: WS с SSE-fallback, allowlist origin, base-path; PTY — прекомпил-нативный модуль, мост к ssh/login (spawn-часть не наша) |
| `ttyd/` | tsl0922/ttyd | 12764 | 2026-11-24 | MIT | 2922cb8 | (г) компактный C-эталон протокольной части: libwebsockets, forkpty, ping-interval, check-origin; клиент xterm.js |
| `ghostty-web/` | coder/ghostty-web | 3121 | 2026-12-25 | MIT | f027daf | (а)-альтернатива: Ghostty-движок с xterm.js-совместимым API |

## Отмечены без клонирования

- **yudai/gotty** — ★19550, MIT, но не пушится с 2024-08 (архив-качество); живой форк — sorenisanerd/gotty ★2585 (2026-12-23) — Go-референс, при нужде клонировать отдельно.
- **huashengdun/webssh** — ★5162, MIT, 2025-07-27 — Python (tornado+paramiko), мост WS→SSH, локального PTY нет.
- **nirui/sshwifty** — ★3139, **AGPL-3.0** — лицензия несовместима с встройкой, только чтение идей.
- **coder/code-server** — ★80138, MIT — VS Code в браузере; тяжеловес как референс, не брать.

## Выводы для моста

- (а) **xterm.js** — де-факто стандарт (VS Code, ttyd, Proxmox); раздаётся мостом как статика, npm не нужен на клиентах. Прямой ответ на класс багов «мини-рендер не собирает ТUI» (альт. ghostty-web).
- (б) **node-pty** — замена expect-релея (ресайз, надёжные байты), но требует нативной сборки: противоречит ноль-зависимому профилю qwen-corp — рассматривать как опцию там, где npm есть; на qwen-corp остаётся expect.
- (в) **wetty** — транспортный референс (WS+SSE-fallback, origin allowlist).
- (г) **ttyd** — сверка протокольных решений (ping, origin check) без node.
