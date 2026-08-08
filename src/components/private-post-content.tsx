"use client"

import * as React from "react"
import { Eye, EyeOff, KeyRound, LoaderCircle, LockKeyhole, LogOut } from "lucide-react"
import { ArticleActions } from "@/components/article-actions"
import { CommentSection } from "@/components/comment-section"
import { MarkdownContent } from "@/components/markdown-content"
import { Button } from "@/components/ui/button"

type PrivatePostContentProps = {
  slug: string
  title: string
}

type PrivatePostResponse = {
  html?: string
  error?: string
}

async function readPrivatePostResponse(response: Response): Promise<PrivatePostResponse> {
  const contentType = response.headers.get("Content-Type") || ""

  if (contentType.includes("application/json")) {
    try {
      return (await response.json()) as PrivatePostResponse
    } catch {
      // Fall through to the status-based message below.
    }
  }

  if (response.status === 404) {
    return { error: "解锁接口未启动，请使用 bun run dev 重新启动本地网站。" }
  }

  return { error: `解锁服务返回异常（HTTP ${response.status}）。` }
}

export function PrivatePostContent({ slug, title }: PrivatePostContentProps) {
  const [html, setHtml] = React.useState<string>()
  const [password, setPassword] = React.useState("")
  const [error, setError] = React.useState("")
  const [checkingSession, setCheckingSession] = React.useState(true)
  const [submitting, setSubmitting] = React.useState(false)
  const [showPassword, setShowPassword] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false

    fetch(`/api/private-posts/${encodeURIComponent(slug)}`, {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) return undefined
        return readPrivatePostResponse(response)
      })
      .then((data) => {
        if (!cancelled && data?.html) setHtml(data.html)
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setCheckingSession(false)
      })

    return () => {
      cancelled = true
    }
  }, [slug])

  async function unlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setError("")

    try {
      const response = await fetch(
        `/api/private-posts/${encodeURIComponent(slug)}/unlock`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        }
      )
      const data = await readPrivatePostResponse(response)

      if (!response.ok || !data.html) {
        setError(data.error || "暂时无法解锁文章，请稍后重试。")
        return
      }

      setHtml(data.html)
      setPassword("")
    } catch {
      setError("网络连接失败，请稍后重试。")
    } finally {
      setSubmitting(false)
    }
  }

  async function lockAgain() {
    await fetch(`/api/private-posts/${encodeURIComponent(slug)}/logout`, {
      method: "POST",
      credentials: "same-origin",
    }).catch(() => undefined)
    setHtml(undefined)
    setError("")
  }

  if (checkingSession) {
    return (
      <div className="flex min-h-64 items-center justify-center rounded-3xl border border-border/50 bg-card/50">
        <LoaderCircle className="h-6 w-6 animate-spin text-muted-foreground" />
        <span className="ml-3 text-sm text-muted-foreground">正在检查访问权限…</span>
      </div>
    )
  }

  if (!html) {
    return (
      <div className="overflow-hidden rounded-3xl border border-border/60 bg-card/70 shadow-sm shadow-border/10">
        <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-12 text-center sm:px-10">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-border bg-background shadow-sm">
            <LockKeyhole className="h-7 w-7 text-primary" />
          </div>
          <h2 className="mt-6 text-2xl font-semibold tracking-tight">这是一篇私密文章</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            请输入访问密码。验证成功后，本设备将在 12 小时内保持解锁状态。
          </p>

          <form className="mt-8 w-full space-y-4" onSubmit={unlock}>
            <label className="block text-left text-sm font-medium" htmlFor="private-post-password">
              访问密码
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="private-post-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                autoFocus
                required
                className="h-11 w-full rounded-lg border border-input bg-background pl-10 pr-11 text-sm outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="请输入密码"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label={showPassword ? "隐藏密码" : "显示密码"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {error && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-left text-sm text-destructive">
                {error}
              </p>
            )}

            <Button className="h-11 w-full" type="submit" disabled={submitting || !password}>
              {submitting ? (
                <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="mr-2 h-4 w-4" />
              )}
              {submitting ? "正在验证…" : "解锁文章"}
            </Button>
          </form>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={lockAgain}>
          <LogOut className="mr-2 h-4 w-4" />
          重新锁定
        </Button>
      </div>

      <div className="overflow-hidden rounded-3xl border border-border/40 bg-card/60 p-6 shadow-sm shadow-border/10 backdrop-blur supports-backdrop-filter:bg-card/30">
        <div className="prose dark:prose-invert prose-blue max-w-none prose-h2:text-center prose-h3:text-center prose-headings:scroll-mt-28 prose-pre:border prose-pre:border-border/60 prose-pre:bg-muted">
          <MarkdownContent html={html} />
        </div>
      </div>

      <ArticleActions slug={slug} title={title} initialLikes={0} />
      <CommentSection slug={slug} />
    </div>
  )
}
