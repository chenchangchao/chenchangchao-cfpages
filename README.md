# ChenChangChao Personal Website

陈常超的个人网站，记录 AI 应用开发、阅读笔记、生活随笔、照片画廊与项目实践。

站点采用 Next.js App Router 静态导出，部署到 Cloudflare Workers Static Assets；点赞由同一 Worker 的 `/api/likes/*` 接口写入自有云 PostgreSQL（`cfpages_likes` 库），评论仍使用 Supabase 与独立 Cloudflare Worker API。

## 功能

- 博客文章：Markdown 内容、文章目录、上一篇/下一篇导航
- 搜索：构建期生成静态索引，客户端使用 `cmdk` + `fuse.js` 搜索
- 时间画廊：展示 `public/static/images` 下的照片与视频
- AI 朗读：文章 frontmatter 绑定音频文件，前端展示播放器
- 私密文章：Worker 密码验证、短期安全会话与私有 R2 正文存储
- 互动：点赞、分享、匿名评论
- 评论审核：`/admin/comments` 管理评论状态
- 主题切换：支持浅色、深色与系统主题

## 技术栈

- Runtime：Bun
- Framework：Next.js App Router、React、TypeScript
- Styling：Tailwind CSS、shadcn/ui 风格组件
- Content：Markdown、`gray-matter`、`marked`
- Search：`cmdk`、`fuse.js`
- Database：自有云 PostgreSQL（点赞，`cfpages_likes` 库）、Supabase PostgreSQL（评论）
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
  sync-private-posts.mjs
  optimize-images.mjs
worker/
  index.ts             # 主站静态资源与私密文章鉴权 Worker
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

`bun run dev` 会同时启动 Next.js 热更新服务器、Cloudflare Worker 本地模拟器和统一代理。浏览器仍访问 `http://localhost:3000`，其中 `/api/private-posts/*` 会自动转发给本地 Worker。只运行 `bun run dev:next` 时，普通页面可以访问，但私密文章无法解锁。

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

### 点赞数据库

点赞数据在自有云 PostgreSQL 的 `cfpages_likes` 库中，只有 Worker 访问，前端不再直连数据库。

第一次在云服务器上初始化（`DATABASE_URL` 用管理员账号，指向同实例上的任意库即可；脚本会建库、建表、建最小权限角色）：

```bash
DATABASE_URL=postgresql://postgres:pass@host:port/postgres \
LIKES_APP_PASSWORD=<至少 32 位随机串> \
node scripts/init-likes-db.mjs
```

脚本建出两张表和一个只读写的角色：

| 对象 | 说明 |
| --- | --- |
| `post_metrics` | `slug` 主键 + `likes_count`，点赞总数 |
| `post_likes` | `(slug, visitor_id)` 主键，一人一赞的去重记录 |
| `cfpages_app` | 只有 `post_metrics` / `post_likes` 的 `select, insert, update`，没有 `delete` 和 DDL；`public` 对这个库的 `connect` 已收回 |

Worker 用的连接串要用应用角色：

```txt
postgresql://cfpages_app:<password>@host:port/cfpages_likes
```

生产环境通过 **Cloudflare Hyperdrive** 连库（`wrangler.toml` 里的 `[[hyperdrive]]` 绑定 `HYPERDRIVE`，配置名 `cfpages-likes`）：Worker 只连 Hyperdrive 的本地端点，连接池和 Cloudflare → 源库的 TLS 都由 Cloudflare 负责，查询缓存已关闭以保证点赞数实时。

创建/更新 Hyperdrive（需要账号有 Hyperdrive 权限）：

```bash
bunx wrangler hyperdrive create cfpages-likes \
  --origin-host <host> --origin-port <port> --database cfpages_likes \
  --origin-user cfpages_app --origin-password <password> \
  --sslmode require --caching-disabled --origin-connection-limit 5 \
  --binding HYPERDRIVE --update-config
```

`--update-config` 偶尔不会写回配置，没生效时手动加：

```toml
[[hyperdrive]]
binding = "HYPERDRIVE"
id = "<hyperdrive-id>"
```

有 `HYPERDRIVE` 绑定时 Worker 优先用它，`DATABASE_URL` 只作为本地 `wrangler dev` 和排障兜底（本地不加 hyperdrive 绑定，直接连 `.dev.vars` 里的 `DATABASE_URL`）：

