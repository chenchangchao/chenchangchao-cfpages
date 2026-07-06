import type { Metadata } from "next";
import Script from "next/script";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { SiteAppearance } from "@/components/site-appearance";
// import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  metadataBase: new URL("https://chenchangchao.com"),
  title: "陈常超 | AI Application Developer",
  description:
    "陈常超的个人主页，关注 AI Agent、RAG、数据分析、TypeScript、Python 与 PostgreSQL。",
  alternates: {
    types: {
      "application/rss+xml": [{ title: "RSS", url: "/feed.xml" }],
    },
  },
};

const themeScript = `
(() => {
  try {
    const mode = localStorage.getItem("theme-mode") || "system";
    const root = document.documentElement;

    if (mode === "light" || mode === "dark") {
      root.dataset.theme = mode;
      root.dataset.themeMode = mode;
    } else {
      root.removeAttribute("data-theme");
      root.dataset.themeMode = "system";
    }

    const background = localStorage.getItem("blog-background-palette") || "default";
    const animation = localStorage.getItem("blog-animation-mode") || "cats";

    root.dataset.bgPalette = background;
    root.dataset.animMode = animation;
  } catch (_) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning className="font-sans">
      <body>
        <Script id="site-theme-script" strategy="beforeInteractive">
          {themeScript}
        </Script>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
        <div className="min-h-screen bg-background text-foreground">
          <SiteAppearance />
          <SiteHeader />
          {children}
        </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
