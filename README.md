# ChenChangChao Personal Website

陈常超的个人网站，记录 AI 应用开发、阅读笔记、生活随笔、照片画廊与项目实践。

站点采用 Next.js App Router 静态导出，部署到 Cloudflare Workers Static Assets；互动能力使用 Supabase 与独立 Cloudflare Worker API 承载。

## 功能

- 博客文章：Markdown 内容、文章目录、上一篇/下一篇导航
- 搜索：构建期生成静态索引，客户端使用 `cmdk` + `fuse.js` 搜索
- 时间画廊：展示 `public/static/images` 下的照片与视频
- AI 朗读：文章 frontmatter 绑定音频文件，前端展示播放器
- 互动：点赞、分享、匿名评论
- 评论审核：`/admin/comments` 管理评论状态
- 主题切换：支持浅色、深色与系统主题

## 技术栈

- Runtime：Bun
- Framework：Next.js App Router、React、TypeScript
- Styling：Tailwind CSS、shadcn/ui 风格组件
- Content：Markdown、`gray-matter`、`marked`
- Search：`cmdk`、`fuse.js`
- Database：Supabase PostgreSQL
- Deploy：GitHub Actions、Cloudflare Workers Static Assets、Wrangler

## 项目结构

```txt
src/
  app/
    blog/
      [slug]/        # Markdown 博客文章与文章详情页
      gallery/       # 时间画廊
    admin/comments/  # 评论审核页面
  components/        # 站点组件
  lib/               # 内容读取、Supabase、评论等工具
workers/
  comments-api/      # 评论审核 Cloudflare Worker API
public/
  search-index.json  # 构建期生成的搜索索引
  static/images/     # 图片与视频资源
.cache/
  audio/blog/         # 本地临时生成的朗读音频，不提交仓库
scripts/
  generate-search-index.mjs
  generate-post-audio.mjs
  optimize-images.mjs
```

## 本地开发

安装依赖：

```bash
bun install
```

启动开发服务器：

```bash
bun run dev
```

常用检查：

```bash
bun run lint
bun run build
```

本地预览静态导出产物：

```bash
bun run build
bun run start
```

## 环境变量

本地开发需要在项目根目录创建 `.env.local`：

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

GitHub Actions 中也需要配置同名 Secrets，用于构建期注入前端静态包。

评论审核 Worker 还需要通过 Wrangler 配置 secrets：

```bash
bunx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config workers/comments-api/wrangler.toml
bunx wrangler secret put ADMIN_TOKEN --config workers/comments-api/wrangler.toml
```

安全边界：

- `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_ANON_KEY` 是前端公开配置。
- `SUPABASE_SERVICE_ROLE_KEY` 和 `ADMIN_TOKEN` 只能作为 Cloudflare Worker Secret 保存。
- 不要把任何真实密钥、连接串、OAuth 回调 URL 或终端流水账提交到仓库。

如果使用 Cloudflare R2 存放文章朗读音频，本机 shell 或 CI 中还需要配置：

```bash
R2_AUDIO_BUCKET=audiobucket
R2_AUDIO_PUBLIC_URL=https://audio.chenchangchao.com
R2_AUDIO_PREFIX=blog
```

本地推荐写入 `.env.local`。`scripts/generate-post-audio.mjs` 会自动读取 `.env.local`，不用每次手动 `export`。

其中 `R2_AUDIO_PUBLIC_URL` 使用 R2 自定义域名 `https://audio.chenchangchao.com`。

## 部署

主站通过 GitHub Actions 部署：

```txt
GitHub main -> GitHub Actions -> next build -> wrangler deploy -> Cloudflare Workers Static Assets
```

评论审核 API 独立部署：

```bash
bun run deploy:comments-api
```

生成单篇文章的朗读音频：

```bash
bun run generate:post-audio -- <slug> --dry-run
bun run generate:post-audio -- <slug> --force
```

批量刷新所有过期音频：

```bash
bun run generate:post-audio:all
```

生产环境推荐把音频上传到 Cloudflare R2，避免 `public/static/audio` 撑大 Git 仓库：

```bash
bun run generate:post-audio:r2:all -- --force
```

脚本会生成本地临时音频、上传 R2，并把文章 frontmatter 写成远程地址，不需要额外数据库：

```yaml
audio:
  src: "https://audio.chenchangchao.com/blog/example.mp3"
  provider: "Edge-TTS"
  voice: "zh-CN-XiaoxiaoNeural"
```

`prebuild` 会自动尝试通过 R2 流水线刷新文章音频；如果构建环境没有安装 `edge-tts`、Edge TTS 网络不可用，或没有配置 R2 环境变量，会跳过音频生成，避免阻塞 GitHub Actions。正式音频也可以通过 R2 命令显式刷新后再提交 Markdown frontmatter。

R2 上传依赖本机 Wrangler 登录态。若本机曾配置权限不足的 `CLOUDFLARE_API_TOKEN`，脚本会在 R2 音频命令中自动执行 `env -u CLOUDFLARE_API_TOKEN`，优先使用 `bunx wrangler login` 保存的 OAuth 登录态。

如果播放器提示没有可用音频源，先检查 R2 公网 URL：

```bash
curl -I https://audio.chenchangchao.com/blog/example.mp3
```

正常应返回 `200` 和 `content-type: audio/mpeg`。如果返回 `404 text/html`，通常是 R2 对象没有上传到远程 bucket，脚本上传命令需要使用 Wrangler 的 `--remote`。

推荐保持两个部署边界：

- 主站：`chenchangchao-cfpages`
- 评论 API：`chenchangchao-comments-api`

不要同时启用 Cloudflare Dashboard 的主站 Git 构建和 GitHub Actions 部署，避免两个构建系统互相覆盖。

## 运维记录

详细部署、排障与踩坑记录见：

- [DevOpsLog.md](./DevOpsLog.md)

其中包括：

- Supabase 点赞与 public env 构建期注入
- Cloudflare Workers Static Assets 部署
- GitHub Actions 与 Cloudflare 双构建冲突排查
- Supabase 用户评论管理与独立 Worker API 部署
- Edge TTS 文章朗读与 Cloudflare R2 音频存储

## python3 venv

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
Fetch https://developers.cloudflare.com/agent-setup/prompt.md
```

## 参考

- [Next.js](https://nextjs.org/)
- [Tailwind CSS](https://tailwindcss.com/)
- [shadcn/ui](https://ui.shadcn.com/)
- [Supabase](https://supabase.com/)
- [Cloudflare Workers](https://developers.cloudflare.com/workers/)


