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
  C --> D["pnpm install / lint / next build"]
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
pnpm dev
```

或：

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
pnpm check:supabase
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
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm build
      - uses: cloudflare/wrangler-action@v3
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          command: deploy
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
pnpm build
pnpm start
```

或开发模式：

```bash
pnpm dev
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

## 11. 常用命令

本地开发：

```bash
pnpm dev
```

检查 Supabase key：

```bash
pnpm check:supabase
```

构建静态产物：

```bash
pnpm build
```

本地预览 `out`：

```bash
pnpm start
```

手动部署到 Cloudflare Workers：

```bash
pnpm build
npx wrangler deploy
```

触发 GitHub Actions：

```bash
git push origin main
```

## 12. 经验总结

- 静态导出不是「小型服务器」，而是彻底没有应用运行时。
- `NEXT_PUBLIC_*` 是构建期注入，部署后不能靠静态 Worker 的运行时变量补救。
- Supabase 的安全边界应放在 RLS、RPC 权限和数据库函数上。
- API key 错误先用脚本验证，不要盲目改前端交互。
- CI 失败要看完整日志，截图里的摘要常常只显示最后一层错误。
- `wrangler deploy` 失败多数是 Cloudflare token/account 配置问题，而不是 Next 构建问题。
- 移动端 UI 不要让组件默认隐藏，除非产品上确实有这个意图。

