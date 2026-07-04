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

