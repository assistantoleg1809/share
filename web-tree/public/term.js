/*
 * term.js — клиент терминала: WebSocket /term, рендер TermModel в DOM
 * (виртуализация: только видимые строки), ввод с клавиатуры/вставкой,
 * fit-to-width для режимов без ресайза (expect: pty фиксированной ширины),
 * счётчики кадров и дропов (ввод в мёртвую сессию не молчит).
 *
 * Грабли, учтённые здесь:
 *  (г) чтение истории вверх не дёргает скролл: автоскролл включён только
 *      когда пользователь у нижнего края;
 *  (д) fit-to-width меряет ширину глифа один раз при смене шрифта и
 *      пересчитывает только на ресайз панели — не между кадрами (иначе
 *      масштаб «мигает»);
 *  (е) вставленный текст, похожий на JSON-op протокола, разбивается на
 *      два кадра — вставка никогда не интерпретируется как команда протокола.
 */
(function (global) {
  'use strict';

  const BASE_FONT = 14;

  class TermView {
    constructor() {
      this.body = document.getElementById('term-body');
      this.sizer = document.getElementById('term-sizer');
      this.probe = document.getElementById('term-probe');
      this.cursorEl = document.getElementById('term-cursor');
      this.rowEls = new Map();
      this.rowHtml = new Map();
      this._raf = 0;
      this.charW = 8.4;
      this.lineH = 18.9;
      this._baseCharW = null;
      this.setFontSize(BASE_FONT);
      this._measure();
      this.body.addEventListener('scroll', () => this.render());
    }

    _measure() {
      this.probe.textContent = 'X'.repeat(100);
      const r = this.probe.getBoundingClientRect();
      this.charW = r.width / 100;
      this.lineH = Math.max(10, r.height);
    }

    setFontSize(px) {
      if (this.body.style.fontSize === px + 'px') return;
      this.body.style.fontSize = px + 'px';
      this._measure();
    }

    /** Ширина глифа при базовом кегле (линейна к font-size — мерим один раз). */
    baseCharW() {
      if (this._baseCharW != null && this._baseCharW > 1) return this._baseCharW;
      const prev = this.body.style.fontSize;
      this.setFontSize(BASE_FONT);
      this._measure();
      this._baseCharW = this.charW > 1 ? this.charW : 8.4; // скрытая панель → нули: дефолт, пересчитается при показе
      if (prev && prev !== BASE_FONT + 'px') this.setFontSize(parseInt(prev, 10));
      return this._baseCharW;
    }

    /** Вписать fixedCols колонок в ширину панели (режимы без ресайза pty). */
    fitFixed(fixedCols) {
      const base = this.baseCharW();
      const avail = this.body.clientWidth - 4;
      if (avail <= 0) return;
      const scale = avail / (fixedCols * base);
      const size = Math.max(7, Math.min(BASE_FONT, Math.floor(BASE_FONT * scale)));
      this.setFontSize(size);
    }

    grid() {
      if (!this.charW || this.charW < 1 || !this.lineH) this._measure(); // панель была скрыта — метрики нулевые
      const charW = this.charW > 1 ? this.charW : 8.4;
      const lineH = this.lineH > 1 ? this.lineH : 19;
      return {
        cols: Math.max(10, Math.floor((this.body.clientWidth - 4) / charW)),
        rows: Math.max(4, Math.floor(this.body.clientHeight / lineH)),
      };
    }

    /** Пересчёт метрик — панель только что показана (при hidden макет нулевой). */
    remeasure() {
      this._measure();
      this._baseCharW = this.charW > 1 ? this.charW : null;
    }

    reset(model) {
      for (const el of this.rowEls.values()) el.remove();
      this.rowEls.clear();
      this.rowHtml.clear();
      this.sizer.style.height = '0px';
      this.body.scrollTop = 0;
      if (model) this.render();
    }

    render() {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => { this._raf = 0; this._renderNow(); });
    }

    _renderNow() {
      const model = global.TermUI.model;
      if (!model) return;
      const lineH = this.lineH;
      // решение об автоскролле ДО мутаций: читает ли пользователь историю
      const scrollH0 = this.body.scrollHeight;
      const atBottom = scrollH0 - this.body.scrollTop - this.body.clientHeight < 3 * lineH;

      this.sizer.style.height = (model.lines.length * lineH) + 'px';

      const first = Math.max(0, Math.floor(this.body.scrollTop / lineH) - 2);
      const last = Math.min(model.lines.length - 1, Math.ceil((this.body.scrollTop + this.body.clientHeight) / lineH) + 2);
      const keep = new Set();
      for (let r = first; r <= last; r++) {
        keep.add(r);
        let el = this.rowEls.get(r);
        if (!el) {
          el = document.createElement('div');
          el.className = 'term-line';
          el.style.top = (r * lineH) + 'px';
          this.sizer.appendChild(el);
          this.rowEls.set(r, el);
          this.rowHtml.set(r, null);
        }
        const html = model.lineHtml(r);
        if (this.rowHtml.get(r) !== html) {
          el.innerHTML = html;
          this.rowHtml.set(r, html);
        }
      }
      for (const [r, el] of this.rowEls) {
        if (!keep.has(r)) { el.remove(); this.rowEls.delete(r); this.rowHtml.delete(r); }
      }

      if (model.cursorVisible === false) this.cursorEl.style.display = 'none';
      else {
        this.cursorEl.style.display = 'block';
        this.cursorEl.style.top = (model.row * lineH) + 'px';
        this.cursorEl.style.left = (model.col * this.charW) + 'px';
        this.cursorEl.style.height = Math.floor(lineH * 0.92) + 'px';
        this.cursorEl.style.width = this.charW + 'px';
      }

      if (atBottom) {
        // курсорная строка дотягивается в видимую область; историю не трогаем
        this.body.scrollTop = this.body.scrollHeight;
      }
    }
  }

  const TermUI = {
    ws: null,
    model: null,
    view: null,
    cwd: null,
    kind: null,
    mode: null,
    alive: null,
    fixedCols: null,
    counters: { sent: 0, rx: 0, frames: 0, dropped: 0 },

    init() {
      this.view = new TermView();
      const panel = document.getElementById('term-panel');
      this.panel = panel;
      this.body = this.view.body;
      this.body.addEventListener('keydown', (e) => this._onKey(e));
      this.body.addEventListener('paste', (e) => this._onPaste(e));
      document.getElementById('term-close').addEventListener('click', () => this.hide());
      document.getElementById('term-restart').addEventListener('click', () => this.restart());
      document.getElementById('term-kill').addEventListener('click', () => this.kill());
      if (global.ResizeObserver) {
        new global.ResizeObserver(() => this._onPanelResize()).observe(this.body);
      } else {
        global.addEventListener('resize', () => this._onPanelResize());
      }
      this._updateCounters();
    },

    open(cwd, kind) {
      kind = kind === 'qwen' ? 'qwen' : 'shell';
      if (this.cwd === cwd && this.kind === kind && this.ws && this.ws.readyState <= WebSocket.OPEN) {
        this.panel.hidden = false;
        this.body.focus();
        return;
      }
      this._disconnect();
      this.cwd = cwd;
      this.kind = kind;
      this.model = new global.TermModel();
      this.view.reset(this.model);
      this.mode = null;
      this.alive = null;
      this.fixedCols = null;
      this.counters = { sent: 0, rx: 0, frames: 0, dropped: 0 };
      this.panel.hidden = false;
      this.view.remeasure(); // при hidden макет нулевой — мерим после показа
      document.getElementById('term-path').textContent = cwd;
      document.getElementById('term-path').title = cwd;
      this._setStatus('connect', 'подключение…');
      document.getElementById('term-mode').textContent = kind === 'qwen' ? 'Qwen-сессия' : 'терминал';
      document.getElementById('term-dead').hidden = true;

      const g = this.view.grid();
      const url = `ws://${location.host}/term?cwd=${encodeURIComponent(cwd)}&kind=${kind}&cols=${g.cols}&rows=${g.rows}`;
      try {
        this.ws = new WebSocket(url);
      } catch (e) {
        this._setStatus('err', 'WebSocket: ' + e.message);
        return;
      }
      this.ws.onmessage = (e) => this._onFrame(e.data);
      this.ws.onopen = () => { this._setStatus('open', 'живое соединение'); };
      this.ws.onclose = (e) => {
        this._setStatus('closed', `соединение закрыто${e.reason ? ': ' + e.reason : ''} (${e.code})`);
        this._showDead('нет соединения — «⟳» переподключит');
      };
      this.ws.onerror = () => {};
      this.body.focus();
      this._updateCounters();
    },

    hide() { this.panel.hidden = true; this._disconnect(); },
    focus() { if (!this.panel.hidden) this.body.focus(); },

    _disconnect() {
      if (this.ws) { try { this.ws.onclose = null; this.ws.onerror = null; this.ws.close(); } catch (e) { /* ignore */ } this.ws = null; }
      this.cwd = null;
    },

    restart() {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send('{"op":"restart"}');
        this.model.reset();
        this.view.reset(this.model);
      } else if (this.cwd) {
        const cwd = this.cwd;
        const kind = this.kind;
        this.open(cwd, kind); // сервер умер или закрыл соединение — переподключаемся
      }
    },

    kill() {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send('{"op":"kill"}');
    },

    _onFrame(text) {
      this.counters.frames++;
      this.counters.rx += text.length;
      if (text.charCodeAt(0) === 0x7b) {
        try {
          const o = JSON.parse(text);
          if (o && typeof o === 'object' && typeof o.op === 'string') {
            this._onOp(o);
            this._updateCounters();
            return;
          }
        } catch (e) { /* не op — обычный вывод */ }
      }
      this.model.write(text);
      this.view.render();
      this._updateCounters();
    },

    _onOp(o) {
      switch (o.op) {
        case 'hello':
          this.mode = o.mode;
          this.alive = o.alive;
          this.kind = o.kind === 'qwen' ? 'qwen' : 'shell';
          this.panel.dataset.mode = o.mode;
          document.getElementById('term-mode').textContent = (this.kind === 'qwen' ? 'Qwen-сессия' : 'терминал') + ' · ' + o.mode;
          if (o.mode === 'tmux') {
            this.fixedCols = null;
            this._sendResize();
          } else {
            this.fixedCols = (o.cols || 80);
            this.view.fitFixed(this.fixedCols);
          }
          this._updateAlive();
          break;
        case 'status':
          this.alive = !!o.alive;
          this._updateAlive(o.reason);
          break;
        case 'error':
          // честная деградация, не молчание (например: cli qwen не найден)
          this._setStatus('err', String(o.message || 'ошибка'));
          this._showDead(String(o.message || 'ошибка'));
          break;
        default: break;
      }
    },

    _updateAlive(reason) {
      if (this.alive) {
        this._setStatus('alive', 'сессия жива');
        document.getElementById('term-dead').hidden = true;
      } else {
        this._setStatus('dead', 'сессия завершена');
        this._showDead('сессия завершена' + (reason ? ' — ' + reason : '') + ' — вводу некуда');
      }
    },

    _showDead(msg) {
      const el = document.getElementById('term-dead');
      el.textContent = msg;
      el.hidden = false;
    },

    _setStatus(kind, text) {
      const el = document.getElementById('term-status');
      el.textContent = text;
      el.dataset.kind = kind;
    },

    _updateCounters() {
      const c = this.counters;
      const parts = [`↑${c.sent}`, `↓${c.rx}`, `кадров ${c.frames}`];
      if (c.dropped) parts.push(`дроп ${c.dropped}`);
      document.getElementById('term-counters').textContent = parts.join(' · ');
    },

    _sendRaw(b) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.counters.dropped += b.length;
        this._updateCounters();
        return;
      }
      if (this.alive === false) {
        this.counters.dropped += b.length;
        this._updateCounters();
        this._showDead('сессия завершена — вводу некуда');
        return;
      }
      this.ws.send(b);
      this.counters.sent += b.length;
      this._updateCounters();
    },

    _sendResize() {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.mode !== 'tmux') return;
      const g = this.view.grid();
      this.ws.send(JSON.stringify({ op: 'resize', cols: g.cols, rows: g.rows }));
    },

    _onPanelResize() {
      if (this.mode === 'tmux') this._sendResize();
      else if (this.fixedCols) this.view.fitFixed(this.fixedCols);
      this.view.render();
    },

    _onKey(e) {
      if (e.metaKey) return; // Cmd — копипаст остаётся браузеру
      const b = this._keyBytes(e);
      if (b === null) return;
      e.preventDefault();
      this._sendRaw(b);
    },

    _keyBytes(e) {
      const k = e.key;
      if (e.ctrlKey && !e.altKey) {
        if (k >= 'a' && k <= 'z') {
          if (k === 'c' && String(global.getSelection ? global.getSelection() : '')) return null; // есть выделение — пусть копирует
          return String.fromCharCode(k.charCodeAt(0) - 96);
        }
        if (k === '@' || k === ' ' || k === 'Spacebar') return '\x00';
        if (k === '[') return '\x1b';
        if (k === '\\') return '\x1c';
        if (k === ']') return '\x1d';
        if (k === '^') return '\x1e';
        if (k === '_' || k === '-') return '\x1f';
        return null;
      }
      if (e.altKey && !e.ctrlKey) {
        if (k && k.length === 1) return '\x1b' + k;
        return null;
      }
      switch (k) {
        case 'Enter': return '\r';
        case 'Backspace': return '\x7f';
        case 'Tab': return '\t';
        case 'Escape': return '\x1b';
        case 'ArrowUp': return '\x1b[A';
        case 'ArrowDown': return '\x1b[B';
        case 'ArrowRight': return '\x1b[C';
        case 'ArrowLeft': return '\x1b[D';
        case 'Home': return '\x1b[H';
        case 'End': return '\x1b[F';
        case 'Delete': return '\x1b[3~';
        case 'Insert': return '\x1b[2~';
        case 'PageUp': return '\x1b[5~';
        case 'PageDown': return '\x1b[6~';
        default: break;
      }
      if (k && k.length === 1) return k;
      return null;
    },

    _onPaste(e) {
      e.preventDefault();
      let t = (e.clipboardData || global.clipboardData).getData('text');
      if (!t) return;
      t = t.replace(/\r\n/g, '\r').replace(/\n/g, '\r');
      // вставка, совпадающая с op-форматом протокола, не должна выполняться как op:
      if (t.charCodeAt(0) === 0x7b) {
        try {
          const o = JSON.parse(t);
          if (o && typeof o === 'object' && typeof o.op === 'string') {
            this._sendRaw(t.slice(0, 1));
            this._sendRaw(t.slice(1));
            return;
          }
        } catch (err) { /* не op — шлём как есть */ }
      }
      this._sendRaw(t);
    },
  };

  global.TermUI = TermUI;
})(typeof window !== 'undefined' ? window : globalThis);
