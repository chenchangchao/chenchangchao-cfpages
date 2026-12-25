import { Client } from "pg"

interface RateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

interface HyperdriveBinding {
  connectionString: string
}

export interface LikesEnv {
  DATABASE_URL?: string
  HYPERDRIVE?: HyperdriveBinding
  LIKES_RATE_LIMITER?: RateLimiterBinding
}

const SLUG_PATTERN = /^[A-Za-z0-9._-]{1,200}$/
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const VISITOR_COOKIE = "cfpages_likes_visitor"
const VISITOR_MAX_AGE = 60 * 60 * 24 * 365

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

function getCookie(request: Request, name: string) {
  const cookieHeader = request.headers.get("Cookie") || ""
  for (const part of cookieHeader.split(";")) {
    const [key, ...valueParts] = part.trim().split("=")
    if (key === name) return valueParts.join("=")
  }
  return undefined
}

function visitorCookie(visitorId: string, request: Request) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : ""
  return `${VISITOR_COOKIE}=${visitorId}; Path=/; Max-Age=${VISITOR_MAX_AGE}; HttpOnly${secure}; SameSite=Lax`
}

function readVisitorId(request: Request) {
  const value = getCookie(request, VISITOR_COOKIE)
  return value && UUID_PATTERN.test(value) ? value : null
}

function resolveConnectionString(env: LikesEnv) {
  // 有 Hyperdrive 绑定就走它：连接串指向 Worker 本地端点，连接池和到源库的 TLS 都由 Cloudflare 处理。
  return env.HYPERDRIVE?.connectionString || env.DATABASE_URL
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
  const connectionString = resolveConnectionString(env) as string
  const client = clientFromUrl(connectionString)
  await client.connect()

  try {
    return await run(client)
  } finally {
    await client.end().catch(() => {})
  }
}

async function countLikes(client: Client, slug: string) {
  const result = await client.query<{ likes_count: number }>(
    "select likes_count from post_metrics where slug = $1",
    [slug]
  )

  return result.rows[0]?.likes_count ?? 0
}

async function readLikes(env: LikesEnv, slug: string, visitorId: string | null) {
  return withClient(env, async (client) => {
    const likes = await countLikes(client, slug)
    if (!visitorId) return { likes, liked: false }

    const liked = await client.query(
      "select 1 from post_likes where slug = $1 and visitor_id = $2",
      [slug, visitorId]
    )

    return { likes, liked: (liked.rowCount ?? 0) > 0 }
  })
}

async function addLike(env: LikesEnv, slug: string, visitorId: string) {
  return withClient(env, async (client) => {
    // post_likes 的 (slug, visitor_id) 主键保证同一个人只能计一次赞。
    const inserted = await client.query(
      `insert into post_likes (slug, visitor_id)
       values ($1, $2)
       on conflict do nothing
       returning slug`,
      [slug, visitorId]
    )

    if ((inserted.rowCount ?? 0) === 0) {
      return { likes: await countLikes(client, slug), inserted: false }
    }

    const result = await client.query<{ likes_count: number }>(
      `insert into post_metrics (slug, likes_count)
       values ($1, 1)
       on conflict (slug) do update
         set likes_count = post_metrics.likes_count + 1,
             updated_at = now()
       returning likes_count`,
      [slug]
    )

    return { likes: result.rows[0]?.likes_count ?? 1, inserted: true }
  })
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

  if (!resolveConnectionString(env)) {
    return json({ error: "点赞服务尚未配置。" }, { status: 503 })
  }

  const visitorId = readVisitorId(request)

  try {
    if (request.method === "GET") {
      const state = await readLikes(env, slug, visitorId)
      return json({ slug, ...state })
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

    const nextVisitorId = visitorId ?? crypto.randomUUID()
    const { likes, inserted } = await addLike(env, slug, nextVisitorId)
    const headers = visitorId
      ? undefined
      : { "Set-Cookie": visitorCookie(nextVisitorId, request) }

    return json({ slug, likes, liked: true, counted: inserted }, { headers })
  } catch (error) {
    console.error("Likes API failed:", error)
    return json({ error: "点赞服务暂时不可用。" }, { status: 503 })
  }
}