# 静态博客 DevOps 记录：Supabase 点赞、分享与 Cloudflare Workers 部署

本文记录个人网站 `chenchangchao-cfpages` 从静态博客扩展到轻量互动能力，并部署到 Cloudflare Workers 静态资产项目的过程。重点不是罗列代码，而是沉淀架构取舍、环境变量注入、GitHub Actions 部署，以及这次踩坑后的排查路径。

## 1. 当前技术栈

- **框架**：Next.js App Router、React、TypeScript
- **样式**：Tailwind CSS
- **图标**：lucide-react
- **内容**：Markdown + `marked` + `gray-matter`
- **互动数据**：Supabase PostgreSQL + RLS + RPC
- **部署模式**：`output: "export"` 静态导出
- **部署目标**：Cloudflare Workers Static Assets
- **CI/CD**：GitHub Actions + Wrangler

## 2. 部署拓扑

```mermaid
flowchart TD
  A["GitHub main 分支 push"] --> B["GitHub Actions"]
  B --> C["注入 GitHub Secrets 中的 NEXT_PUBLIC_*"]
  C --> D["bun install / lint / next build"]
  D --> E["生成 out 静态目录"]
  E --> F["wrangler deploy"]
  F --> G["Cloudflare Workers Static Assets"]
  G --> H["用户浏览器"]
  H --> I["Supabase REST/RPC"]
  I --> J["post_metrics 表"]
```

这个模型里，Cloudflare 只分发静态文件；点赞等动态交互由浏览器直接调用 Supabase。应用本身没有 Next.js 运行时服务器。

## 3. 点赞功能的最终方案

最初考虑过用 Next.js Server Actions 执行写入，但这和静态导出冲突。`output: "export"` 产物只有 HTML、CSS、JS 和静态资源，没有服务端函数可以承载 Server Actions。

最终方案：

- 前端使用 `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_ANON_KEY` 初始化 Supabase client。
- 点赞按钮点击后先做 Optimistic UI，本地数字立即 `+1`。
- 写入通过 Supabase RPC：`increment_likes({ page_slug: slug })`。
- 数据库侧用 `security definer` 和 RLS 控制权限。
- 同设备重复点赞用 `localStorage` 做轻量限制。

注意：**绝对不要**把 `SUPABASE_SERVICE_ROLE_KEY` 放进前端、GitHub Actions 的 public 构建变量，或 Cloudflare 静态资源里。

## 4. 分享功能方案

分享按钮是纯客户端组件，避免服务端渲染或静态预渲染阶段访问浏览器 API。

点击时执行：

1. 通过 `window.location.href` 获取当前 URL。
2. 优先调用 `navigator.share({ title, url })`。
3. 如果浏览器不支持 Web Share API，降级到 `navigator.clipboard.writeText(url)`。
4. 复制成功后展示 `Check` 图标和「已复制」，2 秒后恢复。

浏览器 API 必须放在点击事件或 `useEffect` 中访问，不要在 render 阶段直接读 `window` 或 `navigator`。

## 5. 环境变量规则

### 5.1 本地开发

`.env.local` 必须放在项目根目录：

```bash
.env.local
```

不要放到：

```bash
src/.env.local
```

Next.js 使用 `/src` 目录时，也只会从项目根目录加载 `.env*` 文件。

本地需要：

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<supabase anon/public/publishable key>
```

修改 `.env.local` 后，需要重启：

```bash
bun run dev
```

### 5.2 CI/CD 构建

因为项目是静态导出，`NEXT_PUBLIC_*` 会在 `next build` 时被打进前端 JS 包。它们不是运行时变量，而是**构建期变量**。

GitHub Actions 中需要注入：

```yaml
env:
  NEXT_PUBLIC_SUPABASE_URL: ${{ secrets.NEXT_PUBLIC_SUPABASE_URL }}
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ${{ secrets.NEXT_PUBLIC_SUPABASE_ANON_KEY }}
```

Cloudflare Workers Static Assets 页面提示：

> Variables cannot be added to a Worker that only has static assets.

这意味着静态资产 Worker 不能依赖 Cloudflare 后台运行时变量解决 `NEXT_PUBLIC_*` 注入问题。正确做法是在 GitHub Actions 构建阶段注入。

## 6. Supabase Key 排查

曾遇到：

```txt
Invalid API key
Double check the provided API key for typos. This API key might also be owned by another Supabase project.
```

这个错误说明请求已经到达 Supabase，但 key 没有被当前项目接受。常见原因：

- `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_ANON_KEY` 不属于同一个 Supabase 项目。
- key 复制不完整，前后带了多余字符。
- 把其他项目、其他环境或占位 key 填进来了。

`sb_publishable_...` 格式本身不必然错误。关键是它必须来自同一个 Supabase project，并且当前项目支持该 publishable key。

本仓库提供了检查脚本：

```bash
bun run check:supabase
```

它会读取根目录 `.env.local`，请求：

```txt
/rest/v1/post_metrics?select=slug,likes_count&limit=1
```

如果返回 `HTTP 401 Invalid API key`，先修 Supabase URL/key，不要先怀疑点赞组件。

## 7. Cloudflare Workers 部署

当前 `wrangler.toml`：

```toml
name = "chenchangchao-cfpages"
compatibility_date = "2026-06-09"

[assets]
directory = "./out"
not_found_handling = "404-page"
```

GitHub Actions 部署流程：

```yaml
name: Deploy to Cloudflare Workers

on:
  push:
    branches:
      - main
  workflow_dispatch:

jobs:
  deploy:
    runs-on: ubuntu-latest
    env:
      NEXT_PUBLIC_SUPABASE_URL: ${{ secrets.NEXT_PUBLIC_SUPABASE_URL }}
      NEXT_PUBLIC_SUPABASE_ANON_KEY: ${{ secrets.NEXT_PUBLIC_SUPABASE_ANON_KEY }}
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
      - uses: actions/setup-node@v4
      - run: bun install
      - run: bun run lint
      - run: bun run build
      - run: bun run assert:public-env
      - uses: cloudflare/wrangler-action@v3
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          command: deploy
          packageManager: bun
```

GitHub Secrets 需要：

```bash
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
CLOUDFLARE_API_TOKEN
CLOUDFLARE_ACCOUNT_ID
```

## 8. Cloudflare API Token 权限

曾遇到 GitHub Actions 最后一步失败：

```txt
Authentication error [code: 10000]
It looks like you are authenticating Wrangler via a custom API token...
Please ensure it has the correct permissions for this operation.
```

排查结论：

- Next build 已成功。
- `out` 已生成。
- 失败点是 `wrangler deploy` 调 Cloudflare API。
- 原因是 Cloudflare API token 权限不足、token 归属账号不对，或 `CLOUDFLARE_ACCOUNT_ID` 填错。

推荐 token 权限：

```txt
Account - Workers Scripts - Edit
Account - Account Settings - Read
User - User Details - Read
```

如果以后要配置 route 或自定义域名，再补：

```txt
Zone - Workers Routes - Edit
Zone - Zone - Read
```

资源范围要选正确的 Cloudflare account，例如当前项目所在的账号，而不是其他组织或个人账号。

## 9. `next start` 与静态导出

`output: "export"` 不能使用：

```bash
next start
```

错误示例：

```txt
"next start" does not work with "output: export" configuration.
Use "npx serve@latest out" instead.
```

本项目已将 `start` 改为：

```json
"start": "serve out"
```

正确流程：

```bash
bun run build
bun run start
```

或开发模式：

```bash
bun run dev
```

## 10. 移动端 Action Bar 样式

PC 端显示正常，但移动端曾出现「点赞 + 分享」区域不稳定的问题。最终处理方式不是依赖断点隐藏/显示，而是让布局在所有屏幕都显式可见：

```tsx
<div className="flex w-full flex-wrap items-center justify-center gap-2 px-2 py-2 sm:gap-3 sm:px-0 sm:py-0">
  <LikeButton />
  <ShareButton />