```bash
bunx wrangler secret put DATABASE_URL
```

没有本地 Wrangler 登录态时，也可以走 Dashboard：Workers & Pages → `chenchangchao-cfpages` → Settings → Variables and Secrets → 添加 `DATABASE_URL`，类型选 Secret。配置后需要重新部署一次才生效。

Worker 侧接口：

- `GET /api/likes/:slug`：返回 `{ slug, likes, liked }`，`liked` 依据访客 cookie 判断，文章不存在时 `likes` 为 0。
- `POST /api/likes/:slug`：同源校验 + 每 IP 每分钟 30 次限流，写入 `post_likes` 后再原子自增，返回 `{ slug, likes, liked, counted }`；同一个人重复点只返回当前值、`counted` 为 `false`。

访客识别用 `cfpages_likes_visitor` 这个 HttpOnly cookie（1 年，值为随机 UUID），清空 localStorage 不能刷赞。

### 私密文章

需要密码访问的文章在 frontmatter 中添加：

```yaml
private: true
```

私密文章正文不会进入静态导出、搜索索引、RSS 或公开朗读音频。部署流程会把正文渲染为 HTML 后上传至私有 R2 Bucket，浏览器只有通过 Worker 密码验证后才能获取。

本地第一次调试前，复制开发变量示例并填写本地密码：

```bash
cp .dev.vars.example .dev.vars
```

```dotenv
PRIVATE_POST_PASSWORD=本地访问密码
PRIVATE_POST_SESSION_SECRET=独立的长随机字符串
```

`.dev.vars` 已被 Git 忽略。修改私密 Markdown 后重新运行 `bun run dev`，启动前会自动渲染文章并同步到本地 R2 模拟存储，不需要连接线上 Bucket。

首次启用时创建私有 Bucket，并为主站 Worker 配置两个 Secret：

```bash
bunx wrangler r2 bucket create chenchangchao-private-posts
bunx wrangler secret put PRIVATE_POST_PASSWORD
bunx wrangler secret put PRIVATE_POST_SESSION_SECRET
```

`PRIVATE_POST_PASSWORD` 是读者输入的共享密码；`PRIVATE_POST_SESSION_SECRET` 应使用独立的高强度随机值，例如通过 `openssl rand -base64 48` 生成。两者都不能写入仓库或 GitHub Actions 配置文件。

Worker 对同一来源的密码验证限制为每分钟 8 次，验证成功后签发 12 小时有效、不可被前端脚本读取的安全 Cookie。

只准备私密正文但不上传：

```bash
bun run prepare:private-posts
```

使用当前 Wrangler 登录身份上传到 R2：

```bash
bun run sync:private-posts
```

如果只需要手动刷新本地 R2 模拟存储：

```bash
bun run sync:private-posts:local
```

GitHub Actions 会在构建静态站点前自动同步私密文章。现有 `CLOUDFLARE_API_TOKEN` 需要具备该 R2 Bucket 的写权限；Bucket 名称默认是 `chenchangchao-private-posts`，也可以通过 `R2_PRIVATE_POSTS_BUCKET` 覆盖，但需要与 `wrangler.toml` 的绑定保持一致。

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

需要 `edge-tts >= 7.3.0`（支持 Sec-MS-GEC v2 握手协议）：

```bash
pipx install 'edge-tts>=7.3.0'
# 已安装时升级
pipx upgrade edge-tts
edge-tts --version
```

旧版 7.2.x 可能在 WebSocket 握手时返回 `403 Invalid response status`。生成失败不会替换已有音频；0 字节文件会在下次运行时重新生成。

```bash
bun run generate:post-audio -- <slug> --dry-run
bun run generate:post-audio -- <slug> --force
```

上述命令仅用于本地试听，`public/static/audio/` 已被 Git 忽略，提交文章不会发布这些 MP3。正式发布单篇文章请使用 R2 命令，并提交它更新后的文章 frontmatter：

```bash
bun run generate:post-audio:r2 -- <slug>
```

确认 `audio.src` 指向 `https://audio.chenchangchao.com/`，且该地址返回 `200` 和 `content-type: audio/mpeg` 后再发布。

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
- 2026-12-25 点赞从 Supabase 迁移到自有 PostgreSQL（`cfpages_likes`）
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
