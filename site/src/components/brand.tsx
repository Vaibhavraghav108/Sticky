import { cn } from '@/lib/utils'

// Small original line mark: the stickman's round head and spare ink body on a marker-yellow disc.
export function StickyMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <circle cx="16" cy="16" r="16" fill="var(--primary)" />
      <circle cx="16" cy="10.5" r="4.6" fill="#fffdf7" stroke="var(--ink)" strokeWidth="1.8" />
      <circle cx="14.6" cy="10" r="0.9" fill="var(--ink)" />
      <circle cx="17.6" cy="10" r="0.9" fill="var(--ink)" />
      <path d="M16 15.2v7.3M16 17.6l-4.6 2.6M16 17.6l4.8-3.4M16 22.5l-3.4 5M16 22.5l3.4 5" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  )
}

export function BrandLink({ href = '#top', className }: { href?: string; className?: string }) {
  return (
    <a href={href} className={cn('inline-flex items-center gap-2 rounded-md font-semibold tracking-tight text-ink', className)}>
      <StickyMark />
      <span className="text-lg">Sticky</span>
    </a>
  )
}

// A single hand-drawn marker stroke under a word or line.
export function Marker({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('relative inline-block', className)}>
      <span className="relative z-10">{children}</span>
      <svg
        aria-hidden="true"
        viewBox="0 0 300 24"
        preserveAspectRatio="none"
        className="absolute -bottom-[0.08em] left-[-2%] z-0 h-[0.34em] w-[104%]"
      >
        <path d="M4 15 C 70 6, 150 5, 296 11 L 294 19 C 170 14, 80 15, 6 22 Z" fill="var(--marker)" opacity="0.9" />
      </svg>
    </span>
  )
}

// Hand-drawn arrow used once in the hero to point at the video.
export function HandArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 70" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 60 C 42 64, 84 50, 108 14" />
      <path d="M93 15 L 108 13 L 108 28" />
    </svg>
  )
}
