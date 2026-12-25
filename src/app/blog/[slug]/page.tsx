import fs from "fs"
import path from "path"
import Link from "next/link"
import { notFound } from "next/navigation"
import matter from "gray-matter"
import { marked } from "marked"
import katex from "katex"
import { ArrowLeft, Calendar, ChevronLeft, ChevronRight, History, Tag } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { ArticleActions } from "@/components/article-actions"
import { CommentSection } from "@/components/comment-section"
import { ArticleAudioPlayer, type ArticleAudio, type ArticleAudioTrack } from "@/components/article-audio-player"
import { MarkdownContent } from "@/components/markdown-content"
import { PrivatePostContent } from "@/components/private-post-content"

type BlogPostFrontmatter = {
  title?: string
  description?: string
  category?: string
  date?: string
  created_at?: string
  updated_at?: string
  audio?: ArticleAudio
  private?: boolean
}

type HeadingItem = {
  id: string
  level: number
  text: string
}

type BlogPostNavItem = {
  slug: string
  title: string
  dateValue: number
}

const contentDir = path.join(process.cwd(), "src/app/blog/[slug]")

function getStringValue(value: unknown) {
  return typeof value === "string" ? value : undefined
}

function normalizeAudioTracks(value: unknown): ArticleAudioTrack[] | undefined {
  if (!Array.isArray(value)) return undefined

  const tracks = value
    .map((item): ArticleAudioTrack | undefined => {
      if (!item || typeof item !== "object") return undefined

      const track = item as Record<string, unknown>
      const src = getStringValue(track.src)
      if (!src) return undefined

      return {
        label:
          getStringValue(track.label) ||
          getStringValue(track.voice) ||
          "朗读",
        src,
        voice: getStringValue(track.voice),
        duration: getStringValue(track.duration),
      }
    })
    .filter((track): track is ArticleAudioTrack => Boolean(track))

  return tracks.length > 0 ? tracks : undefined
}

function normalizeAudioFrontmatter(value: unknown): ArticleAudio | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined

  const audio = value as Record<string, unknown>
  const src = getStringValue(audio.src)

  if (!src) return undefined

  return {
    src,
    title: getStringValue(audio.title),
    duration: getStringValue(audio.duration),
    provider: getStringValue(audio.provider),
    voice: getStringValue(audio.voice),
    tracks: normalizeAudioTracks(audio.tracks),
  }
}

function normalizeFrontmatter(data: Record<string, unknown>): BlogPostFrontmatter {
  return {
    title: getStringValue(data.title),
    description: getStringValue(data.description),
    category: getStringValue(data.category),
    date: getStringValue(data.date),
    created_at: getStringValue(data.created_at),
    updated_at: getStringValue(data.updated_at),
    audio: normalizeAudioFrontmatter(data.audio),
    private: data.private === true,
  }
}

function extractHeadingText(rawText: string) {
  return rawText
    .replace(/<[^>]+>/g, "")
    .trim()
}

function slugify(text: string) {
  const slug = text
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")

  return slug || "section"
}

function buildHeadingHref(id: string) {
  return `#${encodeURIComponent(id)}`
}

function getPostDateValue(frontmatter: BlogPostFrontmatter) {
  return new Date(
    frontmatter.updated_at || frontmatter.created_at || frontmatter.date || 0
  ).getTime()
}

function getBlogPostNavItems() {
  if (!fs.existsSync(contentDir)) return []

  return fs
    .readdirSync(contentDir)
    .filter((file) => file.endsWith(".md"))
    .map((file): BlogPostNavItem => {
      const filePath = path.join(contentDir, file)
      const fileContent = fs.readFileSync(filePath, "utf8")
      const { data } = matter(fileContent)
      const frontmatter = normalizeFrontmatter(data)
      const slug = file.replace(".md", "")

      return {
        slug,
        title: frontmatter.title || slug,
        dateValue: getPostDateValue(frontmatter),
      }
    })
    .sort((a, b) => b.dateValue - a.dateValue)
}

function buildToc(html: string) {
  const headingPattern = /<(h[1-3])(?:\s+[^>]*)?>(.*?)<\/\1>/gi
  const headings: HeadingItem[] = []
  const usedIds = new Map<string, number>()

  let match: RegExpExecArray | null
  while ((match = headingPattern.exec(html))) {
    const level = Number(match[1].slice(1))
    const text = extractHeadingText(match[2])
    let id = slugify(text)

    if (!id) continue

    const count = usedIds.get(id) ?? 0
    usedIds.set(id, count + 1)
    if (count > 0) id = `${id}-${count}`

    headings.push({ id, level, text })
  }

  return headings
}

