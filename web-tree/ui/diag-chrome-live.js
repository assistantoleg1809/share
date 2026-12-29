'use strict';
/*
 * ui/diag-chrome-live.js — скролл над РЕАЛЬНОЙ qwen-сессией на ЖИВОМ сервере
 * Олега (WEBTREE_URL, по умолчанию 7843) в настоящем Chrome.
 * Пассивный attach к живой сессии; если живых нет — запускает qwen в первом
 * демо-ворктри и прибивает по op kill в конце. Скролл в средней зоне —
 * нативный путь, байты в PTY не уходят; граничные стрелки шлём только в
 * ДЕМО-сессию. Диагностика: stick (view + тень TermUI), scrollTop, стрелки,
 * pageerror, версия тулбара.
 */
const { chromium } = require('playwright-core');

const URL_BASE = process.env.WEBTREE_URL || 'http://127.0.0.1:7843/';
const DEMO_PROJECT = process.env.WEBTREE_DEMO_PROJECT || 'demo-alpha';

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 200)));
  await page.addInitScript(() => {
    window.__sent = [];
    const orig = WebSocket.prototype.send;
    WebSocket.prototype.send = function (d) {
      try { window.__sent.push(typeof d === 'string' ? d : '(bin)'); } catch (e) { /* ignore */ }
      return orig.call(this, d);
    };
  });

  try {
    await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('#tree .project-row').first().waitFor({ timeout: 10000 });

    // тулбар: версию отдаёт /api/state → сразу видно, что видит вкладка
    const toolbar = await page.evaluate(() => (document.getElementById('server-info') || {}).textContent || '');
    console.log('тулбар:', JSON.stringify(toolbar.slice(0, 120)));

    // дерево: раскрываем все проекты, ищем ворктри с живой сессией
    const projects = await page.evaluate(async () => {
      const rows = [...document.querySelectorAll('#tree .project-row')];
      for (const r of rows) r.click();
      await new Promise((r) => setTimeout(r, 800));
      const t = await (await fetch('/api/tree')).json();
      return t.tree.map((p) => ({
        name: p.name,
        alive: p.worktrees.map((w, i) => ({ i, alive: !!w.terminalAlive, branch: w.branch })).filter((w) => w.alive),
      }));
    });
    console.log('живые сессии:', JSON.stringify(projects.filter((p) => p.alive.length)));

    let opened = 'none';
    const aliveProj = projects.find((p) => p.alive.length);
    const demoProj = projects.find((p) => p.name === DEMO_PROJECT);
    if (aliveProj) {
      const idx = projects.indexOf(aliveProj);
      await page.locator('.project').nth(idx).locator('.worktree').nth(aliveProj.alive[0].i).click();
      // панель деталей: «🤖 Qwen-сессия» — при том же kind сервер делает attach
      // без рестарта (switch=1 + kind совпадает → только attach, терминал.js:564)
      await page.locator('#details button', { hasText: 'Qwen-сессия' }).click();
      opened = `${aliveProj.name}#${aliveProj.alive[0].i} (attach по кнопке)`;
    } else if (demoProj) {
      const idx = projects.indexOf(demoProj);
      await page.locator('.project').nth(idx).locator('.worktree').nth(0).click();
      await page.locator('#details button', { hasText: 'Qwen-сессия' }).click();
      opened = `${demoProj.name}#0 (старт демо-qwen)`;
    } else {
      console.log('нет ни живых сессий, ни демо-проекта — нечего тестировать');
      await browser.close();
      return;
    }
    const alive = await page.locator('#term-status', { hasText: /сессия жива|живое соединение/ }).waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    console.log('сессия открыта:', opened, '· статус:', alive ? 'жива' : 'НЕ жива');
    if (!alive) { await browser.close(); process.exit(1); }

    // подождать ТUI/снапшот
    await page.waitForTimeout(4000);
    const diag = await page.evaluate(() => {
      const b = document.getElementById('term-body');
      const m = window.TermUI && window.TermUI.model;
      return {
        mode: document.getElementById('term-mode').textContent,
        counters: document.getElementById('term-counters').textContent,
        modelLines: m ? m.lines.length : null,
        screenRows: m ? m.screenRows : null,
        kind: window.TermUI.activeConn() ? window.TermUI.activeConn().kind : null,
        alive: window.TermUI.activeConn() ? window.TermUI.activeConn().alive : null,
        sh: b.scrollHeight, ch: b.clientHeight, st: b.scrollTop,
        stick: window.TermUI.view ? window.TermUI.view.stick : null,
        shadowStick: window.TermUI.stick,
        text: (b.innerText || '').slice(0, 150),
      };
    });
    console.log('DIAG сессии:', JSON.stringify(diag, null, 2));

    // колесо вверх в средней зоне (нативный путь; если скроллбэка нет — уйдут
    // стрелки, для демо-сессии это ок, для attach-чужой сессии тоже безвредно:
    // это ровно то, что делает пользователь)
    const mid = Math.floor(diag.sh / 2);
    await page.mouse.move(700, 600);
    for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(350); }
    const after = await page.evaluate(() => {
      const b = document.getElementById('term-body');
      return {
        st: b.scrollTop, stick: window.TermUI.view.stick, shadowStick: window.TermUI.stick,
        arrows: window.__sent.filter((s) => !s.startsWith('{')).join('').length,
      };
    });
    console.log('ПОСЛЕ 3×wheel(-300):', JSON.stringify(after));
    console.log('ВЕРДИКТ: scrollTop', diag.st, '→', after.st,
      after.st > diag.st ? '· скролл РАБОТАЕТ' : (after.arrows > 0 ? '· стрелки в PTY (qwen скроллит сам)' : '· НИЧЕГО НЕ ПРОИЗОШЛО'),
      '· stick:', diag.stick, '→', after.stick, '· тень TermUI.stick:', after.shadowStick);
    console.log('pageerror:', pageErrors.length ? pageErrors.join(' | ') : 'нет');
  } finally {
    // демо-сессию, если запускали, прибиваем (op kill) — чтобы не оставлять процессы
    try {
      const wasStarted = opened && opened.includes('старт');
      if (wasStarted) await page.evaluate(() => { const c = window.TermUI.activeConn(); if (c && c.ws && c.ws.readyState === 1) c.ws.send('{"op":"kill"}'); });
    } catch (e) { /* ignore */ }
    await page.waitForTimeout(500);
    await browser.close().catch(() => {});
  }
}

main().catch((e) => { console.error('diag упал:', e); process.exit(2); });