</div>
```

按钮自身也固定移动端体量：

```tsx
className="inline-flex h-10 shrink-0 items-center justify-center rounded-full px-3 sm:px-4"
```

避免使用：

```txt
hidden sm:flex
hidden md:block
```

除非确实希望移动端隐藏。

## 11. 线上点赞失效：Cloudflare 与 GitHub Actions 双构建冲突

### 11.1 现象

线上页面点击「喜欢」按钮后，数字不会增加，Supabase 表中也没有新增数据。浏览器 Console 报错：

```txt
Failed to add post like: Error: Missing Supabase public environment variables.
```

页面上能看到点赞按钮，说明 React 组件本身已经加载；失败点发生在初始化 Supabase client 时。

### 11.2 第一轮判断：不是 Supabase RPC 问题

一开始容易怀疑：

- Supabase RLS 配置不对。
- `increment_likes` RPC 没有执行权限。
- 表 `post_metrics` 没写入成功。
- 本地和线上 key 不一致。

但 Supabase 表里已经有历史点赞记录，且本地构建后的 `out` 目录中能找到 Supabase host 和 anon key。这说明数据库函数大概率是好的，真正问题更像是线上静态 JS 包没有正确拿到构建期变量。

### 11.3 加构建产物校验

为了避免「构建成功但产物坏了」，新增脚本：

```bash
bun run assert:public-env
```

它会检查：

- `NEXT_PUBLIC_SUPABASE_URL` 是否存在。
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` 是否存在。
- `out` 里的 HTML/JS 是否真的包含 Supabase public 配置。
- 静态包里是否还残留 `NEXT_PUBLIC_SUPABASE_*` 运行时引用。

GitHub Actions 中增加：

```yaml
- name: Verify public env was inlined
  run: bun run assert:public-env
```

这样可以防止 GitHub Actions 发布一个没有内联环境变量的静态包。

### 11.4 真正根因：两个发布源互相覆盖

后续排查发现，GitHub Actions 的 Wrangler 部署已经成功，且校验通过：

```txt
Verified Supabase public environment variables are inlined in out.
```

但是线上 `chenchangchao.com` 仍然加载旧的 JS chunk，例如：

```txt
1ec3p1-h_dghm.js
```

并且这个旧 chunk 内还有：

```txt
process.env.NEXT_PUBLIC_SUPABASE_URL
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
Missing Supabase public environment variables.
```

最后从 Cloudflare Dashboard 看到同一个 Worker 同时存在两种部署来源：

1. GitHub Actions 通过 `wrangler deploy` 上传静态产物。
2. Cloudflare Workers & Pages 自己连接 GitHub 仓库后自动构建。

问题就在这里：**GitHub Actions 构建是好的，但 Cloudflare 内置 Git 构建没有拿到环境变量，随后又部署了一版坏产物，把好的版本覆盖了。**

这个判断也印证了一个很重要的经验：同一个生产环境不要同时使用两套构建/部署系统，否则最后生效的是「最后完成部署的那一个」，不是「配置正确的那一个」。

### 11.5 临时但有效的代码兜底

由于 `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_ANON_KEY` 本来就是前端公开配置，最终给 Supabase client 增加了公共兜底值：

```ts
const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || fallbackSupabaseUrl
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || fallbackSupabaseAnonKey
```

这样即使 Cloudflare 内置构建没有注入 GitHub Secrets，也不会再生成缺 Supabase 配置的坏包。

注意：这里兜底的只能是 Supabase `anon` / public key。**绝不能**把 `service_role` key 写进前端代码。

### 11.6 最佳长期方案

长期应该只保留一个生产发布源：

- 推荐保留：GitHub Actions + Wrangler。
- 建议关闭：Cloudflare Dashboard 中连接 Git 仓库后的自动构建。

原因：

- GitHub Actions 可以明确注入 GitHub Secrets。
- 工作流可版本化，方便回溯。
- 可以加入 `lint`、`build`、`assert:public-env` 等质量闸门。
- 避免 Cloudflare 内置构建再次覆盖 Wrangler 部署结果。

如果保留 Cloudflare 内置构建，也必须在 Cloudflare 的 Build 配置中补齐变量。但对于 Static Assets Worker，运行时变量不能解决 `NEXT_PUBLIC_*` 构建期内联问题。

### 11.7 这次的排查顺序

```mermaid
flowchart TD
  A["线上点赞失败"] --> B["Console: Missing Supabase public environment variables"]
  B --> C["确认 Supabase 表与 RPC 有历史数据"]
  C --> D["本地 bun run build"]
  D --> E["检查 out 静态包中是否有 Supabase 配置"]
  E --> F["GitHub Actions 增加 assert:public-env"]
  F --> G["GitHub Actions 部署成功"]
  G --> H["线上仍加载旧 chunk"]
  H --> I["检查 Cloudflare Dashboard 版本列表"]
  I --> J["发现 GitHub Actions 与 Cloudflare 内置构建双发布源"]
  J --> K["增加 Supabase public config fallback"]
  K --> L["重新部署后点赞恢复"]
```

### 11.8 教训

- 静态导出的 `NEXT_PUBLIC_*` 是构建期变量，不是运行时变量。
- Cloudflare Static Assets Worker 的运行时变量不能补救已经构建好的前端 JS。
- 同一个线上站点不要同时让 Cloudflare 和 GitHub Actions 各自构建部署。
- 构建成功不代表产物正确，要对关键 public env 做产物级校验。
- Supabase anon key 是公开 key，安全边界应放在 RLS、RPC、权限策略上。
- 真正危险的是 service role key，它绝不能进入浏览器包。

## 12. 常用命令

本地开发：

```bash
bun run dev
```

检查 Supabase key：

```bash
bun run check:supabase
```

构建静态产物：

```bash
bun run build
```

本地预览 `out`：

```bash
bun run start
```

手动部署到 Cloudflare Workers：

```bash
bun run build
bunx wrangler deploy
```

触发 GitHub Actions：

```bash
git push origin main
```

## 13. 经验总结

- 静态导出不是「小型服务器」，而是彻底没有应用运行时。
- `NEXT_PUBLIC_*` 是构建期注入，部署后不能靠静态 Worker 的运行时变量补救。
- Supabase 的安全边界应放在 RLS、RPC 权限和数据库函数上。
- API key 错误先用脚本验证，不要盲目改前端交互。
- CI 失败要看完整日志，截图里的摘要常常只显示最后一层错误。
- `wrangler deploy` 失败多数是 Cloudflare token/account 配置问题，而不是 Next 构建问题。
- 移动端 UI 不要让组件默认隐藏，除非产品上确实有这个意图。
- 生产环境只保留一条可信部署链路，避免 Cloudflare 内置构建和 GitHub Actions 相互覆盖。

# 静态博客 DevOps 记录：Supabase 用户评论管理与 Cloudflare Workers 部署

本文记录在静态博客中增加匿名评论、评论审核后台，以及独立 Cloudflare Worker API 的部署过程。这个功能和点赞不同：点赞可以直接用浏览器调用 Supabase public RPC，而评论审核涉及管理员权限和 `service_role` key，必须放到服务端边缘函数里处理。

## 1. 最终架构

```mermaid
flowchart TD
  A["访客打开博客文章"] --> B["Next.js 静态页面"]
  B --> C["评论组件 CommentSection"]
  C --> D["Supabase public client"]
  D --> E["post_comments 插入 pending 评论"]
  E --> F["Supabase RLS"]

  G["管理员打开 /admin/comments"] --> H["评论审核页面"]
  H --> I["comments-api.chenchangchao.com"]
  I --> J["Cloudflare Worker: chenchangchao-comments-api"]
  J --> K["Supabase service_role key"]
  K --> L["读取/审核/隐藏/删除 post_comments"]
```

关键原则：

- 主站仍然是静态导出，部署到 `chenchangchao-cfpages`。
- 评论提交使用 Supabase anon key + RLS，只允许进入待审核队列。
- 评论审核使用独立 Worker API，不走 Next.js API Routes，因为 `output: "export"` 没有 Next 服务端运行时。
- `SUPABASE_SERVICE_ROLE_KEY` 只放在 Cloudflare Worker Secret 中，不能进入前端包。
- 管理页面 `/admin/comments` 是静态页面，管理员 Token 只保存在当前浏览器 `localStorage`。

## 2. Supabase 表设计

评论表使用 `post_comments`，核心字段：

```txt
id
post_slug
author_name
author_email
content
status
created_at
updated_at
user_agent
```

状态设计：

```txt
pending   待审核
approved  已通过
hidden    已隐藏
spam      垃圾评论
```

前台文章页只展示：

```txt
status = approved
```

新评论提交后默认进入：

```txt
status = pending
```

这样可以避免用户评论提交后立刻公开，给站点留出人工审核空间。

## 3. 为什么评论审核需要独立 Worker

这次项目是 Next.js 静态导出：

```ts
output: "export"
```

这意味着线上没有：

- Next.js API Routes
- Route Handlers
- Server Actions
- Node.js 服务端运行时

所以如果要做管理员审核，不能把 `service_role` key 放到 Next.js 前端，也不能依赖 `/api/*`。正确做法是单独部署一个 Cloudflare Worker：

```txt
chenchangchao-comments-api
```

Worker 负责：

- 校验 `Authorization: Bearer <ADMIN_TOKEN>`
- 使用 `SUPABASE_SERVICE_ROLE_KEY` 调 Supabase REST API
- 查询评论列表
- 修改评论状态
- 删除评论

