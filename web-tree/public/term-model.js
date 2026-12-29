/*
 * TermModel — чистая (без DOM) модель терминального экрана: поток ANSI →
 * строки с текстом и цветными диапазонами (spans) + позиция курсора.
 * Загружается и в браузере (<script>), и в Node (selfcheck юнит-тесты).
 *
 * Грабли, учтённые здесь (классы багов из живых замеров):
 *  (а) незавершённые ESC/CSI/OSC-последовательности на границе кадров
 *      переносятся в следующий кадр (pending-буфер), иначе курсор
 *      рассинхронизируется и TUI разваливается;
 *  (б) HTML-билдер не теряет короткие прогоны: каждый текстовый прогон
 *      немедленно становится частью строки (баг «текст появляется только
 *      после 400+ символов» = чёрная панель при живом состоянии — исключён
 *      конструктивно: нет буферизации прогонов вообще);
 *  (г) скроллбек не обрезается снизу: лимит строк подрезает только голову.
 */
(function (global) {
  'use strict';

  const MAX_LINES = 5000;        // лимит скроллбека
  const TRIM_BATCH = 500;        // подрезаем пачкой, не по строке
  const PENDING_MAX = 64 * 1024; // защита от зависшей незавершённой последовательности

  /* Палитра xterm-256 → hex (0-15 базовые, 16-231 куб, 232-255 серые). */
  const PALETTE = [];
  (function buildPalette() {
    const base = [
      '#000000', '#800000', '#008000', '#808000', '#000080', '#800080', '#008080', '#c0c0c0',
      '#808080', '#ff0000', '#00ff00', '#ffff00', '#0000ff', '#ff00ff', '#00ffff', '#ffffff',
    ];
    for (let i = 0; i < 16; i++) PALETTE.push(base[i]);
    const lv = [0, 95, 135, 175, 215, 255];
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          PALETTE.push('#' + [lv[r], lv[g], lv[b]].map((x) => x.toString(16).padStart(2, '0')).join(''));
        }
      }
    }
    for (let i = 0; i < 24; i++) {
      const v = (8 + i * 10).toString(16).padStart(2, '0');
      PALETTE.push('#' + v + v + v);
    }
  })();

  /** SGR-параметры → строка CSS-стиля (или null для «по умолчанию»). */
  function sgrStyle(st) {
    const parts = [];
    if (st.bold) parts.push('font-weight:700');
    if (st.dim) parts.push('opacity:.55');
    if (st.italic) parts.push('font-style:italic');
    if (st.underline) parts.push('text-decoration:underline');
    if (st.inverse) parts.push('filter:invert(1)');
    if (st.fg != null) parts.push('color:' + st.fg);
    if (st.bg != null) parts.push('background:' + st.bg);
    return parts.length ? parts.join(';') : null;
  }

  class Line {
    constructor() { this.text = ''; this.spans = []; } // spans: [{s, e, style}]
  }

  class TermModel {
    constructor() {
      this.lines = [new Line()];
      this.row = 0;
      this.col = 0;
      this.style = null;      // текущий CSS-стиль SGR
      this._st = { bold: 0, dim: 0, italic: 0, underline: 0, inverse: 0, fg: null, bg: null };
      this.pending = '';
      this.savedCursor = null;
      this.savedScreen = null;   // alt screen (1049)
      this.cursorVisible = true;
      // mouse-режимы, включённые приложением (跟踪 через CSI h/l):
      // cursorKeysApp: DECCKM ?1 (стрелки = SS3) · mouseTracking: 1000/1002/1003 ·
      // sgrMouse: 1006 (SGR-кодирование мыши) · altScroll: 1007 (колесо = стрелки)
      this.cursorKeysApp = false;
      this.mouseTracking = 0;
      this.sgrMouse = false;
      this.altScroll = false;
      this.screenRows = 0;       // высота экрана приложения (PTY rows из hello/status)
      this.version = 0;          // инкремент на мутациях — для рендера
    }

    /** Приложение сейчас в alternate screen (1049/47/1047) — колесо = его вертикаль. */
    get altScreen() { return this.savedScreen != null; }

    reset() {
      this.lines = [new Line()];
      this.row = 0;
      this.col = 0;
      this.pending = '';
      this.savedCursor = null;
      this.savedScreen = null;
      this.cursorKeysApp = false;
      this.mouseTracking = 0;
      this.sgrMouse = false;
      this.altScroll = false;
      this.version++;
    }

    /** Потоковый ввод: текст кадра (+ накопленный хвост незавершённой последовательности). */
    write(str) {
      this.pending += str;
      if (this.pending.length > PENDING_MAX) this.pending = this.pending.slice(-64); // защита от мусора
      this._parse();
    }

    /** Полная замена экрана (снапшот tmux-режима). */
    writeScreen(text) {
      this.lines = [new Line()];
      this.row = 0;
      this.col = 0;
      this.pending = '';
      this.pending = text.slice(this._parseText(text));
      this.version++;
    }

    /* ── парсер ──────────────────────────────────────────────────── */

    _parse() {
      const s = this.pending;
      const consumed = this._parseText(s);
      this.pending = s.slice(consumed);
    }

    /** Парсит текст с начала; возвращает индекс, где остановился (хвост — незавершённая последовательность). */
    _parseText(s) {
      if (!s) return 0;
      let i = 0;
      const n = s.length;
      let guard = 0;
      while (i < n) {
        if (++guard > 2_000_000) break; // страховка от зацикливания
        const ch = s[i];
        if (ch === '\x1b') {
          const seq = matchEscape(s, i);
          if (seq === null) return i; // последовательность не завершена — ждём следующий кадр
          this._applyEscape(seq);
          i = seq.end;
        } else if (ch === '\n') { this._lf(); i++; }
        else if (ch === '\r') { this.col = 0; i++; }
        else if (ch === '\b') { if (this.col > 0) this.col--; i++; }
        else if (ch === '\t') {
          const target = (Math.floor(this.col / 8) + 1) * 8;
          this._putText(' '.repeat(target - this.col));
          i++;
        } else if (ch < ' ' || ch === '\x7f') { i++; } // прочие C0/DEL — игнор
        else {
          let j = i + 1;
          while (j < n) {
            const c = s[j];
            if (c === '\x1b' || c < ' ' || c === '\x7f') break;
            j++;
          }
          this._putText(s.slice(i, j));
          i = j;
        }
      }
      return i;
    }

    /* ── базовые операции экрана ─────────────────────────────────── */

    _ensureRow(r) {
      while (this.lines.length <= r) this.lines.push(new Line());
      if (this.lines.length > MAX_LINES + TRIM_BATCH) {
        const cut = this.lines.length - MAX_LINES;
        this.lines.splice(0, cut); // подрезаем только голову: строки ниже курсора живут
        r -= cut;
        this.row -= cut;
      }
      return this.lines[r];
    }

    _lf() {
      this.row++;
      this._ensureRow(this.row);
    }

    _putText(t) {
      const line = this._ensureRow(this.row);
      const col = this.col;
      if (col <= line.text.length) {
        // перезапись (после \r readline перерисовывает строку) или дозапись
        line.text = line.text.slice(0, col) + t + line.text.slice(col + t.length);
        this._truncateSpans(line, col);
        this._pushSpan(line, col, col + t.length);
      } else {
        // прыжок вправо курсором — добиваем пробелами
        const pad = ' '.repeat(col - line.text.length);
        line.text = line.text + pad + t;
        this._pushSpan(line, col, col + t.length);
      }
      this.col = col + t.length;
      this.version++;
    }

    /** Выкинуть spans правее колонки (после перезаписи текста с этой колонки). */
    _truncateSpans(line, col) {
      const keep = [];
      for (const sp of line.spans) {
        if (sp.s >= col) continue;
        if (sp.e > col) keep.push({ s: sp.s, e: col, style: sp.style });
        else keep.push(sp);
      }
      line.spans = keep;
    }

    _pushSpan(line, s, e) {
      const style = this.style;
      if (style == null) return;
      const last = line.spans[line.spans.length - 1];
      if (last && last.style === style && last.e === s) last.e = e;
      else line.spans.push({ s, e, style });
    }

    _el(mode) {
      const line = this._ensureRow(this.row);
      if (mode === 0) {
        line.text = line.text.slice(0, this.col);
        this._truncateSpans(line, this.col);
      } else if (mode === 1) {
        const c = this.col;
        line.text = ' '.repeat(Math.min(c, line.text.length)) + line.text.slice(c);
        line.spans = line.spans.filter((sp) => sp.e > c).map((sp) => ({ s: Math.max(sp.s, c), e: sp.e, style: sp.style }));
      } else {
        line.text = '';
        line.spans = [];
      }
      this.version++;
    }

    _ed(mode) {
      if (mode === 0) {
        this._el(0);
        this.lines.length = this.row + 1;
      } else if (mode === 1) {
        for (let r = 0; r < this.row; r++) { this.lines[r].text = ''; this.lines[r].spans = []; }
        this._el(1);
      } else {
        // ED2/ED3 по семантике xterm: 2J гасит СОДЕРЖИМОЕ экрана (скроллбэк
        // жив), 3J стирает скроллбэк выше экрана. Граница экрана = screenRows
        // (PTY-rows из hello/status; для qwen — с множителем, это и есть его
        // экран). Без известной высоты — фолбэк: полное схлопывание в дом
        // (раньше здесь сохранялись строки до курсора: qwen шлёт «2J 3J H»
        // с нижней строки, и такой хвост пустоты давал ложный overflow).
        const sr = this.screenRows > 0 ? this.screenRows : null;
        if (sr) {
          const start = Math.max(0, this.lines.length - sr);
          for (let r = start; r < this.lines.length; r++) {
            const line = this.lines[r];
            line.text = '';
            line.spans = [];
          }
        } else {
          this.lines = [new Line()];
          this.row = 0;
          this.col = 0;
        }
      }
      this.version++;
    }

    _ed3() {
      // 3J: стереть скроллбэк — всё выше последних screenRows строк
      const sr = this.screenRows > 0 ? this.screenRows : null;
      if (!sr) {
        this.lines = [new Line()];
        this.row = 0;
        this.col = 0;
        this.version++;
        return;
      }
      const cut = Math.max(0, this.lines.length - sr);
      if (cut > 0) {
        this.lines.splice(0, cut);
        this.row = Math.max(0, this.row - cut);
      }
      this.version++;
    }

    _scrollUp(n) {
      this.lines.splice(0, Math.min(n, this.lines.length));
      this.row = Math.max(0, this.row - n);
      this.version++;
    }

    _scrollDown(n) {
      for (let i = 0; i < n; i++) this.lines.unshift(new Line());
      this.row += n;
      this.version++;
    }

    _il(n) { // вставить пустые строки в позиции курсора
      const ins = [];
      for (let i = 0; i < n; i++) ins.push(new Line());
      this.lines.splice(this.row, 0, ...ins);
      this.version++;
    }

    _dl(n) { // удалить строки в позиции курсора
      this.lines.splice(this.row, Math.min(n, this.lines.length - this.row));
      this.version++;
    }

    _ich(n) {
      const line = this._ensureRow(this.row);
      const c = this.col;
      line.text = line.text.slice(0, c) + ' '.repeat(n) + line.text.slice(c);
      this._shiftSpans(line, c, n);
      this.version++;
    }

    _dch(n) {
      const line = this._ensureRow(this.row);
      const c = this.col;
      line.text = line.text.slice(0, c) + line.text.slice(c + n);
      this._shiftSpans(line, c, -n);
      this.version++;
    }

    _ech(n) {
      const line = this._ensureRow(this.row);
      const c = this.col;
      line.text = line.text.slice(0, c) + ' '.repeat(n) + line.text.slice(c + n);
      this._truncateSpans(line, c);
      this.version++;
    }

    _shiftSpans(line, from, delta) {
      const out = [];
      for (const sp of line.spans) {
        if (sp.e <= from) { out.push(sp); continue; }
        if (sp.s >= from) { sp.s += delta; sp.e += delta; if (sp.e > sp.s) out.push(sp); continue; }
        sp.e = Math.max(from, sp.e + delta);
        if (sp.e > sp.s) out.push(sp);
      }
      line.spans = out;
    }

    /* ── escape-последовательности ──────────────────────────────── */

    _applyEscape(seq) {
      if (seq.type === 'CSI') this._applyCsi(seq);
      else if (seq.type === 'ESC') this._applyEsc(seq.ch);
      // OSC/DCS/PM/APC/CHARSET — потребляем молча (заголовки окон и т.п.)
    }

    _applyEsc(ch) {
      switch (ch) {
        case '7': this.savedCursor = { row: this.row, col: this.col }; break;
        case '8': if (this.savedCursor) { this.row = this.savedCursor.row; this.col = this.savedCursor.col; } break;
        case 'D': this._lf(); break;
        case 'E': this._lf(); this.col = 0; break;
        case 'M': if (this.row > 0) this.row--; else this._scrollDown(1); break;
        case 'c': this.reset(); break;
        default: break; // = > (keypad) и прочее — игнор
      }
    }

    _applyCsi(seq) {
      const final = seq.final;
      const priv = seq.params.startsWith('?');
      const nums = seq.params.replace(/^[?<>]/, '').split(';').map((s) => (s === '' ? NaN : parseInt(s, 10)));
      const p = (i, def) => (Number.isFinite(nums[i]) ? nums[i] : def);

      switch (final) {
        case 'm': {
          if (priv) return;
          this._applySgr(nums);
          return;
        }
        case 'H': case 'f':
          this.row = Math.max(0, p(0, 1) - 1);
          this.col = Math.max(0, p(1, 1) - 1);
          this._ensureRow(this.row);
          return;
        case 'A': this.row = Math.max(0, this.row - p(0, 1)); return;
        case 'B': case 'e': this.row += p(0, 1); this._ensureRow(this.row); return;
        case 'C': case 'a': this.col += p(0, 1); return;
        case 'D': this.col = Math.max(0, this.col - p(0, 1)); return;
        case 'E': this.row += p(0, 1); this._ensureRow(this.row); this.col = 0; return;
        case 'F': this.row = Math.max(0, this.row - p(0, 1)); this.col = 0; return;
        case 'G': case '`': this.col = Math.max(0, p(0, 1) - 1); return;
        case 'd': this.row = Math.max(0, p(0, 1) - 1); this._ensureRow(this.row); return;
        case 'J': if (p(0, 0) === 3) this._ed3(); else this._ed(p(0, 0)); return;
        case 'K': this._el(p(0, 0)); return;
        case 'L': this._il(p(0, 1)); return;
        case 'M': this._dl(p(0, 1)); return;
        case '@': this._ich(p(0, 1)); return;
        case 'P': this._dch(p(0, 1)); return;
        case 'X': this._ech(p(0, 1)); return;
        case 'S': this._scrollUp(p(0, 1)); return;
        case 'T': this._scrollDown(p(0, 1)); return;
        case 'h': case 'l': {
          if (!priv) return;
          const on = final === 'h';
          for (const nRaw of nums) {
            if (!Number.isFinite(nRaw)) continue;
            if (nRaw === 1049 || nRaw === 47 || nRaw === 1047) {
              if (on) {
                this.savedScreen = { lines: this.lines, row: this.row, col: this.col };
                this.lines = [new Line()];
                this.row = 0;
                this.col = 0;
              } else if (this.savedScreen) {
                this.lines = this.savedScreen.lines;
                this.row = this.savedScreen.row;
                this.col = this.savedScreen.col;
                this.savedScreen = null;
              }
            } else if (nRaw === 25) {
              this.cursorVisible = on;
            } else if (nRaw === 1) {
              this.cursorKeysApp = on; // DECCKM: стрелки = SS3 (ESCOA..D)
            } else if (nRaw === 1000 || nRaw === 1002 || nRaw === 1003) {
              this.mouseTracking = on ? nRaw : 0; // приложение включило mouse-tracking
            } else if (nRaw === 1006) {
              this.sgrMouse = on; // SGR-кодирование мыши (ESC[<btn;x;y;M/m)
            } else if (nRaw === 1007) {
              this.altScroll = on; // alternate scroll: колесо = стрелки
            }
          }
          this.version++;
          return;
        }
        default: return; // n r q t … — игнор
      }
    }

    _applySgr(nums) {
      const st = this._st;
      let i = 0;
      const flush = () => { this.style = sgrStyle(st); };
      if (nums.length === 0 || (nums.length === 1 && nums[0] === 0)) {
        this._st = { bold: 0, dim: 0, italic: 0, underline: 0, inverse: 0, fg: null, bg: null };
        this.style = null;
        return;
      }
      while (i < nums.length) {
        const n = Number.isFinite(nums[i]) ? nums[i] : 0;
        if (n === 0) { this._st = { bold: 0, dim: 0, italic: 0, underline: 0, inverse: 0, fg: null, bg: null }; }
        else if (n === 1) st.bold = 1;
        else if (n === 2) st.dim = 1;
        else if (n === 3) st.italic = 1;
        else if (n === 4) st.underline = 1;
        else if (n === 7) st.inverse = 1;
        else if (n === 22) { st.bold = 0; st.dim = 0; }
        else if (n === 23) st.italic = 0;
        else if (n === 24) st.underline = 0;
        else if (n === 27) st.inverse = 0;
        else if (n >= 30 && n <= 37) st.fg = PALETTE[n - 30];
        else if (n === 39) st.fg = null;
        else if (n >= 40 && n <= 47) st.bg = PALETTE[n - 40];
        else if (n === 49) st.bg = null;
        else if (n >= 90 && n <= 97) st.fg = PALETTE[n - 90 + 8];
        else if (n >= 100 && n <= 107) st.bg = PALETTE[n - 100 + 8];
        else if (n === 38 || n === 48) {
          const color = this._sgrColor(nums, i);
          if (color) { if (n === 38) st.fg = color.css; else st.bg = color.css; }
          i += color ? color.consumed : 0;
          flush();
          i++;
          continue;
        }
        i++;
      }
      flush();
    }

    _sgrColor(nums, i) {
      const mode = nums[i + 1];
      if (mode === 5 && Number.isFinite(nums[i + 2])) {
        const idx = Math.max(0, Math.min(255, nums[i + 2]));
        return { css: PALETTE[idx], consumed: 2 };
      }
      if (mode === 2 && Number.isFinite(nums[i + 2]) && Number.isFinite(nums[i + 3]) && Number.isFinite(nums[i + 4])) {
        const rgb = [nums[i + 2], nums[i + 3], nums[i + 4]].map((x) => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0')).join('');
        return { css: '#' + rgb, consumed: 4 };
      }
      return null;
    }

    /* ── для рендера ─────────────────────────────────────────────── */

    /** HTML одной строки: экранирование + spans. Короткие прогоны не теряются. */
    lineHtml(lineIdx) {
      const line = this.lines[lineIdx];
      if (!line) return '';
      let out = '';
      let pos = 0;
      const spans = line.spans && line.spans.length ? line.spans.slice().sort((a, b) => a.s - b.s) : [];
      for (const sp of spans) {
        if (sp.s > pos) out += TermModel.escape(line.text.slice(pos, sp.s));
        if (sp.e > sp.s) out += '<span style="' + sp.style + '">' + TermModel.escape(line.text.slice(Math.max(pos, sp.s), sp.e)) + '</span>';
        pos = Math.max(pos, sp.e);
      }
      if (pos < line.text.length) out += TermModel.escape(line.text.slice(pos));
      return out;
    }

    plainText() {
      return this.lines.map((l) => l.text).join('\n');
    }
  }

  TermModel.escape = function (s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  };

  /*
   * Разбор escape-последовательности в s с позиции i.
   * Возвращает {type, end, …} или null, если последовательность не завершена
   * (её надо перенести в следующий кадр — грабля (а)).
   */
  function matchEscape(s, i) {
    const n = s.length;
    const c1 = i + 1 < n ? s[i + 1] : undefined;
    if (c1 === undefined) return null;
    if (c1 === '[') { // CSI: параметры 0x30-0x3F, промежуточные 0x20-0x2F, финальный 0x40-0x7E
      let j = i + 2;
      while (j < n) {
        const c = s.charCodeAt(j);
        if (c >= 0x40 && c <= 0x7e) return { type: 'CSI', params: s.slice(i + 2, j), final: s[j], end: j + 1 };
        if (c >= 0x20 && c <= 0x3f) { j++; continue; }
        return { type: 'GARBAGE', end: j + 1 }; // не-CSI мусор — съесть и забыть
      }
      return null;
    }
    if (c1 === ']') { // OSC: до BEL или ST (ESC \)
      let j = i + 2;
      while (j < n) {
        if (s[j] === '\x07') return { type: 'OSC', end: j + 1 };
        if (s[j] === '\x1b' && j + 1 < n && s[j + 1] === '\\') return { type: 'OSC', end: j + 2 };
        j++;
      }
      return null;
    }
    if (c1 === 'P' || c1 === '^' || c1 === '_') { // DCS/PM/APC: до ST
      let j = i + 2;
      while (j < n) {
        if (s[j] === '\x1b' && j + 1 < n && s[j + 1] === '\\') return { type: 'STR', end: j + 2 };
        if (s[j] === '\x07') return { type: 'STR', end: j + 1 };
        j++;
      }
      return null;
    }
    if (c1 === '(' || c1 === ')' || c1 === '*' || c1 === '+' || c1 === '-' || c1 === '.') { // выбор charset
      if (i + 2 >= n) return null;
      return { type: 'CHARSET', end: i + 3 };
    }
    return { type: 'ESC', ch: c1, end: i + 2 };
  }

  /** Колесо → байты приложения (alternate scroll): аккумулированный сдвиг в px,
   *  строка-шаг = lineH. opts: {cursorKeysApp?, mouseTracking?, sgrMouse?} —
   *  SGR-мышь слать только если приложение включило И tracking, И 1006 (иначе
   *  пошлём мышь, которую никто не слушает); при cursorKeysApp стрелки = SS3. */
  function wheelToBytes(accPx, lineH, opts) {
    const step = Math.max(8, lineH || 18);
    let n = Math.trunc(accPx / step);
    n = Math.max(-6, Math.min(6, n));
    const rest = accPx - n * step;
    const o = opts || {};
    const app = !!o.cursorKeysApp;
    const arrow = n < 0 ? (app ? '\x1bOA' : '\x1b[A') : (app ? '\x1bOB' : '\x1b[B');
    if (o.mouseTracking && o.sgrMouse) {
      const code = n < 0 ? 64 : 65;
      let bytes = '';
      for (let i = 0; i < Math.abs(n); i++) bytes += `\x1b[<${code};1;M\x1b[<${code};1;m`;
      return { bytes, rest };
    }
    return { bytes: arrow.repeat(Math.abs(n)), rest };
  }

  global.TermModel = TermModel;
  // wheelToBytes нужен и в браузере (term.js зовёт global.TermModel.wheelToBytes):
  // без статики форвард стрелок падал TypeError'ом — путь не работал никогда
  TermModel.wheelToBytes = wheelToBytes;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { TermModel, matchEscape, PALETTE, sgrStyle, wheelToBytes };
  }
})(typeof window !== 'undefined' ? window : globalThis);
