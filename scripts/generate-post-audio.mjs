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
const defaultEnVoice = "en-GB-OliverNeural"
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
  --split-tracks        Bilingual posts: generate a Chinese track and an English track.
  --voice-en <voice>    Voice for the English track. Default: ${defaultEnVoice}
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
  bun run generate:post-audio -- lecture-blood-toil-tears-sweat --split-tracks --upload-r2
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
    splitTracks: false,
    skipMissingEdge: false,
    skipMissingR2: false,
    outDir: defaultOutputDir,
    explicitOutDir: false,
    voice: process.env.EDGE_TTS_VOICE || defaultVoice,
    voiceEn: process.env.EDGE_TTS_VOICE_EN || defaultEnVoice,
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

    if (arg === "--split-tracks") {
      args.splitTracks = true
      continue
    }

    if (arg === "--voice-en") {
      args.voiceEn = argv[index + 1] || args.voiceEn
      index += 1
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

function countCjkCharacters(text) {
  return (text.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) || []).length
}

function countLatinLetters(text) {
  return (text.match(/[A-Za-z]/g) || []).length
}

function stripStandaloneHtmlBlocks(content) {
  return content
    .replace(/<figure[\s\S]*?<\/figure>/gi, " ")
    .replace(/<video[\s\S]*?<\/video>/gi, " ")
    .replace(/<div[\s\S]*?<\/div>/gi, " ")
    .replace(/<table[\s\S]*?<\/table>/gi, " ")
}

// Bilingual posts interleave Chinese translation and English original; splitting by
// paragraph (and by line inside mixed blocks, e.g. a bilingual pull quote) lets each
// language be read by a voice that actually speaks it.
function splitBilingualContent(content) {
  const blocks = stripStandaloneHtmlBlocks(content)
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  const zhBlocks = []
  const enBlocks = []

  for (const block of blocks) {
    const zhLines = []
    const enLines = []

    for (const line of block.split("\n").map((item) => item.trim()).filter(Boolean)) {
      const cjkCount = countCjkCharacters(line)
      const latinCount = countLatinLetters(line)

      if (cjkCount === 0 && latinCount === 0) continue
      if (latinCount > cjkCount) enLines.push(line)
      else zhLines.push(line)
    }

    if (zhLines.length > 0) zhBlocks.push(zhLines.join("\n"))
    if (enLines.length > 0) enBlocks.push(enLines.join("\n"))
  }

  return { zh: zhBlocks.join("\n\n"), en: enBlocks.join("\n\n") }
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

const ttsAttempts = 3

function sleepSync(seconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000)
}