## 4. Worker 配置

评论 API 的配置文件：

```bash
workers/comments-api/wrangler.toml
```

核心配置：

```toml
name = "chenchangchao-comments-api"
main = "src/index.ts"
compatibility_date = "2026-06-09"

[vars]
ALLOWED_ORIGIN = "https://chenchangchao.com"
SUPABASE_URL = "https://qfxwgtwssapfznhvctnf.supabase.co"
```

`SUPABASE_URL` 不是敏感信息，可以放在 `wrangler.toml` 中。

敏感信息必须使用 Worker Secret：

```bash
bunx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config workers/comments-api/wrangler.toml
bunx wrangler secret put ADMIN_TOKEN --config workers/comments-api/wrangler.toml
```

`ADMIN_TOKEN` 可以用下面命令生成：

```bash
openssl rand -base64 32
```

注意：执行 `wrangler secret put` 时，如果提示：

```txt
? Enter a secret value:
```

直接粘贴密钥并回车即可。终端通常不会显示输入内容，这是正常的。

## 5. Worker 部署

部署命令：

```bash
bunx wrangler deploy --config workers/comments-api/wrangler.toml
```

部署成功输出类似：

```txt
Uploaded chenchangchao-comments-api
Deployed chenchangchao-comments-api triggers
https://chenchangchao-comments-api.<account>.workers.dev
Current Version ID: ...
```

曾出现两个 warning：

```txt
Because 'workers_dev' is not in your Wrangler file, it will be enabled for this deployment by default.
Because your 'workers.dev' route is enabled and your 'preview_urls' setting is not in your Wrangler file, Preview URLs will be enabled for this deployment by default.
```

这不影响功能，只是说明 Worker 默认还暴露 `*.workers.dev` 和 Preview URL。后续如果只想暴露自定义域名，可以在 `wrangler.toml` 增加：

```toml
workers_dev = false
preview_urls = false
```

## 6. 绑定自定义域名

目标域名：

```txt
comments-api.chenchangchao.com
```

Cloudflare Dashboard 操作路径：

1. 进入 `Workers & Pages`
2. 打开 Worker：`chenchangchao-comments-api`
3. 进入 `Domains`
4. 点击 `Add Domain`
5. 输入 `comments-api.chenchangchao.com`
6. 保存

绑定后，Cloudflare 会自动处理 DNS 与证书。

测试命令：

```bash
curl https://comments-api.chenchangchao.com/comments
```

如果返回：

```json
{"error":"Unauthorized"}
```

这不是失败，而是说明：

- 自定义域名已经打到 Worker。
- Worker 正常运行。
- 鉴权逻辑生效。
- 请求没有带 `ADMIN_TOKEN`，所以被拒绝。

带 Token 测试：

```bash
curl "https://comments-api.chenchangchao.com/comments?status=pending" \
  -H "Authorization: Bearer <ADMIN_TOKEN>"
```

如果返回：

```json
[]
```

说明 API、域名、Worker Secret、Supabase 连接都已经正常。

## 7. 管理后台页面

管理后台地址：

```txt
https://chenchangchao.com/admin/comments
```

功能：

- 输入管理员 Token
- 按状态加载评论
- 审核通过
- 隐藏评论
- 标记垃圾
- 删除评论

Token 只保存在当前浏览器：

```txt
localStorage
```

不会写入站点代码，也不会提交到 Git。

## 8. `/admin/comments` 线上 404 排查

评论 API 部署完成后，曾出现：

```txt
https://comments-api.chenchangchao.com/comments
=> {"error":"Unauthorized"}
```

以及带 Token：

```txt
=> []
```

这说明 API 已经正常。但打开：

```txt
https://chenchangchao.com/admin/comments
```

仍然返回 404。

最终原因不是 Cloudflare Worker API，也不是自定义域名，而是主站静态页面代码还没有提交到 GitHub。

本地状态显示：

```txt
?? src/app/admin/comments/page.tsx
?? src/components/comment-section.tsx
?? src/lib/comments.ts
?? workers/
```

也就是说：

- 本地有 `/admin/comments` 页面。
- `bun run build` 本地可以生成该路由。
- 但这些文件还没有进入 Git 提交。
- GitHub Actions 部署的是远程 `main` 上的旧版本。
- 线上主站自然找不到 `/admin/comments`。

本地验证：

```bash
bun run build
```

构建路由中出现：

```txt
○ /admin/comments
```

随后只提交评论相关文件，避免把图片优化、文章草稿等无关改动混入：

```bash
git add package.json \
  'src/app/blog/[slug]/page.tsx' \
  src/app/admin/comments/page.tsx \
  src/components/comment-section.tsx \
  src/lib/comments.ts \
  workers/comments-api/src/index.ts \
  workers/comments-api/wrangler.toml

git commit -m "Add comment moderation workflow"
git push origin main
```

GitHub Actions 部署完成后，`/admin/comments` 恢复正常。

## 9. 与之前 Cloudflare/GitHub 双构建冲突的关系

这次新增了一个 Cloudflare Worker，但它和之前的“双构建冲突”不是一回事。

之前的问题是同一个主站 Worker：

```txt
chenchangchao-cfpages
```

同时被两套系统部署：

1. GitHub Actions + Wrangler
2. Cloudflare Dashboard 连接 Git 仓库后的内置构建

两套系统会互相覆盖，导致最后上线的不一定是配置正确的版本。

这次评论 API 是另一个 Worker：

```txt
chenchangchao-comments-api
```

它的职责不同：

- `chenchangchao-cfpages`：主站静态资源，仍由 GitHub Actions 部署。
- `chenchangchao-comments-api`：评论审核 API，独立 Worker，可以手动用 Wrangler 部署。

所以不需要为了评论 API 停掉 GitHub Actions，也不要重新开启主站的 Cloudflare 内置 Git 构建。

推荐保持：

```txt
主站：GitHub Actions -> wrangler deploy -> chenchangchao-cfpages
评论 API：bunx wrangler deploy --config workers/comments-api/wrangler.toml -> chenchangchao-comments-api
```

只要两个 Worker 名称不同，就不会互相覆盖。

## 10. 常用命令

部署评论 API：

```bash
bun run deploy:comments-api
```

等价于：

```bash
bunx wrangler deploy --config workers/comments-api/wrangler.toml
```

设置 Supabase service role key：

```bash
bunx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config workers/comments-api/wrangler.toml
```

设置管理员 Token：

```bash
bunx wrangler secret put ADMIN_TOKEN --config workers/comments-api/wrangler.toml
```

测试未鉴权请求：

```bash
curl https://comments-api.chenchangchao.com/comments
```

预期：

```json
{"error":"Unauthorized"}
```

测试已鉴权请求：

```bash
curl "https://comments-api.chenchangchao.com/comments?status=pending" \
  -H "Authorization: Bearer <ADMIN_TOKEN>"
```

预期：

```json
[]
```

构建主站并确认管理页存在：

```bash
bun run build
```

构建输出中应包含：

```txt
○ /admin/comments
```

## 11. 经验总结

- 静态博客可以做评论，但审核能力必须通过独立服务端能力承载。
- 匿名评论适合个人站点的轻量互动，先审核再展示比直接公开更稳。
- `service_role` key 只能放在服务端环境，例如 Cloudflare Worker Secret。
- `Unauthorized` 不一定是坏事；对于受保护 API，它通常表示路由和鉴权都已经跑起来了。
- 自定义域名返回 `Unauthorized`，比 DNS 错误、404、SSL 错误都更接近成功。
- API 成功不代表主站页面已上线；主站页面仍然要提交到 GitHub 并等待 GitHub Actions 部署。
- 本地 `bun run build` 可以确认静态路由是否生成，但线上是否存在取决于远程 `main` 是否包含这些文件。
- 评论 API 和主站是两个 Worker，名称不同就不会发生部署覆盖。
- 不要重新启用主站 Cloudflare 内置 Git 构建，避免再次和 GitHub Actions 冲突。

## 12. README 清理记录

评论系统部署完成后，曾发现 `README.md` 中混入了大量个人终端流水账与临时调试记录，包括：

- Wrangler OAuth 登录 URL。
- 本机终端用户名与机器名。
- 一次性 `state`、`code_challenge` 等 OAuth 参数。
- 评论 Worker secret 配置过程的完整命令输出。
- 早期项目设想、旧技术栈和已经不用的脚手架命令。

这些内容虽然没有直接暴露真实 secret 值，但不适合出现在公开仓库 README 中。处理原则：

