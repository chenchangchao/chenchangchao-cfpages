"use client"

import * as React from "react"

type MarkdownContentProps = {
  html: string
}

function getMermaidTheme() {
  const root = document.documentElement
  const explicitTheme = root.dataset.theme

  if (root.classList.contains("dark")) return "dark"
  if (root.classList.contains("light")) return "default"
  if (explicitTheme) return explicitTheme === "dark" ? "dark" : "default"
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "default"
}

export function MarkdownContent({ html }: MarkdownContentProps) {
  const containerRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let cancelled = false
    let renderQueue = Promise.resolve()

    async function renderMermaidCharts() {
      if (!container || cancelled) return

      container.innerHTML = html
      const charts = Array.from(
        container.querySelectorAll<HTMLElement>("[data-mermaid-chart]")
      )

      if (charts.length === 0) return

      const { default: mermaid } = await import("mermaid")
      if (cancelled) return

      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: getMermaidTheme(),
        fontFamily: "inherit",
      })

      await mermaid.run({ nodes: charts })
    }

    function scheduleRender() {
      renderQueue = renderQueue
        .then(renderMermaidCharts)
        .catch((error) => console.warn("Failed to render Mermaid charts:", error))
    }

    scheduleRender()

    const observer = new MutationObserver(() => {
      scheduleRender()
    })

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    })

    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [html])

  return <div ref={containerRef} dangerouslySetInnerHTML={{ __html: html }} />
}
