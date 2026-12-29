#!/usr/bin/env node
'use strict';
/*
 * ui/fixtures/qwen-replay.js — фейковая «qwen-сессия» для UI-проб: реплей
 * живого capture qwen-ТUI (ANSI-поток) с дозированной подачей, затем сессия
 * остаётся жить (stdin открыт) — стрелки уходят в никуда, проба проверяет
 * только клиентское колесо.
 *
 * Запуск: node ui/fixtures/qwen-replay.js <capture-file> [delayMs]
 */

const fs = require('fs');

const file = process.argv[2];
if (!file) {
  console.error('usage: qwen-replay.js <capture-file> [delayMs]');
  process.exit(1);
}
const delay = parseInt(process.argv[3], 10) || 50;

const buf = fs.readFileSync(file);
const CHUNK = 1400;
process.stdout.on('error', () => process.exit(0));

let i = 0;
function pump() {
  if (i >= buf.length) return;
  const end = Math.min(buf.length, i + CHUNK);
  process.stdout.write(buf.slice(i, end).toString('latin1'));
  i = end;
  setTimeout(pump, delay);
}
pump();

process.stdin.resume();
process.stdin.on('data', () => { /* стрелки и ввод поглощаем молча */ });
process.on('SIGTERM', () => process.exit(0));