function runEdgeTts({ voice, textPath, stagedOutputPath }) {
  return spawnSync(
    "edge-tts",
    ["--voice", voice, "--file", textPath, "--write-media", stagedOutputPath],
    {
      encoding: "utf8",
      stdio: "pipe",
    }
  )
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

    // The Microsoft endpoint intermittently answers with no audio for a long request;
    // retry a few times before failing the whole post.
    let result
    for (let attempt = 1; attempt <= ttsAttempts; attempt += 1) {
      fs.rmSync(stagedOutputPath, { force: true })
      result = runEdgeTts({ voice, textPath, stagedOutputPath })

      const producedAudio =
        fs.existsSync(stagedOutputPath) && fs.statSync(stagedOutputPath).size > 0

      if (result.status === 0 && producedAudio) break

      if (attempt < ttsAttempts) {
        console.warn(`⚠️  edge-tts attempt ${attempt}/${ttsAttempts} failed for ${path.basename(outputPath)}. Retrying...`)
        sleepSync(6 * attempt)
      }
    }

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

function writeAudioFrontmatter({ filePath, source, audio }) {
  const nextSource = matter.stringify(
    source.content,
    {
      ...source.data,
      audio,
    },
    { lineWidth: -1 }
  )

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

  const splitContent = args.splitTracks ? splitBilingualContent(source.content) : undefined
  const splitText = splitContent
    ? {
        zh: buildTextForSpeech(splitContent.zh),
        en: buildTextForSpeech(splitContent.en),
      }
    : undefined
  const useSplitTracks = Boolean(splitText && splitText.zh && splitText.en)

  const text = useSplitTracks ? splitText.zh : buildTextForSpeech(source.content)
  const outputPath = getAudioPath(args.outDir, slug)
  const audioSrc = args.uploadR2 ? getR2PublicSrc(args, slug) : getPublicSrc(outputPath)
  const currentAudioSrc = getStringValue(source.data.audio?.src)
  const currentVoice = getStringValue(source.data.audio?.voice)

  console.log(`\nPost: ${slug}`)
  console.log(`Title: ${title}`)
  if (useSplitTracks) {
    console.log(`Characters (zh track): ${text.length}`)
    console.log(`Characters (en track): ${splitText.en.length}`)
  } else {
    console.log(`Characters: ${text.length}`)
  }

  if (!text) {
    console.log("Skipped: no readable content.")
    return { skipped: true }
  }

  if (args.dryRun) {
    console.log("\nPreview:")
    console.log(text)

    if (useSplitTracks) {
      console.log("\nPreview (English track):")
      console.log(splitText.en)
    }
    return { skipped: true }
  }

  if (useSplitTracks) {
    return generateBilingualTracks({
      filePath,
      source,
      slug,
      args,
      zhText: text,
      enText: splitText.en,
    })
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
    audio: {
      src: audioSrc,
      provider: defaultProvider,
      voice: args.voice,
    },
  })

  console.log(`Audio written: ${outputPath}`)
  console.log(`Public src: ${audioSrc}`)
  return { generated: true }
}

function generateBilingualTracks({ filePath, source, slug, args, zhText, enText }) {
  const enSlug = `${slug}-en`
  const zhOutputPath = getAudioPath(args.outDir, slug)
  const enOutputPath = getAudioPath(args.outDir, enSlug)
  const zhAudioSrc = args.uploadR2 ? getR2PublicSrc(args, slug) : getPublicSrc(zhOutputPath)
  const enAudioSrc = args.uploadR2 ? getR2PublicSrc(args, enSlug) : getPublicSrc(enOutputPath)
  const zhFresh = isAudioFresh({ filePath, outputPath: zhOutputPath, force: args.force })
  const enFresh = isAudioFresh({ filePath, outputPath: enOutputPath, force: args.force })
  const hasTracksFrontmatter =
    Array.isArray(source.data.audio?.tracks) && source.data.audio.tracks.length >= 2

  if (zhFresh && enFresh && hasTracksFrontmatter) {
    console.log(`Fresh: ${zhAudioSrc} + ${enAudioSrc}`)
    return { skipped: true }
  }

  try {
    if (!zhFresh) {
      generateWithEdgeTts({ text: zhText, outputPath: zhOutputPath, voice: args.voice })
    }
    if (!enFresh) {
      generateWithEdgeTts({ text: enText, outputPath: enOutputPath, voice: args.voiceEn })
    }
  } catch (error) {
    if (!args.skipMissingEdge) throw error

    console.warn(`Skipped: edge-tts failed for ${slug}.`)
    console.warn(summarizeError(error))
    return { skipped: true }
  }

  if (args.uploadR2) {
    for (const [keySlug, trackPath] of [
      [slug, zhOutputPath],
      [enSlug, enOutputPath],
    ]) {
      const key = getR2Key(args, keySlug)
      runWranglerR2Put({ bucket: args.r2Bucket, key, filePath: trackPath })
      console.log(`Uploaded R2: ${args.r2Bucket}/${key}`)
    }
  }

  writeAudioFrontmatter({
    filePath,
    source,
    audio: {
      src: zhAudioSrc,
      provider: defaultProvider,
      voice: args.voice,
      tracks: [
        { label: "中文译文", src: zhAudioSrc, voice: args.voice },
        { label: "English original", src: enAudioSrc, voice: args.voiceEn },
      ],
    },
  })

  console.log(`Audio written: ${zhOutputPath}`)
  console.log(`Audio written: ${enOutputPath}`)
  console.log(`Public src: ${zhAudioSrc}`)
  console.log(`Public src: ${enAudioSrc}`)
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
