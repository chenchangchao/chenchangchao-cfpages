import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import matter from "gray-matter"
import { marked } from "marked"
import katex from "katex"

const rootDir = process.cwd()
const postsDir = path.join(rootDir, "src/app/blog/[slug]")
const outputDir = path.join(rootDir, ".private-posts")
const bucket = process.env.R2_PRIVATE_POSTS_BUCKET || "chenchangchao-private-posts"
const shouldUpload = process.argv.includes("--upload")
const shouldSyncLocal = process.argv.includes("--local")
const wranglerBin = path.join(
  rootDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "wrangler.cmd" : "wrangler"
)

function extractHeadingText(rawText) {
  return rawText.replace(/<[^>]+>/g, "").trim()
}

function slugify(text) {
  return (
    text
      .normalize("NFKC")
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "section"
  )
}

function addHeadingIds(html) {
  const usedIds = new Map()
  return html.replace(/<(h[1-3])([^>]*)>(.*?)<\/\1>/gi, (full, tag, attrs, innerHtml) => {
    let id = slugify(extractHeadingText(innerHtml))
    const count = usedIds.get(id) ?? 0
    usedIds.set(id, count + 1)
    if (count > 0) id = `${id}-${count}`
    const preservedAttrs = attrs.replace(/\s*id=(?:"[^"]*"|'[^']*')/gi, "").trim()
    return `<${tag}${preservedAttrs ? ` ${preservedAttrs}` : ""} id="${id}">${innerHtml}</${tag}>`
  })
}

function renderKatex(source, displayMode) {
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

function renderMathInText(text) {
  return text
    .replace(/\\\[([\s\S]+?)\\\]/g, (_match, source) => renderKatex(source, true))
    .replace(/\$\$([\s\S]+?)\$\$/g, (_match, source) => renderKatex(source, true))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_match, source) => renderKatex(source, false))
    .replace(/(^|[^\\])\$([^\n$]+?)\$/g, (_match, prefix, source) => `${prefix}${renderKatex(source, false)}`)
}

function renderMathInHtml(html) {
  const protectedBlocks = []
  const tokenPrefix = "%%BLOG_MATH_PROTECTED_BLOCK_"
  const protectedHtml = html.replace(/<(pre|code|script|style)\b[\s\S]*?<\/\1>/gi, (match) => {
    const token = `${tokenPrefix}${protectedBlocks.length}%%`
    protectedBlocks.push(match)
    return token
  })
  const renderedHtml = protectedHtml
    .split(/(<[^>]+>)/g)
    .map((part) => (part.startsWith("<") ? part : renderMathInText(part)))
    .join("")
  return renderedHtml.replace(
    new RegExp(`${tokenPrefix}(\\d+)%%`, "g"),
    (_match, index) => protectedBlocks[Number(index)] || ""
  )
}

function renderMermaidBlocks(html) {
  return html.replace(
    /<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/gi,
    '<div class="mermaid-chart" data-mermaid-chart role="img" aria-label="Mermaid 流程图">$1</div>'
  )
}

function syncObject(filePath, slug) {
  const objectPath = `${bucket}/private-posts/${slug}.html`
  const locationArgs = shouldSyncLocal
    ? ["--local", "--persist-to", ".wrangler/state", "--config", "wrangler.dev.toml"]
    : ["--remote"]
  const result = spawnSync(
    wranglerBin,
    [
      "r2",
      "object",
      "put",
      objectPath,
      "--file",
      filePath,
      "--content-type",
      "text/html; charset=utf-8",
      ...locationArgs,
    ],
    { cwd: rootDir, encoding: "utf8", stdio: "pipe" }
  )

  if (result.status !== 0) {
    throw new Error(
      [
        `私密文章上传失败：${objectPath}`,
        result.stdout?.trim(),
        result.stderr?.trim(),
      ]
        .filter(Boolean)
        .join("\n")
    )
  }

  console.log(`${shouldSyncLocal ? "Synced locally" : "Uploaded"}: ${objectPath}`)
}

async function main() {
  if (!fs.existsSync(postsDir)) return
  fs.mkdirSync(outputDir, { recursive: true })

  const files = fs.readdirSync(postsDir).filter((file) => file.endsWith(".md"))
  let privatePostCount = 0

  for (const file of files) {
    const filePath = path.join(postsDir, file)
    const source = matter(fs.readFileSync(filePath, "utf8"))
    if (source.data.private !== true) continue

    const slug = path.basename(file, ".md")
    const rendered = await marked.parse(source.content)
    const html = addHeadingIds(renderMermaidBlocks(renderMathInHtml(rendered)))
    const outputPath = path.join(outputDir, `${slug}.html`)
    fs.writeFileSync(outputPath, `${html}\n`)
    privatePostCount += 1
    console.log(`Prepared: ${path.relative(rootDir, outputPath)}`)

    if (shouldUpload || shouldSyncLocal) syncObject(outputPath, slug)
  }

  const action = shouldSyncLocal ? "Synced locally" : shouldUpload ? "Synced" : "Prepared"
  console.log(`${action} ${privatePostCount} private post(s).`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
