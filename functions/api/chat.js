/**
 * Cloudflare Pages Function — Gemini 聊天代理
 *
 * 作用：
 *  - 前端只请求同源 /api/chat，不接触任何密钥；
 *  - 密钥从环境变量 GEMINI_API_KEY 读取（在 Cloudflare 面板 Settings > Variables and Secrets 配置，
 *    或 `npx wrangler pages secret put GEMINI_API_KEY`），绝不写入代码/仓库；
 *  - 请求体原样转发到 Gemini 官方 OpenAI 兼容端点，SSE 流式响应直接透传。
 *
 * 本地开发：`GEMINI_API_KEY=... node dev-server.mjs`（见 README）
 */

const DEFAULT_UPSTREAM = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function json(res, status, obj) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS };
  return new Response(JSON.stringify(obj), { status, headers });
}

export async function onRequest(context) {
  const { request, env } = context;

  // 预检
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'POST') {
    return json(request, 405, { error: { message: 'Method not allowed' } });
  }

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return json(request, 500, {
      error: { message: '服务端未配置 GEMINI_API_KEY：请在 Cloudflare 面板或 CLI 中写入环境变量后重新部署。' },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json(request, 400, { error: { message: 'Invalid JSON body' } });
  }

  // 模型为空时补默认值（对新 key，gemini-2.5-flash 已下线，默认用官方推荐的 flash-lite）
  if (!body || typeof body !== 'object' || typeof body.model !== 'string' || !body.model.trim()) {
    body = body || {};
    body.model = DEFAULT_MODEL;
  }
  // 防御：body.model 必须是字符串
  if (typeof body.model !== 'string') {
    return json(request, 400, { error: { message: 'model must be a string' } });
  }

  const upstreamUrl = (env.GEMINI_API_BASE && env.GEMINI_API_BASE.trim()) || DEFAULT_UPSTREAM;

  const upstream = await fetch(upstreamUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey,
    },
    body: JSON.stringify(body),
  });

  // 透传状态与响应体（SSE 流式 / 普通 JSON 都原样透传）
  const respHeaders = new Headers();
  const ct = upstream.headers.get('content-type');
  if (ct) respHeaders.set('content-type', ct);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    respHeaders.set(k, v);
  }

  // 非 2xx 时尽量读出错误信息，便于前端展示
  if (!upstream.ok) {
    const text = await upstream.text().catch(() => '');
    let detail = text;
    try { detail = JSON.parse(text); } catch (e) { /* keep raw text */ }
    return json(request, upstream.status, {
      error: typeof detail === 'object' && detail.error ? detail.error : { message: text || ('HTTP ' + upstream.status) },
    });
  }

  return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
}