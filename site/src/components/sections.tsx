import { motion } from 'motion/react'
import { ArrowRight, Crop, FolderLock, Mic } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { HandArrow, Marker, BrandLink } from '@/components/brand'
import { Container, Section } from '@/components/section'
import { PreviewPlayer } from '@/components/preview-player'
import { LoopClip } from '@/components/loop-clip'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Expand } from 'lucide-react'
import { audiences, credits, faq, features, founders, receipt, receiptNote, receiptTotal, tokenHabits, nav, pace, privacy, showcase, steps, transcript, video } from '@/content'

export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="ruled relative overflow-hidden border-b border-border/70">
      <Container className="grid grid-cols-1 items-center gap-10 py-12 sm:py-16 lg:grid-cols-[0.82fr_1.18fr] lg:gap-12 lg:py-20">
        <motion.div className="min-w-0" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
          <Badge variant="outline" className="h-7 gap-1.5 rounded-full border-ink/25 bg-card px-3 text-xs font-semibold text-ink">
            <span className="size-1.5 rounded-full bg-[#e0a100]" aria-hidden="true" />
            In development
          </Badge>
          <h1 id="hero-title" className="mt-5 text-[2.6rem] leading-[1.02] font-bold tracking-[-0.045em] text-balance sm:text-6xl lg:text-[4.4rem]">
            Stuck on something?
            <span className="mt-1 block font-hand text-[1.08em] leading-[0.98] font-normal tracking-[-0.02em]">
              <Marker>Circle it.</Marker>
            </span>
          </h1>
          <p className="mt-5 max-w-[34rem] text-[1.06rem] leading-relaxed text-muted-foreground sm:text-lg">
            A little stickman lives on your desktop. Circle a diagram, highlight a paragraph or open a PDF, and he acts out the
            explanation right where you’re reading, with arrows, moving parts and his own voice.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2 sm:gap-3">
            <Button asChild size="lg" className="h-12 rounded-full px-6 text-[15px] font-semibold shadow-[0_2px_0_#c99a14] hover:bg-[#f5be31]">
              <a href="#features">
                See what he can do <ArrowRight aria-hidden="true" />
              </a>
            </Button>
            <a href="#how-it-works" className="rounded-full px-3 py-3 text-[15px] font-semibold text-ink underline-offset-4 hover:underline">
              How it works
            </a>
          </div>
          <p className="mt-6 hidden items-center gap-2 font-hand text-xl text-sage-ink lg:flex">
            this is the real app, explaining a heart diagram
            <HandArrow className="h-10 w-16 -translate-y-3 text-sage-ink" />
          </p>
        </motion.div>
        <motion.div className="min-w-0" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.08 }}>
          <PreviewPlayer {...video} transcript={transcript} />
        </motion.div>
      </Container>
    </section>
  )
}

