#!/usr/bin/env node
// 初始化点赞数据库：创建 cfpages_likes 库、表结构、最小权限角色（可重复执行）。
//
// 用法（在任意一台能连到云数据库的机器上执行，需要建库/建角色的管理员账号）：
//   DATABASE_URL=postgresql://postgres:pass@host:port/postgres \
//   LIKES_APP_PASSWORD=<至少 32 位随机串> \
//   node scripts/init-likes-db.mjs
//
// 可选：
//   LIKES_DB_NAME   库名，默认 cfpages_likes
//   LIKES_APP_ROLE  应用角色名，默认 cfpages_app
//
// 执行后 Worker 的 DATABASE_URL 应使用应用角色：
//   postgresql://cfpages_app:<password>@host:port/cfpages_likes

import { Client } from "pg"

const sourceUrl = process.env.DATABASE_URL
const dbName = process.env.LIKES_DB_NAME || "cfpages_likes"
const appRole = process.env.LIKES_APP_ROLE || "cfpages_app"
const appPassword = process.env.LIKES_APP_PASSWORD

if (!sourceUrl) {
  console.error("DATABASE_URL is required.")
  process.exit(1)
}

if (!/^[a-z_][a-z0-9_]*$/.test(dbName) || !/^[a-z_][a-z0-9_]*$/.test(appRole)) {
  console.error("Database and role names must be lowercase snake_case identifiers.")
  process.exit(1)
}

const parsed = new URL(sourceUrl)

function clientFor(database) {
  return new Client({
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 5432,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
    ssl: parsed.searchParams.get("sslmode") === "require" ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 8000,
  })
}

const admin = clientFor(decodeURIComponent(parsed.pathname.slice(1)) || "postgres")
await admin.connect()

const existing = await admin.query("select 1 from pg_database where datname = $1", [dbName])
if (existing.rowCount === 0) {
  await admin.query(`create database ${dbName}`)
  console.log(`created database ${dbName}`)
} else {
  console.log(`database ${dbName} already exists`)
}

await admin.end()

const sql = clientFor(dbName)
await sql.connect()

await sql.query(`
  create table if not exists post_metrics (
    slug text primary key,
    likes_count integer not null default 0 check (likes_count >= 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )
`)

// 一人一赞：访客 id 由 Worker 下发的 HttpOnly cookie 提供。
await sql.query(`
  create table if not exists post_likes (
    slug text not null,
    visitor_id uuid not null,
    created_at timestamptz not null default now(),
    primary key (slug, visitor_id)
  )
`)

console.log("tables ready")

if (appPassword) {
  const roleExists = await sql.query("select 1 from pg_roles where rolname = $1", [appRole])
  if (roleExists.rowCount === 0) {
    await sql.query(`create role ${appRole} login password '${appPassword.replaceAll("'", "''")}'`)
    console.log(`created role ${appRole}`)
  } else {
    await sql.query(`alter role ${appRole} with login password '${appPassword.replaceAll("'", "''")}'`)
    console.log(`updated password for role ${appRole}`)
  }

  await sql.query(`revoke connect on database ${dbName} from public`)
  await sql.query(`grant connect on database ${dbName} to ${appRole}`)
  await sql.query(`grant usage on schema public to ${appRole}`)
  // 只给读写点赞所需的权限：没有 DELETE，也没有 DDL。
  await sql.query(`grant select, insert, update on post_metrics, post_likes to ${appRole}`)
  console.log(`granted minimal privileges to ${appRole}`)
} else {
  console.log("LIKES_APP_PASSWORD not set, skipped role creation")
}

await sql.end()