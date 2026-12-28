'use strict';
/*
 * Обёртки над git: только execFile с массивом аргументов (никакой shell-интерполяции
 * путей и имён веток), таймауты, человекочитаемый текст ошибок.
 *
 * Статусы ворктри берём одной командой `git status --porcelain=v2 --branch`:
 * она же даёт ветку, upstream, ahead/behind (строка «# branch.ab +N -M») и dirty
 * (любая строка не на «#») — то же самое, что status --porcelain + два вызова
 * rev-list, но одним вызовом на ворктри и без гонок между ними.
 *
 * GIT_OPTIONAL_LOCKS=0 — не захватывать index.lock: в ворктри параллельно
 * живут агент-сессии, не мешаем им.
 */

const { execFile } = require('child_process');

const GIT_TIMEOUT_MS = 5000;

function git(args, opts = {}) {
  return new Promise((resolve) => {
    execFile('git', args, {
      cwd: opts.cwd,
      timeout: opts.timeout != null ? opts.timeout : GIT_TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    }, (err, stdout, stderr) => {
      resolve({ ok: !err, err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function gitErrorText(r) {
  if (r.err && r.err.killed) return 'превышен таймаут git-команды';
  let t = (r.stderr || r.stdout || (r.err && r.err.message) || 'ошибка git');
  // у git прогресс («Preparing worktree…») и fatal идут вперемешку — человеку важнее fatal
  const lines = String(t).split('\n').map((s) => s.trim()).filter(Boolean);
  const fatal = lines.filter((s) => /^(fatal|error):/i.test(s));
  return (fatal.length ? fatal : lines).slice(0, 8).join('\n') || 'ошибка git';
}

/** `git worktree list --porcelain` → [{path, head, branch, detached, bare, isMain}]. */
async function listWorktrees(projectPath) {
  const r = await git(['worktree', 'list', '--porcelain'], { cwd: projectPath });
  if (!r.ok) return { ok: false, error: gitErrorText(r) };
  const out = [];
  let cur = null;
  for (const line of r.stdout.split('\n')) {
    if (line.startsWith('worktree ')) {
      cur = { path: line.slice('worktree '.length).trim(), head: null, branch: null, detached: false, bare: false, isMain: out.length === 0 };
      out.push(cur);
    } else if (cur && line.startsWith('HEAD ')) cur.head = line.slice(5).trim();
    else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).trim().replace(/^refs\/heads\//, '');
    else if (cur && line === 'bare') cur.bare = true;
    else if (cur && line === 'detached') cur.detached = true;
  }
  return { ok: true, worktrees: out };
}

/** Один вызов на ворктри: ветка, upstream, ahead/behind, dirty. */
async function statusSummary(wtPath) {
  const r = await git(['status', '--porcelain=v2', '--branch'], { cwd: wtPath, timeout: 8000 });
  if (!r.ok) return { ok: false, error: gitErrorText(r) };
  const res = { branch: null, upstream: null, ahead: null, behind: null, dirty: false };
  for (const line of r.stdout.split('\n')) {
    if (!line) continue;
    if (line.startsWith('#')) { // заголовки: branch.oid/branch.head/branch.upstream/branch.ab
      if (line.startsWith('# branch.head ')) res.branch = line.slice('# branch.head '.length).trim();
      else if (line.startsWith('# branch.upstream ')) res.upstream = line.slice('# branch.upstream '.length).trim();
      else if (line.startsWith('# branch.ab ')) {
        const m = /\+(\d+)\s+-(\d+)/.exec(line);
        if (m) { res.ahead = parseInt(m[1], 10); res.behind = parseInt(m[2], 10); }
      }
    } else res.dirty = true; // 1/2/? — изменённые/переименованные/untracked
  }
  if (res.branch === '(detached)') res.branch = null;
  return { ok: true, ...res };
}

/** Локальные ветки (для формы «создать ворктри»). */
async function localBranches(projectPath) {
  const r = await git(['for-each-ref', '--format=%(refname:short)', 'refs/heads'], { cwd: projectPath });
  if (!r.ok) return { ok: false, error: gitErrorText(r) };
  return { ok: true, branches: r.stdout.split('\n').map((s) => s.trim()).filter(Boolean) };
}

/** Валидация имени ветки самим git. */
async function checkBranchName(name) {
  const r = await git(['check-ref-format', '--branch', String(name)]);
  return r.ok ? { ok: true } : { ok: false, error: gitErrorText(r) };
}

/** `git worktree add <path> -b <branch> [<base>]`. */
async function addWorktree(projectPath, wtPath, branch, base) {
  const args = ['worktree', 'add', '-b', branch, wtPath];
  if (base) args.push(base);
  const r = await git(args, { cwd: projectPath, timeout: 60000 });
  if (!r.ok) return { ok: false, error: gitErrorText(r) };
  return { ok: true };
}

/** `git worktree remove <path>` (без --force: dirty-ворктри git сам откажется удалять). */
async function removeWorktree(projectPath, wtPath) {
  const r = await git(['worktree', 'remove', wtPath], { cwd: projectPath, timeout: 60000 });
  if (!r.ok) return { ok: false, error: gitErrorText(r) };
  await git(['worktree', 'prune'], { cwd: projectPath, timeout: 10000 });
  return { ok: true };
}

module.exports = { git, gitErrorText, listWorktrees, statusSummary, localBranches, checkBranchName, addWorktree, removeWorktree };
