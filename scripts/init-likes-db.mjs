#!/usr/bin/env node
// 初始化点赞数据库：创建 cfpages_likes 库与 post_metrics 表（可重复执行）。
//
// 用法（在任意一台能连到云数据库的机器上）：
//   DATABASE_URL=postgresql://user:pass@host:port/postgres node scripts/init-likes-db.mjs
//   DATABASE_URL=... LIKES_DB_NAME=cfpages_likes node scripts/init-likes-db.mjs
//
// DATABASE_URL 指向同实例上的任意库即可（默认用它来 CREATE DATABASE）。

import { Client } from "pg"

const sourceUrl = process.env.DATABASE_URL
const dbName = process.env.LIKES_DB_NAME || "cfpages_likes"

if (!sourceUrl) {
  console.error("DATABASE_URL is required.")
  process.exit(1)
}

if (!/^[a-z_][a-z0-9_]*$/.test(dbName)) {
  console.error(`Invalid database name: ${dbName}`)
  process.exit(1)
}

function clientFor(database) {
  const url = new URL(sourceUrl)
  return new Client({
    host: url.hostname,
    port: url.port ? Number(url.port) : 5432,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    ssl: url.searchParams.get("sslmode") === "require" ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 8000,
  })
}

const admin = clientFor(decodeURIComponent(new URL(sourceUrl).pathname.slice(1)) || "postgres")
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
console.log("table post_metrics ready")
await sql.end()