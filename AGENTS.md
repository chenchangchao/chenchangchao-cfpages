<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

OmniAvatar
title:OmniAvatar，融合自适应身体动画的高效音频驱动数字人视频生成
summary:
音频驱动的人体动画近年来取得了显著进展，但大多数现有方法主要集中在面部动作上，难以实现自然同步和流畅的全身动画生成，同时也缺乏对精细生成进行精确提示控制的能力。为了解决这些问题，我们提出了 OmniAvatar ——一种创新的音频驱动全身视频生成模型，在提升唇形同步精度和动作自然性的同时，实现更高质量的人体动画。

OmniAvatar 引入了一种逐像素多层次音频嵌入策略，能够更好地在潜在空间中捕捉音频特征，从而在多种场景中显著增强唇形同步表现。为了在有效融合音频特征的同时保留基础模型的提示驱动控制能力，我们采用了基于 LoRA 的训练方法。大量实验表明，OmniAvatar 在面部及半身视频生成方面均优于现有模型，能够实现精确的文本控制，广泛适用于播客、人机交互、动态场景以及演唱等多种应用场景的视频生成任务。
source:
	omni-avatar.github.io
https://arxiv.org/abs/2506.18866
https://github.com/Omni-Avatar/OmniAvatar
https://huggingface.co/OmniAvatar/OmniAvatar-14B





## git operation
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
我自己的个人网站设想
我的独立域名 chenchangchao.com
我的日志，博客，照片，视频，个人专属网站，参考对标小德德个人网站，https://novakdjokovic.com/en/
功能特性，支持中英双语，权限分级管理控制，superadmin,访客，普通注册用户，高级用户
博客留言评论点赞分享功能
注册分邮箱注册，微信，谷歌等第三方接口注册
专属域名，jing.chenchangchao.com,合照，聊天记录，我对jing的评价
个人邮箱注册hi@chenchangchao.com, research@chenchangchao.com

主要技术栈：
ui:shadcn
server:hono
ssr:next.js
database:postgresql
auth:next-auth
deploy:cloudflare
router:tanstack
visual:recharts

赚钱，赚钱，赚钱，靠钱生钱，INFP的性格不适合赚大钱
第一桶金，起步资金，第一代 从事engineer，
第二代从事finance，
第三代从事art

crack-code

## sources
<https://nextjs.org/docs/app/api-reference/cli/create-next-app>
<https://github.dev/timlrx/tailwind-nextjs-starter-blog/tree/main>

## algolia search
```bash
npx create-instantsearch-app@latest instantsearch-app \
    --name 'instantsearch-app' \
    --template 'InstantSearch.js' \
    --app-id 'PZ005H0SRU' \
    --api-key 'f4058cf9f024cd7292f76c8b34f2da82' \
    --index-name 'algolia_apparel_sample_dataset' \
    --attributes-to-display 'title,description' \
    --no-interactive \
    --image-attribute 'showcase_image'


npm start
```

i want to make a self  blog website ,and I have purchase two  cloud vitual machines,both of them are ubuntu system, one for deploy webserver and the other for database, and I have my own domain name chenchangchao.com,the main feature is as follow, can you tech me step by step to make it.
1. bun runtime with bun installed already
2.monorepo strucure,force to use eslint,prettier, unit test ,e2e test,and refer to this template https://github.com/timlrx/tailwind-nextjs-starter-blog, but avoid to use some low frequnecy npm pakcage for instance pliny, contentlayer,
3.monodb ,fastify, prisma as the backend, main fields includes slug ,title,content,datetime ,tag, isPubliced, 
4.next.js,markdown,mdx,shadcnui, tailwindcss,tanstack/query ,tanstack as the frontend
5.the backend and frontend share the same type definiation, and trpc for communication
6.reserve the admin routes, admin.chenchangchao.com to login as the admin to create,update,delete the post.
7.people can subsucribe or unscribe the post via email when I create new posts
8.the main content of my blog can be tech blog, philosophy,etc, and the type of content can be rich text, audio,video, etc.

in Phase 5, can you set up a separate  folder in apps/admin, and use next.js or tanstack router  or other tech stack to manage it,besides, the frontend and backend share the same type definiation