export function HowItWorks() {
  return (
    <Section id="how-it-works" eyebrow="how it works" title="From “huh?” to “oh!” in three moves">
      <ol className="grid gap-10 md:grid-cols-3 md:gap-6 lg:gap-8">
        {steps.map((s) => (
          <li key={s.n} className="min-w-0">
            <LoopClip media={s.media} />
            <div className="mt-5 flex items-baseline gap-3">
              <span aria-hidden="true" className="font-hand text-4xl leading-none text-[#e0a100]">{s.n}</span>
              <h3 className="text-xl font-bold tracking-tight">{s.title}</h3>
            </div>
            <p className="mt-2 leading-relaxed text-muted-foreground">{s.body}</p>
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`${s.title}: options`}>
              {s.kinds.map((k) => (
                <li key={k} className="rounded-full border border-border bg-card px-2.5 py-1 text-[13px] font-medium text-ink">{k}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </Section>
  )
}

export function Explore() {
  return (
    <Section
      id="explore"
      eyebrow="what you get"
      title="On the page, or on a whiteboard"
      lead="Short speech bubbles, not paragraphs. Every sentence comes with something you can see move."
    >
      <Tabs defaultValue={showcase[0].id} className="gap-6">
        <TabsList className="h-auto w-fit max-w-full justify-start gap-1 overflow-x-auto rounded-full bg-muted p-1">
          {showcase.map((s) => (
            <TabsTrigger key={s.id} value={s.id} className="min-h-10 flex-none rounded-full px-3.5 text-sm font-semibold sm:px-4 data-[state=active]:bg-card data-[state=active]:shadow-sm">
              {s.tab}
            </TabsTrigger>
          ))}
        </TabsList>
        {showcase.map((s) => (
          <TabsContent key={s.id} value={s.id} className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.35fr_0.65fr] lg:gap-12">
            <div className="rounded-2xl border border-border bg-[#e8e9e6] p-3 sm:p-5">
              <img
                src={s.image.src}
                width={s.image.width}
                height={s.image.height}
                alt={s.image.alt}
                loading="lazy"
                decoding="async"
                className={s.id === 'ask' ? 'mx-auto block h-auto max-h-[460px] w-auto max-w-full rounded-lg' : 'block h-auto w-full rounded-lg'}
              />
            </div>
            <div>
              <h3 className="text-2xl font-bold tracking-tight">{s.title}</h3>
              <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{s.body}</p>
              <p className="mt-6 inline-block -rotate-1 rounded-sm bg-[#fff3b8] px-4 py-3 font-hand text-xl leading-snug text-ink shadow-[0_6px_14px_-8px_rgba(36,37,30,0.35)]">
                {s.note}
              </p>
            </div>
          </TabsContent>
        ))}
      </Tabs>
    </Section>
  )
}

export function Pace() {
  return (
    <Section eyebrow="your speed" title="Learn at your pace, at your level">
      <dl className="grid gap-x-10 sm:grid-cols-2">
        {pace.map((p) => (
          <div key={p.title} className="border-t border-border py-6">
            <dt className="text-lg font-bold tracking-tight">{p.title}</dt>
            <dd className="mt-2 max-w-md leading-relaxed text-muted-foreground">{p.body}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

const privacyIcons = [Crop, FolderLock, Mic]

export function Privacy() {
  return (
    <section id="privacy" aria-labelledby="privacy-title" className="scroll-mt-20 pb-16 sm:pb-20 lg:pb-24">
      <Container>
        <div className="rounded-[24px] bg-sage px-6 py-10 sm:px-10 sm:py-12 lg:px-14">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="font-hand text-xl text-sage-ink">privacy</p>
              <h2 id="privacy-title" className="mt-1 text-[2rem] leading-[1.1] font-bold tracking-[-0.035em] sm:text-[2.6rem]">
                Runs on your machine
              </h2>
              <p className="mt-4 max-w-sm leading-relaxed text-[#3d4a42]">What you don’t circle or select never leaves your computer.</p>
            </div>
            <ul className="grid gap-6 sm:grid-cols-3 lg:gap-8">
              {privacy.map((p, i) => {
                const Icon = privacyIcons[i]
                return (
                  <li key={p.title}>
                    <Icon className="size-6 text-sage-ink" aria-hidden="true" strokeWidth={1.8} />
                    <h3 className="mt-3 font-bold tracking-tight">{p.title}</h3>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-[#3d4a42]">{p.body}</p>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </Container>
    </section>
  )
}

// FAQ: off the page for now (owner, 2026-12-05); add <Faq /> back in App.tsx and the nav link in content.ts.
export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-t border-border/70 py-16 sm:py-20 lg:py-24">
      <Container className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-12">
        <div>
          <p className="font-hand text-xl text-sage-ink">questions</p>
          <h2 id="faq-title" className="mt-1 text-[2rem] leading-[1.1] font-bold tracking-[-0.035em] sm:text-[2.6rem]">
            Good questions
          </h2>
        </div>
        <Accordion type="multiple" defaultValue={[faq[0].id]} className="border-t border-border">
          {faq.map((f) => (
            <AccordionItem key={f.id} value={f.id}>
              <AccordionTrigger className="py-5 text-base font-semibold hover:no-underline">{f.q}</AccordionTrigger>
              <AccordionContent className="pb-5 text-[15px] leading-relaxed text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Container>
    </section>
  )
}

// Early access: off the page until there is a sign-up service (owner, 2026-12-05); add <EarlyAccess /> back in App.tsx.
export function EarlyAccess() {
  return (
    <section id="early-access" aria-labelledby="early-title" className="scroll-mt-20 pb-16 sm:pb-20">
      <Container>
        <div className="relative overflow-hidden rounded-[24px] border border-[#d9bd68] bg-[#f8e4a1] px-6 py-10 sm:px-10 sm:py-12 lg:px-14">
          <div className="grid items-center gap-8 lg:grid-cols-[1fr_auto]">
            <div>
              <h2 id="early-title" className="text-[2rem] leading-[1.1] font-bold tracking-[-0.035em] text-[#272018] sm:text-[2.6rem]">
                Want Sticky on your desktop?
              </h2>
              <p className="mt-3 max-w-xl text-lg leading-relaxed text-[#514632]">
                Early access is opening soon. Say hi and you’ll hear first when there’s a build to try.
              </p>
            </div>
            <Button asChild size="lg" className="h-12 justify-self-start rounded-full bg-ink px-6 text-[15px] font-semibold text-[#fffdf7] hover:bg-ink/90 focus-visible:outline-[#245346]">
              <a href={credits.author.href}>
                Get in touch <ArrowRight aria-hidden="true" />
              </a>
            </Button>
          </div>
        </div>
      </Container>
    </section>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border/70 py-10">
      <Container>
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <BrandLink />
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              {nav.map((l) => (
                <li key={l.href}>
                  <a href={l.href} className="hover:text-foreground">{l.label}</a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <Separator className="my-6" />
        <div className="flex flex-col gap-2 text-[13px] leading-relaxed text-muted-foreground sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} Sticky</span>
          <a href={credits.heart.href} className="hover:text-foreground">{credits.heart.text}</a>
        </div>
      </Container>
    </footer>
  )
}

function GithubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={className} fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

export function Founders() {
  return (
    <section id="team" aria-labelledby="team-title" className="scroll-mt-20 border-t border-border/70 py-16 sm:py-20">
      <Container className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:gap-12">
        <div>
          <p className="font-hand text-xl text-sage-ink">the team</p>
          <h2 id="team-title" className="mt-1 text-[2rem] leading-[1.1] font-bold tracking-[-0.035em] sm:text-[2.6rem]">
            Who’s building Sticky
          </h2>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2">
          {founders.map((f) => (
            <li key={f.github}>
              <a
                href={`https://github.com/${f.github}`}
                className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-ink/40 sm:p-5"
              >
                <img
                  src={`https://github.com/${f.github}.png?size=160`}
                  alt=""
                  width={64}
                  height={64}
                  loading="lazy"
                  className="size-16 shrink-0 rounded-full border border-border bg-muted"
                />
                <span className="min-w-0">
                  <span className="block text-lg font-bold tracking-tight">{f.name}</span>
                  <span className="block text-sm text-muted-foreground">{f.role}</span>
                  <span className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-ink underline-offset-4 group-hover:underline">
                    <GithubMark className="size-4" />
                    @{f.github}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  )
}

export function Tokens() {
  return (
    <Section
      id="tokens"
      eyebrow="light on tokens"
      title="Big explanations, tiny token bill"
      lead="Sticky never asks the AI to make a video. It asks for a short script, and your computer does the drawing, moving and talking."
    >
      <div className="grid items-start gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
        <figure className="relative mx-auto w-full max-w-[560px] lg:mx-0">
          <div className="rotate-[-0.6deg] rounded-sm border border-border bg-[#fffef9] px-5 pt-6 pb-5 font-mono text-[13px] leading-snug shadow-[0_18px_36px_-22px_rgba(36,37,30,0.45)] sm:px-7 sm:text-sm">
            <p className="text-center font-hand text-2xl tracking-normal">one lesson, itemised</p>
            <p className="mt-1 text-center text-[11px] tracking-[0.18em] text-muted-foreground uppercase">tokens, Low model, median</p>
            <div className="my-4 border-t border-dashed border-ink/40" />
            <ul className="space-y-3">
              {receipt.map((r) => (
                <li key={r.item} className="grid grid-cols-[1fr_auto] gap-x-3">
                  <span className="font-semibold text-ink">{r.item}</span>
                  <span className={r.cost === '0' ? 'font-bold text-sage-ink' : 'font-semibold text-ink'}>{r.cost}</span>
                  <span className="col-span-2 text-[12px] text-muted-foreground sm:text-[13px]">{r.detail}</span>
                </li>
              ))}
            </ul>
            <div className="my-4 border-t border-dashed border-ink/40" />
            <p className="flex items-baseline justify-between font-bold text-ink">
              <span>{receiptTotal.label}</span>
              <span>
                <Marker>{receiptTotal.value}</Marker>
              </span>
            </p>
          </div>
          <figcaption className="mt-4 text-[13px] leading-snug text-muted-foreground">{receiptNote}</figcaption>
        </figure>
        <dl className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-1">
          {tokenHabits.map((h) => (
            <div key={h.title} className="border-t border-border py-5 first:border-t-0 first:pt-0 sm:first:border-t sm:first:pt-5 lg:first:border-t-0 lg:first:pt-0">
              <dt className="text-lg font-bold tracking-tight">{h.title}</dt>
              <dd className="mt-1.5 leading-relaxed text-muted-foreground">{h.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Section>
  )
}

export function Features() {
  return (
    <Section
      id="features"
      eyebrow="features"
      title="Whatever you’re looking at, he can explain it"
      lead="Works on top of whatever is already on your screen. Every picture below is the real app."
    >
      <ul className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((f) => (
          <li key={f.title}>
            {'src' in f.media ? (
              <LoopClip media={f.media} wide sound={'sound' in f && f.sound} />
            ) : (
              <Dialog>
                <DialogTrigger className="group relative block w-full cursor-zoom-in rounded-xl text-left" aria-label={`Enlarge: ${f.title}`}>
                  <LoopClip media={f.media} wide className="transition-shadow group-hover:shadow-md" />
                  <span aria-hidden="true" className="absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-full border border-ink/15 bg-[#fffdf7]/90 text-ink shadow-sm">
                    <Expand className="size-4" />
                  </span>
                </DialogTrigger>
                <DialogContent className="w-[calc(100vw-2rem)] max-w-5xl gap-3 bg-card p-3 sm:max-w-5xl sm:p-4">
                  <DialogTitle className="pr-10 text-base">{f.title}</DialogTitle>
                  <DialogDescription className="sr-only">{f.media.alt}</DialogDescription>
                  <img src={f.media.poster.replace('.jpg', '-lg.jpg')} alt={f.media.alt} width={1440} height={960} className="block w-full rounded-lg border border-border" />
                </DialogContent>
              </Dialog>
            )}
            <h3 className="mt-3 text-[17px] leading-snug font-bold tracking-tight">{f.title}</h3>
            <p className="mt-0.5 text-[15px] text-muted-foreground">{f.body}</p>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function Audiences() {
  return (
    <Section
      id="for-you"
      eyebrow="who it’s for"
      title="For anyone who reads something and thinks “wait, what?”"
      lead="Sticky keeps a learning level for each subject, so a beginner and an expert get different explanations of the same thing."
      className="border-y border-border/70 bg-card"
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {audiences.map((a, i) => (
          <li key={a.who} className="flex flex-col rounded-2xl border border-border bg-background p-5">
            <p
              className={`relative self-start rounded-2xl border-2 border-ink bg-[#fffdf7] px-4 py-2.5 font-hand text-[1.3rem] leading-snug text-ink ${i % 2 ? 'rotate-[0.6deg]' : '-rotate-[0.6deg]'}`}
            >
              “{a.ask}”
              <span aria-hidden="true" className="absolute -bottom-[9px] left-6 size-4 rotate-45 border-r-2 border-b-2 border-ink bg-[#fffdf7]" />
            </p>
            <h3 className="mt-6 text-lg font-bold tracking-tight">{a.who}</h3>
            <p className="mt-1 text-[15px] text-muted-foreground">{a.on}</p>
          </li>
        ))}
      </ul>
    </Section>
  )
}
