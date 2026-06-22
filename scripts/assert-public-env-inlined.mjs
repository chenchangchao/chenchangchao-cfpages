import fs from "node:fs"
import path from "node:path"
import nextEnv from "@next/env"

const rootDir = process.cwd()
const outDir = path.join(rootDir, "out")
const { loadEnvConfig } = nextEnv

loadEnvConfig(rootDir)

function fail(message) {
  console.error(message)
  process.exit(1)
}

function requireEnv(name) {
  const value = process.env[name]?.trim()
  if (!value) {
    fail(`Missing required environment variable: ${name}`)
  }

  return value
}

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return []

  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) return walkFiles(fullPath)
    if (!entry.isFile()) return []
    return [fullPath]
  })
}

const supabaseUrl = requireEnv("NEXT_PUBLIC_SUPABASE_URL")
const supabaseAnonKey = requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY")

let supabaseHost
try {
  supabaseHost = new URL(supabaseUrl).host
} catch {
  fail("NEXT_PUBLIC_SUPABASE_URL must be a valid URL.")
}

if (!fs.existsSync(outDir)) {
  fail("Missing static export directory: out. Run `bun run build` before this check.")
}

const searchableFiles = walkFiles(outDir).filter((filePath) =>
  [".html", ".js"].includes(path.extname(filePath))
)

if (searchableFiles.length === 0) {
  fail("No HTML or JS files found in out. Static export may be incomplete.")
}

const bundleText = searchableFiles
  .map((filePath) => fs.readFileSync(filePath, "utf8"))
  .join("\n")

const checks = [
  ["NEXT_PUBLIC_SUPABASE_URL host", supabaseHost],
  ["NEXT_PUBLIC_SUPABASE_ANON_KEY", supabaseAnonKey],
]

const missing = checks
  .filter(([, needle]) => !bundleText.includes(needle))
  .map(([label]) => label)

if (missing.length > 0) {
  fail(
    `Static export is missing inlined public env values: ${missing.join(
      ", "
    )}. Check GitHub Actions secrets and the build step environment.`
  )
}

const forbiddenRuntimeReferences = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "Missing Supabase public environment variables.",
]

const leakedRuntimeReferences = forbiddenRuntimeReferences.filter((needle) =>
  bundleText.includes(needle)
)

if (leakedRuntimeReferences.length > 0) {
  fail(
    `Static export still contains runtime Supabase env references: ${leakedRuntimeReferences.join(
      ", "
    )}. Public env values must be fully inlined during next build.`
  )
}

console.log("Verified Supabase public environment variables are inlined in out.")