- `README.md` 只保留项目介绍、技术栈、本地开发、部署入口和安全边界。
- 具体排障过程、部署流水、踩坑记录放入 `DevOpsLog.md`。
- 真实密钥、连接串、Token、OAuth 临时链接和完整终端登录输出不进入仓库。
- 命令示例使用占位符，例如 `<ADMIN_TOKEN>`，避免复制真实值。

这次清理后，README 变成公开项目入口文档；DevOpsLog 继续承担运维备忘录职责。

# 静态博客 DevOps 记录：AI 音频朗读方案

本文记录为 `src/app/blog/[slug]` 下的 Markdown 博客增加类似公众号「朗读」能力的方案。最初尝试 Cloudflare Workers AI TTS，但中文长文效果不稳定，并且会返回 WAV 等需要额外处理的格式；最终改为本地使用免费的 `edge-tts` 批量生成 MP3，再作为静态资源发布。

## 1. 最终方案

```txt
文章 Markdown -> 清洗正文 -> edge-tts -> mp3 文件 -> 文章 frontmatter -> 静态播放器
```

选择 Edge TTS 的原因：

- 不需要昂贵的 TTS API。
- 生成结果是 MP3，适合直接作为静态资源发布。
- 声音质量比浏览器 Web Speech API 更稳定。
- 生成动作发生在本地或构建前，不需要把密钥放到浏览器。

## 2. 数据模型

不新增数据库，只在文章 frontmatter 中记录音频信息：

```yaml
audio:
  src: "/static/audio/blog/example.mp3"
  provider: "Edge-TTS"
  voice: "zh-CN-XiaoxiaoNeural"
```

文章页构建时读取 `audio.src`，如果存在就展示播放器；如果不存在，不影响原文章渲染。

## 3. 生成脚本

脚本入口：

```bash
scripts/generate-post-audio.mjs
```

单篇文章：

```bash
bun run generate:post-audio -- <slug> --dry-run
bun run generate:post-audio -- <slug> --force
```

批量刷新所有文章：

```bash
bun run generate:post-audio:all
```

脚本职责：

- 读取 `src/app/blog/[slug]/*.md`
- 使用 `gray-matter` 解析 frontmatter，但不朗读 `title`、`category`、`description` 等文档元信息
- 清理 Markdown 语法、图片、视频、HTML 标签和富媒体符号
- 移除 `链接：...`、`来源：...`、`著作权：...`、裸 URL 等不适合朗读的内容
- 调用 `edge-tts --voice zh-CN-XiaoxiaoNeural --file <txt> --write-media <mp3>`
- 默认输出到 `public/static/audio/blog/<slug>.mp3`
- 自动写回文章 frontmatter

## 4. prebuild 自动刷新

`package.json` 中的 `prebuild` 会尝试批量刷新音频：

```bash
bun run generate:post-audio:all -- --skip-missing-edge
```

刷新策略：

- 如果音频文件不存在，生成。
- 如果 Markdown 比音频新，重新生成。
- 如果音频比 Markdown 新，跳过。
- 如果使用 `--force`，强制重新生成。
- 如果构建环境没有安装 `edge-tts`，使用 `--skip-missing-edge` 跳过，不阻塞 GitHub Actions。

这个设计让本地开发时可以自动刷新音频，同时避免 CI 因缺少 `edge-tts` 失败。

## 5. 安装 Edge TTS

本机需要安装：

```bash
pipx install edge-tts
```

或使用 Python 环境：

```bash
pip install edge-tts
```

确认可用：

```bash
edge-tts --voice zh-CN-XiaoxiaoNeural -f text.txt --write-media test.mp3
```

## 6. 存储策略

当前默认输出到：

```txt
public/static/audio/blog/
```

优点：

- 实现简单。
- 不需要额外数据库。
- 不需要 R2 或 Supabase Storage。
- 静态导出后直接随主站发布。

注意：

- 音频会进入 Git 仓库，文章很多时仓库体积会增长。
- 后续如果音频数量变多，可以迁移到 Cloudflare R2，并让 frontmatter 指向 `audio.chenchangchao.com`。

## 7. 与现有部署的关系

音频朗读不改变现有部署边界：

```txt
主站：GitHub Actions -> chenchangchao-cfpages
评论 API：Wrangler -> chenchangchao-comments-api
音频生成：本地 edge-tts 或 prebuild
音频存储：public/static/audio，后续可迁移 R2
```

注意：

- 不要把 TTS 改成浏览器直接调用第三方 API。
- 不要把本地试验用的 `text.txt`、`text2.txt`、根目录测试 MP3 提交到仓库。
- 迁移到 R2 后，不再提交 `public/static/audio/blog/*.mp3`，只提交文章 frontmatter 中的远程音频 URL。

## 8. 后续优化方向

- 支持自定义不同文章的 voice。
- 支持 R2 自动上传，避免音频撑大 Git 仓库。
- 支持 `/admin/audio` 页面选择文章后一键生成音频。
- 支持更细的文本清洗规则，例如跳过版权声明、外部引用和广告语。

# 静态博客 DevOps 记录：文章朗读音频迁移到 Cloudflare R2

## 1. 背景

文章朗读功能最初把音频输出到：

```txt
public/static/audio/blog/
```

这个方案实现简单，但随着文章数量增加，MP3 会持续撑大 Git 仓库。音频属于大体积二进制对象，不适合长期放在源码仓库里。

最终选择：

```txt
Markdown 文章 -> Edge TTS 生成 MP3 -> 上传 Cloudflare R2 -> frontmatter 写入 R2 公网 URL
```

这样 Git 仓库只保存 Markdown 和音频 URL，音频文件由 R2 承载。

## 2. R2 存储边界

推荐约定：

```txt
R2 Bucket: audiobucket
Public Domain: https://audio.chenchangchao.com
Object Prefix: blog/
Object Example: blog/reading-note-time-management.mp3
```

文章 frontmatter 写成：

```yaml
audio:
  src: "https://audio.chenchangchao.com/blog/reading-note-time-management.mp3"
  provider: "Edge-TTS"
  voice: "zh-CN-XiaoxiaoNeural"
```

不需要额外数据库。Supabase 或 PostgreSQL 只适合存评论、点赞、播放统计等结构化数据，不适合直接存放音频二进制文件。

## 3. Cloudflare 操作步骤

创建 R2 bucket：

```bash
bunx wrangler r2 bucket create audiobucket
```

在 Cloudflare Dashboard 中给 R2 bucket 绑定自定义域名：

```txt
audio.chenchangchao.com
```

绑定后确认域名可以公开访问 R2 对象。音频是公开资源，不需要鉴权。

## 4. 本地环境变量

本机生成和上传音频前设置：

```bash
export R2_AUDIO_BUCKET=audiobucket
export R2_AUDIO_PUBLIC_URL=https://audio.chenchangchao.com
export R2_AUDIO_PREFIX=blog
```

如果只生成某一篇：

```bash
bun run generate:post-audio:r2 -- reading-note-time-management --force
```

如果批量刷新所有文章：

```bash
bun run generate:post-audio:r2:all -- --force
```

脚本行为：

- 清理 Markdown，移除 frontmatter、链接、图片、视频、HTML 标签、LaTeX 公式和富媒体符号。
- 使用 `edge-tts` 生成 MP3。
- 临时音频写入 `.cache/audio/blog/`。
- 使用 Wrangler 上传到远程 R2。
- 把文章 frontmatter 的 `audio.src` 改成 R2 公网 URL。

关键踩坑：

- `wrangler r2 object put` 必须显式带 `--remote`。
- 如果没有 `--remote`，Wrangler 可能操作本地模拟 R2，脚本看似上传成功，但 `https://audio.chenchangchao.com/...` 会返回 404。
- 浏览器播放器遇到这个 404 HTML 页面时，会报 `NotSupportedError: The element has no supported sources`。

检查方法：

```bash
curl -I https://audio.chenchangchao.com/blog/reading-note-time-management.mp3
```

正常结果应该是：

```txt
HTTP/2 200
content-type: audio/mpeg
```

如果仍然是 404，先重新执行远程上传；如果刚刚访问过 404，Cloudflare 可能短暂缓存错误结果，可以在 Cloudflare 中清理 `audio.chenchangchao.com` 对应路径缓存后再测。

## 5. R2 上传 403 权限问题

如果执行：

```bash
bun run generate:post-audio:r2:all -- --force
```

出现：

```txt
Failed to fetch /accounts/.../r2/buckets/.../objects/... - 403: Forbidden
Authentication error
It looks like you are authenticating Wrangler via a custom API token set in an environment variable.
```

说明脚本已经在访问远程 R2，但当前 shell 里的 `CLOUDFLARE_API_TOKEN` 权限不足。

常见原因：

