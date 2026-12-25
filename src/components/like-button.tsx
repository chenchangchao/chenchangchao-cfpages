"use client"

import * as React from "react"
import { Heart } from "lucide-react"
import { addLike, getLikes } from "@/lib/likes"
import { cn } from "@/lib/utils"

type LikeButtonProps = {
  slug: string
  initialLikes?: number
}

function getStorageKey(slug: string) {
  return `chenchangchao:post-liked:${slug}`
}

export function LikeButton({ slug, initialLikes = 0 }: LikeButtonProps) {
  const [likes, setLikes] = React.useState(initialLikes)
  const [hasLiked, setHasLiked] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const [isPending, startTransition] = React.useTransition()

  React.useEffect(() => {
    let isMounted = true

    queueMicrotask(() => {
      if (isMounted) {
        setHasLiked(window.localStorage.getItem(getStorageKey(slug)) === "1")
      }
    })

    getLikes(slug)
      .then((state) => {
        if (!isMounted) return
        setLikes(state.likes)
        if (state.liked) {
          setHasLiked(true)
          window.localStorage.setItem(getStorageKey(slug), "1")
        }
      })
      .catch(() => {
        // Keep the static fallback count if reading metrics is unavailable.
      })

    return () => {
      isMounted = false
    }
  }, [slug])

  function handleLike() {
    if (hasLiked || isPending) return

    const storageKey = getStorageKey(slug)
    const previousLikes = likes

    setErrorMessage(null)
    setHasLiked(true)
    setLikes((currentLikes) => currentLikes + 1)
    window.localStorage.setItem(storageKey, "1")

    startTransition(async () => {
      try {
        const state = await addLike(slug)
        setLikes(state.likes)
        if (!state.liked) {
          window.localStorage.removeItem(storageKey)
          setHasLiked(false)
        }
      } catch (error: unknown) {
        console.warn("Failed to add post like:", error)
        window.localStorage.removeItem(storageKey)
        setHasLiked(false)
        setLikes(previousLikes)
        setErrorMessage("稍后再试")
      }
    })
  }

  return (
    <button
      type="button"
      onClick={handleLike}
      disabled={hasLiked || isPending}
      aria-pressed={hasLiked}
      aria-label={hasLiked ? "已点赞" : "给这篇文章点赞"}
      className={cn(
        "group inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-border/70 bg-background px-3 text-sm font-medium text-muted-foreground shadow-sm transition-all sm:px-4",
        "hover:-translate-y-0.5 hover:border-rose-300 hover:text-rose-500 hover:shadow-md",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-2",
        hasLiked && "border-rose-200 bg-rose-50 text-rose-500 dark:border-rose-900/60 dark:bg-rose-950/30",
        (hasLiked || isPending) && "cursor-default hover:translate-y-0"
      )}
    >
      <Heart
        className={cn(
          "h-4 w-4 transition-transform",
          !hasLiked && "group-hover:scale-110",
          hasLiked && "fill-current"
        )}
      />
      <span>{likes}</span>
      <span className="text-xs">
        {errorMessage || (isPending ? "保存中" : hasLiked ? "已喜欢" : "喜欢")}
      </span>
    </button>
  )
}