chen-website-gemini/
│  ├─ app/
│  ├─ index.tsx
│  |─ about.tsx
│  ├─ |─ blog/
│  |─ |─ [slug].tsx
│  ├─ |- projects/
│  ├─ |-[slug].tsx
│  ├─ |- tags/ 
│  │  ├─ [slug].tsx
│  ├─ components/
│  ├─ layout.tsx
│  ├─ page.tsx
│  ├─ api/
|  |  ├─ src/
│  │  │  ├─ index.ts
│  │  admin/
│  │  │  ├─ src/
│  │  │  ├─ components/
│  │  │  ├─ index.tsx
├─ package.json
├─ .gitignore
├─ README.md
└─ tsconfig.json


### cmd cli 
```bash 
bun create next-app@latest --typescript --eslint --tailwind --app-dir apps/web
bun create next-app@latest --typescript --eslint --tailwind --app-dir apps/api
bun create next-app@latest --typescript --eslint --tailwind --app-dir apps/admin
bun create next-app@latest --typescript --eslint --tailwind --app-dir packages/ui
bun create next-app@latest --typescript --eslint --tailwind --app-dir packages/app
bun create next-app@latest --typescript --eslint --tailwind --app-dir packages/eslint-config

cd apps/api 
./node_modules/.bin/prisma  --version
prisma init
prisma generate
prisma migrate dev
prisma studio
```

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
bun create next-app chen-blog-website --typescript --eslint --tailwind --src-dir --app --import-alias "@/*"
# or
bun dev
openssl rand -base64 32
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.


## git operation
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
我自己的个人网站设想
我的独立域名 chenchangchao.com
我的日志，博客，照片，视频，个人专属网站，参考对标小德德个人网站，https://novakdjokovic.com/en/
功能特性，支持中英双语，权限分级管理控制，superadmin,访客，普通注册用户，高级用户
博客留言评论点赞分享功能
注册分邮箱注册，微信，谷歌等第三方接口注册
个人邮箱注册hi@chenchangchao.com, research@chenchangchao.com

主要技术栈：
ui:shadcn
server:hono
ssr:next.js
database:postgresql
auth:next-auth
deploy:cloudflare
router:tanstack
visual:recharts

赚钱，赚钱，赚钱，靠钱生钱，INFP的性格不适合赚大钱
第一桶金，起步资金，第一代 从事engineer，
第二代从事finance，
第三代从事art

crack-code

## sources
<https://nextjs.org/docs/app/api-reference/cli/create-next-app>
<https://github.dev/timlrx/tailwind-nextjs-starter-blog/tree/main>

## algolia search
```bash
npx create-instantsearch-app@latest instantsearch-app \
    --name 'instantsearch-app' \
    --template 'InstantSearch.js' \
    --app-id 'PZ005H0SRU' \
    --api-key 'f4058cf9f024cd7292f76c8b34f2da82' \
    --index-name 'algolia_apparel_sample_dataset' \
    --attributes-to-display 'title,description' \
    --no-interactive \
    --image-attribute 'showcase_image'


npm start
```

## sources

https://www.algolia.com/doc/api-reference/api-methods/search/

```bash 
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
```

DATABASE_URL=mongodb://chenchangchao:L%40vepcm0916@101.42.36.178:27017/mydb?authSource=admin?directConnection=true&tls=false
NEXT_PUBLIC_API_URL=http://localhost:5002
ENV=DEVELOPMENT
SERVER_PORT=5002
SERVER_HOST=0.0.0.0
POSTGRES_URL=postgres://postgres:postgres@localhost:5432/postgres
MCP Principal
title:100行代码讲透MCP原理
summary:
	本文深入探讨MCP的原理、通信机制和编程模型本质之后，我们看到MCP不仅仅是一个简单的API或SDK，而是一个精心设计的协议，它：

1.采用client-host-server架构，支持多种服务器连接；
2.实现了有状态的双向RPC模型，结合了事件驱动特性；
3.提供了标准化的工具调用和资源访问机制；
4.支持动态能力协商和功能发现；
5.相比较MQ、API、WS，占据了独特的功能位置，专为AI应用与外部系统集成而优化；

正如我们通过100行代码看到的，MCP的核心原理并不复杂，但它的设计巧妙，这种深入理解将使我们能够超越简单的SDK使用，创建更强大、更灵活的AI应用集成方案。
source:
	https://mp.weixin.qq.com/s/0YZNEJmKJJioyzARt1idTA

Cloudflare Agents
title:来自 Cloudflare 开源的一套 AI 开发框架：Cloudflare Agents
summary:
	这是一个用于构建智能、有状态的 AI 智能体框架，让 AI 智能体能够在网络边缘持久化存在、思考和进化，开创了 AI 开发的新范式。
