'use strict';
/*
 * Терминальные сессии: один активный терминал на ворктри (реестр по cwd).
 *
 * Режимы (авто-проба при старте, env WEBTREE_TERM_MODE — override для отладки):
 *   tmux   лучший: PTY живёт в tmux-сессии «wt-<имя>-<хеш>», переживает рестарт
 *          сервера. Вывод — pipe-pane в файл + tail; ввод — send-keys (именованные
 *          клавиши + литералы -l); ресайз — resize-pane; снапшот новому клиенту —
 *          capture-pane. Требует tmux в PATH.
 *   expect PTY-релей «spawn <shell>; interact» через системный expect (на macOS
 *          из коробки). Начальный размер pty задаём stty_init (динамический ресайз
 *          невозможен — клиент вписывает контент в панель поджатием шрифта).
 *   pipe   spawn <shell> -i без PTY — последний рубеж (bash ругнётся на job
 *          control, но работает).
 *
 * Грабли учтены (замеры из продового моста):
 *   - локаль: LANG=en_US.UTF-8 (macOS) / C.UTF-8 (Linux), TERM=xterm-256color —
 *     иначе readline бьёт кириллицу побайтово;
 *   - вывод через StringDecoder: частичные мультибайтовые последовательности
 *     между чанками stdout копятся до полного кодпоинта;
 *   - снапшот (кольцевой буфер 48 КБ / capture-pane) — новому WS-клиенту,
 *     иначе он видит пустой экран;
 *   - ввод в мёртвую сессию не молчит: клиенту приходят ops статуса, он
 *     показывает «сессия завершена» и считает дропы.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { StringDecoder } = require('string_decoder');
const { findInPath, sha1hex, clampInt, firstLines } = require('./util');

const RING_LIMIT = 48 * 1024;   // кольцевой буфер вывода
const TMUX_POLL_MS = 120;       // tail-интервал файла pipe-pane
const REAP_DEAD_MS = 60 * 1000;      // мёртвая сессия без клиентов → в мусор
const REAP_ALIVE_MS = 30 * 60 * 1000; // живая expect/pipe-сессия без клиентов → в мусор
const PING_EVERY_MS = 20 * 1000;     // WS keepalive
const PING_STALE_MS = 60 * 1000;     // без pong дольше минуты — убить соединение
const TERM_LOG_MAX = 10 * 1024 * 1024; // кап лог-файла pipe-pane

/* Управляющие клавиши для tmux send-keys: байты клиента → имена клавиш tmux.
 * Литеральные прогоны (обычный текст, UTF-8) идут отдельными send-keys -l. */
const TMUX_KEYS = [
  ['\r', 'Enter'], ['\n', 'Enter'], ['\t', 'Tab'], ['\x7f', 'BSpace'], ['\x1b', 'Escape'],
  ['\x1b[A', 'Up'], ['\x1b[B', 'Down'], ['\x1b[C', 'Right'], ['\x1b[D', 'Left'],
  ['\x1bOA', 'Up'], ['\x1bOB', 'Down'], ['\x1bOC', 'Right'], ['\x1bOD', 'Left'],
  ['\x1b[3~', 'Delete'], ['\x1b[5~', 'PageUp'], ['\x1b[6~', 'PageDown'],
  ['\x1b[H', 'Home'], ['\x1b[F', 'End'], ['\x1b[1~', 'Home'], ['\x1b[4~', 'End'],
  ['\x1b[2~', 'IC'], ['\x1b[Z', 'BTab'],
];
for (let i = 1; i <= 26; i++) TMUX_KEYS.push([String.fromCharCode(i), 'C-' + String.fromCharCode(96 + i)]);
TMUX_KEYS.push(['\x1c', 'C-\\'], ['\x1d', 'C-]'], ['\x1e', 'C-^'], ['\x1f', 'C-_']);

function relayEnv(cols, rows) {
  const env = { ...process.env };
  // без UTF-8-локали readline в PTY разбирает кириллицу побайтово — каша в эхе
  if (!env.LANG && !env.LC_ALL) env.LANG = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';
  env.TERM = 'xterm-256color';
  if (cols) env.COLUMNS = String(cols);
  if (rows) env.LINES = String(rows);
  return env;
}

/** Tcl-безопасное слово для expect-скрипта (как в продовом мосту). */
function tclWord(w) {
  if (/^[A-Za-z0-9_./:=,-]+$/.test(w)) return w;
  return '{' + String(w).replace(/([{}\\])/g, '\\$1') + '}';
}

