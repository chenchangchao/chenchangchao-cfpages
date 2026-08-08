import fs from "node:fs"
import path from "node:path"
import matter from "gray-matter"
import RSS from "rss"

const rootDir = process.cwd()
const blogDir = path.join(rootDir, "src/app/blog/[slug]")
const outputPath = path.join(rootDir, "public/feed.xml")
const siteUrl = (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://chenchangchao.com").replace(/\/$/, "")

function asString(value) {
  return typeof value === "string" ? value : undefined
}

function toDate(value) {
  if (value instanceof Date) return value
  if (typeof value !== "string") return undefined

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function stripMarkdown(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[\s>*+-]*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/[*_~#>|[\](){}]/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function getPostDate(data) {
  return (
    toDate(data.updated_at) ||
    toDate(data.created_at) ||
    toDate(data.date) ||
    new Date(0)
  )
}

function readPosts() {
  if (!fs.existsSync(blogDir)) return []

  return fs
    .readdirSync(blogDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => {
      const slug = entry.name.replace(/\.md$/, "")
      const filePath = path.join(blogDir, entry.name)
      const source = fs.readFileSync(filePath, "utf8")
      const { data, content } = matter(source)
      if (data.private === true) return null
      const title = asString(data.title) || slug
      const description = asString(data.description) || stripMarkdown(content).slice(0, 180)
      const date = getPostDate(data)
      const url = `${siteUrl}/blog/${encodeURIComponent(slug)}`

      return { title, description, date, url }
    })
    .filter(Boolean)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
}

const posts = readPosts()
const feed = new RSS({
  title: "陈常超 | AI Application Developer",
  description: "陈常超的个人博客，记录 AI、阅读、生活与成长。",
  feed_url: `${siteUrl}/feed.xml`,
  site_url: siteUrl,
  language: "zh-CN",
  pubDate: posts[0]?.date,
  ttl: 60,
})

for (const post of posts) {
  feed.item({
    title: post.title,
    description: post.description,
    url: post.url,
    guid: post.url,
    date: post.date,
  })
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true })
fs.writeFileSync(outputPath, `${feed.xml({ indent: true })}\n`)

console.log(`Generated ${posts.length} RSS items at public/feed.xml`)
