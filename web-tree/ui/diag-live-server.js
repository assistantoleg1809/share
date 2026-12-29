'use strict';
/* diag-live-server.js — что реально отдаёт ЖИВОЙ сервер Олега на 7843:
 * версия процесса, маркеры фиксов в отдаваемых файлах, кэш-заголовки.
 * Только чтение, никаких сессий не трогает. */
const http = require('http');

function get(path) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: 7843, path, timeout: 4000 }, (r) => {
      let d = '';
      r.on('data', (c) => { d += c; });
      r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: d }));
    });
    req.on('timeout', () => { req.destroy(); resolve({ error: 'timeout' }); });
    req.on('error', (e) => resolve({ error: e.message }));
  });
}

(async () => {
  const st = await get('/api/state');
  if (st.error) { console.log('сервер 7843 недоступен:', st.error); process.exit(0); }
  let version = null;
  try { version = JSON.parse(st.body).version; } catch (e) { /* ignore */ }
  console.log('1. /api/state: HTTP', st.status, '· версия ПРОЦЕССА =', version, version === '1.5.0' ? '(свежий, рестарт был)' : '(СТАРЫЙ ПРОЦЕСС — рестарта не было)');

  const tr = await get('/api/tree');
  console.log('2. /api/tree: поле version =', /"version":"/.test(tr.body || '') ? 'есть (сервер 1.5.0-код)' : 'НЕТ (старый server.js в процессе)');

  const tm = await get('/term-model.js');
  console.log('3. /term-model.js: wheelToBytes static =', /TermModel\.wheelToBytes = wheelToBytes/.test(tm.body || '') ? 'есть' : 'НЕТ',
    '· ED3 =', /_ed3/.test(tm.body || '') ? 'есть' : 'НЕТ',
    '· etag =', tm.headers && tm.headers.etag ? tm.headers.etag.slice(0, 12) : 'нет',
    '· Cache-Control =', tm.headers && tm.headers['cache-control']);

  const tj = await get('/term.js');
  console.log('4. /term.js: view.stick-гейт =', /const view = this\.view;/.test(tj.body || '') ? 'есть' : 'НЕТ',
    '· altScreen-ступень =', /model\.altScreen/.test(tj.body || '') ? 'есть' : 'НЕТ');

  const app = await get('/app.js');
  const cv = /CLIENT_VERSION = '([^']+)'/.exec(app.body || '');
  console.log('5. /app.js: CLIENT_VERSION =', cv ? cv[1] : 'нет', '· _handleServerVersion =', /_handleServerVersion/.test(app.body || '') ? 'есть' : 'НЕТ');

  const idx = await get('/');
  console.log('6. / : Cache-Control =', idx.headers && idx.headers['cache-control'], '· etag =', idx.headers && idx.headers.etag ? 'есть' : 'нет');
})();
