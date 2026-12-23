import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, loadConfig, type Config } from './config.ts';
import { buildDashboard, realDeps, refreshQuick, runDaily, type Deps } from './refresh.ts';
import { demoConfig, demoDeps, seedDemo } from './demo.ts';
import { useDemoData } from './store.ts';
import { markOpened, setDailyDone } from './state.ts';
import { addTodo, deleteTodo, setTodoDone } from './todos.ts';

const STATIC: Record<string, string> = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/app.css': 'app.css',
  '/app.js': 'app.js',
  // Q-21：Chrome「安裝為應用程式」用的 manifest 與圖示
  '/manifest.webmanifest': 'manifest.webmanifest',
  '/icon-192.png': 'icon-192.png',
  '/icon-512.png': 'icon-512.png',
};
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8', png: 'image/png' };

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 100000) throw new Error('TOO_LARGE');
  }
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}

export function createApp(cfg: Config, deps: Deps): Server {
  return createServer(async (req, res) => {
    // S-01：擋 DNS rebinding
    const host = req.headers.host ?? '';
    const port = (req.socket.localPort ?? cfg.port).toString();
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(res, 403, { error: 'forbidden' });

    const url = new URL(req.url ?? '/', 'http://x');
    const path = url.pathname;
    const now = new Date();
    try {
      if (req.method === 'GET' && STATIC[path]) {
        const file = STATIC[path];
        res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()!], 'Cache-Control': 'no-store' });
        return res.end(await readFile(join(ROOT, 'public', file)));
      }
      if (req.method === 'GET' && path === '/api/dashboard') return send(res, 200, buildDashboard(cfg, now));
      if (req.method === 'POST' && path === '/api/opened') { markOpened(now); return send(res, 200, buildDashboard(cfg, now)); }
      if (req.method === 'POST' && path === '/api/refresh') { await refreshQuick(deps, cfg, now); return send(res, 200, buildDashboard(cfg, now)); }
      if (req.method === 'POST' && path === '/api/daily-run') return send(res, 200, await runDaily(deps, cfg, now));
      if (req.method === 'POST' && path === '/api/daily-done') {
        const b = await readBody(req);
        setDailyDone(b.done === true, now);
        return send(res, 200, buildDashboard(cfg, now));
      }
      if (req.method === 'POST' && path === '/api/todos') {
        const b = await readBody(req);
        return send(res, 200, addTodo(String(b.text ?? ''), now));
      }
      const m = /^\/api\/todos\/([\w-]+)$/.exec(path);
      if (m && req.method === 'PATCH') {
        const b = await readBody(req);
        return send(res, 200, setTodoDone(m[1], b.done === true, now));
      }
      if (m && req.method === 'DELETE') return send(res, 200, deleteTodo(m[1]));
      if (req.method === 'POST' && path === '/api/open-url') {
        // S-08：只有本站頁面能叫它開，且只開 http(s)
        if (req.headers.origin !== `http://${host}`) return send(res, 403, { error: 'forbidden' });
        const b = await readBody(req);
        let target: URL;
        try { target = new URL(String(b.url ?? '')); } catch { return send(res, 400, { error: 'BAD_URL' }); }
        if (target.protocol !== 'http:' && target.protocol !== 'https:') return send(res, 400, { error: 'BAD_URL' });
        await deps.openUrl(target.href);
        return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      const code = (e as Error).message;
      if (code === 'EMPTY') return send(res, 400, { error: '內容不能空白' });
      if (code === 'NOT_FOUND') return send(res, 404, { error: '找不到這筆待辦' });
      console.error(`[${now.toISOString()}] ${req.method} ${path} 失敗：${code}`);
      return send(res, 500, { error: '伺服器錯誤' });
    }
  });
}

if (import.meta.main) {
  const base = loadConfig();
  const demo = base.demo || process.argv.includes('--demo');
  const cfg = demo ? demoConfig(base) : base;
  const deps = demo ? demoDeps(cfg) : realDeps(cfg);
  if (demo) { useDemoData(); await seedDemo(cfg, deps, new Date()); }
  createApp(cfg, deps).listen(cfg.port, '127.0.0.1', () => {
    console.log(`Daybreak${demo ? '（展示模式，全部是假資料）' : ''} 在 http://127.0.0.1:${cfg.port}/`);
  });
}
