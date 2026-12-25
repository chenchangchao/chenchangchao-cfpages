import { Client } from "pg"

interface RateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

export interface LikesEnv {
  DATABASE_URL?: string
  LIKES_RATE_LIMITER?: RateLimiterBinding
}

const SLUG_PATTERN = /^[A-Za-z0-9._-]{1,200}$/

function json(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers)
  headers.set("Content-Type", "application/json; charset=utf-8")
  headers.set("Cache-Control", "no-store")
  headers.set("X-Content-Type-Options", "nosniff")
  return new Response(JSON.stringify(body), { ...init, headers })
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("Origin")
  return !origin || origin === new URL(request.url).origin
}

function clientFromUrl(connectionString: string) {
  const url = new URL(connectionString)
  const sslMode = url.searchParams.get("sslmode")
  const needsSsl = Boolean(sslMode && sslMode !== "disable" && sslMode !== "allow")

  return new Client({
    host: url.hostname,
    port: url.port ? Number(url.port) : 5432,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")) || "postgres",
    ssl: needsSsl ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
  })
}

async function withClient<T>(
  env: LikesEnv,
  run: (client: Client) => Promise<T>
) {
  const client = clientFromUrl(env.DATABASE_URL as string)
  await client.connect()

  try {
    return await run(client)
  } finally {
    await client.end().catch(() => {})
  }
}

async function readLikes(env: LikesEnv, slug: string) {
  const result = await withClient(env, (client) =>
    client.query<{ likes_count: number }>(
      "select likes_count from post_metrics where slug = $1",
      [slug]
    )
  )

  return result.rows[0]?.likes_count ?? 0
}

async function incrementLikes(env: LikesEnv, slug: string) {
  const result = await withClient(env, (client) =>
    client.query<{ likes_count: number }>(
      `insert into post_metrics (slug, likes_count)
       values ($1, 1)
       on conflict (slug) do update
         set likes_count = post_metrics.likes_count + 1,
             updated_at = now()
       returning likes_count`,
      [slug]
    )
  )

  return result.rows[0]?.likes_count ?? 1
}

export async function handleLikes(
  request: Request,
  env: LikesEnv,
  slug: string
) {
  if (!SLUG_PATTERN.test(slug)) {
    return json({ error: "文章标识无效。" }, { status: 400 })
  }

  if (request.method !== "GET" && request.method !== "POST") {
    return json({ error: "不支持的请求。" }, { status: 405 })
  }

  if (!env.DATABASE_URL) {
    return json({ error: "点赞服务尚未配置。" }, { status: 503 })
  }

  try {
    if (request.method === "GET") {
      return json({ slug, likes: await readLikes(env, slug) })
    }

    if (!isSameOrigin(request)) {
      return json({ error: "请求来源无效。" }, { status: 403 })
    }

    if (env.LIKES_RATE_LIMITER) {
      const clientKey = request.headers.get("CF-Connecting-IP") || "unknown-client"
      const limit = await env.LIKES_RATE_LIMITER.limit({ key: `${slug}:${clientKey}` })
      if (!limit.success) {
        return json(
          { error: "点得太快了，请稍后再试。" },
          { status: 429, headers: { "Retry-After": "60" } }
        )
      }
    }

    return json({ slug, likes: await incrementLikes(env, slug) })
  } catch (error) {
    console.error("Likes API failed:", error)
    return json({ error: "点赞服务暂时不可用。" }, { status: 503 })
  }
}