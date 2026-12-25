"use client"

import * as React from "react"
import { Gauge, Pause, Play, RotateCcw, Volume2 } from "lucide-react"
import { cn } from "@/lib/utils"

export type ArticleAudioTrack = {
  label: string
  src: string
  voice?: string
  duration?: string
}

export type ArticleAudio = {
  src: string
  title?: string
  duration?: string
  provider?: string
  voice?: string
  tracks?: ArticleAudioTrack[]
}

type ArticleAudioPlayerProps = {
  audio: ArticleAudio
  articleTitle: string
  className?: string
}

function formatTime(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0:00"

  const minutes = Math.floor(value / 60)
  const seconds = Math.floor(value % 60)

  return `${minutes}:${seconds.toString().padStart(2, "0")}`
}

export function ArticleAudioPlayer({
  audio,
  articleTitle,
  className,
}: ArticleAudioPlayerProps) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null)
  const [isPlaying, setIsPlaying] = React.useState(false)
  const [currentTime, setCurrentTime] = React.useState(0)
  const [duration, setDuration] = React.useState(0)
  const [playbackRate, setPlaybackRate] = React.useState(1)
  const [activeTrackIndex, setActiveTrackIndex] = React.useState(0)

  const tracks = React.useMemo<ArticleAudioTrack[]>(() => {
    if (audio.tracks && audio.tracks.length > 0) return audio.tracks

    return [
      {
        label: audio.title || "朗读",
        src: audio.src,
        voice: audio.voice,
        duration: audio.duration,
      },
    ]
  }, [audio])

  const activeTrack = tracks[Math.min(activeTrackIndex, tracks.length - 1)]
  const progress = duration > 0 ? Math.min((currentTime / duration) * 100, 100) : 0
  const displayDuration = activeTrack.duration || formatTime(duration)
  const label = audio.title || `朗读：${articleTitle}`
  const activeVoice = activeTrack.voice || audio.voice

  function selectTrack(index: number) {
    if (index === activeTrackIndex) return

    const element = audioRef.current
    if (element) element.pause()

    setActiveTrackIndex(index)
    setCurrentTime(0)
    setDuration(0)
    setIsPlaying(false)
  }

  React.useEffect(() => {
    const element = audioRef.current
    if (!element) return

    element.playbackRate = playbackRate
  }, [playbackRate])

  async function togglePlayback() {
    const element = audioRef.current
    if (!element) return

    if (element.paused) {
      try {
        await element.play()
        setIsPlaying(true)
      } catch (error) {
        console.warn("Failed to play article audio:", error)
      }
      return
    }

    element.pause()
    setIsPlaying(false)
  }

  function restartAudio() {
    const element = audioRef.current
    if (!element) return

    element.currentTime = 0
    setCurrentTime(0)
  }

  function handleSeek(event: React.ChangeEvent<HTMLInputElement>) {
    const element = audioRef.current
    if (!element) return

    const nextTime = Number(event.target.value)
    element.currentTime = nextTime
    setCurrentTime(nextTime)
  }

  function cyclePlaybackRate() {
    const rates = [1, 1.25, 1.5, 2, 0.75]
    const currentIndex = rates.indexOf(playbackRate)
    const nextRate = rates[(currentIndex + 1) % rates.length]

    setPlaybackRate(nextRate)
  }

  return (
    <section
      className={cn(
        "rounded-3xl border border-border/60 bg-card/70 p-4 shadow-sm shadow-border/10 backdrop-blur sm:p-5",
        className
      )}
      aria-label="文章音频朗读"
    >
      <audio
        ref={audioRef}
        preload="metadata"
        src={activeTrack.src}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
      />

      {tracks.length > 1 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {tracks.map((track, index) => (
            <button
              key={`${track.src}-${index}`}
              type="button"
              onClick={() => selectTrack(index)}
              aria-pressed={index === activeTrackIndex}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                index === activeTrackIndex
                  ? "border-transparent bg-foreground text-background"
                  : "border-border/70 bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground"
              )}
            >
              {track.label}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={togglePlayback}
          className={cn(
            "inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-foreground text-background shadow-sm transition-all",
            "hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2"
          )}
          aria-label={isPlaying ? "暂停朗读" : "播放朗读"}
        >
          {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-0.5" />}
        </button>

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Volume2 className="h-4 w-4 text-primary" />
                <span className="truncate">{label}</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                AI 音频朗读{audio.provider ? ` · ${audio.provider}` : ""}{activeVoice ? ` · ${activeVoice}` : ""}
              </div>
            </div>

            <div className="text-xs tabular-nums text-muted-foreground">
              {formatTime(currentTime)} / {displayDuration}
            </div>
          </div>

          <div className="space-y-2">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground transition-[width]"
                style={{ width: `${progress}%` }}
              />
            </div>

            <input
              type="range"
              min={0}
              max={duration || 0}
              step={1}
              value={Math.min(currentTime, duration || 0)}
              onChange={handleSeek}
              className="sr-only"
              aria-label="调整朗读进度"
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={restartAudio}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 bg-background px-3 text-xs font-medium text-muted-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:bg-accent/50 hover:text-foreground"
          >
            <RotateCcw className="h-4 w-4" />
            重播
          </button>

          <button
            type="button"
            onClick={cyclePlaybackRate}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 bg-background px-3 text-xs font-medium text-muted-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:bg-accent/50 hover:text-foreground"
            aria-label="切换朗读倍速"
          >
            <Gauge className="h-4 w-4" />
            {playbackRate}x
          </button>
        </div>
      </div>
    </section>
  )
}