/** Дописать в кольцевой буфер, подрезав голову до лимита по границе кодпоинта. */
function appendRing(ring, buf) {
  let b = ring.length ? Buffer.concat([ring, buf]) : Buffer.from(buf);
  if (b.length > RING_LIMIT) {
    let start = b.length - RING_LIMIT;
    while (start < b.length && (b[start] & 0xc0) === 0x80) start++; // пропустить хвост разрезанного кодпоинта
    b = b.subarray(start);
  }
  return b;
}

class TermSession {
  /**
   * @param {TerminalManager} mgr
   * @param {string} cwd
   * @param {{cols:number, rows:number}} size
   * @param {'shell'|'qwen'} kind — тип сессии (одна живая на ворктри)
   */
  constructor(mgr, cwd, size, kind = 'shell') {
    this.mgr = mgr;
    this.cwd = cwd;
    this.kind = kind === 'qwen' ? 'qwen' : 'shell';
    this.mode = mgr.mode;
    this.cols = clampInt(size.cols, 80, 10, 500);
    this.visualRows = clampInt(size.rows, 24, 4, 300); // видимые строки панели
    this.rows = this.visualRows;
    // qwen-сессии: PTY выше панели (qwenRowsMultiplier) — чат-ТUI рисует больше
    // строк переписки; инпут остаётся внизу кадра, хвост уходит в скроллбэк панели
    if (this.kind === 'qwen' && this.mgr.qwenRowsMultiplier > 1) {
      this.rows = clampInt(this.rows * this.mgr.qwenRowsMultiplier, 24, 4, 300);
    }
    this.clients = new Set();
    this.alive = false;
    this.deadReason = null;
    this.ring = Buffer.alloc(0);
    this.counters = { outFrames: 0, outBytes: 0, inBytes: 0, dropped: 0 };
    this.proc = null;
    this.decoder = null;
    this.starting = null;
    this._gen = 0;
    this._deadNotified = false;
    this._reapTimer = null;
    this._tailTimer = null;
    this._tmuxChain = Promise.resolve();
    this._outBatch = null;
    this._outFlushTimer = null;
    this._tailPos = 0;
    this._tailWatcher = null;
    this._suppressSpawnLine = false;
    this.tmuxName = mgr.tmuxNameFor(cwd, this.kind);
    this.termLogFile = path.join(os.tmpdir(), `webtree-term-${this.kind === 'qwen' ? 'q' : 's'}${sha1hex(cwd).slice(0, 12)}.log`);
  }

  /* ── жизненный цикл ─────────────────────────────────────────────── */

  start() {
    if (this.starting) return this.starting;
    this.starting = this._start().finally(() => { this.starting = null; });
    return this.starting;
  }

  async _start() {
    this._gen++;
    this.alive = false;
    this._deadNotified = false;
    this.deadReason = null;
    if (this.mode === 'tmux') await this._startTmux();
    else this._startRelay();
  }

  /** Слова команды запуска для текущего типа сессии. Для qwen — с учётом
   *  профиля проекта (1.11): резолвер возвращает [bash, <лаунчер>] для ворктри
   *  проекта с профилем, иначе прежний глобальный qwenArgv. */
  _commandWords() {
    return this.kind === 'qwen' ? this.mgr.qwenArgvFor(this.cwd) : [this.mgr.shell];
  }

