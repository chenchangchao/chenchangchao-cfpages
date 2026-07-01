"use client"

import * as React from "react"
import { Check, Moon, Palette, Settings, Sparkles, Sun } from "lucide-react"
import { useTheme } from "next-themes"
import { Dialog } from "radix-ui"

import { Button } from "@/components/ui/button"
import { updateSiteAppearance, useAnimationMode, useBackgroundPalette } from "@/components/site-appearance"
import { cn } from "@/lib/utils"
import {
  animationModes,
  backgroundPalettes,
  type AnimationMode,
  type BackgroundPalette,
} from "@/lib/appearance"

const themeOptions = [
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
  { value: "system", label: "系统", icon: Sparkles },
] as const

export function ThemeToggle() {
  const { setTheme, theme } = useTheme()
  const [open, setOpen] = React.useState(false)
  const background = useBackgroundPalette()
  const animation = useAnimationMode()

  function selectBackground(value: BackgroundPalette) {
    updateSiteAppearance({ background: value })
  }

  function selectAnimation(value: AnimationMode) {
    updateSiteAppearance({ animation: value })
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon" className="w-9 h-9" aria-label="打开设置">
          <Settings className="h-[1.2rem] w-[1.2rem]" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-70 bg-foreground/35 backdrop-blur-[1px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-80 grid w-[min(calc(100vw-2rem),44rem)] max-h-[min(42rem,calc(100vh-2rem))] -translate-x-1/2 -translate-y-1/2 grid-rows-[auto_1fr_auto] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-2xl outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <div className="h-1 bg-[linear-gradient(90deg,#f97316,#facc15,#fb923c,#f97316)]" />
          <div className="border-b px-6 py-5">
            <Dialog.Title className="text-2xl font-semibold tracking-tight">设置</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted-foreground">
              调整网站主题、背景颜色和顶部动画模式。
            </Dialog.Description>
          </div>

          <div className="min-h-0 overflow-y-auto px-6 py-6">
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                <Sun className="h-4 w-4" />
                主题
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {themeOptions.map((option) => {
                  const Icon = option.icon
                  const active = (theme || "system") === option.value

                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setTheme(option.value)}
                      className={cn(
                        "flex h-12 items-center justify-between rounded-md border px-3 text-left text-sm transition-colors hover:bg-accent",
                        active && "border-primary bg-accent text-accent-foreground"
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="h-4 w-4" />
                        {option.label}
                      </span>
                      {active && <Check className="h-4 w-4" />}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="mt-8 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                <Palette className="h-4 w-4" />
                背景颜色
              </div>
              <div className="grid gap-2 sm:grid-cols-5">
                {backgroundPalettes.map((palette) => {
                  const active = background === palette.value

                  return (
                    <button
                      key={palette.value}
                      type="button"
                      onClick={() => selectBackground(palette.value)}
                      className={cn(
                        "flex h-18 flex-col items-center justify-center gap-2 rounded-md border text-xs font-medium transition-colors hover:bg-accent",
                        active && "border-primary bg-accent text-accent-foreground"
                      )}
                    >
                      <span className={cn("h-6 w-6 rounded-full border shadow-inner", palette.swatch)} />
                      {palette.label}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="mt-8 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                <Sparkles className="h-4 w-4" />
                动画模式
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {animationModes.map((mode) => {
                  const active = animation === mode.value

                  return (
                    <button
                      key={mode.value}
                      type="button"
                      onClick={() => selectAnimation(mode.value)}
                      className={cn(
                        "flex min-h-16 items-center justify-between gap-4 rounded-md border px-4 py-3 text-left text-sm transition-colors hover:bg-accent",
                        active && "border-primary bg-accent text-accent-foreground"
                      )}
                    >
                      <span>
                        <span className="block font-medium">{mode.label}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {mode.files.length ? `${mode.files.length} 个顶部 GIF` : "隐藏顶部 GIF"}
                        </span>
                      </span>
                      <span className="flex min-w-16 justify-end">
                        {mode.files.slice(0, 2).map((file) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={file.name}
                            src={`/static/anim/${file.name}`}
                            alt=""
                            aria-hidden="true"
                            className="-ml-2 h-9 w-auto rounded-sm object-contain"
                          />
                        ))}
                        {active && <Check className="ml-2 h-4 w-4 self-center" />}
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>
          </div>

          <div className="flex justify-end gap-2 border-t px-6 py-4">
            <Dialog.Close asChild>
              <Button variant="ghost">取消</Button>
            </Dialog.Close>
            <Dialog.Close asChild>
              <Button>保存</Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
