'use strict';
// Проверка: что отдаёт сервер 7843 vs что на диске (диагноз «старая страница из кэша Safari»)
const http = require('http');
const fs = require('fs');

const DISK = '/Users/oleg/projects/share/web-tree/public/index.html';

function get(p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: 7843, path: p }, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b }));
    }).on('error', reject);
  });
}

(async () => {
  const disk = fs.readFileSync(DISK, 'utf8');
  const markers = ['id="workarea"', 'split-tree', 'split-term', 'term-side', 'class="term-body"'];
  console.log('== на диске (v4):');
  for (const m of markers) console.log(`  ${m}: ${disk.includes(m)}`);

  const idx = await get('/');
  console.log('== GET / (сервер 7843): status', idx.status);
  console.log('  ETag:', idx.headers.etag, '· Cache-Control:', idx.headers['cache-control']);
  for (const m of markers) console.log(`  ${m}: ${idx.body.includes(m)}`);

  const appjs = await get('/app.js');
  console.log('== GET /app.js: status', appjs.status, '· ETag:', appjs.headers.etag);
  console.log('  CLIENT_VERSION:', /CLIENT_VERSION = '([^']+)'/.exec(appjs.body)?.[1]);
  const cv = /CLIENT_VERSION = '([^']+)'/.exec(fs.readFileSync('/Users/oleg/projects/share/web-tree/public/app.js', 'utf8'));
  console.log('  на диске:', cv && cv[1]);
})().catch((e) => { console.error('ПРОВЕРКА УПАЛА:', e.message); process.exit(2); });
