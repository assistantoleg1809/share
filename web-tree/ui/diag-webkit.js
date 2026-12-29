'use strict';
/*
 * diag-webkit.js — диагностика страницы в реальном браузерном движке (webkit ≈ Safari):
 * ловит pageerror/console.error/requestfailed и выводит состояние дерева/панели.
 * По умолчанию подключается к УЖЕ ЗАПУЩЕННОМУ серверу, свой не спавнит:
 *   PLAYWRIGHT_BROWSERS_PATH=0 node ui/diag-webkit.js
 *   WEBTREE_URL=http://127.0.0.1:7843 PLAYWRIGHT_BROWSERS_PATH=0 node ui/diag-webkit.js
 */
const { webkit } = require('playwright-core');

const URL_BASE = process.env.WEBTREE_URL || 'http://127.0.0.1:7843/';

async function main() {
  const browser = await webkit.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message, '\n  ', (e.stack || '').split('\n').slice(1, 4).join('\n   ')));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text().slice(0, 400)); });
  page.on('requestfailed', (r) => console.log('REQFAIL:', r.url(), (r.failure() || {}).errorText));
  await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => ({
    title: document.title,
    treeChildren: document.getElementById('tree').children.length,
    treeText: (document.getElementById('tree').textContent || '').slice(0, 200),
    conn: (document.getElementById('conn-badge') || {}).textContent,
    detailsHead: (document.getElementById('details').textContent || '').slice(0, 120),
    workareaClass: document.getElementById('workarea') ? document.getElementById('workarea').className : '(нет workarea)',
    splitters: document.querySelectorAll('.splitter').length,
    hasTermUI: typeof window.TermUI,
    hasApp: typeof window.App,
    hasLayout: typeof window.Layout,
    stateProjects: window.App && window.App.state ? (window.App.state.projects || []).length : 'no-state',
    treeLen: window.App ? window.App.tree.length : null,
  }));
  console.log('INFO:', JSON.stringify(info, null, 2));
  await browser.close();
}
main().catch((e) => { console.error('diag упал:', e.message); process.exit(2); });