  _startRelay() {
    const words = this._commandWords();
    if (this.kind === 'shell' && !/^[A-Za-z0-9._/-]+$/.test(words[0])) {
      this._fatal(`shell «${words[0]}» не проходит проверку имени — поправьте shell в конфиге`);
      return;
    }
    if (this.kind === 'qwen' && !this.mgr.isQwenAvailableFor(this.cwd)) {
      // честная деградация: кнопка есть, но запуск невозможен — говорим почему;
      // у профиля показываем его базовую команду (words[0] здесь — «bash» лаунчера)
      const shown = this.mgr.qwenCmdwordFor(this.cwd) || words[0];
      this._fatal(`не найдено: cli «${shown}» в PATH — поставь qwen или поправь ключ «qwen» в project-tree.json`);
      return;
    }
    const env = relayEnv(this.cols, this.rows);
    const gen = this._gen;
    if (this.mode === 'expect') {
      // stty_init задаёт размер pty ДО exec: TUI (и Qwen Code) рисуют широкие
      // экраны вместо дефолта 80×24; слова команды Tcl-экранируются
      const script = `log_user 0; set stty_init "cols ${this.cols} rows ${this.rows}"; spawn ${words.map(tclWord).join(' ')}; interact`;
      this.proc = spawn(this.mgr.expectPath, ['-c', script], { cwd: this.cwd, env });
      this._suppressSpawnLine = true; // expect может напечатать «spawn …» — выкинем
    } else {
      const exe = findInPath(words[0]) || `/bin/${words[0]}`;
      if (!findInPath(words[0]) && !fs.existsSync(exe)) {
        this._fatal(`не найдено: ${words.join(' ')}`);
        return;
      }
      const args = this.kind === 'qwen' ? words.slice(1) : ['-i'];
      this.proc = spawn(exe, args, { cwd: this.cwd, env });
    }
    this.decoder = new StringDecoder('utf8');
    this.proc.stdout.on('data', (buf) => { if (gen === this._gen) this._onOut(buf); });
    this.proc.stderr.on('data', (buf) => {
      if (gen !== this._gen) return;
      const t = String(buf).trim();
      if (t) this._broadcast({ op: 'error', message: firstLines(t, 4) });
    });
    this.proc.stdin.on('error', () => { /* EPIPE: смерть процесса придёт через exit */ });
    this.proc.on('error', (e) => { if (gen === this._gen) this._fatal('не удалось запустить релей: ' + e.message); });
    this.proc.on('exit', (code, signal) => {
      if (gen !== this._gen) return;
      if (this.decoder) { const rest = this.decoder.end(); if (rest) this._emitOutput(rest); }
      this._markDead(`процесс завершён (код ${code == null ? '?' : code}${signal ? `, сигнал ${signal}` : ''})`);
    });
    this.alive = true;
    this._broadcast({ op: 'status', alive: true, mode: this.mode, kind: this.kind, cols: this.cols, rows: this.rows });
  }

  async _startTmux() {
    const t = this.mgr.tmux;
    const has = await t(['has-session', '-t', this.tmuxName]);
    if (!has.ok) {
      // команда — одна строка для sh -c внутри tmux (слова проверены на безопасный алфавит)
      const command = this._commandWords().join(' ');
      const r = await t(['new-session', '-d', '-s', this.tmuxName, '-x', String(this.cols), '-y', String(this.rows), '-c', this.cwd, command]);
      if (!r.ok) {
        this._fatal('tmux new-session: ' + firstLines(r.stderr, 4));
        return;
      }
    }
    // подрезаем подросший лог pipe-pane, чтобы не копился вечно
    try {
      const st = fs.statSync(this.termLogFile);
      if (st.size > TERM_LOG_MAX) fs.truncateSync(this.termLogFile, 0);
    } catch { /* файла ещё нет */ }
    const pipe = await t(['pipe-pane', '-t', this.tmuxName, 'cat >> ' + JSON.stringify(this.termLogFile)]);
    if (!pipe.ok) {
      this._fatal('tmux pipe-pane: ' + firstLines(pipe.stderr, 4));
      return;
    }
    try { this._tailPos = fs.statSync(this.termLogFile).size; } catch { this._tailPos = 0; }
    this.alive = true;
    this._broadcast({ op: 'status', alive: true, mode: 'tmux', kind: this.kind, cols: this.cols, rows: this.rows });
    this._startTail();
    this._sendSnapshotToAll(); // экран сессии, жившей до сервера/без клиентов
  }

  _startTail() {
    this._stopTail();
    const read = () => {
      try {
        const st = fs.statSync(this.termLogFile);
        if (st.size > this._tailPos) {
          const fd = fs.openSync(this.termLogFile, 'r');
          const len = Math.min(st.size - this._tailPos, 1024 * 1024);
          const buf = Buffer.allocUnsafe(len);
          fs.readSync(fd, buf, 0, len, this._tailPos);
          fs.closeSync(fd);
          this._tailPos += len;
          if (this.decoder) this._emitOutput(this.decoder.write(buf));
        } else if (st.size < this._tailPos) {
          this._tailPos = st.size; // лог подрезали
        }
      } catch { /* файл мог пропасть */ }
    };
    this._tailTimer = setInterval(read, TMUX_POLL_MS);
    if (this._tailTimer.unref) this._tailTimer.unref();
    try {
      this._tailWatcher = fs.watch(this.termLogFile, read);
      if (this._tailWatcher.unref) this._tailWatcher.unref();
    } catch { /* watch не критичен — есть интервал */ }
  }

