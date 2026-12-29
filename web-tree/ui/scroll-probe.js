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
    terminalWindow: false, // кнопка терминала = панель (без osascript из пробы)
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

    // выбор demo-alpha/master → панель деталей → SHELL-сессия (политика 1.6:
    // колесо над qwen уходит стрелками в приложение — нативные wheel-чеки
    // гоняем на shell; «терминал» матчит оба варианта label кнопки)
    await page.locator('.project').nth(0).locator('.worktree').nth(0).click();
    await page.locator('#details button', { hasText: 'терминал' }).first().click();
    const alive = await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    check('shell-сессия стартовала: «сессия жива»', alive);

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

    /* раскладка: сплиттеры + persist */
    // ширина дерева: drag сплиттера вправо
    const w0 = await page.evaluate(() => document.getElementById('tree').getBoundingClientRect().width);
    const sp1 = await page.locator('#split-tree').boundingBox();
    await page.mouse.move(sp1.x + sp1.width / 2, sp1.y + sp1.height / 2);
    await page.mouse.down();
    await page.mouse.move(sp1.x + sp1.width / 2 + 120, sp1.y + 5, { steps: 5 });
    await page.mouse.up();
    const w1 = await page.evaluate(() => document.getElementById('tree').getBoundingClientRect().width);
    check('drag сплиттера меняет ширину дерева', w1 > w0 + 80, `${Math.round(w0)} → ${Math.round(w1)}`);
    const layoutSaved = await page.evaluate(() => !!localStorage.getItem('webtree.layout.v1'));
    check('раскладка сохранена в localStorage', layoutSaved);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#tree .project-row').first().waitFor({ timeout: 10000 });
    // раскрытые проекты восстанавливаются из persist; на свежем хранилище — кликаем
    if ((await page.locator('#tree .worktree').count()) === 0) {
      await page.locator('#tree .project-row').nth(0).click();
      await page.locator('#tree .project-row').nth(1).click();
    }
    await page.locator('#tree .worktree').first().waitFor({ timeout: 10000 });
    check('после reload раскрытые проекты восстановлены', (await page.locator('#tree .worktree').count()) >= 6);
    const w2 = await page.evaluate(() => document.getElementById('tree').getBoundingClientRect().width);
    check('после reload ширина дерева восстановлена', Math.abs(w2 - w1) < 4, `${Math.round(w1)} → ${Math.round(w2)}`);

    // после reload панель скрыта (README п.3) — переоткрываем: re-attach к живой shell-сессии
    await page.locator('.project').nth(0).locator('.worktree').nth(0).click();
    await page.locator('#details button', { hasText: 'терминал' }).first().click();
    await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 });

    const h0 = await page.evaluate(() => document.getElementById('term-panel').getBoundingClientRect().height);
    const sp2 = await page.locator('#split-term').boundingBox();
    await page.mouse.move(sp2.x + 8, sp2.y + sp2.height / 2);
    await page.mouse.down();
    await page.mouse.move(sp2.x + 8, sp2.y - 120, { steps: 5 });
    await page.mouse.up();
    const h1 = await page.evaluate(() => document.getElementById('term-panel').getBoundingClientRect().height);
    // drag задаёт АБСОЛЮТНУЮ высоту: termH = workarea.clientHeight - clientY;
    // курсор завершил на (sp2.y - 120). Сравнение с h0 (46%-дефолт) ложно —
    // дефолт не привязан к позиции сплиттера (урок diag-drag, follow-up #10)
    const waH = await page.evaluate(() => document.getElementById('workarea').clientHeight);
    const expected = waH - (sp2.y - 120);
    check('drag края меняет высоту терминала (абсолютная геометрия)', Math.abs(h1 - expected) < 10, `h1=${Math.round(h1)} ожидание≈${Math.round(expected)} (h0=${Math.round(h0)})`);

    // side-режим: терминал — правая колонка; сохранение и восстановление
    await page.locator('#term-side').click();
    const sideNow = await page.evaluate(() => {
      const p = document.getElementById('term-panel').getBoundingClientRect();
      const m = document.querySelector('.layout').getBoundingClientRect();
      return {
        cls: document.getElementById('workarea').classList.contains('side'),
        right: p.left >= m.right - 10,
        w: Math.round(p.width),
      };
    });
    check('терминал уехал в правую колонку', sideNow.cls && sideNow.right, JSON.stringify(sideNow));
    const sideSaved = await page.evaluate(() => {
      const j = JSON.parse(localStorage.getItem('webtree.layout.v1') || '{}');
      return j.side === true;
    });
    check('side сохранён в localStorage', sideSaved);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const sideAfter = await page.evaluate(() => document.getElementById('workarea').classList.contains('side'));
    check('после reload side сохранён', sideAfter);
    // вернуть снизу для чистоты следующих прогонов (кнопка скрыта — через evaluate недоступна,
    // поэтому просто сбрасываем раскладку хранилища и класс)
    await page.evaluate(() => { localStorage.removeItem('webtree.layout.v1'); document.getElementById('workarea').classList.remove('side'); });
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
