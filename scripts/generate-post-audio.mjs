import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import matter from "gray-matter"

const rootDir = process.cwd()
const postsDir = path.join(rootDir, "src/app/blog/[slug]")
const defaultOutputDir = path.join(rootDir, "public/static/audio/blog")
const defaultR2OutputDir = path.join(rootDir, ".cache/audio/blog")
const defaultVoice = "zh-CN-XiaoxiaoNeural"
const defaultProvider = "Edge-TTS"
const defaultR2Prefix = "blog"

loadLocalEnvFile(path.join(rootDir, ".env.local"))

function loadLocalEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return

  const source = fs.readFileSync(filePath, "utf8")

  for (const line of source.split(/\r?\n/)) {
    const trimmedLine = line.trim()
    if (!trimmedLine || trimmedLine.startsWith("#")) continue

    const separatorIndex = trimmedLine.indexOf("=")
    if (separatorIndex <= 0) continue

    const key = trimmedLine.slice(0, separatorIndex).trim()
    const rawValue = trimmedLine.slice(separatorIndex + 1).trim()
    const value = rawValue.replace(/^(['"])(.*)\1$/, "$2")

    if (!process.env[key]) {
      process.env[key] = value
    }
  }
}

function printUsage() {
  console.log(`
Usage:
  bun run generate:post-audio -- <slug> [options]
  bun run generate:post-audio -- --all [options]

Options:
  --all                 Generate audio for every markdown post.
  --dry-run             Print cleaned reading text without generating audio.
  --force               Regenerate even when audio is newer than markdown.
  --skip-missing-edge   Skip generation when edge-tts is unavailable or fails.
  --skip-missing-r2     Skip R2 upload when R2 env is not configured.
  --out-dir <path>      Output directory. Default: public/static/audio/blog
  --voice <voice>       Edge TTS voice. Default: ${defaultVoice}
  --upload-r2           Upload generated audio to Cloudflare R2.
  --r2-bucket <bucket>  R2 bucket name. Default: R2_AUDIO_BUCKET env.
  --r2-public-url <url> Public R2 origin. Default: R2_AUDIO_PUBLIC_URL env.
  --r2-prefix <prefix>  R2 object key prefix. Default: ${defaultR2Prefix}

Examples:
  bun run generate:post-audio -- reading-note-time-management --dry-run
  bun run generate:post-audio -- reading-note-time-management --force
  bun run generate:post-audio -- --all --skip-missing-edge
  bun run generate:post-audio -- --all --upload-r2 --force
`)
}

function parseArgs(argv) {
  const args = {
    slug: undefined,
    all: false,
    dryRun: false,
    force: false,
    skipMissingEdge: false,
    skipMissingR2: false,
    outDir: defaultOutputDir,
    explicitOutDir: false,
    voice: process.env.EDGE_TTS_VOICE || defaultVoice,
    uploadR2: false,
    r2Bucket: process.env.R2_AUDIO_BUCKET,
    r2PublicUrl: process.env.R2_AUDIO_PUBLIC_URL,
    r2Prefix: process.env.R2_AUDIO_PREFIX || defaultR2Prefix,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]

    if (!args.slug && !arg.startsWith("--")) {
      args.slug = arg
      continue
    }

    if (arg === "--all") {
      args.all = true
      continue
    }

    if (arg === "--dry-run") {
      args.dryRun = true
      continue
    }

    if (arg === "--force") {
      args.force = true
      continue
    }

    if (arg === "--skip-missing-edge") {
      args.skipMissingEdge = true
      continue
    }

    if (arg === "--skip-missing-r2") {
      args.skipMissingR2 = true
      continue
    }

    if (arg === "--out-dir") {
      args.outDir = path.resolve(rootDir, argv[index + 1] || "")
      args.explicitOutDir = true
      index += 1
      continue
    }

    if (arg === "--voice") {
      args.voice = argv[index + 1] || args.voice
      index += 1
      continue
    }

    if (arg === "--upload-r2") {
      args.uploadR2 = true
      continue
    }

    if (arg === "--r2-bucket") {
      args.r2Bucket = argv[index + 1] || args.r2Bucket
      index += 1
      continue
    }

    if (arg === "--r2-public-url") {
      args.r2PublicUrl = argv[index + 1] || args.r2PublicUrl
      index += 1
      continue
    }

    if (arg === "--r2-prefix") {
      args.r2Prefix = argv[index + 1] || args.r2Prefix
      index += 1
      continue
    }

    if (arg === "--help" || arg === "-h") {
      printUsage()
      process.exit(0)
    }
  }

  if (args.uploadR2 && !args.explicitOutDir) {
    args.outDir = defaultR2OutputDir
  }

  return args
}

function getStringValue(value) {
  return typeof value === "string" ? value : undefined
}

function getMarkdownFiles() {
  if (!fs.existsSync(postsDir)) return []

  return fs
    .readdirSync(postsDir)
    .filter((file) => file.endsWith(".md"))
    .map((file) => path.join(postsDir, file))
    .sort((a, b) => a.localeCompare(b))
}

function getSlugFromFile(filePath) {
  return path.basename(filePath, ".md")
}

function getPostFile(slug) {
  const postPath = path.join(postsDir, `${slug}.md`)

  if (!fs.existsSync(postPath)) {
    throw new Error(`Cannot find blog post: ${postPath}`)
  }

  return postPath
}

function stripLatexForSpeech(markdown) {
  return markdown
    .replace(/\\begin\{[^}]+}[\s\S]*?\\end\{[^}]+}/g, " ")
    .replace(/\\\[[\s\S]*?\\\]/g, " ")
    .replace(/\\\([\s\S]*?\\\)/g, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$(?!\s)(?:\\.|[^\n$]){1,500}?\$/g, " ")
    .replace(/\\[a-zA-Z]+[*]?/g, " ")
    .replace(/\\./g, " ")
    .replace(/\$+/g, " ")
}

