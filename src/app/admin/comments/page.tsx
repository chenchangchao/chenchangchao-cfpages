"use client"

import * as React from "react"
import {
  CheckCircle2,
  EyeOff,
  Loader2,
  MessageSquareText,
  RefreshCcw,
  Shield,
  Trash2,
} from "lucide-react"
import { cn } from "@/lib/utils"

type CommentStatus = "pending" | "approved" | "hidden" | "spam"

type AdminComment = {
  id: string
  post_slug: string
  author_name: string
  author_email: string | null
  content: string
  status: CommentStatus
  created_at: string
  updated_at: string
}

const commentsApiUrl = "https://comments-api.chenchangchao.com"
const tokenStorageKey = "chenchangchao:comments-admin-token"

const statusOptions: Array<{ value: CommentStatus; label: string }> = [
  { value: "pending", label: "待审核" },
  { value: "approved", label: "已通过" },
  { value: "hidden", label: "已隐藏" },
  { value: "spam", label: "垃圾评论" },
]

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value))
}

export default function AdminCommentsPage() {
  const [token, setToken] = React.useState("")
  const [status, setStatus] = React.useState<CommentStatus>("pending")
  const [comments, setComments] = React.useState<AdminComment[]>([])
  const [isLoading, setIsLoading] = React.useState(false)
  const [activeId, setActiveId] = React.useState<string | null>(null)
  const [message, setMessage] = React.useState<string | null>(null)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)

  React.useEffect(() => {
    queueMicrotask(() => {
      setToken(window.localStorage.getItem(tokenStorageKey) || "")
    })
  }, [])

  async function request<T>(path: string, init: RequestInit = {}) {
    const nextToken = token.trim()
    if (!nextToken) throw new Error("请先填写管理 Token。")

    const response = await fetch(`${commentsApiUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${nextToken}`,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    })

    const data = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(getErrorMessage(data) || `请求失败：${response.status}`)
    }

    return data as T
  }

  async function loadComments(nextStatus = status) {
    setIsLoading(true)
    setMessage(null)
    setErrorMessage(null)

    try {
      window.localStorage.setItem(tokenStorageKey, token.trim())
      const data = await request<AdminComment[]>(
        `/comments?status=${nextStatus}&limit=100`
      )
      setComments(data)
      setMessage(`已加载 ${data.length} 条${getStatusLabel(nextStatus)}评论。`)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setIsLoading(false)
    }
  }

  async function updateStatus(commentId: string, nextStatus: CommentStatus) {
    setActiveId(commentId)
    setMessage(null)
    setErrorMessage(null)

    try {
      await request(`/comments/${commentId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      })
      setComments((currentComments) =>
        currentComments.filter((comment) => comment.id !== commentId)
      )
      setMessage(`评论已标记为${getStatusLabel(nextStatus)}。`)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setActiveId(null)
    }
  }

  async function deleteComment(commentId: string) {
    const confirmed = window.confirm("确定要删除这条评论吗？这个操作不可恢复。")
    if (!confirmed) return

    setActiveId(commentId)
    setMessage(null)
    setErrorMessage(null)

    try {
      await request(`/comments/${commentId}`, { method: "DELETE" })
      setComments((currentComments) =>
        currentComments.filter((comment) => comment.id !== commentId)
      )
      setMessage("评论已删除。")
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setActiveId(null)
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div className="space-y-3 border-b border-border/60 pb-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-border/60 px-3 py-1 text-sm text-muted-foreground">
          <Shield className="h-4 w-4" />
          管理员
        </div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          评论审核
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          管理博客评论的审核状态。Token 只保存在当前浏览器本地，不会写入站点代码。
        </p>
      </div>

      <section className="grid gap-4 rounded-lg border border-border/60 bg-card/40 p-4 shadow-sm md:grid-cols-[minmax(0,1fr)_220px_auto]">
        <label className="space-y-2 text-sm font-medium">
          <span>管理 Token</span>
          <input
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
            placeholder="输入 Worker ADMIN_TOKEN"
          />
        </label>

        <label className="space-y-2 text-sm font-medium">
          <span>状态</span>
          <select
            value={status}
            onChange={(event) => {
              const nextStatus = event.target.value as CommentStatus
              setStatus(nextStatus)
              if (token.trim()) void loadComments(nextStatus)
            }}
            className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm outline-none transition-colors focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
          >
            {statusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-end">
          <button
            type="button"
            onClick={() => void loadComments()}
            disabled={isLoading}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-foreground px-4 text-sm font-medium text-background transition-all hover:-translate-y-0.5 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCcw className="h-4 w-4" />
            )}
            加载评论
          </button>
        </div>
      </section>

      {(message || errorMessage) && (
        <p
          className={cn(
            "rounded-lg border px-4 py-3 text-sm",
            errorMessage
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-border/60 bg-muted/40 text-muted-foreground"
          )}
        >
          {errorMessage || message}
        </p>
      )}

      <section className="space-y-4">
        {comments.length > 0 ? (
          comments.map((comment) => (
            <article
              key={comment.id}
              className="rounded-lg border border-border/60 bg-background p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{comment.author_name}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      {getStatusLabel(comment.status)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{comment.post_slug}</span>
                    {comment.author_email && <span>{comment.author_email}</span>}
                    <time dateTime={comment.created_at}>
                      {formatDate(comment.created_at)}
                    </time>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <ActionButton
                    disabled={activeId === comment.id}
                    onClick={() => updateStatus(comment.id, "approved")}
                    label="通过"
                    icon={<CheckCircle2 className="h-4 w-4" />}
                  />
                  <ActionButton
                    disabled={activeId === comment.id}
                    onClick={() => updateStatus(comment.id, "hidden")}
                    label="隐藏"
                    icon={<EyeOff className="h-4 w-4" />}
                  />
                  <ActionButton
                    disabled={activeId === comment.id}
                    onClick={() => updateStatus(comment.id, "spam")}
                    label="垃圾"
                    icon={<MessageSquareText className="h-4 w-4" />}
                  />
                  <ActionButton
                    disabled={activeId === comment.id}
                    onClick={() => deleteComment(comment.id)}
                    label="删除"
                    icon={<Trash2 className="h-4 w-4" />}
                    danger
                  />
                </div>
              </div>

              <p className="mt-4 whitespace-pre-wrap rounded-md bg-muted/30 p-3 text-sm leading-7 text-muted-foreground">
                {comment.content}
              </p>
            </article>
          ))
        ) : (
          <div className="rounded-lg border border-dashed border-border/70 px-4 py-12 text-center text-muted-foreground">
            暂无评论数据。
          </div>
        )}
      </section>
    </main>
  )
}

function ActionButton({
  label,
  icon,
  onClick,
  disabled,
  danger,
}: {
  label: string
  icon: React.ReactNode
  onClick: () => void
  disabled?: boolean
  danger?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border/70 px-3 text-sm font-medium transition-colors hover:bg-accent/40 disabled:cursor-not-allowed disabled:opacity-60",
        danger && "hover:border-destructive/40 hover:text-destructive"
      )}
    >
      {icon}
      {label}
    </button>
  )
}

function getStatusLabel(status: CommentStatus) {
  return statusOptions.find((option) => option.value === status)?.label || status
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message
  if (
    typeof error === "object" &&
    error !== null &&
    "error" in error &&
    typeof error.error === "string"
  ) {
    return error.error
  }

  return "操作失败，请稍后再试。"
}