function addHeadingIds(html: string) {
  const headingPattern = /<(h[1-3])([^>]*)>(.*?)<\/\1>/gi
  const usedIds = new Map<string, number>()

  return html.replace(headingPattern, (fullMatch, tag, attrText, innerHtml) => {
    const text = extractHeadingText(innerHtml)
    let id = slugify(text)
    if (!id) return fullMatch

    const count = usedIds.get(id) ?? 0
    usedIds.set(id, count + 1)
    if (count > 0) id = `${id}-${count}`

    const preservedAttrs = attrText
      .replace(/\s*id=(?:"[^"]*"|'[^']*')/gi, "")
      .trim()
    const attrs = preservedAttrs ? ` ${preservedAttrs}` : ""

    return `<${tag}${attrs} id="${id}">${innerHtml}</${tag}>`
  })
}

function renderKatex(source: string, displayMode: boolean) {
  try {
    return katex.renderToString(source, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    })
  } catch {
    return displayMode ? `$$${source}$$` : `$${source}$`
  }
}

function renderMathInText(text: string) {
  return text
    .replace(/\\\[([\s\S]+?)\\\]/g, (_match, source: string) =>
      renderKatex(source, true)
    )
    .replace(/\$\$([\s\S]+?)\$\$/g, (_match, source: string) =>
      renderKatex(source, true)
    )
    .replace(/\\\(([\s\S]+?)\\\)/g, (_match, source: string) =>
      renderKatex(source, false)
    )
    .replace(/(^|[^\\])\$([^\n$]+?)\$/g, (_match, prefix: string, source: string) =>
      `${prefix}${renderKatex(source, false)}`
    )
}

function renderMathInHtml(html: string) {
  const protectedBlocks: string[] = []
  const tokenPrefix = "%%BLOG_MATH_PROTECTED_BLOCK_"

  const protectedHtml = html.replace(
    /<(pre|code|script|style)\b[\s\S]*?<\/\1>/gi,
    (match) => {
      const token = `${tokenPrefix}${protectedBlocks.length}%%`
      protectedBlocks.push(match)
      return token
    }
  )

  const renderedHtml = protectedHtml
    .split(/(<[^>]+>)/g)
    .map((part) => (part.startsWith("<") ? part : renderMathInText(part)))
    .join("")

  return renderedHtml.replace(
    new RegExp(`${tokenPrefix}(\\d+)%%`, "g"),
    (_match, index: string) => protectedBlocks[Number(index)] || ""
  )
}

function renderMermaidBlocks(html: string) {
  return html.replace(
    /<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/gi,
    '<div class="mermaid-chart" data-mermaid-chart role="img" aria-label="Mermaid 流程图">$1</div>'
  )
}

