export type LikesState = {
  likes: number
  liked: boolean
}

type LikesPayload = {
  likes?: number
  liked?: boolean
  counted?: boolean
  error?: string
}

function likesApiPath(slug: string) {
  return `/api/likes/${encodeURIComponent(slug)}`
}

async function requestLikes(slug: string, init?: RequestInit): Promise<LikesPayload> {
  const response = await fetch(likesApiPath(slug), {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  })

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as LikesPayload | null
    throw new Error(data?.error || `Likes request failed: ${response.status}`)
  }

  return (await response.json()) as LikesPayload
}

export async function getLikes(slug: string): Promise<LikesState> {
  const data = await requestLikes(slug)

  return { likes: data.likes ?? 0, liked: Boolean(data.liked) }
}

export async function addLike(slug: string): Promise<LikesState> {
  const data = await requestLikes(slug, { method: "POST" })

  return {
    likes: data.likes ?? 0,
    liked: data.liked !== false,
  }
}