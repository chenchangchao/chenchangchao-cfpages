import { getSupabaseClient } from "@/lib/supabase-client"

export type ApprovedComment = {
  id: string
  post_slug: string
  author_name: string
  content: string
  created_at: string
}

export type NewCommentInput = {
  postSlug: string
  authorName: string
  authorEmail?: string
  content: string
  userAgent?: string
}

type CommentRow = ApprovedComment

export async function getApprovedComments(postSlug: string) {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from("post_comments")
    .select("id, post_slug, author_name, content, created_at")
    .eq("post_slug", postSlug)
    .eq("status", "approved")
    .order("created_at", { ascending: true })

  if (error) throw error

  return (data ?? []) as CommentRow[]
}

export async function createPendingComment(input: NewCommentInput) {
  const supabase = getSupabaseClient()
  const newComment = {
    post_slug: input.postSlug,
    author_name: input.authorName.trim(),
    author_email: normalizeOptionalText(input.authorEmail),
    content: input.content.trim(),
    status: "pending",
    user_agent: normalizeOptionalText(input.userAgent),
  } as never

  const { error } = await supabase.from("post_comments").insert(newComment)

  if (error) throw error
}

function normalizeOptionalText(value?: string) {
  const nextValue = value?.trim()
  return nextValue ? nextValue : null
}
