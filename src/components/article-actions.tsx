"use client"

import { LikeButton } from "@/components/like-button"
import { ShareButton } from "@/components/share-button"

type ArticleActionsProps = {
  slug: string
  title: string
  initialLikes?: number
}

export function ArticleActions({ slug, title, initialLikes = 0 }: ArticleActionsProps) {
  return (
    <div className="flex w-full flex-wrap items-center justify-center gap-2 px-2 py-2 sm:gap-3 sm:px-0 sm:py-0">
      <LikeButton slug={slug} initialLikes={initialLikes} />
      <ShareButton title={title} />
    </div>
  )
}
