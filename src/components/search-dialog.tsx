"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Command } from "cmdk"
import Fuse from "fuse.js"
import type { IFuseOptions } from "fuse.js"
import { FileText, ImageIcon, Loader2, Search, Video } from "lucide-react"
import { Dialog } from "radix-ui"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type SearchItemType = "article" | "gallery" | "image" | "video"
type SearchMode = "all" | "title" | "content" | "gallery"

export interface SearchIndexItem {
  id: string
  type: SearchItemType
  title: string
  description?: string
  category?: string
  tags?: string[]
  url: string
  date?: string
  image?: string
  content?: string
}

const searchModes: Array<{ value: SearchMode; label: string }> = [
  { value: "all", label: "全部" },
  { value: "title", label: "标题" },
  { value: "content", label: "全文" },
  { value: "gallery", label: "相册" },
]

const typeLabels: Record<SearchItemType, string> = {
  article: "文章",
  gallery: "相册",
  image: "图片",
  video: "视频",
}

const typeIcons: Record<SearchItemType, React.ComponentType<{ className?: string }>> = {
  article: FileText,
  gallery: ImageIcon,
  image: ImageIcon,
  video: Video,
}

function getFuseOptions(mode: SearchMode): IFuseOptions<SearchIndexItem> {
  if (mode === "title") {
    return {
      threshold: 0.35,
      ignoreLocation: true,
      keys: [{ name: "title", weight: 1 }],
    }
  }

  if (mode === "content") {
    return {
      threshold: 0.4,
      ignoreLocation: true,
      keys: [
        { name: "content", weight: 0.7 },
        { name: "description", weight: 0.2 },
        { name: "title", weight: 0.1 },
      ],
    }
  }

  return {
    threshold: 0.38,
    ignoreLocation: true,
    keys: [
      { name: "title", weight: 0.45 },
      { name: "tags", weight: 0.25 },
      { name: "description", weight: 0.15 },
      { name: "category", weight: 0.1 },
      { name: "content", weight: 0.05 },
    ],
  }
}

function getSearchableItems(items: SearchIndexItem[], mode: SearchMode) {
  if (mode === "gallery") {
    return items.filter(
      (item) => item.type === "gallery" || item.type === "image" || item.type === "video"
    )
  }

  return items
}

function getExcerpt(item: SearchIndexItem, query: string) {
  const source = item.description || item.content || ""
  const normalizedQuery = query.trim().toLowerCase()

  if (!source) return item.category || "博客"
  if (!normalizedQuery) return source.slice(0, 96)

  const index = source.toLowerCase().indexOf(normalizedQuery)
  if (index === -1) return source.slice(0, 110)

  const start = Math.max(0, index - 36)
  const end = Math.min(source.length, index + normalizedQuery.length + 72)
  const prefix = start > 0 ? "..." : ""
  const suffix = end < source.length ? "..." : ""

  return `${prefix}${source.slice(start, end)}${suffix}`
}

function getDefaultItems(items: SearchIndexItem[], mode: SearchMode) {
  return getSearchableItems(items, mode).slice(0, 8)
}