- 这个 token 之前只用于部署 Worker Static Assets，只有 Workers 相关权限。
- R2 写入需要额外的 R2 Edit 权限。
- 如果 shell 中设置了 `CLOUDFLARE_API_TOKEN`，Wrangler 会优先使用它，`wrangler login` 的 OAuth 登录不会生效。

修复方式二选一：

```bash
# 方式 A：临时取消 token，改用 wrangler login
unset CLOUDFLARE_API_TOKEN
bunx wrangler login
```

然后重新上传。

或者创建新的 Cloudflare API Token，并至少包含：

```txt
Account - Workers R2 Storage - Edit
Account - Account Settings - Read
```

同时建议显式设置：

```bash
export CLOUDFLARE_ACCOUNT_ID=<your-account-id>
```

再执行 R2 上传。

## 6. R2 bucket 名称不一致

如果执行远程上传时出现：

```txt
The specified bucket does not exist.
```

说明 `R2_AUDIO_BUCKET` 和 Cloudflare Dashboard 里的真实 bucket 名不一致。

本次实际 bucket 名为：

```txt
audiobucket
```

所以应设置：

```bash
export R2_AUDIO_BUCKET=audiobucket
```

注意：

- `audio.chenchangchao.com` 需要绑定到 `audiobucket`。
- `blog/xxx.mp3` 不需要手动创建文件夹，R2 会把 `blog/` 当作对象 key 前缀。
- 如果脚本显示上传成功，但 Dashboard 中对象仍为空，优先检查是否误用了本地 R2、错误 bucket 名或错误 Cloudflare 账号。

## 7. Git 仓库策略

`.gitignore` 中忽略：

```txt
/.cache/
/public/static/audio/
/.wrangler/
```

原则：

- 不提交生成出来的 MP3。
- 不提交 `.wrangler/`，它只是 Wrangler/Miniflare 的本地模拟状态。
- 只提交文章 Markdown 中的 `audio.src` 远程地址。
- 如果之前已经提交过音频文件，需要从 Git 跟踪中移除，但不要删除 R2 上的正式音频。

## 8. 与 GitHub Actions 的关系

主站部署仍保持：

```txt
GitHub main -> GitHub Actions -> next build -> wrangler deploy -> Cloudflare Workers Static Assets
```

R2 音频上传接入 `prebuild`，但设置为“缺依赖就跳过”的安全模式：

```bash
bun run generate:post-audio:r2:all -- --skip-missing-edge --skip-missing-r2
```

这意味着：

- 本机或 CI 没有安装 `edge-tts` 时，跳过音频生成。
- 没有配置 `R2_AUDIO_BUCKET` 或 `R2_AUDIO_PUBLIC_URL` 时，跳过 R2 上传。
- 配置齐全时，会在构建前刷新远程音频并写回 frontmatter。

这个设计避免每次普通构建都因为缺少音频工具或 R2 凭据失败。仍然建议把正式音频刷新作为一个有意识的操作，因为：

- GitHub Actions 环境默认没有 `edge-tts`。
- R2 上传需要 Cloudflare 凭据。
- 音频生成是有副作用的生产操作，不应该每次普通构建都自动改远程对象。

推荐节奏：

```txt
写文章 -> 本地生成并上传 R2 -> 检查播放器 -> 提交 Markdown frontmatter -> GitHub Actions 部署主站
```

后续如果文章数量更多，可以单独增加一个手动触发的 GitHub Actions workflow，只负责安装 `edge-tts` 并上传 R2。

## 9. 2026-06-30：R2 音频上传最终修正与验证

本次最终确认音频已经成功上传到 R2，并可以通过自定义域名公开访问：

```bash
curl -I https://audio.chenchangchao.com/blog/essay-thoughts-triggered-by-a-heavy-rain.mp3
```

返回结果中的关键信息：

```txt
HTTP/2 200
content-type: audio/mpeg
content-length: 2675088
cache-control: public, max-age=31536000, immutable
cf-cache-status: HIT
```

这说明：

- R2 bucket `audiobucket` 中已经存在对应对象。
- `audio.chenchangchao.com` 已经正确绑定到 R2 公共访问域名。
- 对象返回的是 `audio/mpeg`，浏览器 `<audio>` 可以直接播放。
- `cf-cache-status: HIT` 表示 Cloudflare 边缘缓存已经命中，后续访问不需要每次回源 R2。

### 本次踩坑点

1. bucket 名称必须使用真实的 R2 bucket 名。

   本次 Dashboard 中的 bucket 是：

   ```txt
   audiobucket
   ```

   所以配置必须是：

   ```bash
   R2_AUDIO_BUCKET=audiobucket
   ```

   之前如果使用类似 `chenchangchao-blog-audio` 的旧名称，会出现：

   ```txt
   The specified bucket does not exist.
   ```

2. `CLOUDFLARE_API_TOKEN` 会覆盖 Wrangler OAuth 登录态。

   如果 shell 中存在权限不足的 `CLOUDFLARE_API_TOKEN`，Wrangler 会优先使用它，即使已经执行过：

   ```bash
   bunx wrangler login
   ```

   也仍然可能报：

   ```txt
   403: Forbidden
   Authentication error
   ```

   为了避免旧 token 干扰，R2 音频脚本统一通过 `env -u CLOUDFLARE_API_TOKEN` 启动：

   ```json
   {
     "generate:post-audio:r2": "env -u CLOUDFLARE_API_TOKEN node scripts/generate-post-audio.mjs --upload-r2",
     "generate:post-audio:r2:all": "env -u CLOUDFLARE_API_TOKEN node scripts/generate-post-audio.mjs --all --upload-r2"
   }
   ```

3. `wrangler login` 不是环境变量。

   `bunx wrangler login` 是一次本机 OAuth 登录，认证状态由 Wrangler 保存在本机，不应该写入 `.env.local` 或 Git 仓库。需要写入 `.env.local` 的只有非敏感的 R2 音频配置：

   ```bash
   R2_AUDIO_BUCKET=audiobucket
   R2_AUDIO_PUBLIC_URL=https://audio.chenchangchao.com
   R2_AUDIO_PREFIX=blog
   ```

4. 构建流程要允许 Edge TTS 暂时失败。

   `edge-tts` 依赖访问微软语音服务，可能因为 DNS、代理或网络原因失败。为了不让普通 `bun run build` 被音频生成卡死，`prebuild` 使用安全参数：

   ```bash
   bun run generate:post-audio:r2:all -- --skip-missing-edge --skip-missing-r2
   ```

   当前脚本语义：

   - 未安装 `edge-tts`：跳过。
   - Edge TTS 网络失败：跳过并输出一行摘要。
   - 未配置 R2：跳过。
   - 已有新鲜音频：跳过。
   - 手动 `--force` 且环境正常：重新生成、上传 R2、写回 frontmatter。

### 当前推荐工作流

新增或更新文章后：

```bash
bun run generate:post-audio:r2 -- <slug> --force
curl -I https://audio.chenchangchao.com/blog/<slug>.mp3
bun run build
git add .
git commit -m "update post audio"
git push
```

判断成功的标准：

- `curl -I` 返回 `HTTP/2 200`。
- `content-type` 是 `audio/mpeg`。
- 文章 Markdown frontmatter 中 `audio.src` 指向 `https://audio.chenchangchao.com/blog/<slug>.mp3`。
- 页面播放器不再报 `The element has no supported sources`。

## 10. 2026-06-30：Edge TTS 朗读 LaTeX 公式的处理

文章中出现数学公式后，原始 Markdown 里的 `$...$`、`$$...$$`、`\(...\)`、`\[...\]` 会进入朗读文本。Edge TTS 会把 `$` 识别成货币符号，导致音频中出现“美元”等错误读法；同时 `\mu`、`\frac`、`\gamma` 这类 LaTeX 命令也不适合直接朗读。

本次处理策略：

- 朗读音频不读公式本身，只读正文解释。
- 在 `scripts/generate-post-audio.mjs` 中新增 LaTeX 清洗步骤，先移除公式块，再做 Markdown 清洗。
- 覆盖的公式形态包括：
  - `$$...$$`
  - `$...$`
  - `\(...\)`
  - `\[...\]`
  - `\begin{...}...\end{...}`
  - 残留的 `\mu`、`\text`、`\frac` 等 LaTeX 命令

验证方式：

```bash
bun run generate:post-audio -- essay-thoughts-triggered-by-a-heavy-rain --dry-run
```

检查 Preview 文本中不应再出现 `$`、`\mu`、`\theta`、`\gamma`、`\frac` 等原始公式符号。

注意：

- 当前策略是“跳过公式”，不是“把公式转成自然语言解释”。
- 如果文章非常依赖公式含义，建议在正文中额外写一句自然语言解释，例如“这里的意思是表面能越低，水滴越不容易铺展”。
- 生成过的旧音频需要手动重新生成并上传 R2：

