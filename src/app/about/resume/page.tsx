"use client";

import { education, experiences } from "@/lib/site-data";
import {
  Check,
  Copy,
  Download,
  Mail,
  MapPin,
  MessageCircle,
} from "lucide-react";
import Image from "next/image";
import { useState } from "react";

type TimelineItem = {
  period: string;
  title: string;
  eyebrow: string;
  description: string;
  location: string;
};

const profileFacts = [
  "1991 年 12 月出生",
  "山东日照人",
  "AI 应用开发者",
  "读万卷书，行万里路",
];

const personalNotes = [
  {
    title: "读万卷书",
    description:
      "喜欢把阅读当成精神上的远行。技术、商业、传记、哲学、历史都会读一点，重要的不是堆砌知识，而是在不同作者那里借来一盏灯，照见自己的处境。",
  },
  {
    title: "行万里路",
    description:
      "也喜欢出去走走，看城市、山水、古镇、博物馆和普通人的生活。路上的风景常常比计划更有意思，那些偶然按下快门的瞬间，也会慢慢变成理解世界的材料。",
  },
  {
    title: "一介凡夫俗子",
    description:
      "没有把自己包装成什么宏大叙事里的主角。会焦虑，会犯错，会羡慕别人，也会在普通日子里认真生活。希望在平凡里保持一点诚实、善意和向上的劲。",
  },
];

const capabilities = [
  {
    title: "AI 数据应用",
    description:
      "把企业内部 SQL、文档、指标、评论、报表等数据封装为 LLM 可调用的工具和工作流。",
  },
  {
    title: "RAG 与知识库",
    description:
      "基于 PostgreSQL/pgvector、Embedding 和 LLM 构建检索增强问答、证据召回和报告生成能力。",
  },
  {
    title: "数据工程与自动化",
    description:
      "处理多源 API 数据采集、ETL、指标建模、数据质量校验、自动化日报和看板建设。",
  },
  {
    title: "全栈 Demo 落地",
    description:
      "使用 Next.js、Fastify、Bun、PostgreSQL、Cloudflare Pages 快速搭建可访问、可演示的 AI 产品原型。",
  },
];

const contactEmail = "contact@chenchangchao.com";

const timelineItems: TimelineItem[] = [
  ...education.map((item) => ({
    period: item.period,
    title: item.school,
    eyebrow: "教育",
    description: item.major,
    location: item.location,
  })),
  ...experiences.map((item) => ({
    period: item.period,
    title: item.company,
    eyebrow: "工作",
    description: item.role,
    location: item.location,
  })),
  {
    period: "2026.06",
    title: "上线个人网站",
    eyebrow: "个人项目",
    description:
      "把博客、照片、评论、点赞、搜索、音频朗读和自动化部署逐步串起来，让 chenchangchao.com 成为长期记录自己的公开工作台。",
    location: "苏州",
  },
  {
    period: "2026.07",
    title: "上线数字禅修室",
    eyebrow: "个人项目",
    description:
      "把技术练习和精神秩序放在一起，用一个更安静的数字空间承载阅读、沉思、复盘与自我整理。",
    location: "苏州",
  },
].sort((a, b) => a.period.slice(0, 7).localeCompare(b.period.slice(0, 7)));

