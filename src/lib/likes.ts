import { getSupabaseClient } from "@/lib/supabase-client"

type LikesRow = {
  likes_count: number
}

export async function getLikes(slug: string) {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from("post_metrics")
    .select("likes_count")
    .eq("slug", slug)
    .maybeSingle()

  if (error) throw error

  return (data as LikesRow | null)?.likes_count ?? 0
}

export async function addLike(slug: string) {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase.rpc(
    "increment_likes" as never,
    { page_slug: slug } as never
  )

  if (error) throw error

  if (typeof data === "number") return data

  return null
}