```bash
bun run generate:post-audio:r2 -- essay-thoughts-triggered-by-a-heavy-rain --force
curl -I https://audio.chenchangchao.com/blog/essay-thoughts-triggered-by-a-heavy-rain.mp3
```

## 11. 2026-07-03：首页背景色与顶部动画模式设置

本次给个人网站增加了类似 Colab 的轻量「设置」能力：用户可以在右上角齿轮入口中切换主题、背景颜色和顶部 GIF 动画模式。动画素材来自：

```txt
public/static/anim/
```

功能目标不是做一个复杂主题系统，而是在静态导出站点中保留足够轻量、可持久化、可移动端适配的个性化外观能力。

### 11.1 主要架构

```mermaid
flowchart TD
  A["用户点击右上角设置"] --> B["ThemeToggle 设置弹窗"]
  B --> C["选择主题 / 背景色 / 动画模式"]
  C --> D["updateSiteAppearance"]
  D --> E["localStorage 持久化"]
  D --> F["documentElement dataset"]
  F --> G["globals.css CSS 变量生效"]
  E --> H["useSyncExternalStore 读取外观状态"]
  H --> I["SiteAppearance 渲染顶部 GIF 动画"]
```

文件分工：

- `src/lib/appearance.ts`
  - 定义背景色列表。
  - 定义动画模式、GIF 文件和移动方向。
  - 定义 localStorage key 和类型守卫。
- `src/components/theme-toggle.tsx`
  - 原本只是主题切换按钮，现在升级为设置弹窗。
  - 管理主题、背景颜色、动画模式三个配置区。
- `src/components/site-appearance.tsx`
  - 读取外观状态。
  - 同步 `document.documentElement.dataset`。
  - 渲染顶部固定动画轨道。
- `src/app/globals.css`
  - 根据 `data-bg-palette` 改写 CSS 变量。
  - 定义 GIF 横向移动动画。
  - 定义移动端动画轨道尺寸。
- `src/app/layout.tsx`
  - 用 `next/script` 在页面交互前恢复本地外观配置，减少闪烁。

当前动画模式配置：

```txt
关闭动画：不显示 GIF
猫咪模式：KINAKO.gif、MANEKI.gif，均从右往左
柯基犬模式：holiday_chocolatechip.gif 从右往左，holiday_oreo.gif 从左往右
螃蟹模式：christmas_crab.gif 从右往左
```

### 11.2 为什么用 `dataset + CSS 变量`

背景色切换没有直接在组件里到处拼 class，而是把状态落到根节点：

```txt
document.documentElement.dataset.bgPalette = "paper"
document.documentElement.dataset.animMode = "cats"
```

然后由全局 CSS 控制：

```css
:root[data-bg-palette="paper"]:not(.dark) {
  --background: #fbf7ef;
  --card: #fffdf8;
  --popover: #fffdf8;
  --muted: #f1eadf;
  --accent: #f1eadf;
  --border: #e8dccb;
}
```

这样做的好处：

- 和 shadcn/Tailwind 当前使用的 CSS 变量体系兼容。
- 页面主体仍然使用 `bg-background`、`text-foreground` 等既有 token。
- 不需要重写每个页面或每个卡片的背景色。
- 深色模式下可以单独维护对应 palette。

### 11.3 客户端状态与水合问题

最开始在 client component 初始化 state 时直接读取 `localStorage`：

```ts
const [background] = React.useState(getStoredBackground)
```

这会导致服务端渲染出来的是默认值，而客户端第一次渲染可能读到用户之前保存的值，例如：

```txt
Server: default
Client: sky
```

Next.js 会报 hydration mismatch。

最终方案是用 `useSyncExternalStore`：

```ts
export function useBackgroundPalette() {
  return React.useSyncExternalStore(
    subscribeToAppearanceChange,
    getStoredBackground,
    () => defaultBackgroundPalette
  )
}
```

关键点：

- server snapshot 永远返回默认值。
- client 首次水合先和服务端保持一致。
- 水合完成后再订阅 localStorage/custom event 并更新 UI。
- 手动更新外观时通过 `site-appearance-change` 事件通知组件重读状态。

### 11.4 初始化脚本不能直接写原生 `<script>`

曾遇到 Next.js 16 报错：

```txt
Encountered a script tag while rendering React component.
Scripts inside React components are never executed when rendering on the client.
```

原因是在 App Router 的 `layout.tsx` 中直接渲染：

```tsx
<script dangerouslySetInnerHTML={{ __html: themeScript }} />
```

修复方式：使用 Next 官方的 `next/script`：

```tsx
import Script from "next/script"

<Script id="site-theme-script" strategy="beforeInteractive">
  {themeScript}
</Script>
```

`beforeInteractive` 用于在 React hydration 前尽早把根节点的 theme/background/animation dataset 恢复好，避免页面加载时出现明显闪烁。

### 11.5 顶部 GIF 动画实现

动画不依赖 JavaScript 定时器，而是纯 CSS keyframes：

```css
.site-ambient-sprite--rtl {
  animation: site-ambient-rtl var(--sprite-duration, 20s) linear infinite;
}

@keyframes site-ambient-rtl {
  from {
    transform: translateX(calc(100vw + 6rem));
  }
  to {
    transform: translateX(-8rem);
  }
}
```

每个 GIF 通过 inline CSS variables 控制：

```ts
{
  "--sprite-delay": `${index * 4.5}s`,
  "--sprite-lane": `${-0.2 + (index % 2) * 0.35}rem`,
  "--sprite-duration": `${46 + index * 8}s`,
}
```

这个方案的特点：

- 不需要 requestAnimationFrame。
- 不引入额外动画库。
- GIF 图片本身仍然播放，容器再做横向位移动画。
- 每个文件可以显式声明方向，而不是依赖数组下标奇偶。

移动端适配：

```css
@media (max-width: 48rem) {
  .site-ambient-animation {
    top: 3.5rem;
    z-index: 40;
    height: 2.75rem;
  }

  .site-ambient-sprite {
    top: 0.1rem;
    height: 2.25rem;
  }
}
```

这里特意让移动端动画轨道在 header 下方，且 z-index 低于 header，避免挡住搜索和设置按钮。

### 11.6 移动端点击无响应的真实原因

曾以为是动画层挡住了点击。实际排查后发现有两个问题：

1. 移动端动画被隐藏。

   之前为了不挤导航写了：

   ```txt
   max-md:hidden
   ```

   所以手机端完全不显示动画。修复后去掉该 class，并为移动端单独设置轨道尺寸和位置。

2. 点击搜索后页面崩溃。

   搜索组件外层使用的是：

   ```tsx
   <Command.Dialog>
   ```

   但内部误用了 Radix 的：

   ```tsx
   <Dialog.Title />
   ```

   两者不是同一个 Dialog context，移动端点击搜索后报：

   ```txt
   DialogTitle must be used within Dialog
   ```

   修复方式：改成普通隐藏标题：

   ```tsx
   <h2 className="sr-only">全站搜索</h2>
   ```

   `Command.Dialog` 自身已经通过 `label="全站搜索"` 提供可访问名称。

### 11.7 验证方式

基础验证：

```bash
bun run lint
bun run build
```

因为项目是静态导出，预览应该使用：

```bash
bun run build
./node_modules/.bin/serve out -l 3015
```

移动端验证重点：

- 390x844 视口下动画容器不是 `display: none`。
- `.site-ambient-animation` 在移动端位于 header 下方。
- 搜索按钮点击后能打开 `全站搜索` 弹窗。
- 设置按钮点击后能打开 `设置` 弹窗。
- 浏览器 console 无 error/warning。

Playwright 检查过的关键结果：

```txt
wrapperDisplay: block
wrapperTop: 56px
wrapperHeight: 44px
spriteHeight: 36px
moved: true
console: 0 errors, 0 warnings
```

### 11.8 后续注意事项

- 不要在 render 阶段直接读取 `window`、`localStorage`、`document` 并影响首屏文本输出。
- 如果要新增动画模式，只改 `src/lib/appearance.ts` 中的配置即可。
- 动画轨道必须保持 `pointer-events: none`，避免遮挡导航交互。
- 移动端 fixed 元素要特别注意 z-index；header 应该永远高于装饰动画。
- `prefers-reduced-motion: reduce` 下应隐藏动画，尊重用户系统设置。
- `bun run build` 会触发图片优化脚本，可能带出 `public/static/images/*.webp` 的二进制改动；这类改动和外观设置功能本身无关，需要提交前单独判断是否保留。

