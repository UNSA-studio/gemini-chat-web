/**
 * 构建脚本：把可直接部署的静态文件同步到 ./public（Cloudflare Pages 输出目录）。
 * 页面引用除 vendor 外无需处理，直接复制；可扩展做压缩/指纹。
 */

import { cp, mkdir, rm, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PUBLIC = join(ROOT, 'public');

// 需要同步到 public 的顶层条目（目录或文件）
const ENTRIES = ['index.html', 'style.css', 'app.js', 'models.js', 'vendor'];

// 明确排除的路径
const EXCLUDE = [];

async function main() {
  await rm(PUBLIC, { recursive: true, force: true });
  await mkdir(PUBLIC, { recursive: true });

  for (const entry of ENTRIES) {
    const src = join(ROOT, entry);
    const dst = join(PUBLIC, entry);
    try {
      await cp(src, dst, { recursive: true, force: true });
      console.log('✓', entry);
    } catch (e) {
      console.error('✗', entry, e.message);
    }
  }
  console.log('\n构建完成 →', PUBLIC);
}

main();