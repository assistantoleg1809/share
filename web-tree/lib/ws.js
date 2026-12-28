'use strict';
/*
 * Минимальный RFC6455-сервер WebSocket поверх http-upgrade (stdlib: crypto + net).
 *
 * ГЛАВНАЯ грабля (живой замер): исходящие текстовые кадры нельзя резать внутри
 * кодпоинта — разрезанный UTF-8 = невалидный текстовый кадр, Safari обязан
 * закрыть соединение с кодом 1007 (симптом — «перемигивание» и пустая панель).
 * Поэтому sendText() режет буфер чанками ≤16 КБ с откатом границы назад, пока
 * следующий байт — continuation (0b10xxxxxx). Контрольные JSON-опы идут
 * единым кадром (sendOp) — они всегда валидны целиком.
 *
 * Входящие кадры проверяются на валидный UTF-8 фатальным декодером: битый кадр
 * → close 1007. Клиентские кадры обязаны быть замаскированными (RFC) — принимаем
 * и маскированные, и нет (парсер общий с тестовым клиентом).
 */

const crypto = require('crypto');
const { EventEmitter } = require('events');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 1024 * 1024; // 1 МБ — предел сообщения/кадра
const CHUNK = 16 * 1024;         // чанки потокового вывода

class WSError extends Error {
  constructor(message, closeCode) { super(message); this.closeCode = closeCode || 1002; }
}

/* ── кодирование кадров ─────────────────────────────────────────────── */

function encodeFrame(opcode, payload, opts = {}) {
  const mask = !!opts.mask;
  const len = payload.length;
  const mbit = mask ? 0x80 : 0;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = mbit | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = mbit | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = mbit | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | (opcode & 0x0f); // fin=1
  if (!mask) return Buffer.concat([header, payload]);
  const key = crypto.randomBytes(4);
  const body = Buffer.allocUnsafe(payload.length);
  for (let i = 0; i < payload.length; i++) body[i] = payload[i] ^ key[i & 3];
  return Buffer.concat([header, key, body]);
}

/** Разрез буфера на куски ≤ max только по границам кодпоинтов UTF-8. */
function splitUtf8Safe(buf, max) {
  if (buf.length <= max) return [buf];
  const parts = [];
  let start = 0;
  while (start < buf.length) {
    let end = Math.min(start + max, buf.length);
    if (end < buf.length) {
      // откат назад, пока байт сразу после разреза — continuation (0b10xxxxxx)
      while (end > start && (buf[end] & 0xc0) === 0x80) end--;
      if (end === start) end = Math.min(start + max, buf.length); // патология; не бывает на валидном UTF-8
    }
    parts.push(buf.subarray(start, end));
    start = end;
  }
  return parts;
}

/* ── парсер кадров (инкрементальный, обе стороны) ───────────────────── */

class WSFrameParser extends EventEmitter {
  constructor() {
    super();
    this._buf = Buffer.alloc(0);
    this._frag = null;
    this._done = false;
  }

  push(chunk) {
    this._buf = this._buf.length ? Buffer.concat([this._buf, chunk]) : chunk;
    while (!this._done) {
      let frame = null;
      try { frame = this._tryParse(); } catch (e) { this._fail(e); return; }
      if (!frame) break; // ждём ещё байтов
      try { this._handle(frame); } catch (e) { this._fail(e); return; }
    }
  }

  _tryParse() {
    const buf = this._buf;
    if (buf.length < 2) return null;
    const b0 = buf[0];
    const b1 = buf[1];
    if ((b0 & 0x70) !== 0) throw new WSError('RSV-биты не поддерживаются', 1002);
    const fin = (b0 & 0x80) !== 0;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let off = 2;
    if (len === 126) {
      if (buf.length < 4) return null;
      len = buf.readUInt16BE(2);
      off = 4;
    } else if (len === 127) {
      if (buf.length < 10) return null;
      const big = buf.readBigUInt64BE(2);
      if (big > BigInt(MAX_MESSAGE)) throw new WSError('кадр больше 1 МБ', 1009);
      len = Number(big);
      off = 10;
    }
    if (len > MAX_MESSAGE) throw new WSError('кадр больше 1 МБ', 1009);
    let maskKey = null;
    if (masked) {
      if (buf.length < off + 4) return null;
      maskKey = buf.subarray(off, off + 4);
      off += 4;
    }
    if (buf.length < off + len) return null;
    const payload = Buffer.from(buf.subarray(off, off + len)); // копия — _buf пере-слайсится
    if (maskKey) for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i & 3];
    this._buf = buf.subarray(off + len);
    return { fin, opcode, payload };
  }

  _handle(f) {
    if (f.opcode >= 8) { // контрольные: close/ping/pong
      if (!f.fin) throw new WSError('фрагментированный контрольный кадр', 1002);
      if (f.opcode === 8) {
        let code = 1005;
        if (f.payload.length >= 2) code = f.payload.readUInt16BE(0);
        this._done = true;
        this.emit('close', code);
      } else if (f.opcode === 9) this.emit('ping', f.payload);
      else if (f.opcode === 10) this.emit('pong', f.payload);
      else throw new WSError(`неизвестный опкод ${f.opcode}`, 1002);
      return;
    }
    if (f.opcode === 0) { // continuation
      if (!this._frag) throw new WSError('continuation без начала фрагмента', 1002);
      this._frag.chunks.push(f.payload);
      this._frag.size += f.payload.length;
      if (this._frag.size > MAX_MESSAGE) throw new WSError('сообщение больше 1 МБ', 1009);
      if (f.fin) {
        const m = this._frag;
        this._frag = null;
        this.emit('message', { opcode: m.opcode, payload: Buffer.concat(m.chunks) });
      }
      return;
    }
    if (f.opcode === 1 || f.opcode === 2) {
      if (f.fin) this.emit('message', { opcode: f.opcode, payload: f.payload });
      else this._frag = { opcode: f.opcode, chunks: [f.payload], size: f.payload.length };
      return;
    }
    throw new WSError(`неизвестный опкод ${f.opcode}`, 1002);
  }

  _fail(e) {
    this._done = true;
    this.emit('error', e);
  }
}