export async function generateStaticParams() {
  if (!fs.existsSync(contentDir)) return []
  
  const files = fs.readdirSync(contentDir)
  return files
    .filter((file) => file.endsWith(".md"))
    .map((file) => ({
      slug: file.replace(".md", ""),
    }))
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const filePath = path.join(contentDir, `${slug}.md`)

  if (!fs.existsSync(filePath)) {
    notFound()
  }

  const fileContent = fs.readFileSync(filePath, "utf8")
  const { data, content } = matter(fileContent)
  const frontmatter = normalizeFrontmatter(data)
  const isPrivate = frontmatter.private === true
  const rawHtml = isPrivate
    ? ""
    : renderMermaidBlocks(renderMathInHtml(await marked.parse(content)))
  const htmlWithIds = isPrivate ? "" : addHeadingIds(rawHtml)
  const toc = isPrivate ? [] : buildToc(htmlWithIds)
  const posts = getBlogPostNavItems()
  const currentPostIndex = posts.findIndex((post) => post.slug === slug)
  const previousPost = currentPostIndex > 0 ? posts[currentPostIndex - 1] : undefined
  const nextPost =
    currentPostIndex >= 0 && currentPostIndex < posts.length - 1
      ? posts[currentPostIndex + 1]
      : undefined
  const title = frontmatter.title || slug

  return (
    <div className="mx-auto max-w-screen-2xl px-4 sm:px-6">
      <article className="mx-auto grid max-w-7xl gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <section className="space-y-8">
          <Link href="/blog" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground mb-2 group">
            <ArrowLeft className="mr-2 h-4 w-4 transition-transform group-hover:-translate-x-1" />
            返回博客列表
          </Link>

          <div className="space-y-4 border-b border-border/60 pb-6">
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="capitalize">
                <Tag className="mr-1 h-3 w-3" />
                {frontmatter.category || "Tech"}
              </Badge>
            </div>
            
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl text-center">
              {title}
            </h1>

            <div className="flex flex-wrap items-center text-sm text-muted-foreground gap-x-6 gap-y-2">
              <span className="flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-primary/70" />
                发布于 {frontmatter.created_at || frontmatter.date}
              </span>

              {frontmatter.updated_at && (
                <span className="flex items-center gap-1.5 bg-accent/40 px-2 py-0.5 rounded-md border border-border/40 text-xs text-foreground/80">
                  <History className="h-3.5 w-3.5 text-amber-500" />
                  最后更新于 {frontmatter.updated_at}
                </span>
              )}
            </div>

            {!isPrivate && frontmatter.description && (
              <p className="text-base text-muted-foreground pt-2 border-t border-dashed border-border/40 mt-2">
                {frontmatter.description}
              </p>
            )}
          </div>

          {!isPrivate && frontmatter.audio && (
            <ArticleAudioPlayer audio={frontmatter.audio} articleTitle={title} />
          )}

          {isPrivate ? (
            <PrivatePostContent slug={slug} title={title} />
          ) : (
            <>
              <div className="overflow-hidden rounded-3xl border border-border/40 bg-card/60 p-6 shadow-sm shadow-border/10 backdrop-blur supports-backdrop-filter:bg-card/30">
                <div className="prose dark:prose-invert prose-blue max-w-none prose-h2:text-center prose-h3:text-center prose-headings:scroll-mt-28 prose-pre:bg-muted prose-pre:border prose-pre:border-border/60">
                  <MarkdownContent html={htmlWithIds} />
                </div>
              </div>

              <ArticleActions slug={slug} title={title} initialLikes={0} />
              <CommentSection slug={slug} />
            </>
          )}

          <nav className="grid gap-4 border-t border-border/60 pt-8 sm:grid-cols-2" aria-label="文章翻页">
            {previousPost ? (
              <Link
                href={`/blog/${previousPost.slug}`}
                className="group flex min-h-28 items-center gap-4 rounded-lg border border-border/60 bg-card/40 p-5 transition-colors hover:border-primary/40 hover:bg-accent/20"
              >
                <ChevronLeft className="h-6 w-6 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-1 group-hover:text-foreground" />
                <div className="min-w-0">
                  <div className="text-sm text-muted-foreground">上一篇</div>
                  <div className="mt-2 line-clamp-2 text-lg font-semibold leading-snug group-hover:text-primary">
                    {previousPost.title}
                  </div>
                </div>
              </Link>
            ) : (
              <div className="flex min-h-28 items-center gap-4 rounded-lg border border-dashed border-border/60 p-5 text-muted-foreground">
                <ChevronLeft className="h-6 w-6 shrink-0" />
                <div>
                  <div className="text-sm">上一篇</div>
                  <div className="mt-2 text-lg font-semibold">已经是第一篇</div>
                </div>
              </div>
            )}

            {nextPost ? (
              <Link
                href={`/blog/${nextPost.slug}`}
                className="group flex min-h-28 items-center justify-end gap-4 rounded-lg border border-border/60 bg-card/40 p-5 text-right transition-colors hover:border-primary/40 hover:bg-accent/20"
              >
                <div className="min-w-0">
                  <div className="text-sm text-muted-foreground">下一篇</div>
                  <div className="mt-2 line-clamp-2 text-lg font-semibold leading-snug group-hover:text-primary">
                    {nextPost.title}
                  </div>
                </div>
                <ChevronRight className="h-6 w-6 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-foreground" />
              </Link>
            ) : (
              <div className="flex min-h-28 items-center justify-end gap-4 rounded-lg border border-dashed border-border/60 p-5 text-right text-muted-foreground">
                <div>
                  <div className="text-sm">下一篇</div>
                  <div className="mt-2 text-lg font-semibold">已经是最后一篇</div>
                </div>
                <ChevronRight className="h-6 w-6 shrink-0" />
              </div>
            )}
          </nav>
        </section>

        {!isPrivate && <aside className="hidden lg:sticky lg:top-28 lg:block lg:max-h-[calc(100vh-8rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain">
          <div className="space-y-4 rounded-3xl border border-border/50 bg-background/90 p-5 text-sm shadow-sm shadow-border/10 backdrop-blur supports-backdrop-filter:bg-background/90">
            <div className="text-xs uppercase tracking-[0.24em] text-muted-foreground">文章大纲</div>
            {toc.length > 0 ? (
              <nav className="space-y-3">
                {toc.map((item) => (
                  <a
                    key={item.id}
                    href={buildHeadingHref(item.id)}
                    className={`block rounded-lg px-3 py-2 transition-colors hover:bg-accent/10 hover:text-foreground ${item.level === 1 ? "font-semibold" : item.level === 2 ? "pl-4" : "pl-6 text-muted-foreground"}`}
                  >
                    {item.text}
                  </a>
                ))}
              </nav>
            ) : (
              <p className="text-sm text-muted-foreground">暂无大纲节点。</p>
            )}
          </div>
        </aside>}
      </article>
    </div>
  )
}