function stripFencedCodeBlocks(markdown) {
  const lines = markdown.split(/\r?\n/)
  const readableLines = []
  let fence = undefined

  for (const line of lines) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/)

    if (!fence && fenceMatch) {
      fence = {
        character: fenceMatch[1][0],
        length: fenceMatch[1].length,
      }
      continue
    }

    if (fence) {
      const closingFence = new RegExp(
        `^\\s{0,3}${fence.character}{${fence.length},}\\s*$`
      )

      if (closingFence.test(line)) fence = undefined
      continue
    }

    readableLines.push(line)
  }

  return readableLines.join("\n")
}

function getMarkdownTableCells(line) {
  const trimmedLine = line.trim().replace(/^\|/, "").replace(/\|$/, "")
  return trimmedLine.split(/(?<!\\)\|/).map((cell) => cell.trim())
}

function isMarkdownTableDelimiter(line) {
  if (!line.includes("|")) return false

  const cells = getMarkdownTableCells(line)
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell))
}

function isMarkdownTableRow(line) {
  return line.trim().length > 0 && line.includes("|")
}

function stripMarkdownTablesForSpeech(markdown) {
  const lines = markdown.split(/\r?\n/)
  const readableLines = []

  for (let index = 0; index < lines.length; index += 1) {
    const isTableStart =
      isMarkdownTableRow(lines[index]) &&
      index + 1 < lines.length &&
      isMarkdownTableDelimiter(lines[index + 1])

    if (!isTableStart) {
      readableLines.push(lines[index])
      continue
    }

    index += 2
    while (index < lines.length && isMarkdownTableRow(lines[index])) {
      index += 1
    }
    index -= 1
  }

  return readableLines.join("\n")
}

