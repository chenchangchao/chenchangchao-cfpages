"use client"

import * as React from "react"
import { Check, Share2 } from "lucide-react"
import { cn } from "@/lib/utils"

type ShareButtonProps = {
  title: string
  className?: string
}

export function ShareButton({ title, className }: ShareButtonProps) {
  const [copied, setCopied] = React.useState(false)
  const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [])

  function showCopiedState() {
    setCopied(true)

    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => {
      setCopied(false)
    }, 2000)
  }

  async function copyCurrentUrl(url: string) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url)
    } else {
      const textarea = document.createElement("textarea")
      textarea.value = url
      textarea.setAttribute("readonly", "")
      textarea.style.position = "fixed"
      textarea.style.left = "-9999px"
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand("copy")
      document.body.removeChild(textarea)
    }

    showCopiedState()
  }

  async function handleShare() {
    const url = window.location.href

    if (navigator.share) {
      try {
        await navigator.share({ title, url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return
      }
    }

    try {
      await copyCurrentUrl(url)
    } catch (error) {
      console.warn("Failed to copy page URL:", error)
    }
  }

  const Icon = copied ? Check : Share2

  return (
    <button
      type="button"
      onClick={handleShare}
      aria-label={copied ? "链接已复制" : "分享这篇文章"}
      className={cn(
        "group inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-border/70 bg-background px-3 text-sm font-medium text-muted-foreground shadow-sm transition-all sm:px-4",
        "hover:-translate-y-0.5 hover:border-primary/30 hover:bg-accent/50 hover:text-foreground hover:shadow-md",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2",
        copied && "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-900/60 dark:bg-emerald-950/30",
        className
      )}
    >
      <Icon className="h-4 w-4 transition-transform group-hover:scale-110" />
      <span>{copied ? "已复制" : "分享"}</span>
    </button>
  )
}