  _stopTail() {
    if (this._outFlushTimer) { clearTimeout(this._outFlushTimer); this._outFlushTimer = null; }
    if (this._outBatch != null && this._outBatch !== '') this._flushBatch(); // не терять хвост вывода
    if (this._tailTimer) { clearInterval(this._tailTimer); this._tailTimer = null; }
    if (this._tailWatcher) { try { this._tailWatcher.close(); } catch { /* ignore */ } this._tailWatcher = null; }
  }

  /* ── вывод ──────────────────────────────────────────────────────── */

  _onOut(buf) {
    let str = this.decoder.write(buf);
    if (this._suppressSpawnLine && str) {
      // первая строка вывода вида «spawn zsh» — служебная строка expect
      const nl = str.indexOf('\n');
      const first = (nl === -1 ? str : str.slice(0, nl)).trim();
      if (/^spawn\s+\S+$/.test(first)) {
        str = nl === -1 ? '' : str.slice(nl + 1);
        this._suppressSpawnLine = false;
      } else if (nl !== -1) {
        this._suppressSpawnLine = false;
      }
    }
    if (str) this._emitOutput(str);
  }

  _emitOutput(str) {
    // микробатчер: pty выдаёт вывод мелкими порциями (замер: ~2 КБ за чтение);
    // копим 16 мс или до 16 КБ и отдаём одним кадром — крупнее кадры, меньше
    // системных вызовов; задержка эха 16 мс незаметна
    this._outBatch = this._outBatch == null ? str : this._outBatch + str;
    if (this._outBatch.length >= 16 * 1024) {
      if (this._outFlushTimer) { clearTimeout(this._outFlushTimer); this._outFlushTimer = null; }
      this._flushBatch();
      return;
    }
    if (this._outFlushTimer) return;
    this._outFlushTimer = setTimeout(() => {
      this._outFlushTimer = null;
      this._flushBatch();
    }, 16);
  }

  _flushBatch() {
    const s = this._outBatch;
    this._outBatch = null;
    if (s == null || s === '') return;
    const buf = Buffer.from(s, 'utf8');
    this.ring = appendRing(this.ring, buf);
    this.counters.outFrames += 1;
    this.counters.outBytes += buf.length;
    for (const ws of this.clients) ws.sendText(s);
  }

  /* ── клиенты ────────────────────────────────────────────────────── */

  attach(ws) {
    this.clients.add(ws);
    if (this._reapTimer) { clearTimeout(this._reapTimer); this._reapTimer = null; }
    ws.on('closed', () => {
      this.clients.delete(ws);
      if (this.clients.size === 0) this.mgr._scheduleReap(this);
    });
    ws.on('text', (str) => { this._clientFrame(str, ws); });
    ws.sendOp({ op: 'hello', mode: this.mode, kind: this.kind, cwd: this.cwd, cols: this.cols, rows: this.rows, alive: this.alive });
    // если сессия умерла ДО подключения (например, cli qwen не найден) — причину
    // клиент должен получить, а не молчание
    if (!this.alive) ws.sendOp({ op: 'status', alive: false, reason: this.deadReason });
    // снапшот: без него клиент, подключившийся позже старта, видит пустой экран
    if (this.mode === 'tmux') this._sendSnapshotTo(ws);
    else if (this.ring.length) ws.sendText(this.ring.toString('utf8'));
  }

  async _sendSnapshotTo(ws) {
    const cap = await this.mgr.tmux(['capture-pane', '-p', '-t', this.tmuxName, '-S', '-200']);
    if (cap.ok && cap.stdout) ws.sendText('\x1b[2J\x1b[H' + cap.stdout);
  }

  _sendSnapshotToAll() {
    for (const ws of this.clients) this._sendSnapshotTo(ws);
  }

  /* ── ввод и ops ─────────────────────────────────────────────────── */

