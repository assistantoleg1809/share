/*
 * app.js — диспетчерская: дерево «проекты → ворктри» (бейджи статусов),
 * панель деталей ворктри (IDE/терминал/создать/удалить), формы создания
 * и удаления ворктри, автообновление ≤5 с, тосты с человекочитаемыми ошибками.
 */
(function (global) {
  'use strict';

  const POLL_MS = 4000;
  const BASE_FONT = 14;
  const CLIENT_VERSION = '1.9.0'; // синхронно с package.json; selfcheck сверяет с сервером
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
        conn.textContent = 'сервер: на связи';
        conn.dataset.kind = 'ok';
        this.globalError(this._versionMismatch ? this._versionMismatch + ' — обнови вкладку (Cmd+R)' : '');
        this.renderTree();
        this.renderDetails();
        // полоса сессий + бейдж «терминалов: N» живут на union с деревом
        if (global.TermUI && global.TermUI.renderSessions) global.TermUI.renderSessions();
      } catch (e) {
        conn.textContent = 'сервер: недоступен';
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
        if (p.exists) {
          row.appendChild(el('span', 'count', `${p.worktreeCount} ворктри`));
        } else {
          const err = el('span', 'count err', 'нет каталога');
          err.title = p.error || '';
          row.appendChild(err);
        }
        if (p.error && p.exists) {
          const warn = el('span', 'count err', '⚠');
          warn.title = p.error;
          row.appendChild(warn);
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

      const label = el('span', 'branch mono');
      label.textContent = w.isMain ? '★ ' + (w.branch || 'detached') : (w.branch || 'detached');
      label.title = w.path + (w.detached ? ' (detached HEAD ' + (w.head || '') + ')' : '');
      row.appendChild(label);

      const badges = el('span', 'wt-badges');
      if (!w.pathExists) {
        const b = el('span', 'b red', '✖ пути нет');
        b.title = w.error || 'каталог ворктри отсутствует';
        badges.appendChild(b);
      } else if (w.dirty === true) {
        badges.appendChild(el('span', 'b yellow', '● dirty'));
      } else if (w.dirty === false) {
        badges.appendChild(el('span', 'b green', '● чистый'));
      } else if (w.error) {
        const b = el('span', 'b gray', '● ?');
        b.title = w.error;
        badges.appendChild(b);
      }
      if (w.ahead != null && w.ahead > 0) badges.appendChild(el('span', 'b blue', '↑' + w.ahead));
      if (w.behind != null && w.behind > 0) badges.appendChild(el('span', 'b magenta', '↓' + w.behind));
      if (w.terminalAlive) badges.appendChild(el('span', 'b cyan', '⌨ терминал'));
      // ship-kit: «🚢 <КЛЮЧ>: ждёт N» — жёлтый при N>0, зелёный при waiting=0, FAILURE — красная пометка
      if (w.shipkit && w.shipkit.runs) {
        for (const run of w.shipkit.runs.slice(0, 2)) {
          let cls, text;
          if (run.failures) { cls = 'red'; text = `🚢 ${run.key}: FAILURE`; }
          else if (run.waiting.length) { cls = 'yellow'; text = `🚢 ${run.key}: ждёт ${run.waiting.length}`; }
          else { cls = 'green'; text = `🚢 ${run.key}: закрыт`; }
          const b = el('span', 'b ' + cls, text);
          const wl = run.waiting.map((s) => `${s.slot} — ${s.wait}`).join('; ');
          b.title = `ship-kit прогон ${run.key}: слоты ${run.slotsDone}/${run.slotsTotal}, открытых ${run.slotsOpen}` +
            (wl ? `\nждёт человека: ${wl}` : '') + (run.failures ? `\nFAILURE × ${run.failures}` : '');
          badges.appendChild(b);
        }
        const extra = w.shipkit.runs.length - 2;
        if (extra > 0) badges.appendChild(el('span', 'b gray', `🚢 +${extra}`));
      }
      row.appendChild(badges);
      row.addEventListener('click', () => this.select(p.name, w.path));
      return row;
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
      if (!this.selected) {
        root.textContent = '';
        root.appendChild(el('div', 'empty', 'выбери ворктри слева — панель деталей появится здесь'));
        return;
      }
      const { project, path } = this.selected;
      const p = this.projectOf(project);
      const w = p && this.worktreeOf(project, path);
      root.textContent = '';

      if (!w) {
        root.appendChild(el('div', 'empty', 'ворктри пропал из дерева (удалён?) — обнови'));
        return;
      }

      const h = el('h2');
      h.appendChild(el('span', 'chip' + (w.isMain ? ' main' : ''), w.branch || 'detached'));
      if (w.isMain) h.appendChild(el('span', 'muted', ' основной чекаут'));
      if (w.detached) h.appendChild(el('span', 'muted mono', ' @' + (w.head || '')));
      root.appendChild(h);

      const pathEl = el('div', 'path mono');
      pathEl.textContent = w.path;
      pathEl.title = w.path + ' — клик копирует';
      pathEl.addEventListener('click', () => {
        try { navigator.clipboard.writeText(w.path); this.toast('путь скопирован', 'ok'); } catch (e) { /* ignore */ }
      });
      root.appendChild(pathEl);

      const badges = el('div', 'status-badges');
      const add = (cls, text, title) => { const b = el('span', 'b ' + cls, text); if (title) b.title = title; badges.appendChild(b); };
      add(w.pathExists === false ? 'red' : 'green', w.pathExists === false ? '✖ путь не существует' : '✓ путь существует');
      if (w.dirty === true) add('yellow', '● есть изменения');
      else if (w.dirty === false) add('green', '● рабочее дерево чистое');
      else if (w.error) add('gray', '● статус неизвестен: ' + w.error);
      const ab = [];
      if (w.ahead == null && w.behind == null) ab.push('upstream: —');
      else ab.push(`↑${w.ahead == null ? 0 : w.ahead} ↓${w.behind == null ? 0 : w.behind}`);
      add('blue', ab.join(' '));
      add(w.terminalAlive ? 'cyan' : 'gray', w.terminalAlive ? '⌨ живой терминал' : '⌨ терминала нет');
      add('gray', `ворктри у проекта: ${p.worktreeCount}`);
      root.appendChild(badges);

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
      const termBtn = el('button', 'btn', w.terminalAlive ? '⌨ терминал проекта (живой)' : '⌨ терминал проекта');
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

      if (!w.isMain) {
        const rmBtn = el('button', 'btn danger', '✕ удалить ворктри');
        rmBtn.addEventListener('click', () => this.openRemoveModal(project, w));
        row2.appendChild(rmBtn);
      } else {
        const hint = el('span', 'muted', 'основной чекаут удалить нельзя');
        hint.title = 'удаление доступно только для linked worktree';
        row2.appendChild(hint);
      }
      actions.appendChild(row2);
      root.appendChild(actions);

      // ship-kit: блок только если в ворктри есть .qwen/tmp/ship-kit
      if (w.shipkit) root.appendChild(this.renderShipKit(w.shipkit));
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
      const h = el('h3', null, '🚢 ship-kit');
      h.title = 'ship-kit — конвейер «тикет → прод»: агент ведёт прогон по плану, слоты закрываются по очереди';
      if (sk.hasFailure) h.appendChild(el('span', 'b red', 'FAILURE'));
      if (sk.gatesInFlight) h.appendChild(el('span', 'b blue', `гейты в полёте: ${sk.gatesInFlight}`));
      box.appendChild(h);
      // легенда: блок должен читаться без знания внутренностей ship-kit
      const legend = el('div', 'shipkit-legend');
      legend.textContent = 'слот = задача прогона (шаг конвейера). Статусы: ✓ выполнен · открыт — не начата или в работе · ⏳ ждёт человека — нужен твой ответ';
      box.appendChild(legend);

      for (const run of sk.runs) {
        const rc = el('div', 'shipkit-run');
        const head = el('div', 'shipkit-run-head');
        head.appendChild(el('span', 'chip mono', run.key));
        head.appendChild(el('span', 'muted small', `слоты ${run.slotsDone}/${run.slotsTotal} выполнено · открытых ${run.slotsOpen}`));
        if (run.waiting.length) head.appendChild(el('span', 'b yellow', `ждёт человека: ${run.waiting.length}`));
        else if (run.slotsTotal) head.appendChild(el('span', 'b green', 'все слоты закрыты'));
        if (run.failures) head.appendChild(el('span', 'b red', `FAILURE × ${run.failures}`));
        if (run.lastTs) head.appendChild(el('span', 'muted small mono', run.lastTs));
        rc.appendChild(head);
        if (run.intro) rc.appendChild(el('div', 'shipkit-intro', run.intro)); // что за прогон — человеческим языком

        // реестр слотов: «T3 · апрув ревьюера» — смысл считывается без легенды реестра
        const reg = el('div', 'shipkit-slots');
        for (const s of run.slots || []) {
          const line = el('span', 'shipkit-slot');
          line.appendChild(el('span', 'mono small', s.slot));
          const cls = s.status === 'выполнен' ? 'green' : s.status === 'ждёт человека' ? 'yellow' : 'gray';
          const b = el('span', 'b ' + cls, s.status);
          b.title = `слот ${s.slot}: ${s.status}` +
            (s.att && s.att !== '—' ? ` · попытка ${s.att}` : '') +
            (s.wait && s.wait !== '—' ? ` · чего ждёт: ${s.wait}` : '');
          line.appendChild(b);
          if (s.wait && s.wait !== '—') line.appendChild(el('span', 'muted small', '· ' + s.wait));
          reg.appendChild(line);
        }
        if (run.slots && run.slots.length) rc.appendChild(reg);

        // очередь «что ждёт тебя»
        if (run.waiting.length) {
          const q = el('div', 'shipkit-queue');
          q.appendChild(el('div', 'muted small', 'ждёт тебя:'));
          for (const s of run.waiting) {
            const line = el('div', 'shipkit-wait mono small');
            line.textContent = `${s.slot} — ${s.wait === '—' ? '?' : s.wait}`;
            q.appendChild(line);
          }
          rc.appendChild(q);
        }

        // последние строки журнала (FAILURE — красным)
        if (run.journal && run.journal.length) {
          const j = el('div', 'shipkit-journal');
          j.appendChild(el('div', 'muted small', 'журнал:'));
          for (const line of run.journal) {
            const row = el('div', 'mono small' + (/FAILURE/.test(line.text) ? ' failure' : ''));
            row.textContent = `${line.ts} · ${line.text}`;
            j.appendChild(row);
          }
          rc.appendChild(j);
        }

        // токены гейтов в полёте
        for (const g of run.gates) {
          rc.appendChild(el('div', 'muted small mono', `⏳ гейт: ${g.slot} (${g.cls}) — ${g.file}`));
        }
        box.appendChild(rc);
      }
      return box;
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

    openRemoveModal(project, w) {
      const content = el('div', 'modal-body');
      const errBox = el('div', 'form-error');
      errBox.hidden = true;
      content.appendChild(el('div', '', `Удалить ворктри «${w.branch || 'detached'}»?`));
      const pathEl = el('div', 'path mono');
      pathEl.textContent = w.path;
      content.appendChild(pathEl);
      const note = el('div', 'muted small', 'ветка останется в репозитории; изменения не зафиксированы — git откажется удалять dirty-ворктри');
      content.appendChild(note);
      content.appendChild(errBox);
      const row = el('div', 'row');
      const submit = el('button', 'btn danger', 'удалить');
      const cancel = el('button', 'btn', 'отмена');
      cancel.addEventListener('click', () => back.remove());
      row.appendChild(submit);
      row.appendChild(cancel);
      content.appendChild(row);
      const back = this._modal('удаление ворктри', content);
      submit.addEventListener('click', async () => {
        submit.disabled = true;
        errBox.hidden = true;
        const r = await post('/api/worktree/remove', { project, path: w.path });
        const b = r.body || {};
        if (b.ok) {
          back.remove();
          this.toast('удалено: ' + b.path, 'ok');
          if (global.TermUI && global.TermUI.dropFor) global.TermUI.dropFor(w.path); // сессия ворктри больше не нужна
          if (this.selected && this.selected.path === w.path) this.selected = null;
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
