import http from "node:http"
import net from "node:net"
import path from "node:path"
import { spawn } from "node:child_process"

const rootDir = process.cwd()
const binDir = path.join(rootDir, "node_modules", ".bin")
const nextBin = path.join(binDir, "next")
const wranglerBin = path.join(binDir, "wrangler")
const publicPort = Number(process.env.PORT || 3000)
const nextPort = Number(process.env.NEXT_DEV_PORT || 3001)
const workerPort = Number(process.env.WORKER_DEV_PORT || 8787)
const workerRoutePrefix = "/api/private-posts/"
const reuseNextDev = process.env.REUSE_NEXT_DEV === "true"

let shuttingDown = false
const children = []

function startChild(name, command, args) {
  const child = spawn(command, args, {
    cwd: rootDir,
    env: process.env,
    stdio: "inherit",
  })

  child.on("error", (error) => {
    console.error(`[dev] ${name} 启动失败：${error.message}`)
    shutdown(1)
  })

  child.on("exit", (code, signal) => {
    if (shuttingDown) return
    console.error(`[dev] ${name} 已退出（${signal || code || 0}）。`)
    shutdown(code || 1)
  })

  children.push(child)
  return child
}

function getTarget(url = "/") {
  return url.startsWith(workerRoutePrefix)
    ? { name: "Worker", port: workerPort }
    : { name: "Next.js", port: nextPort }
}

function proxyHttpRequest(request, response) {
  const target = getTarget(request.url)
  const upstream = http.request(
    {
      hostname: "127.0.0.1",
      port: target.port,
      method: request.method,
      path: request.url,
      headers: request.headers,
    },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers)
      upstreamResponse.pipe(response)
    }
  )

  upstream.on("error", () => {
    if (response.headersSent) {
      response.end()
      return
    }

    response.writeHead(503, { "Content-Type": "application/json; charset=utf-8" })
    response.end(
      JSON.stringify({
        error: `${target.name} 本地服务正在启动，请稍后重试。`,
      })
    )
  })

  request.pipe(upstream)
}

function proxyWebSocket(request, clientSocket, head) {
  const target = getTarget(request.url)
  const upstreamSocket = net.connect(target.port, "127.0.0.1")

  upstreamSocket.on("connect", () => {
    const headerLines = Object.entries(request.headers).flatMap(([name, value]) => {
      if (Array.isArray(value)) return value.map((item) => `${name}: ${item}`)
      return value === undefined ? [] : [`${name}: ${value}`]
    })

    upstreamSocket.write(
      `${request.method} ${request.url} HTTP/${request.httpVersion}\r\n${headerLines.join("\r\n")}\r\n\r\n`
    )
    if (head.length > 0) upstreamSocket.write(head)
    clientSocket.pipe(upstreamSocket).pipe(clientSocket)
  })

  upstreamSocket.on("error", () => clientSocket.destroy())
  clientSocket.on("error", () => upstreamSocket.destroy())
}

const proxy = http.createServer(proxyHttpRequest)
proxy.on("upgrade", proxyWebSocket)
proxy.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`[dev] 端口 ${publicPort} 已被占用，请先停止旧的开发服务器再重试。`)
  } else {
    console.error(`[dev] 本地代理启动失败：${error.message}`)
  }
  shutdown(1)
})

function shutdown(exitCode = 0) {
  if (shuttingDown) return
  shuttingDown = true

  proxy.close(() => undefined)
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM")
  }

  setTimeout(() => process.exit(exitCode), 250).unref()
}

process.on("SIGINT", () => shutdown(0))
process.on("SIGTERM", () => shutdown(0))

if (reuseNextDev) {
  console.log(`[dev] 复用已经运行的 Next.js：http://localhost:${nextPort}`)
} else {
  startChild("Next.js", nextBin, ["dev", "--port", String(nextPort)])
}
startChild("Cloudflare Worker", wranglerBin, [
  "dev",
  "--config",
  "wrangler.dev.toml",
  "--local",
  "--port",
  String(workerPort),
  "--persist-to",
  ".wrangler/state",
  "--log-level",
  "warn",
  "--show-interactive-dev-session=false",
])

proxy.listen(publicPort, "127.0.0.1", () => {
  console.log(`\n[dev] 网站：http://localhost:${publicPort}`)
  console.log(`[dev] Next.js：http://localhost:${nextPort}`)
  console.log(`[dev] 私密文章 API：http://localhost:${workerPort}\n`)
})