  /** @returns {Promise<boolean>} дошёл ли ввод до живой сессии. */
  async writeInput(str) {
    if (!this.alive) {
      this.counters.dropped += Buffer.byteLength(str, 'utf8');
      return false;
    }
    if (this.starting) { try { await this.starting; } catch { /* старт уже упал */ } }
    if (this.mode === 'tmux') return this._tmuxInput(str);
    if (!this.alive || !this.proc || !this.proc.stdin.writable) return false;
    try {
      this.proc.stdin.write(str, 'utf8');
      this.counters.inBytes += Buffer.byteLength(str, 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  _tmuxInput(data) {
    // разбить поток на именованные клавиши и литеральные прогоны —
    // порядок сохраняем цепочкой промисов
    const pieces = [];
    let i = 0;
    let lit = '';
    const flushLit = () => {
      if (lit) { pieces.push({ l: lit }); lit = ''; }
    };
    while (i < data.length) {
      let hit = null;
      let hitLen = 0;
      for (const [bytes, name] of TMUX_KEYS) {
        if (data.startsWith(bytes, i)) { hit = name; hitLen = bytes.length; break; }
      }
      if (hit) {
        flushLit();
        pieces.push({ k: hit });
        i += hitLen;
      } else {
        lit += data[i];
        i++;
      }
    }
    flushLit();
    const t = this.mgr.tmux;
    this._tmuxChain = this._tmuxChain.then(async () => {
      if (!this.alive) return false;
      let ok = true;
      for (const p of pieces) {
        const args = p.k
          ? ['send-keys', '-t', this.tmuxName, p.k]
          : ['send-keys', '-t', this.tmuxName, '-l', p.l];
        const r = await t(args);
        if (!r.ok) {
          ok = false;
          if (/no such|can't find|unknown/i.test(r.stderr)) this._markDead('сессия tmux не найдена');
          else this._broadcast({ op: 'error', message: 'tmux send-keys: ' + firstLines(r.stderr, 2) });
          break;
        }
      }
      if (ok) this.counters.inBytes += Buffer.byteLength(data, 'utf8');
      return ok;
    });
    return this._tmuxChain;
  }

  async resize(cols, rows) {
    this._applySize(cols, rows);
    if (this.mode !== 'tmux' || !this.alive) return;
    await this.mgr.tmux(['resize-pane', '-t', this.tmuxName, '-x', String(this.cols), '-y', String(this.rows)]);
  }

  /** Применить размеры: cols честные, rows визуальные (для qwen — × множитель в PTY). */
  _applySize(cols, rows) {
    this.cols = clampInt(cols, this.cols, 10, 500);
    this.visualRows = clampInt(rows, 24, 4, 300); // визуальные строки панели
    // PTY-строки: для qwen держим множитель — иначе первый же ресайз панели
    // сжимает qwen-PTY до высоты панели и qwenRowsMultiplier молча выключается
    this.rows = this.kind === 'qwen' && this.mgr.qwenRowsMultiplier > 1
      ? clampInt(this.visualRows * this.mgr.qwenRowsMultiplier, 24, 4, 300)
      : this.visualRows;
  }

  /** Догрузка истории из буфера tmux-панели (только tmux-режим). */
  async loadHistory(lines) {
    if (this.mode !== 'tmux') return null;
    const r = await this.mgr.tmux(['capture-pane', '-p', '-t', this.tmuxName, '-S', '-' + clampInt(lines, 200, 100, 5000)]);
    return r.ok ? r.stdout : null;
  }

  /** Клиентский кадр: JSON с op — управление, остальное — ввод. */
  _clientFrame(str, ws) {
    if (str.charCodeAt(0) === 0x7b) {
      try {
        const o = JSON.parse(str);
        if (o && typeof o === 'object' && typeof o.op === 'string' && Object.keys(o).length <= 4) {
          if (o.op === 'restart') {
            // с опциональными cols/rows — пересоздать PTY под новый размер панели
            // (баннер после ресайза в expect-режиме); без них — прежний размер
            if (o.cols || o.rows) this._applySize(o.cols || this.cols, o.rows || this.visualRows);
            this.restart().catch(() => {});
            return;
          }
          if (o.op === 'start') {
            // гарантировать живую сессию типа kind: та же — оживить/оставить, другая — рестарт
            const k = o.kind === 'qwen' ? 'qwen' : 'shell';
            if (k !== this.kind || !this.alive) this.restart(k).catch(() => {});
            return;
          }
          if (o.op === 'resize') {
            const c = Array.isArray(o.size) ? o.size : [o.cols, o.rows];
            this.resize(c[0], c[1]).catch(() => {});
            return;
          }
          if (o.op === 'kill') { this.kill().catch(() => {}); return; }
          if (o.op === 'history') {
            // догрузка истории (tmux: capture-pane глубже); expect — честно «нет»
            this.loadHistory(o.lines).then((text) => {
              ws.sendOp({ op: 'history', text: text == null ? '' : text, unsupported: text == null });
            }).catch(() => {});
            return;
          }
          return; // неизвестный op — игнорируем, в ввод не отдаём
        }
      } catch { /* не JSON — упадём в ввод */ }
    }
    this.writeInput(str).catch(() => {});
  }

  /**
   * Перезапуск сессии; newKind — переключение «терминал ⇄ Qwen-сессия»
   * (одна живая сессия на ворктри: смена типа = рестарт).
   */
  async restart(newKind) {
    if (this._outFlushTimer) { clearTimeout(this._outFlushTimer); this._outFlushTimer = null; }
    this._outBatch = null;
    if (this.mode === 'tmux') {
      await this.mgr.tmux(['kill-session', '-t', this.tmuxName]); // старое имя — до смены типа
      this._stopTail();
      this.ring = Buffer.alloc(0);
      if (this.decoder) { this.decoder.end(); this.decoder = null; }
    } else {
      this._killProc();
      this.ring = Buffer.alloc(0);
      if (this.decoder) { this.decoder.end(); this.decoder = null; }
      this._markDead(newKind && newKind !== this.kind ? 'переключение типа сессии…' : 'перезапуск…');
    }
    if (newKind && newKind !== this.kind) {
      this.kind = newKind === 'qwen' ? 'qwen' : 'shell';
      this.tmuxName = this.mgr.tmuxNameFor(this.cwd, this.kind);
      this.termLogFile = path.join(os.tmpdir(), `webtree-term-${this.kind === 'qwen' ? 'q' : 's'}${sha1hex(this.cwd).slice(0, 12)}.log`);
    }
    await this.start();
  }

  async kill() {
    if (this.mode === 'tmux') await this.mgr.tmux(['kill-session', '-t', this.tmuxName]);
    else this._killProc();
    this.mgr.remove(this.cwd);
    this._markDead('сессия завершена пользователем');
  }

  _killProc() {
    if (!this.proc) return;
    const p = this.proc;
    this.proc = null;
    try { p.kill('SIGTERM'); } catch { /* ignore */ }
    setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* ignore */ } }, 2000).unref();
  }

  /* ── смерть/ошибки ──────────────────────────────────────────────── */

  _fatal(msg) {
    this._markDead(msg);
    this._broadcast({ op: 'error', message: msg });
  }

  _markDead(reason) {
    this.alive = false;
    this.deadReason = reason;
    this._stopTail();
    if (this._deadNotified) return;
    this._deadNotified = true;
    this._broadcast({ op: 'status', alive: false, reason });
    this.mgr._scheduleReap(this);
  }

  _broadcast(obj) {
    for (const ws of this.clients) ws.sendOp(obj);
  }
}

/* ── менеджер ────────────────────────────────────────────────────────── */

class TerminalManager {
  /**
   * @param {{shell: string, qwen?: string, modeOverride?: string,
   *          qwenResolver?: (cwd: string) => {argv:string[], cmdword:string}|null}} opts
   *        qwenResolver — per-project профиль (1.11): ворктри проекта с секцией
   *        qwen получает [bash, <лаунчер>], остальные — глобальный qwenArgv.
   */
  constructor(opts) {
    this.shell = opts.shell;
    this.qwenCommand = String(opts.qwen || 'qwen').trim() || 'qwen';
    this.qwenArgv = this.qwenCommand.split(/\s+/).filter(Boolean);
    this.qwenResolver = typeof opts.qwenResolver === 'function' ? opts.qwenResolver : null;
    // множитель высоты PTY для qwen-сессий: чат-ТUI рисует больше строк переписки
    // (эксперимент «вариант B» из консультации — проверить на живом qwen)
    this.qwenRowsMultiplier = clampInt(opts.qwenRowsMultiplier, 1, 1, 4);
    this.tmuxPath = findInPath('tmux');
    this.expectPath = findInPath('expect');
    const forced = String(process.env.WEBTREE_TERM_MODE || (opts.modeOverride || '')).toLowerCase();
    this.mode = ['tmux', 'expect', 'pipe'].includes(forced)
      ? forced
      : (this.tmuxPath ? 'tmux' : this.expectPath ? 'expect' : 'pipe');
    if (this.mode === 'tmux' && !this.tmuxPath) this.mode = this.expectPath ? 'expect' : 'pipe';
    this.sessions = new Map(); // cwd → TermSession (одна живая на ворктри, любого типа)
    this.sessionlessWss = new Set(); // пассивные WS без сессии — тоже под keepalive
    this._pingTimer = setInterval(() => this._pingAll(), PING_EVERY_MS);
    if (this._pingTimer.unref) this._pingTimer.unref();
  }

