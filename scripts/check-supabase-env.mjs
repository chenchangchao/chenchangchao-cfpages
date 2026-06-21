import fs from "node:fs"

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {}

  return Object.fromEntries(
    fs
      .readFileSync(filePath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const index = line.indexOf("=")
        const key = line.slice(0, index).trim()
        const value = line
          .slice(index + 1)
          .trim()
          .replace(/^['"]|['"]$/g, "")

        return [key, value]
      })
  )
}

const env = parseEnvFile(".env.local")
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local")
  process.exit(1)
}

const projectRef = (() => {
  try {
    return new URL(supabaseUrl).host.split(".")[0]
  } catch {
    return "(invalid url)"
  }
})()

console.log(`Supabase URL project ref: ${projectRef}`)
console.log(`Supabase key prefix: ${supabaseKey.slice(0, 16)}...`)
console.log(`Supabase key length: ${supabaseKey.length}`)

const response = await fetch(`${supabaseUrl}/rest/v1/post_metrics?select=slug,likes_count&limit=1`, {
  headers: {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
  },
})

const text = await response.text()

if (!response.ok) {
  console.error(`Supabase check failed: HTTP ${response.status}`)
  console.error(text)
  process.exit(1)
}

console.log("Supabase key can access post_metrics.")
console.log(text || "[]")