export function SearchDialog() {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [mode, setMode] = React.useState<SearchMode>("all")
  const [items, setItems] = React.useState<SearchIndexItem[]>([])
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setOpen((current) => !current)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  React.useEffect(() => {
    let isMounted = true

    async function loadIndex() {
      setIsLoading(true)
      setError(null)

      try {
        const response = await fetch("/search-index.json")
        if (!response.ok) throw new Error("搜索索引加载失败")

        const data = (await response.json()) as SearchIndexItem[]
        if (isMounted) setItems(data)
      } catch (loadError) {
        if (isMounted) {
          setError(loadError instanceof Error ? loadError.message : "搜索索引加载失败")
        }
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadIndex()

    return () => {
      isMounted = false
    }
  }, [])

  const searchableItems = React.useMemo(
    () => getSearchableItems(items, mode),
    [items, mode]
  )

  const fuse = React.useMemo(
    () => new Fuse(searchableItems, getFuseOptions(mode)),
    [mode, searchableItems]
  )

  const results = React.useMemo(() => {
    const trimmedQuery = query.trim()
    if (!trimmedQuery) return getDefaultItems(items, mode)

    return fuse.search(trimmedQuery).map((result) => result.item).slice(0, 12)
  }, [fuse, items, mode, query])

  function navigateTo(item: SearchIndexItem) {
    setOpen(false)
    setQuery("")
    router.push(item.url)
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="hidden h-9 gap-2 rounded-lg px-3 text-muted-foreground md:inline-flex"
        onClick={() => setOpen(true)}
      >
        <Search className="h-4 w-4" />
        <span className="text-foreground">搜索</span>
        <kbd className="ml-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
          ⌘K
        </kbd>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={() => setOpen(true)}
        aria-label="打开搜索"
      >
        <Search className="h-4 w-4" />
      </Button>

      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        shouldFilter={false}
        loop
        label="全站搜索"
        overlayClassName="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm"
        className="fixed left-1/2 top-[12vh] z-50 w-[min(calc(100vw-2rem),48rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
      >
        <Dialog.Title className="sr-only">全站搜索</Dialog.Title>

        <div className="flex items-center gap-3 border-b border-border px-4 py-4">
          <Search className="h-5 w-5 shrink-0 text-muted-foreground" />
          <Command.Input
            value={query}
            onValueChange={setQuery}
            placeholder="搜索文章、笔记、相册、图片..."
            className="h-10 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden rounded-lg border border-border px-2 py-1 text-xs text-muted-foreground sm:block">
            Esc
          </kbd>
        </div>

        <div className="flex gap-2 border-b border-border px-4 py-3">
          {searchModes.map((searchMode) => (
            <button
              key={searchMode.value}
              type="button"
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm transition-colors",
                mode === searchMode.value
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
              onClick={() => setMode(searchMode.value)}
            >
              {searchMode.label}
            </button>
          ))}
        </div>

        <Command.List className="max-h-[60vh] overflow-y-auto p-2">
          {isLoading && (
            <div className="flex items-center gap-2 px-4 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              正在加载搜索索引...
            </div>
          )}

          {error && (
            <div className="px-4 py-10 text-sm text-destructive">
              {error}
            </div>
          )}

          {!isLoading && !error && query.trim().length === 0 && (
            <div className="px-4 py-4 text-sm text-muted-foreground">
              输入关键词开始搜索。支持标题、全文、分类和标签。
            </div>
          )}

          {!isLoading && !error && results.length === 0 && query.trim().length > 0 && (
            <Command.Empty className="px-4 py-10 text-sm text-muted-foreground">
              没有找到相关内容。
            </Command.Empty>
          )}

          {!isLoading && !error && results.length > 0 && (
            <Command.Group heading={query.trim() ? "搜索结果" : "最近内容"}>
              {results.map((item) => {
                const Icon = typeIcons[item.type]

                return (
                  <Command.Item
                    key={item.id}
                    value={item.id}
                    onSelect={() => navigateTo(item)}
                    className="flex cursor-pointer items-start gap-3 rounded-lg px-3 py-3 outline-none data-[selected=true]:bg-muted"
                  >
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card">
                      <Icon className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{item.title}</span>
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          {typeLabels[item.type]}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">
                        {getExcerpt(item, query)}
                      </p>
                      {(item.category || item.tags?.length) && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {item.category && (
                            <span className="rounded-md border border-border px-1.5 py-0.5 text-xs text-muted-foreground">
                              {item.category}
                            </span>
                          )}
                          {item.tags?.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </Command.Item>
                )
              })}
            </Command.Group>
          )}
        </Command.List>
      </Command.Dialog>
    </>
  )
}
