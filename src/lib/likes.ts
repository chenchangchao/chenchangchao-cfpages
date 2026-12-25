type LikesResponse = {
  likes?: number
  error?: string
}

function likesApiPath(slug: string) {
  return `/api/likes/${encodeURIComponent(slug)}`
}

async function parseLikesResponse(response: Response): Promise<number | null> {
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as LikesResponse | null
    throw new Error(data?.error || `Likes request failed: ${response.status}`)
  }

  const data = (await response.json()) as LikesResponse
  return typeof data.likes === "number" ? data.likes : null
}

export async function getLikes(slug: string) {
  const response = await fetch(likesApiPath(slug), {
    headers: { Accept: "application/json" },
    cache: "no-store",
  })

  return (await parseLikesResponse(response)) ?? 0
}

export async function addLike(slug: string) {
  const response = await fetch(likesApiPath(slug), {
    method: "POST",
    headers: { Accept: "application/json" },
    cache: "no-store",
  })

  return parseLikesResponse(response)
}