## my website

### 项目介绍

本项目是一个基于Next.js的个人网站，包含个人简介、技能展示、项目展示、博客文章、联系信息等模块。网站采用响应式设计，适配不同设备，具有良好的用户体验。

### 技术栈

- React：前端框架
- React Router：路由管理
- Zustand：状态管理
- Fetch：HTTP请求库


### shadcn-ui
```bash
bunx --bun shadcn@latest init -t next
bunx shadcn@latest add button dropdown-menu
bun add lucide-react
bun add next-themes
bunx shadcn@latest add navigation-menu
bunx --bun shadcn@latest add carousel

```

### git actions
```bash
git add .
git commit -m "init"
git push origin dev
git branch 
git push origin dev0610
```

## resources
- https://dash.cloudflare.com/dcc5e7f097d3653d65d9f4d6e78eb88b/home/overview
- https://dash.cloudflare.com/dcc5e7f097d3653d65d9f4d6e78eb88b/workers/services/view/chenchangchao-cfpages/production/settings

## vitpress 创建一个新项目
```bash
cd packages
git clone https://github.com/TheDevLogger/shadcnui-tailwind-react-electron-starter
bun install
# 在vitepress 集成tailwindcss
bun add tailwindcss @tailwindcss/postcss7-compat postcss autoprefixer -D
bunx tailwindcss init
```

## sources
* [shadcn](https://ui.shadcn.com/)
* [https://github.com/alex8088/electron-vite](https://github.com/alex8088/electron-vite)
* [https://emersonbottero.github.io/vitepress-plugin-mermaid/guide/getting-started.html](https://emersonbottero.github.io/vitepress-plugin-mermaid/guide/getting-started.html)

The issue here is that the searchConfig object is not conforming to the expected type.

The error message indicates that the provider property should be either "local" or "algolia", but in your searchConfig object, it's defined as a string (provider: string).

To fix this, you should change the type of the provider property to a literal type, like this:

搜索定位神器algolia,
```typescript 
const searchConfig = {
  provider: "local" as const,
  options: {
    locales: { }
  }
}
```
### git operation
```bash
git clone git@github.com:chenchangchao/learn_git.git
git branch -av
git checkout -b mac-dev #等价于git branch mac-dev;git checkout mac-dev
git branch 

bun create next-app@latest . --ts --eslint --src-dir --use-bun  --tailwind --turbopack 
bunx --bun shadcn@latest add button
bunx --bun shadcn@latest init
bunx --bun shadcn@latest add button
git add .
git commit -m "add some code"
git push origin mac-dev
```

```bash
git init
git status
git add .
git commit -m "init"
git remote add origin git@github.com:chenchangchao/chenchangchao.com.git
git remote -v
# 首次推送建议加 -u，绑定本地 main 分支与远程 main 分支（后续推送可直接 git push）
git push -u origin main
```
- 我自己的个人网站设想 我的独立域名 chenchangchao.com 我的日志，博客，照片，视频，个人专属网站，参考对标小德德个人网站，https://novakdjokovic.com/en/ 功能特性，支持中英双语，合照，个人邮箱注册contact@chenchangchao.com

- 主要技术栈： pg,bun,vitepress,

- project,blog,
- landlord game,about driving,yuliang,wuao


## algolia search
- https://www.algolia.com/doc/api-reference/api-methods/search/
```bash
npx create-instantsearch-app@latest instantsearch-app \
    --name 'instantsearch-app' \
    --template 'InstantSearch.js' \
    --app-id 'your_appid' \
    --api-key 'your_apikey' \
    --index-name 'algolia_apparel_sample_dataset' \
    --attributes-to-display 'title,description' \
    --no-interactive \
    --image-attribute 'showcase_image'


npm start

bun add -D eslint prettier prettier-plugin-tailwindcss @typescript-eslint/parser @typescript-eslint/eslint-plugin

bun add -D @types/node @types/react @types/react-dom react-dom react react-router-dom

./node_modules/.bin/turbo run build --filter=@algolia/app-search-javascript-react-demo
./node_modules/.bin/tsc --version
./node_modules/.bin/tsc --noEmit --pretty
./node_modules/.bin/tsc --noEmit --pretty --allowJs --checkJs
./node_modules/.bin/tsc --init 
./node_modules/.bin/tsc --build 

bunx ts-node src/server.ts
bunx drizzle-kit generate
bunx drizzle-kit push 
bunx drizzle-kit push --schema=./db/schema.ts
bunx drizzle-kit studio

bun create next-app chen-blog-website --typescript --eslint --tailwind --src-dir --app --import-alias "@/*"
# or
bun dev
openssl rand -base64 32

pnpm init 
pnpm --package=typescript dlx tsc --init
pnpm i @prisma/client fastify fastify-zod zod-to-json-schema fastify-jwt
mkdir src
# initialise prisma
pnpx prisma init --datasource-provider mysql
# migrate the schema
pnpx prisma migrate dev --name init
```