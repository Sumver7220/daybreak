import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { request } from 'node:http';
import { createApp } from '../src/server.ts';
import { loadConfig } from '../src/config.ts';
import { useTempDataDir } from './helpers.ts';

let server: Server;
let port: number;
const opened: string[] = [];

before(async () => {
  useTempDataDir();
  const cfg = loadConfig('/nonexistent');
  const noop = async () => { throw new Error('offline'); };
  server = createApp(cfg, {
    fetchLunch: noop, fetchNews: noop, fetchLeave: noop, fetchMrs: noop, fetchHolidays: noop,
    generateDaily: async () => ({ yesterdayDate: null, yesterday: [], today: [] }),
    openUrl: async (u) => { opened.push(u); },
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});
after(() => { server.close(); });

function call(method: string, path: string, body?: unknown, host = `127.0.0.1:${port}`): Promise<{ status: number; json: any; text: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: { Host: host, 'Content-Type': 'application/json' } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => { let json; try { json = JSON.parse(text); } catch { json = null; } resolve({ status: res.statusCode!, json, text }); });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('[§6.0] 讀取畫面資料', async () => {
  const r = await call('GET', '/api/dashboard');
  assert.equal(r.status, 200);
  assert.ok(r.json.timeline);
  assert.equal(r.json.lunch.status.ok, false);
});

test('[S-01] 其他 Host 一律 403；localhost 可以', async () => {
  assert.equal((await call('GET', '/api/dashboard', undefined, 'evil.example')).status, 403);
  assert.equal((await call('GET', '/api/dashboard', undefined, `localhost:${port}`)).status, 200);
});

test('[T-01][T-02] 待辦 API：新增、空白 400、打勾、找不到 404、刪除', async () => {
  const add = await call('POST', '/api/todos', { text: '測試待辦' });
  assert.equal(add.status, 200);
  const id = add.json.at(-1).id;
  assert.equal((await call('POST', '/api/todos', { text: '  ' })).status, 400);
  const upd = await call('PATCH', `/api/todos/${id}`, { done: true });
  assert.equal(upd.json.find((t: any) => t.id === id).done, true);
  assert.equal((await call('PATCH', '/api/todos/nope', { done: true })).status, 404);
  assert.equal((await call('DELETE', `/api/todos/${id}`)).json.length, 0);
  assert.equal((await call('DELETE', `/api/todos/${id}`)).status, 404);
});

test('[V-03] 講完了', async () => {
  const r = await call('POST', '/api/daily-done', { done: true });
  assert.equal(r.json.dailyDone, true);
});

test('[§6.0] 頁面開啟、重新整理、每日工作', async () => {
  assert.ok((await call('POST', '/api/opened')).json.baseline);
  assert.equal((await call('POST', '/api/refresh')).json.mrs.status.error, '抓不到');
  const run = await call('POST', '/api/daily-run');
  assert.equal(run.status, 200);
  assert.ok(Array.isArray(run.json.sources));
});

test('靜態頁面與未知路徑', async () => {
  assert.equal((await call('GET', '/')).status, 200);
  assert.equal((await call('GET', '/nope')).status, 404);
  assert.equal((await call('GET', '/../package.json')).status, 404);
});

test('[Q-21] 提供 web app manifest 與圖示，讓 Chrome 能安裝成 Daybreak', async () => {
  {
    const m = await fetch(`http://127.0.0.1:${port}/manifest.webmanifest`);
    assert.match(m.headers.get('content-type') ?? '', /manifest\+json/);
    const json = await m.json();
    assert.equal(json.name, 'Daybreak');
    assert.equal(json.display, 'standalone');
    const icon = await fetch(`http://127.0.0.1:${port}/icon-512.png`);
    assert.equal(icon.headers.get('content-type'), 'image/png');
    assert.equal((await icon.arrayBuffer()).byteLength > 1000, true);
  }
});

test('[S-08] 外部連結交給預設瀏覽器：本站 Origin＋http(s) 才開，其他擋下', async () => {
  const post = (body: unknown, origin?: string) => fetch(`http://127.0.0.1:${port}/api/open-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify(body),
  });
  const self = `http://127.0.0.1:${port}`;
  const ok = await post({ url: 'https://gitlab.example.com/x/-/merge_requests/1' }, self);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
  assert.equal((await post({ url: 'file:///etc/passwd' }, self)).status, 400);
  assert.equal((await post({ url: 'javascript:alert(1)' }, self)).status, 400);
  assert.equal((await post({ url: 'not a url' }, self)).status, 400);
  assert.equal((await post({ url: 'https://example.com/' }, 'https://evil.example')).status, 403);
  assert.equal((await post({ url: 'https://example.com/' })).status, 403);
  assert.deepEqual(opened, ['https://gitlab.example.com/x/-/merge_requests/1']);
});
