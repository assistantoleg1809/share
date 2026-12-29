'use strict';
/*
 * ship-kit: детерминированный скан план-файлов прогонов (канон продового
 * ship-kit-bridge.js — формат не выдуман):
 *
 *   <wt>/.qwen/tmp/ship-kit/<КЛЮЧ>/plan.md
 *     ## Реестр слотов — markdown-таблица | слот | статус | чего ждёт | п. |
 *       статусы: выполнен / открыт / ждёт человека
 *     ## Журнал — строки «YYYY-MM-DD HH:MM · текст»; значимы: квитанция…,
 *       «ждёт: …», FAILURE, «DoD: met»
 *   <wt>/.qwen/tmp/ship-kit/gates/*.json — {run, slot, cls}: токен в полёте,
 *     пока файл существует
 *
 * Каталога нет → null (не ship-kit проект — в UI тихо). Кэширования нет:
 * каталоги маленькие, парсер синхронный и дешёвый.
 */

const fs = require('fs');
const path = require('path');

const SHIPKIT_DIR = path.join('.qwen', 'tmp', 'ship-kit');

/** Разбор plan.md → {intro, slots, journal}. Толерантен к мусорным строкам.
 *  intro — человеческое интро прогона (текст до первой секции «## », без
 *  заголовка «# …», первые ≤2 непустые строки, кап 200 символов) — чтобы в UI
 *  читалось, что за прогон, без знания внутренностей ship-kit. */
function parsePlan(text) {
  const slots = [];
  const journal = [];
  let intro = null;
  let sec = null;
  const introLines = [];
  let introDone = false;
  for (const ln of String(text || '').split('\n')) {
    if (/^##\s/.test(ln)) { introDone = true; sec = /^##\s*Реестр слотов/.test(ln) ? 'reg' : /^##\s*Журнал/.test(ln) ? 'log' : null; continue; }
    if (!introDone) {
      if (/^#\s/.test(ln)) continue; // заголовок документа не интро
      if (ln.trim()) {
        introLines.push(ln.trim());
        if (introLines.length === 2) introDone = true;
      }
      continue;
    }
    if (sec === 'reg') {
      if (ln.charAt(0) !== '|') continue;
      const cells = ln.split('|');
      if (cells.length < 5) continue;
      const slot = cells[1].trim();
      const status = cells[2].trim();
      const wait = cells[3].trim() || '—';
      const att = cells[4] ? cells[4].trim() : null; // «п.» — номер попытки; в UI в тултип слота
      if (!slot || /^-+$/.test(slot) || slot === 'слот') continue;
      if (!['выполнен', 'открыт', 'ждёт человека'].includes(status)) continue; // чужие строки таблицы — мимо
      slots.push({ slot, status, wait, att });
    } else if (sec === 'log') {
      const m = /^(\d{4}-\d\d-\d\d \d\d:\d\d) · (.+)$/.exec(ln);
      if (m) journal.push({ ts: m[1], text: m[2].trim() });
    }
  }
  if (introLines.length) intro = introLines.join(' ').slice(0, 200) + (introLines.join(' ').length > 200 ? '…' : '');
  return { intro, slots, journal };
}

/** Сводка по ворктри: null | {runs, totalWaiting, hasFailure}. */
function scanShipKit(wtPath) {
  const root = path.join(wtPath, SHIPKIT_DIR);
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return null; // нет каталога — не ship-kit проект
  }

  const runs = [];
  for (const d of entries) {
    if (!d.isDirectory() || d.name === 'gates' || d.name === 'archive') continue;
    let text;
    try {
      text = fs.readFileSync(path.join(root, d.name, 'plan.md'), 'utf8');
    } catch { continue; } // нет plan.md — не прогон
    const { intro, slots, journal } = parsePlan(text);
    const waiting = slots.filter((s) => s.status === 'ждёт человека').map((s) => ({ slot: s.slot, wait: s.wait }));
    const failures = journal.filter((j) => /FAILURE/.test(j.text)).length;
    runs.push({
      key: d.name,
      intro,
      slots,
      slotsTotal: slots.length,
      slotsDone: slots.filter((s) => s.status === 'выполнен').length,
      slotsOpen: slots.filter((s) => s.status === 'открыт').length,
      waiting,
      failures,
      lastTs: journal.length ? journal[journal.length - 1].ts : null,
      journal: journal.slice(-5), // последние 5 строк для панели деталей
      gates: [],
    });
  }
  runs.sort((a, b) => (a.key < b.key ? -1 : 1));

  // токены гейтов: привязка по полю run
  let gateFiles = [];
  try {
    gateFiles = fs.readdirSync(path.join(root, 'gates')).filter((n) => n.endsWith('.json'));
  } catch { /* каталога нет — гейтов нет */ }
  for (const n of gateFiles) {
    try {
      const g = JSON.parse(fs.readFileSync(path.join(root, 'gates', n), 'utf8'));
      const r = runs.find((x) => x.key === g.run);
      if (r) r.gates.push({ file: n, slot: g.slot || '?', cls: g.cls || '?' });
    } catch { /* битый токен — мимо */ }
  }

  if (!runs.length && !gateFiles.length) return null;
  return {
    runs,
    totalWaiting: runs.reduce((acc, r) => acc + r.waiting.length, 0),
    hasFailure: runs.some((r) => r.failures > 0),
    gatesInFlight: runs.reduce((acc, r) => acc + r.gates.length, 0),
  };
}

module.exports = { scanShipKit, parsePlan, SHIPKIT_DIR };