## 12. 2026-12-25：点赞从 Supabase 迁移到自有云 PostgreSQL

### 12.1 背景

原点赞链路是「浏览器 → Supabase REST/RPC」：前端用 anon key 直连 `post_metrics` 表并调用 `increment_likes` RPC。这样静态站也能点赞，但数据库完全暴露给前端，且点赞数据散落在 Supabase 项目里。目标改成写入自有云数据库（`DATABASE_URL` 所在实例），并且单独建库。

### 12.2 新架构

```txt
浏览器 → /api/likes/:slug（同源 Worker 路由） → pg（cloudflare:sockets） → cfpages_likes.post_metrics
```

- 数据库：云服务器 `101.42.36.178:8964` 上的独立库 `cfpages_likes`，表 `post_metrics(slug pk, likes_count, created_at, updated_at)`。
- 写入：`insert ... on conflict (slug) do update set likes_count = post_metrics.likes_count + 1 returning likes_count`，单语句原子自增，不需要 RPC。
- 代码：`worker/likes.ts` + `worker/index.ts` 路由，`wrangler.toml` 增加 `compatibility_flags = ["nodejs_compat"]`、`run_worker_first` 加 `/api/likes/*`、`LIKES_RATE_LIMITER`（30 次/60 秒，键为 `slug:IP`）。
- 前端：`src/lib/likes.ts` 改为 `fetch('/api/likes/<slug>')`，`like-button.tsx` 无需改动；localStorage 去重逻辑保留。
- 历史数据：通过 Supabase REST 导出 `post_metrics`，按 slug upsert 进新库（29 篇文章 / 49 个赞）。

### 12.3 为什么把连接放在 Worker 而不是前端

Postgres 不能用 HTTP 直接从浏览器连。Worker 里用 `pg` + `pg-cloudflare`（Cloudflare 提供的 socket 垫片）通过 TCP 连库，连接串只存在于 Worker secret 与本地 `.dev.vars`，静态包里只剩同源相对路径。

### 12.4 验证记录

本地 `wrangler dev --config wrangler.dev.toml`（workerd 同样是 Cloudflare 运行时，走的是同一条 socket 路径）：

```txt
GET  /api/likes/fun_of_driving      -> {"likes":4}      迁移数据正确
GET  /api/likes/__test__            -> {"likes":0}      缺省为 0
POST 同源                            -> 1 → 2 → 3 …      并发 5 次后计数准确递增
POST 跨源 Origin                     -> 403
GET  /api/likes/..%2Fetc            -> 400
DELETE /api/likes/fun_of_driving     -> 405
连续 33 次 POST                      -> 30×200 + 3×429   限流生效
```

`bunx tsc --noEmit`、`bun run lint` 均通过。

### 12.5 后续注意

- 部署后必须在 Worker 上配置 `DATABASE_URL` secret，否则接口返回 503、前端保留静态兜底数字（按钮提示「稍后再试」）。
- 该 Postgres 实例当前对公网开放（`0.0.0.0:8964`），建议后续在安全组/防火墙收敛来源，或改用 Cloudflare Hyperdrive 统一出口并复用连接池。
- 点赞去重仍只靠浏览器 localStorage，换设备可重复点赞；如需严格防刷，再加 `(slug, fingerprint)` 唯一约束。
- 评论仍走 Supabase，`NEXT_PUBLIC_SUPABASE_*` 与 `scripts/assert-public-env-inlined.mjs` 暂时不能删。

### 12.6 2026-12-25 第二轮：去重、最小权限与传输加密排查

#### 一人一赞（替代 localStorage 单点信任）

- 新增 `post_likes(slug, visitor_id, created_at)`，主键 `(slug, visitor_id)`。
- Worker 首次收到点赞时下发 `cfpages_likes_visitor` cookie（HttpOnly、SameSite=Lax、1 年、随机 UUID）。
- 写入顺序：先 `insert into post_likes ... on conflict do nothing`，只有真的插入成功才给 `post_metrics` 加 1；否则返回当前计数并带 `counted:false`。
- `GET` 也返回 `liked`，所以换标签页、清 localStorage 都不会把按钮变回「未点赞」。

#### 最小权限账号

- 新建 `cfpages_app`（scram-sha-256 强密码），只有 `cfpages_likes` 库的 `connect` + 两张表的 `select/insert/update`，没有 `delete`、没有 DDL。
- `revoke connect on database cfpages_likes from public`，只保留 `cfpages_app` 和 `postgres`。
- Worker 连接串换成 `cfpages_app`，原来的 `postgres` 超级用户口令不再出现在任何配置里。

验证：app 账号可读写点赞、重复点返回 `counted:false`；`tsc`、`eslint` 通过。

#### 传输加密：结论是「服务端可以开，Worker 暂时用不了」

给 `ha-intelligence-pg` 生成自签证书（`postgres_data/cfpages_certs/`，10 年），`alter system set ssl = on` 后重启容器：

```txt
show ssl                              -> on
psql ...?sslmode=require              -> pg_stat_ssl.ssl = t
psql ...?sslmode=disable              -> 仍可连接（旧应用不受影响）
```

但 Worker 侧走 TLS 一定失败，服务端日志是 `SSL error: unexpected eof while reading`。用最小 workerd 脚本探测到根因：

```txt
SSLRequest reply: [83]                      # 服务端同意 SSL
ERROR: The `secureTransport` socket option must be set to 'starttls' for startTls to be used.
```

`pg-cloudflare` 内部调用 `connect()` 时不带 `secureTransport: 'starttls'`，而 workerd 不允许在 `startTls()` 时再补这个选项，所以这条路径目前在 Workers 上走不通（`startTls()` 传 `secureTransport` 也无效，必须在 `connect()` 时给）。

现状与后续：

- 服务端保持 `ssl = on`（明文仍兼容），其他客户端可以按需强制 TLS。
- Worker 目前用明文连库，靠「最小权限 + 强密码 + 非标准端口 + 限流」兜底。
- 真要让 Worker 走加密链路，正确姿势是 Cloudflare Hyperdrive（Worker 连本地 Hyperdrive 端点，Cloudflare 负责到源的加密与连接池），或在 Workers VPC 里通过 tunnel 访问私网库。

#### 公网暴露能收敛到什么程度

- Cloudflare Workers 的出口 IP 不是固定段，**无法用安全组按 IP 白名单收敛**，这一点和自建服务器调 API 不同。
- 所以「收敛」实际是：换最小权限角色 + 强口令 + 收回 `public` 的 connect + 应用层限流，真正的网络层隔离要等 Hyperdrive / Workers VPC。

#### 顺手记一个坑

清理测试数据时用了 `delete ... where slug like '__%'`，下划线在 LIKE 里是单字符通配符，等价于「匹配任意两字符开头的 slug」，把 29 篇真实数据一起删了。因为迁移刚做完、两个数据源都在，直接从 Supabase 的 `post_metrics` 重新 upsert 还原（29 篇 / 49 赞，与迁移前一致）。

教训：`LIKE` 里的 `_` 是通配符；清理测试数据用精确 `=` 或 `slug in (...)`；旧的 Supabase `post_metrics` 表先别删，留作回滚源。

#### 上线验证（2026-12-25）

Secret 配置：在项目根目录 `bunx wrangler secret put DATABASE_URL`，粘贴 `postgresql://cfpages_app:...@101.42.36.178:8964/cfpages_likes`（明文，不带 `sslmode`），wrangler 会自动上传新版本，无需额外 deploy。

线上实测（`https://chenchangchao.com`）：

```txt
GET  /api/likes/fun_of_driving      -> 200 {"likes":4,"liked":false}
POST /api/likes/<smoke>             -> 200 Set-Cookie ... HttpOnly; Secure; SameSite=Lax  {"likes":1,"counted":true}
POST 同 cookie                      -> {"likes":1,"counted":false}
GET  带 cookie                      -> {"liked":true}
POST 跨源 Origin                    -> 403
```

冒烟数据随后按精确 slug 删除，库内仍是 29 篇 / 49 个赞、`post_likes` 为空。

遗留待办：`cfpages_app` 口令已在聊天与终端记录中出现过一次，如需轮换，`scripts/init-likes-db.mjs` 带 `LIKES_APP_PASSWORD=<新口令>` 重跑即可，再 `wrangler secret put DATABASE_URL` 覆盖。

### 12.7 2026-12-25 第三轮：接入 Cloudflare Hyperdrive

#### 为什么上 Hyperdrive

上一轮发现 workerd + `pg-cloudflare` 无法走 TLS（`connect()` 不带 `secureTransport: 'starttls'` 就被拒），Worker 到源库是明文。Hyperdrive 把这段接管：Worker 连本地端点，Cloudflare 负责连接池、以及到源库的 TLS。