function stripMarkdownForSpeech(markdown) {
  const withoutCodeBlocks = stripFencedCodeBlocks(markdown)
  const withoutTables = stripMarkdownTablesForSpeech(withoutCodeBlocks)

  return stripLatexForSpeech(withoutTables)
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/<audio[\s\S]*?<\/audio>/gi, " ")
    .replace(/<video[\s\S]*?<\/video>/gi, " ")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, " ")
    .replace(/^>?\s*(作者|链接|来源|著作权|原文链接|参考链接|视频链接|文档链接|图片来源)(?:\s*[:：].*)?$\n?/gm, " ")
    .replace(/^>?\s*.*著作权.*$\n?/gm, " ")
    .replace(/^>?\s*https?:\/\/\S+.*$\n?/gm, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[\s>*+-]*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/[*_~#>|[\](){}]/g, " ")
    .replace(/[\uFE0E\uFE0F]/g, "")
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(/[📌💬🚀🔥⭐✅❌⚠️💡🎯📎]/gu, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
}

function buildTextForSpeech(content) {
  return stripMarkdownForSpeech(content)
}

function getAudioPath(outDir, slug) {
  return path.join(outDir, `${slug}.mp3`)
}

function getPublicSrc(outputPath) {
  return `/${path.relative(path.join(rootDir, "public"), outputPath).split(path.sep).join("/")}`
}

function getR2Key({ r2Prefix }, slug) {
  const prefix = (r2Prefix || "").replace(/^\/+|\/+$/g, "")
  return [prefix, `${slug}.mp3`].filter(Boolean).join("/")
}

function getR2PublicSrc(args, slug) {
  const publicUrl = args.r2PublicUrl?.replace(/\/+$/g, "")
  return `${publicUrl}/${getR2Key(args, slug)}`
}

function isAudioFresh({ filePath, outputPath, force }) {
  if (force || !fs.existsSync(outputPath)) return false

  const postMtime = fs.statSync(filePath).mtimeMs
  const audioStat = fs.statSync(outputPath)
  if (audioStat.size === 0) return false
  const audioMtime = audioStat.mtimeMs

  return audioMtime >= postMtime
}

function assertEdgeTts({ skipMissingEdge }) {
  const result = spawnSync("edge-tts", ["--version"], {
    encoding: "utf8",
    stdio: "pipe",
  })

  if (result.status === 0) {
    const version = `${result.stdout}${result.stderr}`.match(/\b(\d+)\.(\d+)\.(\d+)\b/)
    if (version && (Number(version[1]) < 7 || (Number(version[1]) === 7 && Number(version[2]) < 3))) {
      const message = `edge-tts ${version[0]} uses the obsolete handshake protocol. Version 7.3.0 or newer is required. Upgrade with: pipx upgrade edge-tts`
      if (!skipMissingEdge) throw new Error(message)
      console.warn(`Skipping audio generation: ${message}`)
      return false
    }
    return true
  }

  const message = "edge-tts is not installed or not available in PATH. Install it with: pipx install edge-tts"

  if (skipMissingEdge) {
    console.warn(`⚠️  ${message}`)
    console.warn("Skipping audio generation.")
    return false
  }

  throw new Error(message)
}

function assertR2Config(args) {
  if (!args.uploadR2) return true

  const missing = []
  if (!args.r2Bucket) missing.push("R2_AUDIO_BUCKET or --r2-bucket")
  if (!args.r2PublicUrl) missing.push("R2_AUDIO_PUBLIC_URL or --r2-public-url")

  if (missing.length === 0) return true

  const message = `Missing R2 audio configuration: ${missing.join(", ")}.`

  if (args.skipMissingR2) {
    console.warn(`⚠️  ${message}`)
    console.warn("Skipping R2 audio generation.")
    return false
  }

  throw new Error(message)
}

function generateWithEdgeTts({ text, outputPath, voice }) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "blog-tts-"))
  const textPath = path.join(tempDir, "input.txt")
  let stagedOutputPath

  try {
    fs.writeFileSync(textPath, text)
    fs.mkdirSync(path.dirname(outputPath), { recursive: true })
    // Stage beside the destination so the final rename stays on the same filesystem.
    stagedOutputPath = path.join(
      fs.mkdtempSync(path.join(path.dirname(outputPath), ".tts-")),
      "audio.mp3"
    )

    const result = spawnSync(
      "edge-tts",
      ["--voice", voice, "--file", textPath, "--write-media", stagedOutputPath],
      {
        encoding: "utf8",
        stdio: "pipe",
      }
    )

    if (result.status !== 0) {
      throw new Error(
        [
          "edge-tts failed.",
          result.stdout?.trim(),
          result.stderr?.trim(),
        ]
          .filter(Boolean)
          .join("\n")
      )
    }
    if (!fs.existsSync(stagedOutputPath) || fs.statSync(stagedOutputPath).size === 0) {
      throw new Error("edge-tts produced no audio. Existing audio was preserved.")
    }
    fs.renameSync(stagedOutputPath, outputPath)
  } finally {
    if (stagedOutputPath) fs.rmSync(path.dirname(stagedOutputPath), { recursive: true, force: true })
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

function summarizeError(error) {
  const message = error instanceof Error ? error.message : String(error)
  const lines = message.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const signalLine = lines.find((line) => line.includes("Cannot connect to host"))
    || lines.find((line) => line.includes("Authentication error"))
    || lines.find((line) => line.includes("Forbidden"))
    || lines.find((line) => line.includes("ERROR"))
    || lines.at(-1)
    || message

  return signalLine
}

function runWranglerR2Put({ bucket, key, filePath }) {
  const objectPath = `${bucket}/${key}`
  const wranglerArgs = [
    "r2",
    "object",
    "put",
    objectPath,
    "--remote",
    "--file",
    filePath,
    "--content-type",
    "audio/mpeg",
    "--cache-control",
    "public, max-age=31536000, immutable",
  ]

  let result = spawnSync("wrangler", wranglerArgs, {
    cwd: rootDir,
    encoding: "utf8",
    stdio: "pipe",
  })

  if (result.error?.code === "ENOENT") {
    result = spawnSync("bunx", ["wrangler", ...wranglerArgs], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: "pipe",
    })
  }

  if (result.status !== 0) {
    throw new Error(
      [
        `Wrangler R2 upload failed: ${objectPath}`,
        result.stdout?.trim(),
        result.stderr?.trim(),
      ]
        .filter(Boolean)
        .join("\n")
    )
  }
}