主要特性：

- 核心智能体框架支持状态管理和持久化内存
- 支持 WebSocket 实时通信功能
- 提供 HTTP 端点和路由能力
- 集成 React 钩子，方便前端开发
- AI 智能体支持休眠与唤醒机制，资源利用更高效
- 可在 Cloudflare 全球边缘网络上大规模运行

sources:
	github.com/cloudflare/agents
MathFoundationRL
title:Mathematical Foundations of Reinforcement Learning
summary:
	这本书名为《Mathematical Foundations of Reinforcement Learning》（强化学习数学基础），系统性强，内容循序渐进，并配有「视频」讲解，适合不同层次的学习者。

书中从最基本的概念讲起，如状态、动作、回报、价值函数等。

并逐步深入到更高级的算法，包括蒙特卡洛方法、时序差分学习（如Q-learning和Sarsa）、策略梯度方法（如REINFORCE），以及深度Q网络（DQN）等。

除了完整数学推导，还特别优化了讲解方式，力求基础友好但不失深度。

令人惊喜的是，该书的配套视频课程也已上线，完整内容涵盖：

- 30分钟强化学习综述
- 强化学习的基本概念（状态、动作、策略、奖励等）
- Bellman方程及最优性方程推导
- 价值迭代、策略迭代、蒙特卡洛方法、时序差分学习（TD-learning）
- 深度Q网络（DQN）、策略梯度方法（PG）、深度强化学习（Deep RL）

视频课程不仅是书籍的补充，还能帮助学习者更直观地理解数学概念，并将其转化为实际应用。

此外，所有代码和学习笔记均已开源，其中不乏Python、R、C++等多种语言的实现，许多业内大佬也贡献了高质量代码。

sources:	https://github.com/MathFoundationRL/Book-Mathematical-Foundation-of-Reinforcement-Learning

cookbook
title:openAI cookbook
sources:https://cookbook.openai.com/

AI Interview
title:后面试时代与 AI 刷题
sources:
https://www.ruanyifeng.com/blog/2024/10/ai-code-interview.html	
TRAE-agent
title:TRAE-agent，一个基于 LLM 的通用软件工程任务代理
summary:
目前还处于早期阶段。本项目用于执行通用的软件工程任务。它提供了一个强大的命令行界面，能够理解自然语言指令，并利用各种工具和LLM提供商来执行复杂的软件工程工作流。
✨ 功能特性
🌊 Lakeview：为智能体的每一步操作提供简短扼要的总结。
🤖 支持多LLM：可与 OpenAI 和 Anthropic 的官方 API 配合使用。
🛠️ 丰富的工具生态系统：支持文件编辑、bash命令执行、序列化思考等多种工具。
🎯 交互模式：提供对话式界面，便于迭代式开发。
📊 轨迹记录：详细记录智能体的所有行为，便于调试和分析。
⚙️ 灵活的配置：支持基于 JSON 的配置，并可通过环境变量进行设置。
🚀 安装简便：通过简单的 pip 命令即可安装。
sources:
	https://github.com/bytedance/TRAE-agent

DeepResearch
title:DeepResearch
summary:

	1. 论文：
（好一些的综述）arxiv.org/abs/2506.18096
（过于求全反而缺乏洞见的综述）arxiv.org/pdf/2506.12594
（评估方法，从报告质量和引用精度两个角度评估）arxiv.org/pdf/2506.11763

2. 适合上手的，开箱即用的 DeepResearch 项目：
（推荐，带UI，字节开源的基于LangGraph的DeepFlow）github.com/bytedance/deer-flow
（推荐，带UI，Gemini基于LangGraph的Deep Search实现，比较简单） github.com/google-gemini/gemini-fullstack-langgraph-quickstart
（没有UI，但是功能比较丰富）github.com/foreveryh/mentis/tree/main/super_agents/deep_research
（基于smolagents框架，比较简单）github.com/huggingface/smolagents/tree/main/examples/open_deep_research
（基于OpenAI Agents 库实现，比较简单） huggingface.co/spaces/mallocode200/Deep_Research_Assistant/blob/main/research_manager.py

大佬认为 DeepResearch 是企业RAG 知识库的下一个形态，并可调整思考深度，以在响应时间和回答完整性上权衡。对比来说，简单的知识问答场景价值不高，也非生产力场景。

