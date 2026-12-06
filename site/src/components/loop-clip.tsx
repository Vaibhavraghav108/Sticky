import { useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { cn } from '@/lib/utils'

export type Media = { poster: string; src?: string; alt: string }

// A short clip that loops only while on screen, always starting muted. Without `src` (or with reduced
// motion) it is a still image. `sound` adds a small toggle for clips that have audio.
export function LoopClip({ media, className, wide, sound }: { media: Media; className?: string; wide?: boolean; sound?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [muted, setMuted] = useState(true)
  const still = !media.src || (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const v = ref.current
    if (!v) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => {})
      else { v.pause(); v.muted = true; setMuted(true) }
    }, { threshold: 0.4 })
    io.observe(v)
    return () => io.disconnect()
  }, [])

  const toggle = () => {
    const v = ref.current
    if (!v) return
    v.muted = !muted
    if (muted) { v.currentTime = 0; v.play().catch(() => {}) }
    setMuted(!muted)
  }

  const box = cn('block w-full rounded-xl border border-border bg-[#e8e9e6] object-cover', wide ? 'aspect-[3/2]' : 'aspect-[4/3]', className)
  if (still) return <img src={media.poster} alt={media.alt} width={wide ? 720 : 640} height={480} loading="lazy" decoding="async" className={box} />
  return (
    <div className="relative">
      <video ref={ref} className={box} poster={media.poster} muted loop playsInline preload="none" aria-label={media.alt}>
        <source src={media.src} type="video/mp4" />
      </video>
      {sound && (
        <button
          type="button"
          onClick={toggle}
          aria-pressed={!muted}
          className="absolute right-2 bottom-2 inline-flex h-9 items-center gap-1.5 rounded-full border border-ink/15 bg-[#fffdf7]/95 px-3 text-[13px] font-semibold text-ink shadow-sm transition-colors hover:bg-white"
        >
          {muted ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}
          {muted ? 'Hear him' : 'Mute'}
        </button>
      )}
    </div>
  )
}
