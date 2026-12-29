'use strict';
/*
 * ui/scroll-probe-chrome.js — матрица скролла в НАСТОЯЩЕМ Chrome-движке
 * (канал 'chrome' = системный Google Chrome), webkit не ловит Chrome-специфику.
 *
 * Политика follow-up #8 («колесо над qwen = скролл qwen», как alternate scroll
 * в iTerm2):
 *   A. shell-сессия → колесо читает скроллбэк панели нативно, stick снимается;
 *   B. qwen-сессия → колесо ВСЕГДА уходит стрелками в PTY (даже без overflow),
 *      DOM-скролл не дёргается, stick=true (панель зеркалит экран приложения);
 *   C. Shift+колесо в qwen-сессии → нативный путь, стрелок нет;
 *   D. реплей РЕАЛЬНОГО capture qwen-ТUI (второй сервер, qwen → node-фикстура)
 *      → колесо тоже уходит стрелками.
 *
 * Запуск (нужен установленный Google Chrome):
 *   node ui/scroll-probe-chrome.js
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

async function wait(fn, timeoutMs = 8000, stepMs = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    let v = null;
    try { v = await fn(); } catch { /* ещё рано */ }
    if (v) return v;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  return null;
}

function serverConfig(port, qwenCmd) {
  return {
    host: '127.0.0.1',
    port,
    projects: [
      { name: 'demo-alpha', path: path.join(DEMO, 'demo-alpha') },
      { name: 'demo-beta', path: path.join(DEMO, 'demo-beta') },
    ],
    editors: { zed: { cli: 'zed', apps: ['Zed'] } },
    defaultEditor: 'zed',
    shell: 'bash',
    qwen: qwenCmd,
    terminalWindow: false, // кнопка терминала = панель (без osascript из пробы)
  };
}