```txt
浏览器 --HTTPS--> Worker --本地端点--> Hyperdrive --TLS--> 101.42.36.178:8964 (cfpages_likes)
```

#### 配置

```bash
bunx wrangler hyperdrive create cfpages-likes \
  --origin-host 101.42.36.178 --origin-port 8964 --database cfpages_likes \
  --origin-user cfpages_app --origin-password <app-password> \
  --sslmode require --caching-disabled --origin-connection-limit 5 \
  --binding HYPERDRIVE --update-config
```

- Hyperdrive ID：`f7e7f7cd72c04d119dbc79e80d7e7a85`
- `--caching-disabled`：Hyperdrive 默认缓存 SELECT 结果（最长 60s），会让「刚点完赞刷新变少」，点赞场景必须关。
- `--origin-connection-limit`：合法区间是 5–20，填 3 会直接报错 `Invalid connection limit specified: (3)`。
- `--sslmode require`：源库是自签证书，`require` 只加密不校验证书，正好可用；要校验得用 `verify-ca` + `--ca-certificate-id` 上传自签 CA。
- `--update-config` 这次**没有**把绑定写进 `wrangler.toml`，手动补的 `[[hyperdrive]]`。

#### 代码改动

`worker/likes.ts` 新增 `resolveConnectionString()`：有 `HYPERDRIVE` 绑定就用 `env.HYPERDRIVE.connectionString`，否则回落到 `DATABASE_URL`。本地 `wrangler.dev.toml` 不加 hyperdrive 绑定，开发时仍直连 `.dev.vars`。

#### 验证

```txt
GET  /api/likes/fun_of_driving   -> 200 {"likes":4,"liked":false}
POST 临时 slug                   -> 200 {"likes":1,"counted":true} + Set-Cookie
POST 同 cookie                   -> {"likes":1,"counted":false}
GET  带 cookie                   -> {"liked":true}
```

源库侧确认链路真的加密了：

```sql
select usename, client_addr, ssl from pg_stat_activity ... where usename='cfpages_app';
-- cfpages_app | 172.71.244.84 (Cloudflare) | t
```

`wrangler hyperdrive get f7e7f7cd72c04d119dbc79e80d7e7a85` 显示 `caching.disabled = true`、`mtls.sslmode = require`、`origin_connection_limit = 5`。

#### 注意

- Hyperdrive 是账号级资源，GitHub Actions 用的 `CLOUDFLARE_API_TOKEN` 需要包含 Hyperdrive 的读权限，否则 CI 部署会因为解析绑定失败；如果 CI 报权限错误，去 token 里补 `Account → Hyperdrive → Read`。
- 之后想更彻底地把库从公网撤掉，可以配 Workers VPC（cloudflared tunnel + `--service-id`），Hyperdrive 直接走私网。

### 12.8 2026-12-25：仓库转为公开后的安全盘点

仓库改为 public 后做了一次全历史扫描，结论：

- 从未提交过真实密钥：`DATABASE_URL`（含超级用户与 `cfpages_app` 口令）、`PRIVATE_POST_PASSWORD`、`PRIVATE_POST_SESSION_SECRET`、`ADMIN_TOKEN`、`SUPABASE_SERVICE_ROLE_KEY` 的值在全部提交中均无命中；`.env.local` / `.dev.vars` 始终在 `.gitignore` 内。
- 仓库里的 Supabase anon key 是设计上公开的（本就打进前端包），不算新增暴露。
- **已知暴露**：`essay-weekly-review-2026WK31.md`、`essay-weekly-review-2026WK32.md` 两篇 `private: true` 文章的正文完整存在于仓库中（自 `c2d9d5b Add password-protected private posts` 起），站点上的密码保护只是运行时校验，GitHub 上可直接读全文。

当前决定（2026-12-25）：保持公开、暂不处理。

后续若要修复，两条路：

1. 仓库改回 private（最省事，历史不动）。
2. 保持公开并清理：把正文移出仓库（保留 frontmatter、正文放到被忽略的源目录，`scripts/sync-private-posts.mjs` 从那里读取），再用 `git filter-repo --path <两篇文件>` 重写历史并 force push，同时轮换文章访问密码（历史里的旧口令若曾出现需一并替换）。

#### 口令轮换（2026-12-25）

`cfpages_app` 的口令在调试聊天/终端里出现过一次，做了一次完整轮换，四处必须同时改，少一处就会 503：

```bash
# 1) 数据库侧（管理员连接，脚本会 alter role password）
DATABASE_URL=postgresql://postgres:<admin>@host:port/postgres \
LIKES_APP_PASSWORD=<新口令> node scripts/init-likes-db.mjs

# 2) Hyperdrive 的源库口令（改完 modified_on 会变）
bunx wrangler hyperdrive update f7e7f7cd72c04d119dbc79e80d7e7a85 --origin-password <新口令>

# 3) Worker 兜底 secret
printf '%s' "postgresql://cfpages_app:<新口令>@host:port/cfpages_likes" | bunx wrangler secret put DATABASE_URL

# 4) 本地 .dev.vars / .env.local
```

验证：

```txt
新口令 psql 登录            -> cfpages_app 登录成功
旧口令 psql 登录            -> password authentication failed
线上 GET  /api/likes/...    -> 200 {"likes":4,...}
线上 POST + 同 cookie 再点   -> counted:true / counted:false
```

注意 `wrangler hyperdrive update` 偶发 `fetch failed`（网络抖动），重试一次即可。

轮换后旧口令建立的长连接**不会自动断开**（Hyperdrive 侧连接池复用），2026-12-25 手动清理过一次，标准做法是终止 `cfpages_app` 的全部会话，让它用新口令重连：

```sql
select count(pg_terminate_backend(pid)) from pg_stat_activity where usename = 'cfpages_app';
```

清理后 `GET /api/likes/...` 仍返回 200，Hyperdrive 自动重连，无需重启 Worker。

## 13. 2026-12-25：双语文章的双音轨朗读

中文音色读英文段落口音很重（`zh-CN-XiaoxiaoNeural` 读丘吉尔演讲尤其明显）。解决办法是让中英各走一条音轨，用各自语言的音色，播放器里可以切换。

### 13.1 数据约定

`audio` 增加可选 `tracks` 数组，`audio.src` 仍指向默认（中文）轨道，老文章不受影响：

```yaml
audio:
  src: 'https://audio.chenchangchao.com/blog/<slug>.mp3'
  provider: Edge-TTS
  voice: zh-CN-XiaoxiaoNeural
  duration: '5:26'
  tracks:
    - label: 中文译文
      src: 'https://audio.chenchangchao.com/blog/<slug>.mp3'
      voice: zh-CN-XiaoxiaoNeural
      duration: '5:26'
    - label: English original
      src: 'https://audio.chenchangchao.com/blog/<slug>-en.mp3'
      voice: en-GB-OliverNeural
      duration: '3:54'
```

`schema`：`src/components/article-audio-player.tsx` 的 `ArticleAudio` / `ArticleAudioTrack`；解析在 `src/app/blog/[slug]/page.tsx` 的 `normalizeAudioTracks`。没有 `tracks` 时播放器只渲染单轨，接口保持兼容。

### 13.2 生成命令

```bash
bun run generate:post-audio:r2 -- <slug> --split-tracks --force
```

- `--split-tracks`：按段落（以及混合引用块里的行）判断语言，中文段进 `<slug>.mp3`，英文段进 `<slug>-en.mp3`，分别用 `--voice`（默认晓晓）和 `--voice-en`（默认 `en-GB-OliverNeural`）合成。
- 判断规则：一行里拉丁字母数 > 中日韩字符数就算英文行；`<figure>` / `<div>` 等纯 HTML 块整体丢弃，不会把图注念进去。
- 生成完自动上传两条对象并回写 `tracks`。

### 13.3 两个坑

1. **edge-tts 偶发 `NoAudioReceived`**：微软接口对连续请求会间歇性返回空音频，同一段文字重试就能成功，不是文本问题。脚本里已加 3 次重试（间隔 6s、12s），失败才计入跳过。
2. **gray-matter 默认按 80 列折行**，长 URL 会被写成 `src: >-` 折行形式。`writeAudioFrontmatter` 已改为 `matter.stringify(..., { lineWidth: -1 })`，保持单引号单行，和站内其他文章一致。

### 13.4 验证

```bash
curl -sI https://audio.chenchangchao.com/blog/<slug>.mp3     # 200 audio/mpeg
curl -sI https://audio.chenchangchao.com/blog/<slug>-en.mp3  # 200 audio/mpeg
```

页面 `<audio>` 旁应出现两枚轨道按钮，切换后时长、音色说明跟着变。
