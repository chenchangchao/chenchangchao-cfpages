"use client"

import * as React from "react"
import {
  appearanceStorageKeys,
  animationModes,
  defaultAnimationMode,
  defaultBackgroundPalette,
  isAnimationMode,
  isBackgroundPalette,
  type AnimationMode,
  type BackgroundPalette,
} from "@/lib/appearance"

type AppearanceDetail = {
  background?: BackgroundPalette
  animation?: AnimationMode
}

export const appearanceChangedEvent = "site-appearance-change"

function subscribeToAppearanceChange(callback: () => void) {
  if (typeof window === "undefined") return () => {}

  function handleStorage(event: StorageEvent) {
    if (
      event.key === appearanceStorageKeys.background ||
      event.key === appearanceStorageKeys.animation
    ) {
      callback()
    }
  }

  window.addEventListener(appearanceChangedEvent, callback)
  window.addEventListener("storage", handleStorage)

  return () => {
    window.removeEventListener(appearanceChangedEvent, callback)
    window.removeEventListener("storage", handleStorage)
  }
}

function getStoredBackground(): BackgroundPalette {
  if (typeof window === "undefined") return defaultBackgroundPalette

  const value = window.localStorage.getItem(appearanceStorageKeys.background)
  return isBackgroundPalette(value) ? value : defaultBackgroundPalette
}

function getStoredAnimation(): AnimationMode {
  if (typeof window === "undefined") return defaultAnimationMode

  const value = window.localStorage.getItem(appearanceStorageKeys.animation)
  return isAnimationMode(value) ? value : defaultAnimationMode
}

export function updateSiteAppearance(detail: AppearanceDetail) {
  if (typeof window === "undefined") return

  if (detail.background) {
    window.localStorage.setItem(appearanceStorageKeys.background, detail.background)
    document.documentElement.dataset.bgPalette = detail.background
  }

  if (detail.animation) {
    window.localStorage.setItem(appearanceStorageKeys.animation, detail.animation)
    document.documentElement.dataset.animMode = detail.animation
  }

  window.dispatchEvent(new CustomEvent<AppearanceDetail>(appearanceChangedEvent, { detail }))
}

export function useBackgroundPalette() {
  return React.useSyncExternalStore(
    subscribeToAppearanceChange,
    getStoredBackground,
    () => defaultBackgroundPalette
  )
}

export function useAnimationMode() {
  return React.useSyncExternalStore(
    subscribeToAppearanceChange,
    getStoredAnimation,
    () => defaultAnimationMode
  )
}

export function SiteAppearance() {
  const background = useBackgroundPalette()
  const animation = useAnimationMode()

  React.useEffect(() => {
    document.documentElement.dataset.bgPalette = background
    document.documentElement.dataset.animMode = animation
  }, [background, animation])

  const activeMode = animationModes.find((mode) => mode.value === animation)

  return (
    <div className="site-ambient-animation pointer-events-none fixed inset-x-0 top-0 z-60 h-14 overflow-hidden max-md:hidden">
      <span className="sr-only">顶部动画</span>
      {activeMode?.files.map((file, index) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={file.name}
          src={`/static/anim/${file.name}`}
          alt=""
          aria-hidden="true"
          className={`site-ambient-sprite site-ambient-sprite--${file.direction}`}
          style={
            {
              "--sprite-delay": `${index * 4.5}s`,
              "--sprite-lane": `${-0.2 + (index % 2) * 0.35}rem`,
              "--sprite-duration": `${46 + index * 8}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  )
}
