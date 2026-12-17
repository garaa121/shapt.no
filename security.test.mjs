import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, owner, password } from './fixture.mjs';

test('public homepage and booking assets remain available', async () => {
  const { fetch } = fixture();
  const home = await (await fetch('/')).text();
  assert.match(home, /id="booking"/);
  assert.match(home, /href="\/admin"/);
  assert.doesNotMatch(home, /shapt-jobs|id="task"/);
  for (const path of ['/style.css', '/app.js', '/icon.svg', '/index.html'])
    assert.equal((await fetch(path)).status, 200);
});

test('all admin entry points require Sites sign-in and never send the private template', async () => {
  const { fetch, login, db } = fixture();
  for (const path of ['/admin.html', '/admin', '/admin/', '/admin/index.html', '/admin.html?from=link']) {
    const r = await fetch(path);
    assert.match(r.headers.get('cache-control'), /no-store/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    const gate = await r.text();
    assert.match(gate, /signin-with-chatgpt/);
    assert.doesNotMatch(gate, /Nytt oppdrag|id="task"|shapt-jobs|id="password"/);
  }
  for (const path of [
    '/assets/admin.html',
    '/dist/admin.html',
    '/server/index.js',
    '/.openai/hosting.json',
    '/admin.js',
    '/admin/unlock',
  ]) {
    assert.ok((await fetch(path)).status >= 400);
  }
  for (const user of [
    {},
    { ...owner, 'oai-authenticated-user-email': 'other@example.org' },
    { 'oai-authenticated-user-email': 'owner@example.org' },
    { 'oai-authenticated-user-id': 'user-1' },
  ]) {
    assert.equal((await login('create', password, user)).status, 403);
    assert.equal((await login('unlock', password, user)).status, 403);
    assert.equal((await fetch('/admin.js', { headers: user })).status, 403);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM shapt_admin').get().n, 0);
});

test('first access requires explicit owner setup and pins the Sites user id', async () => {
  const { fetch, login, db } = fixture();
  const before = await (await fetch('/admin', { headers: owner })).text();
  assert.match(before, /Lag adminpassord/);
  assert.doesNotMatch(before, /id="task"/);
  assert.equal((await login('unlock')).status, 409);
  assert.equal((await login('create', 'kort')).status, 400);
  assert.equal((await login('create', ' '.repeat(15))).status, 400);
  const created = await login('create');
  assert.equal(created.status, 200);
  assert.match(created.headers.get('cache-control'), /no-store/);
  const { key, view } = await created.json();
  assert.match(view, /id="task"/);
  assert.equal(key.length, 64);
  const stored = JSON.stringify(db.prepare('SELECT * FROM shapt_admin').get());
  assert.ok(!stored.includes(password) && !stored.includes(key));
  const after = await (await fetch('/admin.html', { headers: owner })).text();
  assert.match(after, /current-password/);
  assert.doesNotMatch(after, /id="task"|Lag adminpassord/);
  assert.equal((await login('create', crypto.randomUUID())).status, 409);
  assert.equal(
    (await login('unlock', password, { ...owner, 'oai-authenticated-user-id': 'user-2' })).status,
    403,
  );
  const bad = await login('unlock', crypto.randomUUID());
  assert.equal(bad.status, 401);
  assert.ok(!(await bad.text()).includes(key));
  const opened = await login('unlock');
  assert.equal(opened.status, 200);
  assert.equal((await opened.json()).key, key);
});

test('origin, method and input checks prevent cross-site setup or malformed requests', async () => {
  const { login, fetch } = fixture();
  assert.equal((await login('create', password, owner, { origin: 'https://other.example' })).status, 403);
  assert.equal((await login('create', password, owner, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await login('create', password, owner, { 'content-type': 'text/plain' })).status, 400);
  assert.equal((await login('create', 'A'.repeat(8192))).status, 400);
  assert.equal((await fetch('/admin/unlock', { headers: owner })).status, 405);
  assert.equal((await fetch('/admin', { method: 'POST', headers: owner })).status, 405);
});

test('five failed attempts lock out the next request, expiry restores access', async () => {
  const { login, db } = fixture();
  await login('create');
  const attempts = await Promise.all(Array.from({ length: 6 }, () => login('unlock', crypto.randomUUID())));
  assert.deepEqual(attempts.map((r) => r.status).sort(), [401, 401, 401, 401, 401, 429]);
  assert.equal((await login('unlock')).status, 429);
  db.exec('UPDATE shapt_admin SET window_start = window_start - 901000');
  assert.equal((await login('unlock')).status, 200);
  assert.equal(db.prepare('SELECT attempts FROM shapt_admin').get().attempts, 0);
});

test('one concurrent registration wins, missing server settings fail closed', async () => {
  const { env, login, fetch } = fixture();
  const results = await Promise.all([login('create'), login('create', crypto.randomUUID())]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  delete env.SHAPT_SECRET;
  assert.equal((await login('unlock')).status, 503);
  delete env.SHAPT_OWNER_EMAIL;
  assert.equal((await login('create')).status, 403);
  assert.equal((await fetch('/')).status, 200);
});
