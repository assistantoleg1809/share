'use strict';
/*
 * ui/probe-session-reuse.js — идемпотентность терминалов (запрос Олега:
 * «терминал не должен открываться новый, если уже открыт»):
 *   1. открыли shell на demo-alpha#0 → 1 сессия;
 *   2. клик по той же кнопке (теперь «⌨ терминал (живой)») → ВСЁ ЕЩЁ 1 сессия,
 *      re-attach без рестарта (counters не обнулились, conn тот же);
 *   3. повторный клик по ворктри в дереве → новых conns нет;
 *   4. qwen на demo-beta#1 → вторая ПАРАЛЛЕЛЬНАЯ сессия (итого 2).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const DEMO = path.join(ROOT, '..', '.qwen', 'tmp', 'web-tree-demo');

let passed = 0, failed = 0;
const failures = [];
function check(name, cond, detail) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail ? ' — ' + detail : ''));
  cond ? passed++ : (failed++, failures.push(name));
}

async function main() {
  const port = 7843 + Math.floor(Math.random() * 100);
  const cfgPath = path.join(os.tmpdir(), `webtree-reuse-${Date.now()}.json`);
  fs.writeFileSync(cfgPath, JSON.stringify({
    host: '127.0.0.1', port,
    projects: [
      { name: 'demo-alpha', path: path.join(DEMO, 'demo-alpha') },
      { name: 'demo-beta', path: path.join(DEMO, 'demo-beta') },
    ],
    editors: { zed: { cli: 'zed', apps: ['Zed'] } },
    defaultEditor: 'zed',
    shell: 'bash',
    qwen: 'bash',
    terminalWindow: false, // кнопка терминала = панель (без osascript из пробы)
  }, null, 2));
  const server = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--config', cfgPath], { stdio: ['ignore', 'pipe', 'pipe'] });
  const url = `http://127.0.0.1:${port}/`;

  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 150)));

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#tree .project-row').first().waitFor({ timeout: 10000 });
    await page.locator('#tree .project-row').nth(0).click();
    await page.locator('#tree .worktree').first().waitFor({ timeout: 10000 });

    const serverSessions = () => page.evaluate(async () => {
      const s = await (await fetch('/api/state')).json();
      return (s.sessions || []).length;
    });

    // 1. первое открытие (кнопка «⌨ терминал проекта»)
    await page.locator('.project').nth(0).locator('.worktree').nth(0).click();
    await page.locator('#details button', { hasText: 'терминал' }).first().click();
    await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 });
    check('первое открытие: сессия жива', true);
    check('на сервере ровно 1 сессия', (await serverSessions()) === 1, `sessions=${await serverSessions()}`);
    const counters1 = await page.evaluate(() => document.getElementById('term-counters').textContent);
    const conns1 = await page.evaluate(() => window.TermUI.conns.size);

    // 2. повторный клик по кнопке (теперь она «⌨ терминал (живой)»)
    await page.locator('#details button', { hasText: 'терминал' }).first().click();
    await page.waitForTimeout(1200);
    const alive2 = await page.evaluate(() => document.getElementById('term-status').textContent);
    check('повторный клик по кнопке: сессия всё ещё жива (без рестарта)', /жива/.test(alive2), alive2);
    check('на сервере по-прежнему 1 сессия (новая не создана)', (await serverSessions()) === 1, `sessions=${await serverSessions()}`);
    const counters2 = await page.evaluate(() => document.getElementById('term-counters').textContent);
    const frames = (s) => parseInt((s.match(/кадров (\d+)/) || [0, 0])[1], 10);
    check('counters не обнулились (рестарт бы сбросил кадров в 0)', frames(counters2) >= frames(counters1) && frames(counters1) > 0, `${counters1} → ${counters2}`);
    const conns2 = await page.evaluate(() => ({ size: window.TermUI.conns.size, same: window.TermUI.activeConn() ? !!window.TermUI.activeConn().ws : null }));
    check('клиентский реестр: один conn, ws живой', conns2.size === conns1, `conns=${conns2.size} (было ${conns1})`);

    // 3. повторный клик по ворктри в дереве — переключение на ту же сессию
    await page.locator('.project').nth(0).locator('.worktree').nth(1).click(); // ушли на другое ворктри
    await page.waitForTimeout(400);
    await page.locator('.project').nth(0).locator('.worktree').nth(0).click(); // вернулись
    await page.waitForTimeout(600);
    const back = await page.evaluate(() => document.getElementById('term-status').textContent);
    check('возврат к ворктри: сессия на месте (re-attach)', /жива/.test(back), back);
    check('сессий всё ещё 1', (await serverSessions()) === 1, `sessions=${await serverSessions()}`);

    // 4. qwen на другом ворктри — вторая параллельная сессия
    await page.locator('#tree .project-row').nth(1).click(); // раскрыть demo-beta
    await page.locator('.project').nth(1).locator('.worktree').nth(1).waitFor({ timeout: 10000 });
    await page.locator('.project').nth(1).locator('.worktree').nth(1).click();
    await page.locator('#details button', { hasText: 'Qwen-сессия' }).click();
    await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 });
    check('вторая сессия (другое ворктри) жива параллельно', true);
    check('на сервере 2 сессии', (await serverSessions()) === 2, `sessions=${await serverSessions()}`);
    const conns3 = await page.evaluate(() => window.TermUI.conns.size);
    check('два параллельных conn на клиенте', conns3 === 2, `conns=${conns3}`);

    // 5. полоса сессий: два чипа, клик по первому — переключение
    const chips = await page.evaluate(() => document.querySelectorAll('#term-sessions .sess-chip').length);
    check('полоса: два чипа для двух сессий', chips === 2, `chips=${chips}`);
    const badge = await page.evaluate(() => (document.getElementById('sessions-badge') || {}).textContent || '');
    check('бейдж в шапке: «терминалов: 2»', /терминалов: 2/.test(badge), badge);
    await page.evaluate(() => document.querySelectorAll('#term-sessions .sess-chip')[0].click());
    await page.waitForTimeout(800);
    const pathTxt = await page.evaluate(() => document.getElementById('term-path').textContent);
    check('клик по чипу переключил на первую сессию (demo-alpha)', /demo-alpha/.test(pathTxt), pathTxt);
    const aliveAfter = await page.evaluate(() => document.getElementById('term-status').textContent);
    check('после переключения по чипу сессия жива', /жива/.test(aliveAfter), aliveAfter);

    check('pageerror нет', pageErrors.length === 0, pageErrors.join(' | '));
  } catch (e) {
    failed++;
    failures.push('исключение: ' + e.message);
    console.log('  ✗ исключение: ' + e.message);
  } finally {
    await browser.close().catch(() => {});
    server.kill('SIGTERM');
  }

  console.log(`\nитог пробы переиспользования: ${passed} ✓ · ${failed} ✗`);
  if (failures.length) for (const f of failures) console.log('  ✗ ' + f);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error('проба упала:', e); process.exit(2); });
