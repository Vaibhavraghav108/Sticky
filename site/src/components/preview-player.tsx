import { useEffect, useRef, useState } from 'react'
import { Maximize2, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

type Source = { src: string; type: string }
type Line = { t: string; say?: string; see: string }

export type PreviewPlayerProps = {
  title: string
  poster: string
  sources: readonly Source[]
  hd: string
  captions: string
  note: string
  transcript: readonly Line[]
  /** Lets other buttons (e.g. "Watch with sound" in the hero) open the full player. */
  openRef?: React.MutableRefObject<(() => void) | null>
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function PreviewPlayer({ title, poster, sources, hd, captions, note, transcript, openRef }: PreviewPlayerProps) {
  const video = useRef<HTMLVideoElement>(null)
  const full = useRef<HTMLVideoElement>(null)
  const userPaused = useRef(reducedMotion()) // reduced motion: start on the poster until the viewer presses play
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState('video')

  // Autoplay (muted) while at least half the player is visible; pause when it scrolls away or the tab hides.
  useEffect(() => {
    const v = video.current
    if (!v) return
    let visible = false
    const sync = () => {
      if (visible && !document.hidden && !userPaused.current && !open) v.play().catch(() => setPlaying(false))
      else v.pause()
    }
    const io = new IntersectionObserver(([e]) => { visible = e.intersectionRatio >= 0.5; sync() }, { threshold: [0, 0.5, 1] })
    io.observe(v)
    document.addEventListener('visibilitychange', sync)
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync) }
  }, [open])

  const toggle = () => {
    const v = video.current
    if (!v) return
    if (v.paused) { userPaused.current = false; v.play().catch(() => {}) }
    else { userPaused.current = true; v.pause() }
  }

  const toggleSound = () => {
    const v = video.current
    if (!v) return
    const turnOn = muted
    v.muted = !turnOn
    setMuted(!turnOn)
    // Sound on: start from the beginning so the narration makes sense.
    if (turnOn) { v.currentTime = 0; userPaused.current = false; v.play().catch(() => {}) }
  }

  const expand = (fromStart = false) => {
    const v = video.current
    const at = fromStart || !v ? 0 : v.currentTime
    v?.pause()
    setTab('video')
    setOpen(true)
    // Wait for the dialog's video to mount, then continue where the inline one was, with sound.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const f = full.current
      if (!f) return
      f.currentTime = at
      f.muted = false
      f.play().catch(() => { f.muted = true; f.play().catch(() => {}) })
    }))
  }
  if (openRef) openRef.current = () => expand(true)

  const onOpenChange = (o: boolean) => {
    setOpen(o)
    if (!o) full.current?.pause()
  }

  return (
    <figure className="relative">
      <div className="rounded-[20px] bg-ink p-2 shadow-[0_24px_48px_-20px_rgba(36,37,30,0.45)] sm:p-2.5">
        <div className="relative overflow-hidden rounded-[13px] bg-[#dfe6ee]">
          <video
            ref={video}
            className="block aspect-video w-full"
            poster={poster}
            muted
            loop
            playsInline
            preload="metadata"
            aria-label={`${title} (preview)`}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          >
            {sources.map((s) => <source key={s.src} src={s.src} type={s.type} />)}
            <track kind="captions" src={captions} srcLang="en" label="English" />
          </video>
          {muted && (
            <button
              type="button"
              onClick={toggleSound}
              className="absolute top-2 right-2 inline-flex min-h-11 sm:top-3 sm:right-3 items-center gap-2 rounded-full bg-ink/85 px-4 text-sm font-semibold text-white shadow-lg backdrop-blur transition hover:bg-ink"
            >
              <Volume2 className="size-4" aria-hidden="true" />
              Play with sound
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 px-1.5 pt-2 pb-0.5 text-[#fffdf7]">
          <span className="mr-auto truncate pl-1 text-[13px] font-medium text-[#dedcd2]">
            Circle lesson · How the heart works · 1:00
          </span>
          <PlayerButton label={playing ? 'Pause preview' : 'Play preview'} onClick={toggle}>
            {playing ? <Pause /> : <Play />}
          </PlayerButton>
          <PlayerButton label={muted ? 'Turn sound on' : 'Mute'} onClick={toggleSound}>
            {muted ? <VolumeX /> : <Volume2 />}
          </PlayerButton>
          <PlayerButton label="Expand preview" onClick={() => expand(false)}>
            <Maximize2 />
          </PlayerButton>
        </div>
      </div>
      <figcaption className="mt-3 text-[13px] leading-snug text-muted-foreground">{note}</figcaption>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-[min(1100px,calc(100vw-24px))] gap-3 bg-card p-3 sm:max-w-[min(1100px,calc(100vw-48px))] sm:p-5">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{note}</DialogDescription>
          </DialogHeader>
          <Tabs value={tab} onValueChange={(v) => { setTab(v); if (v !== 'video') full.current?.pause() }} activationMode="manual">
            <TabsList>
              <TabsTrigger value="video">Video</TabsTrigger>
              <TabsTrigger value="transcript">Transcript</TabsTrigger>
            </TabsList>
            <TabsContent value="video" forceMount className={cn(tab !== 'video' && 'hidden')}>
              <video ref={full} className="block aspect-video w-full rounded-lg bg-ink" poster={poster} controls playsInline preload="none">
                <source src={hd} type="video/mp4" />
                {sources.map((s) => <source key={s.src} src={s.src} type={s.type} />)}
                <track kind="captions" src={captions} srcLang="en" label="English" />
              </video>
            </TabsContent>
            <TabsContent value="transcript">
              <ol className="max-h-[60vh] space-y-3 overflow-y-auto pr-2 text-sm leading-relaxed">
                {transcript.map((l) => (
                  <li key={l.t + l.see} className="grid grid-cols-[3rem_1fr] gap-2">
                    <span className="font-mono text-xs text-muted-foreground tabular-nums pt-0.5">{l.t}</span>
                    <span>
                      {l.say && <span className="block font-hand text-lg leading-snug">“{l.say}”</span>}
                      <span className="text-muted-foreground">{l.see}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </figure>
  )
}

function PlayerButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          onClick={onClick}
          className="size-11 text-[#fffdf7] hover:bg-white/10 hover:text-white focus-visible:outline-[#ffdf7d] [&_svg]:size-[18px]"
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
