type Env = {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
  ADMIN_TOKEN: string
  ALLOWED_ORIGIN?: string
}

type CommentStatus = "pending" | "approved" | "hidden" | "spam"

const allowedStatuses = new Set<CommentStatus>([
  "pending",
  "approved",
  "hidden",
  "spam",
])

const defaultAllowedOrigin = "https://chenchangchao.com"

const commentsApiWorker = {
  async fetch(request: Request, env: Env) {
    const corsHeaders = getCorsHeaders(request, env)

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders })
    }

    try {
      assertEnv(env)
      assertAdmin(request, env)

      const url = new URL(request.url)
      const pathname = url.pathname.replace(/\/+$/, "") || "/"

      if (request.method === "GET" && pathname === "/comments") {
        return json(await listComments(url, env), corsHeaders)
      }

      const statusMatch = pathname.match(/^\/comments\/([^/]+)\/status$/)
      if (request.method === "PATCH" && statusMatch) {
        return json(
          await updateCommentStatus(statusMatch[1], request, env),
          corsHeaders
        )
      }

      const deleteMatch = pathname.match(/^\/comments\/([^/]+)$/)
      if (request.method === "DELETE" && deleteMatch) {
        await deleteComment(deleteMatch[1], env)
        return json({ ok: true }, corsHeaders)
      }

      return json({ error: "Not found" }, corsHeaders, 404)
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500
      const message =
        error instanceof Error ? error.message : "Unexpected server error"
      return json({ error: message }, corsHeaders, status)
    }
  },
}

export default commentsApiWorker

async function listComments(url: URL, env: Env) {
  const status = normalizeStatus(url.searchParams.get("status") || "pending")
  const limit = normalizeLimit(url.searchParams.get("limit"))
  const query = new URLSearchParams({
    select:
      "id,post_slug,author_name,author_email,content,status,created_at,updated_at",
    status: `eq.${status}`,
    order: "created_at.desc",
    limit: String(limit),
  })

  return supabaseRequest(env, `/rest/v1/post_comments?${query.toString()}`)
}

async function updateCommentStatus(
  id: string,
  request: Request,
  env: Env
) {
  const body = await readJson<{ status?: string }>(request)
  const status = normalizeStatus(body.status)

  return supabaseRequest(env, `/rest/v1/post_comments?id=eq.${encodeId(id)}`, {
    method: "PATCH",
    headers: {
      Prefer: "return=representation",
    },
    body: JSON.stringify({ status }),
  })
}

async function deleteComment(id: string, env: Env) {
  return supabaseRequest(env, `/rest/v1/post_comments?id=eq.${encodeId(id)}`, {
    method: "DELETE",
    headers: {
      Prefer: "return=minimal",
    },
  })
}

async function supabaseRequest(
  env: Env,
  path: string,
  init: RequestInit = {}
) {
  const response = await fetch(`${trimTrailingSlash(env.SUPABASE_URL)}${path}`, {
    ...init,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  })

  const text = await response.text()
  const data = text ? JSON.parse(text) : null

  if (!response.ok) {
    throw new HttpError(response.status, getSupabaseErrorMessage(data))
  }

  return data
}

async function readJson<T>(request: Request) {
  try {
    return (await request.json()) as T
  } catch {
    throw new HttpError(400, "Invalid JSON body")
  }
}

function normalizeStatus(value?: string | null): CommentStatus {
  if (!value || !allowedStatuses.has(value as CommentStatus)) {
    throw new HttpError(400, "Invalid comment status")
  }

  return value as CommentStatus
}

function normalizeLimit(value: string | null) {
  const limit = Number(value || 50)
  if (!Number.isFinite(limit)) return 50
  return Math.min(Math.max(Math.trunc(limit), 1), 100)
}

function assertEnv(env: Env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.ADMIN_TOKEN) {
    throw new HttpError(500, "Missing Worker environment variables")
  }
}

function assertAdmin(request: Request, env: Env) {
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "")
  if (!token || token !== env.ADMIN_TOKEN) {
    throw new HttpError(401, "Unauthorized")
  }
}

function getCorsHeaders(request: Request, env: Env) {
  const requestOrigin = request.headers.get("Origin")
  const allowedOrigin = env.ALLOWED_ORIGIN || defaultAllowedOrigin
  const origin =
    requestOrigin && requestOrigin === allowedOrigin
      ? requestOrigin
      : allowedOrigin

  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  }
}

function json(data: unknown, headers: HeadersInit, status = 200) {
  return Response.json(data, {
    status,
    headers,
  })
}

function encodeId(id: string) {
  return encodeURIComponent(id.trim())
}

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, "")
}

function getSupabaseErrorMessage(data: unknown) {
  if (isErrorLike(data)) return data.message
  return "Supabase request failed"
}

function isErrorLike(value: unknown): value is { message: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "message" in value &&
    typeof value.message === "string"
  )
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}