  /** Есть ли cli qwen-команды в PATH. */
  isQwenAvailable() {
    return !!findInPath(this.qwenArgv[0]);
  }

  /** Слова qwen-команды для ворктри: профиль (лаунчер) или глобальные. */
  qwenArgvFor(cwd) {
    const r = this.qwenResolver ? this.qwenResolver(cwd) : null;
    return r ? r.argv : this.qwenArgv;
  }

  /** Слово базовой команды для ворктри (сообщение деградации, pgrep-валидация окна). */
  qwenCmdwordFor(cwd) {
    const r = this.qwenResolver ? this.qwenResolver(cwd) : null;
    return r ? String(r.cmdword || '') : this.qwenArgv[0];
  }

  /** Доступность qwen для ворктри: у профиля — базовая команда профиля
   *  (абсолютный путь → файл существует, иначе поиск в PATH). */
  isQwenAvailableFor(cwd) {
    const r = this.qwenResolver ? this.qwenResolver(cwd) : null;
    if (!r) return this.isQwenAvailable();
    const w0 = String(r.cmdword || '');
    if (!w0) return false;
    if (w0.includes('/')) return fs.existsSync(w0);
    return !!findInPath(w0);
  }

  /** Подключение WS-клиента к сессии ворктри.
   *  Пассивное подключение (без switch) никогда не создаёт и не перезапускает
   *  сессию: живая — attach как есть (hello несёт фактический kind), нет —
   *  «пустое состояние» (sessionless) и ожидание op start от клиента.
   *  Осознанный запуск (кнопка) — switch=true: создать или рестарт при смене типа. */
  async attach(ws, cwd, size, kind = 'shell', { switch: switchReq = false } = {}) {
    let s = this.sessions.get(cwd);
    if (s && this.mode === 'tmux' && !s.alive && !s._tailTimer) {
      // tmux-сессия пережила рестарт сервера — продолжаем хвост при любом подключении
      await s._startTmux().catch(() => { /* нет сессии — обычные ветки ниже */ });
    }
    if (s && s.alive) {
      if (switchReq && s.kind !== kind) await s.restart(kind); // только осознанное переключение кнопкой
      s.attach(ws); // kind может отличаться от запрошенного — hello несёт фактический
      return s;
    }
    if (!switchReq) {
      // живой сессии нет: селект по дереву не должен спавнить процессы —
      // отдаём «пустое состояние», запуск только через op start (кнопка)
      const onText = (str) => {
        if (str.charCodeAt(0) !== 0x7b) return;
        let o;
        try { o = JSON.parse(str); } catch { return; }
        if (!o || typeof o !== 'object' || o.op !== 'start') return;
        ws.removeListener('text', onText); // после старта ввод ведёт сессия
        this.sessionlessWss.delete(ws);
        const k = o.kind === 'qwen' ? 'qwen' : 'shell';
        this.startFor(ws, cwd, size, k).catch((e) => {
          try { ws.sendOp({ op: 'error', message: 'не удалось запустить сессию: ' + e.message }); } catch { /* ignore */ }
        });
      };
      ws.on('text', onText);
      this.sessionlessWss.add(ws); // под keepalive: полузакрытый sessionless-сокет умирает быстро
      ws.on('close', () => this.sessionlessWss.delete(ws));
      ws.on('error', () => this.sessionlessWss.delete(ws));
      ws.sendOp({ op: 'hello', mode: this.mode, kind, cwd, cols: size.cols, rows: size.rows, alive: false, sessionless: true });
      ws.sendOp({ op: 'status', alive: false, reason: 'сессии нет — запусти терминал или Qwen-сессию', sessionless: true });
      return null;
    }
    // осознанный запуск: если в tmux живёт СИРОТА другого типа (реестр пуст после
    // рестарта сервера) — усыновляем её kind, иначе заспавним дубликат рядом
    const ns = new TermSession(this, cwd, size, await this.orphanKind(cwd, kind));
    this.sessions.set(cwd, ns);
    await ns.start();
    ns.attach(ws);
    return ns;
  }

