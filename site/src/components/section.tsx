import { cn } from '@/lib/utils'

export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('mx-auto w-full max-w-[1184px] px-5 sm:px-8 lg:px-10', className)}>{children}</div>
}

export function Section({
  id,
  eyebrow,
  title,
  lead,
  className,
  children,
}: {
  id?: string
  eyebrow?: string
  title: React.ReactNode
  lead?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  const headingId = id ? `${id}-title` : undefined
  return (
    <section id={id} aria-labelledby={headingId} className={cn('scroll-mt-20 py-16 sm:py-20 lg:py-24', className)}>
      <Container>
        <header className="max-w-2xl">
          {eyebrow && <p className="font-hand text-xl text-sage-ink">{eyebrow}</p>}
          <h2 id={headingId} className="mt-1 text-[2rem] leading-[1.1] font-bold tracking-[-0.035em] text-balance sm:text-[2.6rem]">
            {title}
          </h2>
          {lead && <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">{lead}</p>}
        </header>
        <div className="mt-10 sm:mt-12">{children}</div>
      </Container>
    </section>
  )
}
