"use client"

import * as React from "react"
import { MessageCircle, Send } from "lucide-react"
import {
  createPendingComment,
  getApprovedComments,
  type ApprovedComment,
} from "@/lib/comments"
import { cn } from "@/lib/utils"

type CommentSectionProps = {
  slug: string
}

type CommentFormState = {
  authorName: string
  authorEmail: string
  content: string
  company: string
}

const initialFormState: CommentFormState = {
  authorName: "",
  authorEmail: "",
  content: "",
  company: "",
}

function getCooldownKey(slug: string) {
  return `chenchangchao:comment-cooldown:${slug}`
}

function formatCommentDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value))
}

function isValidEmail(value: string) {
  if (!value.trim()) return true
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

export function CommentSection({ slug }: CommentSectionProps) {
  const [comments, setComments] = React.useState<ApprovedComment[]>([])
  const [form, setForm] = React.useState<CommentFormState>(initialFormState)
  const [isLoading, setIsLoading] = React.useState(true)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [message, setMessage] = React.useState<string | null>(null)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)

  React.useEffect(() => {
    let isMounted = true

    getApprovedComments(slug)
      .then((nextComments) => {
        if (isMounted) setComments(nextComments)
      })
      .catch((error: unknown) => {
        console.warn("Failed to load comments:", error)
        if (isMounted) setErrorMessage("评论暂时加载失败。")
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [slug])

  function updateField(field: keyof CommentFormState, value: string) {
    setForm((currentForm) => ({ ...currentForm, [field]: value }))
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    setMessage(null)
    setErrorMessage(null)

    if (form.company.trim()) {
      setForm(initialFormState)
      setMessage("评论已提交，审核后展示。")
      return
    }

    const authorName = form.authorName.trim()
    const content = form.content.trim()

    if (authorName.length < 1 || authorName.length > 40) {
      setErrorMessage("昵称需要在 1 到 40 个字之间。")
      return
    }

    if (content.length < 1 || content.length > 1000) {
      setErrorMessage("评论内容需要在 1 到 1000 个字之间。")
      return
    }

    if (!isValidEmail(form.authorEmail)) {
      setErrorMessage("邮箱格式看起来不太对。")
      return
    }

    const cooldownKey = getCooldownKey(slug)
    const lastSubmittedAt = Number(window.localStorage.getItem(cooldownKey) || 0)
    if (Date.now() - lastSubmittedAt < 30_000) {
      setErrorMessage("刚刚已经提交过啦，稍等片刻再发。")
      return
    }

    setIsSubmitting(true)
    try {
      await createPendingComment({
        postSlug: slug,
        authorName,
        authorEmail: form.authorEmail,
        content,
        userAgent: window.navigator.userAgent,
      })

      window.localStorage.setItem(cooldownKey, String(Date.now()))
      setForm(initialFormState)
      setMessage("评论已提交，审核后展示。")
    } catch (error: unknown) {
      console.warn("Failed to submit comment:", error)
      setErrorMessage("评论提交失败，请稍后再试。")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section
      className="space-y-6 border-t border-border/60 pt-8"
      aria-labelledby="comments-heading"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="comments-heading"
            className="flex items-center gap-2 text-2xl font-semibold tracking-tight"
          >
            <MessageCircle className="h-5 w-5 text-primary/70" />
            评论
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            留下你的想法，评论审核后会展示在这里。
          </p>
        </div>
        <div className="rounded-full border border-border/60 px-3 py-1 text-sm text-muted-foreground">
          {comments.length} 条已展示
        </div>
      </div>

      <div className="space-y-4">
        {isLoading ? (
          <p className="rounded-lg border border-border/60 bg-card/40 px-4 py-5 text-sm text-muted-foreground">
            正在加载评论...
          </p>
        ) : comments.length > 0 ? (
          comments.map((comment) => (
            <article
              key={comment.id}
              className="rounded-lg border border-border/60 bg-card/40 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 font-medium">
                  <span>{comment.author_name}</span>
                </div>
                <time
                  dateTime={comment.created_at}
                  className="text-xs text-muted-foreground"
                >
                  {formatCommentDate(comment.created_at)}
                </time>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">
                {comment.content}
              </p>
            </article>
          ))
        ) : (
          <p className="rounded-lg border border-dashed border-border/70 px-4 py-5 text-sm text-muted-foreground">
            还没有公开评论，可以做第一个留言的人。
          </p>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-lg border border-border/60 bg-background p-4 shadow-sm"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm font-medium">
            <span>昵称</span>
            <input
              value={form.authorName}
              onChange={(event) => updateField("authorName", event.target.value)}
              maxLength={40}
              required
              className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
              placeholder="怎么称呼你"
            />
          </label>

          <label className="space-y-2 text-sm font-medium">
            <span>邮箱</span>
            <input
              type="email"
              value={form.authorEmail}
              onChange={(event) => updateField("authorEmail", event.target.value)}
              maxLength={120}
              className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
              placeholder="可选，不公开"
            />
          </label>
        </div>

        <label className="hidden">
          <span>Company</span>
          <input
            tabIndex={-1}
            autoComplete="off"
            value={form.company}
            onChange={(event) => updateField("company", event.target.value)}
          />
        </label>

        <label className="space-y-2 text-sm font-medium">
          <span>评论</span>
          <textarea
            value={form.content}
            onChange={(event) => updateField("content", event.target.value)}
            maxLength={1000}
            required
            rows={5}
            className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm leading-6 outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
            placeholder="写下你想说的话..."
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className={cn(
              "text-sm",
              errorMessage ? "text-destructive" : "text-muted-foreground"
            )}
          >
            {errorMessage || message || "评论会先进入审核队列。"}
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-foreground px-4 text-sm font-medium text-background transition-all hover:-translate-y-0.5 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
          >
            <Send className="h-4 w-4" />
            {isSubmitting ? "提交中" : "提交评论"}
          </button>
        </div>
      </form>
    </section>
  )
}
