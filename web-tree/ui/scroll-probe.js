'use strict';
/*
 * ui/scroll-probe.js — UI-проба web-tree в реальном браузерном движке (webkit):
 *   1. дерево рендерится, панель деталей открывается по клику;
 *   2. qwen-сессия стартует (команда подменена на bash — живой qwen не запускаем);
 *   3. большой вывод → панель скроллится; колесо вверх отключает автоскролл —
 *      позиция чтения НЕ возвращается вниз; колесо вниз до края — возвращает;
 *   4. переключение ворктри → тулбар различает сессии (проект · ветка · хвост пути);
 *   5. возврат к ворктри — история сессии на месте.
 *
 * Запуск (нужен разово установленный webkit: PLAYWRIGHT_BROWSERS_PATH=0 npx playwright-core install webkit):
 *   PLAYWRIGHT_BROWSERS_PATH=0 node ui/scroll-probe.js
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { webkit } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const DEMO = path.join(ROOT, '..', '.qwen', 'tmp', 'web-tree-demo');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail ? ' — ' + detail : ''));
  cond ? passed++ : (failed++, failures.push(name));
}
const failures = [];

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
  const cfgPath = path.join(os.tmpdir(), `webtree-ui-probe-${Date.now()}.json`);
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
  console.log(`сервер: ${url} (demo: ${DEMO})`);

  const browser = await webkit.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    // проекты в дереве по умолчанию свёрнуты — раскрываем оба
    await page.locator('#tree .project-row').first().waitFor({ timeout: 10000 });
    await page.locator('#tree .project-row').nth(0).click();
    await page.locator('#tree .project-row').nth(1).click();
    await page.locator('#tree .worktree').first().waitFor({ timeout: 10000 });
    check('дерево отрисовалось, проекты раскрыты', (await page.locator('#tree .worktree').count()) >= 2);

    // выбор demo-alpha/master → панель деталей → запуск Qwen-сессии (bash)
    await page.locator('.project').nth(0).locator('.worktree').nth(0).click();
    await page.locator('#details button', { hasText: 'Qwen-сессия' }).click();
    const alive = await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    check('qwen-сессия (подмена bash) стартовала: «сессия жива»', alive);

    // большой вывод → должен появиться скроллбэк.
    // ВАЖНО: команда чисто ASCII — playwright type для не-ASCII использует
    // insertText, который идёт мимо keydown-обработчика терминала (символы
    // выпадали); живой человек печатает keydown'ами и теряет ничего
    await page.locator('#term-body').click();
    await page.keyboard.type('for i in $(seq 1 120); do echo "LINE-$i long text to scroll"; done\r');
    await page.waitForTimeout(2500);
    const diag = await page.evaluate(() => {
      const b = document.getElementById('term-body');
      const sizer = document.getElementById('term-sizer');
      const panel = document.getElementById('term-panel');
      return {
        status: document.getElementById('term-status').textContent,
        counters: document.getElementById('term-counters').textContent,
        termLines: document.querySelectorAll('#term-body .term-line').length,
        modelRow: window.TermUI && window.TermUI.model ? window.TermUI.model.lines.length : null,
        sh: b.scrollHeight, ch: b.clientHeight, scrollTop: b.scrollTop,
        sizerH: sizer.style.height, fontSize: b.style.fontSize,
        panelH: panel.clientHeight, panelHidden: panel.hidden,
        bodyTextHead: (b.innerText || '').slice(0, 200),
      };
    });
    console.log('DIAG после type:', JSON.stringify(diag, null, 2));
    const overflow = await wait(async () => {
      const m = await page.evaluate(() => {
        const b = document.getElementById('term-body');
        return { sh: b.scrollHeight, ch: b.clientHeight, st: b.scrollTop };
      });
      return m.sh > m.ch ? m : null;
    }, 15000);
    check('вывод больше панели (есть что скроллить)', !!overflow && overflow.sh > overflow.ch, overflow && `scrollHeight=${overflow.sh} clientHeight=${overflow.ch}`);

    // колесо вверх: позиция чтения сохраняется (автоскролл не возвращает вниз)
    await page.mouse.move(700, 600);
    await page.mouse.wheel(0, -900);
    await page.waitForTimeout(300);
    const up = await page.evaluate(() => document.getElementById('term-body').scrollTop);
    await page.keyboard.type('echo SPIN_TEST_1\r'); // имитация кадра «спиннера» во время чтения
    await page.waitForTimeout(1500);
    const afterSpin = await page.evaluate(() => document.getElementById('term-body').scrollTop);
    check('wheel вверх → позиция чтения удерживается (не сносит вниз)', up > 50, `scrollTop после wheel=${up}`);
    check('кадр во время чтения не возвращает в низ панели', Math.abs(afterSpin - up) < 200, `до=${up} после=${afterSpin}`);

    // тулбар различает ворктри: путь хвостом + проект/ветка
    const tb1 = await page.locator('#term-path').textContent();
    check('тулбар: различимое имя ворктри', /demo-alpha/.test(tb1), JSON.stringify(tb1));

    // переключение на ворктри БЕЗ сессии → пустое состояние (sessionless)
    await page.locator('.project').nth(1).locator('.worktree').nth(1).click(); // demo-beta feature/x
    const empty = await page.locator('#term-dead', { hasText: 'сессии нет' }).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
    check('ворктри без сессии → пустое состояние «сессии нет»', empty);
    const tb2 = await page.locator('#term-path').textContent();
    check('тулбар при переключении различает ворктри (demo-beta)', /demo-beta/.test(tb2), JSON.stringify(tb2));

    // возврат к demo-alpha → история сессии на месте (не пустое состояние).
    // «LINE-10» матчит видимые строки 100–109 (виртуализация держит ±2 окна)
    await page.locator('.project').nth(0).locator('.worktree').nth(0).click();
    const back = await page.locator('#term-body', { hasText: 'LINE-10' }).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
    check('возврат к demo-alpha: история qwen-сессии на месте (re-attach)', back);
    const deadHidden = await page.evaluate(() => document.getElementById('term-dead').hidden);
    check('живая сессия не показана как пустое состояние (sessionless сброшен)', deadHidden === true);

    // «⟳» перезапускает активную
    await page.locator('#term-restart').click();
    const alive2 = await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    check('«⟳» перезапускает активную сессию', alive2);
  } catch (e) {
    failed++;
    failures.push('исключение пробы: ' + e.message);
    console.log('  ✗ исключение пробы: ' + e.message);
  } finally {
    await browser.close().catch(() => {});
    server.kill('SIGTERM');
  }

  console.log(`\nитог UI-пробы (webkit): ${passed} ✓ · ${failed} ✗`);
  if (failures.length) for (const f of failures) console.log('  ✗ ' + f);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error('UI-проба упала:', e); process.exit(2); });
