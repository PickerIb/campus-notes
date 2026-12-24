'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const ARCHIVE_PATH = process.env.ARCHIVE_PATH || '';
const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

async function login(username, password) {
  const res = await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password }),
    redirect: 'manual',
  });
  return { status: res.status, setCookie: res.headers.get('set-cookie') };
}
const cookiePair = (setCookie) => setCookie.split(';')[0];
const cookieValue = (setCookie) => decodeURIComponent(cookiePair(setCookie).split('=').slice(1).join('='));
async function cookieFor(username, password) {
  const r = await login(username, password);
  assert.ok(r.setCookie, `no session cookie was issued for ${username}`);
  return cookiePair(r.setCookie);
}

// --- Authentication ---
test('valid credentials return a JWT session cookie', async () => {
  const r = await login('admin', 'admin123');
  assert.ok(r.status < 400, `login failed with HTTP ${r.status}`);
  assert.ok(r.setCookie, 'no Set-Cookie header on a successful login');
  assert.match(cookieValue(r.setCookie), JWT_SHAPE, 'the session cookie is not a JWT');
});
test('a wrong password is rejected and no JWT is issued', async () => {
  const r = await login('admin', 'definitely-wrong');
  const value = r.setCookie ? cookieValue(r.setCookie) : '';
  assert.doesNotMatch(value, JWT_SHAPE, 'a JWT was issued for a wrong password');
});

// --- Content delivery ---
test('a signed-in user can read the notes page', async () => {
  const cookie = await cookieFor('mutesi', 'lab-week-3');
  const res = await fetch(`${BASE}/`, { headers: { cookie } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/html/);
});
test('a signed-in user can post a note and then read it back', async () => {
  const cookie = await cookieFor('mutesi', 'lab-week-3');
  const title = `CI note ${Date.now()}`;
  const post = await fetch(`${BASE}/notes`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ title, body: 'posted by the integration test' }),
    redirect: 'manual',
  });
  assert.ok(post.status < 400, `posting a note failed with HTTP ${post.status}`);
  const page = await (await fetch(`${BASE}/`, { headers: { cookie } })).text();
  assert.ok(page.includes(title), 'the new note does not appear on the notes page');
});
async function archivePath(cookie) {
  if (ARCHIVE_PATH) return ARCHIVE_PATH;
  const html = await (await fetch(`${BASE}/`, { headers: { cookie } })).text();
  const m = html.match(/href="([^"]*(?:download|archive|files?)[^"]*)"/i);
  return m ? m[1].replace(/&amp;/g, '&') : null;
}
test('a signed-in user can download the course file archive', async () => {
  const cookie = await cookieFor('mutesi', 'lab-week-3');
  const path = await archivePath(cookie);
  assert.ok(path, 'no archive link found on the notes page; set ARCHIVE_PATH (Step 1)');
  const res = await fetch(new URL(path, BASE), { headers: { cookie } });
  assert.equal(res.status, 200, `archive download returned HTTP ${res.status}`);
  const bytes = (await res.arrayBuffer()).byteLength;
  assert.ok(bytes > 0, 'the archive download was empty');
});

// --- Role isolation ---
test('an administrator can pull the user list', async () => {
  const cookie = await cookieFor('admin', 'admin123');
  const res = await fetch(`${BASE}/admin/users`, { headers: { cookie } });
  assert.equal(res.status, 200);
  assert.match(await res.text(), /mutesi/, 'the user list does not contain the seed user mutesi');
});
test('an anonymous visitor is blocked from the user list',
  { todo: 'Known defect: missing authorisation on /admin/users' }, async () => {
  const res = await fetch(`${BASE}/admin/users`, { redirect: 'manual' });
  assert.ok([401, 403].includes(res.status), `expected 401/403, got HTTP ${res.status}`);
});
test('a standard user is blocked from the user list',
  { todo: 'Known defect: missing role verification on /admin/users' }, async () => {
  const cookie = await cookieFor('mutesi', 'lab-week-3');
  const res = await fetch(`${BASE}/admin/users`, { headers: { cookie }, redirect: 'manual' });
  assert.equal(res.status, 403, `a staff account read the user list (HTTP ${res.status})`);
});
