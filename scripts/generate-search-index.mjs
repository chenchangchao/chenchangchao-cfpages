import fs from "node:fs"
import path from "node:path"
import matter from "gray-matter"

const rootDir = process.cwd()
const blogDir = path.join(rootDir, "src/app/blog")
const imagesDir = path.join(rootDir, "public/static/images")
const outputPath = path.join(rootDir, "public/search-index.json")

const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"])
const videoExtensions = new Set([".mp4", ".webm", ".mov", ".m4v"])

const albumCopy = {
  "nanjing-damodong 2": {
    title: "南京达摩洞",
    description: "一苇渡江的传说、山路与江风，留下一段安静的出走。",
    location: "江苏 南京 达摩洞",
  },
  "nanjing-yanziji 2": {
    title: "南京燕子矶",
    description: "沿江而行，水面、岩壁和城市边缘共同铺开一段开阔的午后。",
    location: "江苏 南京 燕子矶",
  },
  "qiandeng 2": {
    title: "千灯古镇",
    description: "桥、河道、石板路和古镇日光，适合慢慢走，也适合慢慢看。",
    location: "江苏 苏州 千灯古镇",
  },
}

function walkFiles(directory, predicate) {
  if (!fs.existsSync(directory)) return []

  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name)

    if (entry.name.startsWith(".")) return []
    if (entry.isDirectory()) return walkFiles(entryPath, predicate)
    if (!entry.isFile()) return []

    return predicate(entryPath) ? [entryPath] : []
  })
}

function asString(value) {
  return typeof value === "string" ? value : undefined
}

function asTags(value) {
  if (Array.isArray(value)) {
    return value
      .filter((item) => typeof item === "string" || typeof item === "number")
      .map(String)
  }

  if (typeof value === "string") {
    return value
      .split(/[,，]/)
      .map((tag) => tag.trim())
      .filter(Boolean)
  }

  return []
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

function getSlugFromBlogFile(filePath) {
  const relativePath = path.relative(blogDir, filePath)
  const parsedPath = path.parse(relativePath)

  if (relativePath.startsWith(`[slug]${path.sep}`)) {
    return parsedPath.name
  }

  return path.join(parsedPath.dir, parsedPath.name).replaceAll(path.sep, "/")
}

function getRouteFromBlogFile(filePath) {
  return `/blog/${encodeURI(getSlugFromBlogFile(filePath))}`
}

function getDate(data) {
  return (
    asString(data.updated_at) ||
    asString(data.created_at) ||
    asString(data.date) ||
    undefined
  )
}

function formatTitle(value) {
  return value
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function formatAlbumTitle(folderName) {
  return formatTitle(folderName.replace(/\s+\d+$/, ""))
}

function isMediaFile(filePath) {
  const extension = path.extname(filePath).toLowerCase()
  return imageExtensions.has(extension) || videoExtensions.has(extension)
}

function toPublicSrc(relativePath) {
  return `/static/images/${relativePath.split(path.sep).map(encodeURIComponent).join("/")}`
}

function buildArticleIndex() {
  const markdownFiles = walkFiles(blogDir, (filePath) =>
    [".md", ".mdx"].includes(path.extname(filePath).toLowerCase())
  )

  return markdownFiles.flatMap((filePath) => {
    const source = fs.readFileSync(filePath, "utf8")
    const { data, content } = matter(source)
    if (data.private === true) return []
    const slug = getSlugFromBlogFile(filePath)
    const title = asString(data.title) || formatTitle(slug)
    const description = asString(data.description) || ""
    const category = asString(data.category) || ""
    const tags = asTags(data.tags)
    const text = stripMarkdown(content)

    return [{
      id: `article:${slug}`,
      type: "article",
      title,
      description,
      category,
      tags,
      url: getRouteFromBlogFile(filePath),
      date: getDate(data),
      content: text.slice(0, 12000),
    }]
  })
}

function buildMediaIndex() {
  if (!fs.existsSync(imagesDir)) return []

  return fs
    .readdirSync(imagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => {
      const albumPath = path.join(imagesDir, entry.name)
      const mediaFiles = walkFiles(albumPath, isMediaFile)

      if (mediaFiles.length === 0) return null

      const album = albumCopy[entry.name] || {
        title: formatAlbumTitle(entry.name),
        description: "时间画廊中的影像记录。",
        location: "时间画廊",
      }
      const firstImage = mediaFiles.find((filePath) =>
        imageExtensions.has(path.extname(filePath).toLowerCase())
      )
      const mediaTitles = mediaFiles
        .map((filePath) => formatTitle(path.basename(filePath)))
        .filter(Boolean)

      return {
        id: `gallery:${entry.name}`,
        type: "gallery",
        title: album.title,
        description: album.description,
        category: "时间画廊",
        tags: [album.title, album.location, "相册", "图片", "视频"],
        url: `/blog/gallery#${encodeURIComponent(entry.name)}`,
        image: firstImage ? toPublicSrc(path.relative(imagesDir, firstImage)) : undefined,
        content: [
          album.title,
          album.description,
          album.location,
          entry.name,
          ...mediaTitles,
        ].join(" "),
      }
    })
    .filter(Boolean)
}

const searchIndex = [...buildArticleIndex(), ...buildMediaIndex()]

fs.mkdirSync(path.dirname(outputPath), { recursive: true })
fs.writeFileSync(outputPath, `${JSON.stringify(searchIndex, null, 2)}\n`)

console.log(`Generated ${searchIndex.length} search records at public/search-index.json`)