export default function ResumePage() {
  const [emailCopied, setEmailCopied] = useState(false);

  async function copyEmail() {
    await navigator.clipboard.writeText(contactEmail);
    setEmailCopied(true);
    window.setTimeout(() => setEmailCopied(false), 2000);
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-16">
      <section className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
        <div>
          <p className="text-sm font-medium tracking-wider text-muted-foreground uppercase">
            About / Resume
          </p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-foreground md:text-5xl">
            陈常超
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-muted-foreground">
            1991 年 12 月出生，来自山东日照。现在主要关注 AI 应用开发、工程效率与个人知识系统建设。这个网站是我的长期试验田：记录技术，也记录生活；放下宏大叙事，也认真保存每一次具体的思考。
          </p>

          <div className="mt-6 flex flex-wrap gap-2">
            {profileFacts.map((fact) => (
              <span
                key={fact}
                className="rounded-full border border-border bg-muted/50 px-4 py-2 text-sm font-medium text-muted-foreground"
              >
                {fact}
              </span>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href={`mailto:${contactEmail}`}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
            >
              <Mail className="h-4 w-4" />
              联系我
            </a>
            <a
              href="/static/陈常超_简历.pdf"
              download
              className="inline-flex items-center gap-2 rounded-md border border-input bg-background px-4 py-2.5 text-sm font-medium shadow-sm transition hover:bg-accent hover:text-accent-foreground"
            >
              <Download className="h-4 w-4" />
              下载简历
            </a>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3 shadow-sm">
          <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-muted">
            <Image
              src="/static/images/myself.jpeg"
              alt="陈常超的个人照片"
              fill
              priority
              sizes="(min-width: 1024px) 420px, 100vw"
              className="object-cover"
            />
          </div>
        </div>
      </section>

      <section className="mt-12 rounded-2xl border border-border bg-card p-6 shadow-sm md:p-8">
        <div className="grid gap-8 md:grid-cols-[220px_1fr] md:items-center">
          <div className="mx-auto w-full max-w-[220px]">
            <div className="relative aspect-[686/840] overflow-hidden rounded-xl border border-border bg-white p-2">
              <Image
                src="/static/images/feishu-contact.png"
                alt="陈常超的飞书二维码"
                fill
                sizes="220px"
                className="object-contain p-2"
              />
            </div>
            <p className="mt-3 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <MessageCircle className="h-4 w-4" />
              扫码添加飞书
            </p>
          </div>

          <div>
            <p className="text-sm font-medium tracking-wider text-muted-foreground uppercase">
              Contact
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">保持联系</h2>
            <p className="mt-4 max-w-xl text-sm leading-7 text-muted-foreground">
              如果你想交流 AI 应用开发、数据工程或其他有意思的想法，可以扫描飞书二维码，也可以直接发邮件给我。
            </p>

            <div className="mt-6 flex max-w-xl flex-col gap-3 rounded-xl border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
              <a
                href={`mailto:${contactEmail}`}
                className="flex min-w-0 items-center gap-3 text-sm font-medium hover:text-primary"
              >
                <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{contactEmail}</span>
              </a>
              <button
                type="button"
                onClick={copyEmail}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium transition hover:bg-accent hover:text-accent-foreground"
                aria-label="复制邮箱地址"
              >
                {emailCopied ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {emailCopied ? "已复制" : "复制邮箱"}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-12 grid gap-8 border-y border-border py-8 md:grid-cols-3">
        {personalNotes.map((note) => (
          <article
            key={note.title}
            className="border-l border-border pl-5 first:border-l-0 first:pl-0 md:first:border-l md:first:pl-5"
          >
            <h2 className="text-xl font-bold text-foreground">{note.title}</h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              {note.description}
            </p>
          </article>
        ))}
      </section>

      <section className="mt-14">
        <div className="max-w-2xl">
          <p className="text-sm font-medium tracking-wider text-muted-foreground uppercase">
            Capabilities
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight">
            我能解决的问题
          </h2>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            我更擅长把业务问题拆成可以运行的系统：数据从哪里来，如何被清洗、检索、调用，最后如何变成一个真实可用的产品原型。
          </p>
        </div>

        <div className="mt-8 grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-2">
          {capabilities.map((item) => (
            <article key={item.title} className="bg-card p-6">
              <h3 className="text-xl font-bold tracking-tight">
                {item.title}
              </h3>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">
                {item.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-14">
        <div className="max-w-2xl">
          <p className="text-sm font-medium tracking-wider text-muted-foreground uppercase">
            Timeline
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight">
            时间轴：学习、工作与转身
          </h2>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            比起把履历拆成几个并排的模块，我更愿意把这些节点放在同一条线里。它们共同构成一个具体的人：读过书，打过工，写过代码，也在继续寻找更适合自己的生活方式。
          </p>
        </div>

        <div className="mt-8">
          {timelineItems.map((item, index) => (
            <div
              key={`${item.period}-${item.title}`}
              className="relative grid gap-4 pb-10 pl-10 last:pb-0 md:grid-cols-[180px_1fr] md:gap-8 md:pl-0"
            >
              {index !== timelineItems.length - 1 ? (
                <div className="absolute left-3 top-4 h-full w-px bg-border md:left-[195px]" />
              ) : null}

              <div className="md:pr-5 md:text-right">
                <p className="text-sm font-medium text-muted-foreground">
                  {item.period}
                </p>
              </div>

              <article className="relative">
                <span className="absolute -left-[2.1rem] top-1 flex size-7 items-center justify-center rounded-full border border-border bg-background md:-left-[2.4rem]">
                  <span className="size-2.5 rounded-full bg-foreground" />
                </span>
                <div className="rounded-xl border border-border bg-card/70 p-5 shadow-sm transition hover:bg-card">
                  <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    {item.eyebrow}
                  </p>
                  <h3 className="mt-2 text-xl font-bold tracking-tight">
                    {item.title}
                  </h3>
                  <p className="mt-3 text-sm leading-7 text-muted-foreground">
                    {item.description}
                  </p>
                  <p className="mt-4 flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                    <MapPin
                      className="size-4 shrink-0"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                    <span>{item.location}</span>
                  </p>
                </div>
              </article>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