  /** Гарантировать живую сессию типа kind и подключить ws (op start / кнопка запуска). */
  async startFor(ws, cwd, size, kind = 'shell') {
    let s = this.sessions.get(cwd);
    if (s && s.alive) {
      if (s.kind !== kind) await s.restart(kind);
    } else {
      s = new TermSession(this, cwd, size, kind);
      this.sessions.set(cwd, s);
      await s.start();
    }
    s.attach(ws);
    return s;
  }

  /** Жив ли терминал в этом ворктри — shell или qwen (для бейджа в дереве). */
  async isAlive(cwd) {
    const s = this.sessions.get(cwd);
    if (s && s.alive) return true;
    if (this.mode === 'tmux' && this.tmuxPath) {
      // сессия могла пережить рестарт сервера — пробуем по именам обоих типов
      const a = await this.tmux(['has-session', '-t', this.tmuxNameFor(cwd, 'shell')]);
      if (a.ok) return true;
      const b = await this.tmux(['has-session', '-t', this.tmuxNameFor(cwd, 'qwen')]);
      return b.ok;
    }
    return false;
  }

  /** Фактический kind ОСИРОТЕВШЕЙ tmux-сессии (с сервера перезапустили, реестр
   *  пуст): по живому tmux-имени wt-/wq-. Без этого attach с kind из URL заспавнит
   *  дубликат рядом с осиротевшей сессией (дыра follow-up #10, вердикт агента). */
  async orphanKind(cwd, requested) {
    if (this.mode !== 'tmux' || !this.tmuxPath) return requested;
    const a = await this.tmux(['has-session', '-t', this.tmuxNameFor(cwd, 'shell')]);
    if (a.ok) return 'shell';
    const b = await this.tmux(['has-session', '-t', this.tmuxNameFor(cwd, 'qwen')]);
    if (b.ok) return 'qwen';
    return requested;
  }

