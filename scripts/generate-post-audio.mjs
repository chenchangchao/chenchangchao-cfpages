import fs from "node:fs"
import path from "node:path"
import matter from "gray-matter"

const rootDir = process.cwd()
const postsDir = path.join(rootDir, "src/app/blog/[slug]")
const defaultOutputDir = path.join(rootDir, "public/static/audio/blog")

const defaultModel = "@cf/myshell-ai/melotts"
const defaultLang = "zh"
const defaultMaxChars = 8000

function printUsage() {
  console.log(`
Usage:
  bun run generate:post-audio -- <slug> [options]

Options:
  --dry-run              Only print extracted text metadata.
  --write-frontmatter    Write generated audio metadata back to the markdown file.
  --out-dir <path>       Output directory. Default: public/static/audio/blog
  --model <model>        Workers AI model. Default: ${defaultModel}
  --voice <voice>        Voice/speaker name for models that support it.
  --lang <lang>          Language passed to the model. Default: ${defaultLang}
  --max-chars <number>   Refuse to generate if extracted text is longer. Default: ${defaultMaxChars}

Required env for generation:
  CLOUDFLARE_ACCOUNT_ID
  CLOUDFLARE_API_TOKEN

Example:
  bun run generate:post-audio -- reading-note-time-management --dry-run
  bun run generate:post-audio -- reading-note-time-management --write-frontmatter
`)
}

function parseArgs(argv) {
  const args = {
    slug: undefined,
    dryRun: false,
    writeFrontmatter: false,
    outDir: defaultOutputDir,
    model: process.env.CLOUDFLARE_TTS_MODEL || defaultModel,
    voice: process.env.CLOUDFLARE_TTS_VOICE || "",
    lang: process.env.CLOUDFLARE_TTS_LANG || defaultLang,
    maxChars: Number(process.env.CLOUDFLARE_TTS_MAX_CHARS || defaultMaxChars),
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]

    if (!args.slug && !arg.startsWith("--")) {
      args.slug = arg
      continue
    }

    if (arg === "--dry-run") {
      args.dryRun = true
      continue
    }

    if (arg === "--write-frontmatter") {
      args.writeFrontmatter = true
      continue
    }

    if (arg === "--out-dir") {
      args.outDir = path.resolve(rootDir, argv[index + 1] || "")
      index += 1
      continue
    }

    if (arg === "--model") {
      args.model = argv[index + 1] || args.model
      index += 1
      continue
    }

    if (arg === "--voice") {
      args.voice = argv[index + 1] || args.voice
      index += 1
      continue
    }

    if (arg === "--lang") {
      args.lang = argv[index + 1] || args.lang
      index += 1
      continue
    }

    if (arg === "--max-chars") {
      args.maxChars = Number(argv[index + 1] || args.maxChars)
      index += 1
      continue
    }

    if (arg === "--help" || arg === "-h") {
      printUsage()
      process.exit(0)
    }
  }

  return args
}

function stripMarkdown(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/^>\s*(作者|链接|来源|著作权).*$\n?/gm, " ")
    .replace(/^>\s*https?:\/\/\S+.*$\n?/gm, " ")
    .replace(/^>\s*$/gm, " ")
    .replace(/https?:\/\/\S+/g, " ")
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

function getStringValue(value) {
  return typeof value === "string" ? value : undefined
}

function getPostFile(slug) {
  const postPath = path.join(postsDir, `${slug}.md`)

  if (!fs.existsSync(postPath)) {
    throw new Error(`Cannot find blog post: ${postPath}`)
  }

  return postPath
}

function buildTextForSpeech(title, description, content) {
  return [title, description, stripMarkdown(content)]
    .filter(Boolean)
    .join("\n\n")
    .replace(/\s+\n/g, "\n")
    .trim()
}

function assertGenerationEnv() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
  const apiToken = process.env.CLOUDFLARE_API_TOKEN

  if (!accountId || !apiToken) {
    throw new Error(
      "Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN. Add them to your shell environment before generating audio."
    )
  }

  return { accountId, apiToken }
}

function getAudioBufferFromJson(payload) {
  const audio = payload?.result?.audio || payload?.audio

  if (typeof audio !== "string") return undefined

  const base64 = audio.startsWith("data:")
    ? audio.slice(audio.indexOf(",") + 1)
    : audio

  return Buffer.from(base64, "base64")
}