async function main() {
  const port = 7843 + Math.floor(Math.random() * 100);
  const cfgPath = path.join(os.tmpdir(), `webtree-ui-chrome-${Date.now()}.json`);
  fs.writeFileSync(cfgPath, JSON.stringify(serverConfig(port, 'bash'), null, 2)); // qwen-подмена bash

  // второй сервер: qwen подменён на реплей РЕАЛЬНОГО capture qwen-ТUI
  const capture = path.join(ROOT, '..', '.qwen', 'tmp', 'qwen-capture.txt');
  const replayBin = path.join(ROOT, 'ui', 'fixtures', 'qwen-replay.js');
  const cfgPath2 = path.join(os.tmpdir(), `webtree-ui-chrome2-${Date.now()}.json`);
  fs.writeFileSync(cfgPath2, JSON.stringify(serverConfig(port + 1, `node ${replayBin} ${capture} 40`), null, 2));

  const spawnServer = (cfg) => spawn(process.execPath, [path.join(ROOT, 'server.js'), '--config', cfg], { stdio: ['ignore', 'pipe', 'pipe'] });
  const server = spawnServer(cfgPath);
  const server2 = spawnServer(cfgPath2);
  const url = `http://127.0.0.1:${port}/`;
  const url2 = `http://127.0.0.1:${port + 1}/`;

  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  // перехват исходящих WS-кадров: JSON-опы и байты стрелок различимы по первому символу
  await page.addInitScript(() => {
    window.__sent = [];
    const orig = WebSocket.prototype.send;
    WebSocket.prototype.send = function (d) {
      try { window.__sent.push(typeof d === 'string' ? d : '(bin)'); } catch (e) { /* ignore */ }
      return orig.call(this, d);
    };
  });

  const sentPlain = () => page.evaluate(() => window.__sent.filter((s) => !s.startsWith('{')).join(''));
  const sentCount = () => page.evaluate(() => window.__sent.filter((s) => !s.startsWith('{')).length);

  try {
    console.log(`сервер: ${url} · движок: Chrome (channel=chrome) · demo: ${DEMO}`);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#tree .project-row').first().waitFor({ timeout: 10000 });
    await page.locator('#tree .project-row').nth(0).click();
    await page.locator('#tree .project-row').nth(1).click();
    await page.locator('#tree .worktree').first().waitFor({ timeout: 10000 });

    /* ── A. shell-сессия: колесо читает скроллбэк панели ── */
    await page.locator('.project').nth(0).locator('.worktree').nth(0).click();
    await page.locator('#details button', { hasText: 'терминал' }).first().click(); // «⌨ терминал проекта»
    const alive = await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    check('shell-сессия стартовала в Chrome', alive);

    await page.locator('#term-body').click();
    // ASCII-команда: playwright type для не-ASCII идёт insertText мимо keydown
    await page.keyboard.type('for i in $(seq 1 120); do echo "LINE-$i long text to scroll"; done\r');
    await page.waitForTimeout(1500);
    const over = await wait(async () => {
      const m = await page.evaluate(() => {
        const b = document.getElementById('term-body');
        return { sh: b.scrollHeight, ch: b.clientHeight };
      });
      return m.sh > m.ch + 4 ? m : null;
    }, 15000);
    check('shell: overflow есть (нативный путь достижим)', !!over, over && `scrollHeight=${over.sh} clientHeight=${over.ch}`);

    await page.mouse.move(700, 600);
    await page.mouse.wheel(0, -900);
    // Chrome анимирует smooth-scroll: ждём стабилизации scrollTop
    const up = await wait(async () => {
      const a = await page.evaluate(() => document.getElementById('term-body').scrollTop);
      await page.waitForTimeout(350);
      const b = await page.evaluate(() => document.getElementById('term-body').scrollTop);
      return Math.abs(a - b) < 3 ? b : null;
    }, 6000);
    check('Chrome: shell — колесо вверх скроллит панель', up > 50, `scrollTop=${up}`);
    const stickA = await page.evaluate(() => ({ view: window.TermUI.view.stick, shadow: window.TermUI.stick }));
    check('Chrome: stick снялся на view (тень TermUI.stick не используется)', stickA.view === false && stickA.shadow === undefined, JSON.stringify(stickA));

    /* ── B. qwen-сессия: колесо ВСЕГДА стрелками ── */
    await page.locator('.project').nth(1).locator('.worktree').nth(1).click();
    await page.locator('#details button', { hasText: 'Qwen-сессия' }).click();
    const aliveQ = await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    check('qwen-сессия (подмена bash) стартовала', aliveQ);
    await page.waitForTimeout(600);
    const diagQ = await page.evaluate(() => {
      const b = document.getElementById('term-body');
      return { sh: b.scrollHeight, ch: b.clientHeight, st: b.scrollTop, stick: window.TermUI.view.stick };
    });
    await page.mouse.move(700, 600);
    const dbgSent = await page.evaluate(() => ({ t: typeof window.__sent, href: location.href, ver: document.getElementById('server-info').textContent.slice(0, 10) }));
    console.log('DBG __sent:', JSON.stringify(dbgSent));
    const n0 = await sentCount();
    await page.mouse.wheel(0, -300); // -300px ≈ 6 строк (кап) → 6×ESC[A, без overflow тоже
    await page.waitForTimeout(400);
    const arrows = await page.evaluate(([nBefore]) => window.__sent.filter((s) => !s.startsWith('{')).slice(nBefore).join(''), [n0]);
    const arrowCount = (arrows.match(/\x1b\[A/g) || []).length + (arrows.match(/\x1b\[B/g) || []).length;
    check('Chrome: колесо над qwen ушло стрелками в PTY (без overflow)', arrowCount >= 3, `стрелок=${arrowCount} (ожидание ~6, -300px/кап 6)`);
    const afterQ = await page.evaluate(() => {
      const b = document.getElementById('term-body');
      return { st: b.scrollTop, stick: window.TermUI.view.stick };
    });
    check('Chrome: форвард стрелок не двигает DOM-скролл', afterQ.st === diagQ.st, `scrollTop ${diagQ.st} → ${afterQ.st}`);
    check('Chrome: панель зеркалит экран приложения (stick=true)', afterQ.stick === true, `stick=${afterQ.stick}`);

    /* ── C. Shift+колесо в qwen-сессии — нативный, стрелок нет ── */
    const mid = await sentCount();
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, -400);
    await page.keyboard.up('Shift');
    await page.waitForTimeout(400);
    const afterShift = await sentCount();
    check('Shift+колесо в qwen-сессии не шлёт стрелок', afterShift === mid, `до=${mid} после=${afterShift}`);

    check('Chrome: нет pageerror за пробу', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 200));

    /* ── D. реплей РЕАЛЬНОГО capture qwen-ТUI ── */
    if (fs.existsSync(capture)) {
      const page2 = await browser.newPage({ viewport: { width: 1400, height: 900 } });
      page2.on('pageerror', (e) => pageErrors.push('page2: ' + String(e)));
      await page2.addInitScript(() => {
        window.__sent = [];
        const orig = WebSocket.prototype.send;
        WebSocket.prototype.send = function (d) {
          try { window.__sent.push(typeof d === 'string' ? d : '(bin)'); } catch (e) { /* ignore */ }
          return orig.call(this, d);
        };
      });
      await page2.goto(url2, { waitUntil: 'domcontentloaded' });
      await page2.locator('#tree .project-row').first().waitFor({ timeout: 10000 });
      await page2.locator('#tree .project-row').nth(0).click();
      await page2.locator('#tree .worktree').first().waitFor({ timeout: 10000 });
      await page2.locator('.project').nth(0).locator('.worktree').nth(0).click();
      await page2.locator('#details button', { hasText: 'Qwen-сессия' }).click();
      const aliveR = await page2.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
      check('реплей-сессия qwen стартовала (capture реального ТUI)', aliveR);
      await page2.waitForTimeout(3500); // дозированный реплей 51 КБ @50мс
      const diagR = await page2.evaluate(() => {
        const b = document.getElementById('term-body');
        const m = window.TermUI && window.TermUI.model;
        const lines = m ? m.lines : [];
        let blankTail = 0;
        for (let r = lines.length - 1; r >= 0; r--) { if (lines[r].text.trim() === '') blankTail++; else break; }
        return {
          modelLines: lines.length,
          blankTail,
          sh: b.scrollHeight, ch: b.clientHeight,
          stick: window.TermUI.view.stick,
          counters: document.getElementById('term-counters').textContent,
        };
      });
      console.log('DIAG реплей qwen:', JSON.stringify(diagR, null, 2));
      check('реплей: модель непустая (поток собран)', diagR.modelLines > 5, `modelLines=${diagR.modelLines}`);
      check('реплей: нет пустого хвоста больше высоты панели (анти-ED2-баг)', diagR.blankTail <= Math.ceil(diagR.ch / 19) + 2, `blankTail=${diagR.blankTail} строк`);

      await page2.mouse.move(700, 600);
      await page2.evaluate(() => {
        window.__wheelLog = [];
        window.addEventListener('wheel', (e) => {
          window.__wheelLog.push({ dy: e.deltaY, target: (e.target.id || e.target.className || '?').toString().slice(0, 30) });
        }, { capture: true, passive: true });
      });
      const r0 = await page2.evaluate(() => ({ n: window.__sent.filter((s) => !s.startsWith('{')).length, all: window.__sent.length }));
      await page2.mouse.wheel(0, -600);
      await page2.waitForTimeout(500);
      const rState = await page2.evaluate(([prev]) => {
        const c = window.TermUI.activeConn();
        return {
          wheelLog: window.__wheelLog,
          sentAll: window.__sent.length, sentAllPrev: prev.all,
          plain: window.__sent.filter((s) => !s.startsWith('{')).slice(prev.n).join('').length,
          kind: c ? c.kind : null, alive: c ? c.alive : null,
          wsState: c && c.ws ? c.ws.readyState : null,
          stick: window.TermUI.view.stick,
          shadowStick: window.TermUI.stick,
        };
      }, [r0]);
      console.log('TRACE реплей:', JSON.stringify(rState, null, 2));
      const rArrows = await page2.evaluate(([n0]) => window.__sent.filter((s) => !s.startsWith('{')).slice(n0).join(''), [r0.n]);
      // политика 1.6.1: kind=qwen получает СТРЕЛКИ даже при mouse-tracking
      // (реальный qwen включает ?1002h+?1006h, но его wheel-события игнорирует —
      // проверенный канал стрелок; SGR-мышь осталась alt-screen приложениям)
      const rMouse = (rArrows.match(/\x1b\[<6[45];\d+;[Mm]/g) || []).length;
      const rA = (rArrows.match(/\x1b\[A/g) || []).length + (rArrows.match(/\x1b\[B/g) || []).length;
      check('реплей: колесо над живым capture qwen уходит СТРЕЛКАМИ (не SGR)', rA >= 3 && rMouse === 0, `стрелок=${rA} SGR-пар=${rMouse} (должно быть 0)`);
      await page2.close();
    } else {
      console.log('  (реплей пропущен: нет .qwen/tmp/qwen-capture.txt)');
    }
  } catch (e) {
    failed++;
    failures.push('исключение пробы: ' + e.message);
    console.log('  ✗ исключение пробы: ' + e.message);
    try {
      const dbg = await page.evaluate(() => ({
        tree: document.getElementById('tree').innerHTML.slice(0, 500),
        status: document.getElementById('term-status').textContent,
        banner: document.querySelector('.error-banner') ? document.querySelector('.error-banner').textContent : null,
      }));
      console.log('DIAG:', JSON.stringify(dbg, null, 2));
    } catch (e2) { console.log('DIAG недоступен:', e2.message); }
  } finally {
    await browser.close().catch(() => {});
    server.kill('SIGTERM');
    server2.kill('SIGTERM');
  }

  console.log(`\nитог Chrome-пробы: ${passed} ✓ · ${failed} ✗`);
  if (failures.length) for (const f of failures) console.log('  ✗ ' + f);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error('Chrome-проба упала:', e); process.exit(2); });
