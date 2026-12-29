'use strict';
/*
 * ui/scroll-probe-chrome.js — та же матрица скролла в НАСТОЯЩЕМ Chrome-движке
 * (канал 'chrome' = системный Google Chrome), потому что webkit-проба не ловит
 * Chrome-специфику: passive-колесо, smooth-scroll анимация, дробные deltaY.
 *
 * Проверяются ОБА пути wheel-гейта:
 *   A. скроллбэк есть (overflow) → колесо скроллит панель нативно;
 *   B. ТUI вписан (после clear) → колесо форвардится стрелками ESC[A/B в PTY
 *      (перехват WebSocket.send), DOM-скролл не дёргается; Shift — нативный.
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

async function main() {
  const port = 7843 + Math.floor(Math.random() * 100);
  const cfgPath = path.join(os.tmpdir(), `webtree-ui-chrome-${Date.now()}.json`);
  fs.writeFileSync(cfgPath, JSON.stringify({
    host: '127.0.0.1',
    port,
    projects: [
      { name: 'demo-alpha', path: path.join(DEMO, 'demo-alpha') },
      { name: 'demo-beta', path: path.join(DEMO, 'demo-beta') },
    ],
    editors: { zed: { cli: 'zed', apps: ['Zed'] } },
    defaultEditor: 'zed',
    shell: 'bash',
    qwen: 'bash', // подмена: qwen-кнопка стартует bash — живой qwen не запускаем
  }, null, 2));

  const server = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--config', cfgPath], { stdio: ['ignore', 'pipe', 'pipe'] });
  const url = `http://127.0.0.1:${port}/`;

  // второй сервер: qwen подменён на реплей РЕАЛЬНОГО capture qwen-ТUI
  const capture = path.join(ROOT, '..', '.qwen', 'tmp', 'qwen-capture.txt');
  const replayBin = path.join(ROOT, 'ui', 'fixtures', 'qwen-replay.js');
  const cfgPath2 = path.join(os.tmpdir(), `webtree-ui-chrome2-${Date.now()}.json`);
  fs.writeFileSync(cfgPath2, JSON.stringify({
    host: '127.0.0.1',
    port: port + 1,
    projects: [
      { name: 'demo-alpha', path: path.join(DEMO, 'demo-alpha') },
      { name: 'demo-beta', path: path.join(DEMO, 'demo-beta') },
    ],
    editors: { zed: { cli: 'zed', apps: ['Zed'] } },
    defaultEditor: 'zed',
    shell: 'bash',
    qwen: `node ${replayBin} ${capture} 40`,
  }, null, 2));
  const server2 = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--config', cfgPath2], { stdio: ['ignore', 'pipe', 'pipe'] });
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

  try {
    console.log(`сервер: ${url} · движок: Chrome (channel=chrome) · demo: ${DEMO}`);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#tree .project-row').first().waitFor({ timeout: 10000 });
    await page.locator('#tree .project-row').nth(0).click();
    await page.locator('#tree .project-row').nth(1).click();
    await page.locator('#tree .worktree').first().waitFor({ timeout: 10000 });

    await page.locator('.project').nth(0).locator('.worktree').nth(0).click();
    await page.locator('#details button', { hasText: 'Qwen-сессия' }).click();
    const alive = await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    check('qwen-сессия (подмена bash) стартовала в Chrome', alive);

    await page.locator('#term-body').click();
    await page.keyboard.type('for i in $(seq 1 120); do echo "LINE-$i long text to scroll"; done\r');
    await page.waitForTimeout(1500);

    /* ── путь A: скроллбэк есть → колесо скроллит панель ── */
    const over = await wait(async () => {
      const m = await page.evaluate(() => {
        const b = document.getElementById('term-body');
        return { sh: b.scrollHeight, ch: b.clientHeight, st: b.scrollTop };
      });
      return m.sh > m.ch + 4 ? m : null;
    }, 15000);
    check('overflow есть (путь A достижим)', !!over, over && `scrollHeight=${over.sh} clientHeight=${over.ch}`);
    await page.mouse.move(700, 600);
    await page.mouse.wheel(0, -900);
    // Chrome анимирует smooth-scroll: ждём стабилизации scrollTop
    const up = await wait(async () => {
      const a = await page.evaluate(() => document.getElementById('term-body').scrollTop);
      await page.waitForTimeout(350);
      const b = await page.evaluate(() => document.getElementById('term-body').scrollTop);
      return Math.abs(a - b) < 3 ? b : null;
    }, 6000);
    check('Chrome: wheel вверх скроллит панель (нативный путь)', up > 50, `scrollTop=${up}`);

    /* ── путь B: ТUI вписан → колесо = стрелки в PTY ── */
    await page.keyboard.type("printf '\\033[2J\\033[3J\\033[H'\r"); // ровно порядок qwen: 2J,3J до H
    await page.waitForTimeout(400);
    await page.keyboard.type('cat\r');
    await page.waitForTimeout(700);
    const compact = await page.evaluate(() => {
      const b = document.getElementById('term-body');
      const m = window.TermUI && window.TermUI.model;
      return {
        sh: b.scrollHeight, ch: b.clientHeight, st: b.scrollTop,
        modelLines: m ? m.lines.length : null,
        counters: document.getElementById('term-counters').textContent,
        tail: m ? m.lines.slice(-4).map((l) => l.text.slice(0, 60)) : [],
      };
    });
    console.log('DIAG после clear:', JSON.stringify(compact, null, 2));
    // faithful ED3: массив = screenRows (+ prompt bash) — скроллбэк стёрт
    const sr = await page.evaluate(() => (window.TermUI.model ? window.TermUI.model.screenRows : 0));
    check('после 2J 3J H: массив = screenRows+2 (ED3-семантика, без пустого хвоста)', compact.modelLines > 0 && compact.modelLines <= sr + 2, `modelLines=${compact.modelLines} screenRows=${sr}`);
    // гейт-лестница: стрелки включаются НА ГРАНИЦЕ — уводим панель в верх
    await page.evaluate(() => { document.getElementById('term-body').scrollTop = 0; });
    await page.waitForTimeout(200);
    const sentAtTop = await page.evaluate(() => window.__sent.filter((s) => !s.startsWith('{')).length);
    await page.mouse.move(700, 600);
    await page.mouse.wheel(0, -300); // -300px ≈ 6 строк (кап) → 6×ESC[A
    await page.waitForTimeout(500);
    const arrows = await page.evaluate(([nBefore]) => {
      const plain = window.__sent.filter((s) => !s.startsWith('{'));
      return { added: plain.slice(nBefore), scrollTop: document.getElementById('term-body').scrollTop };
    }, [sentAtTop]);
    const arrowCount = arrows.added.join('').split('\x1b[A').length - 1 + arrows.added.join('').split('\x1b[B').length - 1;
    check('Chrome: колесо у верхней границы ушло стрелками в PTY', arrowCount >= 3, `стрелок=${arrowCount} (ожидание ~6, -300px/кап 6)`);
    check('Chrome: при форварде стрелок DOM-скролл не дёргается', arrows.scrollTop === 0, `scrollTop=${arrows.scrollTop}`);

    /* ── Shift+колесо — нативный, стрелки не слать ── */
    const sentMid = await page.evaluate(() => window.__sent.filter((s) => !s.startsWith('{')).length);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, -400);
    await page.keyboard.up('Shift');
    await page.waitForTimeout(400);
    const afterShift = await page.evaluate(() => window.__sent.filter((s) => !s.startsWith('{')).length);
    check('Shift+колесо не шлёт стрелок (нативный гейт)', afterShift === sentMid, `до=${sentMid} после=${afterShift}`);

    check('Chrome: нет pageerror за пробу', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 200));

    /* ── фаза R: реплей РЕАЛЬНОГО capture qwen-ТUI в Chrome ──
     * симулирует ровно то, что видит Олег: живой ANSI-поток qwen (2J/3J/H,
     * ?2026-sync, точечные перерисовки) + колесо над панелью. */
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
          scrollTop: b.scrollTop,
          stick: window.TermUI.view.stick,
          overflow: b.scrollHeight > b.clientHeight + 4,
          counters: document.getElementById('term-counters').textContent,
        };
      });
      console.log('DIAG реплей qwen:', JSON.stringify(diagR, null, 2));
      check('реплей: модель непустая (поток собран)', diagR.modelLines > 5, `modelLines=${diagR.modelLines}`);
      check('реплей: нет пустого хвоста больше высоты панели (анти-ED2-баг)', diagR.blankTail <= Math.ceil(diagR.ch / 19) + 2, `blankTail=${diagR.blankTail} строк`);

      // колесо вверх над реплеем: скроллбэк или стрелки — но что-то должно происходить
      const sentR0 = await page2.evaluate(() => window.__sent.filter((s) => !s.startsWith('{')).length);
      await page2.mouse.move(700, 600);
      await page2.mouse.wheel(0, -600);
      await page2.waitForTimeout(500);
      const diagR2 = await page2.evaluate(([n0]) => {
        const b = document.getElementById('term-body');
        return {
          scrollTop: b.scrollTop,
          arrows: window.__sent.filter((s) => !s.startsWith('{')).slice(n0).join('').length,
        };
      }, [sentR0]);
      const didSomething = diagR2.scrollTop < diagR.scrollTop - 30 || diagR2.arrows > 0;
      check('реплей: колесо над qwen-ТUI даёт эффект (скролл ИЛИ стрелки)', didSomething, `scrollTop ${diagR.scrollTop}→${diagR2.scrollTop}, байт стрелок=${diagR2.arrows}`);

      // трассировка wheel: доходят ли события, что с ними делает гейт
      await page2.evaluate(() => {
        window.__wheelLog = [];
        window.addEventListener('wheel', (e) => {
          window.__wheelLog.push({
            deltaY: e.deltaY, deltaMode: e.deltaMode,
            prevented: e.defaultPrevented,
            target: (e.target.id || e.target.className || e.target.tagName || '?').toString().slice(0, 40),
          });
        }, { capture: true, passive: true });
      });
      await page2.mouse.move(700, 600);
      await page2.mouse.wheel(0, -400);
      await page2.waitForTimeout(600);
      const trace = await page2.evaluate(() => ({
        log: window.__wheelLog,
        stick: window.TermUI.view.stick,
        scrollTop: document.getElementById('term-body').scrollTop,
        connKind: window.TermUI.activeConn ? (window.TermUI.activeConn() || {}).kind : null,
        connAlive: window.TermUI.activeConn ? (window.TermUI.activeConn() || {}).alive : null,
      }));
      console.log('TRACE wheel:', JSON.stringify(trace, null, 2));

      // CDP: какие слушатели реально висят на #term-body
      const cdp = await page2.context().newCDPSession(page2);
      const ev = await cdp.send('Runtime.evaluate', { expression: "document.getElementById('term-body')" });
      const lst = await cdp.send('DOMDebugger.getEventListeners', { objectId: ev.result.objectId });
      console.log('CDP listeners term-body:', JSON.stringify((lst.listeners || lst).map?.((x) => ({ type: x.type, passive: x.passive, useCapture: x.useCapture })) || lst, null, 2).slice(0, 1200));

      // синтетический wheel прямо на #term-body: слушатель жив?
      const synth = await page2.evaluate(() => {
        const b = document.getElementById('term-body');
        const before = window.TermUI.view.stick;
        b.dispatchEvent(new WheelEvent('wheel', { deltaY: -250, bubbles: true, cancelable: true }));
        return { before, after: window.TermUI.view.stick, preventedWorkaround: true };
      });
      console.log('SYNTH wheel:', JSON.stringify(synth));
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
        tree: document.getElementById('tree').innerHTML.slice(0, 800),
        status: document.getElementById('server-status') ? document.getElementById('server-status').textContent : null,
        banner: document.querySelector('.error-banner') ? document.querySelector('.error-banner').textContent : null,
      }));
      console.log('DIAG дерева:', JSON.stringify(dbg, null, 2));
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
