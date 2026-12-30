/*
 * app.js — диспетчерская: дерево «проекты → ворктри» (бейджи статусов),
 * панель деталей ворктри (IDE/терминал/создать/удалить), формы создания
 * и удаления ворктри, автообновление ≤5 с, тосты с человекочитаемыми ошибками.
 */
(function (global) {
  'use strict';

  const POLL_MS = 4000;
  const BASE_FONT = 14;
  const CLIENT_VERSION = '1.14.1'; // синхронно с package.json; selfcheck сверяет с сервером
  const RELOAD_KEY = 'webtree.autoreload'; // loop-guard автообновления вкладки

  async function api(path, opts) {
    const res = await fetch(path, opts);
    let body = null;
    try { body = await res.json(); } catch (e) { /* не JSON */ }
    return { status: res.status, body };
  }

  async function post(path, payload) {
    return api(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ── раскладка: сплиттеры + сохранение в localStorage ──────────── */
  const Layout = {
    KEY: 'webtree.layout.v1',
    state: { treeW: null, termH: null, side: false, sideW: null },

    load() {
      try {
        const j = JSON.parse(localStorage.getItem(this.KEY) || '{}');
        return j && typeof j === 'object' ? j : {};
      } catch (e) { return {}; }
    },

    save() {
      try { localStorage.setItem(this.KEY, JSON.stringify(this.state)); }
      catch (e) { /* приватный режим — раскладка не сохранится, это не фатально */ }
    },

    init() {
      Object.assign(this.state, this.load());
      this.apply();
      const wa = document.getElementById('workarea');
      this._wireSplit(
        document.getElementById('split-tree'),
        (e) => {
          this.state.treeW = Math.max(240, Math.min(e.clientX, Math.max(320, wa.clientWidth - 320)));
        },
        () => { this.state.treeW = null; },
        () => `дерево ${this.state.treeW ? Math.round(this.state.treeW) + 'px' : '360px (по умолчанию)'}`
      );
      this._wireSplit(
        document.getElementById('split-term'),
        (e) => {
          if (this.state.side) this.state.sideW = Math.max(280, Math.min(wa.clientWidth - e.clientX, Math.max(320, wa.clientWidth - 300)));
          else this.state.termH = Math.max(160, Math.min(wa.clientHeight - e.clientY, Math.max(200, wa.clientHeight - 200)));
        },
        () => { if (this.state.side) this.state.sideW = null; else this.state.termH = null; },
        () => (this.state.side
          ? `колонка ${this.state.sideW ? Math.round(this.state.sideW) + 'px' : '42% (по умолчанию)'}`
          : `высота ${this.state.termH ? Math.round(this.state.termH) + 'px' : '46% (по умолчанию)'}`)
      );
      document.getElementById('term-side').addEventListener('click', () => this.toggleSide());
    },

    apply() {
      const wa = document.getElementById('workarea');
      const tree = document.getElementById('tree');
      const panel = document.getElementById('term-panel');
      // старый index.html из кэша + новый app.js: #workarea отсутствует — не ронять
      // весь init (баннер «страница устарела» из loadState подскажет Cmd+Shift+R)
      if (!wa || !panel) return;
      wa.classList.toggle('side', !!this.state.side);
      if (this.state.treeW) tree.style.width = this.state.treeW + 'px';
      if (this.state.side) {
        if (this.state.sideW) panel.style.width = this.state.sideW + 'px';
        panel.style.height = 'auto';
      } else {
        if (this.state.termH) panel.style.height = this.state.termH + 'px';
        panel.style.width = 'auto';
      }
      const btn = document.getElementById('term-side');
      if (btn) btn.textContent = this.state.side ? '▤ снизу' : '▤ сбоку';
      if (global.TermUI && global.TermUI._onPanelResize) global.TermUI._onPanelResize();
    },

    toggleSide() {
      this.state.side = !this.state.side;
      this.apply();
      this.save();
      this.toast(this.state.side ? 'терминал: правая колонка' : 'терминал: снизу', 'ok');
    },

    _wireSplit(splitEl, onMove, onReset, chipText) {
      splitEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        document.body.classList.add('dragging-split');
        splitEl.classList.add('drag');
        // setPointerCapture — опциональное усиление: не полагаемся на него,
        // drag ведут document-листенеры (грабли Safari: сорвавшийся capture
        // оставлял «зависший» сплиттер и мёртвый drag)
        try { splitEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        const chip = document.createElement('div');
        chip.className = 'drag-chip';
        chip.textContent = chipText();
        document.body.appendChild(chip);
        const place = (ev) => { chip.style.left = (ev.clientX + 14) + 'px'; chip.style.top = (ev.clientY + 12) + 'px'; };
        place(e);
        const move = (ev) => {
          // кнопку отпустили вне окна — Safari мог не дать pointerup: завершаем
          if (ev.buttons === 0) { up(); return; }
          onMove(ev);
          this.apply();
          chip.textContent = chipText();
          place(ev);
        };
        const up = () => {
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', up);
          document.removeEventListener('pointercancel', up); // trackpad-жест отбирает поток
          global.removeEventListener('blur', up);
          document.body.classList.remove('dragging-split');
          splitEl.classList.remove('drag');
          chip.remove();
          this.save(); // положение панелей — между сессиями браузера
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
        document.addEventListener('pointercancel', up);
        global.addEventListener('blur', up);
      });
      splitEl.addEventListener('dblclick', () => {
        onReset();
        this.apply();
        this.save();
      });
    },
  };

  const App = {
    state: null,
    tree: [],
    expanded: new Set(),
    selected: null, // {project, path}
    // 1.13: свёрнутость карточек прогонов — в App-стейте (не в DOM): полный
    // ререндер каждые 4 с не должен сбивать пользовательское сворачивание
    collapsedRuns: new Set(), // ключи, свёрнутые вручную
    expandedRuns: new Set(), // ключи, развёрнутые вручную (не «горячие»)
    _detailsSig: null, // сигнатурный диф рендера деталей (§2.8 спеки 1.13)
    _timer: null,
    _lastUpdated: null,
    _versionMismatch: null,

    async init() {
      global.TermUI.init();
      Layout.init();
      // раскрытые проекты — часть раскладки: восстанавливаем до первого рендера
      if (Array.isArray(Layout.state.expanded)) this.expanded = new Set(Layout.state.expanded);
      document.getElementById('btn-refresh').addEventListener('click', () => this.pollNow());
      document.getElementById('btn-setup').addEventListener('click', () => this.openSetupModal());
      await this.loadState();
      await this.pollNow();
      this._timer = setInterval(() => this.pollNow(), POLL_MS);
      setInterval(() => this._tickUpdated(), 1000);
    },

    /**
     * Самолечение рассинхрона: версия приходит в /api/tree (тот же 4-с polling).
     * Сервер перезапустили с новым кодом → вкладка обновляется сама; при живых
     * терминальных коннах reload убил бы их WebSocket'ы — показываем баннер.
     * Loop-guard 60 с: если авто-reload уже был и не помог (кэш), дальше баннер.
     */
    _handleServerVersion(serverVersion) {
      if (!serverVersion) return;
      if (serverVersion === CLIENT_VERSION) { this._versionMismatch = null; return; }
      this._versionMismatch = `страница устарела (клиент ${CLIENT_VERSION}, сервер ${serverVersion})`;
      let last = 0;
      try { last = parseInt(sessionStorage.getItem(RELOAD_KEY) || '0', 10) || 0; } catch (e) { /* приватный режим */ }
      const guarded = Date.now() - last < 60000;
      let liveConn = false;
      if (global.TermUI && global.TermUI.conns) {
        for (const c of global.TermUI.conns.values()) {
          if (c.ws && c.ws.readyState === WebSocket.OPEN && c.alive) { liveConn = true; break; }
        }
      }
      if (!guarded && (document.hidden || !liveConn)) {
        try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch (e) { /* ignore */ }
        // ?v= — bust закэшированного index.html поверх no-store (follow-up #7)
        location.replace(location.pathname + '?v=' + encodeURIComponent(serverVersion));
        return;
      }
      this.globalError(this._versionMismatch + ' — обнови вкладку (Cmd+R)');
    },

    async loadState() {
      const { body } = await api('/api/state');
      this.state = body;
      if (!body) {
        this.globalError('не удалось получить /api/state — сервер жив?');
        return;
      }
      // рассинхрон «страница из кэша Safari / сервер после апдейта» — виден сразу;
      // дальше разрулит _handleServerVersion в поллинге (auto-reload или баннер)
      if (body.version !== CLIENT_VERSION) {
        this._versionMismatch = `страница устарела (клиент ${CLIENT_VERSION}, сервер ${body.version})`;
        this.globalError(this._versionMismatch + ' — обнови вкладку (Cmd+R)');
      }
      const cfg = body.config || {};
      const parts = [`v${body.version}`, `конфиг: ${cfg.path || 'нет'} (${cfg.source || '—'})`];
      if (cfg.warnings && cfg.warnings.length) parts.push('⚠ ' + cfg.warnings.join('; '));
      parts.push(`терминал: ${body.terminalMode}`);
      const badge = document.getElementById('server-info');
      badge.textContent = parts.join(' · ');
      badge.title = (cfg.warnings || []).join('\n') || 'предупреждений нет';
    },

    globalError(msg) {
      const e = document.getElementById('global-error');
      e.textContent = msg;
      e.hidden = !msg;
    },

    async pollNow() {
      const conn = document.getElementById('conn-badge');
      try {
        const { body } = await api('/api/tree');
        if (!body || !body.ok) throw new Error((body && body.error) || 'нет ok в ответе');
        this._handleServerVersion(body.version);
        this.tree = body.tree;
        this._lastUpdated = Date.now();
        conn.textContent = 'на связи' + (this.state ? ` · ${this.state.host}:${this.state.port}` : '');
        conn.dataset.kind = 'ok';
        this.globalError(this._versionMismatch ? this._versionMismatch + ' — обнови вкладку (Cmd+R)' : '');
        this.renderTree();
        this.renderDetails();
        // полоса сессий + бейдж «терминалов: N» живут на union с деревом
        if (global.TermUI && global.TermUI.renderSessions) global.TermUI.renderSessions();
      } catch (e) {
        conn.textContent = 'нет связи';
        conn.dataset.kind = 'err';
        this.globalError('не удалось обновить дерево: ' + e.message);
      }
    },

    _tickUpdated() {
      const elx = document.getElementById('updated');
      if (this._lastUpdated == null) { elx.textContent = ''; return; }
      const s = Math.round((Date.now() - this._lastUpdated) / 1000);
      elx.textContent = 'обновлено ' + s + ' с назад';
    },

    /* ── дерево ─────────────────────────────────────────────────── */

    projectOf(name) { return this.tree.find((p) => p.name === name) || null; },

    worktreeOf(project, path) {
      const p = this.projectOf(project);
      return p ? p.worktrees.find((w) => w.path === path) || null : null;
    },

    renderTree() {
      const root = document.getElementById('tree');
      root.textContent = '';
      if (!this.tree.length) {
        const empty = el('div', 'empty', 'проектов нет — настрой конфиг project-tree.json рядом с server.js');
        const setup = el('button', 'btn sm', '⚙ Настроить с агентом');
        setup.title = 'готовый промпт для любого AI-агента: задаст вопросы и запишет конфиг';
        setup.addEventListener('click', () => this.openSetupModal());
        empty.appendChild(document.createElement('br'));
        empty.appendChild(setup);
        root.appendChild(empty);
        return;
      }
      for (const p of this.tree) {
        const wrap = el('div', 'project');
        wrap.dataset.name = p.name;
        const row = el('div', 'project-row' + (p.exists ? '' : ' missing'));
        row.appendChild(el('span', 'twisty', this.expanded.has(p.name) ? '▾' : '▸'));
        row.appendChild(el('span', 'pname', p.name));
        // 1.13: мини-точка состояния проекта вместо ⚠-бейджа (словарь §1.3)
        const pd = el('span', 'proj-dot ' + (!p.exists ? 'dot-red' : p.error ? 'dot-yellow' : 'dot-green'));
        pd.title = !p.exists ? (p.error || 'каталог проекта не существует') : (p.error || 'ок');
        row.appendChild(pd);
        if (p.exists) {
          row.appendChild(el('span', 'count', `${p.worktreeCount} ворктри`));
        } else {
          const err = el('span', 'count err', 'нет каталога');
          err.title = p.error || '';
          row.appendChild(err);
        }
        row.addEventListener('click', () => {
          if (this.expanded.has(p.name)) this.expanded.delete(p.name);
          else this.expanded.add(p.name);
          if (global.Layout) { global.Layout.state.expanded = [...this.expanded]; global.Layout.save(); }
          this.renderTree();
        });
        wrap.appendChild(row);

        if (this.expanded.has(p.name)) {
          const list = el('div', 'worktrees');
          if (!p.worktrees.length && p.exists) list.appendChild(el('div', 'empty small', 'ворктри нет'));
          for (const w of p.worktrees) {
            list.appendChild(this._worktreeRow(p, w));
          }
          wrap.appendChild(list);
        }
        root.appendChild(wrap);
      }
    },

    _worktreeRow(p, w) {
      const row = el('div', 'worktree' + (w.pathExists === false ? ' missing' : ''));
      const isSel = this.selected && this.selected.project === p.name && this.selected.path === w.path;
      if (isSel) row.classList.add('selected');

      // 1.13: ведущая LED-точка — «светофор» (приоритет красный > оранжевый >
      // жёлтый > циан > зелёный > серый); статус dirty/чистый/пути нет переехал
      // сюда из бейджей, причина цвета — в тултипе
      row.appendChild(this._wtDot(w));

      const label = el('span', 'branch mono');
      label.textContent = w.isMain ? '★ ' + (w.branch || 'detached') : (w.branch || 'detached');
      label.title = w.path + (w.detached ? ' (detached HEAD ' + (w.head || '') + ')' : '');
      row.appendChild(label);

      // бейджи — только служебные (↑N ↓M ⌨); статусы ворктри и ship-kit
      // читаются с точки и одного агрегатного бейджа
      const badges = el('span', 'wt-badges');
      if (w.ahead != null && w.ahead > 0) badges.appendChild(el('span', 'b blue', '↑' + w.ahead));
      if (w.behind != null && w.behind > 0) badges.appendChild(el('span', 'b magenta', '↓' + w.behind));
      if (w.terminalAlive) {
        const t = el('span', 'b cyan', '⌨');
        t.title = 'живой терминал/qwen-сессия';
        badges.appendChild(t);
      }
      const skBadge = this._shipkitBadge(w.shipkit);
      if (skBadge) badges.appendChild(skBadge);
      row.appendChild(badges);
      row.addEventListener('click', () => this.select(p.name, w.path));
      return row;
    },

    /* Цвет LED-точки ворктри по словарю §1.3 спеки 1.13; title — причина. */
    _wtDot(w) {
      let cls = 'dot-gray', why = w.error || 'статус неизвестен';
      const sk = w.shipkit;
      if (w.pathExists === false) {
        cls = 'dot-red'; why = w.error || 'каталог ворктри отсутствует';
      } else if (sk && sk.hasFailure) {
        cls = 'dot-red'; why = 'ship-kit: FAILURE — смотри журнал прогона';
      } else if (sk && (sk.totalWaiting > 0 || sk.gatesInFlight > 0)) {
        cls = 'dot-orange';
        why = 'ship-kit: ждёт тебя ' + sk.totalWaiting + (sk.gatesInFlight ? ' · гейтов в полёте ' + sk.gatesInFlight : '');
      } else if (w.dirty === true) {
        cls = 'dot-yellow'; why = 'есть изменения (dirty)';
      } else if (w.terminalAlive) {
        cls = 'dot-cyan'; why = 'живой терминал';
      } else if (w.dirty === false) {
        cls = 'dot-green'; why = 'рабочее дерево чистое';
      }
      const d = el('span', 'wt-dot ' + cls);
      d.title = why;
      return d;
    },

    /* ship-kit в дереве — один агрегатный бейдж вместо россыпи «🚢 …»:
       FAILURE красным → «ждёт N» оранжевым → «ок» зелёным (один прогон) → тишина. */
    _shipkitBadge(sk) {
      if (!sk || !sk.runs || !sk.runs.length) return null;
      let cls, text;
      // 1.14: контурные бейджи без «🚢»; счётчик — только при 2+ ожидающих (толком в тултипе)
      if (sk.hasFailure) { cls = 'red'; text = '✖ FAILURE'; }
      else if (sk.totalWaiting > 1) { cls = 'orange'; text = '⏳ ждёт тебя ×' + sk.totalWaiting; }
      else if (sk.totalWaiting > 0) { cls = 'orange'; text = '⏳ ждёт тебя'; }
      else if (sk.runs.length === 1 && sk.runs[0].slotsOpen === 0) { cls = 'green'; text = '✓ ок'; }
      else return null; // прогоны в работе или несколько закрытых — дерево молчит (детали в панели)
      const b = el('span', 'b ' + cls, text);
      b.title = 'ship-kit:\n' + sk.runs.map((r) =>
        `${r.key}: слоты ${r.slotsDone}/${r.slotsTotal}, открытых ${r.slotsOpen}` +
        (r.waiting.length ? `, ждёт человека: ${r.waiting.map((s) => `${s.slot} — ${s.wait}`).join('; ')}` : '') +
        (r.failures ? `, FAILURE × ${r.failures}` : '')
      ).join('\n');
      return b;
    },

    select(project, path) {
      this.selected = { project, path };
      this.renderTree();
      this.renderDetails();
      // терминальная панель следует за выбором: показывает сессию этого ворктри
      // (если панель открыта); живые сессии других ворктри не трогаются
      if (global.TermUI && global.TermUI.showFor) global.TermUI.showFor(path);
    },

    /** Живой ли терминал в ворктри по кэшу дерева (для пустых состояний панели). */
    treeHasTerminalAlive(path) {
      for (const p of this.tree) {
        const w = (p.worktrees || []).find((x) => x.path === path);
        if (w) return !!w.terminalAlive;
      }
      return false;
    },

    /** Проект/ветка ворктри по пути из кэша дерева (для тулбара терминала). */
    treeMeta(path) {
      for (const p of this.tree) {
        const w = (p.worktrees || []).find((x) => x.path === path);
        if (w) return { project: p.name, branch: w.branch || (w.detached ? 'detached' : null), isMain: w.isMain };
      }
      return null;
    },

    /* ── панель деталей ─────────────────────────────────────────── */

    renderDetails() {
      const root = document.getElementById('details');
      const sel = this.selected;
      // 1.13 §2.8: сигнатурный диф — без изменений данных DOM не пересоздаём
      // (иначе 4-с поллинг сбивает скролл журнала/выделение текста и «мигает»)
      const sig = this._detailsSignature(sel);
      if (sig === this._detailsSig) return;
      this._detailsSig = sig;
      this.renderCrumbs();
      if (!sel) {
        root.textContent = '';
        root.appendChild(this._detailsEmpty());
        return;
      }
      const { project, path } = sel;
      const p = this.projectOf(project);
      const w = p && this.worktreeOf(project, path);
      root.textContent = '';

      if (!w) {
        root.appendChild(el('div', 'empty', 'ворктри пропал из дерева (удалён?) — обнови'));
        return;
      }

      // шапка-карточка (мокап зона 4): чип ветки + роль (+@head для detached),
      // путь с явной кнопкой копирования (клик по пути тоже копирует)
      const head = el('div', 'details-head');
      const h = el('h2');
      h.appendChild(el('span', 'chip' + (w.isMain ? ' main' : ''), w.branch || 'detached'));
      h.appendChild(el('span', 'head-role', w.isMain ? ' основной чекаут' : ' ворктри'));
      if (w.detached) h.appendChild(el('span', 'muted mono', ' @' + (w.head || '')));
      head.appendChild(h);
      const pathRow = el('div', 'path-row');
      const copyPath = () => {
        try { navigator.clipboard.writeText(w.path); this.toast('путь скопирован', 'ok'); } catch (e) { /* ignore */ }
      };
      const pathGlyph = el('span', 'path-glyph', '📁');
      pathGlyph.title = 'каталог ворктри';
      const pathEl = el('div', 'path mono', w.path);
      pathEl.title = w.path + ' — клик копирует';
      pathEl.addEventListener('click', copyPath);
      const copyBtn = el('button', 'btn sm', '⧉');
      copyBtn.title = 'скопировать путь';
      copyBtn.addEventListener('click', copyPath);
      pathRow.appendChild(pathGlyph);
      pathRow.appendChild(pathEl);
      pathRow.appendChild(copyBtn);
      head.appendChild(pathRow);
      root.appendChild(head);

      const badges = el('div', 'status-badges');
      const add = (cls, text, title) => { const b = el('span', 'b ' + cls, text); if (title) b.title = title; badges.appendChild(b); return b; };
      add(w.pathExists === false ? 'red' : 'green', w.pathExists === false ? '✖ путь не существует' : '✓ путь существует');
      if (w.dirty === true) add('yellow', '● есть изменения');
      else if (w.dirty === false) add('green', '● рабочее дерево чистое');
      else if (w.error) add('gray', '● статус неизвестен: ' + w.error);
      const ab = [];
      if (w.ahead == null && w.behind == null) ab.push('upstream: —');
      else ab.push(`↑${w.ahead == null ? 0 : w.ahead} ↓${w.behind == null ? 0 : w.behind}`);
      const abChip = add('blue', ab.join(' '));
      if (w.upstream) abChip.title = `ahead/behind относительно ${w.upstream}`;
      add(w.terminalAlive ? 'cyan' : 'gray', w.terminalAlive ? '⌨ живой терминал' : '⌨ терминала нет');
      add('gray', `ворктри у проекта: ${p.worktreeCount}`);
      root.appendChild(badges);

      // баннер «требуется твой ответ» — над действиями и карточками прогонов (1.13 §2.4)
      const banner = this._actionBanner(w);
      if (banner) root.appendChild(banner);

      const actions = el('div', 'actions');

      const editorsRow = el('div', 'row');
      editorsRow.appendChild(el('span', 'muted', 'IDE:'));
      const editors = (this.state && this.state.editors) || {};
      const names = Object.keys(editors);
      if (!names.length) editorsRow.appendChild(el('span', 'muted', ' редакторы не настроены'));
      for (const name of names) {
        const btn = el('button', 'btn' + (this.state && this.state.defaultEditor === name ? ' primary' : ''), name);
        const ed = editors[name] || {};
        btn.title = (this.state && this.state.defaultEditor === name ? 'по умолчанию · ' : '') +
          `cli: ${ed.cli || '—'}; apps: ${(ed.apps || []).join(' / ') || '—'}`;
        btn.addEventListener('click', () => this.openIde(w.path, name));
        editorsRow.appendChild(btn);
      }
      actions.appendChild(editorsRow);

      const row2 = el('div', 'row');
      // главная кнопка — нативное окно Terminal.app (follow-up #11, выбор Олега):
      // открытие с привязкой ворктри→окно (повторный клик = фокус того же окна,
      // дубликатов нет); недоступно — фолбэк на панель
      const termBtn = el('button', 'btn primary', w.terminalAlive ? '⌨ терминал проекта (живой)' : '⌨ терминал проекта');
      termBtn.title = 'открывает окно Terminal.app в этом ворктри; повторный клик переключает на то же окно (новое не создаётся). Qwen — кнопкой ниже';
      termBtn.addEventListener('click', () => this.openTerminalProject(w));
      row2.appendChild(termBtn);

      // Qwen-сессия — нативное окно Terminal.app с qwen (follow-up #12: браузерный
      // qwen заморожен; панель остаётся для просмотра старых сессий). Та же
      // привязка ворктри→окно: повторный клик = фокус существующего окна
      const qwen = (this.state && this.state.qwen) || {};
      const qwenBtn = el('button', 'btn', '🤖 Qwen-сессия');
      qwenBtn.title = qwen.available
        ? `нативное окно Terminal.app с Qwen Code (команда: «${qwen.command || 'qwen'}»); повторный клик — фокус того же окна. Браузерный qwen заморожен (1.9)`
        : `cli «${(qwen.command || 'qwen').split(' ')[0]}» не найден в PATH — окно откроется, но qwen в нём не стартует`;
      // qwen-профиль проекта (1.11): сводка набора в тултипе (кнопка применит его сама)
      const projState = ((this.state && this.state.projects) || []).find((x) => x.name === project.name);
      const qs = projState && projState.qwen;
      if (qs) {
        const bits = [];
        if (qs.model) bits.push(`модель ${qs.model}`);
        if (qs.approvalMode) bits.push(`режим ${qs.approvalMode}`);
        if (qs.prompt || qs.promptFile) bits.push('промпт');
        if (qs.systemPrompt || qs.appendSystemPrompt) bits.push('system-промпт');
        if (qs.includeDirectories) bits.push(`каталоги ${qs.includeDirectories}`);
        if (qs.skillsDirectories || qs.skillsEnabled || qs.skillsDisabled) bits.push(`скиллы (${qs.skillsDirectories} кат.${qs.skillsEnabled ? `, вкл: ${qs.skillsEnabled}` : ''}${qs.skillsDisabled ? `, выкл: ${qs.skillsDisabled}` : ''})`);
        if (qs.mcpServers || qs.mcpConfigFile) bits.push(`MCP ${qs.mcpServers || ''}${qs.mcpConfigFile ? '(файл)' : ''}`.trim());
        if (qs.allowedMcpServers) bits.push(`только MCP: ${qs.allowedMcpServers}`);
        if (qs.extensions) bits.push(`расширения ${qs.extensions}`);
        if (qs.allowedTools || qs.excludeTools) bits.push(`инструменты (+${qs.allowedTools || 0}/−${qs.excludeTools || 0})`);
        if (qs.maxSessionTurns != null || qs.maxWallTime || qs.maxToolCalls != null || qs.maxSubagentDepth != null) bits.push('лимиты');
        if (qs.sandbox) bits.push('sandbox');
        if (qs.envCount) bits.push(`env ${qs.envCount}`);
        if (qs.settingsKeys) bits.push(`settings ${qs.settingsKeys}`);
        if (qs.argsCount) bits.push(`args ${qs.argsCount}`);
        if (bits.length) qwenBtn.title += `. Профиль проекта: ${bits.join(' · ')} — применяется к новым сессиям автоматически`;
      }
      qwenBtn.addEventListener('click', () => this.openNativeQwen(w.path));
      row2.appendChild(qwenBtn);

      // явный запуск shell поверх живой сессии — с подтверждением (деструктив)
      if (w.terminalAlive) {
        const shellSwitch = el('button', 'btn', '⌨ запустить терминал');
        shellSwitch.title = 'перезапустить живую сессию как терминал (с подтверждением)';
        shellSwitch.addEventListener('click', () => this.switchSession(w, 'shell'));
        row2.appendChild(shellSwitch);
      }

      const createBtn = el('button', 'btn', '⑃ создать ворктри из этого');
      createBtn.title = 'новая ветка и чекаут на базе текущей';
      createBtn.addEventListener('click', () => this.openCreateModal(project, w.branch || 'main'));
      row2.appendChild(createBtn);
      // удаление ворктри — не задача этого диспетчера (решение Олега, follow-up #13):
      // создаём ворктри/терминалы/IDE, удаляет человек сам через git
      actions.appendChild(row2);
      root.appendChild(actions);

      // ship-kit: блок только если в ворктри есть .qwen/tmp/ship-kit
      if (w.shipkit) root.appendChild(this.renderShipKit(w.shipkit));
    },

    /** Крошки «Проекты › проект / ветка» в топбаре (1.13 §2.1): ориентация
     *  «где я»; сегмент проекта кликабелен — раскрыть в дереве и проскроллить. */
    renderCrumbs() {
      const c = document.getElementById('crumbs');
      if (!c) return;
      c.textContent = '';
      c.appendChild(el('span', 'seg', 'Проекты'));
      const sel = this.selected;
      if (!sel) { c.title = 'Проекты'; return; }
      c.appendChild(el('span', 'sep', '›'));
      const segP = el('span', 'seg link', sel.project);
      segP.title = 'раскрыть проект в дереве';
      segP.addEventListener('click', () => {
        this.expanded.add(sel.project);
        if (global.Layout) { global.Layout.state.expanded = [...this.expanded]; global.Layout.save(); }
        this.renderTree();
        // перебор вместо querySelector: имя проекта — произвольная строка конфига
        // (хвостовой \ ломал экранирование селектора тихим null — ревью 1.13 Б1)
        let node = null;
        for (const n of document.querySelectorAll('#tree .project')) {
          if (n.dataset.name === sel.project) { node = n.querySelector('.project-row'); break; }
        }
        if (node) node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      c.appendChild(segP);
      c.appendChild(el('span', 'sep', '/'));
      const w = this.worktreeOf(sel.project, sel.path);
      c.appendChild(el('span', 'seg mono', w ? (w.branch || 'detached') : '—'));
      c.title = sel.path || 'Проекты';
    },

    /** Сигнатура данных панели деталей: селекшн + проект + ворктри (включая
     *  shipkit целиком). Дешёвый JSON.stringify — сравнение перед ререндером. */
    _detailsSignature(sel) {
      if (!sel) return 'empty';
      const p = this.projectOf(sel.project);
      const w = p && this.worktreeOf(sel.project, sel.path);
      return JSON.stringify([
        sel.project,
        sel.path,
        p ? { exists: p.exists, error: p.error, worktreeCount: p.worktreeCount } : null,
        w || null,
      ]);
    },

    _detailsEmpty() {
      const d = el('div', 'details-empty');
      d.appendChild(el('div', 'details-empty-tree', '🌳'));
      d.appendChild(el('div', null, 'выбери ворктри слева — панель деталей появится здесь'));
      return d;
    },

    /** Баннер «требуется твой ответ» (1.13 §2.4): оранжевый — ждёт человека /
     *  гейты в полёте, красный — FAILURE (приоритетнее). Действие — фокус окна
     *  агента: гейт снимает человек в сессии, web-tree approve сам не шлёт. */
    _actionBanner(w) {
      const sk = w.shipkit;
      if (!sk || (!sk.totalWaiting && !sk.gatesInFlight && !sk.hasFailure)) return null;
      const fail = !!sk.hasFailure;
      const failTotal = sk.runs.reduce((a, r) => a + (r.failures || 0), 0);
      const hot = this._hottestRun(sk);
      const b = el('div', 'action-banner ' + (fail ? 'action-fail' : 'action-wait'));
      const mid = el('div', 'banner-mid');
      const title = el('div', 'banner-title');
      title.appendChild(el('span', 'banner-icon', fail ? '✖' : '⏳'));
      title.appendChild(document.createTextNode(fail ? `FAILURE × ${failTotal} — ${hot.key}` : `Требуется твой ответ — ${hot.key}`));
      mid.appendChild(title);
      const sub = el('div', 'banner-sub');
      const bits = [];
      const waits = [];
      for (const r of sk.runs) for (const s of r.waiting) waits.push(`${r.key} · ${s.slot} · ${s.wait === '—' ? '?' : s.wait}`);
      if (waits.length) bits.push(waits.slice(0, 3).join(' · ') + (waits.length > 3 ? ` …и ещё ${waits.length - 3}` : ''));
      if (sk.gatesInFlight) bits.push(`гейты в полёте: ${sk.gatesInFlight}`);
      if (fail) bits.push('смотри журнал прогона');
      if (bits.length) sub.textContent = bits.join(' · ');
      mid.appendChild(sub);
      b.appendChild(mid);
      const btns = el('div', 'banner-btns');
      const q = el('button', 'btn orange', '🤖 Открыть Qwen-сессию');
      q.title = 'фокус нативного окна с агентом — там он ждёт твой ответ; web-tree approve сам не шлёт';
      q.addEventListener('click', () => this.openNativeQwen(w.path));
      btns.appendChild(q);
      const plan = el('button', 'btn', 'К плану ↓');
      plan.title = 'прокрутить к карточке прогона';
      plan.addEventListener('click', () => this._scrollToRun(hot.key));
      btns.appendChild(plan);
      b.appendChild(btns);
      return b;
    },

    /* «Тепло» прогона для сортировки hot-first: ждёт человека → FAILURE → в работе → закрыт. */
    _runHeat(r) {
      if (r.waiting.length) return 3;
      if (r.failures) return 2;
      if (r.slotsOpen > 0) return 1;
      return 0;
    },

    _hottestRun(sk) {
      return [...sk.runs].sort((r1, r2) =>
        (this._runHeat(r2) - this._runHeat(r1)) || String(r2.lastTs || '').localeCompare(String(r1.lastTs || '')))[0];
    },

    /* DOM-id карточки прогона: небезопасные символы → _<hex>_ (инъективно,
       иначе «a b» и «a_b» слились бы в один id — ревью 1.13 Б2). */
    _runId(key) {
      return 'run-' + String(key).replace(/[^A-Za-z0-9_.-]/g, (c) => '_' + c.charCodeAt(0).toString(16) + '_');
    },

    /** «К плану ↓»: скролл к карточке прогона + краткая оранжевая подсветка. */
    _scrollToRun(key) {
      const card = document.getElementById(this._runId(key));
      if (!card) return;
      card.scrollIntoView({ block: 'start', behavior: 'smooth' });
      card.classList.add('flash-plan');
      setTimeout(() => card.classList.remove('flash-plan'), 1500);
    },

    /* «YYYY-MM-DD HH:MM» → «дд.мм чч:мм» (полный таймстемп — в тултипе строки). */
    _shortTs(ts) {
      const s = String(ts || '');
      return s.length >= 16 ? s.slice(8, 10) + '.' + s.slice(5, 7) + s.slice(10) : s;
    },

    /** Осознанное переключение типа сессии (follow-up #10): живая сессия того же
     *  kind — attach без вопросов; запуск при живой сессии (возможно другого
     *  типа — дерево kind не знает) — через подтверждение: рестарт деструктивен
     *  и не должен случаться «по недосмотру». */
    async switchSession(w, kind) {
      const c = global.TermUI && global.TermUI.conns ? global.TermUI.conns.get(w.path) : null;
      if (!w.terminalAlive || (c && c.alive && c.kind === kind)) return global.TermUI.open(w.path, kind);
      const ok = await this.openConfirmModal(
        'Сессия будет перезапущена',
        `В ворктри «${w.branch || '…'}» живёт сессия. Запуск «${kind === 'qwen' ? 'Qwen-сессии' : 'терминала'}» перезапустит её, если она другого типа (текущее состояние будет потеряно). Если это уже ${kind === 'qwen' ? 'Qwen-сессия' : 'терминал'} — просто подключимся.`,
        kind === 'qwen' ? 'Запустить Qwen-сессию' : 'Запустить терминал'
      );
      if (ok) global.TermUI.open(w.path, kind);
    },

    /** «⌨ терминал проекта» → нативное окно Terminal.app с привязкой
     *  ворктри→окно (повторный клик = фокус). Недоступно (выключено/ошибка
     *  osascript/не macOS) — фолбэк на панель, как работало раньше. */
    async openTerminalProject(w) {
      if (this.state && this.state.terminalWindow === false) {
        return global.TermUI.openTermProject(w.path, w.terminalAlive);
      }
      try {
        const r = await post('/api/open/terminal', { path: w.path });
        if (r.status === 200 && r.body && r.body.ok) {
          this.toast(r.body.action === 'switched' ? 'терминал проекта: переключил существующее окно' : 'терминал проекта: открыл окно Terminal', 'ok');
          return;
        }
        this.toast(`нативное окно недоступно (${(r.body && r.body.error) || 'HTTP ' + r.status}) — открыл панель`, 'err');
      } catch (e) {
        this.toast(`нативное окно недоступно (${e.message}) — открыл панель`, 'err');
      }
      global.TermUI.openTermProject(w.path, w.terminalAlive);
    },

    /** «🤖 Qwen-сессия» → нативное окно Terminal.app с qwen (follow-up #12):
     *  та же привязка ворктри→окно, повторный клик = фокус. Браузерный qwen
     *  заморожен — при сбое нативного канала панельный запуск НЕ предлагается
     *  (кроме не-mac/terminalWindow:false, где панельный путь единственный). */
    async openNativeQwen(cwd) {
      if (this.state && this.state.terminalWindow === false) {
        const alive = this.treeHasTerminalAlive ? this.treeHasTerminalAlive(cwd) : false;
        const meta = this.treeMeta ? this.treeMeta(cwd) : null;
        return this.switchSession({ path: cwd, branch: meta ? meta.branch : null, terminalAlive: alive }, 'qwen');
      }
      try {
        const r = await post('/api/open/terminal', { path: cwd, kind: 'qwen' });
        if (r.status === 200 && r.body && r.body.ok) {
          this.toast(r.body.action === 'switched' ? 'qwen: переключил существующее окно' : 'qwen: открыл окно Terminal', 'ok');
          return;
        }
        this.toast(`нативное окно недоступно (${(r.body && r.body.error) || 'HTTP ' + r.status})`, 'err');
      } catch (e) {
        this.toast(`нативное окно недоступно (${e.message})`, 'err');
      }
    },

    /** Диалог подтверждения (modal-root): промис boolean. */
    openConfirmModal(title, text, okLabel) {
      return new Promise((resolve) => {
        const root = document.getElementById('modal-root');
        root.textContent = '';
        const back = el('div', 'modal-back');
        const box = el('div', 'modal');
        box.appendChild(el('div', 'modal-title', title));
        const body = el('div', 'muted', text);
        body.style.marginBottom = '12px';
        box.appendChild(body);
        const row = el('div', 'row');
        const cancel = el('button', 'btn', 'Отмена');
        cancel.addEventListener('click', () => { root.textContent = ''; resolve(false); });
        const ok = el('button', 'btn danger', okLabel || 'Продолжить');
        ok.addEventListener('click', () => { root.textContent = ''; resolve(true); });
        row.appendChild(cancel);
        row.appendChild(ok);
        box.appendChild(row);
        back.appendChild(box);
        root.appendChild(back);
      });
    },

    /* ── ship-kit ───────────────────────────────────────────────── */

    renderShipKit(sk) {
      const box = el('div', 'shipkit');
      const head = el('div', 'shipkit-head');
      const h = el('h3', null, '🚢 ship-kit · прогоны');
      h.title = 'ship-kit — конвейер «тикет → прод»: агент ведёт прогон по плану, слоты закрываются по очереди';
      head.appendChild(h);
      head.appendChild(el('span', 'count', `прогонов ${sk.runs.length} · ждёт тебя ${sk.totalWaiting} · гейтов в полёте ${sk.gatesInFlight}`));
      box.appendChild(head);
      // легенда: блок должен читаться без знания внутренностей ship-kit
      const legend = el('div', 'shipkit-legend');
      legend.textContent = 'слот = задача прогона · ✓ выполнен · ○ открыт — в работе или не начат · ⏳ ждёт тебя — нужен твой ответ';
      box.appendChild(legend);

      // ручные свёрнутости исчезнувших прогонов не копим
      const keys = new Set(sk.runs.map((r) => r.key));
      for (const k of [...this.collapsedRuns]) if (!keys.has(k)) this.collapsedRuns.delete(k);
      for (const k of [...this.expandedRuns]) if (!keys.has(k)) this.expandedRuns.delete(k);

      // hot-first: ждёт тебя → FAILURE → в работе → закрыт; внутри группы — по свежести
      const runs = [...sk.runs].sort((r1, r2) =>
        (this._runHeat(r2) - this._runHeat(r1)) || String(r2.lastTs || '').localeCompare(String(r1.lastTs || '')));
      runs.forEach((run, i) => box.appendChild(this._runCard(run, i === 0)));
      return box;
    },

    /** Карточка прогона («пайплайн» мокапа): голова (клик — toggle свёрнутости,
     *  состояние в App-стейте) + интро + стад-карточки слотов со стрелками + очередь
     *  «ждёт тебя» + гейты в полёте + журнал (Event Log). */
    _runCard(run, hotDefault) {
      const expanded = this.expandedRuns.has(run.key) ? true
        : this.collapsedRuns.has(run.key) ? false : hotDefault;
      const card = el('div', 'shipkit-run' + (expanded ? '' : ' collapsed'));
      card.id = this._runId(run.key);

      const head = el('div', 'shipkit-run-head');
      const tog = el('span', 'run-toggle', expanded ? '▾' : '▸');
      head.appendChild(tog);
      head.appendChild(el('span', 'chip mono', run.key));
      let stCls, stText;
      if (run.failures) { stCls = 'b red'; stText = `FAILURE × ${run.failures}`; }
      else if (run.waiting.length) { stCls = 'b orange'; stText = 'ЖДЁТ ТЕБЯ'; }
      else if (run.slotsOpen > 0) { stCls = 'b blue'; stText = 'В РАБОТЕ'; }
      else { stCls = 'b green'; stText = 'ЗАКРЫТ'; }
      head.appendChild(el('span', stCls, stText));
      head.appendChild(el('span', 'muted small', `слоты ${run.slotsDone}/${run.slotsTotal} · открытых ${run.slotsOpen}`));
      if (run.lastTs) head.appendChild(el('span', 'muted small mono', run.lastTs));
      head.addEventListener('click', () => {
        const nowCollapsed = card.classList.toggle('collapsed');
        tog.textContent = nowCollapsed ? '▸' : '▾';
        if (nowCollapsed) { this.collapsedRuns.add(run.key); this.expandedRuns.delete(run.key); }
        else { this.expandedRuns.add(run.key); this.collapsedRuns.delete(run.key); }
      });
      card.appendChild(head);

      const body = el('div', 'run-body');
      if (run.intro) body.appendChild(el('div', 'shipkit-intro', run.intro)); // что за прогон — человеческим языком

      // стад-карточки слотов (1.14, аналог S1→S2→S3 мокапа): имя + статус + подпись
      // «чего ждёт» на виду; слоты закрываются по очереди — стрелки честны
      if (run.slots && run.slots.length) {
        const strip = el('div', 'slot-strip');
        run.slots.forEach((s, i) => {
          if (i) strip.appendChild(el('span', 'slot-arrow', '→'));
          const done = s.status === 'выполнен';
          const wait = s.status === 'ждёт человека';
          const card = el('div', 'slot-card ' + (done ? 'done' : wait ? 'wait' : 'open'));
          card.appendChild(el('div', 'slot-name mono', s.slot));
          card.appendChild(el('span', 'b ' + (done ? 'green' : wait ? 'orange' : 'gray'),
            done ? '✓ выполнен' : wait ? '⏳ ждёт тебя' : '○ открыт'));
          const sub = done
            ? (s.att && s.att !== '—' && s.att !== '1' ? 'попытка ' + s.att : '')
            : wait
              ? (s.wait && s.wait !== '—' ? s.wait : '?') + (s.att && s.att !== '—' && s.att !== '1' ? ' · попытка ' + s.att : '')
              : 'в работе или не начат';
          if (sub) card.appendChild(el('div', 'slot-sub', sub));
          card.title = `слот ${s.slot}: ${s.status}` +
            (s.att && s.att !== '—' ? ` · попытка ${s.att}` : '') +
            (s.wait && s.wait !== '—' ? ` · чего ждёт: ${s.wait}` : '');
          strip.appendChild(card);
        });
        body.appendChild(strip);
      }

      // очередь «что ждёт тебя»
      if (run.waiting.length) {
        const q = el('div', 'shipkit-queue');
        q.appendChild(el('div', 'muted small', 'ждёт тебя:'));
        for (const s of run.waiting) {
          const line = el('div', 'shipkit-wait mono small');
          line.textContent = `${s.slot} — ${s.wait === '—' ? '?' : s.wait}`;
          q.appendChild(line);
        }
        body.appendChild(q);
      }

      // токены гейтов в полёте
      for (const g of run.gates) {
        body.appendChild(el('div', 'muted small mono shipkit-gate', `⏳ гейт в полёте: ${g.slot} (${g.cls})`));
      }

      // журнал — Event Log мокапа: [дд.мм чч:мм] · текст; FAILURE красным,
      // «ждёт:» с оранжевым маркером (кап 5 строк живёт в lib/shipkit.js)
      if (run.journal && run.journal.length) {
        const j = el('div', 'run-journal');
        j.appendChild(el('div', 'muted small jhead', 'журнал · последние 5'));
        for (const line of run.journal) {
          const row = el('div', 'jrow mono' + (/FAILURE/.test(line.text) ? ' failure' : ''));
          if (/ждёт:/.test(line.text)) row.appendChild(el('span', 'jwait', '⏳ '));
          row.appendChild(document.createTextNode(`[${this._shortTs(line.ts)}] · ${line.text}`));
          row.title = line.ts;
          j.appendChild(row);
        }
        body.appendChild(j);
      }
      card.appendChild(body);
      return card;
    },

    async openIde(path, editor) {
      const r = await post('/api/open/ide', { path, editor });
      const b = r.body || {};
      if (b.ok) this.toast(`запущено: ${b.cmd}`, 'ok');
      else this.toast(`IDE не открылось: ${b.error || 'неизвестная ошибка'} (HTTP ${r.status})`, 'err');
      if (r.status === 503) console.warn('[web-tree] IDE не найдено:', b.error);
    },

    /* ── модалки ────────────────────────────────────────────────── */

    _modal(title, contentEl) {
      const root = document.getElementById('modal-root');
      root.textContent = '';
      const back = el('div', 'modal-back');
      const box = el('div', 'modal');
      box.appendChild(el('div', 'modal-title', title));
      const close = el('button', 'btn sm modal-close', '✕');
      close.addEventListener('click', () => { back.remove(); });
      box.appendChild(close);
      box.appendChild(contentEl);
      back.appendChild(box);
      back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
      root.appendChild(back);
      return back;
    },

    async openCreateModal(project, baseBranch) {
      const p = this.projectOf(project);
      const content = el('div', 'modal-body');
      const errBox = el('div', 'form-error');
      errBox.hidden = true;

      const branchInput = el('input', 'input mono');
      branchInput.placeholder = 'feature/…';
      branchInput.spellcheck = false;

      const baseSelect = el('select', 'input');
      baseSelect.appendChild(el('option', '', baseBranch || '')).value = baseBranch || '';
      const br = await api('/api/branches?project=' + encodeURIComponent(project));
      const branches = (br.body && br.body.branches) || [];
      for (const b of branches) {
        const o = el('option', '', b);
        o.value = b;
        if (b === baseBranch) o.selected = true;
        baseSelect.appendChild(o);
      }

      const pathInput = el('input', 'input mono');
      pathInput.placeholder = 'путь чекаута';
      pathInput.spellcheck = false;
      const defaultPath = () => (p ? `${p.path}/.qwen/worktrees/${branchInput.value.trim()}` : '');
      let pathTouched = false;
      pathInput.addEventListener('input', () => { pathTouched = true; });
      const refreshPath = () => {
        if (!pathTouched) pathInput.value = defaultPath();
      };
      refreshPath();

      const form = el('div', 'form');
      form.appendChild(el('label', '', 'имя новой ветки'));
      form.appendChild(branchInput);
      form.appendChild(el('label', '', 'базовая ветка'));
      form.appendChild(baseSelect);
      form.appendChild(el('label', '', 'путь ворктри (по умолчанию: <проект>/.qwen/worktrees/<ветка>)'));
      form.appendChild(pathInput);
      content.appendChild(form);
      content.appendChild(errBox);

      const row = el('div', 'row');
      const submit = el('button', 'btn primary', 'создать');
      submit.disabled = true;
      const sync = () => { submit.disabled = !branchInput.value.trim(); refreshPath(); };
      branchInput.addEventListener('input', sync);
      sync();
      const cancel = el('button', 'btn', 'отмена');
      cancel.addEventListener('click', () => back.remove());
      row.appendChild(submit);
      row.appendChild(cancel);
      content.appendChild(row);

      const back = this._modal(`новый ворктри в проекте «${project}»`, content);
      branchInput.focus();

      submit.addEventListener('click', async () => {
        submit.disabled = true;
        errBox.hidden = true;
        const r = await post('/api/worktree/create', {
          project,
          branch: branchInput.value.trim(),
          base: baseSelect.value || undefined,
          path: pathTouched && pathInput.value.trim() ? pathInput.value.trim() : undefined,
        });
        const b = r.body || {};
        if (b.ok) {
          back.remove();
          this.toast(`создано: ${b.branch} → ${b.path}`, 'ok');
          this.expanded.add(project);
          this.selected = { project, path: b.path };
          await this.pollNow();
        } else {
          errBox.textContent = b.error || 'неизвестная ошибка';
          errBox.hidden = false;
          submit.disabled = false;
        }
      });
    },

    /* ── настройка с агентом ───────────────────────────────────── */

    /** Кнопка «Настроить с агентом»: готовый промпт — отдай любому AI-агенту,
     *  он задаст вопросы и запишет project-tree.json (файл отдаёт сервер). */
    async openSetupModal() {
      const content = el('div', 'modal-body');
      const steps = el('div', 'setup-steps');
      const items = [
        '1. Скопируй промпт ниже.',
        '2. Отдай его любому AI-агенту (Qwen Code, Cursor, ChatGPT…).',
        '3. Ответь на его вопросы — он сам проверит факты и запишет project-tree.json рядом с server.js.',
        '4. Перезапусти сервер (Ctrl-C → node server.js) — дерево соберётся.',
      ];
      for (const t of items) steps.appendChild(el('div', 'setup-step', t));
      content.appendChild(steps);

      const pre = el('pre', 'setup-prompt mono');
      pre.textContent = 'загружаю промпт…';
      content.appendChild(pre);

      const errBox = el('div', 'form-error');
      errBox.hidden = true;
      content.appendChild(errBox);

      const row = el('div', 'row');
      const copyBtn = el('button', 'btn primary', 'Скопировать промпт');
      copyBtn.addEventListener('click', async () => {
        const text = pre.textContent;
        try {
          await navigator.clipboard.writeText(text);
          copyBtn.textContent = 'скопировано ✓';
          setTimeout(() => { copyBtn.textContent = 'Скопировать промпт'; }, 2000);
        } catch (e) {
          // Safari может отказать в clipboard: выделяем текст — остальное ⌘C
          const range = document.createRange();
          range.selectNodeContents(pre);
          const sel = global.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          this.toast('clipboard недоступен — текст выделен, нажми ⌘C', 'ok');
        }
      });
      const download = el('a', 'btn', 'Скачать .md');
      download.href = '/agent-setup-prompt';
      download.setAttribute('download', 'agent-setup-prompt.md');
      row.appendChild(copyBtn);
      row.appendChild(download);
      const close = el('button', 'btn', 'закрыть');
      close.addEventListener('click', () => back.remove());
      row.appendChild(close);
      content.appendChild(row);

      this._modal('Настроить с агентом', content);
      try {
        const res = await fetch('/agent-setup-prompt');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        pre.textContent = await res.text();
      } catch (e) {
        errBox.textContent = 'не удалось загрузить промпт с сервера: ' + e.message;
        errBox.hidden = false;
        pre.textContent = '';
        copyBtn.disabled = true;
      }
    },

    /* ── тосты ──────────────────────────────────────────────────── */

    toast(msg, kind) {
      const root = document.getElementById('toasts');
      const t = el('div', 'toast ' + (kind || ''), msg);
      root.appendChild(t);
      setTimeout(() => { t.classList.add('fade'); }, 5000);
      setTimeout(() => { t.remove(); }, 6000);
    },
  };

  global.App = App;
})(typeof window !== 'undefined' ? window : globalThis);

window.addEventListener('DOMContentLoaded', () => { window.App.init(); });