  tmuxNameFor(cwd, kind = 'shell') {
    const base = path.basename(String(cwd)).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'wt';
    return `${kind === 'qwen' ? 'wq' : 'wt'}-${base}-${sha1hex(cwd).slice(0, 8)}`;
  }

  tmux(args) {
    return new Promise((resolve) => {
      if (!this.tmuxPath) { resolve({ ok: false, stderr: 'tmux не найден в PATH' }); return; }
      execFile(this.tmuxPath, args, { timeout: 5000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
        resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || '') });
      });
    });
  }

  remove(cwd) {
    const s = this.sessions.get(cwd);
    if (s) {
      s._stopTail();
      if (s._reapTimer) clearTimeout(s._reapTimer);
    }
    this.sessions.delete(cwd);
  }

  _scheduleReap(s) {
    if (s._reapTimer || s.mode === 'tmux') return; // tmux-сессии не реапим — переживают всё
    const delay = s.alive ? REAP_ALIVE_MS : REAP_DEAD_MS;
    s._reapTimer = setTimeout(() => {
      s._reapTimer = null;
      if (s.clients.size > 0) return;
      if (this.sessions.get(s.cwd) !== s) return;
      if (s.alive) {
        s._broadcast({ op: 'status', alive: false, reason: 'сессия закрыта сервером: нет клиентов слишком долго' });
        s._killProc();
      }
      this.sessions.delete(s.cwd);
    }, delay);
    if (s._reapTimer.unref) s._reapTimer.unref();
  }

  _pingAll() {
    const now = Date.now();
    for (const s of this.sessions.values()) {
      for (const ws of s.clients) {
        if (!ws.open) { s.clients.delete(ws); continue; }
        if (now - ws.lastSeen > PING_STALE_MS) ws.close(1001, 'keepalive: нет pong');
        else ws.sendPing();
      }
    }
    for (const ws of this.sessionlessWss) {
      if (!ws.open) { this.sessionlessWss.delete(ws); continue; }
      if (now - ws.lastSeen > PING_STALE_MS) ws.close(1001, 'keepalive: нет pong');
      else ws.sendPing();
    }
  }

  sessionsInfo() {
    const out = [];
    for (const [cwd, s] of this.sessions) {
      out.push({ cwd, kind: s.kind, mode: s.mode, alive: s.alive, clients: s.clients.size, outBytes: s.counters.outBytes, inBytes: s.counters.inBytes });
    }
    return out;
  }

  /** Выключение: прибираем своих детей; tmux-сессии остаются жить намеренно. */
  shutdown() {
    clearInterval(this._pingTimer);
    for (const s of this.sessions.values()) {
      s._stopTail();
      if (s._reapTimer) clearTimeout(s._reapTimer);
      if (s.mode !== 'tmux') s._killProc();
    }
    this.sessions.clear();
  }
}

module.exports = { TerminalManager, TermSession, appendRing, TMUX_KEYS, tclWord };
