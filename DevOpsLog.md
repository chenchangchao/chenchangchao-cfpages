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
