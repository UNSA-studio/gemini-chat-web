# Gemini Chat Web（可部署 Cloudflare Pages）

仿 Google Gemini 界面的聊天网页。**API 密钥只存在服务端环境变量，不进入前端代码**：前端只请求同源的 `/api/chat`，由 Cloudflare Pages Function（或本地 dev server）代理转发到 Gemini 官方 OpenAI 兼容端点。

## 架构

```
浏览器
  │  POST /api/chat  （同源，不带任何密钥）
  ▼
Cloudflare Pages Function (functions/api/chat.js)
  │  从 env.GEMINI_API_KEY 读取密钥，读取 env.GEMINI_API_BASE 作为上游
  ▼
https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
  │  SSE 流式响应原样透传
  ▼
浏览器逐字渲染
```

- 密钥读取：`GEMINI_API_KEY`（必配）
- 上游地址：`GEMINI_API_BASE`（可选，默认官方 OpenAI 兼容端点）
- 默认模型：`gemini-3.5-flash-lite`（新 key 上 `gemini-2.5-flash` 已下线，官方提示改用这个）

## 目录结构

```
index.html / style.css / app.js / vendor/   页面源码
functions/api/chat.js                        Pages Function 代理
wrangler.jsonc                               Pages 构建配置（输出 public/）
dev-server.mjs                               本地开发服务器（模拟 Function 行为）
build.mjs                                    把静态文件同步到 public/
.dev.vars.example                            本地密钥模板（复制为 .dev.vars）
```

## 本地开发

```bash
cp .dev.vars.example .dev.vars
# 编辑 .dev.vars，把 GEMINI_API_KEY= 换成你的真实 key

npm run build   # 生成 public/
npm run dev     # 启动 http://127.0.0.1:8787
```

浏览器打开 `http://127.0.0.1:8787`，前端通过 `/api/chat` 走代理，页面本身看不到 key。

## 部署到 Cloudflare Pages

### 方式 A：wrangler CLI

```bash
npm run build
npx wrangler login

# 写入生产 secret（不会出现在代码/仓库）
npx wrangler pages secret put GEMINI_API_KEY --project-name gemini-chat-web

# 部署
npm run deploy
```

### 方式 B：Cloudflare 面板（Git 集成）

1. 在 Cloudflare Dashboard 创建 Pages 项目，连接本仓库（GitHub）。
2. 构建设置：
   - **Build command**: `npm run build`
   - **Build output directory**: `public`
3. 部署后到 **Settings → Variables and Secrets → Add secret**：
   - Name: `GEMINI_API_KEY`
   - Value: 你的 Gemini API Key（**Secret** 类型，不要用明文 vars 存 key）
4. 可选 Add variable：`GEMINI_API_BASE` = `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`
5. 重新部署即可生效。

> 注意：`GEMINI_API_KEY` 必须用 **Secret** 类型。Cloudflare 面板只展示加密占位符，不会回显明文。

## 安全说明

- 前端不包含任何密钥，`grep -r "AQAb8" public/` 应为空。
- 代理只转发到固定的 `GEMINI_API_BASE`，不会把 key 泄漏给第三方。
- CORS：代理本身返回 `Access-Control-Allow-Origin: *`（仅影响 API 路径）；如需收紧可在 `/api/chat` 层面限制 Origin。

## 模型目录与免费层用量

`models.js` 保存了从 **Google AI Studio 的 Rate Limit 页面快照（2026-12-21）** 提取的 75 个模型的免费层用量数据（RPM / TPM / RPD），并用 **Gemini API 实测** 交叉校验：

- 每个模型带上：显示名、API 模型 ID、用途分类、免费层限额、可用状态与不可用原因
- 分类：对话 / 图像生成 / 音乐生成 / 语音合成 / 实时语音 / 语音转录 / 多模态 / 嵌入 / 决策 / 代理 / 其他
- **不可用模型不可选**：已下线（API 404）、免费层无配额（RPD 0）、未在免费层提供（AI Studio 未列出）等直接标灰禁用
- 高负载类（API 503，瞬时）不永久禁用，标注「⚠ 近期高负载」并在失败时给出「重试 / 换模型」按钮

## 默认模型说明（2026-12 实测）

- `gemini-3.5-flash-lite`：新 key 可用，流式正常（默认）
- `gemini-2.5-flash` / `gemini-2.5-pro` / `gemini-2.5-flash-lite`：新 key 已下线（API 404）
- 页面底部模型 chip 或设置里的「模型」行打开**模型选择器**（按用途分类 + 免费层用量 + 不可用禁选）
## 问候语：按时段分池 + 自动刷新

- `GREETING_POOLS`（app.js）：6 个时段 × chat / task 两池 —— 清晨(5-9) / 上午(9-12) / 中午(12-14) / 下午(14-18) / 晚上(18-22) / 深夜(其余)。每时段 chat 10 条、task 5 条（共 60 + 30 条，全部带 ？或 ！）。
- 抽取来源：`currentBand()` 取当前小时 → 从对应时段池随机抽（不连续重复）。
- 自动刷新：页面加载时抽一次并打字机呈现；每 60 秒检查时段是否跨越（如 11:59 → 12:00 进入「中午」），若变了就在欢迎页自动重抽；`visibilitychange`（从后台回来时）同样检查。
- 「新对话」按钮保留当前文字不重抽；切换 聊天/任务 tab 会重抽。
