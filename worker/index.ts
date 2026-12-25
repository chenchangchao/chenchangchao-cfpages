import { handleLikes } from "./likes"

interface PrivatePostObject {
  text(): Promise<string>
}

interface PrivatePostsBucket {
  get(key: string): Promise<PrivatePostObject | null>
}

interface AssetBinding {
  fetch(request: Request): Promise<Response>
}

interface RateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

interface Env {
  ASSETS?: AssetBinding
  PRIVATE_POSTS: PrivatePostsBucket
  PRIVATE_POST_UNLOCK_RATE_LIMITER: RateLimiterBinding
  LIKES_RATE_LIMITER?: RateLimiterBinding
  PRIVATE_POST_PASSWORD: string
  PRIVATE_POST_SESSION_SECRET: string
  DATABASE_URL?: string
}

type SessionPayload = {
  slug: string
  expiresAt: number
}

const SESSION_COOKIE = "private_post_session"
const SESSION_SECONDS = 60 * 60 * 12
const encoder = new TextEncoder()

function json(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers)
  headers.set("Content-Type", "application/json; charset=utf-8")
  headers.set("Cache-Control", "private, no-store")
  headers.set("X-Content-Type-Options", "nosniff")
  return new Response(JSON.stringify(body), { ...init, headers })
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

function base64UrlToBytes(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/")
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function importSessionKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  )
}

async function createSessionToken(slug: string, secret: string) {
  const payload: SessionPayload = {
    slug,
    expiresAt: Date.now() + SESSION_SECONDS * 1000,
  }
  const encodedPayload = bytesToBase64Url(encoder.encode(JSON.stringify(payload)))
  const key = await importSessionKey(secret)
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(encodedPayload))
  return `${encodedPayload}.${bytesToBase64Url(new Uint8Array(signature))}`
}

async function verifySessionToken(token: string, slug: string, secret: string) {
  try {
    const [encodedPayload, encodedSignature, extra] = token.split(".")
    if (!encodedPayload || !encodedSignature || extra) return false

    const key = await importSessionKey(secret)
    const validSignature = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlToBytes(encodedSignature),
      encoder.encode(encodedPayload)
    )
    if (!validSignature) return false

    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(encodedPayload))
    ) as SessionPayload

    return payload.slug === slug && payload.expiresAt > Date.now()
  } catch {
    return false
  }
}

function getCookie(request: Request, name: string) {
  const cookieHeader = request.headers.get("Cookie") || ""
  for (const part of cookieHeader.split(";")) {
    const [key, ...valueParts] = part.trim().split("=")
    if (key === name) return valueParts.join("=")
  }
  return undefined
}

async function passwordMatches(candidate: string, expected: string) {
  const [candidateHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ])
  const candidateBytes = new Uint8Array(candidateHash)
  const expectedBytes = new Uint8Array(expectedHash)
  let difference = candidateBytes.length ^ expectedBytes.length

  for (let index = 0; index < candidateBytes.length; index += 1) {
    difference |= candidateBytes[index] ^ (expectedBytes[index] ?? 0)
  }

  return difference === 0
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("Origin")
  return !origin || origin === new URL(request.url).origin
}

function sessionCookie(token: string, request: Request) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : ""
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly${secure}; SameSite=Strict`
}

function expiredSessionCookie(request: Request) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : ""
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly${secure}; SameSite=Strict`
}

async function getPrivatePost(slug: string, env: Env) {
  const object = await env.PRIVATE_POSTS.get(`private-posts/${slug}.html`)
  if (!object) return null
  return object.text()
}

async function handlePrivatePost(request: Request, env: Env, slug: string, action?: string) {
  if (!env.PRIVATE_POST_PASSWORD || !env.PRIVATE_POST_SESSION_SECRET) {
    return json({ error: "私密文章服务尚未配置。" }, { status: 503 })
  }

  if (request.method === "POST" && action === "unlock") {
    if (!isSameOrigin(request)) {
      return json({ error: "请求来源无效。" }, { status: 403 })
    }

    const clientKey = request.headers.get("CF-Connecting-IP") || "unknown-client"
    const rateLimit = await env.PRIVATE_POST_UNLOCK_RATE_LIMITER.limit({
      key: `${slug}:${clientKey}`,
    })
    if (!rateLimit.success) {
      return json(
        { error: "尝试次数过多，请一分钟后再试。" },
        { status: 429, headers: { "Retry-After": "60" } }
      )
    }

    const contentLength = Number(request.headers.get("Content-Length") || 0)
    if (contentLength > 4096) {
      return json({ error: "请求内容过大。" }, { status: 413 })
    }

    let password = ""
    try {
      const body = (await request.json()) as { password?: unknown }
      password = typeof body.password === "string" ? body.password : ""
    } catch {
      return json({ error: "请输入访问密码。" }, { status: 400 })
    }

    if (!(await passwordMatches(password, env.PRIVATE_POST_PASSWORD))) {
      return json({ error: "密码不正确，请重新输入。" }, { status: 401 })
    }

    const html = await getPrivatePost(slug, env)
    if (html === null) {
      return json({ error: "文章内容尚未发布。" }, { status: 404 })
    }

    const token = await createSessionToken(slug, env.PRIVATE_POST_SESSION_SECRET)
    return json(
      { html },
      { headers: { "Set-Cookie": sessionCookie(token, request) } }
    )
  }

  if (request.method === "POST" && action === "logout") {
    if (!isSameOrigin(request)) {
      return json({ error: "请求来源无效。" }, { status: 403 })
    }

    return json(
      { ok: true },
      { headers: { "Set-Cookie": expiredSessionCookie(request) } }
    )
  }

  if (request.method === "GET" && !action) {
    const token = getCookie(request, SESSION_COOKIE)
    if (!token || !(await verifySessionToken(token, slug, env.PRIVATE_POST_SESSION_SECRET))) {
      return json({ error: "需要密码才能阅读。" }, { status: 401 })
    }

    const html = await getPrivatePost(slug, env)
    if (html === null) {
      return json({ error: "文章内容尚未发布。" }, { status: 404 })
    }

    return json({ html })
  }

  return json({ error: "不支持的请求。" }, { status: 405 })
}

const worker = {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url)
    const match = url.pathname.match(
      /^\/api\/private-posts\/([A-Za-z0-9-]+)(?:\/(unlock|logout))?\/?$/
    )

    if (match) {
      return handlePrivatePost(request, env, match[1], match[2])
    }

    const likesMatch = url.pathname.match(/^\/api\/likes\/([^/]+)\/?$/)
    if (likesMatch) {
      return handleLikes(request, env, decodeURIComponent(likesMatch[1]))
    }

    if (env.ASSETS) return env.ASSETS.fetch(request)
    return json({ error: "接口不存在。" }, { status: 404 })
  },
}

export default worker
