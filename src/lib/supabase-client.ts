import { createClient } from "@supabase/supabase-js"

const fallbackSupabaseUrl = "https://qfxwgtwssapfznhvctnf.supabase.co"
const fallbackSupabaseAnonKey =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFmeHdndHdzc2FwZnpuaHZjdG5mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE5OTMxNDYsImV4cCI6MjA5NzU2OTE0Nn0.hBD8EkY2E5Y6INc4Gt0yP-wO9pIi5EDhxaJIBakyXe8"

let supabaseClient: ReturnType<typeof createClient> | null = null

export function getSupabaseClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || fallbackSupabaseUrl
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || fallbackSupabaseAnonKey

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Missing Supabase public environment variables.")
  }

  supabaseClient ??= createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })

  return supabaseClient
}
