/*
 * term.js — клиент терминала: WebSocket /term, рендер TermModel в DOM
 * (виртуализация: только видимые строки), ввод с клавиатуры/вставкой,
 * fit-to-width для режимов без ресайза (expect: pty фиксированной ширины),
 * счётчики кадров и дропов (ввод в мёртвую сессию не молчит).
 *
 * Сессии живут ПАРАЛЛЕЛЬНО по ворктри: TermUI — реестр соединений
 * (Map cwd → SessionConn), активная — та, чей ворктри выбран в дереве.
 * Переключение = мгновенный re-attach к локальной модели (история на
 * месте), фоновые сессии копят вывод без DOM-рендера. Клик по дереву
 * никогда не убивает живую qwen-сессию: убить/сменить тип — только
 * осознанные кнопки (op start / op kill).
 *
 * Грабли, учтённые здесь:
 *  (г) чтение истории вверх не дёргает скролл: автоскролл включён только
 *      когда пользователь у нижнего края;
 *  (д) fit-to-width меряет ширину глифа один раз при смене шрифта и
 *      пересчитывает только на ресайз панели — не между кадрами (иначе
 *      масштаб «мигает»);
 *  (е) вставленный текст, похожий на JSON-op протокола, разбивается на
 *      два кадра — вставка никогда не интерпретируется как команда протокола.
 *  (ж) kind активной сессии берётся из hello сервера, не из URL — пассивное
 *      подключение может попасть в сессию другого типа.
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
      this.stick = true; // автоскролл «живого хвоста»; вверх — чтение истории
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

      // stick=true (живой хвост) → вниз; stick=false (читаем историю) → скролл не трогаем
      if (this.stick) this.body.scrollTop = this.body.scrollHeight;
    }
  }

  const TermUI = {
    conns: new Map(), // cwd → SessionConn (сессии всех ворктри живут параллельно)
    active: null,     // cwd активной сессии — той, что показывает панель
    view: null,
    panel: null,
    panelOpen: false,

    /** Модель активной сессии — TermView рендерит только её. */
    get model() {
      const c = this.activeConn();
      return c ? c.model : null;
    },

    activeConn() {
      if (this.active == null) return null;
      return this.conns.get(this.active) || null;
    },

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
      document.getElementById('term-resize-apply').addEventListener('click', () => this._recreateUnderPanel());
      // полоса сессий: вертикальное колесо над ней скроллит чипы горизонтально
      const strip = document.getElementById('term-sessions');
      if (strip) strip.addEventListener('wheel', (e) => {
        if (!e.deltaX) { strip.scrollLeft += e.deltaY; e.preventDefault(); }
      }, { passive: false });
      // догрузка истории (tmux): скролл к верху живой сессии → capture-pane глубже
      this.body.addEventListener('scroll', () => {
        const conn = this.activeConn();
        if (!conn || !conn.alive || conn.mode !== 'tmux' || conn.historyDone || conn.historyLoading) return;
        if (this.view.body.scrollTop < 40 && conn.ws && conn.ws.readyState === WebSocket.OPEN) {
          conn.historyLoading = true;
          conn.ws.send(JSON.stringify({ op: 'history', lines: 600 }));
        }
      });
      if (global.ResizeObserver) {
        new global.ResizeObserver(() => this._onPanelResize()).observe(this.body);
      } else {
        global.addEventListener('resize', () => this._onPanelResize());
      }
      // колесо/трекпад (follow-up #8 по живому фидбеку Олега: «колесо листает
      // панель, а внутренний скролл qwen — нет»): Shift/Ctrl = браузеру; если
      // вертикаль принадлежит приложению (qwen или alt-screen 1049 — less/vim
      // внутри shell), колесо ВСЕГДА уходит в него — SGR-мышь при tracking+1006,
      // иначе стрелки, как alternate scroll в iTerm2; панель зеркалит экран
      // приложения (stick=true). Панельный скроллбэк в qwen-сессии — Shift+колесо
      // или полоса прокрутки. Обычный shell — колесо читает скроллбэк панели,
      // стрелки не шлются (вверх = история команд, портит промпт).
      const view = this.view;
      this.body.addEventListener('wheel', (e) => {
        if (e.shiftKey || e.ctrlKey) {
          if (e.deltaY < 0) view.stick = false;
          return;
        }
        const conn = this.activeConn();
        const appOwns = !!(conn && conn.alive && (conn.kind === 'qwen' || (conn.model && conn.model.altScreen)));
        if (!appOwns) {
          const b = view.body;
          const atBottom = b.scrollTop + b.clientHeight >= b.scrollHeight - 4;
          if (e.deltaY < 0) view.stick = false;
          else if (atBottom) view.stick = true;
          return;
        }
        // вертикаль принадлежит приложению: колесо = его ввод
        e.preventDefault(); // passive:false — иначе Chrome тихо не применит
        view.stick = true; // панель зеркалит текущий экран приложения
        if (!conn.ws || conn.ws.readyState !== WebSocket.OPEN) return;
        const lineH = view.lineH || 18;
        const dm = e.deltaMode;
        const dpx = e.deltaY * (dm === 1 ? lineH : dm === 2 ? lineH * 30 : 1);
        conn.wheelAccPx = (conn.wheelAccPx || 0) + dpx;
        // Живой фидбек Олега: его qwen (0.24.6) включает tracking (?1002+?1006),
        // но игнорирует SGR wheel-события — канал мёртв; стрелки же работают
        // (клавиатура скроллит). Поэтому для qwen-сессий колесо конвертируется
        // в стрелки ВСЕГДА, SGR-мышь оставляем только alt-screen (less/vim сами
        // её включают и умеют). Если будущий qwen начнёт понимать wheel-события,
        // это место вернётся к модели.tracking.
        const forceArrows = conn.kind === 'qwen';
        const r = global.TermModel.wheelToBytes(conn.wheelAccPx, lineH, {
          sgrMouse: forceArrows ? false : conn.model.sgrMouse,
          mouseTracking: forceArrows ? 0 : conn.model.mouseTracking,
        });
        conn.wheelAccPx = r.rest;
        if (r.bytes) conn.ws.send(r.bytes);
      }, { passive: false });
      this._updateCounters();
    },

    /** Осознанный запуск/переключение кнопкой: серверу уходит switch=1. */
    open(cwd, kind) {
      kind = kind === 'qwen' ? 'qwen' : 'shell';
      this.panel.hidden = false;
      this.panelOpen = true;
      this._setActive(cwd);
      const conn = this.conns.get(cwd);
      if (conn && conn.ws && conn.ws.readyState <= WebSocket.OPEN) {
        if (conn.sessionless) {
          // пассивное подключение без сессии: запуск через op start
          conn.ws.send(JSON.stringify({ op: 'start', kind }));
          return;
        }
        const kindChanged = conn.kind !== kind;
        const wasDead = conn.alive === false;
        if (!kindChanged && !wasDead) {
          this._syncToolbar(conn);
          this.view.reset(conn.model);
          if (conn.mode !== 'tmux' && conn.fixedCols) this.view.fitFixed(conn.fixedCols);
          this.body.focus();
          this.renderSessions();
          return;
        }
        // осознанный старт: смена типа (рестарт на сервере) или оживление мёртвой —
        // локальную историю сбрасываем, как и «⟳» (симметрия, ревью цикл №1)
        conn.ws.send(JSON.stringify({ op: 'start', kind }));
        if (kindChanged) { conn.kind = kind; this._onKindChanged(conn); }
        else { conn.model.reset(); this.view.reset(conn.model); }
        this.body.focus();
        return;
      }
      if (conn) this._dropConnRecord(cwd); // мёртвый сокет — чистим запись, историю не теряем
      const fresh = this._newConn(cwd, kind);
      this._connect(fresh, { switch: true });
      this.body.focus();
    },

    /** Следование за выбором ворктри в дереве — только при открытой панели. */
    showFor(cwd) {
      if (!this.panelOpen) return;
      const conn = this.conns.get(cwd);
      if (conn && conn.ws && conn.ws.readyState <= WebSocket.OPEN && !conn.sessionless) {
        // re-attach: модель и история этой сессии на месте, qwen не трогаем
        this._setActive(cwd);
        this._syncToolbar(conn);
        this.view.reset(conn.model);
        this.view.remeasure();
        if (conn.mode !== 'tmux' && conn.fixedCols) this.view.fitFixed(conn.fixedCols);
        this.view.render();
        document.getElementById('term-dead').hidden = conn.alive !== false;
        this._updateCounters();
        this.body.focus();
        return;
      }
      // активной сессии с живым соединением нет — пустое состояние
      this._setActive(cwd);
      this.view.reset(null);
      this._syncToolbar(conn || null);
      if (!conn) this._syncToolbarPathOnly(cwd); // путь ворктри в тулбаре даже без сессии
      const aliveInTree = global.App && global.App.treeHasTerminalAlive
        ? global.App.treeHasTerminalAlive(cwd)
        : false;
      if (conn && conn.dead && conn.deadReason) {
        // сессия умерла в фоне — модель локальна, показываем причину
        this._renderEmptyState('сессия завершена — ' + conn.deadReason, conn, []);
        return;
      }
      const buttons = [];
      if (aliveInTree) {
        buttons.push({ label: 'подключиться к живой сессии', act: () => this._connectPassive(cwd) });
      }
      buttons.push({ label: '⌨ терминал', act: () => this.open(cwd, 'shell'), warn: aliveInTree ? 'в этом ворктри живая сессия — запуск другого типа перезапустит её' : '' });
      buttons.push({ label: '🤖 Qwen-сессия', act: () => (global.App && global.App.openNativeQwen ? global.App.openNativeQwen(cwd) : this.open(cwd, 'qwen')), warn: aliveInTree ? 'в этом ворктри живая сессия — запуск другого типа перезапустит её' : '' });
      this._renderEmptyState(
        aliveInTree ? 'здесь живёт сессия (открыта из другой вкладки или до перезагрузки страницы)'
          : 'сессии нет в этом ворктри — запусти кнопкой',
        null,
        buttons
      );
    },

    /** Скрыть панель: соединения НЕ рвём — вернулся, всё на месте. */
    hide() { this.panel.hidden = true; this.panelOpen = false; },

    /** «⌨ терминал проекта»: если в ворктри живая сессия любого kind —
     *  подключаемся к НЕЙ (пассивный attach, рестарта нет); иначе запускаем
     *  shell. Идемпотентность из запроса Олега (#10): новый терминал не
     *  открывается, если терминал уже открыт. */
    openTermProject(cwd, aliveKnown) {
      if (aliveKnown) this.attachAlive(cwd);
      else this.open(cwd, 'shell');
    },

    /** Пассивное подключение к живой сессии (kind узнаем из hello) с тостом. */
    attachAlive(cwd) {
      const conn = this.conns.get(cwd);
      if (conn && conn.ws && conn.ws.readyState === WebSocket.OPEN && !conn.sessionless) {
        this._setActive(cwd);
        this._syncToolbar(conn);
        this.view.reset(conn.model);
        if (conn.mode !== 'tmux' && conn.fixedCols) this.view.fitFixed(conn.fixedCols);
        this.view.render();
        this.body.focus();
        this.renderSessions();
        return;
      }
      if (conn && conn.ws) this._dropConnRecord(cwd); // мёртвый сокет — чистим
      const fresh = this._newConn(cwd, 'shell');
      fresh._attachToast = true; // hello скажет фактический kind — сообщим тостом
      this._setActive(cwd);
      this._connect(fresh, { switch: false });
    },

    /** Клик по чипу полосы сессий: переключение на сессию ворктри. Живая —
     *  re-attach, мёртвая с локальной историей — чтение истории, живая на
     *  сервере без локального conn — пассивное подключение. */
    switchTo(cwd) {
      const conn = this.conns.get(cwd);
      if (conn) {
        this._setActive(cwd);
        this._syncToolbar(conn);
        this.view.reset(conn.model);
        if (conn.mode !== 'tmux' && conn.fixedCols) this.view.fitFixed(conn.fixedCols);
        document.getElementById('term-dead').hidden = conn.alive !== false;
        this.view.render();
        this._updateCounters();
        this.body.focus();
        this.renderSessions();
        return;
      }
      const aliveInTree = global.App && global.App.treeHasTerminalAlive ? global.App.treeHasTerminalAlive(cwd) : false;
      if (aliveInTree) this.attachAlive(cwd);
      else this._setActive(cwd); // мёртвая и без сервера — пустое состояние
    },

    /** Полоса открытых сессий (follow-up #10, гибрид tmux×VS Code): чип на
     *  каждую сессию — union локального реестра и дерева (terminalAlive, в т.ч.
     *  сироты tmux после рестарта сервера). Стабильный порядок: conns, затем
     *  деревные; активный подсвечен. */
    renderSessions() {
      const strip = document.getElementById('term-sessions');
      if (!strip) return;
      const items = [];
      const seen = new Set();
      for (const [cwd, c] of this.conns) {
        seen.add(cwd);
        items.push({ cwd, conn: c });
      }
      const tree = global.App && global.App.tree ? global.App.tree : [];
      for (const p of tree) for (const w of p.worktrees || []) {
        if (seen.has(w.path) || !w.terminalAlive) continue;
        items.push({ cwd: w.path, conn: null });
      }
      // бейдж в шапке — навигационная подсказка при скрытой панели
      const badge = document.getElementById('sessions-badge');
      if (badge) {
        badge.textContent = `терминалов: ${items.length}`;
        badge.hidden = items.length === 0;
      }
      strip.textContent = '';
      if (!items.length) { strip.hidden = true; return; }
      strip.hidden = false;
      for (const it of items) {
        const meta = global.App && global.App.treeMeta ? global.App.treeMeta(it.cwd) : null;
        const chip = document.createElement('button');
        chip.className = 'sess-chip' + (it.cwd === this.active ? ' active' : '');
        const dot = document.createElement('span');
        dot.className = 'sess-dot' + (it.conn ? (it.conn.alive === false ? ' dead' : ' on') : ' bg');
        chip.appendChild(dot);
        const label = document.createElement('span');
        label.className = 'sess-label';
        label.textContent = `${meta ? meta.project : (it.cwd.split('/').pop() || '?')}${meta && meta.branch ? '·' + meta.branch : ''}`;
        chip.appendChild(label);
        if (it.conn && it.conn.kind === 'qwen') chip.appendChild(document.createTextNode(' 🤖'));
        chip.title = (it.cwd) + (it.conn ? (it.conn.alive === false ? ' — сессия завершена (история читается)' : ' — живая') : ' — живая в другом контексте, подключиться');
        chip.addEventListener('click', () => this.switchTo(it.cwd));
        strip.appendChild(chip);
        if (it.cwd === this.active) requestAnimationFrame(() => chip.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
      }
    },

    focus() { if (!this.panel.hidden) this.body.focus(); },

    /** Удаление ворктри: прибить клиентскую сессию и убрать из реестра. */
    dropFor(cwd) {
      const conn = this.conns.get(cwd);
      if (!conn) return;
      if (conn.ws) { try { conn.ws.onclose = null; conn.ws.close(); } catch (e) { /* ignore */ } }
      this.conns.delete(cwd);
      if (this.active === cwd) {
        this.active = null;
        this.view.reset(null);
        this._renderEmptyState('ворктри удалён — сессия закрыта');
        this._syncToolbar(null);
      }
      this.renderSessions();
    },

    /** Путь ворктри в тулбаре, когда сессии нет (conn отсутствует). */
    _syncToolbarPathOnly(cwd) {
      const pathEl = document.getElementById('term-path');
      const meta = global.App && global.App.treeMeta ? global.App.treeMeta(cwd) : null;
      const parts = cwd.split('/').filter(Boolean);
      const tail = parts.length > 2 ? '…/' + parts.slice(-2).join('/') : cwd;
      pathEl.textContent = meta ? `${meta.project} · ${meta.branch || 'detached'} · ${tail}` : tail;
      pathEl.title = cwd;
    },

    _newConn(cwd, kind) {
      const conn = {
        cwd,
        kind,
        ws: null,
        model: new global.TermModel(),
        mode: null,
        alive: null,
        fixedCols: null,
        sessionless: false,
        dead: false,
        deadReason: null,
        lastError: null,
        historyLoading: false, // догрузка истории в полёте (tmux)
        historyDone: false,    // режим без истории — больше не спрашиваем
        counters: { sent: 0, rx: 0, frames: 0, dropped: 0 },
      };
      this.conns.set(cwd, conn);
      return conn;
    },

    _dropConnRecord(cwd) {
      const conn = this.conns.get(cwd);
      if (conn && conn.ws) { try { conn.ws.onclose = null; conn.ws.close(); } catch (e) { /* ignore */ } }
      this.conns.delete(cwd);
    },

    _connect(conn, { switch: switchReq = false } = {}) {
      this.view.reset(conn.model);
      this.view.remeasure(); // при hidden макет нулевой — мерим после показа
      this._syncToolbar(conn);
      this._setStatus('connect', 'подключение…');
      document.getElementById('term-mode').textContent = conn.kind === 'qwen' ? 'Qwen-сессия' : 'терминал';
      document.getElementById('term-dead').hidden = true;

      const g = this.view.grid();
      const url = `ws://${location.host}/term?cwd=${encodeURIComponent(conn.cwd)}&kind=${conn.kind}&cols=${g.cols}&rows=${g.rows}` +
        (switchReq ? '&switch=1' : '');
      try {
        conn.ws = new WebSocket(url);
      } catch (e) {
        this._setStatus('err', 'WebSocket: ' + e.message);
        return;
      }
      conn.ws.onmessage = (e) => this._onFrame(conn, e.data);
      conn.ws.onopen = () => { if (this.active === conn.cwd) this._setStatus('open', 'живое соединение'); this.renderSessions(); };
      conn.ws.onclose = (e) => {
        conn.ws = null; // сокет мёртв; модель и история локальна
        this.renderSessions();
        if (this.active === conn.cwd) {
          this._setStatus('closed', `соединение закрыто${e.reason ? ': ' + e.reason : ''} (${e.code})`);
          this._renderEmptyState('нет соединения — «⟳» переподключит', conn);
        }
      };
      conn.ws.onerror = () => {};
      this._updateCounters();
    },

    /** Пассивное подключение к живой сессии (kind узнается из hello сервера). */
    _connectPassive(cwd) {
      let conn = this.conns.get(cwd);
      if (!conn) conn = this._newConn(cwd, 'shell');
      this._setActive(cwd);
      this._connect(conn, { switch: false });
    },

    _setActive(cwd) {
      this.active = cwd;
      this.panel.hidden = false;
      this.panelOpen = true;
      if (this.view) this.view.stick = true; // новая выбранная сессия — начинаем с живого хвоста
      if (this.conns) this.renderSessions();
    },

    _syncToolbar(conn) {
      const pathEl = document.getElementById('term-path');
      const modeEl = document.getElementById('term-mode');
      if (!conn) {
        pathEl.textContent = '(сессия не выбрана)';
        pathEl.title = '';
        modeEl.textContent = 'режим: —';
        return;
      }
      // путь хвостом: у всех ворктри общий длинный префикс — в ellipsis уникальное
      // имя ворктри «не меняется» с точки зрения пользователя; полный путь — в тултипе
      const meta = global.App && global.App.treeMeta ? global.App.treeMeta(conn.cwd) : null;
      const parts = conn.cwd.split('/').filter(Boolean);
      const tail = parts.length > 2 ? '…/' + parts.slice(-2).join('/') : conn.cwd;
      pathEl.textContent = meta ? `${meta.project} · ${meta.branch || 'detached'} · ${tail}` : tail;
      pathEl.title = conn.cwd;
      modeEl.textContent = (conn.kind === 'qwen' ? 'Qwen-сессия' : 'терминал') + (conn.mode ? ' · ' + conn.mode : '');
      this.panel.dataset.mode = conn.mode || '';
    },

    _onKindChanged(conn) {
      // тип сменился op-ом: сбрасываем локальную картину — сервер начал новую сессию
      conn.model.reset();
      conn.mode = null;
      conn.alive = null;
      conn.fixedCols = null;
      conn.sessionless = false;
      conn.dead = false;
      conn.deadReason = null;
      this.view.reset(conn.model);
      if (this.active === conn.cwd) this._syncToolbar(conn);
    },

    restart() {
      const conn = this.activeConn();
      if (!conn) return;
      if (conn.ws && conn.ws.readyState === WebSocket.OPEN && !conn.sessionless) {
        // «⟳ под новый размер»: панель могли растянуть — PTY пересоздаётся
        // под актуальную геометрию (в expect-режиме иначе не обновить)
        const g = this.view.grid();
        conn.ws.send(JSON.stringify({ op: 'restart', cols: g.cols, rows: g.rows }));
        conn.model.reset();
        this.view.reset(conn.model);
      } else if (conn.cwd) {
        this.open(conn.cwd, conn.kind); // сервер умер или закрыл соединение — переподключаемся
      }
    },

    /** Кнопка баннера «пересоздать под новый размер». */
    _recreateUnderPanel() {
      const conn = this.activeConn();
      if (!conn || !conn.ws || conn.ws.readyState !== WebSocket.OPEN) return;
      const g = this.view.grid();
      conn.ws.send(JSON.stringify({ op: 'restart', cols: g.cols, rows: g.rows }));
      document.getElementById('term-resize-note').hidden = true;
    },

    kill() {
      const conn = this.activeConn();
      if (conn && conn.ws && conn.ws.readyState === WebSocket.OPEN) conn.ws.send('{"op":"kill"}');
    },

    _onFrame(conn, text) {
      conn.counters.frames++;
      conn.counters.rx += text.length;
      if (text.charCodeAt(0) === 0x7b) {
        try {
          const o = JSON.parse(text);
          if (o && typeof o === 'object' && typeof o.op === 'string') {
            this._onOp(conn, o);
            if (this.active === conn.cwd) this._updateCounters();
            return;
          }
        } catch (e) { /* не op — обычный вывод */ }
      }
      conn.model.write(text);
      // DOM-рендер только активной сессии: фоновые копят вывод в своих моделях
      if (this.active === conn.cwd) {
        this.view.render();
        this._updateCounters();
      }
    },

    _onOp(conn, o) {
      const isActive = this.active === conn.cwd;
      switch (o.op) {
        case 'hello':
          conn.mode = o.mode;
          conn.alive = !!o.alive;
          if (conn._attachToast) {
            conn._attachToast = false;
            if (conn.alive && global.App && global.App.toast) {
              global.App.toast(o.kind === 'qwen' ? 'подключён к живой Qwen-сессии' : 'подключён к живому терминалу', 'ok');
            }
          }
          if (o.sessionless) {
            conn.sessionless = true;
            conn.alive = false;
            conn.deadReason = o.reason || 'сессии нет';
            if (isActive) this._renderEmptyState(conn.deadReason, conn);
            break;
          }
          // ИНВАРИАНТ: живой hello обязан сбросить sessionless/dead — иначе панель
          // вечно показывает пустое состояние при живом подключении, _connectPassive
          // плодит второй WebSocket, «⟳» перестаёт перезапускать (ревью цикл №1)
          conn.sessionless = false;
          if (conn.alive) { conn.dead = false; conn.deadReason = null; }
          // эталонные cols/rows сессии (PTY) — для баннера «размер панели изменился»
          // и границы экрана в TermModel (ED2/ED3)
          if (o.cols) conn.size0 = { cols: o.cols };
          if (o.rows && conn.model) conn.model.screenRows = o.rows;
          // kind берём из hello: пассивное подключение могло попасть в сессию другого типа
          conn.kind = o.kind === 'qwen' ? 'qwen' : 'shell';
          if (isActive) {
            this.panel.dataset.mode = o.mode;
            document.getElementById('term-mode').textContent = (conn.kind === 'qwen' ? 'Qwen-сессия' : 'терминал') + ' · ' + o.mode;
          }
          if (o.mode === 'tmux') {
            conn.fixedCols = null;
            if (isActive) this._sendResize(conn);
          } else {
            conn.fixedCols = (o.cols || 80);
            if (isActive) this.view.fitFixed(conn.fixedCols);
          }
          if (isActive) this._updateAlive(conn, o.alive ? null : 'сессия не жива');
          this.renderSessions();
          break;
        case 'status':
          conn.alive = !!o.alive;
          // kind приходит и в status: сервер мог рестартовать сессию другим типом (op start)
          if (o.kind) conn.kind = o.kind === 'qwen' ? 'qwen' : 'shell';
          if (o.cols) conn.size0 = { cols: o.cols };
          if (o.rows && conn.model) conn.model.screenRows = o.rows;
          if (!o.alive) { conn.dead = true; conn.deadReason = o.reason || null; }
          if (o.sessionless) conn.sessionless = true;
          else { conn.sessionless = false; if (conn.alive) { conn.dead = false; conn.deadReason = null; } }
          if (isActive) {
            this._syncToolbar(conn);
            this._updateAlive(conn, o.reason);
          }
          this.renderSessions();
          break;
        case 'history':
          // догрузка истории (tmux capture): заменяем модель полным экраном+буфером.
          // Повторная догрузка у верха — осознанное «обновить историю»: historyDone
          // ставится только для режимов без истории (expect), чтобы не спрашивать зря
          conn.historyLoading = false;
          if (o.unsupported) { conn.historyDone = true; break; } // режим без истории — не спрашиваем
          if (o.text) {
            conn.model.reset();
            conn.model.write(o.text);
            if (this.active === conn.cwd) this.view.render();
          }
          break;
        case 'error':
          conn.lastError = String(o.message || 'ошибка');
          if (isActive) {
            this._setStatus('err', conn.lastError);
            this._showDead(conn.lastError);
          }
          break;
        default: break;
      }
    },

    _updateAlive(conn, reason) {
      if (conn.alive) {
        this._setStatus('alive', 'сессия жива');
        document.getElementById('term-dead').hidden = true;
      } else {
        this._setStatus('dead', 'сессия завершена');
        this._showDead('сессия завершена' + (reason ? ' — ' + reason : '') + ' — вводу некуда');
      }
    },

    /** Пустое состояние панели: текст причины + кнопки запуска (если уместны). */
    _renderEmptyState(msg, conn, buttons) {
      const box = document.getElementById('term-dead');
      box.textContent = '';
      box.appendChild(document.createTextNode(msg || ''));
      const cwd = (conn && conn.cwd) || this.active;
      const list = buttons || (cwd ? [
        { label: '⌨ терминал', act: () => this.open(cwd, 'shell') },
        { label: '🤖 Qwen-сессия', act: () => (global.App && global.App.openNativeQwen ? global.App.openNativeQwen(cwd) : this.open(cwd, 'qwen')) },
      ] : []);
      if (list.length) {
        const row = document.createElement('div');
        row.className = 'term-dead-actions';
        for (const b of list) {
          const btn = document.createElement('button');
          btn.className = 'btn sm';
          btn.textContent = b.label;
          if (b.warn) btn.title = b.warn;
          btn.addEventListener('click', b.act);
          row.appendChild(btn);
        }
        box.appendChild(row);
      }
      box.hidden = false;
    },

    _showDead(msg) {
      const box = document.getElementById('term-dead');
      box.textContent = msg;
      box.hidden = false;
    },

    _setStatus(kind, text) {
      const el = document.getElementById('term-status');
      el.textContent = text;
      el.dataset.kind = kind;
    },

    _updateCounters() {
      const c = this.activeConn();
      const el = document.getElementById('term-counters');
      if (!c) { el.textContent = ''; return; }
      const parts = [`↑${c.counters.sent}`, `↓${c.counters.rx}`, `кадров ${c.counters.frames}`];
      if (c.counters.dropped) parts.push(`дроп ${c.counters.dropped}`);
      el.textContent = parts.join(' · ');
    },

    _sendRaw(b) {
      const conn = this.activeConn();
      if (!conn || !conn.ws || conn.ws.readyState !== WebSocket.OPEN) {
        if (conn) conn.counters.dropped += b.length;
        this._updateCounters();
        return;
      }
      if (conn.alive === false) {
        conn.counters.dropped += b.length;
        this._updateCounters();
        this._showDead('сессия завершена — вводу некуда');
        return;
      }
      conn.ws.send(b);
      conn.counters.sent += b.length;
      this._updateCounters();
    },

    _sendResize(conn) {
      if (!conn.ws || conn.ws.readyState !== WebSocket.OPEN || conn.mode !== 'tmux') return;
      const g = this.view.grid();
      conn.ws.send(JSON.stringify({ op: 'resize', cols: g.cols, rows: g.rows }));
    },

    _onPanelResize() {
      const conn = this.activeConn();
      const note = document.getElementById('term-resize-note');
      if (!conn) { if (note) note.hidden = true; return; }
      if (conn.mode === 'tmux') {
        this._sendResize(conn); // tmux: ресайз живой, история в буфере панели
      } else if (conn.fixedCols) {
        this.view.fitFixed(conn.fixedCols);
        // expect/pipe: PTY фиксируется при старте — заметное изменение геометрии
        // предлагаем пересоздать сессию (кнопкой, без автоматики: авто-рестарт
        // молча убил бы работающую команду)
        if (conn.alive && conn.size0 && conn.size0.cols) {
          const g = this.view.grid();
          const diff = Math.abs(g.cols - conn.size0.cols) / Math.max(1, conn.size0.cols);
          if (diff > 0.12) {
            document.getElementById('term-resize-text').textContent = 'размер панели изменился — PTY сессии остался прежним';
            note.hidden = false;
          } else {
            note.hidden = true;
          }
        }
      }
      this.view.render();
    },

    _onKey(e) {
      if (e.metaKey) return; // Cmd — копипаст остаётся браузеру
      // IME-ввод (CJK): keydown 229/Process — текст придёт через composition/paste,
      // а не через keydown — пропускаем, иначе ввод сыплется мусором (xterm.js CompositionHelper)
      if (e.isComposing || e.keyCode === 229 || e.key === 'Process') return;
      // Shift+PageUp/PageDown — скроллбэк панели (как в терминалах), не уходит в qwen:
      // без Shift клавиши прокрутки по дизайну идут в приложение — иначе
      // «читать историю клавиатурой» невозможно вовсе
      if (e.shiftKey && !e.ctrlKey && !e.altKey && (e.key === 'PageUp' || e.key === 'PageDown')) {
        e.preventDefault();
        const dir = e.key === 'PageUp' ? -1 : 1;
        this.view.body.scrollBy({ top: dir * this.view.body.clientHeight * 0.85 });
        return;
      }
      const conn = this.activeConn();
      const b = this._keyBytes(e, !!(conn && conn.model && conn.model.cursorKeysApp));
      if (b === null) return;
      e.preventDefault();
      this._sendRaw(b);
    },

    _keyBytes(e, cursorKeysApp) {
      const k = e.key;
      // модифицированные клавиши → xterm-последовательности: Shift+Tab = BackTab (ESC[Z),
      // Shift/Ctrl/Alt + стрелки/Home/End/PgUp/PgDn/Del/Ins = CSI 1;<mod>X (mod: 1+shift,
      // +2=alt, +4=ctrl) — так их кодируют VS Code/xterm-совместимые приложения (qwen/ink парсит);
      // Shift+Enter = submit ('\r'), Ctrl+Enter = перенос ('\n') — поведение прежнее сохранено
      if (e.shiftKey || e.altKey || e.ctrlKey) {
        let mod = 1;
        if (e.shiftKey) mod += 1;
        if (e.altKey) mod += 2;
        if (e.ctrlKey) mod += 4;
        const csi1 = { ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D', Home: 'H', End: 'F' }[k];
        const tilde = { PageUp: '5', PageDown: '6', Insert: '2', Delete: '3' }[k];
        if (tilde !== undefined) {
          // Shift/Ctrl+Ins — системный копипаст, в терминал не слать (xterm.js); Alt+Ins — слать
          if (k === 'Insert' && (mod === 2 || mod === 5)) return null;
          return `\x1b[${tilde};${mod}~`;
        }
        if (csi1 !== undefined) return `\x1b[1;${mod}${csi1}`;
        if (k === 'Tab') {
          if (e.shiftKey && !e.ctrlKey && !e.altKey) return '\x1b[Z'; // BackTab — «Shift+Tab» qwen
          return null; // Ctrl/Alt+Tab — перехватывает ОС/браузер
        }
        if (k === 'Enter') return mod === 5 ? '\n' : '\r';
        if (k === ' ') return e.ctrlKey ? '\x00' : ' ';
        if (k.length === 1) {
          if (e.ctrlKey) return null; // Ctrl(+Shift)+символ — не терминальный ввод
          return '\x1b' + k; // Alt+печатный — ESC-префикс (meta)
        }
        return null;
      }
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
        if (k === 'Backspace') return '\x1b\x7f'; // Alt+Backspace = удалить слово назад (readline)
        if (k && k.length === 1) return '\x1b' + k;
        return null;
      }
      switch (k) {
        case 'Enter': return '\r';
        case 'Backspace': return '\x7f';
        case 'Tab': return '\t';
        case 'Escape': return '\x1b';
        case 'ArrowUp': return cursorKeysApp ? '\x1bOA' : '\x1b[A';
        case 'ArrowDown': return cursorKeysApp ? '\x1bOB' : '\x1b[B';
        case 'ArrowRight': return cursorKeysApp ? '\x1bOC' : '\x1b[C';
        case 'ArrowLeft': return cursorKeysApp ? '\x1bOD' : '\x1b[D';
        case 'Home': return cursorKeysApp ? '\x1bOH' : '\x1b[H';
        case 'End': return cursorKeysApp ? '\x1bOF' : '\x1b[F';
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