function writeAudioFrontmatter({ filePath, source, audioSrc, voice }) {
  const nextSource = matter.stringify(source.content, {
    ...source.data,
    audio: {
      src: audioSrc,
      provider: defaultProvider,
      voice,
    },
  })

  fs.writeFileSync(filePath, nextSource)
}

function processPost({ filePath, args }) {
  const slug = getSlugFromFile(filePath)
  const rawSource = fs.readFileSync(filePath, "utf8")
  const source = matter(rawSource)
  const title = getStringValue(source.data.title) || slug

  if (source.data.private === true) {
    console.log(`\nPost: ${slug}`)
    console.log("Skipped: private post audio must not be published publicly.")
    return { skipped: true }
  }

  const text = buildTextForSpeech(source.content)
  const outputPath = getAudioPath(args.outDir, slug)
  const audioSrc = args.uploadR2 ? getR2PublicSrc(args, slug) : getPublicSrc(outputPath)
  const currentAudioSrc = getStringValue(source.data.audio?.src)
  const currentVoice = getStringValue(source.data.audio?.voice)

  console.log(`\nPost: ${slug}`)
  console.log(`Title: ${title}`)
  console.log(`Characters: ${text.length}`)

  if (!text) {
    console.log("Skipped: no readable content.")
    return { skipped: true }
  }

  if (args.dryRun) {
    console.log("\nPreview:")
    console.log(text)
    return { skipped: true }
  }

  const audioFresh = isAudioFresh({ filePath, outputPath, force: args.force })

  if (audioFresh && currentAudioSrc === audioSrc && currentVoice === args.voice) {
    console.log(`Fresh: ${audioSrc}`)
    return { skipped: true }
  }

  if (!audioFresh) {
    try {
      generateWithEdgeTts({
        text,
        outputPath,
        voice: args.voice,
      })
    } catch (error) {
      if (!args.skipMissingEdge) throw error

      console.warn(`Skipped: edge-tts failed for ${slug}.`)
      console.warn(summarizeError(error))
      return { skipped: true }
    }
  }

  if (args.uploadR2) {
    const key = getR2Key(args, slug)
    runWranglerR2Put({
      bucket: args.r2Bucket,
      key,
      filePath: outputPath,
    })
    console.log(`Uploaded R2: ${args.r2Bucket}/${key}`)
  }

  writeAudioFrontmatter({
    filePath,
    source,
    audioSrc,
    voice: args.voice,
  })

  console.log(`Audio written: ${outputPath}`)
  console.log(`Public src: ${audioSrc}`)
  return { generated: true }
}

function main() {
  const args = parseArgs(process.argv.slice(2))

  if (!args.all && !args.slug) {
    printUsage()
    process.exit(1)
  }

  const files = args.all ? getMarkdownFiles() : [getPostFile(args.slug)]

  if (!args.dryRun && !assertR2Config(args)) {
    return
  }

  if (!args.dryRun && !assertEdgeTts({ skipMissingEdge: args.skipMissingEdge })) {
    return
  }

  let generatedCount = 0
  let skippedCount = 0

  for (const filePath of files) {
    const result = processPost({ filePath, args })
    if (result.generated) generatedCount += 1
    else skippedCount += 1
  }

  console.log(`\nDone. Generated: ${generatedCount}. Skipped: ${skippedCount}.`)
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
