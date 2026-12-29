'use strict';
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn } = require('child_process');
const { webkit } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const DEMO = path.join(ROOT, '..', '.qwen', 'tmp', 'web-tree-demo');

async function main() {
  const port = 7843 + Math.floor(Math.random() * 100);
  const cfgPath = path.join(os.tmpdir(), `webtree-diag2-${Date.now()}.json`);
  fs.writeFileSync(cfgPath, JSON.stringify({
    host: '127.0.0.1', port,
    projects: [{ name: 'demo-alpha', path: path.join(DEMO, 'demo-alpha') }],
    editors: { zed: { cli: 'zed', apps: ['Zed'] } },
    shell: 'bash',
    qwen: 'bash',
  }, null, 2));
  const server = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--config', cfgPath], { stdio: ['ignore', 'pipe', 'pipe'] });
  const browser = await webkit.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message));
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
  await page.locator('#tree .project-row').first().waitFor({ timeout: 10000 });
  await page.locator('#tree .project-row').first().click();
  await page.locator('#tree .worktree').first().click();
  await page.locator('#details button', { hasText: 'Qwen-сессия' }).click();
  await page.locator('#term-status', { hasText: 'сессия жива' }).waitFor({ timeout: 10000 });
  await page.locator('#term-body').click();
  await page.keyboard.type('for i in $(seq 1 120); do echo "LINE-$i long text"; done\r');
  await page.waitForTimeout(2000);
  const info = await page.evaluate(() => {
    const b = document.getElementById('term-body');
    const panel = document.getElementById('term-panel');
    const cs = getComputedStyle(b);
    const pcs = getComputedStyle(panel);
    return {
      parent: b.parentElement && b.parentElement.id,
      sh: b.scrollHeight, ch: b.clientHeight, scrollTop: b.scrollTop,
      termBody: { minHeight: cs.minHeight, flex: cs.flex, overflowY: cs.overflowY, display: cs.display },
      panel: { height: pcs.height, display: pcs.display, flexDirection: pcs.flexDirection, overflow: pcs.overflow, resize: pcs.resize },
      sizerMinHeight: getComputedStyle(document.getElementById('term-sizer')).minHeight,
      cssApplied: cs.minHeight === '0px',
    };
  });
  console.log(JSON.stringify(info, null, 2));
  await browser.close();
  server.kill('SIGTERM');
}
main().catch((e) => { console.error('diag упал:', e.message); process.exit(2); });