function getAudioExtension(audioBuffer, contentType = "") {
  const header = audioBuffer.subarray(0, 12).toString("ascii")
  const lowerContentType = contentType.toLowerCase()

  if (header.startsWith("RIFF") && header.includes("WAVE")) return ".wav"
  if (audioBuffer.subarray(0, 3).toString("ascii") === "ID3") return ".mp3"
  if (audioBuffer[0] === 0xff && (audioBuffer[1] & 0xe0) === 0xe0) return ".mp3"
  if (lowerContentType.includes("mpeg") || lowerContentType.includes("mp3")) return ".mp3"
  if (lowerContentType.includes("wav") || lowerContentType.includes("wave")) return ".wav"

  return ".audio"
}

async function generateAudio({ accountId, apiToken, model, text, voice, lang }) {
  const normalizedModel = model.startsWith("/") ? model.slice(1) : model
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${normalizedModel}`
  console.log(`Workers AI model: ${normalizedModel}`)
  const requestBody = buildWorkersAiTtsPayload({ model: normalizedModel, text, voice, lang })
  console.log(`Workers AI payload: ${Object.keys(requestBody).join(", ")}`)

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
  })

  const contentType = response.headers.get("content-type") || ""

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Workers AI request failed: ${response.status} ${errorText}`)
  }

  if (contentType.includes("application/json")) {
    const payload = await response.json()
    const audioBuffer = getAudioBufferFromJson(payload)

    if (!audioBuffer) {
      throw new Error(`Workers AI JSON response did not include audio data: ${JSON.stringify(payload).slice(0, 500)}`)
    }

    return {
      buffer: audioBuffer,
      extension: getAudioExtension(audioBuffer, contentType),
      contentType,
    }
  }

  const audioBuffer = Buffer.from(await response.arrayBuffer())

  return {
    buffer: audioBuffer,
    extension: getAudioExtension(audioBuffer, contentType),
    contentType,
  }
}

function buildWorkersAiTtsPayload({ model, text, voice, lang }) {
  if (model.includes("/melotts")) {
    return {
      prompt: text,
      lang,
    }
  }

  if (model.includes("/deepgram/")) {
    return {
      text,
      speaker: voice || "angus",
      encoding: "linear16",
      container: "wav",
    }
  }

  return voice
    ? { text, prompt: text, voice, lang }
    : { text, prompt: text, lang }
}

function writeFrontmatter({ filePath, source, data, audioSrc, model, voice }) {
  const nextSource = matter.stringify(source.content, {
    ...data,
    audio: {
      src: audioSrc,
      provider: "Cloudflare Workers AI",
      voice,
      model,
    },
  })

  fs.writeFileSync(filePath, nextSource)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  if (!args.slug) {
    printUsage()
    process.exit(1)
  }

  const filePath = getPostFile(args.slug)
  const rawSource = fs.readFileSync(filePath, "utf8")
  const source = matter(rawSource)
  const title = getStringValue(source.data.title) || args.slug
  const description = getStringValue(source.data.description) || ""
  const text = buildTextForSpeech(title, description, source.content)

  console.log(`Post: ${args.slug}`)
  console.log(`Title: ${title}`)
  console.log(`Characters: ${text.length}`)

  if (args.dryRun) {
    console.log("\nPreview:")
    console.log(text.slice(0, 800))
    return
  }

  if (!Number.isFinite(args.maxChars) || args.maxChars <= 0) {
    throw new Error("--max-chars must be a positive number.")
  }

  if (text.length > args.maxChars) {
    throw new Error(
      `Extracted text has ${text.length} characters, which is longer than --max-chars ${args.maxChars}. Split the article or increase the limit after confirming the model supports it.`
    )
  }

  const { accountId, apiToken } = assertGenerationEnv()
  const generatedAudio = await generateAudio({
    accountId,
    apiToken,
    model: args.model,
    text,
    voice: args.voice,
    lang: args.lang,
  })

  fs.mkdirSync(args.outDir, { recursive: true })

  const outputPath = path.join(args.outDir, `${args.slug}${generatedAudio.extension}`)
  fs.writeFileSync(outputPath, generatedAudio.buffer)

  const publicSrc = `/${path.relative(path.join(rootDir, "public"), outputPath).split(path.sep).join("/")}`

  console.log(`Audio written: ${outputPath}`)
  console.log(`Audio format: ${generatedAudio.extension.replace(".", "")}${generatedAudio.contentType ? ` (${generatedAudio.contentType})` : ""}`)
  console.log(`Public src: ${publicSrc}`)

  if (args.writeFrontmatter) {
    writeFrontmatter({
      filePath,
      source,
      data: source.data,
      audioSrc: publicSrc,
      model: args.model,
      voice: args.voice || args.lang,
    })
    console.log(`Updated frontmatter: ${filePath}`)
  } else {
    console.log("\nAdd this to the post frontmatter:")
    console.log(`audio:\n  src: "${publicSrc}"\n  provider: "Cloudflare Workers AI"\n  voice: "${args.voice || args.lang}"`)
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
