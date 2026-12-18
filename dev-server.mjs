/**
 * 本地开发服务器（模拟 Cloudflare Pages Function 行为）
 *
 * 用途：在本地跑通「前端 -> /api/chat -> Gemini」的完整链路，无需先部署到 Cloudflare。
 *
 * 用法：
 *   1) 复制 .dev.vars.example 为 .dev.vars，填入 GEMINI_API_KEY（推荐）
 *      或直接 `GEMINI_API_KEY=xxx node dev-server.mjs`
 *   2) node dev-server.mjs
 *   3) 打开 http://127.0.0.1:8787
 *
 * 行为：
 *   - 静态托管 ./public（页面文件）
 *   - POST /api/chat：用 env.GEMINI_API_KEY 代理到 Gemini OpenAI 端点，SSE 透传
 *   - GET  /api/config：返回服务端配置状态，供前端展示
 */

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, 'public');
const PORT = Number(process.env.PORT || 8787);

const UPSTREAM = process.env.GEMINI_API_BASE ||
  'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

// 读取 .dev.vars（若存在）
function loadDevVars() {
  try {
    const text = readFileSync(join(__dirname, '.dev.vars'), 'utf8');
    const vars = {};
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (m) vars[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
    return vars;
  } catch {
    return {};
  }
}

const devVars = loadDevVars();
const API_KEY = process.env.GEMINI_API_KEY || devVars.GEMINI_API_KEY;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS, GET',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...CORS });
  res.end(JSON.stringify(obj));
}

async function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  // 防目录穿越
  const filePath = normalize(join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  try {
    const st = await stat(filePath);
    if (!st.isFile()) throw new Error('not file');
    const data = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  // API 配置探测
  if (req.method === 'GET' && (url.pathname === '/api/config' || url.pathname === '/api/config/')) {
    json(res, 200, { configured: !!API_KEY, model: DEFAULT_MODEL, apiBase: UPSTREAM });
    return;
  }

  // 聊天代理
  if (req.method === 'POST' && (url.pathname === '/api/chat' || url.pathname === '/api/chat/')) {
    if (!API_KEY) {
      json(res, 500, { error: { message: '服务端未配置 GEMINI_API_KEY：请复制 .dev.vars.example 为 .dev.vars 并填入密钥。' } });
      return;
    }
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      json(res, 400, { error: { message: 'Invalid JSON body' } });
      return;
    }
    if (!body || typeof body.model !== 'string' || !body.model.trim()) {
      body = body || {};
      body.model = DEFAULT_MODEL;
    }

    let upstreamRes;
    try {
      upstreamRes = await fetch(UPSTREAM, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + API_KEY,
        },
        body: JSON.stringify(body),
      });
    } catch (e) {
      json(res, 502, { error: { message: '代理请求 Gemini 失败：' + (e.message || e) } });
      return;
    }

    if (!upstreamRes.ok) {
      const text = await upstreamRes.text().catch(() => '');
      let detail = text;
      try { detail = JSON.parse(text); } catch { /* keep text */ }
      json(res, upstreamRes.status, {
        error: typeof detail === 'object' && detail.error ? detail.error : { message: text || ('HTTP ' + upstreamRes.status) },
      });
      return;
    }

    // 透传流式响应
    res.writeHead(upstreamRes.status, {
      'Content-Type': upstreamRes.headers.get('content-type') || 'text/event-stream; charset=utf-8',
      ...CORS,
    });
    const reader = upstreamRes.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
    } finally {
      reader.releaseLock();
      res.end();
    }
    return;
  }

  // 静态文件
  await serveStatic(req, res, url.pathname);
});

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

server.listen(PORT, () => {
  console.log(`Gemini Chat 本地开发服务器: http://127.0.0.1:${PORT}`);
  console.log(`GEMINI_API_KEY: ${API_KEY ? '已配置' : '未配置（复制 .dev.vars.example 为 .dev.vars）'}`);
});