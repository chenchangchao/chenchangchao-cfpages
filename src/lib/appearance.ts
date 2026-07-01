export const backgroundPalettes = [
  { value: "default", label: "默认", swatch: "bg-background" },
  { value: "paper", label: "宣纸", swatch: "bg-[#fbf7ef]" },
  { value: "mint", label: "青绿", swatch: "bg-[#f1faf5]" },
  { value: "sky", label: "天青", swatch: "bg-[#f2f7ff]" },
  { value: "rose", label: "桃粉", swatch: "bg-[#fff5f7]" },
] as const

export const animationModes = [
  { value: "none", label: "关闭动画", files: [] },
  {
    value: "cats",
    label: "猫咪模式",
    files: [
      { name: "KINAKO.gif", direction: "rtl" },
      { name: "MANEKI.gif", direction: "rtl" },
    ],
  },
  {
    value: "dogs",
    label: "柯基犬模式",
    files: [
      { name: "holiday_chocolatechip.gif", direction: "rtl" },
      { name: "holiday_oreo.gif", direction: "ltr" },
    ],
  },
  {
    value: "crab",
    label: "螃蟹模式",
    files: [{ name: "christmas_crab.gif", direction: "rtl" }],
  },
] as const

export type BackgroundPalette = (typeof backgroundPalettes)[number]["value"]
export type AnimationMode = (typeof animationModes)[number]["value"]
export type AnimationDirection = (typeof animationModes)[number]["files"][number]["direction"]

export const appearanceStorageKeys = {
  background: "blog-background-palette",
  animation: "blog-animation-mode",
} as const

export const defaultBackgroundPalette: BackgroundPalette = "default"
export const defaultAnimationMode: AnimationMode = "cats"

export function isBackgroundPalette(value: string | null): value is BackgroundPalette {
  return backgroundPalettes.some((palette) => palette.value === value)
}

export function isAnimationMode(value: string | null): value is AnimationMode {
  return animationModes.some((mode) => mode.value === value)
}