/* ── серверное соединение ───────────────────────────────────────────── */

class WSConnection extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.open = true;
    this.lastSeen = Date.now();
    this.parser = new WSFrameParser();
    socket.setNoDelay(true);

    socket.on('data', (c) => this.parser.push(c));
    socket.on('error', () => this._teardown());
    socket.on('close', () => this._teardown());
    socket.on('end', () => this._teardown());

    this.parser.on('message', ({ opcode, payload }) => {
      if (opcode !== 1) return; // бинарные кадры в протоколе не участвуют
      try {
        // строгая проверка UTF-8: невалидный кадр → 1007 (зеркало исходящей грабли)
        new TextDecoder('utf-8', { fatal: true }).decode(payload);
      } catch {
        this.close(1007, 'некорректный UTF-8 в текстовом кадре');
        return;
      }
      this.lastSeen = Date.now();
      this.emit('text', payload.toString('utf8'));
    });
    this.parser.on('ping', (p) => { this.lastSeen = Date.now(); this._write(encodeFrame(10, p)); });
    this.parser.on('pong', () => { this.lastSeen = Date.now(); this.emit('pong'); });
    this.parser.on('close', (code) => { this._sendCloseFrame(code === 1005 ? 1000 : code); this._teardown(); });
    this.parser.on('error', (e) => this.close(e.closeCode, e.message));
  }

  _write(buf) {
    if (this.open && this.socket.writable) {
      try { this.socket.write(buf); } catch { /* сокет умер — придёт событие */ }
    }
  }

  /** Потоковый вывод: чанки ≤16 КБ строго по границам кодпоинтов. */
  sendText(str) {
    const payload = Buffer.from(String(str), 'utf8');
    for (const part of splitUtf8Safe(payload, CHUNK)) this._write(encodeFrame(1, part));
    this._checkBackpressure();
  }

  /** Контрольный JSON-оп — одним кадром (парсится клиентом целиком). */
  sendOp(obj) {
    this._write(encodeFrame(1, Buffer.from(JSON.stringify(obj), 'utf8')));
    this._checkBackpressure();
  }

  sendPing() {
    this._write(encodeFrame(9, Buffer.alloc(0)));
  }

  _checkBackpressure() {
    if (this.open && this.socket.writableLength > MAX_MESSAGE) this.close(1008, 'backpressure');
  }

  _sendCloseFrame(code, reason) {
    if (!this.open) return;
    const r = Buffer.from(String(reason || '').slice(0, 100), 'utf8');
    const p = Buffer.concat([Buffer.from([(code >> 8) & 0xff, code & 0xff]), r]);
    this._write(encodeFrame(8, p));
  }

  close(code = 1000, reason = '') {
    if (!this.open) return;
    this._sendCloseFrame(code, reason);
    this._teardown();
  }

  _teardown() {
    if (!this.open) return;
    this.open = false;
    const s = this.socket;
    try { s.end(); } catch { /* ignore */ }
    const t = setTimeout(() => { try { s.destroy(); } catch { /* ignore */ } }, 500);
    if (t.unref) t.unref();
    this.emit('closed');
  }
}

/** HTTP-upgrade → рукопожатие WS. Возвращает WSConnection или null (сокет закрыт). */
function acceptUpgrade(req, socket) {
  try {
    const key = req.headers['sec-websocket-key'];
    const version = req.headers['sec-websocket-version'];
    if (!key || version !== '13') {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nWebSocket: нужен Sec-WebSocket-Key и версия 13\r\n');
      socket.destroy();
      return null;
    }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n'
    );
    return new WSConnection(socket);
  } catch {
    try { socket.destroy(); } catch { /* ignore */ }
    return null;
  }
}

module.exports = { acceptUpgrade, WSConnection, WSFrameParser, encodeFrame, splitUtf8Safe, WSError, WS_GUID, CHUNK, MAX_MESSAGE };
